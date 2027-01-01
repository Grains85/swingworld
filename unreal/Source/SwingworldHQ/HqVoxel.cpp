#include "HqVoxel.h"
#include "Engine/AssetManager.h"
#include "Engine/StreamableManager.h"
#include "HqVoxelCollapse.h"
#include "Misc/Parse.h"
#include "HqWorld.h"

#include "Animation/AnimationAsset.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "ProceduralMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace
{
	FLinearColor HexToLinear(uint32 Hex)
	{
		const uint8 R = (Hex >> 16) & 0xFF;
		const uint8 G = (Hex >> 8) & 0xFF;
		const uint8 B = Hex & 0xFF;
		return FLinearColor::FromSRGBColor(FColor(R, G, B, 255));
	}

	FLinearColor BoostProjectorColor(const FLinearColor& C, float Sat = 1.06f, float Lum = 1.00f)
	{
		// Prevent acid-neon green grass on Blockkaos ground while keeping vibrant sunlit emerald!
		if (C.G > 0.16f && C.G > C.R * 1.25f && C.G > C.B * 1.25f)
		{
			return FLinearColor(
				FMath::Clamp(C.R * 0.72f + 0.025f, 0.02f, 0.22f),
				FMath::Clamp(C.G * 0.36f + 0.048f, 0.05f, 0.27f),
				FMath::Clamp(C.B * 0.75f + 0.018f, 0.015f, 0.14f),
				1.f
			);
		}
		const float Avg = (C.R + C.G + C.B) / 3.f;
		return FLinearColor(
			FMath::Clamp((Avg + (C.R - Avg) * Sat) * Lum, 0.005f, 1.f),
			FMath::Clamp((Avg + (C.G - Avg) * Sat) * Lum, 0.005f, 1.f),
			FMath::Clamp((Avg + (C.B - Avg) * Sat) * Lum, 0.005f, 1.f),
			1.f
		);
	}

	FVector3f ReadVec3f(const TSharedPtr<FJsonObject>& O, const TCHAR* Name, const FVector3f& Fallback)
	{
		const TArray<TSharedPtr<FJsonValue>>* A = nullptr;
		if (!O.IsValid() || !O->TryGetArrayField(Name, A) || !A || A->Num() < 3) return Fallback;
		return FVector3f((float)(*A)[0]->AsNumber(), (float)(*A)[1]->AsNumber(), (float)(*A)[2]->AsNumber());
	}
}

bool FHqVoxelPacket::IsVoxelPacket(const TArray<uint8>& Bytes)
{
	return Bytes.Num() >= 12 && FMemory::Memcmp(Bytes.GetData(), "BKVX", 4) == 0;
}

bool FHqVoxelPacket::Read(const TArray<uint8>& Bytes, FString& Error)
{
	if (!IsVoxelPacket(Bytes))
	{
		Error = TEXT("not a BKVX voxel packet");
		return false;
	}
	uint32 Version = 0;
	uint32 JsonLen = 0;
	FMemory::Memcpy(&Version, Bytes.GetData() + 4, 4);
	FMemory::Memcpy(&JsonLen, Bytes.GetData() + 8, 4);
	if (Version != 1 && Version != 2)
	{
		Error = TEXT("unsupported BKVX version");
		return false;
	}
	const int64 JsonPadded = (JsonLen + 3) & ~3;
	if (12 + JsonPadded + 8 > Bytes.Num())
	{
		Error = TEXT("BKVX packet truncated");
		return false;
	}

	const FUTF8ToTCHAR Text((const ANSICHAR*)(Bytes.GetData() + 12), (int32)JsonLen);
	TSharedPtr<FJsonObject> O;
	const TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(FString::ConstructFromPtrSize(Text.Get(), Text.Length()));
	if (!FJsonSerializer::Deserialize(Reader, O) || !O.IsValid())
	{
		Error = TEXT("invalid BKVX json header");
		return false;
	}

	O->TryGetStringField(TEXT("key"), Key);
	O->TryGetStringField(TEXT("mode"), Mode);
	O->TryGetStringField(TEXT("stageId"), StageId);
	O->TryGetStringField(TEXT("title"), Title);
	O->TryGetStringField(TEXT("mechanic"), Mechanic);
	Sun = ReadVec3f(O, TEXT("sun"), FVector3f(0.35f, 0.85f, 0.39f));
	Tee = ReadVec3f(O, TEXT("tee"), FVector3f(0.f, 0.25f, 0.f));
	Target = ReadVec3f(O, TEXT("target"), FVector3f(0.f, 8.f, -72.f));

	double Num = 0.0;
	if (O->TryGetNumberField(TEXT("skyTop"), Num)) SkyTop = HexToLinear((uint32)Num);
	if (O->TryGetNumberField(TEXT("skyHorizon"), Num)) SkyHorizon = HexToLinear((uint32)Num);
	if (O->TryGetNumberField(TEXT("fog"), Num)) Fog = HexToLinear((uint32)Num);

	Palette.Reset();
	const TArray<TSharedPtr<FJsonValue>>* PalArr = nullptr;
	if (O->TryGetArrayField(TEXT("palette"), PalArr) && PalArr)
	{
		for (const TSharedPtr<FJsonValue>& PV : *PalArr)
		{
			const TSharedPtr<FJsonObject>* PO = nullptr;
			if (!PV.IsValid() || !PV->TryGetObject(PO) || !PO || !(*PO).IsValid()) continue;
			FHqVoxelPal P;
			const uint8 R = (uint8)FMath::Clamp(FMath::RoundToInt((*PO)->GetNumberField(TEXT("r")) * 255.0), 0, 255);
			const uint8 G = (uint8)FMath::Clamp(FMath::RoundToInt((*PO)->GetNumberField(TEXT("g")) * 255.0), 0, 255);
			const uint8 B = (uint8)FMath::Clamp(FMath::RoundToInt((*PO)->GetNumberField(TEXT("b")) * 255.0), 0, 255);
			P.Color = FLinearColor::FromSRGBColor(FColor(R, G, B, 255));
			double Tmp = 0.0;
			if ((*PO)->TryGetNumberField(TEXT("rough"), Tmp)) P.Roughness = (float)Tmp;
			if ((*PO)->TryGetNumberField(TEXT("metal"), Tmp)) P.Metallic = (float)Tmp;
			if ((*PO)->TryGetNumberField(TEXT("emissive"), Tmp)) P.Emissive = (float)Tmp;
			Palette.Add(P);
		}
	}

	int64 Off = 12 + JsonPadded;
	uint32 VoxelCount = 0;
	FMemory::Memcpy(&VoxelCount, Bytes.GetData() + Off, 4);
	Off += 4;
	if (Off + (int64)VoxelCount * 28 + 4 > Bytes.Num())
	{
		Error = TEXT("BKVX voxel payload truncated");
		return false;
	}

	Voxels.SetNumUninitialized((int32)VoxelCount);
	for (uint32 I = 0; I < VoxelCount; I++)
	{
		FHqVoxelItem& V = Voxels[I];
		FMemory::Memcpy(&V.X, Bytes.GetData() + Off, 4);
		FMemory::Memcpy(&V.Y, Bytes.GetData() + Off + 4, 4);
		FMemory::Memcpy(&V.Z, Bytes.GetData() + Off + 8, 4);
		FMemory::Memcpy(&V.Sx, Bytes.GetData() + Off + 12, 4);
		FMemory::Memcpy(&V.Sy, Bytes.GetData() + Off + 16, 4);
		FMemory::Memcpy(&V.Sz, Bytes.GetData() + Off + 20, 4);
		FMemory::Memcpy(&V.Mat, Bytes.GetData() + Off + 24, 2);
		FMemory::Memcpy(&V.Flags, Bytes.GetData() + Off + 26, 2);
		Off += 28;
	}

	uint32 MobCount = 0;
	FMemory::Memcpy(&MobCount, Bytes.GetData() + Off, 4);
	Off += 4;
	if (Off + (int64)MobCount * 28 > Bytes.Num())
	{
		Error = TEXT("BKVX mob payload truncated");
		return false;
	}

	Mobs.SetNumUninitialized((int32)MobCount);
	for (uint32 I = 0; I < MobCount; I++)
	{
		FHqVoxelMobInit& M = Mobs[I];
		FMemory::Memcpy(&M.Id, Bytes.GetData() + Off, 4);
		FMemory::Memcpy(&M.X, Bytes.GetData() + Off + 4, 4);
		FMemory::Memcpy(&M.Y, Bytes.GetData() + Off + 8, 4);
		FMemory::Memcpy(&M.Z, Bytes.GetData() + Off + 12, 4);
		FMemory::Memcpy(&M.Yaw, Bytes.GetData() + Off + 16, 4);
		FMemory::Memcpy(&M.Scale, Bytes.GetData() + Off + 20, 4);
		FMemory::Memcpy(&M.Kind, Bytes.GetData() + Off + 24, 4);
		Off += 28;
	}

	Chunks.Reset();
	if (Version >= 2 && Off + 4 <= Bytes.Num())
	{
		uint32 ChunkCount = 0;
		FMemory::Memcpy(&ChunkCount, Bytes.GetData() + Off, 4);
		Off += 4;
		Chunks.Reserve((int32)FMath::Min<uint32>(ChunkCount, 512));
		for (uint32 C = 0; C < ChunkCount; C++)
		{
			if (Off + 4 > Bytes.Num()) { Error = TEXT("BKVX chunk header truncated"); return false; }
			uint32 QuadCount = 0;
			FMemory::Memcpy(&QuadCount, Bytes.GetData() + Off, 4);
			Off += 4;
			if (Off + (int64)QuadCount * 28 > Bytes.Num()) { Error = TEXT("BKVX chunk quad payload truncated"); return false; }
			FHqVoxelChunk Chunk;
			Chunk.Quads.SetNumUninitialized((int32)QuadCount);
			for (uint32 Q = 0; Q < QuadCount; Q++)
			{
				FHqVoxelQuad& Dst = Chunk.Quads[(int32)Q];
				const uint8* Src = Bytes.GetData() + Off;
				FMemory::Memcpy(&Dst.X, Src, 4);
				FMemory::Memcpy(&Dst.Y, Src + 4, 4);
				FMemory::Memcpy(&Dst.Z, Src + 8, 4);
				FMemory::Memcpy(&Dst.Su, Src + 12, 4);
				FMemory::Memcpy(&Dst.Sv, Src + 16, 4);
				Dst.R = Src[20]; Dst.G = Src[21]; Dst.B = Src[22]; Dst.DirFlags = Src[23];
				Dst.Ao0 = Src[24]; Dst.Ao1 = Src[25]; Dst.Ao2 = Src[26]; Dst.Ao3 = Src[27];
				Off += 28;
			}
			Chunks.Add(MoveTemp(Chunk));
		}
	}

	return true;
}

// These two meshes have costly render data. Keep them resident across the
// trilogy instead of rebuilding them at the bridge after a garbage collection.
static constexpr const TCHAR* MushroomHouse = TEXT("/Game/Fab/Voxel/GrassMushrooms/mushroom_house/mushroom_house/StaticMeshes/mushroom_house.mushroom_house");
static constexpr const TCHAR* CrystalCave = TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal");

TSharedPtr<FStreamableHandle> FHqVoxelEngine::WarmLandmarks()
{
	TArray<FSoftObjectPath> Landmarks{FSoftObjectPath(MushroomHouse), FSoftObjectPath(CrystalCave)};
	return UAssetManager::GetStreamableManager().RequestAsyncLoad(Landmarks);
}

void FHqVoxelEngine::Reset()
{
	bActive = false;
	MatISMs.Reset();
	VoxelMatByIndex.Reset();
	VoxelInstByIndex.Reset();
	VoxelAlive.Reset();
	MobHeadISM = nullptr;
	MobInkISM = nullptr;
	MobTrimISM = nullptr;
	MobTorsoISM = nullptr;
	MobLegsISM = nullptr;
	MobArmsISM = nullptr;
	Mobs.Reset();
	MobIndexById.Reset();
	DebrisISM = nullptr;
	ShockwaveISM = nullptr;
	AimRim = AimGold = nullptr;
	bAimVisible = false;
	for (int32 i = 0; i < 3; i++) FireworkISM[i] = nullptr;
	Debris.Reset();
	Shockwaves.Reset();
	Fireworks.Reset();
	// These batches are created during a hit, outside the level's HoleParts list.
	for (const auto& Batch : DebrisMatISMs)
		if (IsValid(Batch.Value)) Batch.Value->DestroyComponent();
	if (FlashLight.IsValid()) FlashLight->DestroyComponent();
	FlashLight.Reset();
	if (ObjectiveLight.IsValid()) ObjectiveLight->DestroyComponent();
	ObjectiveLight.Reset();
	DebrisMatISMs.Reset();
	BuiltVoxels.Reset();
	LaunchedBlocks = 0;
	bCollapseDone = false;
	bBreached = false;
	Wave1.Reset(); Wave2.Reset(); Wave3.Reset(); BlastClock = -1.f; WaveBudget = 220; WaveLaunched = 0; BarrelDebrisSpawned = 0; LodgeDebrisSpawned = 0; NextTrackId = 0; TrackIds[0] = TrackIds[1] = TrackIds[2] = -1; Fx.Reset(); bLodgeFxSpawned = false; PendingLodge.Reset(); Clusters.Reset(); Heap.Reset(); bHeapBuilt = false; Column.Reset(); bColumnFall = false;
}

// Only value data on the worker. Never load assets or touch the old world here.
void FHqVoxelEngine::Prepare(const FHqVoxelPacket& Packet)
{
	const int32 VCount = Packet.Voxels.Num();
	BuiltVoxels = Packet.Voxels;
	StageId = Packet.StageId; MechanicName = Packet.Mechanic;
	Column.Reset(); bColumnFall = false;
	VoxelAlive.Init(true, VCount);
	BlastTarget = Packet.Target;
	// Never reuse a previous scene's mask just because its block count matches.
	// Resolve connected parts at load, outside the impact frame. Story and
	// range have individual hits and must never defer blocks to lodge waves.
	AssemblyTime = -1.f;
	if (StageId.StartsWith(TEXT("bomb-")) && !MechanicName.Contains(TEXT("500")))
	{
		ClassifyLodge();
		PrepareColumnFall();
		AssemblyTime = 0.f;
	}
	else
		LodgeMask.Init(0, VCount);
}

