#include "HqOldHeath.h"
#include "ProceduralMeshComponent.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "HqStoneMaterials.h"
#include "Components/InstancedSkinnedMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/SkeletalMesh.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"

namespace HqOldHeath
{
namespace
{
	struct FMeshBuf
	{
		TArray<FVector> V, N;
		TArray<FVector2D> UV;
		TArray<int32> T;

		void AddTri(const FVector& A, const FVector& B, const FVector& C,
		            const FVector2D& UA, const FVector2D& UB, const FVector2D& UC)
		{
			const FVector Norm = FVector::CrossProduct(C - A, B - A).GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
			const int32 Base = V.Num();
			V.Add(A); V.Add(B); V.Add(C);
			N.Add(Norm); N.Add(Norm); N.Add(Norm);
			UV.Add(UA); UV.Add(UB); UV.Add(UC);
			T.Add(Base); T.Add(Base + 1); T.Add(Base + 2);
		}

		void AddQuad(const FVector& A, const FVector& B, const FVector& C, const FVector& D,
		             const FVector2D& UA = FVector2D(0, 0), const FVector2D& UB = FVector2D(1, 0),
		             const FVector2D& UC = FVector2D(1, 1), const FVector2D& UD = FVector2D(0, 1))
		{
			AddTri(A, B, C, UA, UB, UC);
			AddTri(A, C, D, UA, UC, UD);
		}

		void AddBox(const FVector& Center, const FVector& Half, const FRotator& Rot = FRotator::ZeroRotator, float UVScale = 0.01f)
		{
			const FQuat Q(Rot);
			auto P = [&](float sx, float sy, float sz) { return Center + Q.RotateVector(FVector(sx * Half.X, sy * Half.Y, sz * Half.Z)); };
			const FVector C000 = P(-1, -1, -1), C100 = P(1, -1, -1), C110 = P(1, 1, -1), C010 = P(-1, 1, -1);
			const FVector C001 = P(-1, -1,  1), C101 = P(1, -1,  1), C111 = P(1, 1,  1), C011 = P(-1, 1,  1);
			const float ux = Half.X * 2.f * UVScale, uy = Half.Y * 2.f * UVScale, uz = Half.Z * 2.f * UVScale;
			AddQuad(C001, C101, C111, C011, FVector2D(0,0), FVector2D(ux,0), FVector2D(ux,uy), FVector2D(0,uy));
			AddQuad(C010, C110, C100, C000, FVector2D(0,0), FVector2D(ux,0), FVector2D(ux,uy), FVector2D(0,uy));
			AddQuad(C000, C100, C101, C001, FVector2D(0,0), FVector2D(ux,0), FVector2D(ux,uz), FVector2D(0,uz));
			AddQuad(C110, C010, C011, C111, FVector2D(0,0), FVector2D(ux,0), FVector2D(ux,uz), FVector2D(0,uz));
			AddQuad(C100, C110, C111, C101, FVector2D(0,0), FVector2D(uy,0), FVector2D(uy,uz), FVector2D(0,uz));
			AddQuad(C010, C000, C001, C011, FVector2D(0,0), FVector2D(uy,0), FVector2D(uy,uz), FVector2D(0,uz));
		}

		UProceduralMeshComponent* Flush(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, UMaterialInterface* Mat, bool bCastShadow = true) const
		{
			if (V.Num() == 0) return nullptr;
			UProceduralMeshComponent* PMC = NewObject<UProceduralMeshComponent>(Owner);
			PMC->SetupAttachment(Owner->GetRootComponent());
			PMC->SetMobility(EComponentMobility::Static);
			PMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			PMC->SetCastShadow(bCastShadow);
			PMC->bUseAsyncCooking = true;
			PMC->RegisterComponent();
			PMC->CreateMeshSection(0, V, T, N, UV, TArray<FColor>(), TArray<FProcMeshTangent>(), false);
			if (Mat) PMC->SetMaterial(0, Mat);
			Parts.Add(PMC);
			return PMC;
		}
	};

