#include "HqAutumnRidge.h"
#include "ProceduralMeshComponent.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "Components/InstancedSkinnedMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/SkeletalMesh.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"

namespace HqAutumnRidge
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

	void TintMegaplantAutumn(UInstancedSkinnedMeshComponent* Comp, USkeletalMesh* Mesh, bool bAutumn, FLinearColor SummerLeaf, FLinearColor AutumnLeaf, AActor* Owner)
	{
		if (!Comp || !Mesh) return;
		const FLinearColor LeafTint = bAutumn ? AutumnLeaf : SummerLeaf;
		const TArray<FSkeletalMaterial>& Mats = Mesh->GetMaterials();
		for (int32 i = 0; i < Mats.Num(); i++)
		{
			UMaterialInterface* Base = Mats[i].MaterialInterface;
			if (!Base) continue;
			const FString Name = Base->GetName().ToLower();
			if (Name.Contains(TEXT("bark")) || Name.Contains(TEXT("trunk")) || Name.Contains(TEXT("branch")) || Name.Contains(TEXT("wood"))) continue;
			UMaterialInstanceDynamic* MID = UMaterialInstanceDynamic::Create(Base, Owner);
			MID->SetScalarParameterValue(TEXT("Season Strength"), bAutumn ? 0.85f : 0.22f);
			MID->SetVectorParameterValue(TEXT("Season Color 1"), LeafTint);
			MID->SetVectorParameterValue(TEXT("Season Color 2"), bAutumn ? (LeafTint * 0.62f) : (LeafTint * 0.84f));
			MID->SetScalarParameterValue(TEXT("Tint BaseColor"), bAutumn ? 0.45f : 0.78f);
			MID->SetVectorParameterValue(TEXT("BaseColor Tint"), LeafTint);
			MID->SetVectorParameterValue(TEXT("BaseColor Tint Leaves"), LeafTint);
			MID->SetScalarParameterValue(TEXT("Tint Translucency"), bAutumn ? 0.30f : 0.42f);
			MID->SetVectorParameterValue(TEXT("Translucency Tint"), LeafTint * 0.92f);
			MID->SetVectorParameterValue(TEXT("Translucency Tint Leaves"), LeafTint * 0.92f);
			MID->SetScalarParameterValue(TEXT("AO Strength"), bAutumn ? 1.35f : 0.78f);
			MID->SetScalarParameterValue(TEXT("AO Min"), bAutumn ? 0.20f : 0.42f);
			MID->SetScalarParameterValue(TEXT("Roughness Leaves Strength"), 0.93f);
			MID->SetScalarParameterValue(TEXT("Specular Leaves"), 0.15f);
			Comp->SetMaterial(i, MID);
		}
	}
}