FHqVoxelSteps FHqVoxelEngine::Build(AHqWorld* World, const FHqVoxelPacket& Packet, TArray<TObjectPtr<UActorComponent>>& OutParts, const double& Deadline)
{
	FlashOwner = World;
	if (!World) co_return;

	UStaticMesh* CubeMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UStaticMesh* SphereMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	const bool bMine = Packet.Key.Contains(TEXT("act2-"));
	const bool bStoryCalmPacket = Packet.Mode.Equals(TEXT("story"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/story/"));
	UMaterialInterface* VoxelMat = nullptr;
	if (bStoryCalmPacket)
	{
		VoxelMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_StoryVoxelCalm.M_StoryVoxelCalm"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	}
	if (!VoxelMat)
	{
		VoxelMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelBlock.M_VoxelBlock"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	}
	UMaterialInterface* BasicMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UMaterialInterface* GlowMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelEmissive.M_VoxelEmissive"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	if (!GlowMat) GlowMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_MagicCrystal.M_MagicCrystal"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	if (!CubeMesh) co_return;
	TArray<TStrongObjectPtr<UObject>> Pins;
	for (UObject* Asset : TArray<UObject*>{CubeMesh, SphereMesh, VoxelMat, BasicMat, GlowMat})
		if (Asset) Pins.Emplace(Asset);

	TMap<uint64, UMaterialInstanceDynamic*> MatCache;
	auto MakeMat = [&](const FLinearColor& Col, bool bGlow, float MatChannel = 0.08f, bool bBoost = true) -> UMaterialInstanceDynamic*
	{
		const FLinearColor Vivid = (bGlow || !bBoost) ? Col : BoostProjectorColor(Col);
		const FColor Q = Vivid.ToFColor(true);
		const uint32 ChBucket = (uint32)FMath::Clamp(FMath::RoundToInt(MatChannel * 10.f), 0, 15);
		const uint64 Key = ((uint64)Q.R) | ((uint64)Q.G << 8) | ((uint64)Q.B << 16) | ((uint64)(bGlow ? 1 : 0) << 24) | ((uint64)ChBucket << 26);
		if (UMaterialInstanceDynamic** Found = MatCache.Find(Key)) return *Found;
		UMaterialInstanceDynamic* M = nullptr;
		if (bGlow && GlowMat)
		{
			M = UMaterialInstanceDynamic::Create(GlowMat, World);
			M->SetVectorParameterValue(TEXT("Tint"), Vivid);
		}
		else if (VoxelMat)
		{
			M = UMaterialInstanceDynamic::Create(VoxelMat, World);
			M->SetVectorParameterValue(TEXT("Tint"), Vivid);
			M->SetScalarParameterValue(TEXT("MatChannel"), MatChannel);
		}
		else if (BasicMat)
		{
			M = UMaterialInstanceDynamic::Create(BasicMat, World);
			M->SetVectorParameterValue(TEXT("Color"), Vivid);
		}
		if (M) { MatCache.Add(Key, M); Pins.Emplace(M); }
		return M;
	};

	auto MakeISM = [&](UStaticMesh* Mesh, UMaterialInterface* Mat, bool bCastShadow, bool bDebris = false) -> UInstancedStaticMeshComponent*
	{
		UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(World);
		C->SetupAttachment(World->GetRootComponent());
		C->SetMobility(EComponentMobility::Movable);
		C->SetStaticMesh(Mesh);
		if (Mat) C->SetMaterial(0, Mat);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->SetCastShadow(bCastShadow);
		// Voxel materials have no vertex displacement. Keep pages until a transform changes.
		if (bCastShadow) C->ShadowCacheInvalidationBehavior = EShadowCacheInvalidationBehavior::Rigid;
		C->bAffectDistanceFieldLighting = false;
		C->bReceivesDecals = false;
		C->SetCanEverAffectNavigation(false);
		C->RegisterComponent();
		if (!bDebris) OutParts.Add(C);
		return C;
	};

	auto PlaceStatic = [&](const TCHAR* MeshPath, float GX, float GY, float GZ, float TargetH, float YawDeg, float SinkM = 0.15f, bool bShadow = true)
	{
		UStaticMesh* SM = LoadObject<UStaticMesh>(nullptr, MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!SM) return;
		const FBox B = SM->GetBoundingBox();
		const double BoxH = FMath::Max(20.0, B.Max.Z - B.Min.Z);
		const double Sc = (TargetH * 100.0) / BoxH;
		FVector Loc = Hq::ToUnreal(GX, GY - SinkM, GZ);
		Loc.Z += -B.Min.Z * Sc;
		UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(World);
		Comp->SetupAttachment(World->GetRootComponent());
		Comp->SetMobility(EComponentMobility::Static);
		Comp->SetStaticMesh(SM);
		Comp->SetWorldLocationAndRotation(Loc, FRotator(0.f, YawDeg, 0.f));
		Comp->SetWorldScale3D(FVector(Sc));
		Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Comp->SetCastShadow(bShadow);
		Comp->bAffectDistanceFieldLighting = false;
		Comp->bReceivesDecals = false;
		Comp->SetCanEverAffectNavigation(false);
		Comp->RegisterComponent();
		OutParts.Add(Comp);
	};

	auto PlaceSkel = [&](const TCHAR* MeshPath, const TCHAR* AnimPath, float GX, float GY, float GZ, float TargetH, float YawDeg, float SinkM = 0.1f)
	{
		USkeletalMesh* SK = LoadObject<USkeletalMesh>(nullptr, MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!SK) return;
		const FBox B = SK->GetImportedBounds().GetBox();
		const double BoxH = FMath::Max(20.0, B.Max.Z - B.Min.Z);
		const double Sc = (TargetH * 100.0) / BoxH;
		FVector Loc = Hq::ToUnreal(GX, GY - SinkM, GZ);
		Loc.Z += -B.Min.Z * Sc;
		USkeletalMeshComponent* Comp = NewObject<USkeletalMeshComponent>(World);
		Comp->SetupAttachment(World->GetRootComponent());
		Comp->SetMobility(EComponentMobility::Movable);
		Comp->SetSkeletalMesh(SK);
		Comp->SetWorldLocationAndRotation(Loc, FRotator(0.f, YawDeg, 0.f));
		Comp->SetWorldScale3D(FVector(Sc));
		Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Comp->SetCastShadow(true);
		Comp->RegisterComponent();
		if (AnimPath && AnimPath[0] != 0)
		{
			if (UAnimationAsset* Anim = LoadObject<UAnimationAsset>(nullptr, AnimPath, nullptr, LOAD_NoWarn | LOAD_Quiet))
			{
				Comp->PlayAnimation(Anim, true);
			}
		}
		OutParts.Add(Comp);
	};

	// Gather only the assets this particular environment actually references.
	const bool bEaglePass = StageId.StartsWith(TEXT("act3-"));
	const bool bStadium = Packet.Mechanic == TEXT("range-classic") || Packet.Mechanic == TEXT("range-aerial") || Packet.Mechanic == TEXT("range-greens");
	TArray<FSoftObjectPath> Paths;
	TArray<TFunction<void()>> Placements;
	auto SpawnVoxelStatic = [&](const TCHAR* Mesh, float X,float Y,float Z,float H,float Yaw,float Sink=.15f,bool Shadows=true)
	{
		if (bEaglePass || bStadium) return;
		Paths.AddUnique(FSoftObjectPath(Mesh));
		Placements.Emplace([=, &PlaceStatic](){ PlaceStatic(Mesh,X,Y,Z,H,Yaw,Sink,Shadows); });
	};
	auto SpawnVoxelSkel = [&](const TCHAR* Mesh,const TCHAR* Anim,float X,float Y,float Z,float H,float Yaw,float Sink=.1f)
	{
		if (bEaglePass || bStadium) return;
		Paths.AddUnique(FSoftObjectPath(Mesh));
		if (Anim && *Anim) Paths.AddUnique(FSoftObjectPath(Anim));
		Placements.Emplace([=, &PlaceSkel](){ PlaceSkel(Mesh,Anim,X,Y,Z,H,Yaw,Sink); });
	};

	// 1. Group playable destructible voxel instances by palette material
	const bool bIsStoryPacketForLog = Packet.Mode.Equals(TEXT("story"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/story/"));
	const int32 VCount = Packet.Voxels.Num();
	DebrisCubeMesh = CubeMesh;
	OwnerWorld = World;
	VoxelMatByIndex.SetNum(VCount);
	VoxelInstByIndex.SetNum(VCount);
	VoxelScale.SetNum(VCount);

	TMap<int32, TArray<FTransform>> Buckets;
	TMap<int32, TArray<int32>> BucketVoxelIndices;
	for (int32 I = 0; I < VCount; I++)
	{
		const FHqVoxelItem& V = Packet.Voxels[I];
		const int32 MatId = (int32)V.Mat;
		VoxelMatByIndex[I] = MatId;
		VoxelScale[I] = FVector(V.Sz, V.Sx, V.Sy);
		const FVector PosU = Hq::ToUnreal(V.X, V.Y, V.Z);
		FVector ScaleU(V.Sz, V.Sx, V.Sy);
		FVector PlaceU = PosU;
		// Story ch1: bit 15 = already removed before this scene was built (completed quest step).
		const bool bGone = (V.Flags & 0x8000) != 0;
		if (bGone)
		{
			VoxelAlive[I] = false;
			PlaceU = FVector(0, 0, -100000.0);
			ScaleU = FVector::ZeroVector;
		}
		Buckets.FindOrAdd(MatId).Add(FTransform(FRotator::ZeroRotator, PlaceU, ScaleU));
		BucketVoxelIndices.FindOrAdd(MatId).Add(I);
	}

	for (auto& Pair : Buckets)
	{
		if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
		const int32 MatId = Pair.Key;
		const FHqVoxelPal Pal = Packet.Palette.IsValidIndex(MatId) ? Packet.Palette[MatId] : FHqVoxelPal();
		const bool bGlow = Pal.Emissive >= 0.45f;
		auto MatChannelForId = [](int32 Id) -> float {
			switch (Id) {
				case 0: case 1: case 10: case 11: case 32: case 33: case 34: case 58: case 59: case 60: case 62: return 0.30f; // grass & foliage
				case 8: case 9: case 61: case 67: case 68: return 0.52f; // wood, planks & timber
				case 16: case 17: case 22: case 23: case 30: case 69: case 70: return 0.76f; // roof shingles, brick & TNT
				case 78: return 0.30f; // lime slime: soft grass band, no stone strata
				case 13: case 14: case 29: case 66: case 75: case 76: case 77: return 0.94f; // snow, ice & clouds
				default: return 0.08f; // dressed stone, granite, cobble & sandstone
			}
		};
		// Keep the quarry lights chromatic instead of clipping to pastel white.
		const FLinearColor Tint = bMine && bGlow ? Pal.Color.Desaturate(-.18f).GetClamped() * .52f : Pal.Color;
		UMaterialInstanceDynamic* DynMat = MakeMat(Tint, bGlow, MatChannelForId(MatId), false);
		UInstancedStaticMeshComponent* ISM = MakeISM(CubeMesh, DynMat, !bGlow);
		ISM->AddInstances(Pair.Value, false, false);
		MatISMs.Add(MatId, ISM);
		// Prepare separate rubble materials before the shot. Lift the shaded
		// timbers and slate without bleaching the standing building or the TNT.
		if (StageId.StartsWith(TEXT("bomb-")) && !MechanicName.Contains(TEXT("500")) &&
			BucketVoxelIndices[MatId].ContainsByPredicate([&](int32 I) { return (BuiltVoxels[I].Flags & 128) != 0; }))
		{
			const FLinearColor Lift = bGlow ? Tint : (Tint * 1.48f + FLinearColor(.025f,.019f,.012f,0.f)).GetClamped();
			auto* Pieces = MakeISM(CubeMesh, MakeMat(Lift, bGlow, MatChannelForId(MatId), false), false, true);
			// Reset owns all debris batches, including these prewarmed ones.
			DebrisMatISMs.Add(MatId, Pieces);
		}
		if (bIsStoryPacketForLog)
		{
			const FLinearColor Got = DynMat ? DynMat->K2_GetVectorParameterValue(TEXT("Tint")) : FLinearColor::Black;
			UE_LOG(LogTemp, Display, TEXT("HQKINGMAT mat=%d pal=(%.3f,%.3f,%.3f) emis=%.2f glow=%d tint=(%.3f,%.3f,%.3f) n=%d"), MatId, Pal.Color.R, Pal.Color.G, Pal.Color.B, Pal.Emissive, bGlow ? 1 : 0, Got.R, Got.G, Got.B, Pair.Value.Num());
		}

		const TArray<int32>& Indices = BucketVoxelIndices[MatId];
		for (int32 K = 0; K < Indices.Num(); K++)
		{
			VoxelInstByIndex[Indices[K]] = K;
		}
	}

	if (bIsStoryPacketForLog)
	{
		int32 Logged = 0;
		for (int32 I = 0; I < VCount && Logged < 20; I++)
		{
			const FHqVoxelItem& V = Packet.Voxels[I];
			if (!(V.X > 5.f && V.X < 31.f && V.Z > -289.f && V.Z < -273.f && V.Y > 21.f && V.Y < 37.f)) continue;
			if (V.Z < -276.f) continue;
			const FHqVoxelPal P = Packet.Palette.IsValidIndex((int32)V.Mat) ? Packet.Palette[(int32)V.Mat] : FHqVoxelPal();
			UE_LOG(LogTemp, Display, TEXT("HQKINGVOX i=%d mat=%d pos=(%.2f,%.2f,%.2f) size=(%.2f,%.2f,%.2f) pal=(%.3f,%.3f,%.3f) paletteNum=%d"), I, (int32)V.Mat, V.X, V.Y, V.Z, V.Sx, V.Sy, V.Sz, P.Color.R, P.Color.G, P.Color.B, Packet.Palette.Num());
			Logged++;
		}
	}

	// 1A. Build static chunked visible-face terrain/architecture meshes (BKVX v2)
	const bool bStoryChunks = Packet.Mode.Equals(TEXT("story"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/story/"));
	if (Packet.Chunks.Num() > 0)
	{
		static const float FaceBasis[6][9] = {
			{  1, 0, 0,  0, 0,-1,  0, 1, 0 },
			{ -1, 0, 0,  0, 0, 1,  0, 1, 0 },
			{  0, 1, 0,  1, 0, 0,  0, 0,-1 },
			{  0,-1, 0,  1, 0, 0,  0, 0, 1 },
			{  0, 0, 1,  1, 0, 0,  0, 1, 0 },
			{  0, 0,-1, -1, 0, 0,  0, 1, 0 },
		};
		UMaterialInterface* ChunkVtxMat = nullptr;
		if (VoxelMat)
		{
			UMaterialInstanceDynamic* ChunkDyn = UMaterialInstanceDynamic::Create(VoxelMat, World);
			ChunkDyn->SetVectorParameterValue(TEXT("Tint"), FLinearColor::White);
			ChunkDyn->SetScalarParameterValue(TEXT("MatChannel"), -1.0f); // read per-vertex matId from VertexColor.A!
			ChunkVtxMat = ChunkDyn;
		}
		UMaterialInterface* FarChunkMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelVertexColor.M_VoxelVertexColor"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!FarChunkMat && VoxelMat)
		{
			// Soft-seam M_VoxelBlock variant (MatChannel 0.94 -> faint block edges only on grass tops, paths & far mountains!)
			UMaterialInstanceDynamic* SoftDyn = UMaterialInstanceDynamic::Create(VoxelMat, World);
			SoftDyn->SetVectorParameterValue(TEXT("Tint"), FLinearColor::White);
			SoftDyn->SetScalarParameterValue(TEXT("MatChannel"), 0.94f);
			FarChunkMat = SoftDyn;
		}
		if (!ChunkVtxMat) ChunkVtxMat = FarChunkMat;
		if (!ChunkVtxMat) ChunkVtxMat = BasicMat;
		UMaterialInterface* ChunkWaterMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_Water.M_Water"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!ChunkWaterMat) ChunkWaterMat = ChunkVtxMat;
		UMaterialInterface* ChunkGlowMat = GlowMat ? GlowMat : ChunkVtxMat;
		UMaterialInterface* VoxelGrassMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelGrass.M_VoxelGrass"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!VoxelGrassMat) VoxelGrassMat = FarChunkMat ? FarChunkMat : ChunkVtxMat;
		UMaterialInterface* VoxelPathMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelPath.M_VoxelPath"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!VoxelPathMat) VoxelPathMat = FarChunkMat ? FarChunkMat : ChunkVtxMat;

		// Instanced voxel grass tufts (0.10-0.22m) & wildflowers — dense near tee, ZERO on path!
		for (UMaterialInterface* Material : {ChunkVtxMat, FarChunkMat, ChunkWaterMat, VoxelGrassMat, VoxelPathMat})
			if (Material) Pins.Emplace(Material);
		TArray<FTransform> GrassBladesDark, GrassBladesLight, WildflowerYellow, WildflowerPink;
		TArray<FVector4f> GrassTopQuads;
		TArray<FColor> GrassTopCols;
		TArray<FVector4f> PathTopQuads;
		GrassBladesDark.Reserve(2600);
		GrassBladesLight.Reserve(2200);
		WildflowerYellow.Reserve(320);
		WildflowerPink.Reserve(260);

		UMaterialInterface* StoryGrassMat = VoxelGrassMat;
		UMaterialInterface* StoryPathMat = VoxelPathMat;
		if (bStoryChunks)
		{
			if (UMaterialInterface* CalmGrass = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_StoryGrassCalm.M_StoryGrassCalm"), nullptr, LOAD_NoWarn | LOAD_Quiet)) StoryGrassMat = CalmGrass;
			if (UMaterialInterface* CalmPath = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_StoryPathCalm.M_StoryPathCalm"), nullptr, LOAD_NoWarn | LOAD_Quiet)) StoryPathMat = CalmPath;
			if (UMaterialInterface* CalmBlock = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_StoryVoxelCalm.M_StoryVoxelCalm"), nullptr, LOAD_NoWarn | LOAD_Quiet))
			{
				ChunkVtxMat = CalmBlock;
				FarChunkMat = CalmBlock;
			}
		}
		UMaterialInterface* StoryWaterMat = bStoryChunks ? ChunkVtxMat : ChunkWaterMat;
		for (auto* Material : {StoryGrassMat, StoryPathMat, ChunkVtxMat})
			if (Material) Pins.Emplace(Material);
		// CreateMeshSection copies its inputs. Keep one scratch set per load
		// so dense valleys do not continually grow and free vertex buffers.
		TArray<FVector> Verts[5];
		TArray<int32> Tris[5];
		TArray<FVector> Norms[5];
		TArray<FVector2D> UVs[5];
		TArray<FColor> Colors[5];
		const TArray<FProcMeshTangent> EmptyTangents;

		for (int32 CI = 0; CI < Packet.Chunks.Num(); CI++)
		{
			if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
			const FHqVoxelChunk& Chunk = Packet.Chunks[CI];
			if (Chunk.Quads.Num() == 0) continue;
			// Cull multi-stage valley chunks completely behind the camera (boosts Story Tee 3 to 55+ FPS!)
			const bool bLookingNegZ = (Packet.Target.Z < Packet.Tee.Z);
			if (bLookingNegZ)
			{
				float MinChunkZ = 1e9f;
				const int32 Step = FMath::Max(1, Chunk.Quads.Num() / 64);
				for (int32 QI = 0; QI < Chunk.Quads.Num(); QI += Step)
				{
					MinChunkZ = FMath::Min(MinChunkZ, Chunk.Quads[QI].Z);
				}
				if (MinChunkZ > Packet.Tee.Z + 32.f) continue;
			}
			const FHqVoxelQuad& Q0 = Chunk.Quads[0];
			const FHqVoxelQuad& QM = Chunk.Quads[Chunk.Quads.Num() / 2];
			const float DistFromTee = FMath::Min(
				FMath::Sqrt(FMath::Square(Q0.X - Packet.Tee.X) + FMath::Square(Q0.Z - Packet.Tee.Z)),
				FMath::Sqrt(FMath::Square(QM.X - Packet.Tee.X) + FMath::Square(QM.Z - Packet.Tee.Z)));
			const bool bIsFarOrCoarse = (Q0.Su >= 1.5f || Q0.Sv >= 1.5f || DistFromTee > 80.f);
			// Story ch1: shadow pass cost ~30 ms GPU at the village tee (45 ms -> 12 ms with shadows off).
			const bool bCastChunkShadow = !bStoryChunks && (!bIsFarOrCoarse && DistFromTee < 60.f);
			// Keep each indivisible mesh upload small, including the dense Story valleys.
			constexpr int32 Batch = 6400;
			for (int32 Begin = 0; Begin < Chunk.Quads.Num(); Begin += Batch)
			{
				const int32 End = FMath::Min(Begin + Batch, Chunk.Quads.Num());
				UProceduralMeshComponent* PMC = NewObject<UProceduralMeshComponent>(World);
				TStrongObjectPtr<UProceduralMeshComponent> PendingMesh(PMC);
				PMC->SetupAttachment(World->GetRootComponent());
				PMC->SetMobility(EComponentMobility::Static);
				PMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				PMC->SetCastShadow(bCastChunkShadow);
				PMC->bAffectDistanceFieldLighting = false;
				PMC->bUseAsyncCooking = false;

				for (int32 B=0; B<5; ++B)
				{
					Verts[B].Reset();
					Tris[B].Reset();
					Norms[B].Reset();
					UVs[B].Reset();
					Colors[B].Reset();
				}

				int32 QuadCursor = 0;
				for (int32 Face = Begin; Face < End; ++Face)
				{
					const FHqVoxelQuad& Q = Chunk.Quads[Face];
					if ((++QuadCursor & 511) == 0 && FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
					const int32 Dir = FMath::Clamp((int32)(Q.DirFlags & 7), 0, 5);
					const bool bIsGrassQuad = ((int32)Q.G > (int32)Q.R + 6 && (int32)Q.G > (int32)Q.B + 10);
					const bool bIsPathQuad  = (!bIsGrassQuad && (int32)Q.R > 105 && (int32)Q.G > 85 && (int32)Q.R >= (int32)Q.G - 8 && ((int32)Q.R - (int32)Q.B) > 16);
					int32 Bucket = (Q.DirFlags & 16) ? 2 : ((Q.DirFlags & 8) ? 1 : ((Dir == 2 && (!bIsFarOrCoarse || bStoryChunks) && bIsGrassQuad) ? 3 : ((Dir == 2 && !bIsFarOrCoarse && bIsPathQuad) ? 4 : 0)));

					// Record meadow tops (tufts placed later in clustered patches) and path tops (0.4 m clearance)
					if (Bucket == 3 && Dir == 2 && Q.Y >= Packet.Tee.Y - 0.5f && Q.Y <= Packet.Tee.Y + 4.5f)
					{
						GrassTopQuads.Add(FVector4f(Q.X, Q.Y, Q.Z, Q.Su * 1000.f + Q.Sv));
						GrassTopCols.Add(FColor(Q.R, Q.G, Q.B, 255));
					}
					else if (Bucket == 4 && Dir == 2)
					{
						PathTopQuads.Add(FVector4f(Q.X, Q.Y, Q.Z, Q.Su * 1000.f + Q.Sv));
					}

					const float* B = FaceBasis[Dir];
					const float HSu = Q.Su * 0.5f, HSv = Q.Sv * 0.5f;
					const float Ux = B[3] * HSu, Uy = B[4] * HSu, Uz = B[5] * HSu;
					const float Vx = B[6] * HSv, Vy = B[7] * HSv, Vz = B[8] * HSv;

					const FVector P0 = Hq::ToUnreal(Q.X - Ux - Vx, Q.Y - Uy - Vy, Q.Z - Uz - Vz);
					const FVector P1 = Hq::ToUnreal(Q.X + Ux - Vx, Q.Y + Uy - Vy, Q.Z + Uz - Vz);
					const FVector P2 = Hq::ToUnreal(Q.X + Ux + Vx, Q.Y + Uy + Vy, Q.Z + Uz + Vz);
					const FVector P3 = Hq::ToUnreal(Q.X - Ux + Vx, Q.Y - Uy + Vy, Q.Z - Uz + Vz);
					const FVector N = Hq::Direction(FVector3f(B[0], B[1], B[2])).GetSafeNormal();
					const bool bFlipWind = FVector::DotProduct(FVector::CrossProduct(P2 - P0, P1 - P0), N) > 0.f;

					// Astra Pass 2: dimensional directional shading (warm sunlit left/top vs cool blue-shaded right/back) + rich organic grass + crisp contact AO
					const float Shade = (Dir == 2) ? 1.08f : (Dir == 3) ? 0.72f : (Dir == 1 || Dir == 4) ? 1.02f : 0.80f;
					const bool bAct1Colours = bStoryChunks && (Packet.Key.Contains(TEXT("act1-village-gate")) || Packet.Key.Contains(TEXT("act1-waterfall-bridge")) || Packet.Key.Contains(TEXT("act1-village-keep")));
					// Rich green on the village's wooded eastern hill and the open valley around the castle.
					const bool bAct1RichGreen = bAct1Colours && ((Q.X > 40.f && Q.Z > -175.f && Q.Z < 40.f) || Q.Z < -240.f);
					const bool bAct1Foliage = bAct1RichGreen && (Q.DirFlags & 32) != 0;
					const bool bAct1Snow = bAct1Colours && Q.Z < -430.f && Q.Y > 65.f && Q.R >= 225 && Q.G >= 225 && Q.B >= 225;
					if (bAct1Foliage && Bucket == 3) Bucket = 0;
					const FLinearColor SkyTint = (Dir == 0 || Dir == 5) ? FLinearColor(0.95f, 0.98f, 1.02f, 1.f) : ((Dir == 3) ? FLinearColor(0.92f, 0.95f, 0.90f, 1.f) : FLinearColor(1.05f, 1.01f, 0.92f, 1.f));
					FLinearColor RawCol = FLinearColor::FromSRGBColor(FColor(Q.R, Q.G, Q.B, 255));
					// Tame overly bright yellow-green grass into lush Bomb-Card emerald with multiscale organic meadow patches!
					// Story ch1: the opposite direction — warm yellow-green / olive meadow instead of mint/cyan.
					if (bStoryChunks && (int32)Q.G > (int32)Q.R + 10 && (int32)Q.G > (int32)Q.B + 16)
					{
						// Keep story greens green. The old warm boost (R*1.55, B*0.62) turned lawns and forest yellow.
						const float Macro = 0.5f + 0.5f * FMath::Sin(Q.X * 0.14f + FMath::Sin(Q.Z * 0.11f) * 1.8f);
						const float Micro = 0.5f + 0.5f * FMath::Sin(Q.X * 0.55f - Q.Z * 0.48f);
						const float Var = FMath::Lerp(0.94f, 1.06f, Macro * 0.7f + Micro * 0.3f);
						RawCol.R = RawCol.R * 0.92f * Var;
						RawCol.G = RawCol.G * 1.00f * Var;
						RawCol.B = RawCol.B * 0.95f * Var;
					}
					else if ((int32)Q.G > (int32)Q.R + 8 && (int32)Q.G > (int32)Q.B + 12)
					{
						const float Macro = 0.5f + 0.5f * FMath::Sin(Q.X * 0.14f + FMath::Sin(Q.Z * 0.11f) * 1.8f);
						const float Micro = 0.5f + 0.5f * FMath::Sin(Q.X * 0.55f - Q.Z * 0.48f);
						const float Var = FMath::Lerp(0.86f, 1.14f, Macro * 0.7f + Micro * 0.3f);
						if (Bucket == 3)
						{
							RawCol.R = RawCol.R * 0.82f * Var;
							RawCol.G = RawCol.G * 0.88f * Var;
							RawCol.B = RawCol.B * 0.68f * Var;
							// Subtle two-tone block checker on the lawn (per 0.5 m block), same hue
							const int32 CX2 = FMath::FloorToInt(Q.X / 0.5f), CZ2 = FMath::FloorToInt(Q.Z / 0.5f);
							const float Tone = ((CX2 + CZ2) & 1) ? 1.045f : 0.955f;
							RawCol.R *= Tone; RawCol.G *= Tone; RawCol.B *= Tone;
						}
						else
						{
							RawCol.R = RawCol.R * 1.06f * Var;
							RawCol.G = RawCol.G * 0.94f * Var;
							RawCol.B = RawCol.B * 0.58f * Var;
						}
					}
					// Story lawn (M_VoxelLawn behaviour, vertex-colour material): fresh saturated green with
					// low-frequency 3-8 m patches (+-5 %) and fine blade speckle. No per-block tone stamp.
					const bool bStoryLawn = bStoryChunks && Bucket == 3 && Dir == 2;
					if (bStoryLawn)
					{
						RawCol = FLinearColor::FromSRGBColor(FColor(104, 176, 38, 255));
					}
					if (bAct1RichGreen && (int32)Q.G > (int32)Q.R + 6 && (int32)Q.G > (int32)Q.B + 10
						&& (bAct1Foliage || Q.X > 45.f || Q.Z < -300.f))
					{
						const float Macro = 0.5f + 0.5f * FMath::Sin(Q.X * 0.14f + FMath::Sin(Q.Z * 0.11f) * 1.8f);
						const float Var = FMath::Lerp(0.90f, 1.08f, Macro);
						if (bAct1Foliage)
						{
							// Compensate for the warm story sunlight and retain each tree's tonal variation.
							const FLinearColor Authored = FLinearColor::FromSRGBColor(FColor(Q.R, Q.G, Q.B, 255));
							RawCol = FLinearColor(Authored.G * 0.10f * Var, Authored.G * 0.92f * Var, Authored.G * 0.16f * Var, 1.f);
						}
						else
						{
							RawCol = FLinearColor::FromSRGBColor(FColor(48, 158, 48, 255)) * Var;
						}
					}
					if (bAct1Snow)
					{
						// Neutral white snow under the warm midday sun; side faces remain only slightly darker.
						const float SnowShade = Q.R >= 250 ? 0.94f : 0.80f;
						RawCol = FLinearColor(0.82f * SnowShade / SkyTint.R, 0.96f * SnowShade / SkyTint.G, 1.0f * SnowShade / SkyTint.B, 1.f);
					}
					if (RawCol.G > 1.3f * FMath::Max(RawCol.R, RawCol.B) && Bucket != 2)
						RawCol = RawCol.Desaturate(.18f) * .91f;
					if (MechanicName == TEXT("mobs-blast-500") && RawCol.G > FMath::Max(RawCol.R, RawCol.B))
						RawCol = RawCol.Desaturate(.22f) * .78f;
					if (bMine && Q.Z < -300.f) RawCol *= .75f;
					if (bMine && Bucket == 2) RawCol *= .52f;
					if (Bucket == 0)
					{
						// Darken upright masonry and forest edges. Keep lawns and the aiming lane bright.
						const float Wall = Dir == 2 ? .92f : bMine ? .54f : .70f;
						RawCol = RawCol.Desaturate(-.16f).GetClamped() * Wall;
					}
					if ((bMine || StageId == TEXT("bomb-19-windmill")) && Bucket != 2)
					{
						const float Behind = FMath::Abs(Q.Z - Packet.Tee.Z) - FMath::Abs(Packet.Target.Z - Packet.Tee.Z);
						RawCol *= 1.f - .22f * FMath::Clamp((Behind - 12.f) / 40.f, 0.f, 1.f);
					}
					if (bMine && Bucket == 0)
						RawCol *= Dir == 2 ? FLinearColor(.78f, .82f, .90f) : FLinearColor(.42f, .54f, .72f);
					const FLinearColor BaseCol = RawCol * Shade * SkyTint;
					const float Aos[4] = { FMath::Lerp(0.46f, 1.f, Q.Ao0 / 255.f), FMath::Lerp(0.46f, 1.f, Q.Ao1 / 255.f), FMath::Lerp(0.46f, 1.f, Q.Ao2 / 255.f), FMath::Lerp(0.46f, 1.f, Q.Ao3 / 255.f) };

					const int32 VBase = Verts[Bucket].Num();
					Verts[Bucket].Add(P0); Verts[Bucket].Add(P1); Verts[Bucket].Add(P2); Verts[Bucket].Add(P3);
					for (int32 K = 0; K < 4; K++)
					{
						Norms[Bucket].Add(N);
						float QuadCh = 0.08f; // dressed stone / rock / path
						if (Q.R > 210 && Q.G > 215 && Q.B > 215) QuadCh = 0.94f; // snow / clouds
						else if ((int32)Q.G > (int32)Q.R + 12 && (int32)Q.G > (int32)Q.B + 12) QuadCh = 0.30f; // organic grass & foliage
						else if ((int32)Q.R > (int32)Q.G + 35 && (int32)Q.R > (int32)Q.B + 35) QuadCh = 0.76f; // terracotta / clay roof tiles
						else if ((int32)Q.R > (int32)Q.B + 28 && (int32)Q.G > (int32)Q.B + 14 && Q.R < 185) QuadCh = 0.52f; // wood / timber
						float LawnMul = 1.f;
						if (bStoryLawn)
						{
							const FVector CP = (K == 0) ? P0 : (K == 1) ? P1 : (K == 2) ? P2 : P3;
							const float WX = -(float)CP.X / 100.f; // Unreal cm, X = -game Z
							const float WZ = -(float)CP.Y / 100.f;
							const float N1 = FMath::Sin(WZ * 0.9f + FMath::Sin(WX * 0.7f) * 1.7f);
							const float N2 = FMath::Sin(WX * 1.6f - WZ * 1.3f + 1.3f);
							const float Speck = FMath::Frac(FMath::Sin(WX * 37.1f + WZ * 91.7f) * 43758.55f) - 0.5f;
							LawnMul = 1.f + 0.05f * (0.65f * N1 + 0.35f * N2) + 0.035f * Speck;
						}
						// Lawn: block-edge darkening only where the corner AO says a height change is next to it.
						const uint8 AoK = (K == 0) ? Q.Ao0 : (K == 1) ? Q.Ao1 : (K == 2) ? Q.Ao2 : Q.Ao3;
						const float AoUse = bStoryLawn ? FMath::Lerp(0.86f, 1.f, AoK / 255.f) : Aos[K];
						FColor VC = FLinearColor(BaseCol.R * AoUse * LawnMul, BaseCol.G * AoUse * LawnMul, BaseCol.B * AoUse * LawnMul, 1.f).ToFColor(true);
						VC.A = (uint8)FMath::Clamp(FMath::RoundToInt(QuadCh * 255.f), 0, 255);
						Colors[Bucket].Add(VC);
					}
					const float TU = FMath::Clamp(FMath::RoundToFloat(Q.Su), 1.f, 2.f);
					const float TV = FMath::Clamp(FMath::RoundToFloat(Q.Sv), 1.f, 2.f);
					UVs[Bucket].Add(FVector2D(0, 0)); UVs[Bucket].Add(FVector2D(TU, 0)); UVs[Bucket].Add(FVector2D(TU, TV)); UVs[Bucket].Add(FVector2D(0, TV));
					if (bFlipWind)
					{
						Tris[Bucket].Add(VBase); Tris[Bucket].Add(VBase + 1); Tris[Bucket].Add(VBase + 2);
						Tris[Bucket].Add(VBase); Tris[Bucket].Add(VBase + 2); Tris[Bucket].Add(VBase + 3);
					}
					else
					{
						Tris[Bucket].Add(VBase); Tris[Bucket].Add(VBase + 2); Tris[Bucket].Add(VBase + 1);
						Tris[Bucket].Add(VBase); Tris[Bucket].Add(VBase + 3); Tris[Bucket].Add(VBase + 2);
					}
				}

				UMaterialInterface* SecMats[5] = { (bIsFarOrCoarse && FarChunkMat) ? FarChunkMat : ChunkVtxMat, StoryWaterMat, ChunkGlowMat, StoryGrassMat, StoryPathMat };
				for (int32 B = 0; B < 5; B++)
				{
					if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
					if (Verts[B].Num() == 0) continue;
					PMC->CreateMeshSection(B, Verts[B], Tris[B], Norms[B], UVs[B], Colors[B], EmptyTangents, false);
					PMC->SetMaterial(B, SecMats[B]);
				}
				if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
				PMC->RegisterComponent();
				OutParts.Add(PMC);
			}
		}
		for (int32 B=0; B<5; ++B)
		{
			Verts[B].Empty();
			Tris[B].Empty();
			Norms[B].Empty();
			UVs[B].Empty();
			Colors[B].Empty();
		}
		// Pass 9 grass: clustered tufts of 3-5 thin tilted blades (0.03-0.04 m wide, 0.08-0.18 m tall),
		// colour sampled from the ground below (+-8 %), lighter tips, dense patches with open meadow between,
		// none within 0.4 m of the path. Grass material channel -> roughness 0.90, no shiny highlights.
		{
			// Only the 0.4, 0.45 and 1.6 m thresholds are queried. Bin each path
			// rectangle with a 1.6 m margin so a tuft needs just one local lookup.
			// Keep the exact distance calculation for candidates near a boundary.
			constexpr float PathMargin = 1.6f;
			constexpr int32 Side = 44; // 2 m bins, 42 m radius plus jitter
			auto Bin = [](float Offset) { return FMath::FloorToInt(Offset * .5f) + Side / 2; };
			TArray<TArray<FVector4f>> PathBins;
			PathBins.SetNum(Side * Side);
			int32 BinCursor = 0;
			if (!GrassTopQuads.IsEmpty()) for (const FVector4f& P : PathTopQuads)
			{
				if ((++BinCursor & 255) == 0 && FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
				const float Su = FMath::FloorToFloat(P.W / 1000.f + .0005f);
				const float HalfX = Su * .5f, HalfZ = (P.W - Su * 1000.f) * .5f;
				const float X = P.X - Packet.Tee.X, Z = P.Z - Packet.Tee.Z;
				const int32 X0 = FMath::Max(0, Bin(X - HalfX - PathMargin));
				const int32 X1 = FMath::Min(Side - 1, Bin(X + HalfX + PathMargin));
				const int32 Z0 = FMath::Max(0, Bin(Z - HalfZ - PathMargin));
				const int32 Z1 = FMath::Min(Side - 1, Bin(Z + HalfZ + PathMargin));
				for (int32 IZ = Z0; IZ <= Z1; ++IZ)
					for (int32 IX = X0; IX <= X1; ++IX)
						PathBins[IZ * Side + IX].Emplace(P.X, HalfX, P.Z, HalfZ);
			}
			auto PathDist = [&](float X, float Z) -> float
			{
				const int32 IX = Bin(X - Packet.Tee.X), IZ = Bin(Z - Packet.Tee.Z);
				if (IX < 0 || IZ < 0 || IX >= Side || IZ >= Side) return PathMargin;
				float BestSq = PathMargin * PathMargin;
				for (const FVector4f& P : PathBins[IZ * Side + IX])
				{
					const float DX = FMath::Max(0.f, FMath::Abs(X - P.X) - P.Y);
					const float DZ = FMath::Max(0.f, FMath::Abs(Z - P.Z) - P.W);
					BestSq = FMath::Min(BestSq, DX * DX + DZ * DZ);
					if (BestSq == 0.f) break;
				}
				return FMath::Sqrt(BestSq);
			};
			auto Hash01 = [](int32 X, int32 Z, int32 S) -> float
			{
				uint32 H = (uint32)(X * 73856093) ^ (uint32)(Z * 19349663) ^ (uint32)(S * 83492791);
				H = (H ^ (H >> 13)) * 1274126177u;
				return (float)((H ^ (H >> 16)) & 0xFFFFu) / 65535.f;
			};
			auto Q8 = [](float V) -> uint32 { return (uint32)FMath::Clamp(FMath::RoundToInt(V / 7.f), 0, 36); };
			TMap<uint32, TArray<FTransform>> BladeGroups;
			int32 TuftCount = 0, BladeCount = 0;
			// Sparse clustered tufts: only near path edges, terrace steps and the fence line; never in the aim lane.
			const bool bNoGrass = FParse::Param(FCommandLine::Get(), TEXT("HqNoGrass"));
			TSet<int64> StepCells;
			auto CellKey = [](int32 X, int32 Z) -> int64 { return ((int64)X << 32) ^ (uint32)Z; };
			{
				TMap<int64, float> CellH;
				for (const FVector4f& Q : GrassTopQuads) CellH.Add(CellKey(FMath::FloorToInt(Q.X), FMath::FloorToInt(Q.Z)), Q.Y);
				for (const TPair<int64, float>& C : CellH)
				{
					if ((++BinCursor & 255) == 0 && FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
					const int32 X = (int32)(C.Key >> 32), Z = (int32)(uint32)C.Key;
					for (int32 OX = -1; OX <= 1; OX++) for (int32 OZ = -1; OZ <= 1; OZ++)
					{
						const float* H = CellH.Find(CellKey(X + OX, Z + OZ));
						if (H && FMath::Abs(*H - C.Value) > 0.35f) { StepCells.Add(CellKey(X, Z)); }
					}
				}
			}
			for (int32 QI = 0; QI < GrassTopQuads.Num() && !bNoGrass && TuftCount < 2800; QI++)
			{
				if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
				const FVector4f& Q = GrassTopQuads[QI];
				const FColor GC = GrassTopCols[QI];
				const float Su = FMath::FloorToFloat(Q.W / 1000.f + 0.0005f);
				const float Sv = Q.W - Su * 1000.f;
				const int32 NX = FMath::Max(1, FMath::CeilToInt(Su / 0.5f));
				const int32 NZ = FMath::Max(1, FMath::CeilToInt(Sv / 0.5f));
				for (int32 IX = 0; IX < NX && TuftCount < 2800; IX++)
				{
					if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
					for (int32 IZ = 0; IZ < NZ && TuftCount < 2800; IZ++)
					{
						const float CX = Q.X - Su * 0.5f + (IX + 0.5f) * Su / NX;
						const float CZ = Q.Z - Sv * 0.5f + (IZ + 0.5f) * Sv / NZ;
						const float DX = CX - Packet.Tee.X, DZ = CZ - Packet.Tee.Z;
						const float Dist = FMath::Sqrt(DX * DX + DZ * DZ);
						if (Dist > 42.f || DZ > 4.f) continue;
						const int32 HX = FMath::RoundToInt(CX * 7.f), HZ = FMath::RoundToInt(CZ * 7.f);
						const float PD = PathDist(CX, CZ);
						const bool bPathEdge = PD > 0.45f && PD < 1.6f;
						const bool bFence = FMath::Abs(CX + 9.6f) < 1.1f && CZ < -11.f && CZ > -37.f;
						const bool bStep = StepCells.Contains(CellKey(FMath::FloorToInt(CX), FMath::FloorToInt(CZ)));
						if (!bPathEdge && !bFence && !bStep) continue;
						// clumps: keep only patchy groups
						const float Clump = 0.5f + 0.5f * FMath::Sin(CX * 0.9f + 1.7f * FMath::Sin(CZ * 0.7f)) * FMath::Cos(CZ * 1.1f);
						if (Clump < 0.45f || Hash01(HX, HZ, 1) > 0.55f) continue;
						const float TX = CX + (Hash01(HX, HZ, 2) - 0.5f) * 0.3f;
						const float TZ = CZ + (Hash01(HX, HZ, 3) - 0.5f) * 0.3f;
						if (PathDist(TX, TZ) < 0.4f) continue;
						if (FMath::Abs(TX - Packet.Tee.X) < 3.6f) continue; // aim lane
						const int32 Blades = 6 + (int32)(Hash01(HX, HZ, 4) * 6.99f);
						TuftCount++;
						for (int32 BI = 0; BI < Blades; BI++)
						{
							const float A = Hash01(HX, HZ, 10 + BI) * 6.2832f;
							const float Rad = 0.02f + 0.08f * Hash01(HX, HZ, 30 + BI);
							const float BX = TX + FMath::Cos(A) * Rad;
							const float BZ = TZ + FMath::Sin(A) * Rad;
							const float BH = 0.07f + 0.08f * Hash01(HX, HZ, 50 + BI); // <= 0.15 m
							const float BW = 0.022f + 0.010f * Hash01(HX, HZ, 70 + BI);
							const float Var = 0.94f + 0.12f * Hash01(HX, HZ, 90 + BI);
							const float TiltP = (Hash01(HX, HZ, 110 + BI) - 0.5f) * 26.f;
							const float TiltR = (Hash01(HX, HZ, 130 + BI) - 0.5f) * 26.f;
							const float Yaw = Hash01(HX, HZ, 150 + BI) * 180.f;
							const uint32 KeyLo = Q8(GC.R * Var) | (Q8(GC.G * Var) << 8) | (Q8(GC.B * Var) << 16);
							const FRotator Rot(TiltP, Yaw, TiltR);
							const FVector Up = Rot.RotateVector(FVector(0, 0, 1));
							const FVector Base = Hq::ToUnreal(BX, Q.Y - 0.01f, BZ);
							BladeGroups.FindOrAdd(KeyLo).Add(FTransform(Rot, Base + Up * (BH * 50.f), FVector(BW, BW, BH)));
							BladeCount++;
						}
					}
				}
			}
			UE_LOG(LogTemp, Display, TEXT("VOXEL_GRASS_TUFTS: tufts=%d blades=%d groups=%d grassQuads=%d pathQuads=%d"), TuftCount, BladeCount, BladeGroups.Num(), GrassTopQuads.Num(), PathTopQuads.Num());
			if (CubeMesh)
			{
				for (TPair<uint32, TArray<FTransform>>& G : BladeGroups)
				{
					if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
					const FColor Col((uint8)FMath::Min(255u, (G.Key & 0xFF) * 7), (uint8)FMath::Min(255u, ((G.Key >> 8) & 0xFF) * 7), (uint8)FMath::Min(255u, ((G.Key >> 16) & 0xFF) * 7), 255);
					UInstancedStaticMeshComponent* ISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(Col), false, 0.90f, false), false);
					ISM->SetCastShadow(false);
					ISM->SetCullDistances(0, 4000);
					ISM->AddInstances(G.Value, false, false);
				}
				auto SpawnFlowerISM = [&](const TArray<FTransform>& List, const FColor& Col)
				{
					if (List.Num() == 0) return;
					UInstancedStaticMeshComponent* ISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(Col), false, 0.30f, false), false);
					ISM->SetCastShadow(false);
					ISM->SetCullDistances(0, 6000);
					ISM->AddInstances(List, false, false);
				};
				SpawnFlowerISM(WildflowerYellow, FColor(255, 214, 48));
				SpawnFlowerISM(WildflowerPink, FColor(246, 112, 160));
			}
		}
	}

	// 1B. Lush Striped Emerald Voxel Fairway & Rolling Meadow Backdrop (matches magical Blockkaos cards!)
	const bool bIsStory = Packet.Mode.Equals(TEXT("story"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/story/"));
	const bool bIsBomb = Packet.Mode.Equals(TEXT("bomb"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/bomb/"));
	const bool bIsRange = bRangeSight = Packet.Mode.Equals(TEXT("range"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/range/"));
	const bool bZombieRange = Packet.Mechanic.Contains(TEXT("zombie"), ESearchCase::IgnoreCase);
	const float TargetZ = FMath::Min(-72.f, Packet.Target.Z);

	if (Packet.Chunks.Num() == 0)
	{
		// Pass 3 non-fluorescent natural moss/emerald/olive PBR voxel grass (MatChannel 0.30 grass, 0.08 stone/earth)
		UInstancedStaticMeshComponent* StripeLightISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(50, 80, 38)), false, 0.30f, false), false);
		UInstancedStaticMeshComponent* StripeDarkISM  = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(42, 68, 32)), false, 0.30f, false), false);
		UInstancedStaticMeshComponent* MeadowISM      = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(40, 66, 32)), false, 0.30f, false), false);
		UInstancedStaticMeshComponent* MossTerrISM    = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(52, 82, 40)), false, 0.30f, false), true);
		UInstancedStaticMeshComponent* HillDirtISM    = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(98, 72, 48)), false, 0.08f, false), true);
		UInstancedStaticMeshComponent* LanternISM     = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 198, 86)), true), false);
		UInstancedStaticMeshComponent* PostISM        = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(96, 68, 42)), false, 0.55f), true);

		TArray<FTransform> SL, SD, MD, MT, HD, LT, PT;
		MD.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(0.f, -0.55f, -110.f), FVector(380.f, 420.f, 1.0f)));
		for (int32 s = 0; s < 26; s++)
		{
			const float StripeZ = 22.f - s * 8.f;
			const FTransform Tr(FRotator::ZeroRotator, Hq::ToUnreal(0.f, -0.14f, StripeZ), FVector(8.f, 36.f, 0.22f));
			if (s % 2 == 0) SL.Add(Tr); else SD.Add(Tr);
		}
		// Multi-tiered terraced mossy voxel embankments on both flanks (ZERO single-box mounds!)
		for (int32 h = 0; h < 16; h++)
		{
			const float Side = (h % 2 == 0) ? -1.f : 1.f;
			const float HZ = -10.f - h * 13.f;
			const float HX = Side * (38.f + (h % 3) * 12.f);
			const float BaseW = 24.f + (h % 3) * 7.f;
			for (int32 tier = 0; tier < 3; tier++)
			{
				const float W = BaseW * (1.0f - tier * 0.24f);
				const float Y = tier * 2.2f;
				HD.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(HX + Side * tier * 2.5f, Y + 0.8f, HZ), FVector(W, W, 1.6f)));
				MT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(HX + Side * tier * 2.5f, Y + 1.85f, HZ), FVector(W * 1.02f, W * 1.02f, 0.65f)));
			}
		}
		// Warm voxel lantern posts framing the tee corridor
		for (int32 lp = 0; lp < 3; lp++)
		{
			const float LZ = 1.f - lp * 13.f;
			for (float Side : { -18.5f, 18.5f })
			{
				PT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(Side, 1.3f, LZ), FVector(0.45f, 0.45f, 2.6f)));
				LT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(Side, 2.85f, LZ), FVector(0.65f, 0.65f, 0.65f)));
			}
		}
		StripeLightISM->AddInstances(SL, false, false);
		StripeDarkISM->AddInstances(SD, false, false);
		MeadowISM->AddInstances(MD, false, false);
		MossTerrISM->AddInstances(MT, false, false);
		HillDirtISM->AddInstances(HD, false, false);
		PostISM->AddInstances(PT, false, false);
		LanternISM->AddInstances(LT, false, false);
	}

	// 1C. Legacy PBR Voxel Landmarks (ONLY for non-chunked fallback scenes — BKVX v2 worlds author their own landmarks!)
	if (Packet.Chunks.Num() == 0)
	{
		// Wooden voxel fence lining the tee flanks (X = +-17m)
		for (int32 f = 0; f < 5; f++)
		{
			const float FZ = 2.f - f * 6.5f;
			SpawnVoxelStatic(TEXT("/Game/VoxelMeadow/Meshes/SM_Mod_Fence_Wood.SM_Mod_Fence_Wood"), -17.5f, 0.f, FZ, 1.75f, 90.f, 0.08f, true);
			SpawnVoxelStatic(TEXT("/Game/VoxelMeadow/Meshes/SM_Mod_Fence_Wood.SM_Mod_Fence_Wood"),  17.5f, 0.f, FZ, 1.75f, 90.f, 0.08f, true);
		}
		// Cozy meadow props near the tee
		SpawnVoxelStatic(TEXT("/Game/VoxelMeadow/Meshes/SM_Picnic.SM_Picnic"), -22.f, 0.f, -8.f, 1.8f, 25.f, 0.05f, true);
		SpawnVoxelStatic(TEXT("/Game/VoxelMeadow/Meshes/SM_HayBale_Round.SM_HayBale_Round"), 22.f, 0.f, -10.f, 2.0f, 15.f, 0.05f, true);
		SpawnVoxelStatic(TEXT("/Game/VoxelMeadow/Meshes/SM_Signpost.SM_Signpost"), 16.5f, 0.f, -4.f, 2.6f, -30.f, 0.05f, true);

		// Lush VoxelMeadow trees, bushes, rocks & wildflower clusters along both flanks
		const TCHAR* FlowerList[] = {
			TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Lavender.SM_Flowers_Lavender"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Daisy.SM_Flowers_Daisy"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Blue.SM_Flowers_Blue"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Mushrooms_Red.SM_Mushrooms_Red"),
		};
		for (int32 i = 0; i < 20; i++)
		{
			const float Side = (i % 2 == 0) ? -1.f : 1.f;
			const float TZ = -10.f - (i / 2) * 14.5f;
			const float TX = Side * (24.5f + ((i * 7) % 18));
			SpawnVoxelStatic(FlowerList[i % 4], TX - Side * 4.2f, 0.f, TZ + 2.5f, 1.35f, i * 31.f, 0.05f, false);
			if (i % 3 == 0)
			{
				SpawnVoxelStatic(TEXT("/Game/VoxelMeadow/Meshes/SM_Bush_Lilac.SM_Bush_Lilac"), TX - Side * 5.2f, 0.f, TZ - 2.0f, 2.2f, i * 23.f, 0.1f, false);
			}
		}

		// Hero Spinning Voxel Windmill on the scenic ridge!
		const float WmX = bIsBomb ? 38.f : -34.f;
		const float WmZ = bIsBomb ? -64.f : -52.f;
		SpawnVoxelSkel(
			TEXT("/Game/Fab/Voxel/Windmill/low_poly_windmill/SkeletalMeshes/low_poly_windmill.low_poly_windmill"),
			TEXT("/Game/Fab/Voxel/Windmill/low_poly_windmill/SkeletalMeshes/low_poly_windmill_Anim.low_poly_windmill_Anim"),
			WmX, 0.f, WmZ, 17.5f, bIsBomb ? -145.f : -35.f, 0.2f);

		// Cozy Voxel Cabin + Watchtower + Mushroom House + Well
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_Cabin_A.SM_Cabin_A"), 32.f, 0.f, -38.f, 10.5f, -130.f, 0.3f, true);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_Well.SM_Well"), 26.f, 0.f, -28.f, 3.8f, 20.f, 0.1f, true);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_Watchtower.SM_Watchtower"), -42.f, 0.f, -86.f, 17.f, 35.f, 0.4f, true);
		SpawnVoxelStatic(MushroomHouse, -28.f, 0.f, -28.f, 7.6f, 55.f, 0.2f, true);

		if (bIsBomb)
		{
			SpawnVoxelStatic(TEXT("/Game/VoxelHalloween/Meshes/SM_Farmhouse.SM_Farmhouse"), -38.f, 0.f, -54.f, 12.f, 45.f, 0.3f, true);
			SpawnVoxelStatic(TEXT("/Game/VoxelHalloween/Meshes/SM_Witch_Cottage.SM_Witch_Cottage"), 44.f, 0.f, -92.f, 11.5f, -120.f, 0.3f, true);
		}

		// Glowing Enchanted Crystal Cave & Ice Crystal Outcrops on both rocky flanks!
		SpawnVoxelStatic(TEXT("/Game/VoxelMeadow/Meshes/SM_Rock_Large.SM_Rock_Large"), 29.f, 0.f, -62.f, 6.5f, 15.f, 0.4f, true);
		SpawnVoxelStatic(CrystalCave, 25.5f, 0.f, -60.f, 5.4f, -30.f, 0.1f, false);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_IceCrystal_Cyan.SM_IceCrystal_Cyan"), -27.f, 0.f, -68.f, 5.2f, 20.f, 0.1f, false);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_IceCrystal_Violet.SM_IceCrystal_Violet"), 31.f, 0.f, -78.f, 4.8f, -15.f, 0.1f, false);

		
		// Wave D Hero Voxel Waterfall & Turquoise Creek on Left Ridge Flank + Stone Keep on Right Ridge!
		{
			UInstancedStaticMeshComponent* WfRockISM  = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(86, 96, 108)), false, 0.08f, false), true);
			UInstancedStaticMeshComponent* WfMossISM  = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(48, 78, 38)), false, 0.30f, false), true);
			UInstancedStaticMeshComponent* WfWaterISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(46, 198, 224)), true), false);
			UInstancedStaticMeshComponent* WfFoamISM  = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(228, 246, 255)), true), false);
			UInstancedStaticMeshComponent* KeepISM    = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(118, 122, 130)), false, 0.08f, false), true);
			UInstancedStaticMeshComponent* BannerISM  = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(214, 42, 52)), false, 0.95f, false), false);

			TArray<FTransform> WR, WM, WW, WF, KP, BN;
			// Stepped rocky waterfall cliff on left flank (X = -38..-26, Z = -76..-54)
			for (int32 step = 0; step < 9; step++)
			{
				const float Y = step * 2.1f + 1.0f;
				const float W = 16.f - step * 1.1f;
				WR.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(-36.f - step * 0.8f, Y, -66.f), FVector(14.f - step * 0.6f, W, 2.2f)));
				if (step % 2 == 1)
					WM.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(-35.f - step * 0.8f, Y + 1.1f, -66.f), FVector(12.f - step * 0.5f, W * 0.88f, 0.55f)));
			}
			// Cascading 2-channel turquoise waterfall stream + white splash mist + turquoise creek
			for (int32 wi = 0; wi < 12; wi++)
			{
				const float WY = 1.0f + wi * 1.55f;
				const float WX = -28.5f - wi * 0.38f;
				WW.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(WX, WY, -64.5f), FVector(3.2f, 1.3f, 1.7f)));
				WW.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(WX - 0.6f, WY - 0.4f, -68.0f), FVector(2.2f, 1.1f, 1.6f)));
			}
			for (int32 fi = 0; fi < 10; fi++)
			{
				const float FX = -27.5f + ((fi % 3) - 1) * 1.8f;
				const float FZ = -63.f - fi * 0.8f;
				WF.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(FX, 0.65f + (fi % 2) * 0.55f, FZ), FVector(1.6f, 1.6f, 1.2f)));
			}
			// Winding turquoise voxel creek along left meadow edge
			for (int32 ci = 0; ci < 14; ci++)
			{
				const float CZ = -58.f + ci * 3.8f;
				const float CX = -24.5f + FMath::Sin(ci * 0.45f) * 2.8f;
				WW.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX, 0.04f, CZ), FVector(4.2f, 4.8f, 0.25f)));
			}
			// Stately stepped voxel stone castle keep on right alpine ridge (X = +46, Z = -98)
			KP.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(46.f, 7.0f, -98.f), FVector(14.f, 14.f, 14.f)));
			KP.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(46.f, 16.5f, -98.f), FVector(10.f, 10.f, 7.f)));
			for (float CX : { -6.5f, 6.5f })
			{
				for (float CZ : { -6.5f, 6.5f })
				{
					KP.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(46.f + CX, 12.f, -98.f + CZ), FVector(3.8f, 3.8f, 24.f)));
					BN.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(46.f + CX, 25.5f, -98.f + CZ), FVector(0.35f, 2.2f, 3.2f)));
				}
			}
			WfRockISM->AddInstances(WR, false, true, false);
			WfMossISM->AddInstances(WM, false, true, false);
			WfWaterISM->AddInstances(WW, false, true, false);
			WfFoamISM->AddInstances(WF, false, true, false);
			KeepISM->AddInstances(KP, false, true, false);
			BannerISM->AddInstances(BN, false, true, false);
		}

		// Sculpted Multi-Puff 3D Cumulus Voxel Clouds across the Blockkaos sky!
		{
			UInstancedStaticMeshComponent* CloudTopISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(232, 241, 252)), true, 0.95f), false);
			UInstancedStaticMeshComponent* CloudBotISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(167, 193, 224)), true, 0.95f), false);
			TArray<FTransform> CT, CB;
			for (int32 Ci = 0; Ci < 18; Ci++)
			{
				const float CX = -185.f + (float)((Ci * 73) % 370);
				const float CZ = -45.f - (float)((Ci * 37) % 250);
				const float CY = 66.f + (float)((Ci * 19) % 44);
				const float CW = 16.f + (float)(Ci % 4) * 5.f;
				const float CD = 10.f + (float)(Ci % 3) * 3.5f;
				CB.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX, CY - 0.8f, CZ), FVector(CD * 0.92f, CW * 0.95f, 2.0f)));
				CT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX, CY + 1.4f, CZ), FVector(CD, CW, 3.2f)));
				CT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX - CW * 0.28f, CY + 3.6f, CZ + 1.2f), FVector(CD * 0.68f, CW * 0.46f, 3.0f)));
				CT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX + CW * 0.16f, CY + 4.8f, CZ - 1.0f), FVector(CD * 0.62f, CW * 0.44f, 3.8f)));
				CT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX + CW * 0.34f, CY + 2.8f, CZ + 0.8f), FVector(CD * 0.52f, CW * 0.32f, 2.4f)));
			}
			CloudTopISM->AddInstances(CT, false, true, false);
			CloudBotISM->AddInstances(CB, false, true, false);
		}

		// Pass 3 Fine-Scale Stepped PBR Voxel Horizon Mountain Panorama (12 terraced strata per peak, ZERO giant boxes!)
		const float MtnZ = FMath::Min(-215.f, TargetZ - 115.f);
		{
			UInstancedStaticMeshComponent* FootISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(44, 92, 42)), false, 0.30f, false), false);
			UInstancedStaticMeshComponent* RockISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(102, 94, 84)), false, 0.08f, false), false);
			UInstancedStaticMeshComponent* MidISM  = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(126, 118, 106)), false, 0.08f, false), false);
			UInstancedStaticMeshComponent* SnowISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(246, 248, 252)), false, 0.95f, false), false);
			TArray<FTransform> TF, TR, TM, TS;
			for (int32 pi = 0; pi < 20; pi++)
			{
				const float Frac = ((float)pi / 19.f) * 2.f - 1.f;
				const float PX = Frac * 310.f;
				const float PZ = MtnZ - 35.f - (float)((pi * 31) % 90);
				const float Mod = 0.62f + 0.52f * FMath::Abs(FMath::Sin(pi * 1.19f));
				const float PH = (74.f + (float)((pi * 23) % 54)) * Mod;
				const float BW = 58.f + (float)((pi * 19) % 34);
				const float Sh = ((pi % 2 == 0) ? 1.f : -1.f) * BW * 0.20f;
				constexpr int32 Steps = 12;
				const float StepH = PH / (float)Steps;
				for (int32 st = 0; st < Steps; st++)
				{
					const float Fr = (float)st / (float)(Steps - 1);
					const float W = BW * 0.62f * FMath::Pow(1.0f - Fr * 0.84f, 1.15f);
					const float D = W * 0.82f;
					const float Y = st * StepH + StepH * 0.5f - 4.f;
					const float OX = Sh * Fr + FMath::Sin(st * 1.7f + pi) * W * 0.14f;
					const FTransform TrMain(FRotator::ZeroRotator, Hq::ToUnreal(PX + OX, Y, PZ), FVector(D, W, StepH + 0.6f));
					auto Push = [&](const FTransform& T, float FVal) {
						if (FVal < 0.34f) TF.Add(T);
						else if (FVal < 0.58f) TR.Add(T);
						else if (FVal < 0.76f) TM.Add(T);
						else TS.Add(T);
					};
					Push(TrMain, Fr);
					// Staggered flanking ridge shoulders break up flat vertical walls into craggy alpine silhouettes!
					if (st < Steps - 3)
					{
						const float SideS = ((st + pi) % 2 == 0) ? 1.f : -1.f;
						const FTransform TrSh(FRotator::ZeroRotator, Hq::ToUnreal(PX + OX + SideS * W * 0.52f, Y - StepH * 0.35f, PZ + 4.f), FVector(D * 0.72f, W * 0.58f, StepH + 0.5f));
						Push(TrSh, FMath::Max(0.f, Fr - 0.10f));
					}
				}
			}
			FootISM->AddInstances(TF, false, true, false);
			RockISM->AddInstances(TR, false, true, false);
			MidISM->AddInstances(TM, false, true, false);
			SnowISM->AddInstances(TS, false, true, false);
		}
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_A_Snow.SM_Cliff_A_Snow"), -105.f, 0.f, MtnZ + 12.f, 44.f,  15.f, 2.f, false);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_B_Snow.SM_Cliff_B_Snow"),  -46.f, 0.f, MtnZ - 8.f,  52.f, -10.f, 2.f, false);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_C_Snow.SM_Cliff_C_Snow"),   44.f, 0.f, MtnZ - 6.f,  50.f,  25.f, 2.f, false);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_A_Snow.SM_Cliff_A_Snow"),  106.f, 0.f, MtnZ + 14.f, 42.f, -20.f, 2.f, false);
		// Animated Cube Pets cheering near the tee meadow!
		SpawnVoxelSkel(
			TEXT("/Game/Fab/Voxel/Pets/Bunny/Bunny/SkeletalMeshes/Bunny.Bunny"),
			TEXT("/Game/Fab/Voxel/Pets/Bunny/Bunny/SkeletalMeshes/BunnyJump.BunnyJump"),
			-13.5f, 0.f, -11.f, 1.5f, 55.f, 0.02f);
		SpawnVoxelSkel(
			TEXT("/Game/Fab/Voxel/Pets/Chick/Chick/SkeletalMeshes/Chick.Chick"),
			TEXT("/Game/Fab/Voxel/Pets/Chick/Chick/SkeletalMeshes/ChickJump.ChickJump"),
			13.5f, 0.f, -13.f, 1.3f, -65.f, 0.02f);
		if (bIsStory)
		{
			SpawnVoxelSkel(
				TEXT("/Game/Fab/Voxel/Pets/Ladybug/Ladybug/SkeletalMeshes/Ladybug.Ladybug"),
				TEXT("/Game/Fab/Voxel/Pets/Ladybug/Ladybug/SkeletalMeshes/LadybugJump.LadybugJump"),
				-14.5f, 0.f, -18.f, 1.2f, 40.f, 0.02f);
		}

		// Real Animated Blocky Zombies on Blockkaos Range (especially Zombie Range!)
		if (bIsRange || bZombieRange)
		{
			SpawnVoxelSkel(
				TEXT("/Game/Fab/Voxel/Zombies/Hazmat/HazmatZombie/SkeletalMeshes/HazmatZombie.HazmatZombie"),
				TEXT("/Game/Fab/Voxel/Zombies/Hazmat/HazmatZombie/SkeletalMeshes/HazmatZombieidle.HazmatZombieidle"),
				-21.f, 0.f, -34.f, 2.8f, 35.f, 0.05f);
			SpawnVoxelSkel(
				TEXT("/Game/Fab/Voxel/Zombies/Nurse/NurseZombie/SkeletalMeshes/NurseZombie.NurseZombie"),
				TEXT("/Game/Fab/Voxel/Zombies/Nurse/NurseZombie/SkeletalMeshes/NurseZombieidle.NurseZombieidle"),
				21.5f, 0.f, -40.f, 2.8f, -40.f, 0.05f);
			SpawnVoxelSkel(
				TEXT("/Game/Fab/Voxel/Zombies/Prisoner/PrisonerZombie/SkeletalMeshes/PrisonerZombie.PrisonerZombie"),
				TEXT("/Game/Fab/Voxel/Zombies/Prisoner/PrisonerZombie/SkeletalMeshes/PrisonerZombieidle.PrisonerZombieidle"),
				-22.f, 0.f, -54.f, 2.8f, 25.f, 0.05f);
		}
	}

	if (!Paths.IsEmpty())
	{
		auto Assets = UAssetManager::GetStreamableManager().RequestAsyncLoad(Paths);
		while (Assets && !Assets->HasLoadCompleted() && !Assets->WasCanceled())
			co_await std::suspend_always{};
		for (auto& Place : Placements)
		{
			if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
			Place();
		}
	}

	if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
	// Chapter three has its own wind-scoured ridge instead of importing
	// the meadow cottages, farm props and pets on the first bridge frame.
	if (bEaglePass)
	{
		TArray<FTransform> Basalt, Snow, Beacons, Copper;
		auto Rock = [&](TArray<FTransform>& Pieces, float X,float Y,float Z,float W,float H,float D)
		{
			Pieces.Emplace(FRotator::ZeroRotator,Hq::ToUnreal(X,Y,Z),FVector(D,W,H));
		};
		FRandomStream Peaks(1709);
		for(int Side : {-1,1})
		{
			for(int K=0;K<26;K++)
			{
				const float X=Side*Peaks.FRandRange(44,76), Z=8-K*7;
				const float H=Peaks.FRandRange(8,20)+K*.75f;
				Rock(Basalt,X,H/2-2,Z,12,H+4,18);
				Rock(Snow,X,H,Z,12.5f,1.3f,18.5f);
				Rock(Basalt,X,H+2,Z,8,4,10);
				Rock(Snow,X,H+4,Z,8.5f,1.25f,10.5f);
			}
			for(int K=0;K<7;K++)
			{
				const float X=Side*(18+K*4), Z=-8-K*20,H=5+K*1.5f;
				Rock(Basalt,X,H/2,Z,1.6f,H,1.6f);
				Rock(Copper,X,H,Z,2.4f,.7f,2.4f);
				Rock(Beacons,X,H+1,Z,1.45f,1.6f,1.45f);
				Rock(Copper,X,H+2,Z,2,.55f,2);
				for(int J=1;J<=4;J++)
					Rock(Copper,X+Side*J,H-1.6f+.42f*J,Z,1.2f,2.4f-J*.38f,.4f);
			}
		}
		auto Place = [&](TArray<FTransform>& Pieces, FColor Tint, bool Glow)
		{
			auto* Instances=MakeISM(CubeMesh,MakeMat(FLinearColor::FromSRGBColor(Tint),Glow),false);
			Instances->AddInstances(Pieces,false,false);
		};
		Place(Basalt,FColor(61,77,112),false);
		Place(Snow,FColor(215,239,255),false);
		Place(Copper,FColor(216,102,37),false);
		Place(Beacons,FColor(255,190,53),true);
	}
	// The range uses the same resident block mesh as the targets. No first-use
	// skeletal animations or imported material permutations at the handoff.
	if (bStadium)
	{
		enum { Navy, Ivory, Ruby, Teal, Brass, Lamp, Count };
		TArray<FTransform> Rows[Count];
		auto Block = [&](int Tint, float X,float Y,float Z,float W,float H,float D)
		{
			Rows[Tint].Emplace(FRotator::ZeroRotator,Hq::ToUnreal(X,Y,Z),FVector(D,W,H));
		};
		FRandomStream Fans(387);
		for(int Side : {-1,1})
		{
			const int Club = Side<0 ? Ruby : Teal;
			for(int K=0;K<11;K++)
			{
				const float X=Side*(24+K*5), Z=-19-K*18, H=9+K*.9f;
				for(int J=0;J<5;J++)
				{
					const float U=X+Side*J*2;
					Block(J%2?Club:Navy,U,J*.85f,Z,2.1f,2+1.7f*J,17);
					for(int N=0;N<9;N++)
					{
						const float V=Z-7+N*1.72f;
						const int Shirt=Fans.RandRange(1,4);
						Block(Shirt,U,1.52f+1.7f*J,V,.82f,1,1.13f);
						Block(Fans.RandRange(0,1)?Brass:Ivory,U,2.3f+1.7f*J,V,.74f,.74f,.74f);
					}
				}
				Block(Navy,X+Side*9,H*.5f,Z,1.4f,H,2);
				Block(Club,X+Side*6,H+1,Z,11,.85f,17);
				Block(Ivory,X+Side*.4f,H+1,Z,.65f,.85f,17);
				Block(Brass,X+Side*7,H+4,Z,.28f,6,.28f);
				Block(Club,X+Side*7,H+6,Z-2,.35f,2,4);
				for(int J=-2;J<=2;J++) Block(Lamp,X+Side*.3f,H+.25f,Z+J*3,.5f,.56f,1.4f);
			}
			// Twin fluted victory cups at the entrance.
			const float X=Side*15, Z=-13;
			Block(Navy,X,2,Z,3,4,3);
			Block(Ivory,X,4,Z,3.3f,.6f,3.3f);
			Block(Brass,X,5,Z,1,2,1);
			for(int J=0;J<4;J++) Block(Brass,X,6+J*.65f,Z,2+J*.6f,.68f,2+J*.6f);
			for(int S : {-1,1}) {
				Block(Brass,X+S*2.35f,7.36f,Z,.45f,1.75f,.6f);
				Block(Brass,X+S*1.85f,6.6f,Z,1.35f,.48f,.6f);
			}
		}
		const FColor Colours[Count] = {FColor(23,39,75),FColor(243,239,213),FColor(203,32,63),FColor(0,151,169),FColor(255,172,26),FColor(255,231,141)};
		for(int I=0;I<Count;I++)
		{
			auto* Group = MakeISM(CubeMesh,MakeMat(FLinearColor::FromSRGBColor(Colours[I]),I==Lamp),false);
			Group->AddInstances(Rows[I],false,false);
		}
	}
	// 2. Instanced Voxel Mobs (500 mobs in 4 draw calls!)
	if (Packet.Mobs.Num() > 0)
	{
		MobInkISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(23, 24, 55)), false), false);
		MobTrimISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 197, 50)), false), false);
		MobHeadISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(88, 198, 72)), false), true);
		MobTorsoISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(38, 148, 184)), false), true);
		MobLegsISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(58, 66, 128)), false), true);
		MobArmsISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(82, 182, 66)), false), true);

		Mobs.Reserve(Packet.Mobs.Num());
		for (int32 I = 0; I < Packet.Mobs.Num(); I++)
		{
			const FHqVoxelMobInit& Src = Packet.Mobs[I];
			FHqVoxelMobRuntime M;
			M.Id = Src.Id;
			M.Kind = Src.Kind;
			M.Pos = Hq::ToUnreal(Src.X, Src.Y, Src.Z);
			M.YawDeg = FMath::RadiansToDegrees(Src.Yaw);
			M.Scale = FMath::Max(0.5f, Src.Scale);
			M.bAlive = true;
			M.bBlasted = false;
			MobIndexById.Add(M.Id, I);
			Mobs.Add(M);
		}
		SyncMobsISM();
	}

	// 3. Pooled tumbling debris, glowing shockwaves, and native glowing fireworks sparks!
	if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
	AimRim = MakeISM(CubeMesh, MakeMat(FLinearColor(.006f,.009f,.02f), false, .08f, false), false);
	const bool bBombAim = StageId.StartsWith(TEXT("bomb-"));
	AimGold = MakeISM(CubeMesh, MakeMat(StageId == TEXT("bomb-01-cabin") ? FLinearColor(1.f,.82f,.16f) : bBombAim ? FLinearColor(.83f,.96f,1.f) : FLinearColor(1.f,.63f,.045f), true), false);
	DebrisISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 178, 52)), false), false);
	if (SphereMesh)
	{
		ShockwaveISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 152, 39)), true), false);
	}
	if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
	FireworkISM[0] = MakeISM(CubeMesh, MakeMat(bIsStory ? FLinearColor(1.f,.12f,.005f) : FLinearColor::FromSRGBColor(FColor(255, 224, 64)), true), false);
	FireworkISM[1] = MakeISM(CubeMesh, MakeMat(bIsStory ? FLinearColor::White : FLinearColor::FromSRGBColor(FColor(48, 240, 255)), true), false);
	FireworkISM[2] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 76, 188)), true), false);  // Magenta
	if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
	FxISM[0] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 250, 220)), true), false);   // flash
	FxISM[1] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 132, 24)), true), false);    // fireball
	FxISM[2] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 214, 90)), true), false);    // sparks
	FxISM[3] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(214, 189, 145)), false), false);     // warm beige dust
	FxISM[4] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(0xD2, 0xBE, 0x98)), true), false);  // dust: unlit warm beige
	FxISM[5] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(34, 26, 20)), false), false);     // crater/scorch
	// l01p flame: colour buckets, white-hot -> yellow -> orange -> dark smoke
	if (FPlatformTime::Seconds() >= Deadline) co_await std::suspend_always{};
	FlameISM[0] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(0xFF, 0xF6, 0xD8)), true), false);
	FlameISM[1] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(0xFF, 0xD2, 0x5A)), true), false);
	FlameISM[2] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(0xFF, 0x8A, 0x1E)), true), false);
	FlameISM[3] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(0x5A, 0x50, 0x48)), true), false);
	{
		UMaterialInterface* Soft = SphereMesh ? LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_BlastSoft.M_BlastSoft"), nullptr, LOAD_NoWarn | LOAD_Quiet) : nullptr;
		const FColor SoftColors[7] = { FColor(0xFF, 0xDA, 0x93), FColor(0xFF, 0xD0, 0x52), FColor(0xFF, 0x81, 0x26), FColor(0xDB, 0x49, 0x20), FColor(0xD9, 0xC6, 0xA0), FColor(0xA2, 0x8B, 0x70), FColor(0x82, 0x75, 0x67) };
		for (int32 I = 0; I < 7; I++)
		{
			SoftISM[I] = nullptr;
			if (!Soft) continue;
			UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(Soft, World);
			M->SetVectorParameterValue(TEXT("Tint"), FLinearColor::FromSRGBColor(SoftColors[I]));
			const bool bDust = I >= 4;
			M->SetScalarParameterValue(TEXT("Glow"), bDust ? 1.7f : (I == 0 ? 4.0f : (I == 1 ? 3.0f : (I == 2 ? 2.4f : 1.9f))));
			M->SetScalarParameterValue(TEXT("Opacity"), bDust ? 0.f : 0.92f);
			SoftISM[I] = MakeISM(SphereMesh, M, false);
			SoftISM[I]->SetTranslucentSortPriority(bDust ? -2 : (3 - I));
		}
		UE_LOG(LogTemp, Display, TEXT("VOXEL_SOFT: material=%s"), Soft ? TEXT("loaded") : TEXT("missing"));
	}

	// 4. Default crisp tee camera for instant viewing & -HqShot captures
	const bool bGlobe = Packet.Mechanic.Equals(TEXT("tnt-globe-500"), ESearchCase::IgnoreCase);
	const bool bMobs500 = Packet.Mechanic.Equals(TEXT("mobs-blast-500"), ESearchCase::IgnoreCase);
	if (bGlobe)
	{
		DefaultCamPos = Hq::ToUnreal(0.0, 18.0, 18.0);
		DefaultCamLook = Hq::ToUnreal(Packet.Target.X, Packet.Target.Y, Packet.Target.Z);
	}
	else if (bMobs500)
	{
		DefaultCamPos = Hq::ToUnreal(0.0, 19.0, 6.0);
		DefaultCamLook = Hq::ToUnreal(Packet.Target.X, 4.0, Packet.Target.Z);
	}
	else if (Packet.Key.Contains(TEXT("bomb-01-cabin")))
	{
		DefaultCamPos = Hq::ToUnreal(-2.6, 3.9, -30.6);
		DefaultCamLook = Hq::ToUnreal(0.3, 8.6, -60.0);
	}
	else
	{
		DefaultCamPos = Hq::ToUnreal(Packet.Tee.X, Packet.Tee.Y + 6.4, Packet.Tee.Z + 14.5);
		DefaultCamLook = Hq::ToUnreal(Packet.Target.X, Packet.Target.Y + 1.5, Packet.Target.Z);
	}

	bActive = true;
}

