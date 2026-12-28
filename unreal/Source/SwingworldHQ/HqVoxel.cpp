#include "HqVoxel.h"
#include "HqWorld.h"

#include "Animation/AnimationAsset.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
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
		if (C.G > 0.22f && C.G > C.R * 1.45f && C.G > C.B * 1.45f)
		{
			return FLinearColor(
				FMath::Clamp(C.R * 0.72f + 0.025f, 0.02f, 0.22f),
				FMath::Clamp(C.G * 0.42f + 0.055f, 0.06f, 0.34f),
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
	if (Version != 1)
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

	return true;
}

void FHqVoxelEngine::Reset()
{
	bActive = false;
	MatISMs.Reset();
	VoxelMatByIndex.Reset();
	VoxelInstByIndex.Reset();
	VoxelAlive.Reset();
	MobHeadISM = nullptr;
	MobTorsoISM = nullptr;
	MobLegsISM = nullptr;
	MobArmsISM = nullptr;
	Mobs.Reset();
	MobIndexById.Reset();
	DebrisISM = nullptr;
	ShockwaveISM = nullptr;
	for (int32 i = 0; i < 3; i++) FireworkISM[i] = nullptr;
	Debris.Reset();
	Shockwaves.Reset();
	Fireworks.Reset();
}

void FHqVoxelEngine::Build(AHqWorld* World, const FHqVoxelPacket& Packet, TArray<TObjectPtr<UActorComponent>>& OutParts)
{
	Reset();
	if (!World) return;

	UStaticMesh* CubeMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UStaticMesh* SphereMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UMaterialInterface* BasicMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UMaterialInterface* GlowMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_MagicCrystal.M_MagicCrystal"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	if (!CubeMesh) return;

	TMap<uint64, UMaterialInstanceDynamic*> MatCache;
	auto MakeMat = [&](const FLinearColor& Col, bool bGlow) -> UMaterialInstanceDynamic*
	{
		const FLinearColor Vivid = bGlow ? Col : BoostProjectorColor(Col);
		const FColor Q = Vivid.ToFColor(true);
		const uint64 Key = ((uint64)Q.R) | ((uint64)Q.G << 8) | ((uint64)Q.B << 16) | ((uint64)(bGlow ? 1 : 0) << 24);
		if (UMaterialInstanceDynamic** Found = MatCache.Find(Key)) return *Found;
		UMaterialInstanceDynamic* M = nullptr;
		if (bGlow && GlowMat)
		{
			M = UMaterialInstanceDynamic::Create(GlowMat, World);
			M->SetVectorParameterValue(TEXT("Tint"), Vivid);
		}
		else if (BasicMat)
		{
			M = UMaterialInstanceDynamic::Create(BasicMat, World);
			M->SetVectorParameterValue(TEXT("Color"), Vivid);
		}
		if (M) MatCache.Add(Key, M);
		return M;
	};

	auto MakeISM = [&](UStaticMesh* Mesh, UMaterialInterface* Mat, bool bCastShadow) -> UInstancedStaticMeshComponent*
	{
		UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(World);
		C->SetupAttachment(World->GetRootComponent());
		C->SetMobility(EComponentMobility::Movable);
		C->SetStaticMesh(Mesh);
		if (Mat) C->SetMaterial(0, Mat);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->SetCastShadow(bCastShadow);
		C->bAffectDistanceFieldLighting = false;
		C->bReceivesDecals = false;
		C->SetCanEverAffectNavigation(false);
		C->RegisterComponent();
		OutParts.Add(C);
		return C;
	};

	auto SpawnVoxelStatic = [&](const TCHAR* MeshPath, float GX, float GY, float GZ, float TargetH, float YawDeg, float SinkM = 0.15f, bool bShadow = true)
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

	auto SpawnVoxelSkel = [&](const TCHAR* MeshPath, const TCHAR* AnimPath, float GX, float GY, float GZ, float TargetH, float YawDeg, float SinkM = 0.1f)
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

	// 1. Group playable destructible voxel instances by palette material
	const int32 VCount = Packet.Voxels.Num();
	VoxelMatByIndex.SetNum(VCount);
	VoxelInstByIndex.SetNum(VCount);
	VoxelAlive.Init(true, VCount);

	TMap<int32, TArray<FTransform>> Buckets;
	TMap<int32, TArray<int32>> BucketVoxelIndices;
	for (int32 I = 0; I < VCount; I++)
	{
		const FHqVoxelItem& V = Packet.Voxels[I];
		const int32 MatId = (int32)V.Mat;
		VoxelMatByIndex[I] = MatId;
		const FVector PosU = Hq::ToUnreal(V.X, V.Y, V.Z);
		const FVector ScaleU(V.Sz, V.Sx, V.Sy);
		Buckets.FindOrAdd(MatId).Add(FTransform(FRotator::ZeroRotator, PosU, ScaleU));
		BucketVoxelIndices.FindOrAdd(MatId).Add(I);
	}

	for (auto& Pair : Buckets)
	{
		const int32 MatId = Pair.Key;
		const FHqVoxelPal Pal = Packet.Palette.IsValidIndex(MatId) ? Packet.Palette[MatId] : FHqVoxelPal();
		const bool bGlow = Pal.Emissive >= 0.45f;
		UMaterialInstanceDynamic* DynMat = MakeMat(Pal.Color, bGlow);
		UInstancedStaticMeshComponent* ISM = MakeISM(CubeMesh, DynMat, !bGlow);
		ISM->AddInstances(Pair.Value, false, false);
		MatISMs.Add(MatId, ISM);

		const TArray<int32>& Indices = BucketVoxelIndices[MatId];
		for (int32 K = 0; K < Indices.Num(); K++)
		{
			VoxelInstByIndex[Indices[K]] = K;
		}
	}

	// 1B. Lush Striped Emerald Voxel Fairway & Rolling Meadow Backdrop (matches magical Blockkaos cards!)
	const bool bIsStory = Packet.Mode.Equals(TEXT("story"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/story/"));
	const bool bIsBomb = Packet.Mode.Equals(TEXT("bomb"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/bomb/"));
	const bool bIsRange = Packet.Mode.Equals(TEXT("range"), ESearchCase::IgnoreCase) || Packet.Key.Contains(TEXT("/range/"));
	const bool bZombieRange = Packet.Mechanic.Contains(TEXT("zombie"), ESearchCase::IgnoreCase);
	const float TargetZ = FMath::Min(-72.f, Packet.Target.Z);

	{
		UInstancedStaticMeshComponent* StripeLightISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(64, 154, 54)), false), false);
		UInstancedStaticMeshComponent* StripeDarkISM  = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(48, 128, 42)), false), false);
		UInstancedStaticMeshComponent* MeadowISM      = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(40, 114, 38)), false), false);
		UInstancedStaticMeshComponent* HillDirtISM    = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(118, 78, 44)), false), true);

		TArray<FTransform> SL, SD, MD, HD;
		// Wide lush base meadow under everything (sunk to Y=-0.55 so zero Z-fighting with arena blocks at Y=0)
		MD.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(0.f, -0.55f, -110.f), FVector(380.f, 420.f, 1.0f)));
		// Alternating mowed emerald fairway stripes from behind tee out past target!
		for (int32 s = 0; s < 26; s++)
		{
			const float StripeZ = 22.f - s * 8.f;
			const FTransform Tr(FRotator::ZeroRotator, Hq::ToUnreal(0.f, -0.14f, StripeZ), FVector(8.f, 36.f, 0.22f));
			if (s % 2 == 0) SL.Add(Tr); else SD.Add(Tr);
		}
		// Stepped emerald & dirt voxel hills rising softly on both flanks (|X| >= 28m)
		for (int32 h = 0; h < 12; h++)
		{
			const float Side = (h % 2 == 0) ? -1.f : 1.f;
			const float HZ = -14.f - h * 15.f;
			const float HX = Side * (40.f + (h % 3) * 14.f);
			const float HH = 3.5f + (h % 4) * 2.4f;
			const float HW = 22.f + (h % 3) * 8.f;
			HD.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(HX, HH * 0.5f - 0.5f, HZ), FVector(HW, HW, HH)));
			MD.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(HX, HH + 0.35f, HZ), FVector(HW * 1.02f, HW * 1.02f, 1.1f)));
		}
		StripeLightISM->AddInstances(SL, false, false);
		StripeDarkISM->AddInstances(SD, false, false);
		MeadowISM->AddInstances(MD, false, false);
		HillDirtISM->AddInstances(HD, false, false);
	}

	// 1C. Real Imported Unreal HQ PBR Voxel Landmarks framing Story, Bomb & Range!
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
		const TCHAR* TreeList[] = {
			TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_A.SM_Oak_A"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_AppleTree.SM_AppleTree"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_A.SM_Birch_A"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_B.SM_Oak_B"),
			TEXT("/Game/VoxelHalloween/Meshes/SM_Tree_Autumn_Orange.SM_Tree_Autumn_Orange"),
		};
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
			const int32 TIdx = (bIsBomb && i % 3 == 0) ? 4 : (i % 4);
			SpawnVoxelStatic(TreeList[TIdx], TX, 0.f, TZ, 8.5f + (i % 4) * 2.1f, i * 43.f, 0.25f, true);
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
		SpawnVoxelStatic(TEXT("/Game/Fab/Voxel/GrassMushrooms/mushroom_house/mushroom_house/StaticMeshes/mushroom_house.mushroom_house"), -28.f, 0.f, -28.f, 7.6f, 55.f, 0.2f, true);

		if (bIsBomb)
		{
			SpawnVoxelStatic(TEXT("/Game/VoxelHalloween/Meshes/SM_Farmhouse.SM_Farmhouse"), -38.f, 0.f, -54.f, 12.f, 45.f, 0.3f, true);
			SpawnVoxelStatic(TEXT("/Game/VoxelHalloween/Meshes/SM_Witch_Cottage.SM_Witch_Cottage"), 44.f, 0.f, -92.f, 11.5f, -120.f, 0.3f, true);
		}

		// Glowing Enchanted Crystal Cave & Ice Crystal Outcrops on both rocky flanks!
		SpawnVoxelStatic(TEXT("/Game/VoxelMeadow/Meshes/SM_Rock_Large.SM_Rock_Large"), 29.f, 0.f, -62.f, 6.5f, 15.f, 0.4f, true);
		SpawnVoxelStatic(TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal"), 25.5f, 0.f, -60.f, 5.4f, -30.f, 0.1f, false);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_IceCrystal_Cyan.SM_IceCrystal_Cyan"), -27.f, 0.f, -68.f, 5.2f, 20.f, 0.1f, false);
		SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_IceCrystal_Violet.SM_IceCrystal_Violet"), 31.f, 0.f, -78.f, 4.8f, -15.f, 0.1f, false);

		// Floating Sunlit White 3D Voxel Clouds across the Blockkaos sky!
		{
			UInstancedStaticMeshComponent* CloudTopISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(248, 251, 255)), false), false);
			UInstancedStaticMeshComponent* CloudBotISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(210, 226, 246)), false), false);
			TArray<FTransform> CT, CB;
			for (int32 Ci = 0; Ci < 18; Ci++)
			{
				const float CX = -180.f + (float)((Ci * 73) % 360);
				const float CZ = -40.f - (float)((Ci * 37) % 260);
				const float CY = 68.f + (float)((Ci * 19) % 42);
				const float CW = 18.f + (float)(Ci % 4) * 6.f;
				const float CD = 10.f + (float)(Ci % 3) * 4.f;
				CT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX, CY + 1.8f, CZ), FVector(CD, CW, 3.6f)));
				CB.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX, CY - 0.6f, CZ), FVector(CD * 0.9f, CW * 0.9f, 1.8f)));
				CT.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(CX + 3.f, CY + 4.4f, CZ), FVector(CD * 0.6f, CW * 0.55f, 2.8f)));
			}
			CloudTopISM->AddInstances(CT, false, true, false);
			CloudBotISM->AddInstances(CB, false, true, false);
		}

		// Multi-layered Stepped 3D Voxel Horizon Mountain Panorama (distant peaks + mid-ground snow cliffs + pine foothills!)
		const float MtnZ = FMath::Min(-215.f, TargetZ - 115.f);
		{
			UInstancedStaticMeshComponent* FootISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(56, 118, 56)), false), false);
			UInstancedStaticMeshComponent* RockISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(102, 118, 138)), false), false);
			UInstancedStaticMeshComponent* MidISM  = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(134, 148, 168)), false), false);
			UInstancedStaticMeshComponent* SnowISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(236, 244, 252)), false), false);
			TArray<FTransform> TF, TR, TM, TS;
			for (int32 pi = 0; pi < 15; pi++)
			{
				const float Frac = ((float)pi / 14.f) * 2.f - 1.f;
				const float PX = Frac * 290.f;
				const float PZ = MtnZ - 40.f - (float)((pi * 31) % 85);
				const float Mod = 0.65f + 0.50f * FMath::Abs(FMath::Sin(pi * 1.23f));
				const float PH = (76.f + (float)((pi * 23) % 52)) * Mod;
				const float BW = 68.f + (float)((pi * 19) % 38);
				const float Sh = ((pi % 2 == 0) ? 1.f : -1.f) * BW * 0.16f;
				TF.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(PX, PH * 0.14f - 6.f, PZ), FVector(BW * 0.9f, BW * 1.15f, PH * 0.30f)));
				TR.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(PX + Sh * 0.4f, PH * 0.36f - 4.f, PZ), FVector(BW * 0.7f, BW * 0.85f, PH * 0.28f)));
				TM.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(PX + Sh, PH * 0.58f - 2.f, PZ), FVector(BW * 0.5f, BW * 0.60f, PH * 0.24f)));
				TS.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(PX + Sh, PH * 0.78f, PZ), FVector(BW * 0.32f, BW * 0.38f, PH * 0.18f)));
				TS.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(PX + Sh * 1.15f, PH * 0.92f, PZ), FVector(BW * 0.16f, BW * 0.20f, PH * 0.14f)));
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
		for (int32 pf = -5; pf <= 5; pf++)
		{
			SpawnVoxelStatic(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_L.SM_Pine_L"), (float)pf * 22.f, 0.f, MtnZ + 38.f + (float)((FMath::Abs(pf) % 2) * 8), 16.f, (float)pf * 31.f, 0.4f, false);
		}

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

	// 2. Instanced Voxel Mobs (500 mobs in 4 draw calls!)
	if (Packet.Mobs.Num() > 0)
	{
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
	DebrisISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 178, 52)), false), false);
	if (SphereMesh)
	{
		ShockwaveISM = MakeISM(SphereMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 152, 32)), true), false);
	}
	FireworkISM[0] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 224, 64)), true), false);  // Gold
	FireworkISM[1] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(48, 240, 255)), true), false);  // Cyan
	FireworkISM[2] = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 76, 188)), true), false);  // Magenta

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
	else
	{
		DefaultCamPos = Hq::ToUnreal(Packet.Tee.X, 7.2, Packet.Tee.Z + 13.5);
		DefaultCamLook = Hq::ToUnreal(Packet.Target.X, Packet.Target.Y * 0.75f + 2.0f, Packet.Target.Z);
	}

	bActive = true;
}