void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqAutumnRidgeViews& OutViews)
{
	if (!Owner || Hole.SurfaceRes <= 0) return;

	const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
	const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
	const FVector2D Fwd = (Pin2D - Tee2D).GetSafeNormal();
	const FVector2D Right(-Fwd.Y, Fwd.X);
	const float HoleLen = FVector2D::Distance(Tee2D, Pin2D);
	const float YawDeg = -FMath::RadiansToDegrees(Hole.TeeHeading);
	const float HS = (Hole.Number % 2 == 1) ? 1.f : -1.f;
	FRandomStream Dice(Hole.Number * 6133 + 109);

	UMaterialInterface* MatRock       = LoadMat(TEXT("M_Rock"));
	UMaterialInterface* MatTimber     = LoadMat(TEXT("M_Timber"));
	UMaterialInterface* MatDarkTimber = LoadMat(TEXT("M_DarkTimber"));
	UMaterialInterface* MatBronze     = LoadMat(TEXT("M_Bronze"));
	UMaterialInterface* MatWaterfall  = LoadMat(TEXT("M_Waterfall"));
	UMaterialInterface* MatFoam       = LoadMat(TEXT("M_OceanFoam"));
	UMaterialInterface* MatVoxel      = LoadMat(TEXT("M_VoxelBlock"));

	// Load real photo-scanned Megascans cliffs & LandscapePackOne rocks/mountains
	TArray<UStaticMesh*> CliffMeshes;
	for (const TCHAR* P : {
		TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"),
		TEXT("/Game/Megascans/Cliffs/Massive_Nordic_Coastal_Cliff/massive_nordic_coastal_cliff_vdssailfa_high/StaticMeshes/massive_nordic_coastal_cliff_vdssailfa_high.massive_nordic_coastal_cliff_vdssailfa_high"),
		TEXT("/Game/Megascans/Cliffs/Huge_Nordic_Coastal_Cliff/huge_nordic_coastal_cliff_venrdcgga_high/StaticMeshes/huge_nordic_coastal_cliff_venrdcgga_high.huge_nordic_coastal_cliff_venrdcgga_high"),
		TEXT("/Game/Megascans/Cliffs/Nordic_Beach_Rock_Formation/nordic_beach_rock_formation_vflrejtfa_high/StaticMeshes/nordic_beach_rock_formation_vflrejtfa_high.nordic_beach_rock_formation_vflrejtfa_high"),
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
	// 1. COHERENT MULTI-PEAK ALPINE MOUNTAIN RANGE (Banff Springs / Vermont)
	// =========================================================================
	if (Hole.bCartoon)
	{
		UStaticMesh* SphM = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		UMaterialInterface* BaseM = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (SphM && BaseM)
		{
			const FColor HillCols[4] = { FColor(94, 206, 106), FColor(116, 202, 164), FColor(142, 194, 236), FColor(176, 180, 238) };
			for (int32 hi = 0; hi < 12; ++hi)
			{
				UMaterialInstanceDynamic* HM = UMaterialInstanceDynamic::Create(BaseM, Owner);
				HM->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(HillCols[hi % 4]));
				UStaticMeshComponent* HC = NewObject<UStaticMeshComponent>(Owner);
				HC->SetupAttachment(Owner->GetRootComponent());
				HC->SetMobility(EComponentMobility::Static);
				HC->SetStaticMesh(SphM);
				HC->SetMaterial(0, HM);
				HC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				HC->SetCastShadow(false);
				const float Ang = ((float)hi / 11.f * 2.f - 1.f) * 1.45f;
				const int32 Layer = hi % 3;
				const float Dist = HoleLen + 110.f + Layer * 78.f;
				const FVector2D HP = Tee2D + (Fwd * FMath::Cos(Ang) + Right * FMath::Sin(Ang)) * Dist;
				const float HRadXY = 148.f + Layer * 58.f;
				const float HRadZ  = 118.f + Layer * 48.f;
				HC->SetWorldLocation(Hq::ToUnreal(HP.X, Hole.Pin.Y - 28.f, HP.Y));
				HC->SetWorldScale3D(FVector(HRadXY, HRadXY, HRadZ));
				HC->RegisterComponent();
				HoleParts.Add(HC);
			}
			// Abundant 3D pastel storybook wildflower clusters scattered across the rough!
			const FColor FlwCols[5] = { FColor(255, 118, 178), FColor(255, 224, 68), FColor(255, 248, 238), FColor(178, 134, 255), FColor(255, 152, 82) };
			TArray<UInstancedStaticMeshComponent*> FlwISMs;
			for (int32 ci = 0; ci < 5; ++ci)
			{
				UMaterialInstanceDynamic* FM = UMaterialInstanceDynamic::Create(BaseM, Owner);
				FM->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(FlwCols[ci]));
				UInstancedStaticMeshComponent* FC = NewObject<UInstancedStaticMeshComponent>(Owner);
				FC->SetupAttachment(Owner->GetRootComponent());
				FC->SetMobility(EComponentMobility::Static);
				FC->SetStaticMesh(SphM);
				FC->SetMaterial(0, FM);
				FC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				FC->SetCastShadow(false);
				FC->RegisterComponent();
				HoleParts.Add(FC);
				FlwISMs.Add(FC);
			}
			FRandomStream FDice(Hole.Number * 4517 + 19);
			TArray<TArray<FTransform>> FlwXfs; FlwXfs.SetNum(5);
			for (int32 k = 0; k < 280; ++k)
			{
				const float FwdM = FDice.FRandRange(10.f, FMath::Max(160.f, HoleLen * 1.05f));
				const float SideS = (k % 2 == 0) ? -1.f : 1.f;
				const float LatM = SideS * FDice.FRandRange(12.f, 52.f);
				const FVector2D FP = Tee2D + Fwd * FwdM + Right * LatM;
				if (!Hole.IsClearOfPlayable(FP.X, FP.Y, 4.5f)) continue;
				const float FY = Hole.HeightAt(FP.X, FP.Y);
				if (FY < Hole.WaterLevel + 0.35f) continue;
				const int32 Ci = k % 5;
				const int32 Blossoms = 4 + (k % 4);
				for (int32 b = 0; b < Blossoms; ++b)
				{
					const float Ox = FDice.FRandRange(-1.4f, 1.4f), Oz = FDice.FRandRange(-1.4f, 1.4f);
					const float BY = Hole.HeightAt(FP.X + Ox, FP.Y + Oz);
					const float Sc = FDice.FRandRange(0.28f, 0.56f);
					FlwXfs[Ci].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(FP.X + Ox, BY + Sc * 0.35f, FP.Y + Oz), FVector(Sc, Sc, Sc * 0.65f)));
				}
			}
			for (int32 ci = 0; ci < 5; ++ci) if (FlwXfs[ci].Num() > 0) FlwISMs[ci]->AddInstances(FlwXfs[ci], false, true, false);
		}
	}
	if (PeakMeshes.Num() > 0 && !Hole.bBlock && !Hole.bCartoon)
	{
		TArray<UHierarchicalInstancedStaticMeshComponent*> PeakComps;
		TArray<TArray<FTransform>> PeakXforms;
		for (UStaticMesh* PM : PeakMeshes)
		{
			PeakComps.Add(MakeHISM(Owner, HoleParts, PM, 3800.f, false));
			PeakXforms.AddDefaulted();
		}

		// Crescent alpine backdrop framing the Tee 1 vista and valley flanks (never repeating generic cones!)
		struct FPeakSpec { float FwdM; float RightM; float TargetHeightM; float WidthRatio; float YawOff; int32 MeshIdx; };
		const FPeakSpec Range[] = {
			// Broad, deeply-grounded Banff Springs alpine massifs on the far horizon (zero spiky floating gaps!)
			{ HoleLen + 680.f, -380.f, 250.f, 1.85f,  22.f, 0 },
			{ HoleLen + 740.f,   50.f, 295.f, 1.95f, -18.f, 0 },
			{ HoleLen + 670.f,  410.f, 240.f, 1.80f,  64.f, 0 },
			{ HoleLen + 980.f, -640.f, 340.f, 2.00f, 118.f, 0 },
			{ HoleLen + 1040.f,-140.f, 370.f, 2.05f, -52.f, 0 },
			{ HoleLen + 960.f,  580.f, 325.f, 1.95f, 156.f, 0 },
			{ HoleLen * 0.70f, -760.f, 220.f, 1.85f,  92.f, 0 },
			{ HoleLen * 0.72f,  770.f, 230.f, 1.85f, -86.f, 0 },
		};

		const float ValleyFloor = FMath::Min(Hole.WaterLevel, Hole.Pin.Y) - 68.f;
		for (const FPeakSpec& Spec : Range)
		{
			const int32 Idx = 0;
			const FBox Box = PeakMeshes[Idx]->GetBoundingBox();
			const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			const float MeshW = FMath::Max(10.f, FMath::Max((float)(Box.Max.X - Box.Min.X), (float)(Box.Max.Y - Box.Min.Y)));
			const float ScaleZ = (Spec.TargetHeightM * 100.f) / MeshH;
			const float MaxXY = (720.f * 100.f) / MeshW; // Broad natural mountain base, deeply seated far behind the hole
			const float ScaleXY = FMath::Min(ScaleZ * Spec.WidthRatio, MaxXY);
			const FVector2D P = Tee2D + Fwd * Spec.FwdM + Right * Spec.RightM;
			const FVector Loc = Hq::ToUnreal(P.X, ValleyFloor, P.Y) - FVector(0.f, 0.f, Box.Min.Z * ScaleZ);
			PeakXforms[Idx].Add(FTransform(FRotator(0.f, YawDeg + Spec.YawOff, 0.f), Loc, FVector(ScaleXY, ScaleXY, ScaleZ)));
		}
		for (int32 i = 0; i < PeakComps.Num(); i++)
		{
			if (PeakXforms[i].Num() > 0) PeakComps[i]->AddInstances(PeakXforms[i], false);
		}
	}

	// =========================================================================
	// 2. OPEN AUTUMN VALLEY (Mid-hole open-backed cliff gorge & waterfall removed per Art Direction)
	// =========================================================================
	// Keeping the valley floor and sightlines completely unobstructed from tee to green.

	// 3. Disconnected pond bridges removed; bridges only exist where the cart path crosses water bank-to-bank.

	// =========================================================================
	// 4. PHOTO-SCANNED SHORELINE & HILLSIDE BOULDERS (LandscapePackOne + Megascans)
	// =========================================================================
	if (BoulderMeshes.Num() > 0 && !Hole.bBlock && !Hole.bCartoon)
	{
		TArray<UHierarchicalInstancedStaticMeshComponent*> RockComps;
		TArray<TArray<FTransform>> RockXforms;
		for (UStaticMesh* BM : BoulderMeshes)
		{
			RockComps.Add(MakeHISM(Owner, HoleParts, BM, 650.f, true));
			RockXforms.AddDefaulted();
		}

		// Shoreline granite boulders hugging the mirror lake & valley rough slopes
		int32 Placed = 0;
		for (int32 Attempt = 0; Attempt < 1800 && Placed < 64; Attempt++)
		{
			const float U = Dice.FRandRange(0.05f, 0.95f);
			const float V = Dice.FRandRange(0.05f, 0.95f);
			const float X = Hole.MinX + U * Hole.Width;
			const float Z = Hole.MinZ + V * Hole.Depth;
			if (!Hole.IsClearOfPlayable(X, Z, 14.f)) continue;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(Hole, X, Z, Fw, Gr, Bk, Te, Wa)) continue;
			const bool bShore = (Wa >= 0.96f && Wa <= 1.18f && Fw >= 2.8f && Te >= 5.0f);
			const bool bSlope = (Fw >= 8.5f && Fw <= 38.f && Te >= 10.f && Bk >= 1.25f && Wa >= 1.18f && Gr >= 1.35f);
			if (!bShore && !bSlope) continue;
			const float Y = Hole.HeightAt(X, Z);
			if (Y < Hole.WaterLevel - 0.35f) continue;

			const int32 Idx = Dice.RandRange(0, BoulderMeshes.Num() - 1);
			const FBox Box = BoulderMeshes[Idx]->GetBoundingBox();
			const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			const float TargetH = bShore ? Dice.FRandRange(0.85f, 2.2f) : Dice.FRandRange(1.1f, 3.0f);
			const float S = (TargetH * 100.f) / MeshH;
			const FVector Loc = Hq::ToUnreal(X, Y - TargetH * 0.22f, Z) - FVector(0.f, 0.f, Box.Min.Z * S);
			RockXforms[Idx].Add(FTransform(
				FRotator(Dice.FRandRange(-8.f, 8.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-8.f, 8.f)),
				Loc, FVector(S * Dice.FRandRange(0.95f, 1.35f), S * Dice.FRandRange(0.90f, 1.30f), S * Dice.FRandRange(0.72f, 1.05f))));
			Placed++;
		}
		for (int32 i = 0; i < RockComps.Num(); i++)
		{
			if (RockXforms[i].Num() > 0) RockComps[i]->AddInstances(RockXforms[i], false);
		}
	}

	// =========================================================================
	// 5. LUSH AUTUMN VALLEY FOREST & FOREGROUND HILLSIDE FRAMING (Megaplants!)
	// =========================================================================
	// Specifically enriches bare left/right hillsides visible from Tee 1 with blazing Maple/Birch/Aspen/Spruce
	if (!Hole.bBlock && !Hole.bCartoon)
	{
		struct FTreeSpec { const TCHAR* Path; FLinearColor SumTint; FLinearColor AutTint; float MinH; float MaxH; };
		const FTreeSpec Trees[] = {
			{ TEXT("/Game/Megaplant_Library/Tree_Norway_Maple/Tree_Norway_Maple_Forest_01/Tree_Norway_Maple_Forest_01_A.Tree_Norway_Maple_Forest_01_A"),
			  FLinearColor(0.22f, 0.56f, 0.16f), FLinearColor(0.96f, 0.18f, 0.04f), 11.f, 18.f },
			{ TEXT("/Game/Megaplant_Library/Tree_Silver_Birch/Tree_Silver_Birch_01/Tree_Silver_Birch_01_A.Tree_Silver_Birch_01_A"),
			  FLinearColor(0.26f, 0.62f, 0.18f), FLinearColor(1.00f, 0.66f, 0.06f), 10.f, 16.f },
			{ TEXT("/Game/Megaplant_Library/Tree_European_Aspen/Tree_European_Aspen_01/Tree_European_Aspen_01_A.Tree_European_Aspen_01_A"),
			  FLinearColor(0.28f, 0.60f, 0.16f), FLinearColor(0.94f, 0.42f, 0.05f), 11.f, 17.f },
			{ TEXT("/Game/Megaplant_Library/Tree_Norway_Spruce/Tree_Norway_Spruce_01/Tree_Norway_Spruce_01_A.Tree_Norway_Spruce_01_A"),
			  FLinearColor(0.12f, 0.34f, 0.14f), FLinearColor(0.11f, 0.30f, 0.13f), 12.f, 20.f },
		};

		for (int32 TIdx = 0; TIdx < UE_ARRAY_COUNT(Trees); TIdx++)
		{
			USkeletalMesh* SK = LoadSK(Trees[TIdx].Path);
			if (!SK) continue;
			UInstancedSkinnedMeshComponent* Comp = NewObject<UInstancedSkinnedMeshComponent>(Owner);
			Comp->SetupAttachment(Owner->GetRootComponent());
			Comp->SetMobility(EComponentMobility::Static);
			Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Comp->SetSkinnedAsset(SK);
			Comp->SetBoundsScale(1.85f);
			Comp->SetCastShadow(true);
			Comp->SetCullDistances(0, 95000);
			Comp->RegisterComponent();
			HoleParts.Add(Comp);
			TintMegaplantAutumn(Comp, SK, Hole.bAutumn, Trees[TIdx].SumTint, Trees[TIdx].AutTint, Owner);

			const FBox Box = SK->GetImportedBounds().GetBox();
			const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			TArray<FTransform> Xfs;

			// Place lush hillside groves on left & right flanks starting 28m ahead of Tee 1 so the shot corridor stays wide open
			for (int32 K = 0; K < 34; K++)
			{
				const float FwdM = Dice.FRandRange(28.f, FMath::Max(160.f, HoleLen * 0.92f));
				const float SideSign = (K % 3 == 0) ? 1.f : -1.f; // Extra weight on left bare hillside!
				const float LatM = SideSign * Dice.FRandRange(18.f, 68.f);
				const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
				if (!Hole.IsClearOfPlayable(P.X, P.Y, 20.f) || Hole.IsInsideLandmarkExclusion(P.X, P.Y, 10.f)) continue;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
				if (Fw < 11.5f || Te < 18.f || Bk < 1.30f || Wa < 1.18f || Gr < 1.40f) continue;
				const float Y = Hole.HeightAt(P.X, P.Y);
				if (Y < Hole.WaterLevel + 0.4f) continue;
				const float H = Dice.FRandRange(Trees[TIdx].MinH, Trees[TIdx].MaxH);
				const float S = (H * 100.f) / MeshH;
				Xfs.Add(FTransform(FRotator(0.f, Dice.FRandRange(0.f, 360.f), 0.f), Hq::ToUnreal(P.X, Y - 0.35f, P.Y), FVector(S, S, S)));
			}
			if (Xfs.Num() > 0) { TArray<int32> Idx; Idx.Init(0, Xfs.Num()); Comp->AddInstances(Xfs, Idx, false); }
		}

		// Golden-russet Bracken Fern & Heather understory along the tee rough edges and hillside boulders
		if (USkeletalMesh* FernSK = LoadSK(TEXT("/Game/Megaplant_Library/Plant_Bracken_Fern/Plant_Bracken_Fern_01/Plant_Bracken_Fern_01_A.Plant_Bracken_Fern_01_A")))
		{
			UInstancedSkinnedMeshComponent* FernC = NewObject<UInstancedSkinnedMeshComponent>(Owner);
			FernC->SetupAttachment(Owner->GetRootComponent());
			FernC->SetMobility(EComponentMobility::Static);
			FernC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			FernC->SetSkinnedAsset(FernSK);
			FernC->SetCastShadow(false);
			FernC->SetCullDistances(0, 26000);
			FernC->RegisterComponent();
			HoleParts.Add(FernC);
			TintMegaplantAutumn(FernC, FernSK, Hole.bAutumn, FLinearColor(0.18f, 0.46f, 0.12f), FLinearColor(0.76f, 0.36f, 0.06f), Owner);
			const FBox Box = FernSK->GetImportedBounds().GetBox();
			const float MeshH = FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
			TArray<FTransform> FXf;
			for (int32 K = 0; K < 420; K++)
			{
				const float FwdM = Dice.FRandRange(8.f, FMath::Min(HoleLen * 0.78f, 240.f));
				const float SideSign = (K < 260) ? -1.f : 1.f;
				const float LatM = SideSign * Dice.FRandRange(9.5f, 52.f);
				const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
				// Never spawn weeds on bunker rims; keep bunker lips clean & manicured
				if (Fw < 2.2f || Te < 4.5f || Bk < 1.38f || Wa < 1.10f) continue;
				const float Y = Hole.HeightAt(P.X, P.Y);
				if (Y < Hole.WaterLevel + 0.18f) continue;
				const float S = (Dice.FRandRange(0.62f, 1.35f) * 100.f) / MeshH;
				FXf.Add(FTransform(FRotator(0.f, Dice.FRandRange(0.f, 360.f), 0.f), Hq::ToUnreal(P.X, Y - 0.05f, P.Y), FVector(S, S, S)));
			}
			if (FXf.Num() > 0) { TArray<int32> Idx; Idx.Init(0, FXf.Num()); FernC->AddInstances(FXf, Idx, false); }
		}
		if (USkeletalMesh* ReedSK = LoadSK(TEXT("/Game/Megaplant_Library/Plant_Dry_Common_Reeds/Plant_Dry_Common_Reeds_01/Plant_Dry_Common_Reeds_01_A.Plant_Dry_Common_Reeds_01_A")))
		{
			UInstancedSkinnedMeshComponent* ReedC = NewObject<UInstancedSkinnedMeshComponent>(Owner);
			ReedC->SetupAttachment(Owner->GetRootComponent());
			ReedC->SetMobility(EComponentMobility::Static);
			ReedC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			ReedC->SetSkinnedAsset(ReedSK);
			ReedC->SetCastShadow(false);
			ReedC->SetCullDistances(0, 34000);
			ReedC->RegisterComponent();
			HoleParts.Add(ReedC);
			const FBox RBox = ReedSK->GetImportedBounds().GetBox();
			const float RMeshH = FMath::Max(10.f, (float)(RBox.Max.Z - RBox.Min.Z));
			TArray<FTransform> RXf;
			for (int32 Ri = 0; Ri < 4800; Ri++)
			{
				const float FwdM = Dice.FRandRange(10.f, FMath::Min(HoleLen + 35.f, 290.f));
				const float LatM = Dice.FRandRange(-65.f, 65.f);
				const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
				if (Wa < 0.84f || Wa > 1.32f || Fw < 1.0f || Gr < 1.08f) continue;
				const float Y = FMath::Max(Hole.HeightAt(P.X, P.Y), Hole.WaterLevel - 0.18f);
				const float S = (Dice.FRandRange(1.05f, 1.85f) * 100.f) / RMeshH;
				RXf.Add(FTransform(FRotator(0.f, Dice.FRandRange(0.f, 360.f), 0.f), Hq::ToUnreal(P.X, Y - 0.10f, P.Y), FVector(S * 1.45f, S * 1.45f, S)));
			}
			if (RXf.Num() > 0) { TArray<int32> Idx; Idx.Init(0, RXf.Num()); ReedC->AddInstances(RXf, Idx, false); }
		}
		// Pass 3 R2: Dense golden-olive grass tufts covering bare left slope & framing foreground bunker lip!
		{
			TArray<UStaticMesh*> AutGrass;
			for (const TCHAR* GP : { TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch.SM_Grass_patch"), TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch_02.SM_Grass_patch_02"), TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch_03.SM_Grass_patch_03") })
			{
				if (UStaticMesh* GM = LoadSM(GP)) AutGrass.Add(GM);
			}
			if (AutGrass.Num() > 0)
			{
				TArray<UHierarchicalInstancedStaticMeshComponent*> AGComps;
				TArray<TArray<FTransform>> AGXfs;
				for (UStaticMesh* GM : AutGrass) { AGComps.Add(MakeHISM(Owner, HoleParts, GM, 250.f, false)); AGXfs.AddDefaulted(); }
				for (int32 K = 0; K < 2600; K++)
				{
					const float FwdM = Dice.FRandRange(4.f, FMath::Min(HoleLen * 0.85f, 210.f));
					const float LatM = (K < 1800) ? Dice.FRandRange(-62.f, -8.f) : Dice.FRandRange(8.f, 52.f);
					const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
					float Fw, Gr, Bk, Te, Wa;
					if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
					const bool bLip = (Bk >= 0.96f && Bk <= 1.24f && Fw >= 0.5f && Gr >= 1.05f);
					if (!bLip && (Fw < 1.8f || Te < 2.2f || Gr < 1.15f || Bk < 1.10f || Wa < 1.02f)) continue;
					const float Y = Hole.HeightAt(P.X, P.Y);
					if (Y < Hole.WaterLevel + 0.10f) continue;
					const int32 Gi = K % AutGrass.Num();
					const FBox Box = AutGrass[Gi]->GetBoundingBox();
					const float S = (Dice.FRandRange(0.28f, 0.54f) * 100.f) / FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
					AGXfs[Gi].Add(FTransform(FRotator(Dice.FRandRange(-6.f, 6.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-6.f, 6.f)), Hq::ToUnreal(P.X, Y - 0.08f, P.Y) - FVector(0.f, 0.f, Box.Min.Z * S), FVector(S * Dice.FRandRange(2.5f, 4.2f), S * Dice.FRandRange(2.5f, 4.2f), S)));
				}
				for (int32 i = 0; i < AGComps.Num(); i++) if (AGXfs[i].Num() > 0) AGComps[i]->AddInstances(AGXfs[i], false);
			}
		}
	}

	// =========================================================================
	// 6. CLEAN COLOURED GOLF TEE MARKERS (Matches each tee's colour cleanly!)
	// =========================================================================
	{
		UMaterialInterface* BaseMarkerMat = LoadMat(TEXT("M_TeeMarker"));
		UStaticMesh* SphereM = LoadSM(TEXT("/Engine/BasicShapes/Sphere.Sphere"));
		auto EmitColouredPair = [&](const FVector2D& Pos, float HeadingRad, float AheadM, const FLinearColor& Col)
		{
			if (!SphereM || !BaseMarkerMat) return;
			UMaterialInstanceDynamic* Mid = UMaterialInstanceDynamic::Create(BaseMarkerMat, Owner);
			if (Mid)
			{
				Mid->SetVectorParameterValue(TEXT("Color"), Col);
				Mid->SetVectorParameterValue(TEXT("Tint"), Col);
				Mid->SetVectorParameterValue(TEXT("BaseColor"), Col);
			}
			const float TC = FMath::Cos(HeadingRad), TS = FMath::Sin(HeadingRad);
			const float Cx = Pos.X + TS * AheadM;
			const float Cz = Pos.Y - TC * AheadM;
			const float BaseY = Hole.HeightAt(Pos.X, Pos.Y);
			for (const float Side : { -2.05f, 2.05f })
			{
				const float X = Cx + TC * Side;
				const float Z = Cz + TS * Side;
				const float Y = Hole.HeightAt(X, Z);
				if (Y <= Hole.WaterLevel || FMath::Abs(Y - BaseY) > 0.85f) continue;
				UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(Owner);
				Comp->SetupAttachment(Owner->GetRootComponent());
				Comp->SetMobility(EComponentMobility::Static);
				Comp->SetStaticMesh(SphereM);
				Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Comp->SetCastShadow(false);
				Comp->SetWorldLocation(Hq::ToUnreal(X, Y + 0.085f, Z));
				Comp->SetWorldScale3D(FVector(0.25f, 0.25f, 0.17f));
				Comp->SetMaterial(0, Mid ? (UMaterialInterface*)Mid : BaseMarkerMat);
				Comp->RegisterComponent();
				HoleParts.Add(Comp);
			}
		};
		EmitColouredPair(Tee2D, Hole.TeeHeading, 0.f, FLinearColor(0.95f, 0.96f, 0.97f, 1.f));
		for (const FHqTeeMarker& TM : Hole.Tees)
		{
			FLinearColor C(0.95f, 0.80f, 0.08f, 1.f);
			if (TM.Id.Equals(TEXT("white"), ESearchCase::IgnoreCase))       C = FLinearColor(0.95f, 0.96f, 0.97f, 1.f);
			else if (TM.Id.Equals(TEXT("blue"), ESearchCase::IgnoreCase))  C = FLinearColor(0.08f, 0.36f, 0.92f, 1.f);
			else if (TM.Id.Equals(TEXT("red"), ESearchCase::IgnoreCase))   C = FLinearColor(0.88f, 0.12f, 0.12f, 1.f);
			else if (TM.Id.Equals(TEXT("orange"), ESearchCase::IgnoreCase))C = FLinearColor(0.96f, 0.45f, 0.05f, 1.f);
			EmitColouredPair(FVector2D(TM.Pos.X, TM.Pos.Z), TM.Heading, TM.Ahead, C);
		}
	}

	// =========================================================================
	// 6B. ROUND 2 POLISH: COVER BARE LEFT HILLSIDE WITH LAYERED AUTUMN MEADOW TUFTS & STONE-LINED LAKE SHORE
	if (!Hole.bBlock && !Hole.bCartoon)
	{
		TArray<UStaticMesh*> AutumnTufts;
		for (const TCHAR* GP : {
			TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch.SM_Grass_patch"),
			TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch_02.SM_Grass_patch_02"),
			TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch_03.SM_Grass_patch_03"),
		})
		{
			if (UStaticMesh* GM = LoadSM(GP)) AutumnTufts.Add(GM);
		}
		if (AutumnTufts.Num() > 0)
		{
			TArray<UHierarchicalInstancedStaticMeshComponent*> AComps;
			TArray<TArray<FTransform>> AXfs;
			for (UStaticMesh* GM : AutumnTufts) { AComps.Add(MakeHISM(Owner, HoleParts, GM, 260.f, false)); AXfs.AddDefaulted(); }
			for (int32 K = 0; K < 1100; K++)
			{
				const float FwdM = Dice.FRandRange(6.f, 145.f);
				const float LatM = (K < 750) ? Dice.FRandRange(-52.f, -3.5f) : Dice.FRandRange(4.f, 48.f);
				const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
				if (Fw < 1.5f || Te < 2.2f || Gr < 1.18f || Bk < 1.10f || Wa < 1.04f) continue;
				const float Y = Hole.HeightAt(P.X, P.Y);
				if (Y < Hole.WaterLevel + 0.12f) continue;
				const int32 Gi = K % AutumnTufts.Num();
				const FBox Box = AutumnTufts[Gi]->GetBoundingBox();
				const float S = (Dice.FRandRange(0.45f, 0.95f) * 100.f) / FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
				AXfs[Gi].Add(FTransform(
					FRotator(Dice.FRandRange(-6.f, 6.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-6.f, 6.f)),
					Hq::ToUnreal(P.X, Y - 0.08f, P.Y) - FVector(0.f, 0.f, Box.Min.Z * S),
					FVector(S * Dice.FRandRange(1.3f, 2.2f), S * Dice.FRandRange(1.3f, 2.2f), S)));
			}
			for (int32 i = 0; i < AComps.Num(); i++) if (AXfs[i].Num() > 0) AComps[i]->AddInstances(AXfs[i], false);
		}
	}

	// 7. BENCHMARK CAMERA VIEWS (Overview showcasing Valley, Lake, Bridge, Waterfall & Peaks)
	// =========================================================================
	{
		const FVector2D Cam2D = Tee2D - Fwd * 22.f - Right * (HS * 52.f);
		const float CamY = FMath::Max(Hole.Tee.Y, Hole.Pin.Y) + 38.f;
		const FVector2D Look2D = Tee2D + Fwd * FMath::Min(HoleLen * 0.56f, 260.f) + Right * (HS * 12.f);
		const float LookY = FMath::Max(Hole.WaterLevel + 4.f, Hole.HeightAt(Look2D.X, Look2D.Y) + 3.f);
		OutViews.OverviewCam  = Hq::ToUnreal(Cam2D.X, CamY, Cam2D.Y);
		OutViews.OverviewLook = Hq::ToUnreal(Look2D.X, LookY, Look2D.Y);

		const FVector2D ApproachCam2D = Tee2D + Fwd * FMath::Clamp(HoleLen * 0.68f, 140.f, HoleLen - 65.f) + Right * (HS * 18.f);
		const float ApproachY = FMath::Max(Hole.WaterLevel + 6.f, Hole.HeightAt(ApproachCam2D.X, ApproachCam2D.Y) + 12.f);
		OutViews.WaterfallCam  = Hq::ToUnreal(ApproachCam2D.X, ApproachY, ApproachCam2D.Y);
		OutViews.WaterfallLook = Hq::ToUnreal(Pin2D.X, Hole.Pin.Y + 4.f, Pin2D.Y);
		OutViews.bValid = true;
	}
}

} // namespace HqAutumnRidge