// Lock the sight to the actual objective ray. Place it in front of the
// scenery so a recessed switch is readable without changing collision.
void FHqVoxelEngine::UpdateAim(const FVector& Eye, const FVector& Look)
{
	if (!AimRim || !AimGold) return;
	const bool bFuse = StageId == TEXT("bomb-01-cabin");
	const bool bChime = StageId == TEXT("act1-village-gate");
	if (bAimVisible && (bFuse || bChime) && FlashOwner.IsValid())
	{
		if (!ObjectiveLight.IsValid())
		{
			auto* Key = NewObject<UPointLightComponent>(FlashOwner.Get());
			Key->SetupAttachment(FlashOwner->GetRootComponent());
			Key->SetMobility(EComponentMobility::Movable);
			Key->SetCastShadows(false);
			Key->SetLightColor(bFuse ? FLinearColor(1,.17f,.018f) : FLinearColor(1,.55f,.08f));
			Key->SetAttenuationRadius(bFuse ? 1180.f : 960.f);
			Key->RegisterComponent();
			ObjectiveLight = Key;
		}
		auto* Key = ObjectiveLight.Get();
		Key->SetWorldLocation(AimPoint + FVector::UpVector*(bFuse ? 335. : 120.) + (Eye-AimPoint).GetSafeNormal()*280.);
		Key->SetIntensity((bFuse ? 580000.f : 115000.f)*(1.f+.17f*FMath::Sin(5.*FPlatformTime::Seconds())));
	}
	else if (ObjectiveLight.IsValid()) ObjectiveLight->SetIntensity(0.f);
	const FVector Ray = (AimPoint - Eye).GetSafeNormal();
	const FVector Forward = (Look - Eye).GetSafeNormal();
	if (!bAimVisible || FVector::DotProduct(Ray,Forward) < .55)
	{
		AimRim->SetVisibility(false);
		AimGold->SetVisibility(false);
		return;
	}
	const FRotator Facing = Forward.Rotation();
	const FVector Right = FRotationMatrix(Facing).GetUnitAxis(EAxis::Y);
	const FVector Up = FRotationMatrix(Facing).GetUnitAxis(EAxis::Z);
	const double AimTime = FMath::Fmod(FPlatformTime::Seconds(), 20. * PI);
	const FVector Centre = Eye + Ray * (240. / FVector::DotProduct(Ray,Forward));
	for (int32 Layer = 0; Layer < 2; ++Layer)
	{
		auto* Mesh = Layer ? AimGold : AimRim;
		Mesh->SetVisibility(true);
		TArray<FTransform> Pieces;
		const double Stroke = Layer ? 1.45 : 3.45;
		auto Bar = [&](double X, double Y, double W, double H)
		{
			const FVector Pos = Centre + Right * X + Up * Y - Forward * (Layer * 1.2);
			Pieces.Emplace(Facing, Pos, FVector(.009, (W + Stroke) * .01, (H + Stroke) * .01));
		};
		// In Bomb, frame the charge with a broken white octagon. Keep the
		// centre clear so the player sees the fuse right up to impact.
		if (StageId == TEXT("act1-village-gate") || StageId == TEXT("bomb-01-cabin"))
		{
			// Orbiting sparks flank the objective. Animate both layers from
			// the same clock, without spawning particles or changing collision.
			const bool bBell = StageId == TEXT("act1-village-gate");
			const double Time = AimTime;
			const double Radius = bBell ? 28. : 21. + 1.3 * FMath::Sin(Time * 3.);
			const double Width = Layer ? .88 : 1.45;
			Pieces.Reserve(48);
			// A shower of rising embers over the fuse, or motes tracing the sides of the bell.
			for(int32 J=0; J<(bFuse ? 16 : 8); ++J)
			{
				const double T = FMath::Frac(J*.618034 + AimTime*(bFuse ? 1.1 : .35));
				const double X = (J%2?1.:-1.)*(bFuse ? 3.+T*J : 26.+J*.8);
				const double Y = bFuse ? 22.+T*26. : -18.+T*49.;
				const double Size = .2 + FMath::Sin(T*PI)*(Layer ? 1.45 : 2.);
				Pieces.Emplace(Facing,Centre + Right*X + Up*Y - Forward*(Layer*.75),FVector(.005,Size*.01,Size*.016));
			}
			for (int32 I=0; I<32; ++I)
			{
				if (bBell && (I%16 < 5 || I%16 > 11)) continue;
				const double A = I*PI/16. + (bBell ? .06*FMath::Sin(Time*2.) : Time*.4);
				const FQuat Turn(Forward,A);
				const double R = I%4 ? Radius : Radius+3.1+FMath::Sin(2.*Time+I);
				const FVector Pos = Centre + Turn.RotateVector(Up)*R - Forward*(Layer*.75);
				const double Length = I%4 ? Radius*.19 : 1.6;
				Pieces.Emplace(Turn*Facing.Quaternion(),Pos,FVector(.006,(Length+Width*.5)*.01,Width*.01));
			}
		}
		else if (bRangeSight && StageId != TEXT("aerial"))
		{
			// A perspective landing ring with a downward chevron, visible over foliage.
			for (int32 I=0; I<24; ++I)
			{
				const double A = I*PI/12.;
				const FVector Offset = Right*(12.*FMath::Cos(A)) + Up*(3.*FMath::Sin(A));
				const double Angle = FMath::Atan2(3.*FMath::Cos(A), -12.*FMath::Sin(A));
				Pieces.Emplace(FQuat(Forward,Angle)*Facing.Quaternion(), Centre+Offset-Forward*(Layer*1.2), FVector(.009, (.8+Stroke)*.01, Stroke*.01));
			}
			for (int32 Side : {-1,1})
				Pieces.Emplace(FQuat(Forward, Side*PI/4.)*Facing.Quaternion(), Centre+Up*10.+Right*(Side*3.)-Forward*(Layer*1.2), FVector(.009,(8.+Stroke)*.01,Stroke*.01));
		}
		else if (StageId.StartsWith(TEXT("bomb-")))
		{
			for (int32 I = 0; I < 8; ++I)
			{
				const FQuat Turn(Forward, I * PI / 4.);
				const FVector Pos = Centre + Turn.RotateVector(Up) * 10.6 - Forward * (Layer * 1.2);
				Pieces.Emplace(Turn * Facing.Quaternion(), Pos, FVector(.009, (5.1 + Stroke) * .01, Stroke * .01));
			}
		}
		else for (int32 X : {-1,1}) for (int32 Y : {-1,1})
		{
			const double Edge = StageId == TEXT("aerial") ? 13. : StageId == TEXT("act1-village-gate") ? 12. : 7.;
			Bar(X*(Edge-1.7), Y*Edge, 3.4, 0.);
			Bar(X*Edge, Y*(Edge-1.7), 0., 3.4);
		}
		if (StageId != TEXT("bomb-01-cabin") && StageId != TEXT("aerial") && StageId != TEXT("act1-village-gate") && StageId != TEXT("bomb-02-wrecking-walls")) Bar(0.,0.,1.4,1.4);
		if (!Mesh->GetInstanceCount()) Mesh->AddInstances(Pieces,false,false);
		else Mesh->BatchUpdateInstancesTransforms(0,Pieces,false,true,true);
	}
}