void FHqVoxelEngine::ApplyFrameDelta(const TSharedPtr<FJsonObject>& VoxelObj)
{
	if (!bActive || !VoxelObj.IsValid()) return;

	const TArray<TSharedPtr<FJsonValue>>* RemArr = nullptr;
	if (VoxelObj->TryGetArrayField(TEXT("removed"), RemArr) && RemArr && RemArr->Num() > 0)
	{
		TArray<int32> Indices;
		Indices.Reserve(RemArr->Num());
		for (const TSharedPtr<FJsonValue>& V : *RemArr)
		{
			if (V.IsValid()) Indices.Add((int32)V->AsNumber());
		}
		RemoveVoxelIndices(Indices);
	}

	const TArray<TSharedPtr<FJsonValue>>* ExpArr = nullptr;
	if (VoxelObj->TryGetArrayField(TEXT("explosions"), ExpArr) && ExpArr)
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

void FHqVoxelEngine::RemoveVoxelIndices(const TArray<int32>& Indices)
{
	TSet<UInstancedStaticMeshComponent*> Dirty;
	const FTransform Hidden(FRotator::ZeroRotator, FVector(0, 0, -100000.0), FVector::ZeroVector);

	for (int32 VIdx : Indices)
	{
		if (!VoxelAlive.IsValidIndex(VIdx) || !VoxelAlive[VIdx]) continue;
		VoxelAlive[VIdx] = false;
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

void FHqVoxelEngine::SpawnExplosion(const FVector& PosU, float RadiusM, float Power, const FString& Kind)
{
	FHqVoxelShockwave Sw;
	Sw.Pos = PosU;
	Sw.MaxRadiusCm = FMath::Clamp(RadiusM * 120.f, 250.f, 3600.f);
	Sw.MaxLife = Kind == TEXT("mob") ? 0.85f : 0.48f;
	Shockwaves.Add(Sw);

	const int32 SpawnN = Kind == TEXT("mob") ? 140 : (Kind == TEXT("tnt") ? 45 : 28);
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
	const int32 FwN = Kind == TEXT("mob") ? 90 : (Kind == TEXT("tnt") ? 48 : 32);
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

void FHqVoxelEngine::Tick(float DeltaSeconds)
{
	if (!bActive) return;
	const float Dt = FMath::Min(DeltaSeconds, 0.05f);

	if (Debris.Num() > 0)
	{
		for (int32 I = Debris.Num() - 1; I >= 0; I--)
		{
			FHqVoxelDebris& D = Debris[I];
			D.Life += Dt;
			if (D.Life >= D.MaxLife)
			{
				Debris.RemoveAtSwap(I);
				continue;
			}
			D.Vel.Z -= 2200.f * Dt;
			D.Pos += D.Vel * Dt;
			D.Rot += D.Spin * Dt;
			if (D.Pos.Z < D.Scale * 50.f)
			{
				D.Pos.Z = D.Scale * 50.f;
				D.Vel.Z = -D.Vel.Z * 0.42f;
				D.Vel.X *= 0.78f;
				D.Vel.Y *= 0.78f;
			}
		}
	}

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

	SyncDebrisAndShockwavesISM();
}

void FHqVoxelEngine::SyncMobsISM()
{
	if (!MobHeadISM || !MobTorsoISM || !MobLegsISM || !MobArmsISM) return;
	MobHeadISM->ClearInstances();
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
		Legs.Add(FTransform(R, M.Pos + FVector(0, 0, 38.f * S), FVector(0.45f * S, 0.72f * S, 0.76f * S)));
		Torsos.Add(FTransform(R, M.Pos + FVector(0, 0, 108.f * S), FVector(0.48f * S, 0.85f * S, 0.82f * S)));
		Heads.Add(FTransform(R, M.Pos + FVector(0, 0, 182.f * S), FVector(0.68f * S, 0.68f * S, 0.68f * S)));
		Arms.Add(FTransform(R, M.Pos + FVector(0, 0, 124.f * S), FVector(0.95f * S, 1.35f * S, 0.30f * S)));
	}
	MobLegsISM->AddInstances(Legs, false, false);
	MobTorsoISM->AddInstances(Torsos, false, false);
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
				const float Fade = 1.f - FMath::Clamp((D.Life - D.MaxLife * 0.65f) / (D.MaxLife * 0.35f), 0.f, 1.f);
				Tr.Add(FTransform(D.Rot, D.Pos, FVector(D.Scale * Fade)));
			}
			DebrisISM->AddInstances(Tr, false, false);
		}
	}
	if (ShockwaveISM)
	{
		ShockwaveISM->ClearInstances();
		if (Shockwaves.Num() > 0)
		{
			TArray<FTransform> Tr;
			Tr.Reserve(Shockwaves.Num());
			for (const FHqVoxelShockwave& Sw : Shockwaves)
			{
				const float T = FMath::Clamp(Sw.Life / Sw.MaxLife, 0.f, 1.f);
				const float R = (Sw.MaxRadiusCm * FMath::Sqrt(T)) / 50.f;
				Tr.Add(FTransform(FRotator::ZeroRotator, Sw.Pos, FVector(R, R, R * (1.f - T * 0.6f))));
			}
			ShockwaveISM->AddInstances(Tr, false, false);
		}
	}
	TArray<FTransform> FwTr[3];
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
}
