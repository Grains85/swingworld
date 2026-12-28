#include "HqVoxel.h"
#include "HqWorld.h"

#include "Components/InstancedStaticMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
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
	Debris.Reset();
	Shockwaves.Reset();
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
		const FColor Q = Col.ToFColor(true);
		const uint64 Key = ((uint64)Q.R) | ((uint64)Q.G << 8) | ((uint64)Q.B << 16) | ((uint64)(bGlow ? 1 : 0) << 24);
		if (UMaterialInstanceDynamic** Found = MatCache.Find(Key)) return *Found;
		UMaterialInstanceDynamic* M = nullptr;
		if (bGlow && GlowMat)
		{
			M = UMaterialInstanceDynamic::Create(GlowMat, World);
			M->SetVectorParameterValue(TEXT("Tint"), Col);
		}
		else if (BasicMat)
		{
			M = UMaterialInstanceDynamic::Create(BasicMat, World);
			M->SetVectorParameterValue(TEXT("Color"), Col);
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

	// 1. Group voxel instances by palette material for minimal draw calls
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
		// BasicShapes/Cube is 100cm (1m) across, so scale in game metres maps 1:1!
		// Game axes (x right, y up, z back) -> Unreal (x ahead = -z, y right = x, z up = y)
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
		// Slightly boost saturation so colors pop vividly on Johan's simulator projector!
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

	// 3. Pooled tumbling debris & glowing shockwave ISMs
	DebrisISM = MakeISM(CubeMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 178, 52)), false), false);
	if (SphereMesh)
	{
		ShockwaveISM = MakeISM(SphereMesh, MakeMat(FLinearColor::FromSRGBColor(FColor(255, 152, 32)), true), false);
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

	// 1. Removed voxel indices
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

	// 2. Explosion events (debris bursts + shockwaves + native 500-mob launch!)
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

	// 3. Roaming mob position sync (flat array: [id, x, y, z, yaw, alive, ...])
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
	// Expanding shockwave sphere
	FHqVoxelShockwave Sw;
	Sw.Pos = PosU;
	Sw.MaxRadiusCm = FMath::Clamp(RadiusM * 120.f, 250.f, 3600.f);
	Sw.MaxLife = Kind == TEXT("mob") ? 0.85f : 0.48f;
	Shockwaves.Add(Sw);

	// Spawn tumbling voxel debris cubes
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

	// Native C++ 500-Mob Blast Physics!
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

	// 1. Step tumbling debris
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

	// 2. Step expanding shockwaves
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

	// 3. Step blasted voxel mobs (all 500 flying & tumbling smoothly!)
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
}