void FHqVoxelEngine::ApplyFrameDelta(const TSharedPtr<FJsonObject>& VoxelObj)
{
	if (!bActive || !VoxelObj.IsValid()) return;
	const TArray<TSharedPtr<FJsonValue>>* Aim = nullptr;
	bAimVisible = VoxelObj->TryGetArrayField(TEXT("aim"), Aim) && Aim && Aim->Num() == 3;
	if (bAimVisible) AimPoint = Hq::ToUnreal((*Aim)[0]->AsNumber(), (*Aim)[1]->AsNumber(), (*Aim)[2]->AsNumber());
	bool bKidsValue = false;
	if (VoxelObj->TryGetBoolField(TEXT("kids"), bKidsValue)) bKidsBlast = bKidsValue;

	// Only the primary charge or accumulated damage releases the structure.
	// Older recordings did not send a collapse decision.
	bool bCollapse = true;
	VoxelObj->TryGetBoolField(TEXT("collapse"), bCollapse);
	const bool bLocalHit = !bCollapse && UsesGolfBall() && !MechanicName.Contains(TEXT("500"));
	const TArray<TSharedPtr<FJsonValue>>* ExpArr = nullptr;
	VoxelObj->TryGetArrayField(TEXT("explosions"), ExpArr);
	FVector Impact = FVector::ZeroVector;
	if (bLocalHit && ExpArr && ExpArr->Num())
	{
		const auto& First = (*ExpArr)[0]->AsObject();
		if (First) Impact = Hq::ToUnreal(First->GetNumberField(TEXT("x")), First->GetNumberField(TEXT("y")), First->GetNumberField(TEXT("z")));
	}
	if (bCollapse && bBreached && !bCollapseDone)
	{
		// Rebuild only after prior damage. Missing wall sections must stay missing.
		PrepareColumnFall();
		bBreached = false;
	}
	const TArray<TSharedPtr<FJsonValue>>* RemArr = nullptr;
	if (VoxelObj->TryGetArrayField(TEXT("removed"), RemArr) && RemArr && RemArr->Num() > 0)
	{
		TArray<int32> Indices;
		Indices.Reserve(RemArr->Num());
		for (const TSharedPtr<FJsonValue>& V : *RemArr)
		{
			if (V.IsValid()) Indices.Add((int32)V->AsNumber());
		}
		if (LodgeMask.Num() != BuiltVoxels.Num()) ClassifyLodge();
		RemoveVoxelIndices(Indices, bLocalHit && ExpArr && ExpArr->Num() ? &Impact : nullptr);
	}

	const TArray<TSharedPtr<FJsonValue>>* MovArr = nullptr;
	if (VoxelObj->TryGetArrayField(TEXT("moved"), MovArr) && MovArr && MovArr->Num() >= 8)
	{
		MoveVoxels(*MovArr);
	}

	if (ExpArr)
	{
		for (const TSharedPtr<FJsonValue>& EV : *ExpArr)
		{
			const TSharedPtr<FJsonObject>* EO = nullptr;
			if (!EV.IsValid() || !EV->TryGetObject(EO) || !EO || !(*EO).IsValid()) continue;
			const FVector PosU = Hq::ToUnreal((*EO)->GetNumberField(TEXT("x")), (*EO)->GetNumberField(TEXT("y")), (*EO)->GetNumberField(TEXT("z")));
			const float RadiusM = (float)(*EO)->GetNumberField(TEXT("r"));
			const float Power = (float)(*EO)->GetNumberField(TEXT("p"));
			FString Kind = TEXT("bomb");
			(*EO)->TryGetStringField(TEXT("kind"), Kind);
			SpawnExplosion(PosU, RadiusM, Power, Kind);
		}
		if (!bLocalHit && ExpArr->Num() > 0) CollapseUnsupported();
	}

	const TArray<TSharedPtr<FJsonValue>>* MobArr = nullptr;
	if (VoxelObj->TryGetArrayField(TEXT("mobs"), MobArr) && MobArr && MobArr->Num() >= 6)
	{
		bool bChanged = false;
		for (int32 I = 0; I + 5 < MobArr->Num(); I += 6)
		{
			const uint32 Id = (uint32)(*MobArr)[I]->AsNumber();
			if (int32* FoundIdx = MobIndexById.Find(Id))
			{
				FHqVoxelMobRuntime& M = Mobs[*FoundIdx];
				if (!M.bBlasted)
				{
					M.Pos = Hq::ToUnreal((*MobArr)[I + 1]->AsNumber(), (*MobArr)[I + 2]->AsNumber(), (*MobArr)[I + 3]->AsNumber());
					M.YawDeg = FMath::RadiansToDegrees((float)(*MobArr)[I + 4]->AsNumber());
					M.bAlive = (*MobArr)[I + 5]->AsNumber() > 0.5;
					bChanged = true;
				}
			}
		}
		if (bChanged) SyncMobsISM();
	}
}

static void HqHideVoxelInstance(TMap<int32, UInstancedStaticMeshComponent*>& MatISMs, const TArray<int32>& VoxelMatByIndex, const TArray<int32>& VoxelInstByIndex, int32 VIdx, TSet<UInstancedStaticMeshComponent*>& Dirty);
// Story chapter animation channel: [idx, x, y, z, rotZ, sx, sy, sz] per voxel (game metres / radians / size multiplier).
// rotZ turns around the game Z axis (screen-plane swing seen from the tee). Scale 0 hides the voxel.
void FHqVoxelEngine::MoveVoxels(const TArray<TSharedPtr<FJsonValue>>& Arr)
{
	TSet<UInstancedStaticMeshComponent*> Dirty;
	for (int32 I = 0; I + 7 < Arr.Num(); I += 8)
	{
		const int32 VIdx = (int32)Arr[I]->AsNumber();
		if (!VoxelAlive.IsValidIndex(VIdx) || !VoxelAlive[VIdx]) continue;
		const int32 MatId = VoxelMatByIndex[VIdx];
		const int32 InstIdx = VoxelInstByIndex[VIdx];
		UInstancedStaticMeshComponent** Found = MatISMs.Find(MatId);
		if (!Found || !*Found) continue;
		const FVector PosU = Hq::ToUnreal(Arr[I + 1]->AsNumber(), Arr[I + 2]->AsNumber(), Arr[I + 3]->AsNumber());
		const float RotZ = (float)Arr[I + 4]->AsNumber();
		const FVector Mul((float)Arr[I + 7]->AsNumber(), (float)Arr[I + 5]->AsNumber(), (float)Arr[I + 6]->AsNumber());
		const FVector Sc = VoxelScale.IsValidIndex(VIdx) ? VoxelScale[VIdx] * Mul : Mul;
		// Unreal X = -game Z, so a game rotZ maps to a roll around Unreal X (negated).
		const FRotator Rot(0.f, 0.f, -FMath::RadiansToDegrees(RotZ));
		(*Found)->UpdateInstanceTransform(InstIdx, FTransform(Rot, PosU, Sc), false, false, true);
		Dirty.Add(*Found);
	}
	for (UInstancedStaticMeshComponent* ISM : Dirty) ISM->MarkRenderStateDirty();
}

void FHqVoxelEngine::RemoveVoxelIndices(const TArray<int32>& Indices, const FVector* Impact)
{
	TSet<UInstancedStaticMeshComponent*> Dirty;
	const FTransform Hidden(FRotator::ZeroRotator, FVector(0, 0, -100000.0), FVector::ZeroVector);

	for (int32 VIdx : Indices)
	{
		if (!VoxelAlive.IsValidIndex(VIdx) || !VoxelAlive[VIdx]) continue;
		VoxelAlive[VIdx] = false;
		if (LodgeMask.Num() != BuiltVoxels.Num()) ClassifyLodge();
		if (bColumnFall && IsLodgeVoxel(VIdx))
		{
			HqHideVoxelInstance(MatISMs, VoxelMatByIndex, VoxelInstByIndex, VIdx, Dirty);
			continue;
		}
		if (!Impact && IsLodgeVoxel(VIdx) && BuiltVoxels[VIdx].Y - BuiltVoxels[VIdx].Sy * 0.5f > 1.9f)
		{
			// Staged collapse: lodge blocks removed by the blast stay standing until their cluster is released.
			PendingLodge.AddUnique(VIdx);
			continue;
		}
		const auto& Hit = BuiltVoxels[VIdx];
		if (Impact && IsLodgeVoxel(VIdx)) bBreached = true;
		LaunchBlock(VIdx, Impact ? *Impact : (Hit.Flags & 64) ? Hq::ToUnreal(Hit.X, Hit.Y, Hit.Z) : Hq::ToUnreal(BlastTarget.X, BlastTarget.Y, BlastTarget.Z), false);
		const int32 MatId = VoxelMatByIndex[VIdx];
		const int32 InstIdx = VoxelInstByIndex[VIdx];
		if (UInstancedStaticMeshComponent** Found = MatISMs.Find(MatId))
		{
			if (*Found)
			{
				(*Found)->UpdateInstanceTransform(InstIdx, Hidden, false, false, false);
				Dirty.Add(*Found);
			}
		}
	}
	for (UInstancedStaticMeshComponent* ISM : Dirty)
	{
		ISM->MarkRenderStateDirty();
	}
}



static void HqHideVoxelInstance(TMap<int32, UInstancedStaticMeshComponent*>& MatISMs, const TArray<int32>& VoxelMatByIndex, const TArray<int32>& VoxelInstByIndex, int32 VIdx, TSet<UInstancedStaticMeshComponent*>& Dirty)
{
	const FTransform Hidden(FRotator::ZeroRotator, FVector(0, 0, -100000.0), FVector::ZeroVector);
	const int32 MatId = VoxelMatByIndex[VIdx];
	const int32 InstIdx = VoxelInstByIndex[VIdx];
	if (UInstancedStaticMeshComponent** Found = MatISMs.Find(MatId))
	{
		if (*Found) { (*Found)->UpdateInstanceTransform(InstIdx, Hidden, false, true, false); Dirty.Add(*Found); }
	}
}