	UMaterialInterface* LoadMat(const TCHAR* Name)
	{
		const FString Path = FString::Printf(TEXT("/Game/SW/%s.%s"), Name, Name);
		return LoadObject<UMaterialInterface>(nullptr, *Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
	}

	UStaticMesh* LoadSM(const TCHAR* Path)
	{
		return LoadObject<UStaticMesh>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
	}

	USkeletalMesh* LoadSK(const TCHAR* Path)
	{
		return LoadObject<USkeletalMesh>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
	}

	UHierarchicalInstancedStaticMeshComponent* MakeHISM(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, UStaticMesh* Mesh, float CullM, bool bShadow = true, UMaterialInterface* OverrideMat = nullptr)
	{
		UHierarchicalInstancedStaticMeshComponent* C = NewObject<UHierarchicalInstancedStaticMeshComponent>(Owner);
		C->SetupAttachment(Owner->GetRootComponent());
		C->SetMobility(EComponentMobility::Static);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->SetStaticMesh(Mesh);
		ApplyScannedMaterials(C);
		C->SetCastShadow(bShadow);
		C->SetCullDistances(0, (int32)(CullM * 100.f));
		if (OverrideMat)
		{
			const int32 NumMats = FMath::Max(1, Mesh->GetStaticMaterials().Num());
			for (int32 i = 0; i < NumMats; i++) C->SetMaterial(i, OverrideMat);
		}
		C->RegisterComponent();
		Parts.Add(C);
		return C;
	}

	UStaticMeshComponent* SpawnSM(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, UStaticMesh* Mesh, const FVector& Loc, const FRotator& Rot, const FVector& Scale, bool bShadow = true)
	{
		if (!Mesh) return nullptr;
		UStaticMeshComponent* SMC = NewObject<UStaticMeshComponent>(Owner);
		SMC->SetupAttachment(Owner->GetRootComponent());
		SMC->SetMobility(EComponentMobility::Static);
		SMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		SMC->SetStaticMesh(Mesh);
		SMC->SetCastShadow(bShadow);
		SMC->SetRelativeLocationAndRotation(Loc, Rot);
		SMC->SetRelativeScale3D(Scale);
		SMC->RegisterComponent();
		Parts.Add(SMC);
		return SMC;
	}

	bool SampleSurface(const FHqHole& Hole, float X, float Z, float& OutFairway, float& OutGreen, float& OutBunker, float& OutTee, float& OutWater)
	{
		if (Hole.SurfaceRes <= 0 || Hole.Width <= 1.f || Hole.Depth <= 1.f) return false;
		const float U = (X - Hole.MinX) / Hole.Width;
		const float V = (Z - Hole.MinZ) / Hole.Depth;
		if (U <= 0.01f || V <= 0.01f || U >= 0.99f || V >= 0.99f) return false;
		const int32 I = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
		if (I + 3 >= Hole.SurfaceA.Num() || I + 1 >= Hole.SurfaceB.Num()) return false;
		OutFairway = (Hole.SurfaceA[I] - 128) / 10.f;
		OutGreen   = Hole.SurfaceA[I + 1] / 100.f;
		OutBunker  = Hole.SurfaceA[I + 2] / 100.f;
		OutTee     = (Hole.SurfaceA[I + 3] - 128) / 10.f;
		OutWater   = Hole.SurfaceB[I + 1] / 100.f;
		return true;
	}

	void TintMegaplant(UInstancedSkinnedMeshComponent* Comp, USkeletalMesh* Mesh, FLinearColor Tint, AActor* Owner)
	{
		if (!Comp || !Mesh) return;
		const TArray<FSkeletalMaterial>& Mats = Mesh->GetMaterials();
		for (int32 i = 0; i < Mats.Num(); i++)
		{
			UMaterialInterface* Base = Mats[i].MaterialInterface;
			if (!Base) continue;
			const FString Name = Base->GetName().ToLower();
			if (Name.Contains(TEXT("bark")) || Name.Contains(TEXT("trunk")) || Name.Contains(TEXT("wood"))) continue;
			UMaterialInstanceDynamic* MID = UMaterialInstanceDynamic::Create(Base, Owner);
			MID->SetScalarParameterValue(TEXT("Tint BaseColor"), 0.52f);
			MID->SetVectorParameterValue(TEXT("BaseColor Tint"), Tint);
			MID->SetVectorParameterValue(TEXT("BaseColor Tint Leaves"), Tint);
			MID->SetScalarParameterValue(TEXT("Tint Translucency"), 0.30f);
			MID->SetVectorParameterValue(TEXT("Translucency Tint"), Tint * 0.80f);
			MID->SetVectorParameterValue(TEXT("Translucency Tint Leaves"), Tint * 0.80f);
			MID->SetScalarParameterValue(TEXT("AO Strength"), 1.55f);
			MID->SetScalarParameterValue(TEXT("AO Min"), 0.14f);
			MID->SetScalarParameterValue(TEXT("Roughness Leaves Strength"), 0.93f);
			MID->SetScalarParameterValue(TEXT("Specular Leaves"), 0.15f);
			Comp->SetMaterial(i, MID);
		}
	}
}

void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqOldHeathViews& OutViews)
{
	if (!Owner || Hole.SurfaceRes <= 0) return;

	const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
	const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
	const FVector2D Fwd = (Pin2D - Tee2D).GetSafeNormal();
	const FVector2D Right(-Fwd.Y, Fwd.X);
	const float HoleLen = FVector2D::Distance(Tee2D, Pin2D);
	const float YawDeg = -FMath::RadiansToDegrees(Hole.TeeHeading);
	const float HS = (Hole.Number % 2 == 1) ? 1.f : -1.f;
	FRandomStream Dice(Hole.Number * 8297 + 211);

	UMaterialInterface* MatRock       = LoadMat(TEXT("M_Rock"));
	UMaterialInterface* MatDarkTimber = LoadMat(TEXT("M_DarkTimber"));
	UMaterialInterface* MatBronze     = LoadMat(TEXT("M_Bronze"));
	UMaterialInterface* MatVoxel      = LoadMat(TEXT("M_VoxelBlock"));

	// Load real Megascans cliffs & LandscapePackOne rocks/highland peaks
	TArray<UStaticMesh*> CliffMeshes;
	for (const TCHAR* P : {
		TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"),
		TEXT("/Game/Megascans/Cliffs/Volcanic_Dolerite_Cliff/volcanic_dolerite_cliff_qegwv_high/StaticMeshes/volcanic_dolerite_cliff_qegwv_high.volcanic_dolerite_cliff_qegwv_high"),
		TEXT("/Game/Megascans/Cliffs/Nordic_Beach_Rock_Formation/nordic_beach_rock_formation_vflrejtfa_high/StaticMeshes/nordic_beach_rock_formation_vflrejtfa_high.nordic_beach_rock_formation_vflrejtfa_high"),
		TEXT("/Game/Megascans/Cliffs/Huge_Nordic_Coastal_Cliff/huge_nordic_coastal_cliff_venrdcgga_high/StaticMeshes/huge_nordic_coastal_cliff_venrdcgga_high.huge_nordic_coastal_cliff_venrdcgga_high"),
	})
	{
		if (UStaticMesh* M = LoadSM(P)) CliffMeshes.Add(M);
	}

	TArray<UStaticMesh*> BoulderMeshes;
	for (int32 i = 1; i <= 15; i += 2)
	{
		const FString Path = FString::Printf(TEXT("/Game/LandscapePackOne/Environments/Rocks/Rocks/%02d/SM_Rock_%02d_FBX.SM_Rock_%02d_FBX"), i, i, i);
		if (UStaticMesh* M = LoadSM(*Path)) BoulderMeshes.Add(M);
	}

	TArray<UStaticMesh*> PeakMeshes;
	if (UStaticMesh* M = LoadSM(TEXT("/Game/Fab/Mountains/Snow_Mountain_Peak/Snow_Mountain_Peak.Snow_Mountain_Peak")))
	{
		PeakMeshes.Add(M);
	}

	// =========================================================================
	// 1. AUTHENTIC PHOTOGRAMMETRY HIGHLAND RUINS (MaridalenRuins + Fab/Castles + Fab/Ruins + DRUID_THRONE)
	//    Cleared strictly from playable corridor on ALL 18 holes & varied by Hole.Number!
	// =========================================================================
	const float CastleFwd = FMath::Clamp(HoleLen * 0.56f, 130.f, 225.f);
	FVector2D CastlePos = Tee2D + Fwd * CastleFwd - Right * (HS * 64.f);
	const bool bHasRuinsLandmark = Hole.FindClearLandmarkSpot(CastlePos, -Right * HS + Fwd * 0.25f, 30.f, CastlePos, 150.f);
	const float CastleGroundY = FMath::Max(Hole.HeightAt(CastlePos.X, CastlePos.Y), Hole.WaterLevel + 6.f);

	UStaticMesh* TowerSM         = LoadSM(TEXT("/Game/Fab/Castles/Medieval_Tower/SM_F16_Tower_Round_r400/StaticMeshes/SM_F16_Tower_Round_r400.SM_F16_Tower_Round_r400"));
	UStaticMesh* WallSM          = LoadSM(TEXT("/Game/Fab/Castles/Medieval_Wall_10m/SM_F16_Curtain_Wall_10m/StaticMeshes/SM_F16_Curtain_Wall_10m.SM_F16_Curtain_Wall_10m"));
	UStaticMesh* GateSM          = LoadSM(TEXT("/Game/Fab/Castles/Medieval_Gatehouse/SM_F16_Gatehouse_Block/StaticMeshes/SM_F16_Gatehouse_Block.SM_F16_Gatehouse_Block"));
	UStaticMesh* GuardSM         = LoadSM(TEXT("/Game/Fab/Castles/Medieval_Guard_Chamber/SM_F16_Guard_Chamber_Shell/StaticMeshes/SM_F16_Guard_Chamber_Shell.SM_F16_Guard_Chamber_Shell"));
	UStaticMesh* MaridalenChurch = (Hole.Season.Active || Hole.IsStylizedGolf()) ? TowerSM : LoadSM(TEXT("/Game/Maridalen/Meshes/Ruins/SM_ChuchModule_01.SM_ChuchModule_01"));
	UStaticMesh* MaridalenSlabs  = LoadSM(TEXT("/Game/Maridalen/Meshes/Ruins/SM_MargaretakirkenSlabs.SM_MargaretakirkenSlabs"));
	UStaticMesh* MaridalenMod1   = (Hole.Season.Active || Hole.IsStylizedGolf()) ? GuardSM : LoadSM(TEXT("/Game/Maridalen/Meshes/Ruins/SM_ChuchModule_01.SM_ChuchModule_01"));
	UStaticMesh* MaridalenMod2   = (Hole.Season.Active || Hole.IsStylizedGolf()) ? WallSM : LoadSM(TEXT("/Game/Maridalen/Meshes/Ruins/SM_ChurchModule_02.SM_ChurchModule_02"));
	UStaticMesh* StoneArchSM     = LoadSM(TEXT("/Game/Fab/Ruins/Stone_Archway/medieval_village_stone_archway/StaticMeshes/Model_material0_0.Model_material0_0"));
	UStaticMesh* DruidThroneSM   = LoadSM(TEXT("/Game/DRUID_THRONE/MESHES/SM_Druidic_Throne_Base.SM_Druidic_Throne_Base"));

	if (bHasRuinsLandmark && !Hole.bBlock)
	{
		Hole.AddLandmarkExclusion(CastlePos.X, CastlePos.Y, 36.f);

		if (CliffMeshes.Num() > 0)
		{
			for (int32 c = 0; c < 4; c++)
			{
				UStaticMesh* CM = CliffMeshes[c % CliffMeshes.Num()];
				const FBox Box = CM->GetBoundingBox();
				const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
				const float S = (13.f * 100.f) / MeshH;
				const float Ang = c * 1.57f + 0.35f;
				const FVector2D CP = CastlePos + FVector2D(FMath::Cos(Ang) * 11.f, FMath::Sin(Ang) * 11.f);
				const FVector Loc = Hq::ToUnreal(CP.X, CastleGroundY - 2.5f, CP.Y) - FVector(0.f, 0.f, Box.Min.Z * S);
				SpawnSM(Owner, HoleParts, CM, Loc, FRotator(0.f, YawDeg + c * 82.f, 0.f), FVector(S * 1.35f, S * 1.2f, S * 0.85f), true);
			}
		}

		const float CragTopY = CastleGroundY + 8.5f;
		auto PlaceCastlePiece = [&](UStaticMesh* M, const FVector2D& OffsetLocal, float TargetHeightM, float LocalYaw)
		{
			if (!M) return;
			const FBox Box = M->GetBoundingBox();
			const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			const float S = (TargetHeightM * 100.f) / MeshH;
			const FVector2D WP = CastlePos + Fwd * OffsetLocal.X + Right * OffsetLocal.Y;
			const FVector Loc = Hq::ToUnreal(WP.X, CragTopY - 1.2f, WP.Y) - FVector(0.f, 0.f, Box.Min.Z * S);
			SpawnSM(Owner, HoleParts, M, Loc, FRotator(0.f, YawDeg + LocalYaw, 0.f), FVector(S, S, S), true);
		};

		const int32 RuinStyle = FMath::Abs(Hole.Number) % 3;
		if (RuinStyle == 0 && MaridalenChurch)
		{
			PlaceCastlePiece(MaridalenChurch, FVector2D(  0.f,   0.f), 18.0f,  24.f);
			PlaceCastlePiece(MaridalenMod2 ? MaridalenMod2 : StoneArchSM, FVector2D(-16.f, -10.f), 13.5f, 42.f);
			PlaceCastlePiece(MaridalenSlabs,  FVector2D(  2.f,  -4.f),  3.0f,  24.f);
			PlaceCastlePiece(StoneArchSM,     FVector2D( 15.f,  -9.f),  9.0f, -18.f);
		}
		else if (RuinStyle == 2 && (MaridalenMod1 || DruidThroneSM))
		{
			PlaceCastlePiece(MaridalenMod1 ? MaridalenMod1 : StoneArchSM, FVector2D(  0.f,   0.f), 15.5f,  15.f);
			PlaceCastlePiece(MaridalenMod2 ? MaridalenMod2 : DruidThroneSM, FVector2D(-14.f,  -8.f), 14.0f, -35.f);
			PlaceCastlePiece(DruidThroneSM,   FVector2D( 12.f,  -9.f),  9.5f,  55.f);
			PlaceCastlePiece(StoneArchSM,     FVector2D( -6.f,  12.f),  8.8f,  80.f);
		}
		else
		{
			PlaceCastlePiece(MaridalenChurch ? MaridalenChurch : StoneArchSM, FVector2D(  0.f,   0.f), 22.5f,  18.f);
			PlaceCastlePiece(MaridalenMod2 ? MaridalenMod2 : WallSM, FVector2D(-14.f, -10.f), 14.5f, 38.f);
			PlaceCastlePiece(DruidThroneSM ? DruidThroneSM : GuardSM, FVector2D( 13.f,  -9.f), 10.5f, -24.f);
			PlaceCastlePiece(StoneArchSM,     FVector2D( 20.f,   4.f),  8.8f,  16.f);
		}
	}
	else if (bHasRuinsLandmark && MatVoxel)
	{
		Hole.AddLandmarkExclusion(CastlePos.X, CastlePos.Y, 30.f);
		FMeshBuf VoxCastle;
		const FVector BaseU = Hq::ToUnreal(CastlePos.X, CastleGroundY, CastlePos.Y);
		VoxCastle.AddBox(BaseU + FVector(0, 0, 1100.f), FVector(450.f, 450.f, 1100.f), FRotator(0, YawDeg, 0));
		VoxCastle.AddBox(BaseU + FVector(-900.f, -600.f, 600.f), FVector(750.f, 180.f, 600.f), FRotator(0, YawDeg + 25.f, 0));
		VoxCastle.AddBox(BaseU + FVector(850.f, -650.f, 750.f), FVector(340.f, 340.f, 750.f), FRotator(0, YawDeg, 0));
		VoxCastle.Flush(Owner, HoleParts, MatVoxel, true);
	}

	// =========================================================================
	// 2. ANCIENT CALEDONIAN STANDING STONES (Opposite Highland Ridge!)
	// =========================================================================
	if (!Hole.bBlock && (CliffMeshes.Num() > 0 || BoulderMeshes.Num() > 0))
	{
		const FVector2D RingCenter = Tee2D + Fwd * FMath::Clamp(HoleLen * 0.34f, 82.f, 145.f) - Right * (HS * 42.f);
		UStaticMesh* MonolithSM = (CliffMeshes.Num() >= 3) ? CliffMeshes[2] : (BoulderMeshes.Num() > 0 ? BoulderMeshes[0] : nullptr);
		if (MonolithSM)
		{
			const FBox Box = MonolithSM->GetBoundingBox();
			const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			UHierarchicalInstancedStaticMeshComponent* RingC = MakeHISM(Owner, HoleParts, MonolithSM, 900.f, true);
			TArray<FTransform> RXf;
			constexpr int32 Stones = 6;
			for (int32 s = 0; s < Stones; s++)
			{
				const float Ang = ((float)s / Stones) * UE_TWO_PI + 0.4f;
				const FVector2D SP = RingCenter + FVector2D(FMath::Cos(Ang) * 8.5f, FMath::Sin(Ang) * 8.5f);
				float Fw, Gr, Bk, Te, Wa;
				if (!Hole.IsClearOfPlayable(SP.X, SP.Y, 10.f)) continue;
				const float Y = Hole.HeightAt(SP.X, SP.Y);
				if (Y < Hole.WaterLevel + 0.5f) continue;
				const float TargetH = Dice.FRandRange(2.4f, 3.9f);
				const float SZ = (TargetH * 100.f) / MeshH;
				const FVector Loc = Hq::ToUnreal(SP.X, Y - 0.6f, SP.Y) - FVector(0.f, 0.f, Box.Min.Z * SZ);
				RXf.Add(FTransform(
					FRotator(Dice.FRandRange(-7.f, 7.f), FMath::RadiansToDegrees(Ang) + 90.f, Dice.FRandRange(-6.f, 6.f)),
					Loc, FVector(SZ * 0.42f, SZ * 0.28f, SZ)));
			}
			if (RXf.Num() > 0) RingC->AddInstances(RXf, false);
		}
	}

	// =========================================================================
	// 3. AUTHENTIC WEATHERED SCOTTISH DRY-STONE HEATHLAND WALL (Real StoneWall!)
	// =========================================================================
	// Replaces ugly giant EmitChiseledBlock cubes with real weathered StoneWall + mossy granite fieldstones
	// Pass 3: Remove lined-up smooth gray potato boulders in favor of fractured Megascans granite outcrops
	if ((false) && !Hole.bBlock && BoulderMeshes.Num() > 0)
	{
		// Authentic weathered Scottish dry-stone dyke built from overlapping mossy granite fieldstones (zero white plaster panels!)
		TArray<UHierarchicalInstancedStaticMeshComponent*> DykeComps;
		TArray<TArray<FTransform>> DykeXforms;
		const int32 UseCount = FMath::Min(4, BoulderMeshes.Num());
		for (int32 i = 0; i < UseCount; i++)
		{
			DykeComps.Add(MakeHISM(Owner, HoleParts, BoulderMeshes[i], 450.f, true));
			DykeXforms.AddDefaulted();
		}
		const float WallSide = -HS;
		for (float FwdM = 9.f; FwdM <= 68.f; FwdM += 1.25f)
		{
			const float Weave = FMath::Sin(FwdM * 0.10f + Hole.Number) * 1.8f;
			const float LatM = WallSide * (14.2f + Weave);
			const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
			if (Fw < 2.8f || Te < 3.5f || Bk < 1.25f || Wa < 1.18f) continue;
			const float Y = Hole.HeightAt(P.X, P.Y);
			if (Y < Hole.WaterLevel + 0.35f) continue;
			// Two organic weathered courses of mossy granite stones with natural gaps & age variation
			for (int32 Course = 0; Course < 2; Course++)
			{
				if (Course == 1 && Dice.FRand() < 0.22f) continue; // weathered gaps in old Scottish wall
				const int32 Idx = Dice.RandRange(0, UseCount - 1);
				const FBox Box = BoulderMeshes[Idx]->GetBoundingBox();
				const float TargetH = (Course == 0) ? Dice.FRandRange(0.72f, 1.05f) : Dice.FRandRange(0.45f, 0.72f);
				const float S = (TargetH * 100.f) / FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
				const float OffZ = (Course == 0) ? -0.18f : 0.42f;
				const FVector Loc = Hq::ToUnreal(P.X + Dice.FRandRange(-0.18f, 0.18f), Y + OffZ, P.Y + Dice.FRandRange(-0.18f, 0.18f)) - FVector(0.f, 0.f, Box.Min.Z * S);
				DykeXforms[Idx].Add(FTransform(
					FRotator(Dice.FRandRange(-10.f, 10.f), YawDeg + Dice.FRandRange(-25.f, 25.f), Dice.FRandRange(-10.f, 10.f)),
					Loc, FVector(S * Dice.FRandRange(1.1f, 1.45f), S * Dice.FRandRange(0.65f, 0.90f), S * Dice.FRandRange(0.75f, 1.05f))));
			}
		}
		for (int32 i = 0; i < DykeComps.Num(); i++)
		{
			if (DykeXforms[i].Num() > 0) DykeComps[i]->AddInstances(DykeXforms[i], false);
		}
	}

	// =========================================================================
	// 4. PHOTO-SCANNED GRANITE OUTCROPS & MISTY HIGHLAND MUNRO BACKDROP
	// =========================================================================
	if (!Hole.bBlock && PeakMeshes.Num() > 0)
	{
		TArray<UHierarchicalInstancedStaticMeshComponent*> PeakComps;
		TArray<TArray<FTransform>> PeakXforms;
		for (UStaticMesh* PM : PeakMeshes)
		{
			PeakComps.Add(MakeHISM(Owner, HoleParts, PM, 3600.f, false));
			PeakXforms.AddDefaulted();
		}
		// Broad, stately Scottish Highland Munro ridges behind the bare distant horizon
		struct FMunro { float FwdM; float RightM; float H; float W; float YawOff; int32 Idx; };
		const FMunro Munros[] = {
			{ HoleLen + 720.f, -400.f, 210.f, 1.95f,  15.f, 0 },
			{ HoleLen + 800.f,   50.f, 250.f, 2.05f, -28.f, 0 },
			{ HoleLen + 710.f,  420.f, 220.f, 1.90f,  62.f, 0 },
			{ HoleLen + 1020.f,-600.f, 295.f, 2.15f, 104.f, 0 },
			{ HoleLen + 1040.f, 540.f, 285.f, 2.10f, -72.f, 0 },
		};
		const float FloorY = FMath::Min(Hole.WaterLevel, Hole.Pin.Y) - 66.f;
		for (const FMunro& M : Munros)
		{
			const int32 Idx = 0;
			const FBox Box = PeakMeshes[Idx]->GetBoundingBox();
			const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			const float MeshW = FMath::Max(10.f, FMath::Max((float)(Box.Max.X - Box.Min.X), (float)(Box.Max.Y - Box.Min.Y)));
			const float SZ = (M.H * 100.f) / MeshH;
			const float SXY = FMath::Min(SZ * M.W, (760.f * 100.f) / MeshW);
			const FVector2D P = Tee2D + Fwd * M.FwdM + Right * M.RightM;
			const FVector Loc = Hq::ToUnreal(P.X, FloorY, P.Y) - FVector(0.f, 0.f, Box.Min.Z * SZ);
			PeakXforms[Idx].Add(FTransform(FRotator(0.f, YawDeg + M.YawOff, 0.f), Loc, FVector(SXY, SXY, SZ)));
		}
		for (int32 i = 0; i < PeakComps.Num(); i++)
		{
			if (PeakXforms[i].Num() > 0) PeakComps[i]->AddInstances(PeakXforms[i], false);
		}
	}

	if (!Hole.bBlock && (CliffMeshes.Num() > 0 || BoulderMeshes.Num() > 0))
	{
		const TArray<UStaticMesh*>& OutcropPool = (CliffMeshes.Num() > 0) ? CliffMeshes : BoulderMeshes;
		TArray<UHierarchicalInstancedStaticMeshComponent*> RockComps;
		TArray<TArray<FTransform>> RockXforms;
		for (UStaticMesh* BM : OutcropPool)
		{
			RockComps.Add(MakeHISM(Owner, HoleParts, BM, 600.f, true));
			RockXforms.AddDefaulted();
		}
		int32 Placed = 0;
		for (int32 Attempt = 0; Attempt < 1400 && Placed < 38; Attempt++)
		{
			const float U = Dice.FRandRange(0.06f, 0.94f);
			const float V = Dice.FRandRange(0.06f, 0.94f);
			const float X = Hole.MinX + U * Hole.Width;
			const float Z = Hole.MinZ + V * Hole.Depth;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(Hole, X, Z, Fw, Gr, Bk, Te, Wa)) continue;
			if (Fw < 8.5f || Te < 10.0f || Bk < 1.30f || Wa < 1.15f || Gr < 1.40f) continue;
			const float Y = Hole.HeightAt(X, Z);
			if (Y < Hole.WaterLevel + 0.20f) continue;
			const int32 Idx = Dice.RandRange(0, OutcropPool.Num() - 1);
			const FBox Box = OutcropPool[Idx]->GetBoundingBox();
			const float TargetH = Dice.FRandRange(1.25f, 3.10f);
			const float S = (TargetH * 100.f) / FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			// Tilted ledges can be much wider than their height suggests.
			if (Hole.IsStylizedGolf() && !Hole.IsClearOfPlayable(X, Z,
				FMath::Max(12.f, float(Box.GetExtent().Size()) * S * 0.01f + 6.f))) continue;
			const FVector Loc = Hq::ToUnreal(X, Y - TargetH * 0.36f, Z) - FVector(0.f, 0.f, Box.Min.Z * S);
			RockXforms[Idx].Add(FTransform(
				FRotator(Dice.FRandRange(-7.f, 7.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-7.f, 7.f)),
				Loc, FVector(S * Dice.FRandRange(1.05f, 1.55f), S * Dice.FRandRange(1.0f, 1.45f), S * Dice.FRandRange(0.70f, 0.95f))));
			Placed++;
		}
		for (int32 i = 0; i < RockComps.Num(); i++)
		{
			if (RockXforms[i].Num() > 0) RockComps[i]->AddInstances(RockXforms[i], false);
		}
	}

