#include "HqAutumnRidge.h"
#include "HqCourseArch.h"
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

	// These imported materials have no instanced permutation. Preserve their texture
	// sets without modifying the vendor packages. Bounded to 8 peaks and 64 rocks.
	void PlaceScans(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, UStaticMesh* Mesh,
		const TArray<FTransform>& Transforms, float CullM, bool bShadow, bool bUseOriginalMaterials)
	{
		if (Transforms.IsEmpty()) return;
		if (!bUseOriginalMaterials)
		{
			MakeHISM(Owner, Parts, Mesh, CullM, bShadow)->AddInstances(Transforms, false);
			return;
		}
		for (const FTransform& Transform : Transforms)
		{
			UStaticMeshComponent* Scan = NewObject<UStaticMeshComponent>(Owner);
			Scan->SetupAttachment(Owner->GetRootComponent());
			Scan->SetMobility(EComponentMobility::Static);
			Scan->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Scan->SetStaticMesh(Mesh);
			Scan->SetRelativeTransform(Transform);
			Scan->SetCastShadow(bShadow);
			Scan->SetCullDistance(CullM * 100.f);
			Scan->RegisterComponent();
			Parts.Add(Scan);
		}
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

	// The tee channel saturates at +12.7 m. Test the actual footprint
	// when more clearance is needed, allowing for texel radius and rounding.
	static bool ClearOfTeeFootprint(const FHqHole& Hole, const FVector2D& P, float Clearance)
	{
		const int32 N = Hole.SurfaceRes;
		if (N <= 0 || Hole.SurfaceA.Num() != N * N * 4) return false;
		const double Dx = Hole.Width / double(N), Dz = Hole.Depth / double(N);
		const double Pad = 0.5 * FMath::Sqrt(Dx * Dx + Dz * Dz) + 0.051;
		const double R = Clearance + Pad;
		const double X = P.X - Hole.MinX, Z = P.Y - Hole.MinZ;
		const int32 Left = FMath::FloorToInt((X - R) / Dx), Right = FMath::FloorToInt((X + R) / Dx);
		const int32 Top = FMath::FloorToInt((Z - R) / Dz), Bottom = FMath::FloorToInt((Z + R) / Dz);
		if (Left < 0 || Top < 0 || Right >= N || Bottom >= N) return false;
		for (int32 J = Top; J <= Bottom; ++J)
		for (int32 I = Left; I <= Right; ++I)
		{
			const int32 Encoded = Hole.SurfaceA[(J * N + I) * 4 + 3];
			if ((Encoded - 128) * 0.1 > Pad) continue;
			if (FMath::Square(X - (I + 0.5) * Dx) + FMath::Square(Z - (J + 0.5) * Dz) <= R * R)
				return false;
		}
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
			const FColor HillCols[4] = { FColor(98, 212, 114), FColor(124, 206, 178), FColor(178, 176, 240), FColor(244, 186, 176) };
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
			for (int32 k = 0; k < 420; ++k)
			{
				const float FwdM = FDice.FRandRange(10.f, FMath::Max(160.f, HoleLen * 1.05f));
				const float SideS = (k % 2 == 0) ? -1.f : 1.f;
				const float LatM = SideS * FDice.FRandRange(10.f, 44.f);
				const FVector2D FP = Tee2D + Fwd * FwdM + Right * LatM;
				if (!Hole.IsClearOfPlayable(FP.X, FP.Y, 3.2f)) continue;
				const float FY = HqCourseArch::DrawnGroundHeight(Hole, FP.X, FP.Y);
				if (FY < Hole.WaterLevel + 0.35f) continue;
				const int32 Ci = k % 5;
				const int32 Blossoms = 4 + (k % 4);
				for (int32 b = 0; b < Blossoms; ++b)
				{
					const float Ox = FDice.FRandRange(-1.8f, 1.8f), Oz = FDice.FRandRange(-1.8f, 1.8f);
					const float BY = HqCourseArch::DrawnGroundHeight(Hole, FP.X + Ox, FP.Y + Oz);
					const float Sc = FDice.FRandRange(0.60f, 1.10f);
					FlwXfs[Ci].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(FP.X + Ox, BY + Sc * 0.35f, FP.Y + Oz), FVector(Sc, Sc, Sc * 0.65f)));
				}
			}
			for (int32 ci = 0; ci < 5; ++ci) if (FlwXfs[ci].Num() > 0) FlwISMs[ci]->AddInstances(FlwXfs[ci], false, true, false);
		}
	}
	if (PeakMeshes.Num() > 0 && !Hole.bBlock && !Hole.bCartoon)
	{
		TArray<TArray<FTransform>> PeakXforms;
		PeakXforms.SetNum(PeakMeshes.Num());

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
			// Keep the distant alpine ridge below the tree line in most
			// directions. Preserve its footprint and drop the scale vertically.
			const float Relief = Hole.IsReferenceStand() ? 0.53f : 1.f;
			const float ScaleZ = (Spec.TargetHeightM * Relief * 100.f) / MeshH;
			const float MaxXY = (720.f * 100.f) / MeshW; // Broad natural mountain base, deeply seated far behind the hole
			const float ScaleXY = FMath::Min(ScaleZ * Spec.WidthRatio / Relief, MaxXY);
			const FVector2D P = Tee2D + Fwd * Spec.FwdM + Right * Spec.RightM;
			const FVector Loc = Hq::ToUnreal(P.X, ValleyFloor, P.Y) - FVector(0.f, 0.f, Box.Min.Z * ScaleZ);
			PeakXforms[Idx].Add(FTransform(FRotator(0.f, YawDeg + Spec.YawOff, 0.f), Loc, FVector(ScaleXY, ScaleXY, ScaleZ)));
		}
		for (int32 i = 0; i < PeakMeshes.Num(); i++)
		{
			PlaceScans(Owner, HoleParts, PeakMeshes[i], PeakXforms[i], 3800.f, false, Hole.IsReferenceStand());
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
		TArray<TArray<FTransform>> RockXforms;
		RockXforms.SetNum(BoulderMeshes.Num());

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
			const float Y = HqCourseArch::DrawnGroundHeight(Hole, X, Z);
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
		for (int32 i = 0; i < BoulderMeshes.Num(); i++)
		{
			PlaceScans(Owner, HoleParts, BoulderMeshes[i], RockXforms[i], 650.f, true, Hole.IsReferenceStand());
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
			  FLinearColor(0.22f, 0.56f, 0.16f), FLinearColor(0.62f, 0.34f, 0.12f), 11.f, 18.f },
			{ TEXT("/Game/Megaplant_Library/Tree_Silver_Birch/Tree_Silver_Birch_01/Tree_Silver_Birch_01_A.Tree_Silver_Birch_01_A"),
			  FLinearColor(0.26f, 0.62f, 0.18f), FLinearColor(0.76f, 0.56f, 0.16f), 10.f, 16.f },
			{ TEXT("/Game/Megaplant_Library/Tree_European_Aspen/Tree_European_Aspen_01/Tree_European_Aspen_01_A.Tree_European_Aspen_01_A"),
			  FLinearColor(0.28f, 0.60f, 0.16f), FLinearColor(0.66f, 0.48f, 0.14f), 11.f, 17.f },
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
			if (Hole.IsReferenceStand()) Comp->ComponentTags.Add(TEXT("StandNear"));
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
				if (Fw < 11.5f || Bk < 1.30f || Wa < 1.18f || Gr < 1.40f) continue;
				if (Hole.IsReferenceStand() ? !ClearOfTeeFootprint(Hole, P, 18.f) : Te < 18.f) continue;
				const float Y = HqCourseArch::DrawnGroundHeight(Hole, P.X, P.Y);
				if (Y < Hole.WaterLevel + 0.4f) continue;
				// Do not consume the shared sequence for the newly active pilot trees.
				FRandomStream TreeRng(3217 + TIdx * 71 + K);
				FRandomStream& Crown = Hole.IsReferenceStand() ? TreeRng : Dice;
				const float H = Crown.FRandRange(Trees[TIdx].MinH, Trees[TIdx].MaxH);
				const float S = (H * 100.f) / MeshH;
				if (Hole.IsReferenceStand())
				{
					const FVector Extent = SK->GetBounds().BoxExtent * S;
					const float Radius = float(FMath::Max(Extent.X, Extent.Y) / 100.0);
					if (!Hole.IsClearOfPlayable(P.X, P.Y, Radius + 6.f)) continue;
				}
				Xfs.Add(FTransform(FRotator(0.f, Crown.FRandRange(0.f, 360.f), 0.f), Hq::ToUnreal(P.X, Y - 0.35f, P.Y), FVector(S, S, S)));
			}
			if (Hole.IsReferenceStand())
				UE_LOG(LogTemp, Display, TEXT("[HQ_STAND] flank=%s count=%d"), *SK->GetName(), Xfs.Num());
			if (Xfs.Num() > 0) { TArray<int32> Idx; Idx.Init(0, Xfs.Num()); Comp->AddInstances(Xfs, Idx, false); }
		}

		if (Hole.IsReferenceStand())
		{
			// Woodland margins: low heath outside, larger spindle in the
			// sheltered centres. Use scan bounds to sink roots on slopes.
			const TCHAR* Layers[] = {
				TEXT("/Game/Megaplant_Library/Shrub_Heather/Shrub_Heather_01/Shrub_Heather_01_A.Shrub_Heather_01_A"),
				TEXT("/Game/Megaplant_Library/Shrub_European_Spindle/Shrub_European_Spindle_01/Shrub_European_Spindle_01_A.Shrub_European_Spindle_01_A")
			};
			const FVector2D Centres[] = {
				{-37,-143},{-30,-181},{-18,-218},{83,-203},{89,-236},
				{-43,-330},{-28,-374},{56,-416},{65,-468},{-30,-509},
				{-35,-591},{-22,-604},{-7,-610},{26,-600},{40,-581}
			};
			for (int32 L=0; L<2; ++L)
			{
				USkeletalMesh* Bush = LoadSK(Layers[L]);
				if (!Bush) continue;
				const FBox Bounds = Bush->GetImportedBounds().GetBox();
				const double MeshHeight = FMath::Max(10., Bounds.GetSize().Z);
				FRandomStream Rng(80532+L);
				TArray<FTransform> Instances;
				for (const FVector2D& Centre : Centres)
				for (int32 K=0; K<(L ? 11 : 36); ++K)
				{
					const float Phase = Rng.FRandRange(0.f,2.f*UE_PI);
					const float R = L ? Rng.FRandRange(0.f,0.75f) : Rng.FRandRange(0.18f,1.f);
					const float X = Centre.X + 11.f*R*FMath::Cos(Phase);
					const float Z = Centre.Y + 6.f*R*FMath::Sin(Phase);
					FHqHole::FSurfaceSample Site;
					if (!Hole.SampleSurface(X,Z,Site) || Site.Green < 1.6f || Site.Fairway < 5.f
						|| Site.Bunker < 1.35f || Site.Tee < 8.f || Site.Water < 1.05f
						|| Hole.IsInsideLandmarkExclusion(X,Z,2.f)) continue;
					const float Y = HqCourseArch::DrawnGroundHeight(Hole,X,Z);
					if (Y < Hole.WaterLevel + 0.4f) continue;
					const float H = L ? Rng.FRandRange(1.3f,3.8f) : Rng.FRandRange(0.45f,1.1f);
					const double S = H * 100. / MeshHeight;
					const FVector Scale(S*1.14,S*1.14,S);
					const FVector Extent = Bush->GetBounds().BoxExtent * Scale;
					const float Radius = float(FMath::Max(Extent.X,Extent.Y)*0.01);
					if (L && !Hole.IsClearOfPlayable(X,Z,Radius + 6.f)) continue;
					Instances.Emplace(FRotator(0.f,Rng.FRandRange(0.f,360.f),0.f),
						Hq::ToUnreal(X,Y-0.12f-Bounds.Min.Z*S*0.01,Z),Scale);
				}
				UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] woodland=%s count=%d"),*Bush->GetName(),Instances.Num());
				if (Instances.IsEmpty()) continue;
				auto* Layer = NewObject<UInstancedSkinnedMeshComponent>(Owner);
				Layer->SetupAttachment(Owner->GetRootComponent());
				Layer->SetMobility(EComponentMobility::Static);
				Layer->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Layer->SetSkinnedAsset(Bush);
				Layer->SetCastShadow(L==1);
				Layer->SetCullDistances(0,L ? 23000 : 14500);
				Layer->RegisterComponent();
				HoleParts.Add(Layer);
				TArray<int32> Idx;
				Idx.Init(0,Instances.Num());
				Layer->AddInstances(Instances,Idx,false);
			}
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
				const float Y = HqCourseArch::DrawnGroundHeight(Hole, P.X, P.Y);
				if (Y < Hole.WaterLevel + 0.18f) continue;
				const float S = (Dice.FRandRange(0.62f, 1.35f) * 100.f) / MeshH;
				FXf.Add(FTransform(FRotator(0.f, Dice.FRandRange(0.f, 360.f), 0.f), Hq::ToUnreal(P.X, Y - 0.05f, P.Y), FVector(S, S, S)));
			}
			if (FXf.Num() > 0) { TArray<int32> Idx; Idx.Init(0, FXf.Num()); FernC->AddInstances(FXf, Idx, false); }
		}
		// Stage C: Real Megaplant Dry Common Reeds & Bulrush in natural 3-12 m dense colonies with open water gaps
		{
			const TCHAR* ReedPaths[] = {
				TEXT("/Game/Megaplant_Library/Plant_Dry_Common_Reeds/Plant_Dry_Common_Reeds_01/Plant_Dry_Common_Reed_A.Plant_Dry_Common_Reed_A"),
				TEXT("/Game/Megaplant_Library/Plant_Bulrush/Plant_Bulrush_01/Plant_Common_Bulrush_01_A.Plant_Common_Bulrush_01_A"),
			};
			int32 TotalReeds = 0;
			for (int32 RType = 0; RType < 2; RType++)
			{
				USkeletalMesh* ReedSK = LoadSK(ReedPaths[RType]);
				if (!ReedSK) continue;
				UInstancedSkinnedMeshComponent* ReedC = NewObject<UInstancedSkinnedMeshComponent>(Owner);
				ReedC->SetupAttachment(Owner->GetRootComponent());
				ReedC->SetMobility(EComponentMobility::Static);
				ReedC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				ReedC->SetSkinnedAsset(ReedSK);
				ReedC->SetCastShadow(false);
				ReedC->SetCullDistances(0, 14000);
				ReedC->RegisterComponent();
				HoleParts.Add(ReedC);

				const FBox RBox = ReedSK->GetImportedBounds().GetBox();
				const float RMeshH = FMath::Max(10.f, (float)(RBox.Max.Z - RBox.Min.Z));
				TArray<FTransform> RXf;
				const int32 MaxInst = (RType == 0) ? 160 : 100;
				for (int32 Ri = 0; Ri < 4500 && RXf.Num() < MaxInst; Ri++)
				{
					const float FwdM = Dice.FRandRange(6.f, FMath::Min(HoleLen + 20.f, 220.f));
					const float LatM = Dice.FRandRange(-65.f, 85.f);
					const FVector2D P = Tee2D + Fwd * FwdM + Right * LatM;
					float Fw, Gr, Bk, Te, Wa;
					if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
					if (Wa < 0.82f || Wa > 1.15f || Fw < 0.15f || Te < 3.2f || Gr < 1.08f) continue;
					// 3-10 m wide natural reed/bulrush colonies spaced cleanly around pond shoreline with open mirror-water gaps
					const float ColonyWave = FMath::Sin(P.X * 0.31f + P.Y * 0.22f + RType * 0.7f)
					                       + 0.45f * FMath::Cos(P.X * 0.18f - P.Y * 0.29f);
					if (ColonyWave < 0.10f) continue;
					const float GroundY = HqCourseArch::DrawnGroundHeight(Hole, P.X, P.Y);
					const float Y = FMath::Max(GroundY, Hole.WaterLevel - 0.22f);
					const float TargetH = (RType == 0) ? Dice.FRandRange(1.15f, 1.95f) : Dice.FRandRange(1.05f, 1.75f);
					const float S = (TargetH * 100.f) / RMeshH;
					const FTransform Plant(
						FRotator(Dice.FRandRange(-4.f, 4.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-4.f, 4.f)),
						Hq::ToUnreal(P.X, Y - 0.14f, P.Y),
						FVector(S * Dice.FRandRange(0.95f, 1.35f), S * Dice.FRandRange(0.95f, 1.35f), S));
					if (Hole.IsReferenceStand())
					{
						// Evaluate the final scale with the runtime bounds used by the audit.
						const FVector Extent = ReedSK->GetBounds().BoxExtent * Plant.GetScale3D().GetAbs();
						const float Radius = float(FMath::Max(Extent.X, Extent.Y) / 100.0);
						if (!Hole.IsClearOfPlayable(P.X, P.Y, FMath::Max(10.f, Radius + 6.f))) continue;
					}
					RXf.Add(Plant);
				}
				if (Hole.IsReferenceStand())
				{
					// Follow the true water elevation. Scatter from the connected
					// bank rather than distributing seeds over the entire hole.
					FRandomStream Marsh(8210 + RType);
					int32 Added = 0;
					for (int32 Row = 0; Row < 170; ++Row)
					for (int32 Col = 0; Col < 245; ++Col)
					{
						const float X = -28.f + 0.60f * Col + Marsh.FRandRange(-0.25f,0.25f);
						const float Z = -186.f + 0.60f * Row + Marsh.FRandRange(-0.25f,0.25f);
						FHqHole::FSurfaceSample Sample;
						if (!Hole.SampleSurface(X, Z, Sample) || Sample.Water < 0.86f || Sample.Water > 1.16f
							|| Sample.Tee < 5.f || Sample.Bunker < 1.2f || Sample.Fairway < 0.8f) continue;
						const float Y = HqCourseArch::DrawnGroundHeight(Hole, X, Z);
						const float Level = Y - Hole.WaterLevel;
						if (Level < -0.30f || Level > 0.49f) continue;
						const FVector2D Place(X,Z);
						const float Mass = FMath::PerlinNoise2D(Place * 0.084) + 0.32f * FMath::PerlinNoise2D(Place * 0.52);
						if (Mass < -0.09f || (RType == 0) != (Level + Marsh.FRandRange(-0.22f,0.22f) > 0.04f)) continue;
						const float Across = FMath::Abs(float(FVector2D::DotProduct(Place - Tee2D, Right)));
						const float H = FMath::Lerp(0.55f,1.48f,FMath::SmoothStep(6.f,24.f,Across))
							* Marsh.FRandRange(0.78f,1.14f) * FMath::Clamp(0.80f + Mass,0.55f,1.15f);
						if (Level + H < 0.18f) continue;
						const float S = H * 100.f / RMeshH;
						const FVector Scale(S*1.25f,S*1.25f,S);
						const FVector Extent = ReedSK->GetBounds().BoxExtent * Scale;
						const float Radius = float(FMath::Max(Extent.X,Extent.Y) * 0.01);
						if (Extent.Z > 125. && !Hole.IsClearOfPlayable(X,Z,Radius + 6.f)) continue;
						RXf.Emplace(FRotator(0.f,Marsh.FRandRange(0.f,360.f),0.f),
							Hq::ToUnreal(X,Y - 0.055f - RBox.Min.Z*S*0.01f,Z),Scale);
						++Added;
					}
					UE_LOG(LogTemp, Display, TEXT("[HQ_STAND] marsh=%s count=%d"), *ReedSK->GetName(), Added);
				}
				if (RXf.Num() > 0)
				{
					TArray<int32> Idx;
					Idx.Init(0, RXf.Num());
					ReedC->AddInstances(RXf, Idx, false);
					TotalReeds += RXf.Num();
				}
			}
			UE_LOG(LogTemp, Display, TEXT("[HQ_MAT_PARAMS] [HQ_REED_COUNT] total=%d"), TotalReeds);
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