void FHqVoxelEngine::LaunchBlock(int32 VIdx, const FVector& CenterU, bool bCollapse)
{
	if (!BuiltVoxels.IsValidIndex(VIdx)) return;
	const FHqVoxelItem& V = BuiltVoxels[VIdx];
	const bool bBarrel = !IsLodgeVoxel(VIdx);
	const int32 PoolCap = 6000;     // pooled lodge debris budget for L01 (clusters keep ~1.6 m pieces)
	const int32 BarrelCap = 60;     // barrel <= ~10 % of visible pieces
	if (bBarrel && BarrelDebrisSpawned >= BarrelCap) return;
	const int32 MatId = (int32)V.Mat;
	if (!DebrisMatISMs.Contains(MatId))
	{
		if (!OwnerWorld || !DebrisCubeMesh) return;
		UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(OwnerWorld);
		C->SetupAttachment(OwnerWorld->GetRootComponent());
		C->SetMobility(EComponentMobility::Movable);
		C->SetStaticMesh(DebrisCubeMesh);
		if (UInstancedStaticMeshComponent** Src = MatISMs.Find(MatId)) if (*Src) C->SetMaterial(0, (*Src)->GetMaterial(0));
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->SetCastShadow(false);
		C->RegisterComponent();
		DebrisMatISMs.Add(MatId, C);
	}
	const FVector PosU = Hq::ToUnreal(V.X, V.Y, V.Z);
	// SizeU axes: Unreal X = game z, Y = game x, Z = game y. Split into ~1 m pieces (never > 2 m).
	const float Sz3[3] = { V.Sz, V.Sx, V.Sy };
	int32 N[3];
	const float SplitM = bCollapse ? 3.0f : 1.0f;
	for (int32 k = 0; k < 3; k++) N[k] = FMath::Max(1, FMath::CeilToInt(Sz3[k] / SplitM - 0.01f));
	while (N[0] * N[1] * N[2] > (bCollapse ? 64 : 48)) { int32 m = (N[0] >= N[1] && N[0] >= N[2]) ? 0 : (N[1] >= N[2] ? 1 : 2); N[m] = FMath::Max(1, N[m] - 1); if (N[0] == 1 && N[1] == 1 && N[2] == 1) break; }
	const FVector Piece(Sz3[0] / N[0], Sz3[1] / N[1], Sz3[2] / N[2]);
	const int32 Total = N[0] * N[1] * N[2];
	// Pool full: reuse the oldest settled lodge piece so no removed block vanishes without a piece.
	auto AllocSlot = [&]() -> int32
	{
		if (bBarrel || LodgeDebrisSpawned < PoolCap) return -2; // add new
		int32 Best = -1; float BestLife = -1.f;
		for (int32 I = 0; I < Debris.Num(); I++)
			if (Debris[I].MatId >= 0 && !Debris[I].bBarrel && Debris[I].bSettled && Debris[I].Life > BestLife && Debris[I].TrackId != TrackIds[0] && Debris[I].TrackId != TrackIds[1] && Debris[I].TrackId != TrackIds[2]) { BestLife = Debris[I].Life; Best = I; }
		if (Best < 0)
			for (int32 I = 0; I < Debris.Num(); I++)
				if (Debris[I].MatId >= 0 && !Debris[I].bBarrel && Debris[I].Life > BestLife && Debris[I].TrackId != TrackIds[0] && Debris[I].TrackId != TrackIds[1] && Debris[I].TrackId != TrackIds[2]) { BestLife = Debris[I].Life; Best = I; }
		return Best;
	};
	// If the pool cannot hold every piece of this block, show fewer, slightly larger pieces (still <= 2 m).
	int32 Stride = 1;
	if (!bBarrel && LodgeDebrisSpawned + Total > PoolCap && Total > 1) Stride = FMath::CeilToInt((float)Total / 4.f);
	const float Grow = Stride > 1 ? FMath::Pow((float)Stride, 1.f / 3.f) : 1.f;
	int32 SpawnedHere = 0;
	int32 K = 0;
	for (int32 ix = 0; ix < N[0]; ix++) for (int32 iy = 0; iy < N[1]; iy++) for (int32 iz = 0; iz < N[2]; iz++, K++)
	{
		if ((K % Stride) != 0 && !(SpawnedHere == 0 && K == Total - 1)) continue;
		const int32 Slot = AllocSlot();
		if (Slot == -1) return;
		FHqVoxelDebris D;
		D.MatId = MatId;
		const FVector Local((ix + 0.5f - N[0] * 0.5f) * Piece.X * 100.f, (iy + 0.5f - N[1] * 0.5f) * Piece.Y * 100.f, (iz + 0.5f - N[2] * 0.5f) * Piece.Z * 100.f);
		D.Pos = PosU + Local; // piece starts exactly where its block was
		// Outward from the blast, mostly sideways; some pieces come toward the camera onto the lawn.
		FVector Out = PosU - CenterU; Out.Z = 0.f;
		if (Out.SizeSquared() < 1.f) Out = FVector(FMath::FRandRange(-1.f, 1.f), FMath::FRandRange(-1.f, 1.f), 0.f);
		Out.Normalize();
		const FVector ToCam(-1.f, 0.f, 0.f);
		const float PieceMax = FMath::Max3(Piece.X, Piece.Y, Piece.Z);
		const bool bSmall = PieceMax < 0.7f;
		const bool bTowardCam = bSmall && FMath::FRand() < 0.35f; // only small pieces fly toward the camera
		FVector Dir = (Out * (bTowardCam ? 0.35f : 0.9f) + ToCam * (bTowardCam ? 1.0f : 0.15f) + FVector(FMath::FRandRange(-0.6f, 0.6f), FMath::FRandRange(-0.6f, 0.6f), 0.f)).GetSafeNormal();
		float Hs = bTowardCam ? FMath::FRandRange(300.f, 600.f) : (bSmall ? FMath::FRandRange(60.f, 320.f) : FMath::FRandRange(30.f, 170.f));
		if (!bBarrel && !bSmall && !LodgeCenterU.IsNearlyZero())
		{
			FVector In = LodgeCenterU - PosU; In.Z = 0.f;
			const float DistC = In.Size();
			if (DistC > 50.f) { In /= DistC; Dir = (In * FMath::Clamp(DistC / 900.f, 0.25f, 0.9f) + Dir * 0.35f).GetSafeNormal(); Hs = FMath::Min(Hs, DistC * 0.55f); }
		}
		float Up = bCollapse ? FMath::FRandRange(100.f, 380.f) : FMath::FRandRange(250.f, 620.f);
		// Region by height: roof / turret / chimney pieces start moving down (6-10 m/s) so they are down by ~1.8 s.
		const float TopY = V.Y + V.Sy * 0.5f;
		D.Region = (V.Y > 15.f) ? 1 : 0;
		if (V.Y > 9.f && (FMath::Abs(V.X) > 12.f || V.Y > 21.f)) D.Region = 2; // turret / chimney columns
		if (!bBarrel && V.Y > 6.5f)
		{
			const float Down = FMath::GetMappedRangeValueClamped(FVector2D(6.5f, 20.f), FVector2D(700.f, 1000.f), V.Y);
			Up = -Down * FMath::FRandRange(0.8f, 1.2f);
		}
		D.Vel = Dir * Hs + FVector(0, 0, Up);
		if (!bBarrel && V.Y > 6.5f) D.Vel += FVector(FMath::FRandRange(-260.f, 260.f), FMath::FRandRange(-320.f, 320.f), 0.f);
		D.TrackId = NextTrackId++;
		D.Birth = FMath::Max(0.f, BlastClock);
		if (!bBarrel && TrackIds[D.Region] < 0)
		{
			TrackIds[D.Region] = D.TrackId;
			UE_LOG(LogTemp, Display, TEXT("VOXEL_TRACK: region=%d id=%d srcY=%.1f z=%.0f vz=%.0f barrel=%d clock=%.2f"), D.Region, D.TrackId, V.Y, D.Pos.Z, D.Vel.Z, bBarrel ? 1 : 0, BlastClock);
		}
		D.Grav = 1270.f; // 9.8 m/s^2 * 1.3
		D.Rot = FRotator(FMath::FRandRange(-25.f, 25.f), FMath::FRandRange(0.f, 360.f), FMath::FRandRange(-25.f, 25.f));
		D.Spin = FRotator(FMath::FRandRange(-300.f, 300.f), FMath::FRandRange(-300.f, 300.f), FMath::FRandRange(-240.f, 240.f));
		FVector P = Piece * 0.96f * Grow;
		if (MatId == 73 || MatId == 15 || MatId == 65) { P.X = FMath::Min(P.X, 0.55); P.Y = FMath::Min(P.Y, 0.55); P.Z = FMath::Min(P.Z, 0.55); }
		if (MatId == 74) { P.X = FMath::Min(P.X, 1.1); P.Y = FMath::Min(P.Y, 1.1); P.Z = FMath::Min(P.Z, 1.1); }
		const double PCap = bCollapse ? 3.6 : 1.25;
		P.X = FMath::Min(P.X, PCap); P.Y = FMath::Min(P.Y, PCap); P.Z = FMath::Min(P.Z, PCap);
		D.Scale3 = P;
		D.Scale = FMath::Max3((float)D.Scale3.X, (float)D.Scale3.Y, (float)D.Scale3.Z);
		if (!bBarrel && FParse::Param(FCommandLine::Get(), TEXT("HqDebrisLog")) && (MatId == 73 || MatId == 74 || MatId == 9 || MatId == 70 || MatId == 15 || MatId == 65 || D.Scale > 1.2f))
			UE_LOG(LogTemp, Display, TEXT("VOXEL_PIECE: mat=%d src=(%.2f,%.2f,%.2f) size=(%.2f,%.2f,%.2f) piece=(%.2f,%.2f,%.2f) stride=%d"), MatId, V.X, V.Y, V.Z, V.Sx, V.Sy, V.Sz, D.Scale3.X, D.Scale3.Y, D.Scale3.Z, Stride);
		D.bBarrel = bBarrel;
		D.MaxLife = bBarrel ? FMath::FRandRange(0.9f, 1.3f) : 60.f;
		if (BuildingCluster >= 0 && !bBarrel)
		{
			// Rigid cluster: keep the block orientation, remember offset from the cluster pivot.
			D.ClusterId = BuildingCluster;
			D.Rot = FRotator::ZeroRotator;
			D.Spin = FRotator::ZeroRotator;
			D.Vel = FVector::ZeroVector;
			D.LocalOff = D.Pos - BuildingPivot;
		}
		if (Slot >= 0) Debris[Slot] = D; else Debris.Add(D);
		SpawnedHere++;
		if (bBarrel) BarrelDebrisSpawned++; else if (Slot == -2) LodgeDebrisSpawned++;
		LaunchedBlocks++;
	}
}

static bool HqBoxesTouch(const FHqVoxelItem& A, const FHqVoxelItem& B, float Tol)
{
	return A.X - A.Sx * 0.5f <= B.X + B.Sx * 0.5f + Tol && B.X - B.Sx * 0.5f <= A.X + A.Sx * 0.5f + Tol
		&& A.Y - A.Sy * 0.5f <= B.Y + B.Sy * 0.5f + Tol && B.Y - B.Sy * 0.5f <= A.Y + A.Sy * 0.5f + Tol
		&& A.Z - A.Sz * 0.5f <= B.Z + B.Sz * 0.5f + Tol && B.Z - B.Sz * 0.5f <= A.Z + A.Sz * 0.5f + Tol;
}

bool FHqVoxelEngine::IsLodgeVoxel(int32 I) const
{
	return LodgeMask.IsValidIndex(I) && LodgeMask[I] != 0;
}

// Display-only collapse. The lodge is found as connected components of destructible blocks (the packet
// carries no tags): the component nearest the blast target is the barrel and is excluded; every other
// destructible component within 40 m of the target belongs to the lodge (tower, chimney, rear roof...).
// Support is flood-filled from lodge blocks resting on the plinth/ground through touching blocks that are
// still alive. Every lodge block above the plinth that is still standing is then dropped in three waves by
// distance from the barrel (0.05 s nearest, 0.25 s middle, 0.5 s farthest), so nothing is left hanging.
void FHqVoxelEngine::ClassifyLodge()
{
	const int32 N = BuiltVoxels.Num();
	LodgeMask.Init(0, N);
	// Current packets supply membership directly. Older recordings lack bit 7.
	bool bAuthored = false;
	for (int32 I = 0; I < N; ++I)
	{
		if ((BuiltVoxels[I].Flags & 129) != 129) continue;
		LodgeMask[I] = 1;
		bAuthored = true;
	}
	if (bAuthored) return;
	TArray<int32> Parent;
	Parent.SetNum(N);
	for (int32 I = 0; I < N; I++) Parent[I] = I;
	auto Find = [&Parent](int32 I) { while (Parent[I] != I) { Parent[I] = Parent[Parent[I]]; I = Parent[I]; } return I; };
	TArray<int32> Destr;
	for (int32 I = 0; I < N; I++) if ((BuiltVoxels[I].Flags & 1) != 0) Destr.Add(I);
	const float Tol = 0.0f; // touching faces only: kids scaling makes the TNT pad nearly reach the steps
	for (int32 A = 0; A < Destr.Num(); A++)
		for (int32 B = A + 1; B < Destr.Num(); B++)
			if (HqBoxesTouch(BuiltVoxels[Destr[A]], BuiltVoxels[Destr[B]], Tol))
			{
				const int32 RA = Find(Destr[A]), RB = Find(Destr[B]);
				if (RA != RB) Parent[RA] = RB;
			}
	const FVector Tgt(BlastTarget.X, BlastTarget.Y, BlastTarget.Z);
	TMap<int32, float> CompDist;
	for (int32 I : Destr)
	{
		const FHqVoxelItem& V = BuiltVoxels[I];
		const float D = FVector::Dist(FVector(V.X, V.Y, V.Z), Tgt);
		const int32 R = Find(I);
		if (float* E = CompDist.Find(R)) *E = FMath::Min(*E, D); else CompDist.Add(R, D);
	}
	TMap<int32, int32> CompSize;
	for (int32 I : Destr) { const int32 R = Find(I); CompSize.FindOrAdd(R)++; }
	int32 BarrelRoot = -1; float Best = TNumericLimits<float>::Max();
	for (const TPair<int32, float>& P : CompDist) if (P.Value < Best) { Best = P.Value; BarrelRoot = P.Key; }
	for (int32 I : Destr)
	{
		const int32 R = Find(I);
		if (R == BarrelRoot) continue;
		if (CompDist[R] > 40.f || (CompDist[R] <= 8.f && CompSize[R] <= 3)) continue; // loose fuse bits: tiny components near the barrel
		LodgeMask[I] = 1;
	}
}


void FHqVoxelEngine::PrepareColumnFall()
{
	if (LodgeMask.Num() != BuiltVoxels.Num()) ClassifyLodge();
	TArray<FHqCollapseBlock> Blocks;
	TArray<int32> LodgeIdx;
	for (int32 I = 0; I < BuiltVoxels.Num(); I++)
	{
		if (!IsLodgeVoxel(I) || !VoxelAlive[I]) continue;
		const FHqVoxelItem& V = BuiltVoxels[I];
		FHqCollapseBlock B; B.C = FVector(V.X, V.Y, V.Z); B.S = FVector(V.Sx, V.Sy, V.Sz); B.Mat = (int32)V.Mat;
		Blocks.Add(B);
		LodgeIdx.Add(I);
	}
	float PlinthTop = 0.f;
	FBox Foot(ForceInit);
	for (int32 I : LodgeIdx)
	{
		const FHqVoxelItem& V = BuiltVoxels[I];
		if (V.Y - V.Sy * 0.5f <= 0.3f)
		{
			PlinthTop = FMath::Max(PlinthTop, V.Y + V.Sy * 0.5f);
			Foot += FVector(V.X - V.Sx * 0.5f, V.Z - V.Sz * 0.5f, 0.f);
			Foot += FVector(V.X + V.Sx * 0.5f, V.Z + V.Sz * 0.5f, 0.f);
		}
	}
	if (PlinthTop < 0.5f) PlinthTop = 1.2f;
	PlinthTopY = PlinthTop;

	// Blast point: centre of the bomb (destructible non-lodge blocks nearest the target), not the explosion event position.
	FVector BombC = FVector(BlastTarget.X, BlastTarget.Y, BlastTarget.Z);
	{
		FVector Sum = FVector::ZeroVector; int32 Cnt = 0;
		const FVector Tgt(BlastTarget.X, BlastTarget.Y, BlastTarget.Z);
		for (int32 I = 0; I < BuiltVoxels.Num(); I++)
		{
			const FHqVoxelItem& V = BuiltVoxels[I];
			if ((V.Flags & 1) == 0 || IsLodgeVoxel(I)) continue;
			if (FVector::Dist(FVector(V.X, V.Y, V.Z), Tgt) > 8.f) continue;
			Sum += FVector(V.X, V.Y, V.Z); Cnt++;
		}
		if (Cnt > 0) BombC = Sum / Cnt;
	}

	TArray<FHqCollapseKeepBox> Keep;
	if (StageId == TEXT("bomb-01-cabin"))
	{
		// left stone turret stub up to ~3 m (ragged top), chimney lower 2/3, right back corner ~3 m
		FHqCollapseKeepBox T; T.Min = FVector(-16.5f, 0.f, -64.6f); T.Max = FVector(-10.3f, 9.2f, -57.2f); T.bRaggedTop = true; Keep.Add(T);
		const float ChimTop = 0.4f + (24.5f - 0.4f) * 2.f / 3.f;
		FHqCollapseKeepBox C; C.Min = FVector(7.4f, 0.f, -63.6f); C.Max = FVector(11.4f, ChimTop, -59.3f); Keep.Add(C);
		// broken back-right wall corner, tall enough to rise above the rubble
		FHqCollapseKeepBox K; K.Min = FVector(5.0f, 0.f, -66.6f); K.Max = FVector(7.8f, 8.6f, -62.6f); K.bRaggedTop = true; Keep.Add(K);
	}
	Column.Build(Blocks, BombC, Keep, PlinthTop, Foot, 0.5f, 1650);
	FlashPosU = Hq::ToUnreal(BombC.X, BombC.Y, BombC.Z + 1.0f);

	BlastCentre = BombC;
}

void FHqVoxelEngine::StartColumnFall()
{
	bColumnFall = true;
	const FVector BombC = BlastCentre;
	// Hide every lodge block and the bomb itself; the cubes replace the lodge.
	TSet<UInstancedStaticMeshComponent*> Dirty;
	int32 HiddenBomb = 0;
	for (int32 I = 0; I < BuiltVoxels.Num(); I++)
	{
		const bool bLodge = IsLodgeVoxel(I);
		const FHqVoxelItem& V = BuiltVoxels[I];
		const bool bBomb = !bLodge && (V.Flags & 1) != 0 && FVector::Dist(FVector(V.X, V.Y, V.Z), BombC) < 4.5f;
		const bool bLoose = !bLodge && !bBomb && (V.Flags & 1) != 0 && FMath::Abs(V.X - BombC.X) < 22.f && FMath::Abs(V.Z - BombC.Z) < 22.f;
		if (!bLodge && !bBomb && !bLoose) continue;
		if (VoxelAlive.IsValidIndex(I)) VoxelAlive[I] = false;
		HqHideVoxelInstance(MatISMs, VoxelMatByIndex, VoxelInstByIndex, I, Dirty);
		if (bBomb) HiddenBomb++;
	}
	for (UInstancedStaticMeshComponent* ISM : Dirty) ISM->MarkRenderStateDirty();
	PendingLodge.Reset();
	// Bomb pieces already launched disappear at t=0; no loose lodge debris in column-fall mode.
	for (int32 I = Debris.Num() - 1; I >= 0; I--) if (Debris[I].MatId >= 0) Debris.RemoveAtSwap(I);
	Clusters.Reset();
	Heap.Reset(); bHeapBuilt = false;
	int32 Kept = 0; for (const FHqCollapseCube& C : Column.Cubes) if (C.bKeep) Kept++;
	UE_LOG(LogTemp, Display, TEXT("VOXEL_COLUMN: stage=%s blocks=%d cubes=%d cell=%.2f kept=%d volBefore=%.1f volAfter=%.1f peak=%.2f bomb=(%.2f,%.2f,%.2f) hiddenBomb=%d plinth=%.2f"),
		*StageId, BuiltVoxels.Num(), Column.Cubes.Num(), Column.Cell, Kept, Column.VolumeBefore, Column.VolumeAfter, Column.PeakHeight, BombC.X, BombC.Y, BombC.Z, HiddenBomb, PlinthTopY);
}

void FHqVoxelEngine::CollapseUnsupported()
{
	if (bCollapseDone || BuiltVoxels.Num() == 0 || !StageId.StartsWith(TEXT("bomb-"))) return;
	{
		const bool bBoss = MechanicName.Contains(TEXT("500"));
		if (!bBoss && StageId.StartsWith(TEXT("bomb-")))
		{
			bCollapseDone = true;
			BlastClock = 0.f;
			StartColumnFall();
			return;
		}
	}
	bCollapseDone = true;
	BlastClock = 0.f;
	Wave1.Reset(); Wave2.Reset(); Wave3.Reset();
	if (LodgeMask.Num() != BuiltVoxels.Num()) ClassifyLodge();
	const int32 N = BuiltVoxels.Num();
	const float Tol = 0.0f;
	const FVector Tgt(BlastTarget.X, BlastTarget.Y, BlastTarget.Z);
	TArray<int32> Lodge;
	int32 DestrN = 0;
	for (int32 I = 0; I < N; I++) { if ((BuiltVoxels[I].Flags & 1) != 0) DestrN++; if (IsLodgeVoxel(I)) Lodge.Add(I); }
	{
		FVector Sum(0, 0, 0); int32 Cnt = 0;
		for (int32 I : Lodge) { const FHqVoxelItem& V = BuiltVoxels[I]; Sum += Hq::ToUnreal(V.X, V.Y, V.Z); Cnt++; }
		if (Cnt > 0) LodgeCenterU = Sum / Cnt;
		LodgeCenterU.Z = 0.f;
		
	}
	// Plinth top: the highest top of the lodge's lowest course of base blocks (bottom <= 0.3 m).
	float PlinthTop = 0.f;
	for (int32 I : Lodge)
	{
		const FHqVoxelItem& V = BuiltVoxels[I];
		if (V.Y - V.Sy * 0.5f <= 0.3f) PlinthTop = FMath::Max(PlinthTop, V.Y + V.Sy * 0.5f);
	}
	if (PlinthTop < 0.5f) PlinthTop = 1.2f;
	PlinthTopY = PlinthTop;
	// Support flood-fill from blocks resting on the plinth / ground.
	TSet<int32> Supported;
	TArray<int32> Queue;
	for (int32 I : Lodge)
		if (VoxelAlive.IsValidIndex(I) && VoxelAlive[I] && BuiltVoxels[I].Y - BuiltVoxels[I].Sy * 0.5f <= PlinthTop + 0.05f) { Supported.Add(I); Queue.Add(I); }
	while (Queue.Num() > 0)
	{
		const int32 A = Queue.Pop(EAllowShrinking::No);
		for (int32 B : Lodge)
			if (!Supported.Contains(B) && VoxelAlive.IsValidIndex(B) && VoxelAlive[B] && HqBoxesTouch(BuiltVoxels[A], BuiltVoxels[B], Tol)) { Supported.Add(B); Queue.Add(B); }
	}
	// Candidates: every standing lodge block above the plinth (unsupported first in spirit; the barrel blast
	// brings the whole lodge down for kids' joy, so supported upper blocks join the same waves).
	TArray<TPair<float, int32>> Cand;
	int32 Unsupported = 0;
	for (int32 I : Lodge)
	{
		if ((!VoxelAlive.IsValidIndex(I) || !VoxelAlive[I]) && !PendingLodge.Contains(I)) continue;
		const FHqVoxelItem& V = BuiltVoxels[I];
		if (V.Y - V.Sy * 0.5f <= PlinthTop + 0.05f) continue; // ragged plinth / low stubs stay
		{
			// Ruin: keep the left turret stub (~40 % of its height), the chimney and the right back-wall corner standing.
			const bool bTurretStub = V.X < -10.3f && V.Z < -57.2f && V.Z > -64.6f && V.Y < 9.6f;
			const bool bChimneyKeep = V.X > 7.4f && V.Z < -59.3f && V.Z > -63.6f && V.Y > 6.f && V.Y < 17.5f;
			const bool bBackCorner = V.X > 7.6f && V.Z < -63.4f && V.Y < 8.2f;
			if (bTurretStub || bChimneyKeep || bBackCorner) continue;
		}
		if (!Supported.Contains(I)) Unsupported++;
		Cand.Add(TPair<float, int32>(FVector::Dist(FVector(V.X, V.Y, V.Z), Tgt), I));
	}
	Cand.Sort([](const TPair<float, int32>& A, const TPair<float, int32>& B) { return A.Key < B.Key; });
	// Staged collapse: ~12 rigid clusters released by structural group.
	// Game axes: X left/right, Y up, Z depth; the front facade faces +Z (toward the tee, Z ~ -56).
	Clusters.Reset();
	auto GroupOf = [](const FHqVoxelItem& V) -> int32
	{
		const bool bTurret = V.X < -10.3f && V.Z < -57.2f && V.Z > -64.6f;
		const bool bChimney = V.X > 7.4f && V.Z < -59.3f && V.Z > -63.6f && V.Y > 6.f;
		if (bTurret) return 3;
		if (bChimney) return 4;
		if (V.Y > 9.3f) return 2;
		if (V.Z > -56.4f && V.Y >= 5.0f && V.Y < 7.6f) return 1;
		if (V.Z > -57.3f && V.Y < 9.5f) return 0;
		return 5;
	};
	TArray<int32> Groups[6];
	for (const TPair<float, int32>& Cnd : Cand) Groups[GroupOf(BuiltVoxels[Cnd.Value])].Add(Cnd.Value);
	auto AddClusters = [&](int32 G, int32 Count, float T0, float T1)
	{
		TArray<int32>& L = Groups[G];
		if (L.Num() == 0) return;
		L.Sort([&](int32 A, int32 B) { return BuiltVoxels[A].X < BuiltVoxels[B].X; });
		Count = FMath::Clamp(Count, 1, L.Num());
		for (int32 C = 0; C < Count; C++)
		{
			FHqCluster Cl; Cl.Group = G;
			const int32 A = (C * L.Num()) / Count, B = ((C + 1) * L.Num()) / Count;
			for (int32 K = A; K < B; K++) Cl.Voxels.Add(L[K]);
			Cl.Release = (Count > 1) ? FMath::Lerp(T0, T1, (float)C / (float)(Count - 1)) : T0;
			Clusters.Add(Cl);
		}
	};
	AddClusters(0, 6, 0.07f, 0.15f);  // front wall panels
	AddClusters(1, 3, 0.13f, 0.28f);  // balcony / beams
	{
		// Roof: front gable plus left/right halves, each split into 3-4 sections along the depth.
		TArray<int32> Roof = Groups[2];
		TArray<int32> Sub[3];
		for (int32 I : Roof)
		{
			const FHqVoxelItem& V = BuiltVoxels[I];
			if (V.Z > -56.9f && FMath::Abs(V.X) < 4.2f) Sub[0].Add(I);
			else if (V.X < 0.f) Sub[1].Add(I);
			else Sub[2].Add(I);
		}
		const int32 Counts[3] = { 3, 4, 4 };
		for (int32 S = 0; S < 3; S++)
		{
			TArray<int32>& L = Sub[S];
			if (L.Num() == 0) continue;
			L.Sort([&](int32 A, int32 B) { return BuiltVoxels[A].Z > BuiltVoxels[B].Z; }); // front sections first
			const int32 Count = FMath::Clamp(Counts[S], 1, L.Num());
			for (int32 C = 0; C < Count; C++)
			{
				FHqCluster Cl; Cl.Group = 2;
				const int32 A = (C * L.Num()) / Count, B = ((C + 1) * L.Num()) / Count;
				for (int32 K = A; K < B; K++) Cl.Voxels.Add(L[K]);
				Cl.Release = 0.22f + 0.10f * C + 0.05f * S;
				Clusters.Add(Cl);
			}
		}
	}
	AddClusters(5, 3, 0.48f, 0.95f);  // side / back walls
	AddClusters(3, 1, 0.40f, 0.40f);  // turret tips as one piece
	AddClusters(4, 1, 0.66f, 0.66f);  // chimney
	for (int32 Ci = 0; Ci < Clusters.Num(); Ci++)
	{
		FHqCluster& Cl = Clusters[Ci];
		FVector Sum = FVector::ZeroVector; float MinZ = 1e9f;
		for (int32 V : Cl.Voxels) { const FHqVoxelItem& B = BuiltVoxels[V]; Sum += Hq::ToUnreal(B.X, B.Y, B.Z); MinZ = FMath::Min(MinZ, B.Y - B.Sy * 0.5f); }
		Cl.Pivot = Sum / FMath::Max(1, Cl.Voxels.Num());
		if (Cl.Group == 3 || Cl.Group == 4)
		{
			// tip around the base
			Cl.Pivot.Z = MinZ * 100.f;
		}
		const float Side = (Cl.Pivot.Y >= LodgeCenterU.Y) ? 1.f : -1.f;
		if (Cl.Group == 3) { Cl.Axis = FVector(1, 0, 0); Cl.AngSpeed = -70.f; Cl.Vel = FVector(0.f, -80.f, 0.f); } // turret top tips to the left          // turret tips toward the tee / left
		else if (Cl.Group == 4) { Cl.Axis = FVector(1, 0, 0); Cl.AngSpeed = 60.f * Side; Cl.Vel = FVector(0, 30.f * Side, 0.f); }
		else if (Cl.Group == 2)
		{
			// Roof sections drop inward and down; only a small tumble so the underside never faces the camera as one plank.
			const float ToCenterX = (LodgeCenterU.X - Cl.Pivot.X);  // unreal X = -game z
			const float ToCenterY = (LodgeCenterU.Y - Cl.Pivot.Y);
			Cl.Axis = FVector(0, 1, 0);
			Cl.AngSpeed = ((Ci % 2) ? 1.f : -1.f) * FMath::FRandRange(12.f, 28.f);
			Cl.Vel = FVector(FMath::Clamp(ToCenterX * 0.6f, -160.f, 160.f), FMath::Clamp(ToCenterY * 0.5f, -140.f, 140.f), -420.f - 60.f * (Ci % 3));
		}
		else if (Cl.Group == 0) { Cl.Axis = FVector(0, 1, 0); Cl.AngSpeed = -FMath::FRandRange(60.f, 110.f); Cl.Vel = FVector(-FMath::FRandRange(120.f, 260.f), FMath::FRandRange(-60.f, 60.f), FMath::FRandRange(40.f, 140.f)); }
		else { Cl.Axis = FVector(FMath::FRandRange(-0.3f, 0.3f), 1, FMath::FRandRange(-0.3f, 0.3f)).GetSafeNormal(); Cl.AngSpeed = ((Ci % 2) ? 1.f : -1.f) * FMath::FRandRange(40.f, 90.f); Cl.Vel = FVector(-FMath::FRandRange(20.f, 120.f), Side * FMath::FRandRange(20.f, 90.f), -50.f); }
		UE_LOG(LogTemp, Display, TEXT("VOXEL_CLUSTER: id=%d group=%d voxels=%d release=%.2f pivot=(%.0f,%.0f,%.0f)"), Ci, Cl.Group, Cl.Voxels.Num(), Cl.Release, Cl.Pivot.X, Cl.Pivot.Y, Cl.Pivot.Z);
	}
	UE_LOG(LogTemp, Display, TEXT("VOXEL_BLAST: lodge=%d barrel=%d plinthTop=%.2f abovePlinth=%d unsupported=%d waves=%d/%d/%d"),
		Lodge.Num(), DestrN - Lodge.Num(), PlinthTop, Cand.Num(), Unsupported, Clusters.Num(), 0, 0);
}


void FHqVoxelEngine::ReleaseCluster(int32 Ci)
{
	FHqCluster& Cl = Clusters[Ci];
	Cl.bReleased = true;
	TSet<UInstancedStaticMeshComponent*> Dirty;
	TArray<int32> Launch;
	for (int32 VIdx : Cl.Voxels)
	{
		const bool bAlive = VoxelAlive.IsValidIndex(VIdx) && VoxelAlive[VIdx];
		if (!bAlive && !PendingLodge.Contains(VIdx)) continue;
		if (bAlive) VoxelAlive[VIdx] = false;
		PendingLodge.Remove(VIdx);
		HqHideVoxelInstance(MatISMs, VoxelMatByIndex, VoxelInstByIndex, VIdx, Dirty);
		Launch.Add(VIdx);
	}
	for (UInstancedStaticMeshComponent* ISM : Dirty) ISM->MarkRenderStateDirty();
	const FVector CenterU = Hq::ToUnreal(BlastTarget.X, BlastTarget.Y, BlastTarget.Z);
	BuildingCluster = Ci;
	BuildingPivot = Cl.Pivot;
	const int32 Before = Debris.Num();
	for (int32 VIdx : Launch) LaunchBlock(VIdx, CenterU, true);
	BuildingCluster = -1;
	UE_LOG(LogTemp, Display, TEXT("VOXEL_CLUSTER_RELEASE: id=%d group=%d clock=%.2f hidden=%d debris=%d"), Ci, Cl.Group, BlastClock, Launch.Num(), Debris.Num() - Before);
}