	// =========================================================================
	// 5. DENSE SCOTTISH HEATHLAND ECOSYSTEM (75-85% FOREGROUND COVERAGE, ZERO BALD SLOPES, ZERO PURPLE TREES!)
	// =========================================================================
	if (!Hole.bBlock)
	{
		// 5A. Dense layered fescue / heathland grass tufts blanketing foreground & rough slopes (DRUID_THRONE grass patches!)
		TArray<UStaticMesh*> GrassTufts;
		for (const TCHAR* GP : {
			TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch.SM_Grass_patch"),
			TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch_02.SM_Grass_patch_02"),
			TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch_03.SM_Grass_patch_03"),
		})
		{
			if (UStaticMesh* GM = LoadSM(GP)) GrassTufts.Add(GM);
		}
		if (!Hole.bCartoon && GrassTufts.Num() > 0)
		{
			TArray<UHierarchicalInstancedStaticMeshComponent*> GComps;
			TArray<TArray<FTransform>> GXfs;
			for (UStaticMesh* GM : GrassTufts)
			{
				GComps.Add(MakeHISM(Owner, HoleParts, GM, 240.f, false));
				GXfs.AddDefaulted();
			}
			const float FwdMax = FMath::Min(HoleLen * 0.98f, 250.f);
			for (int32 K = 0; K < 4600; K++)
			{
				const bool bNear = (K < 2600);
				const float FwdM = bNear ? Dice.FRandRange(3.f, 115.f) : Dice.FRandRange(50.f, FMath::Max(90.f, FwdMax));
				const float LatM = bNear ? Dice.FRandRange(-52.f, 52.f) : Dice.FRandRange(-78.f, 78.f);
				const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
				const bool bBunkerLip = (Bk >= 0.97f && Bk <= 1.24f && Fw >= 0.5f && Gr >= 1.05f);
				if (!bBunkerLip && (Fw < 1.3f || Te < 1.8f || Gr < 1.15f || Bk < 1.06f || Wa < 1.02f)) continue;
				const float Y = Hole.HeightAt(P.X, P.Y);
				if (Y < Hole.WaterLevel + 0.08f) continue;
				const int32 Gi = K % GrassTufts.Num();
				const FBox Box = GrassTufts[Gi]->GetBoundingBox();
				const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
				const float TargetH = bBunkerLip ? Dice.FRandRange(0.28f, 0.44f) : Dice.FRandRange(0.26f, 0.52f);
				const float S = (TargetH * 100.f) / MeshH;
				GXfs[Gi].Add(FTransform(
					FRotator(Dice.FRandRange(-6.f, 6.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-6.f, 6.f)),
					Hq::ToUnreal(P.X, Y - 0.08f, P.Y) - FVector(0.f, 0.f, Box.Min.Z * S),
					FVector(S * Dice.FRandRange(2.6f, 4.4f), S * Dice.FRandRange(2.6f, 4.4f), S)));
			}
			if (USkeletalMesh* ReedSK = LoadSK(TEXT("/Game/Megaplant_Library/Plant_Dry_Common_Reeds/Plant_Dry_Common_Reeds_01/Plant_Dry_Common_Reeds_01_A.Plant_Dry_Common_Reeds_01_A")))
			{
				UInstancedSkinnedMeshComponent* ReedC = NewObject<UInstancedSkinnedMeshComponent>(Owner);
				ReedC->SetupAttachment(Owner->GetRootComponent());
				ReedC->SetMobility(EComponentMobility::Static);
				ReedC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				ReedC->SetSkinnedAsset(ReedSK);
				ReedC->SetCastShadow(false);
				ReedC->SetCullDistances(0, 32000);
				ReedC->RegisterComponent();
				HoleParts.Add(ReedC);
				const FBox RBox = ReedSK->GetImportedBounds().GetBox();
				const float RMeshH = FMath::Max(10.f, (float)(RBox.Max.Z - RBox.Min.Z));
				TArray<FTransform> RXf;
				for (int32 Ri = 0; Ri < 2400; Ri++)
				{
					const float FwdM = Dice.FRandRange(12.f, FMath::Min(HoleLen + 30.f, 280.f));
					const float LatM = Dice.FRandRange(-62.f, 62.f);
					const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
					float Fw, Gr, Bk, Te, Wa;
					if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
					if (Wa < 0.86f || Wa > 1.30f || Fw < 1.1f || Gr < 1.10f) continue;
					const float Y = FMath::Max(Hole.HeightAt(P.X, P.Y), Hole.WaterLevel - 0.18f);
					const float S = (Dice.FRandRange(0.95f, 1.75f) * 100.f) / RMeshH;
					RXf.Add(FTransform(FRotator(0.f, Dice.FRandRange(0.f, 360.f), 0.f), Hq::ToUnreal(P.X, Y - 0.10f, P.Y), FVector(S * 1.35f, S * 1.35f, S)));
				}
				if (RXf.Num() > 0) { TArray<int32> Idx; Idx.Init(0, RXf.Num()); ReedC->AddInstances(RXf, Idx, false); }
			}
			// Pass 3 R2: Clustered Scottish Scots Pine groves on bare left & right background ridges (zero uniform polka-dot scatter!)
			if (USkeletalMesh* PineSK = LoadSK(TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_A.Tree_Baltic_Pine_01_A")))
			{
				UInstancedSkinnedMeshComponent* PineC = NewObject<UInstancedSkinnedMeshComponent>(Owner);
				PineC->SetupAttachment(Owner->GetRootComponent());
				PineC->SetMobility(EComponentMobility::Static);
				PineC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				PineC->SetSkinnedAsset(PineSK);
				PineC->SetCastShadow(true);
				PineC->SetCullDistances(0, 75000);
				PineC->RegisterComponent();
				HoleParts.Add(PineC);
				const FBox PBox = PineSK->GetImportedBounds().GetBox();
				const float PMeshH = FMath::Max(10.f, (float)(PBox.Max.Z - PBox.Min.Z));
				TArray<FTransform> PXf;
				const float GroveCenters[][2] = {
					{ 85.f, -68.f }, { 145.f, -82.f }, { 210.f, -92.f },
					{ 95.f,  66.f }, { 165.f,  78.f }, { 230.f,  86.f },
					{ 275.f, -45.f }, { 285.f,  48.f }
				};
				for (int32 gi = 0; gi < 8; gi++)
				{
					for (int32 ti = 0; ti < 11; ti++)
					{
						const float Ang = Dice.FRandRange(0.f, UE_TWO_PI);
						const float Rad = Dice.FRandRange(3.f, 24.f);
						const FVector2D P = Tee2D + Fwd * (GroveCenters[gi][0] + FMath::Cos(Ang) * Rad) + Right * (GroveCenters[gi][1] + FMath::Sin(Ang) * Rad);
						if (((Hole.Season.Active || Hole.IsStylizedGolf()) && !Hole.IsClearOfPlayable(P.X, P.Y, 12.f)) || !Hole.IsClearOfPlayable(P.X, P.Y, 20.f) || Hole.IsInsideLandmarkExclusion(P.X, P.Y, 8.f)) continue;
						float Fw, Gr, Bk, Te, Wa;
						if (SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa) && (Fw < 14.f || Gr < 2.0f || Te < 18.f || Wa < 1.3f)) continue;
						const float Y = Hole.HeightAt(P.X, P.Y);
						if (Y < Hole.WaterLevel + 0.5f) continue;
						const float S = (Dice.FRandRange(12.f, 21.f) * 100.f) / PMeshH;
						PXf.Add(FTransform(FRotator(0.f, Dice.FRandRange(0.f, 360.f), 0.f), Hq::ToUnreal(P.X, Y - 0.6f, P.Y), FVector(S, S, S)));
					}
				}
				if (PXf.Num() > 0) { TArray<int32> Idx; Idx.Init(0, PXf.Num()); PineC->AddInstances(PXf, Idx, false); }
			}
			for (int32 i = 0; i < GComps.Num(); i++)
			{
				if (GXfs[i].Num() > 0) GComps[i]->AddInstances(GXfs[i], false);
			}
		}

		// 5B. Stone-lined pond banks (GSPro Ombergs / Heathland benchmark: zero bare muddy water seams!)
		if (BoulderMeshes.Num() > 0)
		{
			TArray<UHierarchicalInstancedStaticMeshComponent*> ShoreRocks;
			TArray<TArray<FTransform>> SRXfs;
			for (UStaticMesh* BM : BoulderMeshes)
			{
				ShoreRocks.Add(MakeHISM(Owner, HoleParts, BM, 380.f, true));
				SRXfs.AddDefaulted();
			}
			for (int32 S = 0; S < 900; S++)
			{
				const float FwdM = Dice.FRandRange(15.f, FMath::Min(HoleLen + 30.f, 280.f));
				const float LatM = Dice.FRandRange(-55.f, 55.f);
				const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
				if (Wa < 0.92f || Wa > 1.24f || Fw < 1.2f || Gr < 1.15f) continue;
				const int32 Bi = S % BoulderMeshes.Num();
				const FBox Box = BoulderMeshes[Bi]->GetBoundingBox();
				const float TargetH = Dice.FRandRange(0.45f, 1.15f);
				const float Sc = (TargetH * 100.f) / FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
				const float Y = Hole.HeightAt(P.X, P.Y);
				SRXfs[Bi].Add(FTransform(
					FRotator(Dice.FRandRange(-10.f, 10.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-10.f, 10.f)),
					Hq::ToUnreal(P.X, Y - TargetH * 0.30f, P.Y) - FVector(0.f, 0.f, Box.Min.Z * Sc),
					FVector(Sc * Dice.FRandRange(1.1f, 1.6f), Sc * Dice.FRandRange(1.0f, 1.5f), Sc * 0.78f)));
			}
			for (int32 i = 0; i < ShoreRocks.Num(); i++)
			{
				if (SRXfs[i].Num() > 0) ShoreRocks[i]->AddInstances(SRXfs[i], false);
			}
		}

		// 5C. Layered Megaplant Bracken Fern, Muted Heather & Clustered Green Scots Pine Woodlands (ZERO purple trees!)
		struct FPlantSpec { const TCHAR* Path; FLinearColor SumTint; FLinearColor AutTint; float MinH; float MaxH; int32 Count; float MinFw; float MaxFwd; float CullM; bool bShadow; bool bClusteredTree; };
		const FPlantSpec Ecosystem[] = {
			{ TEXT("/Game/Megaplant_Library/Plant_Bracken_Fern/Plant_Bracken_Fern_01/Plant_Bracken_Fern_01_A.Plant_Bracken_Fern_01_A"),
			  FLinearColor(0.18f, 0.34f, 0.11f), FLinearColor(0.48f, 0.26f, 0.09f), 0.32f, 0.72f, 820, 1.6f, 220.f, 260.f, false, false },
			{ TEXT("/Game/Megaplant_Library/Shrub_Heather/Shrub_Heather_01/Shrub_Heather_01_A.Shrub_Heather_01_A"),
			  FLinearColor(0.28f, 0.22f, 0.30f), FLinearColor(0.36f, 0.24f, 0.24f), 0.24f, 0.52f, 720, 1.8f, 240.f, 280.f, false, false },
			{ TEXT("/Game/Megaplant_Library/Plant_Lavender/Plant_Lavender_01/Plant_Lavender_01_A.Plant_Lavender_01_A"),
			  FLinearColor(0.30f, 0.20f, 0.34f), FLinearColor(0.34f, 0.22f, 0.26f), 0.22f, 0.46f, 360, 1.8f, 210.f, 250.f, false, false },
			{ TEXT("/Game/Megaplant_Library/Shrub_Beach_Rose/Shrub_Beach_Rose_01/Shrub_Beach_Rose_01_A.Shrub_Beach_Rose_01_A"),
			  FLinearColor(0.32f, 0.42f, 0.16f), FLinearColor(0.48f, 0.32f, 0.12f), 0.70f, 1.35f, 120, 4.0f, 240.f, 320.f, true, false },
			// Natural rich green Scots / Baltic Pines in organic woodland masses (NEVER purple!)
			{ TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_A.Tree_Baltic_Pine_01_A"),
			  FLinearColor(0.14f, 0.34f, 0.15f), FLinearColor(0.15f, 0.30f, 0.14f), 9.f, 22.f, 96, 11.f, 360.f, 980.f, true, true },
			{ TEXT("/Game/Megaplant_Library/Tree_Aleppo_Pine/Tree_Aleppo_Pine_01/Tree_Aleppo_Pine_01_A.Tree_Aleppo_Pine_01_A"),
			  FLinearColor(0.16f, 0.36f, 0.16f), FLinearColor(0.16f, 0.32f, 0.14f), 10.f, 18.f, 54, 13.f, 360.f, 980.f, true, true },
		};

		// Generate 10 organic woodland cluster centers on midground/background ridges so pines form real groves (zero polka-dots!)
		TArray<FVector2D> Groves;
		for (int32 G = 0; G < 10; G++)
		{
			const float Side = (G % 2 == 0) ? -1.f : 1.f;
			const float GFwd = Dice.FRandRange(45.f, FMath::Max(160.f, HoleLen + 80.f));
			const float GLat = Side * Dice.FRandRange(28.f, 82.f);
			Groves.Add(Tee2D + Fwd * GFwd + Right * GLat);
		}

		for (const FPlantSpec& PS : Ecosystem)
		{
			USkeletalMesh* SK = LoadSK(PS.Path);
			if (!SK) continue;
			UInstancedSkinnedMeshComponent* Comp = NewObject<UInstancedSkinnedMeshComponent>(Owner);
			Comp->SetupAttachment(Owner->GetRootComponent());
			Comp->SetMobility(EComponentMobility::Static);
			Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Comp->SetSkinnedAsset(SK);
			Comp->SetBoundsScale(1.85f);
			Comp->SetCastShadow(PS.bShadow);
			Comp->SetCullDistances(0, (int32)(PS.CullM * 100.f));
			Comp->RegisterComponent();
			HoleParts.Add(Comp);
			TintMegaplant(Comp, SK, Hole.bAutumn ? PS.AutTint : PS.SumTint, Owner);

			const FBox Box = SK->GetImportedBounds().GetBox();
			const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			TArray<FTransform> Xfs;
			Xfs.Reserve(PS.Count);
			const float FwdCap = FMath::Min(HoleLen * 0.98f, PS.MaxFwd);
			for (int32 K = 0; K < PS.Count; K++)
			{
				FVector2D P;
				if (PS.bClusteredTree && Groves.Num() > 0)
				{
					const FVector2D& Ctr = Groves[K % Groves.Num()];
					const float Ang = Dice.FRandRange(0.f, UE_TWO_PI);
					const float Rad = Dice.FRandRange(3.f, 22.f);
					P = Ctr + FVector2D(FMath::Cos(Ang) * Rad, FMath::Sin(Ang) * Rad);
				}
				else
				{
					const bool bNear = (K < PS.Count / 2);
					const float FwdM = bNear ? Dice.FRandRange(6.f, 88.f) : Dice.FRandRange(14.f, FMath::Max(55.f, FwdCap));
					const float LatM = bNear ? Dice.FRandRange(-36.f, 36.f) : (((K % 2 == 0) ? -1.f : 1.f) * Dice.FRandRange(4.f, 58.f));
					P = Tee2D + Fwd * FwdM + Right * LatM;
				}
				if (Hole.IsInsideLandmarkExclusion(P.X, P.Y, 2.5f)) continue;
				// The wider grove scan and the inner crown scan sample different rings.
				if (PS.MinH >= 3.0f && (!Hole.IsClearOfPlayable(P.X, P.Y, 18.f) ||
					((Hole.Season.Active || Hole.IsStylizedGolf()) && !Hole.IsClearOfPlayable(P.X, P.Y, 12.f)))) continue;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
				if (Fw < PS.MinFw || Te < 2.5f || Gr < 1.25f || Bk < 1.12f || Wa < 1.06f) continue;
				const float Y = Hole.HeightAt(P.X, P.Y);
				if (Y < Hole.WaterLevel + 0.20f) continue;
				const float H = Dice.FRandRange(PS.MinH, PS.MaxH);
				const float S = (H * 100.f) / MeshH;
				Xfs.Add(FTransform(
					FRotator(Dice.FRandRange(-4.f, 4.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-4.f, 4.f)),
					Hq::ToUnreal(P.X, Y - (PS.MinH > 5.f ? 0.45f : 0.06f), P.Y),
					FVector(S * Dice.FRandRange(0.95f, 1.35f), S * Dice.FRandRange(0.95f, 1.35f), S)));
			}
			if (Xfs.Num() > 0) { TArray<int32> Idx; Idx.Init(0, Xfs.Num()); Comp->AddInstances(Xfs, Idx, false); }
		}
	}

	// =========================================================================
	// 6. CLASSIC SCOTTISH LINKS GRANITE & TIMBER TEE MARKERS (Clean, low-profile!)
	// =========================================================================
	if (Hole.PlayerTees.IsEmpty())
	{
		FMeshBuf MarkerBase, MarkerCap;
		auto EmitTeePair = [&](const FVector2D& Pos, float HeadingRad, float AheadM)
		{
			const float TC = FMath::Cos(HeadingRad), TS = FMath::Sin(HeadingRad);
			const float Cx = Pos.X + TS * AheadM;
			const float Cz = Pos.Y - TC * AheadM;
			const float BaseY = Hole.HeightAt(Pos.X, Pos.Y);
			const float TYaw = -FMath::RadiansToDegrees(HeadingRad);
			for (const float Side : { -2.05f, 2.05f })
			{
				const float X = Cx + TC * Side;
				const float Z = Cz + TS * Side;
				const float Y = Hole.HeightAt(X, Z);
				if (Y <= Hole.WaterLevel || FMath::Abs(Y - BaseY) > 0.85f) continue;
				MarkerBase.AddBox(Hq::ToUnreal(X, Y + 0.045f, Z), FVector(9.f, 11.f, 5.f), FRotator(0.f, TYaw, 0.f));
				MarkerCap.AddBox(Hq::ToUnreal(X, Y + 0.105f, Z), FVector(7.5f, 9.5f, 2.2f), FRotator(0.f, TYaw, 0.f));
			}
		};
		EmitTeePair(Tee2D, Hole.TeeHeading, 0.f);
		for (const FHqTeeMarker& TM : Hole.Tees)
		{
			EmitTeePair(FVector2D(TM.Pos.X, TM.Pos.Z), TM.Heading, TM.Ahead);
		}
		MarkerBase.Flush(Owner, HoleParts, MatRock ? MatRock : MatDarkTimber, true);
		MarkerCap.Flush(Owner, HoleParts, MatBronze ? MatBronze : MatDarkTimber, true);
	}

	// =========================================================================
	// 7. BENCHMARK CAMERA VIEWS (Highland Heathland & Castle Ruins Overview)
	// =========================================================================
	{
		const FVector2D Cam2D = Tee2D - Fwd * 24.f - Right * (HS * 48.f);
		const float CamY = FMath::Max(Hole.Tee.Y, Hole.Pin.Y) + 34.f;
		const FVector2D Look2D = Tee2D + Fwd * FMath::Min(HoleLen * 0.56f, 220.f) + Right * (HS * 16.f);
		const float LookY = FMath::Max(Hole.WaterLevel + 3.f, Hole.HeightAt(Look2D.X, Look2D.Y) + 4.f);
		OutViews.OverviewCam  = Hq::ToUnreal(Cam2D.X, CamY, Cam2D.Y);
		OutViews.OverviewLook = Hq::ToUnreal(Look2D.X, LookY, Look2D.Y);

		const FVector2D RCam = CastlePos - Fwd * 55.f - Right * (HS * 40.f);
		OutViews.RuinsCam  = Hq::ToUnreal(RCam.X, CastleGroundY + 14.f, RCam.Y);
		OutViews.RuinsLook = Hq::ToUnreal(CastlePos.X, CastleGroundY + 13.f, CastlePos.Y);
		OutViews.bValid = true;
	}
}

} // namespace HqOldHeath