void FHqVoxelEngine::UpdateClusters(float Dt)
{
	if (Dt <= 0.f) return;
	const int32 Steps = FMath::Clamp(FMath::CeilToInt(Dt * 60.f), 1, 30);
	const float H = Dt / Steps;
	for (int32 Step = 0; Step < Steps; Step++)
	{
		for (int32 Ci = 0; Ci < Clusters.Num(); Ci++)
		{
			FHqCluster& Cl = Clusters[Ci];
			if (!Cl.bReleased || Cl.bBroken) continue;
			Cl.Age += H;
			// Heavy masses: gravity pulls the whole cluster down, rotation continues.
			Cl.Vel.Z -= 1500.f * H;
			if (Cl.Group == 3 || Cl.Group == 4)
			{
				// tipping: base stays until the lean is large, then the piece drops
				if (Cl.Age < 0.35f) Cl.Vel.Z = FMath::Min(Cl.Vel.Z + 1500.f * H, 0.f);
				Cl.AngSpeed *= (1.f + 1.2f * H);
			}
			Cl.Pivot += Cl.Vel * H;
			Cl.Rot = (FQuat(Cl.Axis, FMath::DegreesToRadians(Cl.AngSpeed * H)) * Cl.Rot).GetNormalized();
		}
		// place pieces, detect ground contact
		TArray<float> MinZ; MinZ.Init(1e9f, Clusters.Num());
		for (FHqVoxelDebris& D : Debris)
		{
			if (D.ClusterId < 0 || !Clusters.IsValidIndex(D.ClusterId)) continue;
			const FHqCluster& Cl = Clusters[D.ClusterId];
			if (Cl.bBroken) continue;
			D.Pos = Cl.Pivot + Cl.Rot.RotateVector(D.LocalOff);
			D.Rot = Cl.Rot.Rotator();
			const float HalfH = (float)D.Scale3.Z * 50.f;
			MinZ[D.ClusterId] = FMath::Min(MinZ[D.ClusterId], (float)D.Pos.Z - HalfH);
		}
		for (int32 Ci = 0; Ci < Clusters.Num(); Ci++)
		{
			FHqCluster& Cl = Clusters[Ci];
			if (!Cl.bReleased || Cl.bBroken) continue;
			const bool bHit = MinZ[Ci] < 200.f && Cl.Age > 0.05f; // plinth top ~2 m
			const bool bLate = BlastClock > 1.55f;
			if (!bHit && !bLate) continue;
			Cl.bBroken = true;
			int32 N = 0;
			for (FHqVoxelDebris& D : Debris)
			{
				if (D.ClusterId != Ci) continue;
				D.ClusterId = -1;
				const FVector R = D.Pos - Cl.Pivot;
				const FVector Tang = FVector::CrossProduct(Cl.Axis * FMath::DegreesToRadians(Cl.AngSpeed), R);
				D.Vel = Cl.Vel * 0.35f + Tang * 0.3f + FVector(FMath::FRandRange(-90.f, 90.f), FMath::FRandRange(-90.f, 90.f), FMath::FRandRange(-40.f, 60.f));
				D.Vel.Z = FMath::Min((float)D.Vel.Z, -80.f);
				D.Spin = FRotator(FMath::FRandRange(-160.f, 160.f), FMath::FRandRange(-160.f, 160.f), FMath::FRandRange(-120.f, 120.f));
				N++;
			}
			UE_LOG(LogTemp, Display, TEXT("VOXEL_CLUSTER_BREAK: id=%d group=%d clock=%.2f pieces=%d minBottom=%.0f"), Ci, Cl.Group, BlastClock, N, MinZ[Ci]);
		}
	}
}

void FHqVoxelEngine::DropWave(TArray<int32>& Wave, int32 Budget)
{
	WaveBudget = Budget; WaveLaunched = 0;
	TSet<UInstancedStaticMeshComponent*> Dirty;
	const FVector CenterU = Hq::ToUnreal(BlastTarget.X, BlastTarget.Y, BlastTarget.Z);
	TArray<int32> Launch;
	for (int32 VIdx : Wave)
	{
		if (!VoxelAlive.IsValidIndex(VIdx) || !VoxelAlive[VIdx]) continue;
		VoxelAlive[VIdx] = false;
		HqHideVoxelInstance(MatISMs, VoxelMatByIndex, VoxelInstByIndex, VIdx, Dirty);
		Launch.Add(VIdx);
	}
	for (UInstancedStaticMeshComponent* ISM : Dirty) ISM->MarkRenderStateDirty();
	for (int32 VIdx : Launch) LaunchBlock(VIdx, CenterU, true);
	int32 LeftAbove = 0;
	for (int32 I = 0; I < BuiltVoxels.Num(); I++) if (IsLodgeVoxel(I) && VoxelAlive.IsValidIndex(I) && VoxelAlive[I] && BuiltVoxels[I].Y - BuiltVoxels[I].Sy * 0.5f > PlinthTopY + 0.05f) LeftAbove++;
	UE_LOG(LogTemp, Display, TEXT("VOXEL_WAVE: hidden=%d launched=%d budget=%d lodgeAbovePlinthStillAlive=%d clock=%.2f"), Launch.Num(), WaveLaunched, Budget, LeftAbove, BlastClock);
	for (int32 I = 0; I < BuiltVoxels.Num(); I++)
	{
		const FHqVoxelItem& V = BuiltVoxels[I];
		if (V.X < -13.f && V.X > -17.f && V.Y > 14.f && (V.Flags & 1))
			UE_LOG(LogTemp, Display, TEXT("VOXEL_TURRET: idx=%d y=%.1f mat=%d lodge=%d alive=%d inst=%d ism=%d"), I, V.Y, VoxelMatByIndex.IsValidIndex(I) ? VoxelMatByIndex[I] : -1, IsLodgeVoxel(I) ? 1 : 0, (VoxelAlive.IsValidIndex(I) && VoxelAlive[I]) ? 1 : 0, VoxelInstByIndex.IsValidIndex(I) ? VoxelInstByIndex[I] : -1, MatISMs.Contains(VoxelMatByIndex[I]) ? 1 : 0);
	}
	Wave.Reset();
}


void FHqVoxelEngine::BuildAuthoredHeap()
{
	bHeapBuilt = true;
	Heap.Reset();
	// Authored rubble from the lodge's own materials. Local axes: A = game x (left/right, m), B = game z (depth, m; + toward tee), H = height above terrain top.
	const float GroundZ = 52.f;
	auto Place = [&](int32 Mat, float A, float B, float H, float Sx, float Sz, float Sy, float Pitch, float Yaw, float Roll)
	{
		FHqVoxelDebris D;
		D.MatId = Mat;
		D.bHeap = true;
		D.bSettled = true;
		D.MaxLife = 999.f;
		D.Pos = FVector(LodgeCenterU.X - B * 100.f, LodgeCenterU.Y + A * 100.f, GroundZ + H * 100.f);
		D.FinalZ = D.Pos.Z;
		D.Scale3 = FVector(Sz, Sx, Sy);
		D.Rot = FRotator(Pitch, Yaw, Roll);
		Heap.Add(D);
	};
	FRandomStream Rng(1651);
	// Base mound: solid courses so the lake is never visible through the footprint. Two peaks at A=-3.6 and A=+3.2.
	const float Cell = 1.25f;
	for (float A = -10.6f; A <= 10.6f; A += Cell)
	{
		for (float B = -5.6f; B <= 8.2f; B += Cell)
		{
			const float E = FMath::Clamp(1.f - FMath::Square(A / 11.2f), 0.f, 1.f) * FMath::Clamp(1.f - FMath::Square(B / 8.6f), 0.f, 1.f);
			const float P1 = 5.0f * FMath::Exp(-(FMath::Square(A + 3.6f) / 9.f + FMath::Square(B + 0.4f) / 7.f));
			const float P2 = 4.5f * FMath::Exp(-(FMath::Square(A - 3.2f) / 8.f + FMath::Square(B - 0.2f) / 7.f));
			float Top = FMath::Max(2.6f * E + 0.5f, FMath::Max(P1, P2));
			if (FMath::Abs(A) < 1.3f && B > 2.2f) Top = FMath::Min(Top, 1.0f); // dark interior opening in the middle front
			for (float H = 0.45f; H < Top; H += 0.85f)
			{
				const float Roll = Rng.FRand();
				int32 Mat = (H < 1.2f) ? (Roll < 0.6f ? 38 : 5) : (Roll < 0.42f ? 71 : (Roll < 0.62f ? 70 : (Roll < 0.80f ? 69 : (Roll < 0.92f ? 38 : 72))));
				if (FMath::Abs(A) < 1.3f && B > -0.4f && H > 0.6f) Mat = 69; // dark recess
				Place(Mat, A + Rng.FRandRange(-0.15f, 0.15f), B + Rng.FRandRange(-0.15f, 0.15f), FMath::Min(H, Top - 0.4f), Cell * 1.02f, Cell * 1.02f, 0.9f, 0.f, Rng.FRandRange(-12.f, 12.f), 0.f);
			}
		}
	}
	// Solid rear curtain of the lodge's own wall materials: the lake must not show through the footprint.
	for (float A = -10.4f; A <= 10.4f; A += 1.2f)
		for (float H = 0.6f; H <= 3.8f; H += 1.0f)
			Place((int(H * 10.f) % 2) ? 70 : 69, A, -4.9f, H, 1.25f, 0.7f, 1.05f, 0.f, 0.f, 0.f);
	// Dark interior opening: black back wall
	Place(31, 0.f, -0.6f, 1.6f, 2.6f, 0.4f, 2.6f, 0.f, 0.f, 0.f);
	Place(31, 0.f, 0.2f, 1.3f, 2.2f, 0.3f, 2.0f, 0.f, 0.f, 0.f);
	// 4 recognisable roof slabs at angles
	Place(71, -4.6f, 1.6f, 3.3f, 3.4f, 2.6f, 0.45f, 24.f, 12.f, -8.f);
	Place(71, -1.8f, -1.8f, 4.3f, 3.2f, 2.8f, 0.45f, -18.f, -20.f, 10.f);
	Place(72, 2.6f, 1.2f, 3.5f, 3.6f, 2.6f, 0.45f, 20.f, -14.f, 14.f);
	Place(71, 4.8f, -1.4f, 3.1f, 3.0f, 2.6f, 0.45f, -26.f, 18.f, -6.f);
	// 9 beams sticking out
	const float BeamA[9] = { -6.2f, -4.4f, -2.6f, -0.8f, 1.0f, 2.8f, 4.6f, 6.0f, -5.4f };
	for (int32 I = 0; I < 9; I++)
	{
		const float A = BeamA[I];
		const float B = (I % 2) ? 1.8f : -1.2f;
		const float H = 1.6f + 0.9f * ((I * 7) % 3) / 2.f + ((I == 2 || I == 5) ? 0.8f : 0.f);
		Place((I % 3) ? 70 : 69, A, B, H, 0.32f, 0.32f, 2.8f, 0.f, Rng.FRandRange(-25.f, 25.f), ((I % 2) ? 1.f : -1.f) * Rng.FRandRange(12.f, 32.f));
	}
	// Grey plinth wall corners left standing at both ends, 2-3 m
	for (int32 Side = -1; Side <= 1; Side += 2)
	{
		for (int32 K = 0; K < 3; K++)
			Place((K % 2) ? 5 : 38, Side * 7.9f, 3.6f - K * 0.1f, 0.5f + K * 0.8f, 1.5f, 1.3f, 0.8f, 0.f, Side * 4.f, 0.f);
		Place(38, Side * 7.9f, 2.2f, 1.2f, 1.3f, 1.4f, 2.2f, 0.f, 0.f, Side * 3.f);
	}
	// Chimney stump
	Place(4, 5.6f, -2.6f, 1.9f, 1.1f, 1.1f, 1.0f, 0.f, 8.f, 0.f);
	Place(4, 5.6f, -2.6f, 2.8f, 1.0f, 1.0f, 0.9f, 0.f, 14.f, 5.f);
	UE_LOG(LogTemp, Display, TEXT("VOXEL_HEAP: pieces=%d center=(%.0f,%.0f)"), Heap.Num(), LodgeCenterU.X, LodgeCenterU.Y);
}

void FHqVoxelEngine::SpawnExplosion(const FVector& PosU, float RadiusM, float Power, const FString& Kind)
{
	const bool bStructure = UsesGolfBall() && !MechanicName.Contains(TEXT("500")) && Kind != TEXT("breach");
	const bool bLodgeBlast = bStructure || bCollapseDone || Kind == TEXT("tnt");
	if (Shockwaves.Num() < 3)
	{
		FHqVoxelShockwave Sw;
		Sw.Pos = PosU;
		Sw.MaxRadiusCm = bLodgeBlast ? 1550.f : FMath::Clamp(RadiusM * 105.f, 440.f, 950.f);
		Sw.MaxLife = bLodgeBlast ? .85f : .65f;
		Shockwaves.Add(Sw);
	}
	if ((bStructure || Kind == TEXT("tnt")) && !bLodgeFxSpawned)
	{
		bLodgeFxSpawned = true;
		Fx.Reset();
		const FVector Base = PosU;
		auto Add = [&](int32 Type, const FVector& P, const FVector& V, float Sc, float MaxLife)
		{
			FHqVoxelDebris D; D.Region = Type; D.Pos = P; D.Vel = V; D.Scale = Sc; D.MaxLife = MaxLife; D.Life = 0.f;
			D.Rot = FRotator(FMath::FRandRange(-20.f, 20.f), FMath::FRandRange(0.f, 90.f), 0.f);
			Fx.Add(D);
		};
		// Ground level: terrain top is ~0.5 m (the old scorch at 0.14 m and dust at blast height were hidden / floating).
		const float GroundU = 52.f;
		const FVector HouseC = FVector(Base.X + 1500.f, Base.Y, GroundU); // lodge sits ~15 m behind the bomb
		const bool bNewLook = StageId.StartsWith(TEXT("bomb-")) && !MechanicName.Contains(TEXT("500"));
		if (bNewLook)
		{
			// Origin: bomb centre (destructible non-lodge blocks nearest the target).
			FVector BombU = Base;
			{
				FVector Sum = FVector::ZeroVector; int32 Cnt = 0;
				const FVector Tgt(BlastTarget.X, BlastTarget.Y, BlastTarget.Z);
				if (LodgeMask.Num() != BuiltVoxels.Num()) ClassifyLodge();
				for (int32 I = 0; I < BuiltVoxels.Num(); I++)
				{
					const FHqVoxelItem& V = BuiltVoxels[I];
					if ((V.Flags & 1) == 0 || IsLodgeVoxel(I)) continue;
					if (FVector::Dist(FVector(V.X, V.Y, V.Z), Tgt) > 8.f) continue;
					Sum += Hq::ToUnreal(V.X, V.Y, V.Z); Cnt++;
				}
				if (Cnt > 0) BombU = Sum / Cnt;
			}
			FRandomStream R(771);
			// Fireball: core (region 0), orange shell (region 1), dark red rim (region 2). Placed analytically in Sync.
			auto Ball = [&](int32 Type, int32 Count, float R0, float R1, float S0, float S1)
			{
				for (int32 I = 0; I < Count; I++)
				{
					const float Az = R.FRandRange(0.f, UE_TWO_PI), El = R.FRandRange(-0.9f, 1.0f);
					FVector Dir(FMath::Cos(Az) * FMath::Cos(El), FMath::Sin(El) * 0.8f, FMath::Sin(Az) * FMath::Cos(El));
					Dir.X = -(FMath::Abs(Dir.X) * 0.9f + 0.1f); // bulge out of the facade toward the camera (game +Z = unreal -X)
					Dir.Normalize();
					const FVector Off = Dir * R.FRandRange(R0, R1);
					Add(Type, BombU, FVector::ZeroVector, R.FRandRange(S0, S1), 2.f);
					Fx.Last().Scale3 = Off; // direction offset (unit-ish), unreal axes
					Fx.Last().Birth = R.FRandRange(0.f, 1.f);
					Fx.Last().Rot = FRotator(R.FRandRange(0.f, 90.f), R.FRandRange(0.f, 90.f), R.FRandRange(0.f, 90.f));
				}
			};
			// l01p flame: ~160 emissive cubes, pure function of BlastClock (no lifetimes, no physics).
			// Scale3 = unit direction d_i, Birth = radius fraction r_i, Scale = size s_i (m), Vel.Z = delay, Region 6.
			{
				for (int32 I = 0; I < 160; I++)
				{
					const float Az = R.FRandRange(0.f, UE_TWO_PI), El = R.FRandRange(-0.75f, 1.0f);
					FVector Dir(FMath::Cos(Az) * FMath::Cos(El), FMath::Sin(Az) * FMath::Cos(El), FMath::Sin(El));
					Dir.X = -(FMath::Abs(Dir.X) * 0.8f + 0.2f); // bulge toward the camera (unreal -X)
					Dir.Normalize();
					Add(6, BombU, FVector::ZeroVector, R.FRandRange(0.25f, 0.7f), 99.f);
					Fx.Last().Scale3 = Dir;
					Fx.Last().Birth = FMath::Pow(R.FRand(), 0.6f);
					Fx.Last().Vel = FVector(0.f, 0.f, R.FRandRange(0.f, 0.03f));
					Fx.Last().Rot = FRotator(R.FRandRange(0.f, 90.f), R.FRandRange(0.f, 90.f), R.FRandRange(0.f, 90.f));
				}
			}
				for (int32 I = 0; I < (StageId == TEXT("bomb-01-cabin") ? 160 : 350); I++)
				{
					const float Az = R.FRandRange(0.f, UE_TWO_PI), El = R.FRandRange(-0.25f, 1.25f);
					FVector Dir(FMath::Cos(Az) * FMath::Cos(El), FMath::Sin(Az) * FMath::Cos(El), FMath::Sin(El));
					Dir.X = -(FMath::Abs(Dir.X) * 0.7f + 0.3f); Dir.Normalize();
					Add(2, BombU, FVector(R.FRandRange(1400.f, 3200.f), 0.f, 0.f), R.FRandRange(0.05f, 0.09f), R.FRandRange(0.28f, 0.35f));
					Fx.Last().Scale3 = FVector(R.FRandRange(0.15f, 0.65f) / 0.07f, 1.f, 1.f);
					Fx.Last().Spin = FRotator(Dir.X, Dir.Y, Dir.Z);
					Fx.Last().Birth = 0.03f;
					Fx.Last().Rot = Dir.Rotation();
				}
			// Dust (l01p): 50 warm beige cubes 0.4-1.0 m, low along the ground, 0.3-2.5 s, never white.
			for (int32 I = 0; I < (StageId == TEXT("bomb-01-cabin") && SoftISM[3] ? 0 : 14); I++)
			{
				const float GX = R.FRandRange(-12.f, 12.f);
				const float GZ = R.FRandRange(-55.0f, -47.0f);
				const float Birth = R.FRandRange(0.3f, 1.3f);
				const float GY = R.FRandRange(0.4f, 1.6f);
				const FVector P = Hq::ToUnreal(GX, GY, GZ);
				const FVector V = Hq::ToUnreal(R.FRandRange(-0.6f, 0.6f), R.FRandRange(0.3f, 0.8f), R.FRandRange(0.2f, 0.9f));
				Add(4, P, V, R.FRandRange(0.4f, 1.0f), 2.5f - Birth);
				Fx.Last().Birth = Birth;
				Fx.Last().Life = 0.f;
			}

			// Scorch: <= 25 thin cubes flush with the lawn within 3 m of the bomb. Region 5 = brown middle, region 3 = olive rim.
			for (int32 I = 0; I < (StageId == TEXT("bomb-01-cabin") ? 0 : 25); I++)
			{
				const float Az = R.FRandRange(0.f, UE_TWO_PI);
				const float Rr = 300.f * FMath::Sqrt(R.FRand());
				FHqVoxelDebris D;
				D.Region = (Rr < 170.f) ? 5 : 3;
				D.Pos = FVector(BombU.X + FMath::Cos(Az) * Rr, BombU.Y + FMath::Sin(Az) * Rr, GroundU + 2.f);
				D.Scale = R.FRandRange(0.5f, 1.0f);
				D.MaxLife = 999.f;
				D.Rot = FRotator(0.f, R.FRandRange(0.f, 90.f), 0.f);
				Fx.Add(D);
			}
			if (FxISM[5]) if (UMaterialInstanceDynamic* M = Cast<UMaterialInstanceDynamic>(FxISM[5]->GetMaterial(0))) M->SetVectorParameterValue(TEXT("Tint"), FLinearColor::FromSRGBColor(FColor(90, 70, 45)));
			if (FxISM[3]) if (UMaterialInstanceDynamic* M = Cast<UMaterialInstanceDynamic>(FxISM[3]->GetMaterial(0))) M->SetVectorParameterValue(TEXT("Tint"), FLinearColor::FromSRGBColor(FColor(112, 104, 52)));
			UE_LOG(LogTemp, Display, TEXT("VOXEL_FXNEW: bombU=%s fx=%d"), *BombU.ToString(), Fx.Num());
		}
		else
		{
		// white-hot core: rotated cubes, 0.8 -> 4.5 m by 0.11 s
		for (int32 I = 0; I < 9; I++)
		{
			const float Az = UE_TWO_PI * I / 9.f, Rr = FMath::FRandRange(0.f, 60.f);
			Add(0, Base + FVector(FMath::Cos(Az) * Rr, FMath::Sin(Az) * Rr, FMath::FRandRange(-40.f, 80.f)), FVector::ZeroVector, (I == 0) ? 1.0f : FMath::FRandRange(0.45f, 0.75f), 0.11f);
			Fx.Last().Rot = FRotator(FMath::FRandRange(0.f, 90.f), FMath::FRandRange(0.f, 90.f), FMath::FRandRange(0.f, 90.f));
		}
		// golden outer burst to ~7 m by 0.22 s + 14 fire lobes
		for (int32 I = 0; I < 14; I++)
		{
			const float Az = UE_TWO_PI * I / 14.f + FMath::FRandRange(-0.15f, 0.15f), El = FMath::FRandRange(-0.3f, 1.1f);
			const float Spd = FMath::FRandRange(700.f, 1200.f);
			Add(1, Base, FVector(FMath::Cos(Az) * FMath::Cos(El) * Spd, FMath::Sin(Az) * FMath::Cos(El) * Spd, FMath::Sin(El) * Spd + 150.f), FMath::FRandRange(0.6f, 1.3f), FMath::FRandRange(0.24f, 0.32f));
		}
		// ~110 thin spark streaks
		for (int32 I = 0; I < 110; I++)
		{
			const float Az = FMath::FRandRange(0.f, UE_TWO_PI), El = FMath::FRandRange(-0.1f, 1.3f);
			const float Spd = FMath::FRandRange(1200.f, 2800.f);
			const FVector V(FMath::Cos(Az) * FMath::Cos(El) * Spd, FMath::Sin(Az) * FMath::Cos(El) * Spd, FMath::Sin(El) * Spd);
			Add(2, Base, V, FMath::FRandRange(0.10f, 0.16f), FMath::FRandRange(0.18f, 0.40f));
			Fx.Last().Scale3 = FVector(FMath::FRandRange(0.5f, 1.6f), 0.10f, 0.10f);
			Fx.Last().Rot = V.Rotation();
		}
		// expanding ground ring (region 3 reused as emissive ring, drawn with spark material)
		for (int32 I = 0; I < 40; I++)
		{
			const float Az = UE_TWO_PI * I / 40.f;
			Add(3, FVector(Base.X, Base.Y, GroundU + 12.f), FVector(FMath::Cos(Az) * 2200.f, FMath::Sin(Az) * 2200.f, 0.f), 0.35f, 0.30f);
		}
		// dust: small warm beige puffs low around the bomb and along the ground
		for (int32 I = 0; I < 48; I++)
		{
			const float Az = UE_TWO_PI * I / 48.f + FMath::FRandRange(-0.06f, 0.06f);
			const float Spd = FMath::FRandRange(500.f, 1000.f);
			Add(4, FVector(Base.X + FMath::Cos(Az) * 200.f, Base.Y + FMath::Sin(Az) * 200.f, GroundU + 40.f), FVector(FMath::Cos(Az) * Spd, FMath::Sin(Az) * Spd, FMath::FRandRange(20.f, 70.f)), FMath::FRandRange(0.35f, 0.7f), FMath::FRandRange(0.55f, 0.8f));
			Fx.Last().Birth = 0.08f;
		}
		// scorch: dark patch around the heap and 4-6 m in front of the plinth onto the grass
		for (int32 I = 0; I < 90; I++)
		{
			const float Az = FMath::FRandRange(0.f, UE_TWO_PI);
			FHqVoxelDebris D; D.Region = 5;
			float Px, Py;
			if (I < 40) { const float Rr = FMath::FRandRange(0.f, 380.f); Px = HouseC.X + FMath::Cos(Az) * Rr; Py = HouseC.Y + FMath::Sin(Az) * Rr * 0.8f; }
			else { Px = Base.X + FMath::FRandRange(-650.f, 250.f); Py = Base.Y + FMath::FRandRange(-520.f, 520.f); }
			D.Pos = FVector(Px, Py, GroundU + 4.f);
			D.Scale = FMath::FRandRange(1.0f, 1.8f);
			D.MaxLife = 999.f;
			D.Rot = FRotator(0.f, FMath::FRandRange(0.f, 90.f), 0.f);
			Fx.Add(D);
		}
		}
		if (FParse::Param(FCommandLine::Get(), TEXT("HqDebrisLog")))
		{
			UE_LOG(LogTemp, Display, TEXT("VOXEL_FXSPAWN: base=%s lodgeCenter=%s plinthTopY=%.2f fx=%d craterISM vis=%d hidden=%d registered=%d dustISM vis=%d smokeISM vis=%d"),
				*Base.ToString(), *LodgeCenterU.ToString(), PlinthTopY, Fx.Num(),
				FxISM[5] ? (FxISM[5]->IsVisible() ? 1 : 0) : -1, FxISM[5] ? (FxISM[5]->bHiddenInGame ? 1 : 0) : -1, FxISM[5] ? (FxISM[5]->IsRegistered() ? 1 : 0) : -1,
				FxISM[4] ? (FxISM[4]->IsVisible() ? 1 : 0) : -1, FxISM[3] ? (FxISM[3]->IsVisible() ? 1 : 0) : -1);
			for (const FHqVoxelDebris& D : Fx)
				if (D.Region == 4 || D.Region == 5 || D.Region == 3)
					UE_LOG(LogTemp, Display, TEXT("VOXEL_FXSPAWN: type=%d pos=(%.0f,%.0f,%.0f) scale=%.2f life=%.2f birth=%.2f"), D.Region, D.Pos.X, D.Pos.Y, D.Pos.Z, D.Scale, D.MaxLife, D.Birth);
		}
	}

	const bool bNoGeneric = StageId.StartsWith(TEXT("bomb-")) && !MechanicName.Contains(TEXT("500")) && Kind == TEXT("tnt");
	const int32 SpawnN = bNoGeneric ? 0 : (Kind == TEXT("mob") ? 60 : 6); // column-fall lodge: no generic yellow cubes
	for (int32 I = 0; I < SpawnN; I++)
	{
		if (Debris.Num() >= 1200) Debris.RemoveAt(0);
		FHqVoxelDebris D;
		D.Pos = PosU + FVector(FMath::FRandRange(-180.f, 180.f), FMath::FRandRange(-180.f, 180.f), FMath::FRandRange(20.f, 220.f));
		const float Ang = FMath::FRandRange(0.f, UE_TWO_PI);
		const float Spd = FMath::Max(400.f, Power * 65.f) * FMath::FRandRange(0.4f, 1.3f);
		D.Vel = FVector(FMath::Cos(Ang) * Spd, FMath::Sin(Ang) * Spd, Spd * FMath::FRandRange(0.6f, 1.45f));
		D.Rot = FRotator(FMath::FRandRange(0.f, 360.f), FMath::FRandRange(0.f, 360.f), 0.f);
		D.Spin = FRotator(FMath::FRandRange(-420.f, 420.f), FMath::FRandRange(-420.f, 420.f), FMath::FRandRange(-320.f, 320.f));
		D.Scale = FMath::FRandRange(0.45f, 1.15f);
		D.MaxLife = FMath::FRandRange(1.4f, 2.8f);
		Debris.Add(D);
	}

	// Native Glowing Emissive Fireworks Bursts!
	const bool bQuestHit = !UsesGolfBall() && Kind != TEXT("mob") && Kind != TEXT("shatter");
	const int32 FwN = Kind == TEXT("mob") ? 90 : bQuestHit ? 44 : 0;
	for (int32 I = 0; I < FwN; I++)
	{
		if (Fireworks.Num() >= 900) Fireworks.RemoveAt(0);
		FHqVoxelFirework Fw;
		Fw.Pos = PosU + FVector(0.f, 0.f, 140.f);
		const float Az = FMath::FRandRange(0.f, UE_TWO_PI);
		const float El = FMath::FRandRange(0.15f, 1.35f);
		const float Spd = FMath::FRandRange(900.f, 2600.f);
		Fw.Vel = FVector(FMath::Cos(Az) * FMath::Cos(El) * Spd, FMath::Sin(Az) * FMath::Cos(El) * Spd, FMath::Sin(El) * Spd + 450.f);
		Fw.Scale = FMath::FRandRange(0.28f, 0.65f);
		Fw.MaxLife = FMath::FRandRange(0.9f, 1.9f);
		Fw.ColorIdx = (uint8)(I % 3);
		if (bQuestHit)
		{
			const float Angle = I * 2.39996f;
			const float Speed = 1500.f + (I % 7) * 295.f;
			Fw.Pos = PosU + FVector(-120.,0.,0.);
			Fw.Vel = FVector(-700.-(I%4)*140., FMath::Cos(Angle)*Speed, FMath::Sin(Angle)*Speed + 440.);
			Fw.ColorIdx = I%4 == 0 ? 1 : 0;
			if (I == 0)
			{
				Fw.ColorIdx = 1;
				Fw.Scale = 3.2f;
				Fw.MaxLife = .23f;
				Fw.Vel = FVector(-350.,0.,0.);
				Fireworks.Add(Fw);
				continue;
			}
			Fw.MaxLife = .42f + .06f*(I%5);
		}
		Fireworks.Add(Fw);
	}

	if (Kind == TEXT("mob") && Mobs.Num() > 0)
	{
		for (FHqVoxelMobRuntime& M : Mobs)
		{
			M.bBlasted = true;
			M.bAlive = true;
			FVector Dir = (M.Pos - PosU);
			Dir.Z = 0.f;
			if (Dir.SizeSquared() < 100.f) Dir = FVector(FMath::FRandRange(-1.f, 1.f), FMath::FRandRange(-1.f, 1.f), 0.f);
			Dir.Normalize();
			const float Spd = FMath::FRandRange(1400.f, 3400.f);
			M.Vel = Dir * Spd + FVector(0.f, 0.f, FMath::FRandRange(1800.f, 4200.f));
		}
	}
}

// Stagger the build by height and column. The last update writes exact authored
// positions, including on an early shot. No per-block traffic across the bridge.
void FHqVoxelEngine::TickAssembly(float Dt)
{
	if (AssemblyTime < 0.f) return;
	AssemblyTime += Dt;
	const bool Done = AssemblyTime >= 3.25f || bColumnFall || bBreached;
	TSet<UInstancedStaticMeshComponent*> Dirty;
	for (int32 I = 0; I < BuiltVoxels.Num(); ++I)
	{
		const auto& V = BuiltVoxels[I];
		if (!VoxelAlive[I] || !(V.Flags & 1)) continue;
		auto* Mesh = MatISMs.FindRef(VoxelMatByIndex[I]);
		if (!Mesh) continue;
		const float Delay = FMath::Clamp(V.Y * .068f, 0.f, 1.84f) + .22f * (1.f + FMath::Sin(V.X * .57f + V.Z * .17f));
		const float T = Done ? 1.f : FMath::Clamp((AssemblyTime - Delay) / .96f, 0.f, 1.f);
		const float Lift = T < .82f ? 39.f * (1.f - FMath::Square(T / .82f)) : .42f * FMath::Sin((T - .82f) * PI / .18f);
		const FVector P = Hq::ToUnreal(V.X, V.Y + (Done ? 0.f : Lift), V.Z);
		Mesh->UpdateInstanceTransform(VoxelInstByIndex[I], FTransform(FRotator::ZeroRotator, P, VoxelScale[I]), false, false, true);
		Dirty.Add(Mesh);
	}
	for (auto* Mesh : Dirty) Mesh->MarkRenderStateDirty();
	if (Done) AssemblyTime = -1.f;
}

void FHqVoxelEngine::Tick(float DeltaSeconds)
{
	if (!bActive) return;
	TickAssembly(FMath::Min(DeltaSeconds, .05f));
	if (BlastClock >= 0.f)
	{
		BlastClock += DeltaSeconds;
	}
	if (bColumnFall && BlastClock >= 0.f)
	{
		if (!FlashLight.IsValid() && BlastClock < 0.65f && FlashOwner.IsValid())
		{
			UPointLightComponent* PL = NewObject<UPointLightComponent>(FlashOwner.Get());
			PL->SetupAttachment(FlashOwner->GetRootComponent());
			PL->SetWorldLocation(FlashPosU + FVector(0.f, 250.f, 150.f));
			PL->SetLightColor(FLinearColor::FromSRGBColor(FColor(0xFF, 0xAD, 0x52)));
			PL->SetAttenuationRadius(StageId == TEXT("bomb-01-cabin") ? 600.f : 1400.f);
			PL->SetCastShadows(false);
			PL->RegisterComponent();
			FlashLight = PL;
		}
		if (FlashLight.IsValid())
		{
			float K = BlastClock < 0.65f ? 1.f - BlastClock / 0.65f : 0.f;
			if (StageId == TEXT("bomb-01-cabin"))
			{
				// short warm light: peak at 0.035 s, gone by 0.20 s
				const float Up = FMath::Clamp(BlastClock / 0.035f, 0.f, 1.f);
				const float Down = 1.f - FMath::Clamp((BlastClock - 0.035f) / 0.145f, 0.f, 1.f);
				K = Up * Down * Down;
			}
			FlashLight->SetIntensity((StageId == TEXT("bomb-01-cabin") ? 420000.f : 900000.f) * K);
			FlashLight->SetVisibility(K > 0.f);
		}
	}
	if (BlastClock >= 0.f && !bColumnFall)
	{
		for (int32 Ci = 0; Ci < Clusters.Num(); Ci++)
			if (!Clusters[Ci].bReleased && BlastClock >= Clusters[Ci].Release) ReleaseCluster(Ci);
		if (!bHeapBuilt && !LodgeCenterU.IsNearlyZero()) BuildAuthoredHeap();
		if (bHeapBuilt)
		{
			const float Rise = FMath::Clamp((BlastClock - 0.9f) / 0.6f, 0.f, 1.f);
			const float Ease = Rise * Rise * (3.f - 2.f * Rise);
			for (FHqVoxelDebris& Hp : Heap) Hp.Pos.Z = Hp.FinalZ - (1.f - Ease) * 650.f;
			if (BlastClock >= 1.0f)
			{
				for (int32 I = Debris.Num() - 1; I >= 0; I--)
				{
					FHqVoxelDebris& D = Debris[I];
					if (D.MatId < 0 || D.bBarrel || D.ClusterId >= 0) continue;
					const float DX = (D.Pos.X - LodgeCenterU.X) / 560.f, DY = (D.Pos.Y - LodgeCenterU.Y) / 820.f;
					(void)DX; (void)DY; // conserve mass: fallen pieces stay as part of the heap
				}
			}
		}
	}
	// Sub-steps: cover the real frame delta in steps of at most 1/60 s (never clamp time away).
	const float RealDt = FMath::Min(DeltaSeconds, 0.5f);
	const int32 Steps = FMath::Clamp(FMath::CeilToInt(RealDt * 60.f), 1, 30);
	const float Dt = RealDt / Steps;
	if (BlastClock >= 0.f && Debris.Num() > 0 && FParse::Param(FCommandLine::Get(), TEXT("HqDebrisLog")))
	{
		for (int32 R = 0; R < 3; R++)
		{
			if (TrackIds[R] < 0) continue;
			for (const FHqVoxelDebris& L : Debris)
				if (L.TrackId == TrackIds[R])
				{
					UE_LOG(LogTemp, Display, TEXT("VOXEL_DEBRIS_LOG: region=%d id=%d clock=%.3f frameDt=%.4f steps=%d z=%.1f vz=%.1f settled=%d grav=%.0f n=%d"), R, L.TrackId, BlastClock, DeltaSeconds, Steps, L.Pos.Z, L.Vel.Z, L.bSettled ? 1 : 0, L.Grav, Debris.Num());
					break;
				}
		}
	}

	if (Debris.Num() > 0)
	{
	  for (int32 Step = 0; Step < Steps; Step++)
	  {
		for (int32 I = Debris.Num() - 1; I >= 0; I--)
		{
			FHqVoxelDebris& D = Debris[I];
			D.Life += Dt;
			if (D.Life >= D.MaxLife)
			{
				if (D.bBarrel && D.MatId >= 0) BarrelDebrisSpawned = FMath::Max(0, BarrelDebrisSpawned - 1);
				Debris.RemoveAtSwap(I);
				continue;
			}
			if (D.bSettled) continue;
			if (D.ClusterId >= 0) continue;
			D.Vel.Z -= D.Grav * Dt;
			D.Pos += D.Vel * Dt;
			D.Rot += D.Spin * Dt;
			const float HalfH = (D.MatId >= 0 ? (float)D.Scale3.Z : D.Scale) * 50.f;
			const float GroundZ = HalfH + 20.f + (D.MatId >= 0 ? 50.f : 0.f);
			if (D.Pos.Z < GroundZ)
			{
				D.Pos.Z = GroundZ;
				// Lodge pieces: at most one small bounce, then rest (fast impacts used to bounce high and settle after 2 s).
				if (D.MatId >= 0 && (!D.bBarrel ? (D.Bounces >= 1 || FMath::Abs(D.Vel.Z) < 700.f) : (FMath::Abs(D.Vel.Z) < 260.f || D.Bounces >= 2)))
				{
					D.bSettled = true;
					D.Vel = FVector::ZeroVector;
					// Rubble heap: target rest-height field around the lodge centre, 2-3 m at the centre falling off to the sides.
					if (!D.bBarrel)
					{
						float Dist = FVector::Dist2D(D.Pos, LodgeCenterU);
						const float PMax = FMath::Max3((float)D.Scale3.X, (float)D.Scale3.Y, (float)D.Scale3.Z);
						if (PMax >= 0.7f && Dist > 560.f && !LodgeCenterU.IsNearlyZero())
						{
							const FVector2D Off(D.Pos.X - LodgeCenterU.X, D.Pos.Y - LodgeCenterU.Y);
							const float Target = FMath::FRandRange(200.f, 540.f);
							D.Pos.X = LodgeCenterU.X + Off.X / Dist * Target;
							D.Pos.Y = LodgeCenterU.Y + Off.Y / Dist * Target;
							Dist = Target;
						}
						const float T = FMath::Clamp(1.f - Dist / 1150.f, 0.f, 1.f);
						const float HeapH = 400.f * T * T * (3.f - 2.f * T); // smoothstep, ~4 m centre
						D.Pos.Z = GroundZ + HeapH * FMath::FRandRange(0.55f, 1.0f);
						if (FParse::Param(FCommandLine::Get(), TEXT("HqDebrisLog")))
							UE_LOG(LogTemp, Display, TEXT("VOXEL_REST: id=%d region=%d clock=%.2f dist=%.0f groundZ=%.0f restZ=%.0f heapH=%.0f"), D.TrackId, D.Region, BlastClock, Dist, GroundZ, D.Pos.Z, HeapH);
					}
					D.Rot = FRotator(0.f, D.Rot.Yaw, 0.f);
				}
				else
				{
					D.Bounces++;
					D.Vel.Z = -D.Vel.Z * (D.bBarrel ? 0.28f : 0.16f);
					D.Vel.X *= 0.6f;
					D.Vel.Y *= 0.6f;
					D.Spin *= 0.5f;
				}
			}
		}
	  }
	}

	if (BlastClock >= 0.f && !bColumnFall) UpdateClusters(RealDt);

	if (Fireworks.Num() > 0)
	{
		for (int32 I = Fireworks.Num() - 1; I >= 0; I--)
		{
			FHqVoxelFirework& Fw = Fireworks[I];
			Fw.Life += Dt;
			if (Fw.Life >= Fw.MaxLife)
			{
				Fireworks.RemoveAtSwap(I);
				continue;
			}
			Fw.Vel.Z -= 1150.f * Dt;
			Fw.Vel *= (1.f - 0.55f * Dt);
			Fw.Pos += Fw.Vel * Dt;
		}
	}

	if (Shockwaves.Num() > 0)
	{
		for (int32 I = Shockwaves.Num() - 1; I >= 0; I--)
		{
			Shockwaves[I].Life += Dt;
			if (Shockwaves[I].Life >= Shockwaves[I].MaxLife)
			{
				Shockwaves.RemoveAtSwap(I);
			}
		}
	}

	bool bAnyBlastedMob = false;
	for (FHqVoxelMobRuntime& M : Mobs)
	{
		if (!M.bAlive || !M.bBlasted) continue;
		bAnyBlastedMob = true;
		M.Vel.Z -= 2200.f * Dt;
		M.Pos += M.Vel * Dt;
		M.PitchDeg += 340.f * Dt;
		M.RollDeg += 260.f * Dt;
		M.YawDeg += 410.f * Dt;
		if (M.Pos.Z < 0.f)
		{
			M.Pos.Z = 0.f;
			M.Vel.Z = -M.Vel.Z * 0.45f;
			M.Vel.X *= 0.76f;
			M.Vel.Y *= 0.76f;
			if (FMath::Abs(M.Vel.Z) < 120.f && FVector2D(M.Vel.X, M.Vel.Y).Size() < 120.f)
			{
				M.bAlive = false;
			}
		}
	}
	if (bAnyBlastedMob) SyncMobsISM();

	for (FHqVoxelDebris& D : Fx)
	{
		if (D.Region == 5) continue;
		D.Life += RealDt;
		if (D.Region == 2) D.Vel.Z -= 900.f * RealDt;
		if (D.Region == 4) { D.Vel.X *= (1.f - 1.2f * RealDt); D.Vel.Y *= (1.f - 1.2f * RealDt); }
		D.Pos += D.Vel * RealDt;
		if (D.Region == 4 && D.Pos.Z < 90.f && !(StageId.StartsWith(TEXT("bomb-")) && !MechanicName.Contains(TEXT("500")))) { D.Pos.Z = 90.f; D.Vel.Z = 0.f; }
	}
	SyncDebrisAndShockwavesISM();
}

void FHqVoxelEngine::SyncMobsISM()
{
	if (!MobInkISM || !MobTrimISM || !MobHeadISM || !MobTorsoISM || !MobLegsISM || !MobArmsISM) return;
	MobHeadISM->ClearInstances();
	MobInkISM->ClearInstances();
	MobTrimISM->ClearInstances();
	TArray<FTransform> Ink, Trim;
	MobTorsoISM->ClearInstances();
	MobLegsISM->ClearInstances();
	MobArmsISM->ClearInstances();

	TArray<FTransform> Heads, Torsos, Legs, Arms;
	Heads.Reserve(Mobs.Num());
	Torsos.Reserve(Mobs.Num());
	Legs.Reserve(Mobs.Num());
	Arms.Reserve(Mobs.Num());

	for (const FHqVoxelMobRuntime& M : Mobs)
	{
		if (!M.bAlive) continue;
		const float S = M.Scale;
		const FRotator R(M.PitchDeg, M.YawDeg, M.RollDeg);
		// Amber goggles, dark lenses and three silhouettes on the same batched rig.
		const FVector Head = M.Pos + FVector(0, 0, 182.f * S);
		auto Detail = [&](TArray<FTransform>& Batch, FVector Offset, FVector Size)
		{
			Batch.Emplace(R, Head + R.RotateVector(Offset * S), Size * S);
		};
		Detail(Trim, FVector(-35, 0, 3), FVector(.08, .76, .28));
		for (int32 Side : {-1, 1})
		{
			Detail(Ink, FVector(-40, Side * 16, 3), FVector(.05, .17, .18));
			switch (M.Id % 3)
			{
			case 0: Detail(Trim, FVector(0, Side * 25, 43), FVector(.24, .14, .24)); break;
			case 1: Detail(Ink, FVector(0, Side * 38, 1), FVector(.32, .12, .36)); break;
			default: Detail(Trim, FVector(0, Side * 43, 18), FVector(.15, .24, .14)); break;
			}
		}
		if (M.Id % 3 == 1) Detail(Trim, FVector(0, 0, 44), FVector(.64, .12, .2));
		Legs.Add(FTransform(R, M.Pos + FVector(0, 0, 38.f * S), FVector(0.45f * S, 0.72f * S, 0.76f * S)));
		Torsos.Add(FTransform(R, M.Pos + FVector(0, 0, 108.f * S), FVector(0.48f * S, 0.85f * S, 0.82f * S)));
		Heads.Add(FTransform(R, M.Pos + FVector(0, 0, 182.f * S), FVector(0.68f * S, 0.68f * S, 0.68f * S)));
		Arms.Add(FTransform(R, M.Pos + FVector(0, 0, 124.f * S), FVector(0.95f * S, 1.35f * S, 0.30f * S)));
	}
	MobLegsISM->AddInstances(Legs, false, false);
	MobTorsoISM->AddInstances(Torsos, false, false);
	MobInkISM->AddInstances(Ink, false, false);
	MobTrimISM->AddInstances(Trim, false, false);
	MobHeadISM->AddInstances(Heads, false, false);
	MobArmsISM->AddInstances(Arms, false, false);
}

void FHqVoxelEngine::SyncDebrisAndShockwavesISM()
{
	if (DebrisISM)
	{
		DebrisISM->ClearInstances();
		if (Debris.Num() > 0)
		{
			TArray<FTransform> Tr;
			Tr.Reserve(Debris.Num());
			for (const FHqVoxelDebris& D : Debris)
			{
				if (D.MatId >= 0) continue;
				const float Fade = 1.f - FMath::Clamp((D.Life - D.MaxLife * 0.65f) / (D.MaxLife * 0.35f), 0.f, 1.f);
				Tr.Add(FTransform(D.Rot, D.Pos, FVector(D.Scale * Fade)));
			}
			DebrisISM->AddInstances(Tr, false, false);
		}
	}
	{
		TMap<int32, TArray<FTransform>> ByMat;
		for (const FHqVoxelDebris& D : Debris)
		{
			if (D.MatId < 0) continue;
			ByMat.FindOrAdd(D.MatId).Add(FTransform(D.Rot, D.Pos, D.Scale3));
		}
		if (bColumnFall && Column.IsBuilt())
		{
			for (const FHqCollapseCube& C : Column.Cubes)
			{
				FVector P; FRotator R;
				const FVector Sz = Column.SizeAt(C, BlastClock);
				if (Sz.IsNearlyZero()) continue;
				Column.Evaluate(C, BlastClock, P, R);
				ByMat.FindOrAdd(C.Mat).Add(FTransform(R, Hq::ToUnreal(P.X, P.Y, P.Z), FVector(Sz.Z, Sz.X, Sz.Y)));
			}
		}
			// L01 r1m item 2: three fragment scales as extra instanced debris in the lodge's own materials.
			// 15 chunks 0.6-1.4 m at 4-9 m/s, 130 masonry 0.12-0.4 m at 8-17 m/s, 450 chips 0.025-0.09 m at 12-28 m/s.
			if (StageId == TEXT("bomb-01-cabin") && BlastClock > 0.03f && Column.Cubes.Num() > 0)
			{
				const float TT = BlastClock;
				FRandomStream FR(4242);
				const FVector BombC(FlashPosU.Y / 100.f, FlashPosU.Z / 100.f, -FlashPosU.X / 100.f - 1.0f);
				const int32 N = Column.Cubes.Num();
				for (int32 I = 0; I < 595; I++)
				{
					const int32 Cls = I < 15 ? 0 : (I < 145 ? 1 : 2);
					const float Sz = Cls == 0 ? FR.FRandRange(0.6f, 1.4f) : (Cls == 1 ? FR.FRandRange(0.12f, 0.4f) : FR.FRandRange(0.025f, 0.09f));
					const float Spd = Cls == 0 ? FR.FRandRange(4.f, 9.f) : (Cls == 1 ? FR.FRandRange(8.f, 17.f) : FR.FRandRange(12.f, 28.f));
					const bool bUp = FR.FRand() < 0.65f;
					const float El = FMath::DegreesToRadians(bUp ? FR.FRandRange(25.f, 70.f) : FR.FRandRange(-5.f, 20.f));
					const float Az = FR.FRandRange(-0.1f, 1.1f) * PI; // toward the camera half (+Z game? use sin)
					const float Birth = FR.FRandRange(0.03f, Cls == 2 ? 0.12f : 0.2f);
					const float Spin = FR.FRandRange(120.f, 720.f) * (FR.FRand() < 0.5f ? -1.f : 1.f);
					const float S2 = FR.FRandRange(120.f, 720.f);
					const int32 Mat = Column.Cubes[(I * 7919) % N].Mat;
					const float Age = TT - Birth;
					if (Age <= 0.f) continue;
					const FVector V(FMath::Cos(Az) * FMath::Cos(El) * Spd, FMath::Sin(El) * Spd, FMath::Sin(Az) * FMath::Cos(El) * Spd);
					const FVector P0 = BombC + FVector(FR.FRandRange(-1.5f, 1.5f), FR.FRandRange(0.3f, 2.f), FR.FRandRange(0.f, 1.5f));
					// ballistic with ground at y ~0.5, one small bounce, rest
					const float G = 18.f;
					const float THit = (V.Y + FMath::Sqrt(V.Y * V.Y + 2.f * G * FMath::Max(0.f, (float)P0.Y - 0.5f))) / G;
					FVector P;
					float Rot = Age;
					if (Age < THit) P = P0 + V * Age - FVector(0.f, 0.5f * G * Age * Age, 0.f);
					else
					{
						const FVector PH = P0 + V * THit - FVector(0.f, 0.5f * G * THit * THit, 0.f);
						const float A2 = Age - THit;
						const float Vy2 = FMath::Abs(V.Y - G * THit) * 0.28f;
						const float Tb = 2.f * Vy2 / G;
						if (A2 < Tb) { P = PH + FVector(V.X * 0.4f * A2, Vy2 * A2 - 0.5f * G * A2 * A2, V.Z * 0.4f * A2); }
						else { P = PH + FVector(V.X * 0.4f * Tb, 0.f, V.Z * 0.4f * Tb); Rot = THit + Tb; }
						P.Y = FMath::Max((float)P.Y, 0.5f + Sz * 0.5f);
					}
					// stay at the house: never let extra fragments roll onto the foreground path/grass
					if (P.Z > -51.5f) { P.Z = -51.5f - 0.15f * (P.Z + 51.5f); }
					float S = Sz;
					// extra fragments are transient: shrink away 1.3-2.0 s (small bits persist only near the foundation)
					if (TT > 1.3f && !(Cls == 2 && I % 3 == 0)) S *= FMath::Clamp((2.0f - TT) / 0.7f, 0.f, 1.f);
					else if (TT > 2.6f) S *= FMath::Clamp((3.2f - TT) / 0.6f, 0.f, 1.f);
					if (Cls == 2 && TT > 2.6f) S *= FMath::Clamp((3.2f - TT) / 0.6f, 0.f, 1.f);
					if (S < 0.005f) continue;
					ByMat.FindOrAdd(Mat).Add(FTransform(FRotator(Rot * Spin, Rot * S2, Rot * Spin * 0.5f), Hq::ToUnreal(P.X, P.Y, P.Z), FVector(S, S * 0.8f, S * 1.1f)));
				}
			}
		else if (bHeapBuilt && BlastClock >= 0.9f)
			for (const FHqVoxelDebris& Hp : Heap) ByMat.FindOrAdd(Hp.MatId).Add(FTransform(Hp.Rot, Hp.Pos, Hp.Scale3));
		for (TPair<int32, TArray<FTransform>>& B : ByMat)
		{
			if (DebrisMatISMs.Contains(B.Key) || !OwnerWorld || !DebrisCubeMesh) continue;
			UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(OwnerWorld);
			C->SetupAttachment(OwnerWorld->GetRootComponent());
			C->SetMobility(EComponentMobility::Movable);
			C->SetStaticMesh(DebrisCubeMesh);
			if (UInstancedStaticMeshComponent** Src = MatISMs.Find(B.Key)) if (*Src) C->SetMaterial(0, (*Src)->GetMaterial(0));
			C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			C->SetCastShadow(bColumnFall);
			C->RegisterComponent();
			DebrisMatISMs.Add(B.Key, C);
		}
		for (TPair<int32, UInstancedStaticMeshComponent*>& P : DebrisMatISMs)
		{
			if (!P.Value) continue;
			P.Value->ClearInstances();
			if (TArray<FTransform>* L = ByMat.Find(P.Key)) P.Value->AddInstances(*L, false, false);
		}
	}
	TArray<FTransform> FwTr[3];
	if (ShockwaveISM)
	{
		ShockwaveISM->ClearInstances();
		if (Shockwaves.Num() > 0)
		{
			TArray<FTransform> Tr;
			const bool bBombWave = StageId.StartsWith(TEXT("bomb-"));
			Tr.Reserve(Shockwaves.Num() * (bBombWave ? 151 : 61));
			for (const FHqVoxelShockwave& Sw : Shockwaves)
			{
				const float T = FMath::Clamp(Sw.Life / Sw.MaxLife, 0.f, 1.f);
				const float Fade = 1.f - T;
				const float R = Sw.MaxRadiusCm * (1.f - Fade * Fade);
				if (Sw.Life < .09f && (!SoftISM[0] || StageId != TEXT("bomb-01-cabin")))
					Tr.Emplace(FRotator(0, 45, 45), Sw.Pos, FVector(.005f * Sw.MaxRadiusCm * (1.f - Sw.Life / .09f)));
				// A staggered corona tracks the impact, even on a side breach.
				// Reuse existing instancers. No per-fragment components or physics.
				if (bBombWave)
				{
					for (int32 J=0; J<18; ++J)
					{
						const float Age = T - .025f*(J%5);
						if (Age <= 0.f || Age >= .94f) continue;
						const FVector Dir = FRotator(19+(J*29)%65, J*137.508f, 0).Vector();
						const float Reach = Sw.MaxRadiusCm*(.93f+.13f*(J%4));
						for (int32 K=0; K<5; ++K)
						{
							const float A = Age - K*.032f;
							if (A <= 0.f) break;
							const FVector P = Sw.Pos + Dir*(Reach*A*(2.f-A)) - FVector::UpVector*(Reach*.72f*A*A);
							if (P.Z < 0.) continue;
							const float Size = (.19f+.00054f*Reach)*(1.f-Age)* (1.f-.16f*K);
							const FRotator Spin(J*27+340*A, J*45, K*52+A*217);
							if (!K) FwTr[0].Emplace(Spin,P,FVector(Size));
							else Tr.Emplace(Spin,P,FVector(Size));
						}
					}
				}
				// Leave the centre open as the pressure front races across the ground.
				for (int32 I = 0; I < 36; ++I)
				{
					const FRotator Yaw(0, I * 10.f, 0);
					Tr.Emplace(Yaw, Sw.Pos + Yaw.Vector() * R, FVector(.30f * Fade, R * .0015f * Fade, .22f * Fade));
				}
				for (int32 I = 0; I < 24; ++I)
				{
					const FVector Ray = FRotator(12 + (I * 31) % 70, I * 137.5f, 0).Vector();
					const FVector Offset = Ray * R * (1.f + .19f * (I % 4)) - FVector(0, 0, Sw.MaxRadiusCm * T * T);
					if (Sw.Life < .46f)
						Tr.Emplace(Offset.Rotation(), Sw.Pos + Offset, FVector(2.15f, .31f, .31f) * Fade);
					// Scatter bright voxel chips in a fan, leaving a clear line through the centre.
					const FRotator Spin(I * 31 + T * 480, T * 290, I * 43);
					const float Width = FMath::Min(1.05f, Sw.MaxRadiusCm * .0011f) * Fade;
					const float Chip = Width * FMath::Max(0.f, 1.f - Sw.Life * 3.5f);
					if (Chip > .03f && !StageId.StartsWith(TEXT("bomb-"))) FwTr[I % 3].Emplace(Spin, Sw.Pos + Offset * .84f, FVector(Chip));
				}
			}
			ShockwaveISM->AddInstances(Tr, false, false);
		}
	}
	for (const FHqVoxelFirework& Fw : Fireworks)
	{
		const float Fade = 1.f - FMath::Clamp(Fw.Life / Fw.MaxLife, 0.f, 1.f);
		const float Sc = Fw.Scale * Fade;
		if (Sc > 0.02f)
		{
			FwTr[Fw.ColorIdx % 3].Add(FTransform(FRotator(Fw.Life * 420.f, Fw.Life * 310.f, 0.f), Fw.Pos, FVector(Sc)));
		}
	}
	for (int32 c = 0; c < 3; c++)
	{
		if (FireworkISM[c])
		{
			FireworkISM[c]->ClearInstances();
			if (FwTr[c].Num() > 0) FireworkISM[c]->AddInstances(FwTr[c], false, false);
		}
	}
	{
		TArray<FTransform> FT[6];
		const float T = BlastClock;
		for (const FHqVoxelDebris& D : Fx)
		{
			if (T < 0.f) break;
			FVector Sc(D.Scale);
			const bool bNewLook = StageId.StartsWith(TEXT("bomb-")) && !MechanicName.Contains(TEXT("500"));
			if (D.Region == 6) continue; // flame drawn below as a pure function of BlastClock
			if ((D.Region == 0 || D.Region == 1 || D.Region == 2) && bNewLook)
			{
				if (T < D.Birth || T > D.MaxLife) {
					// a second, weaker shower of gold sparks covers debris that shrinks into the smoke
					if (StageId != TEXT("bomb-01-cabin") && D.Region == 2 && T >= 0.9f && T < 1.6f)
					{
						const float Phase = FMath::Frac((T - 0.9f) / 0.35f + D.Scale * 37.f);
						const int32 Sel = FMath::FloorToInt(D.Vel.X) % 4;
						if (Sel == 0)
						{
							const FVector Dir2(D.Spin.Pitch, D.Spin.Yaw, D.Spin.Roll);
							const FVector P2 = Hq::ToUnreal(-1.f + Dir2.Y * 7.f, 9.f + Dir2.Z * 4.f, -58.f) + Dir2 * (Phase * 250.f);
							const float Fade2 = FMath::Sin(PI * Phase) * FMath::Sin(PI * (T - 0.9f) / 0.7f);
							FT[2].Add(FTransform(D.Rot, P2, FVector(0.30f, 0.055f, 0.055f) * Fade2));
						}
					}
					continue;
				}
				const float Age = T - D.Birth;
				const float LifeK = FMath::Clamp((D.MaxLife - T) / FMath::Max(0.01f, (D.MaxLife - D.Birth) * 0.5f), 0.f, 1.f);
				const FVector Org = FlashPosU - FVector(0.f, 0.f, 100.f);
				if (D.Region == 0)
				{
					const float Rad = 25.f + 100.f * FMath::Clamp(T / 0.055f, 0.f, 1.f);
					FT[0].Add(FTransform(D.Rot, Org + D.Scale3 * Rad, FVector(D.Scale * (0.5f + 0.32f * FMath::Min(1.f, T / 0.055f)))));
				}
				else if (D.Region == 1 && D.Grav > 100.f)
				{
					const FVector P = Org + D.Scale3 * (60.f + D.Vel.X * Age) - FVector(0.f, 0.f, 300.f * Age * Age);
					FT[1].Add(FTransform(D.Rot + FRotator(Age * 300.f, Age * 200.f, 0.f), P, FVector(D.Scale * LifeK)));
				}
				else if (D.Region == 1)
				{
					const float K = FMath::Clamp(Age / 0.11f, 0.08f, 1.f);
					const float Fade = T < 0.30f ? 1.f : FMath::Clamp((D.MaxLife - T) / FMath::Max(0.01f, D.MaxLife - 0.30f), 0.f, 1.f);
					FT[T < 0.07f ? 0 : 1].Add(FTransform(D.Rot + FRotator(Age * 120.f, Age * 90.f, 0.f), Org + D.Scale3 * D.Vel.X * K + FVector(0.f, 0.f, 60.f * Age), FVector(D.Scale * Fade)));
				}
				else if (StageId == TEXT("bomb-01-cabin"))
				{
					if (T > 0.18f || T < 0.015f) continue;
					const FVector Dir(D.Spin.Pitch, D.Spin.Yaw, D.Spin.Roll);
					const float Spd = FMath::Lerp(1800.f, 4200.f, FMath::Clamp((D.Vel.X - 1400.f) / 1800.f, 0.f, 1.f)); // 18-42 m/s
					FVector P = Org + Dir * (30.f + Spd * Age);
					P.Z -= 450.f * Age * Age;
					const float Life = FMath::Clamp((D.MaxLife - D.Birth) , 0.2f, 0.33f);
					const float Fade = 1.f - FMath::Clamp((Age - Life * 0.55f) / (Life * 0.45f + 0.02f), 0.f, 1.f);
					const float End = 1.f - FMath::Clamp((T - 0.15f) / 0.03f, 0.f, 1.f);
					const float Len = FMath::Lerp(0.2f, 0.9f, FMath::Clamp(D.Scale3.X * 0.07f / 0.65f, 0.f, 1.f));
					const float Thick = 0.015f + 0.03f * D.Birth;
					FT[2].Add(FTransform(D.Rot, P, FVector(Len, Thick, Thick) * Fade * End));
					continue;
				}
				else
				{
					const FVector Dir(D.Spin.Pitch, D.Spin.Yaw, D.Spin.Roll);
					FVector P = Org + Dir * (40.f + D.Vel.X * Age);
					P.Z -= 250.f * Age * Age;
					const float Len = D.Scale3.X * D.Scale;
					FT[2].Add(FTransform(D.Rot, P, FVector(Len, D.Scale, D.Scale) * (T > 0.22f ? LifeK : 1.f)));
				}
				continue;
			}
			else if (D.Region == 0)
			{
				if (T > D.MaxLife) continue;
				Sc *= (0.8f + 3.7f * FMath::Clamp(T / 0.11f, 0.f, 1.f)) * (T > 0.08f ? (D.MaxLife - T) / 0.03f : 1.f);
			}
			else if (D.Region == 1 && bNewLook)
			{
				if (T > D.MaxLife || T > 0.45f) continue;
				Sc = FVector(FMath::Min((float)Sc.X, 0.5f));
				Sc *= (T < 0.2f ? 1.f : FMath::Clamp((D.MaxLife - T) / FMath::Max(0.05f, D.MaxLife - 0.2f), 0.f, 1.f));
			}
			else if (D.Region == 1)
			{
				if (T < 0.04f || D.Life > D.MaxLife) continue;
				Sc *= FMath::Clamp(D.Life / 0.08f, 0.4f, 1.f) * (1.f - 0.5f * FMath::Clamp(D.Life / D.MaxLife, 0.f, 1.f));
			}
			else if (D.Region == 2)
			{
				if (D.Life > D.MaxLife) continue;
				const float F = 1.f - 0.6f * D.Life / D.MaxLife;
				FT[2].Add(FTransform(D.Rot, D.Pos, D.Scale3 * F));
				continue;
			}
			else if (D.Region == 3)
			{
				if (D.MaxLife > 100.f) { FT[3].Add(FTransform(D.Rot, D.Pos, FVector(D.Scale, D.Scale, 0.05f))); continue; } // olive scorch rim
				if (T > D.MaxLife) continue;
				FT[2].Add(FTransform(D.Rot, D.Pos, FVector(0.45f, 0.45f, 0.08f) * (1.f - 0.5f * T / D.MaxLife)));
				continue;
			}
			else if (D.Region == 4 && bNewLook)
			{
				if (T < D.Birth || T > 2.5f) continue;
				const float Age = T - D.Birth;
				const float Grow = FMath::Clamp(Age / 0.35f, 0.15f, 1.f);
				const float Shrink = 1.f;
				const float Shrink2 = T < 1.9f ? 1.f : FMath::Clamp((2.5f - T) / 0.6f, 0.f, 1.f);
				(void)Shrink;
				Sc *= FMath::Clamp(Age / 0.15f, 0.35f, 1.f) * Shrink2;
			}
			else if (D.Region == 4)
			{
				if (T < D.Birth || D.Life > D.MaxLife) continue;
				Sc *= 1.f - 0.7f * D.Life / D.MaxLife;
			}
			else if (D.Region == 5)
			{
				Sc = FVector(D.Scale, D.Scale, 0.06f);
			}
			if (Sc.GetMax() < 0.03f) continue;
			FT[D.Region].Add(FTransform(D.Rot, D.Pos, Sc));
		}
		// l01p flame: pure function of BlastClock
		{
			TArray<FTransform> FL[4];
			const bool bNewLookF = StageId.StartsWith(TEXT("bomb-")) && !MechanicName.Contains(TEXT("500"));
			int32 NDrawn = 0; double SumSize = 0.0;
			FVector Org = FVector::ZeroVector;
			if (bNewLookF && T >= 0.f && T < 1.2f)
			{
				auto Keys = [](float t, const float* K) -> float
				{
					const float TS[5] = { 0.05f, 0.25f, 0.45f, 0.8f, 1.2f };
					if (t <= TS[0]) return K[0] * FMath::Clamp(t / 0.05f, 0.2f, 1.f);
					for (int32 I = 1; I < 5; I++) if (t <= TS[I]) return FMath::Lerp(K[I-1], K[I], (t - TS[I-1]) / (TS[I] - TS[I-1]));
					return K[4];
				};
				const float RK[5] = { 3.2f, 6.5f, 7.5f, 5.f, 2.f };
				const float CK[5] = { 1.8f, 2.5f, 2.f, 1.5f, 1.f };
				const float HK[5] = { 2.f, 4.f, 5.5f, 7.f, 8.f };
				auto Curve = [&](float t) -> float { return Keys(t, RK); };
				const float St = T <= 0.9f ? 1.f : FMath::Clamp((1.2f - T) / 0.3f, 0.f, 1.f);
				// centre measured from the porch front (game z -51.9): toward camera (+Z) and height
				const float DoorZ = -51.9f;
				const float TowardCam = Keys(T, CK);
				const float Height = Keys(T, HK);
				Org = FVector(-(DoorZ + TowardCam) * 100.f, FlashPosU.Y, Height * 100.f);
				int32 FlameIdx = 0;
				for (const FHqVoxelDebris& D : Fx)
				{
					if (D.Region != 6) continue;
					const int32 MyIdx = FlameIdx++;
					if (StageId == TEXT("bomb-01-cabin")) continue; // r1m: no big flame cubes
					const float Delay = D.Vel.Z;
					if (T < Delay) continue;
					const float td = T - Delay;
					const float ri = D.Birth;
					const FVector P = Org + D.Scale3 * (Curve(td) * ri * 100.f);
					float Sz = D.Scale * St * FMath::Clamp(td / 0.03f, 0.3f, 1.f);
					if (StageId == TEXT("bomb-01-cabin")) Sz *= 0.55f * (1.f - FMath::Clamp((T - 0.22f) / 0.10f, 0.f, 1.f));
					if (Sz < 0.03f) continue;
					const float U = T + 0.22f * ri;
					const float Uc = T + 0.12f * ri;
					int32 Bucket = Uc < 0.08f ? 0 : (Uc < 0.22f ? 1 : (ri > 0.82f ? 2 : 1)); // white core -> lemon -> gold, orange only at the edge, never grey
					if (StageId == TEXT("bomb-01-cabin"))
						Bucket = (ri < 0.38f && T < 0.55f) ? 0 : (ri < 0.72f ? 1 : 2);
					FL[Bucket].Add(FTransform(D.Rot + FRotator(T * 90.f, T * 60.f, 0.f), P, FVector(Sz)));
					NDrawn++; SumSize += Sz;
				}
			}
	{
		// L01 r1: phased detonation (flash, three lobes) and warm dust, pure functions of BlastClock.
		TArray<FTransform> Soft[7];
		if (StageId == TEXT("bomb-01-cabin") && T >= 0.f && SoftISM[0])
		{
			auto Sm = [](float X) { X = FMath::Clamp(X, 0.f, 1.f); return X * X * (3.f - 2.f * X); };
			const float FireScale = 2.45f;
			// FlashPosU = unreal (-(bombZ+1), bombX, bombY)
			const FVector BC(FlashPosU.Y / 100.f, FlashPosU.Z / 100.f, -FlashPosU.X / 100.f - 1.0f);
			// white-hot flash 0-0.095 s, radius 0.25 -> 1.4 m (scaled)
			if (T < 0.095f)
			{
				const float K = FMath::Clamp(T / 0.045f, 0.f, 1.f);
				const float Rad = FMath::Lerp(0.25f, 1.4f, FMath::Sqrt(K)) * FireScale * 1.15f;
				const float Fade = T < 0.045f ? 1.f : 1.f - (T - 0.045f) / 0.05f;
				Soft[0].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(BC.X, BC.Y + 0.3f, BC.Z + 0.6f), FVector(Rad * 2.f * FMath::Max(0.05f, Fade))));
				if (UMaterialInstanceDynamic* M = Cast<UMaterialInstanceDynamic>(SoftISM[0]->GetMaterial(0)))
					M->SetScalarParameterValue(TEXT("Opacity"), 0.95f * FMath::Max(0.f, Fade));
			}
			// three overlapping irregular lobes 0.03-0.40 s
			if (T >= 0.03f && T < 0.40f)
			{
				const float K = FMath::Clamp((T - 0.03f) / 0.12f, 0.f, 1.f);
				const float Fade = 1.f - Sm((T - 0.24f) / 0.16f);
				const FVector Off[3] = { FVector(-0.9f, 0.5f, 0.5f), FVector(0.8f, 0.1f, 0.9f), FVector(0.1f, 1.2f, 0.2f) };
				const float Sz[3] = { 1.35f, 1.1f, 1.5f };
				for (int32 L = 0; L < 3; L++)
				{
					const float Grow = FMath::Lerp(0.55f, 1.f, FMath::Sqrt(K)) * Fade;
					const FVector C = BC + Off[L] * (0.6f + 1.2f * K) + FVector(0.f, 0.4f + 1.6f * K, 0.5f);
					const float D = Sz[L] * FireScale * Grow;
					Soft[1 + L].Add(FTransform(FRotator(L * 31.f, L * 47.f, L * 19.f), Hq::ToUnreal(C.X, C.Y, C.Z), FVector(D * 1.5f, D * 2.f, D * 1.7f)));
					// a smaller irregular companion lobe
					const FVector C2 = C + FVector(Off[L].Y * 0.6f, -0.4f, Off[L].X * 0.5f);
					Soft[1 + ((L + 1) % 3)].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(C2.X, C2.Y, C2.Z), FVector(D * 1.1f, D * 1.3f, D * 1.2f)));
				}
				for (int32 I = 1; I < 4; I++)
					if (UMaterialInstanceDynamic* M = Cast<UMaterialInstanceDynamic>(SoftISM[I]->GetMaterial(0)))
						M->SetScalarParameterValue(TEXT("Opacity"), 0.9f * Fade);
			}
		}
		// small glowing embers inside the dust, 0.22-0.8 s
		if (StageId == TEXT("bomb-01-cabin") && T >= 0.22f && T < 0.8f && SoftISM[2])
		{
			auto Sm = [](float X) { X = FMath::Clamp(X, 0.f, 1.f); return X * X * (3.f - 2.f * X); };
			FRandomStream ER(3311);
			const FVector BC(FlashPosU.Y / 100.f, FlashPosU.Z / 100.f, -FlashPosU.X / 100.f - 1.0f);
			const float Fade = (T < 0.3f ? Sm((T - 0.22f) / 0.08f) : 1.f) * (1.f - Sm((T - 0.6f) / 0.2f));
			for (int32 I = 0; I < 26; I++)
			{
				const float X = ER.FRandRange(-5.f, 5.f), Y = ER.FRandRange(0.6f, 4.5f), Z = ER.FRandRange(0.5f, 3.5f);
				const float Vx = ER.FRandRange(-1.2f, 1.2f), Vy = ER.FRandRange(0.8f, 2.4f);
				const float Sz = ER.FRandRange(0.16f, 0.34f);
				const float Age = T - 0.22f;
				const float D = Sz * FMath::Max(0.02f, Fade) * (0.75f + 0.25f * FMath::Sin(T * 40.f + I));
				const FVector C = BC + FVector(X + Vx * Age, Y + Vy * Age, Z + 0.6f * Age);
				Soft[I % 3 == 0 ? 1 : 2].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(C.X, C.Y, C.Z), FVector(D)));
			}
			for (int32 I = 1; I < 3; I++)
				if (UMaterialInstanceDynamic* M = Cast<UMaterialInstanceDynamic>(SoftISM[I]->GetMaterial(0)))
					M->SetScalarParameterValue(TEXT("Opacity"), 0.95f);
		}
		// warm dust (part 3): low ground puffs, masonry dust, landing puffs. Gone by 2.8 s.
		if (StageId == TEXT("bomb-01-cabin") && T >= 0.f && SoftISM[4])
		{
			auto Sm = [](float X) { X = FMath::Clamp(X, 0.f, 1.f); return X * X * (3.f - 2.f * X); };
			FRandomStream DR(7717);
			const FVector BC(FlashPosU.Y / 100.f, FlashPosU.Z / 100.f, -FlashPosU.X / 100.f - 1.0f);
			// low puffs rolling outward, 0.04-1.3 s, 4-8 m/s (3x denser)
			for (int32 I = 0; I < 72; I++) if (I < 0)
			{
				const float Az = DR.FRandRange(-0.1f, 1.1f) * PI;
				const float Spd = DR.FRandRange(4.f, 8.f);
				const float Sz0 = DR.FRandRange(0.8f, 1.5f);
				const int32 Col = 4;
				if (T < 0.10f || T >= 1.3f) continue;
				const float Age = T - 0.10f;
				const float Grow = Sm(Age / 0.18f);
				const float Fade = 1.f - Sm((T - 0.7f) / 0.6f);
				const float Dist = 1.2f + Spd * Age * (1.f - 0.5f * Sm(Age / 0.8f));
				FVector C = BC + FVector(FMath::Cos(Az) * Dist, 0.f, FMath::Sin(Az) * Dist * 0.8f + 1.0f);
				C.Z = FMath::Min((float)C.Z, -51.5f); // stay at the house, never a smudge on the path
				const float D = Sz0 * 1.6f * (0.5f + 1.1f * Grow) * FMath::Max(0.02f, Fade);
				Soft[Col].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(C.X, 0.15f + D * 0.35f, C.Z), FVector(D * 1.3f, D, D * 0.8f)));
			}
			// masonry dust volumes, 0.15-2.2 s, around the facade (3x denser)
			for (int32 I = 0; I < 42; I++)
			{
				const float X = DR.FRandRange(-8.f, 8.f);
				const float Y = DR.FRandRange(0.8f, 4.5f);
				const float Z = DR.FRandRange(0.0f, 2.6f);
				const float Full = DR.FRandRange(1.8f, 3.4f);
				const float Delay = DR.FRandRange(0.f, 0.35f);
				const int32 Col = 4;
				const float Age = T - 0.30f - Delay;
				if (Age <= 0.f || T < 0.15f || T >= 2.2f) continue;
				const float Grow = Sm(Age / 0.6f);
				const float Fade = 1.f - Sm((T - 1.1f) / 0.7f);
				FVector C = BC + FVector(X * (0.7f + 0.45f * Grow) + 0.3f * FMath::Sin(Age * 3.f + I), Y + 1.3f * Age + 0.4f * Grow, Z + 0.35f * Age);
				C.Z = FMath::Min((float)C.Z, -52.0f);
				const float D = Full * 1.35f * (0.35f + 0.65f * Grow) * FMath::Max(0.02f, Fade);
				Soft[Col].Add(FTransform(FRotator(I * 23.f, I * 41.f, 0.f), Hq::ToUnreal(C.X, C.Y, C.Z), FVector(D * 1.2f, D, D * 1.1f)));
			}
			// small puffs where heavy chunks land
			for (const FHqBlastChunk& K : Column.Chunks)
			{
				const float L = K.LandTime;
				if (T < L || T > L + 1.0f || T > 2.8f) continue;
				const float Age = T - L;
				for (int32 J = 0; J < 5; J++)
				{
					const float Ang = J * 1.2566f + K.Pivot0.X;
					const float Fade = 1.f - Sm(Age / 1.0f);
					const float D = (0.6f + 1.2f * Sm(Age / 0.4f)) * FMath::Max(0.02f, Fade);
					const FVector C = K.LandPivot + FVector(FMath::Cos(Ang) * (1.2f + 2.f * Age), 0.3f + 0.6f * Age, FMath::Sin(Ang) * (1.f + 1.5f * Age));
					Soft[4].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(C.X, FMath::Max((float)C.Y, 0.6f), C.Z), FVector(D * 1.2f, D * 0.9f, D)));
				}
			}
			// a few small smoke wisps rising from the pile, 1.6-3.4 s
			if (T > 1.6f && T < 3.4f)
			{
				FRandomStream WR(915);
				for (int32 I = 0; I < 7; I++)
				{
					const float X = WR.FRandRange(-9.f, 8.f), Z = WR.FRandRange(-60.f, -55.f);
					const float Ph = WR.FRandRange(0.f, 1.f);
					const float Age = T - 1.6f;
					const float Life = Sm((Age + Ph * 0.3f) / 0.5f) * (1.f - Sm((Age - 1.0f) / 0.8f));
					const float D = (1.3f + 0.7f * Ph) * FMath::Max(0.02f, Life);
					const float Y = 5.0f + Age * 1.3f + Ph;
					Soft[4].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(X + 0.4f * FMath::Sin(Age * 2.f + I), Y, Z), FVector(D * 0.8f, D * 1.6f, D * 0.8f)));
				}
			}
			for (int32 I = 4; I < 7; I++)
				if (SoftISM[I]) if (UMaterialInstanceDynamic* M = Cast<UMaterialInstanceDynamic>(SoftISM[I]->GetMaterial(0)))
				{
					const float Op = T < 0.27f ? 0.f : (T < 1.2f ? 0.35f : FMath::Lerp(0.35f, 0.13f, Sm((T - 1.2f) / 0.8f)));
					M->SetScalarParameterValue(TEXT("Opacity"), Op * .33f);
				}
		}
		for (int32 I = 0; I < 7; I++)
		{
			if (!SoftISM[I]) continue;
			SoftISM[I]->ClearInstances();
			if (Soft[I].Num() > 0) SoftISM[I]->AddInstances(Soft[I], false, false);
		}
	}
	{
		if (StageId == TEXT("bomb-01-cabin") && !SoftISM[0] && T >= 0.f && T < 0.2f)
		{
			// Fallback without M_BlastSoft: a few small emissive cubes (never a grey default material).
			const FVector BC(FlashPosU.Y / 100.f, FlashPosU.Z / 100.f, -FlashPosU.X / 100.f - 1.0f);
			if (T < 0.05f)
			{
				const float Rad = FMath::Lerp(0.5f, 2.4f, FMath::Sqrt(FMath::Clamp(T / 0.045f, 0.f, 1.f)));
				FL[0].Add(FTransform(FRotator(20.f, 35.f, 10.f), Hq::ToUnreal(BC.X, BC.Y + 0.3f, BC.Z + 0.6f), FVector(Rad)));
			}
			if (T >= 0.03f)
			{
				const float Fade = 1.f - FMath::Clamp((T - 0.12f) / 0.07f, 0.f, 1.f);
				FRandomStream FR(4815);
				for (int32 I = 0; I < 14; I++)
				{
					const FVector C = BC + FVector(FR.FRandRange(-1.8f, 1.8f), FR.FRandRange(-0.6f, 1.8f), FR.FRandRange(-0.4f, 1.6f));
					FL[1 + (I % 2)].Add(FTransform(FRotator(FR.FRandRange(0, 90), FR.FRandRange(0, 90), 0), Hq::ToUnreal(C.X, C.Y, C.Z), FVector(FR.FRandRange(0.35f, 0.7f) * Fade)));
				}
			}
		}
	}
			// L01 r1m detonation: ONE emissive core 0-0.055 s (r 0.25->1.65 m), 35 small incandescent fragments 0.04-0.28 s.
			// The big red/yellow/orange toy cubes and the soft fog dome are gone.
			if (StageId == TEXT("bomb-01-cabin") && T >= 0.f && T < 0.3f)
			{
				if (UMaterialInstanceDynamic* M0 = Cast<UMaterialInstanceDynamic>(FlameISM[0] ? FlameISM[0]->GetMaterial(0) : nullptr))
					M0->SetVectorParameterValue(TEXT("Tint"), FLinearColor::FromSRGBColor(FColor(0xFF, 0xFC, 0xE2)));
				if (UMaterialInstanceDynamic* M1 = Cast<UMaterialInstanceDynamic>(FlameISM[1] ? FlameISM[1]->GetMaterial(0) : nullptr))
					M1->SetVectorParameterValue(TEXT("Tint"), FLinearColor::FromSRGBColor(FColor(0xFF, 0xD3, 0x65)));
				const FVector BC(FlashPosU.Y / 100.f, FlashPosU.Z / 100.f, -FlashPosU.X / 100.f - 1.0f);
				const FVector Core = BC + FVector(0.f, 1.2f, 0.8f);
				if (T < 0.095f)
				{
					const float K = FMath::Sqrt(FMath::Clamp(T / 0.055f, 0.f, 1.f));
					const float Rad = FMath::Lerp(0.25f, 1.34f, K);
					const float Fade = T < 0.055f ? 1.f : 1.f - (T - 0.055f) / 0.04f;
					const float D = Rad * 2.f * FMath::Max(0.02f, Fade);
					FL[1].Add(FTransform(FRotator(15.f, 30.f, 10.f), Hq::ToUnreal(Core.X, Core.Y, Core.Z), FVector(D * 1.12f)));
					FL[0].Add(FTransform(FRotator(35.f, 10.f, 25.f), Hq::ToUnreal(Core.X, Core.Y, Core.Z + 0.05f), FVector(D * 0.82f)));
				}
				if (T >= 0.04f && T < 0.28f)
				{
					FRandomStream FR(771);
					for (int32 I = 0; I < 35; I++)
					{
						const float Az = FR.FRandRange(-0.15f, 1.15f) * PI, El = FR.FRandRange(-0.2f, 1.2f);
						const float Spd = FR.FRandRange(7.f, 18.f);
						const float Sz = FR.FRandRange(0.06f, 0.18f);
						const float Ph = FR.FRand();
						const float Age = T - 0.04f;
						FVector Dir(FMath::Cos(Az) * FMath::Cos(El), FMath::Sin(El), FMath::Sin(Az) * FMath::Cos(El) * 0.6f + 0.3f);
						Dir.Normalize();
						const FVector C = Core + Dir * Spd * Age - FVector(0.f, 6.f * Age * Age, 0.f);
						const float Fade = 1.f - FMath::Clamp((T - 0.20f) / 0.08f, 0.f, 1.f);
						FL[(Ph < 0.5f && T < 0.14f) ? 1 : 2].Add(FTransform(FRotator(Age * 400.f, I * 37.f, Age * 250.f), Hq::ToUnreal(C.X, C.Y, C.Z), FVector(Sz * FMath::Max(0.02f, Fade), Sz * 0.8f * Fade, Sz * 1.2f * Fade)));
					}
					if (UMaterialInstanceDynamic* M2 = Cast<UMaterialInstanceDynamic>(FlameISM[2] ? FlameISM[2]->GetMaterial(0) : nullptr))
						M2->SetVectorParameterValue(TEXT("Tint"), FLinearColor::FromSRGBColor(T < 0.14f ? FColor(0xFF, 0xAF, 0x32) : FColor(0xE9, 0x58, 0x17)));
				}
			}
			for (int32 c = 0; c < 4; c++)
			{
				if (!FlameISM[c]) continue;
				FlameISM[c]->ClearInstances();
				if (FL[c].Num() > 0) FlameISM[c]->AddInstances(FL[c], false, false);
			}
			static float LastLogT = -10.f;
			if (bNewLookF && T >= 0.f && T < 0.7f && FMath::Abs(T - LastLogT) > 0.004f)
			{
				LastLogT = T;
				UE_LOG(LogTemp, Display, TEXT("VOXEL_FLAME: t=%.3f drawn=%d meanSize=%.3f buckets=%d/%d/%d/%d org=%s"), T, NDrawn, NDrawn ? SumSize / NDrawn : 0.0, FL[0].Num(), FL[1].Num(), FL[2].Num(), FL[3].Num(), *Org.ToString());
			}
		}
		for (int32 c = 0; c < 6; c++)
		{
			if (!FxISM[c]) continue;
			FxISM[c]->ClearInstances();
			if (FT[c].Num() > 0) FxISM[c]->AddInstances(FT[c], false, false);
		}
	}
}
