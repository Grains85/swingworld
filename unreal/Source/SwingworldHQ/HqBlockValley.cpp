#include "HqBlockValley.h"
#include "ProceduralMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"

namespace HqBlockValley
{
namespace
{
	// Material channels in VertexColor.A for M_VoxelBlock:
	//   0.08 = stratified stone / canyon rock
	//   0.30 = lush voxel grass / moss / foliage
	//   0.55 = timber / bark / wood planks
	//   0.78 = warm terracotta / roof / sandstone accent
	//   0.95 = alpine snow / bright cumulus cloud
	struct FVoxBuf
	{
		TArray<FVector> V, N;
		TArray<FVector2D> UV;
		TArray<FLinearColor> C;
		TArray<int32> T;

		void AddQuad(const FVector& A, const FVector& B, const FVector& Cpt, const FVector& D,
		             const FVector& Norm, const FLinearColor& Col, float UVScale = 0.01f)
		{
			const int32 Base = V.Num();
			V.Add(A); V.Add(B); V.Add(Cpt); V.Add(D);
			N.Add(Norm); N.Add(Norm); N.Add(Norm); N.Add(Norm);
			const float W = FVector::Distance(A, B) * UVScale;
			const float H = FVector::Distance(A, D) * UVScale;
			UV.Add(FVector2D(0, 0)); UV.Add(FVector2D(W, 0)); UV.Add(FVector2D(W, H)); UV.Add(FVector2D(0, H));
			C.Add(Col); C.Add(Col); C.Add(Col); C.Add(Col);
			T.Append({ Base, Base + 1, Base + 2, Base, Base + 2, Base + 3 });
		}

		void AddBox(const FVector& Center, const FVector& Half, const FLinearColor& BaseCol, float MatCh = 0.08f, float AO = 1.0f)
		{
			auto FaceCol = [&](float Shade) -> FLinearColor
			{
				const float S = Shade * AO;
				return FLinearColor(BaseCol.R * S, BaseCol.G * S, BaseCol.B * S, MatCh);
			};
			const FVector P000 = Center + FVector(-Half.X, -Half.Y, -Half.Z);
			const FVector P100 = Center + FVector( Half.X, -Half.Y, -Half.Z);
			const FVector P110 = Center + FVector( Half.X,  Half.Y, -Half.Z);
			const FVector P010 = Center + FVector(-Half.X,  Half.Y, -Half.Z);
			const FVector P001 = Center + FVector(-Half.X, -Half.Y,  Half.Z);
			const FVector P101 = Center + FVector( Half.X, -Half.Y,  Half.Z);
			const FVector P111 = Center + FVector( Half.X,  Half.Y,  Half.Z);
			const FVector P011 = Center + FVector(-Half.X,  Half.Y,  Half.Z);

			// Top (+Z) brightest, sides subtly directional-shaded for crisp voxel relief!
			AddQuad(P001, P101, P111, P011, FVector(0, 0, 1), FaceCol(1.06f));
			AddQuad(P010, P110, P100, P000, FVector(0, 0, -1), FaceCol(0.68f));
			AddQuad(P100, P110, P111, P101, FVector(1, 0, 0), FaceCol(0.92f));
			AddQuad(P010, P000, P001, P011, FVector(-1, 0, 0), FaceCol(0.84f));
			AddQuad(P110, P010, P011, P111, FVector(0, 1, 0), FaceCol(0.88f));
			AddQuad(P000, P100, P101, P001, FVector(0, -1, 0), FaceCol(0.82f));
		}

		void AddFlatQuad(const FVector& A, const FVector& B, const FVector& Cpt, const FVector& D,
		                 const FVector2D& UA, const FVector2D& UB, const FVector2D& UC, const FVector2D& UD,
		                 const FLinearColor& Col = FLinearColor::White)
		{
			const int32 Base = V.Num();
			const FVector Norm = FVector::CrossProduct(B - A, Cpt - A).GetSafeNormal();
			V.Add(A); V.Add(B); V.Add(Cpt); V.Add(D);
			N.Add(Norm); N.Add(Norm); N.Add(Norm); N.Add(Norm);
			UV.Add(UA); UV.Add(UB); UV.Add(UC); UV.Add(UD);
			C.Add(Col); C.Add(Col); C.Add(Col); C.Add(Col);
			T.Append({ Base, Base + 1, Base + 2, Base, Base + 2, Base + 3 });
		}

		void Commit(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, UMaterialInterface* Mat, bool bCastShadow = true)
		{
			if (!Owner || !Mat || V.Num() == 0 || T.Num() == 0) return;
			UProceduralMeshComponent* PMC = NewObject<UProceduralMeshComponent>(Owner);
			PMC->SetupAttachment(Owner->GetRootComponent());
			PMC->SetMobility(EComponentMobility::Static);
			PMC->CreateMeshSection_LinearColor(0, V, T, N, UV, C, TArray<FProcMeshTangent>(), false);
			PMC->SetMaterial(0, Mat);
			PMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			PMC->SetCastShadow(bCastShadow);
			PMC->bAffectDistanceFieldLighting = false;
			PMC->bReceivesDecals = false;
			PMC->SetCanEverAffectNavigation(false);
			PMC->RegisterComponent();
			Parts.Add(PMC);
		}
	};

	UMaterialInterface* LoadMat(const TCHAR* Path)
	{
		return LoadObject<UMaterialInterface>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
	}

	void AddLight(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, const FVector& Pos, const FLinearColor& Col, float Intensity, float Radius)
	{
		UPointLightComponent* PL = NewObject<UPointLightComponent>(Owner);
		PL->SetupAttachment(Owner->GetRootComponent());
		PL->SetMobility(EComponentMobility::Static);
		PL->SetWorldLocation(Pos);
		PL->SetLightColor(Col);
		PL->SetIntensity(Intensity);
		PL->SetAttenuationRadius(Radius);
		PL->SetCastShadows(false);
		PL->RegisterComponent();
		Parts.Add(PL);
	}
} // namespace

void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqBlockValleyViews& OutViews)
{
	OutViews = FHqBlockValleyViews{};
	if (!Owner) return;

	const bool bAutumn = Hole.bAutumn;
	const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
	const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
	const float HoleDist = FMath::Max(120.f, FVector2D::Distance(Tee2D, Pin2D));
	const FVector2D Fwd = (Pin2D - Tee2D).GetSafeNormal();
	const FVector2D Right(-Fwd.Y, Fwd.X);
	const FVector FwdU = Hq::Direction(FVector3f(Fwd.X, 0.f, Fwd.Y));
	const FVector RightU = Hq::Direction(FVector3f(Right.X, 0.f, Right.Y));

	auto GroundY = [&](const FVector2D& P) -> float { return Hole.HeightAt(P.X, P.Y); };
	auto At = [&](float AlongM, float LatM, float ExtraY = 0.f) -> FVector
	{
		const FVector2D P = Tee2D + Fwd * AlongM + Right * LatM;
		return Hq::ToUnreal(P.X, GroundY(P) + ExtraY, P.Y);
	};
	auto AtAbs = [&](float AlongM, float LatM, float AbsY) -> FVector
	{
		const FVector2D P = Tee2D + Fwd * AlongM + Right * LatM;
		return Hq::ToUnreal(P.X, AbsY, P.Y);
	};

	UMaterialInterface* MatVoxel     = LoadMat(TEXT("/Game/SW/M_VoxelBlock.M_VoxelBlock"));
	UMaterialInterface* MatVoxelGlow = LoadMat(TEXT("/Game/SW/M_VoxelEmissive.M_VoxelEmissive"));
	UMaterialInterface* MatWaterBase = LoadMat(TEXT("/Game/SW/M_Water.M_Water"));
	UMaterialInterface* MatWaterfall = LoadMat(TEXT("/Game/SW/M_Waterfall.M_Waterfall"));
	UMaterialInterface* MatFoam      = LoadMat(TEXT("/Game/SW/M_OceanFoam.M_OceanFoam"));
	if (!MatVoxel) return;

	UMaterialInstanceDynamic* MatRiver = nullptr;
	if (MatWaterBase)
	{
		MatRiver = UMaterialInstanceDynamic::Create(MatWaterBase, Owner);
		MatRiver->SetScalarParameterValue(TEXT("Coastal"), 2.0f); // crisp turquoise canyon river!
		MatRiver->SetScalarParameterValue(TEXT("Autumn"), bAutumn ? 1.0f : 0.0f);
	}

	FVoxBuf VoxBuf, GlowBuf, CloudBuf, RiverBuf, WaterfallBuf, FoamBuf;

	// Curated Pass 3 non-fluorescent natural canyon & alpine palette
	const FLinearColor RockDark  = bAutumn ? FLinearColor(0.26f, 0.13f, 0.07f) : FLinearColor(0.20f, 0.22f, 0.23f);
	const FLinearColor RockMid   = bAutumn ? FLinearColor(0.42f, 0.22f, 0.11f) : FLinearColor(0.31f, 0.31f, 0.30f);
	const FLinearColor RockWarm  = bAutumn ? FLinearColor(0.56f, 0.31f, 0.14f) : FLinearColor(0.42f, 0.37f, 0.30f);
	const FLinearColor RockLight = bAutumn ? FLinearColor(0.66f, 0.43f, 0.21f) : FLinearColor(0.48f, 0.45f, 0.40f);
	const FLinearColor MossLedge = bAutumn ? FLinearColor(0.22f, 0.28f, 0.10f) : FLinearColor(0.14f, 0.30f, 0.12f);
	const FLinearColor PineA     = FLinearColor(0.06f, 0.19f, 0.09f);
	const FLinearColor PineB     = FLinearColor(0.09f, 0.26f, 0.11f);
	const FLinearColor BirchBark = FLinearColor(0.76f, 0.75f, 0.70f);
	const FLinearColor TimberCol = FLinearColor(0.24f, 0.15f, 0.09f);
	const FLinearColor SnowCol   = FLinearColor(0.86f, 0.90f, 0.96f);

	auto PickStrata = [&](int32 Layer, uint32 Hash) -> FLinearColor
	{
		const int32 Band = (Layer + (int32)(Hash & 3u)) % 4;
		if (Band == 0) return RockDark;
		if (Band == 1) return RockMid;
		if (Band == 2) return RockWarm;
		return RockLight;
	};

	auto AddVoxelPine = [&](const FVector& Base, float HeightCm, uint32 Seed)
	{
		FVoxBuf TreeBuf;
		const float TrunkH = HeightCm * 0.26f;
		const float Step = FMath::Clamp(HeightCm * 0.095f, 65.f, 130.f);
		TreeBuf.AddBox(Base + FVector(0, 0, TrunkH * 0.5f), FVector(Step * 0.42f, Step * 0.42f, TrunkH * 0.52f), TimberCol, 0.55f);
		const int32 Tiers = 6;
		for (int32 ti = 0; ti < Tiers; ti++)
		{
			const float Fr = (float)ti / (float)(Tiers - 1);
			const float R = FMath::Lerp(HeightCm * 0.30f, Step * 0.48f, Fr);
			const float Z = TrunkH + Fr * (HeightCm - TrunkH);
			const FLinearColor Col = ((ti + Seed) % 2 == 0) ? PineA : PineB;
			TreeBuf.AddBox(Base + FVector(0, 0, Z), FVector(R, R, Step * 0.62f), Col, 0.30f, 0.92f + Fr * 0.10f);
		}
		TreeBuf.Commit(Owner,HoleParts,MatVoxel,true);
		HoleParts.Last()->ComponentTags.Add(TEXT("BlockTree"));
	};

	auto AddVoxelDeciduous = [&](const FVector& Base, float HeightCm, uint32 Seed)
	{
		FVoxBuf TreeBuf;
		const float TrunkH = HeightCm * 0.42f;
		const float Step = FMath::Clamp(HeightCm * 0.11f, 70.f, 135.f);
		const bool bBirch = (Seed % 3 == 0);
		TreeBuf.AddBox(Base + FVector(0, 0, TrunkH * 0.5f), FVector(Step * 0.36f, Step * 0.36f, TrunkH * 0.52f), bBirch ? BirchBark : TimberCol, 0.55f);
		FLinearColor Leaf1, Leaf2;
		if (bAutumn)
		{
			const int32 Var = Seed % 4;
			if (Var == 0)      { Leaf1 = FLinearColor(0.74f, 0.16f, 0.04f); Leaf2 = FLinearColor(0.86f, 0.34f, 0.05f); }
			else if (Var == 1) { Leaf1 = FLinearColor(0.84f, 0.48f, 0.06f); Leaf2 = FLinearColor(0.92f, 0.66f, 0.10f); }
			else if (Var == 2) { Leaf1 = FLinearColor(0.62f, 0.10f, 0.04f); Leaf2 = FLinearColor(0.78f, 0.24f, 0.05f); }
			else               { Leaf1 = FLinearColor(0.72f, 0.38f, 0.06f); Leaf2 = FLinearColor(0.88f, 0.58f, 0.08f); }
		}
		else
		{
			Leaf1 = bBirch ? FLinearColor(0.18f, 0.38f, 0.13f) : FLinearColor(0.11f, 0.29f, 0.11f);
			Leaf2 = bBirch ? FLinearColor(0.24f, 0.45f, 0.15f) : FLinearColor(0.16f, 0.36f, 0.13f);
		}
		const FVector CrownCtr = Base + FVector(0, 0, TrunkH + HeightCm * 0.26f);
		const float CR = HeightCm * 0.32f;
		TreeBuf.AddBox(CrownCtr, FVector(CR, CR * 0.92f, CR * 0.58f), Leaf1, 0.30f, 0.95f);
		TreeBuf.AddBox(CrownCtr + FVector(CR * 0.35f, -CR * 0.22f, CR * 0.25f), FVector(CR * 0.68f, CR * 0.64f, CR * 0.48f), Leaf2, 0.30f, 1.02f);
		TreeBuf.AddBox(CrownCtr + FVector(-CR * 0.32f, CR * 0.28f, CR * 0.22f), FVector(CR * 0.62f, CR * 0.60f, CR * 0.44f), Leaf1, 0.30f, 0.98f);
		TreeBuf.AddBox(CrownCtr + FVector(0, 0, CR * 0.55f), FVector(CR * 0.55f, CR * 0.52f, CR * 0.38f), Leaf2, 0.30f, 1.06f);
		TreeBuf.Commit(Owner,HoleParts,MatVoxel,true);
		HoleParts.Last()->ComponentTags.Add(TEXT("BlockTree"));
	};

	// =========================================================================
	// 1. STRATIFIED TERRACED VOXEL CANYON WALLS (LEFT & RIGHT FLANKS, ZERO GIANT BOXES!)
	// =========================================================================
	FRandomStream Rng(Hole.Number * 4099 + 17);
	for (int32 SideIdx = 0; SideIdx < 2; SideIdx++)
	{
		const float SideSign = (SideIdx == 0) ? -1.f : 1.f;
		for (int32 Seg = 0; Seg < 34; Seg++)
		{
			const float Along = 18.f + Seg * 12.5f;
			// Keep canyon wider along the river gorge on left, slightly tighter dramatic cliffs on right
			const float BaseLat = (SideIdx == 0)
				? (-68.f - FMath::Sin(Seg * 0.38f) * 14.f)
				: (52.f + FMath::Cos(Seg * 0.34f) * 13.f);
			const float WallH = (SideIdx == 0 ? 46.f : 40.f) + 18.f * FMath::Abs(FMath::Sin(Seg * 0.47f + SideIdx * 1.7f));
			const int32 Steps = 11;
			const float StepH = (WallH * 100.f) / (float)Steps;
			const FVector2D Base2D = Tee2D + Fwd * Along + Right * BaseLat;
			const float GY = GroundY(Base2D) - 3.5f;

			for (int32 st = 0; st < Steps; st++)
			{
				const float Fr = (float)st / (float)(Steps - 1);
				const float Setback = Fr * 24.f + FMath::Sin(st * 1.3f + Seg * 0.7f) * 2.2f;
				const float Lat = BaseLat + SideSign * Setback;
				const float SlabW = FMath::Lerp(960.f, 480.f, Fr);
				const float SlabD = FMath::Lerp(860.f, 460.f, Fr);
				const FVector Pos = AtAbs(Along, Lat, GY + (st + 0.5f) * (StepH / 100.f));
				const uint32 H = (uint32)(Seg * 73 + st * 19 + SideIdx * 997);
				const FLinearColor Col = PickStrata(st, H);
				const FLinearColor Col2 = PickStrata(st + 1, H ^ 13u);
				// Staggered dual craggy voxel sub-blocks (eliminates flat wide slab look!)
				const FVector SubA = Pos - FwdU * (SlabD * 0.34f) + RightU * (SideSign * ((st & 1) ? 140.f : -90.f));
				const FVector SubB = Pos + FwdU * (SlabD * 0.34f) - RightU * (SideSign * ((st & 1) ? 110.f : -130.f));
				VoxBuf.AddBox(SubA, FVector(SlabD * 0.44f, SlabW * 0.46f, StepH * 0.56f), Col, 0.08f, 0.85f + Fr * 0.16f);
				VoxBuf.AddBox(SubB, FVector(SlabD * 0.42f, SlabW * 0.42f, StepH * 0.54f), Col2, 0.08f, 0.88f + Fr * 0.14f);

				// Mossy / grassy voxel terrace cap on stepped ledges!
				if (st == 2 || st == 5 || st == 8 || st == Steps - 1)
				{
					VoxBuf.AddBox(SubA + FVector(0, 0, StepH * 0.52f), FVector(SlabD * 0.45f, SlabW * 0.47f, 48.f), MossLedge, 0.30f, 1.0f);
					VoxBuf.AddBox(SubB + FVector(0, 0, StepH * 0.50f), FVector(SlabD * 0.43f, SlabW * 0.43f, 46.f), MossLedge, 0.30f, 0.98f);
					// Perched canyon pines & autumn trees on terraced ledges
					if ((Seg + st) % 2 == 0 && Along > 30.f)
					{
						const FVector TreeP = Pos + FVector(0, 0, StepH * 0.56f);
						if ((Seg + st) % 3 == 0) AddVoxelDeciduous(TreeP, Rng.FRandRange(850.f, 1280.f), H);
						else AddVoxelPine(TreeP, Rng.FRandRange(950.f, 1520.f), H);
					}
				}
			}
		}
	}

	// =========================================================================
	// 2. DISTANT SNOW-CAPPED ALPINE VOXEL PEAKS BEHIND THE CANYON VISTA
	// =========================================================================
	for (int32 pi = 0; pi < 16; pi++)
	{
		const float Frac = ((float)pi / 15.f) * 2.f - 1.f;
		const float Along = HoleDist + 95.f + FMath::Abs(Frac) * 75.f + (float)((pi * 29) % 55);
		const float Lat = Frac * 260.f;
		const float PeakH = 82.f + 56.f * FMath::Abs(FMath::Sin(pi * 1.13f + 0.4f));
		const float BaseW = 5400.f + (float)((pi * 17) % 24) * 100.f;
		const int32 Steps = 13;
		const float StepH = (PeakH * 100.f) / (float)Steps;
		const float BaseY = Hole.WaterLevel - 6.f;
		for (int32 st = 0; st < Steps; st++)
		{
			const float Fr = (float)st / (float)(Steps - 1);
			const float W = BaseW * FMath::Pow(1.0f - Fr * 0.84f, 1.15f);
			const float D = W * 0.78f;
			const float Shift = ((pi % 2 == 0) ? 1.f : -1.f) * Fr * 14.f;
			const FVector Pos = AtAbs(Along, Lat + Shift, BaseY + (st + 0.5f) * (StepH / 100.f));
			const bool bSnow = (Fr >= 0.72f);
			const FLinearColor Col = bSnow ? SnowCol : (Fr < 0.24f ? MossLedge : PickStrata(st, pi * 31 + st));
			const float Ch = bSnow ? 0.95f : (Fr < 0.24f ? 0.30f : 0.08f);
			VoxBuf.AddBox(Pos, FVector(D * 0.5f, W * 0.5f, StepH * 0.56f), Col, Ch, 0.88f + Fr * 0.14f);
		}
	}

	// =========================================================================
	// 3. HERO LANDMARK 1: MONUMENTAL NATURAL VOXEL ROCK ARCH (VISIBLE FROM TEE 1!)
	// =========================================================================
	const float ArchAlong = 138.f;
	float ArchLatCtr = -34.f;
	{
		FVector2D ArchCand = Tee2D + Fwd * ArchAlong + Right * ArchLatCtr;
		FVector2D ClearArch;
		if (!Hole.IsClearOfPlayable(ArchCand.X, ArchCand.Y, 16.f) && Hole.FindClearLandmarkSpot(ArchCand, -Right, 18.f, ClearArch, 80.f))
		{
			ArchLatCtr = FVector2D::DotProduct(ClearArch - Tee2D, Right);
		}
	}
	const float ArchSpanM = 34.f;
	const float ArchHeightM = 32.f;
	{
		const float ArchBaseY = FMath::Min(Hole.WaterLevel - 1.5f, GroundY(Tee2D + Fwd * ArchAlong + Right * ArchLatCtr) - 2.f);
		// Left & right terraced canyon piers
		for (float Side : { -1.f, 1.f })
		{
			const float PierLat = ArchLatCtr + Side * (ArchSpanM * 0.5f);
			for (int32 st = 0; st < 10; st++)
			{
				const float Fr = (float)st / 9.f;
				const float W = FMath::Lerp(920.f, 520.f, Fr);
				const FVector P = AtAbs(ArchAlong, PierLat - Side * Fr * 3.5f, ArchBaseY + st * 2.2f + 1.1f);
				VoxBuf.AddBox(P, FVector(W * 0.5f, W * 0.5f, 125.f), PickStrata(st, 701 + st), 0.08f, 0.90f + Fr * 0.10f);
			}
		}
		// Curved stepped voxel arch bridge spanning across the canyon river!
		constexpr int32 ArchSegs = 18;
		for (int32 a = 0; a <= ArchSegs; a++)
		{
			const float U = (float)a / (float)ArchSegs; // 0..1
			const float Ang = U * UE_PI;
			const float Lat = ArchLatCtr - FMath::Cos(Ang) * (ArchSpanM * 0.5f);
			const float Y = ArchBaseY + 14.f + FMath::Sin(Ang) * (ArchHeightM - 12.f);
			const float Thick = FMath::Lerp(340.f, 220.f, FMath::Sin(Ang));
			const float Depth = 540.f + FMath::Sin(Ang * 3.f) * 80.f;
			const FVector P = AtAbs(ArchAlong, Lat, Y);
			VoxBuf.AddBox(P, FVector(Depth * 0.5f, 220.f, Thick * 0.5f), PickStrata(a, 811 + a), 0.08f, 0.94f);
			// Mossy grass cap on top of the arch
			VoxBuf.AddBox(P + FVector(0, 0, Thick * 0.5f + 42.f), FVector(Depth * 0.52f, 235.f, 46.f), MossLedge, 0.30f, 1.04f);
			// Hanging voxel vines beneath arch
			if (a % 3 == 1 && a > 2 && a < ArchSegs - 2)
			{
				for (int32 v = 0; v < 4; v++)
				{
					VoxBuf.AddBox(P - FVector(0, 0, Thick * 0.5f + 75.f + v * 95.f), FVector(38.f, 38.f, 52.f), PineB, 0.30f);
				}
			}
			// Perched pine trees along the arch crest!
			if (a == 4 || a == 9 || a == 14)
			{
				AddVoxelPine(P + FVector(0, 0, Thick * 0.5f + 85.f), 880.f + (a % 2) * 260.f, 900 + a);
			}
		}
	}

	// =========================================================================
	// 4. HERO LANDMARK 2: MULTI-CHANNEL CASCADING VOXEL WATERFALL & TURQUOISE CANYON RIVER
	// =========================================================================
	const float RiverY = Hole.WaterLevel + 0.12f;
	{
		// Winding turquoise canyon river along the carved left gorge (Fwd 48..288m)
		constexpr int32 RSegs = 28;
		for (int32 s = 0; s < RSegs; s++)
		{
			const float A0 = 48.f + (float)s / (float)RSegs * 240.f;
			const float A1 = 48.f + (float)(s + 1) / (float)RSegs * 240.f;
			const float L0 = -42.f + FMath::Sin((A0 - 55.f) / 28.f * 0.65f) * 9.f;
			const float L1 = -42.f + FMath::Sin((A1 - 55.f) / 28.f * 0.65f) * 9.f;
			const float HW = 13.5f;
			const FVector P0L = AtAbs(A0, L0 - HW, RiverY);
			const FVector P0R = AtAbs(A0, L0 + HW, RiverY);
			const FVector P1R = AtAbs(A1, L1 + HW, RiverY);
			const FVector P1L = AtAbs(A1, L1 - HW, RiverY);
			RiverBuf.AddFlatQuad(P0L, P0R, P1R, P1L, FVector2D(0, s * 0.5f), FVector2D(1, s * 0.5f), FVector2D(1, (s + 1) * 0.5f), FVector2D(0, (s + 1) * 0.5f));

			// Stepped mossy voxel riverbank stones along the inner fairway shore
			if (s % 2 == 0)
			{
				const FVector BankP = AtAbs(A0, L0 + HW + 1.8f, RiverY + 0.35f);
				VoxBuf.AddBox(BankP, FVector(210.f, 180.f, 95.f), RockMid, 0.08f, 0.90f);
				VoxBuf.AddBox(BankP + FVector(0, 0, 110.f), FVector(190.f, 165.f, 36.f), MossLedge, 0.30f, 1.0f);
			}
		}

		// 3-Channel Asymmetric Cascading Waterfall pouring down the left canyon cliff into the river (~118m downrange!)
		const float WfAlong = 118.f;
		const float WfTopY = RiverY + 34.f;
		const float WfCliffLat = -66.f;
		const float WfPoolLat = -46.f;
		const float ChOff[3] = { -7.5f, 0.f, 6.8f };
		const float ChW[3]   = { 240.f, 360.f, 210.f };
		const float ChH[3]   = { 29.f, 34.f, 26.f };
		for (int32 c = 0; c < 3; c++)
		{
			const float TopY = RiverY + ChH[c];
			const float MidY = FMath::Lerp(RiverY, TopY, 0.48f);
			const FVector TopC = AtAbs(WfAlong + ChOff[c], WfCliffLat + 4.f, TopY);
			const FVector MidC = AtAbs(WfAlong + ChOff[c], FMath::Lerp(WfCliffLat + 4.f, WfPoolLat, 0.55f), MidY);
			const FVector BotC = AtAbs(WfAlong + ChOff[c], WfPoolLat, RiverY + 0.25f);
			const FVector HW = FwdU * ChW[c];
			// Stepped wet mossy rock ledge behind each cascade
			VoxBuf.AddBox(MidC - RightU * 220.f - FVector(0, 0, 120.f), FVector(ChW[c] * 1.3f, 260.f, 180.f), RockDark, 0.08f, 0.84f);
			VoxBuf.AddBox(MidC - RightU * 190.f + FVector(0, 0, 70.f), FVector(ChW[c] * 1.15f, 220.f, 45.f), MossLedge, 0.30f, 0.96f);
			// Upper & lower waterfall sheets
			WaterfallBuf.AddFlatQuad(TopC - HW, TopC + HW, MidC + HW * 1.12f, MidC - HW * 1.12f,
			                         FVector2D(0, 0), FVector2D(1, 0), FVector2D(1, 2.2f), FVector2D(0, 2.2f));
			WaterfallBuf.AddFlatQuad(MidC - HW * 1.12f, MidC + HW * 1.12f, BotC + HW * 1.25f, BotC - HW * 1.25f,
			                         FVector2D(0, 2.2f), FVector2D(1, 2.2f), FVector2D(1, 4.4f), FVector2D(0, 4.4f));
		}
		// Sparkling plunge pool foam & mist clouds at waterfall base
		const FVector PoolCtr = AtAbs(WfAlong, WfPoolLat + 3.f, RiverY + 0.22f);
		const float PR = 1150.f;
		FoamBuf.AddFlatQuad(PoolCtr + FVector(-PR, -PR, 0), PoolCtr + FVector(PR, -PR, 0), PoolCtr + FVector(PR, PR, 0), PoolCtr + FVector(-PR, PR, 0),
		                    FVector2D(0, 0), FVector2D(1, 0), FVector2D(1, 1), FVector2D(0, 1));
		// Fine white voxel spray cubes dancing above the plunge pool!
		for (int32 sp = 0; sp < 14; sp++)
		{
			const FVector SP = PoolCtr + FwdU * Rng.FRandRange(-850.f, 850.f) + RightU * Rng.FRandRange(-350.f, 450.f) + FVector(0, 0, Rng.FRandRange(60.f, 380.f));
			const float SR = Rng.FRandRange(65.f, 145.f);
			CloudBuf.AddBox(SP, FVector(SR, SR, SR * 0.72f), SnowCol, 0.95f, 1.04f);
		}
	}

	// =========================================================================
	// 5. HERO LANDMARK 3: GLOWING CRYSTAL CAVERN ENTRANCE (RIGHT CANYON WALL, VISIBLE FROM TEE 1!)
	// =========================================================================
	const FVector CaveCtr = At(84.f, 35.f, 1.2f);
	{
		const FLinearColor CaveDark(0.05f, 0.06f, 0.09f);
		const FLinearColor CyanGlow(0.14f, 0.92f, 1.0f);
		const FLinearColor AmethystGlow(0.68f, 0.28f, 1.0f);
		// Dark cavernous interior backing
		VoxBuf.AddBox(CaveCtr + RightU * 480.f + FVector(0, 0, 520.f), FVector(680.f, 320.f, 540.f), CaveDark, 0.08f, 0.55f);
		// Stepped voxel cavern archway framing the entrance
		for (int32 a = 0; a <= 10; a++)
		{
			const float Ang = ((float)a / 10.f) * UE_PI;
			const FVector ArchP = CaveCtr + FwdU * (-FMath::Cos(Ang) * 680.f) + FVector(0, 0, 120.f + FMath::Sin(Ang) * 860.f);
			VoxBuf.AddBox(ArchP, FVector(210.f, 260.f, 175.f), PickStrata(a, 505 + a), 0.08f, 0.92f);
		}
		// Glowing cyan & amethyst voxel crystal clusters erupting around the cavern mouth!
		for (int32 ci = 0; ci < 18; ci++)
		{
			const float Ang = ((float)ci / 11.f) * UE_PI;
			const FVector CP = CaveCtr + FwdU * (-FMath::Cos(Ang) * 560.f) - RightU * 95.f + FVector(0, 0, 90.f + FMath::Sin(Ang) * 700.f);
			const float CH = 135.f + (ci % 3) * 75.f;
			const float CW = 55.f + (ci % 2) * 28.f;
			GlowBuf.AddBox(CP + FVector(0, 0, CH * 0.5f), FVector(CW, CW, CH * 0.5f), (ci % 2 == 0) ? CyanGlow : AmethystGlow, 0.08f, 1.0f);
		}
		AddLight(Owner, HoleParts, CaveCtr - RightU * 140.f + FVector(0, 0, 420.f), CyanGlow, 14000.f, 2200.f);
	}

	// =========================================================================
	// 6. DENSE LAYERED VOXEL FORESTS CLIMBING THE CANYON SLOPES
	// =========================================================================
	for (int32 ti = 0; ti < 165; ti++)
	{
		const bool bLeft = (ti % 2 == 0);
		const float Along = Rng.FRandRange(22.f, HoleDist + 40.f);
		const float Lat = bLeft
			? -Rng.FRandRange(24.f, 64.f)
			:  Rng.FRandRange(24.f, 60.f);
		// Keep the carved river channel clear on the left
		if (bLeft && Along > 44.f && Along < 292.f)
		{
			const float RCenter = -42.f + FMath::Sin((Along - 55.f) / 28.f * 0.65f) * 9.f;
			if (FMath::Abs(Lat - RCenter) < 16.5f) continue;
		}
		const FVector TP = At(Along, Lat, -0.35f);
		const float H = Rng.FRandRange(780.f, 1480.f);
		if (ti % 3 == 0) AddVoxelDeciduous(TP, H, 1200 + ti);
		else AddVoxelPine(TP, H, 1200 + ti);
	}

	// =========================================================================
	// 7. STYLIZED 3D CUMULUS VOXEL CLOUDS
	// =========================================================================
	const FLinearColor CloudTopCol(0.95f, 0.97f, 1.0f);
	const FLinearColor CloudBotCol(0.76f, 0.84f, 0.94f);
	for (int32 Ci = 0; Ci < 16; Ci++)
	{
		const float Along = 35.f + (float)((Ci * 41) % 390);
		const float Lat = -165.f + (float)((Ci * 79) % 330);
		const float CY = 92.f + (float)((Ci * 19) % 38);
		const float CW = 1350.f + (float)(Ci % 4) * 340.f;
		const float CD = 880.f + (float)(Ci % 3) * 260.f;
		const FVector Ctr = AtAbs(Along, Lat, CY);
		CloudBuf.AddBox(Ctr - FVector(0, 0, 120.f), FVector(CD * 0.46f, CW * 0.46f, 110.f), CloudBotCol, 0.95f, 0.96f);
		CloudBuf.AddBox(Ctr + FVector(0, 0, 75.f), FVector(CD * 0.50f, CW * 0.50f, 165.f), CloudTopCol, 0.95f, 1.02f);
		CloudBuf.AddBox(Ctr + RightU * (-CW * 0.24f) + FVector(0, 0, 260.f), FVector(CD * 0.34f, CW * 0.24f, 155.f), CloudTopCol, 0.95f, 1.04f);
		CloudBuf.AddBox(Ctr + RightU * ( CW * 0.14f) + FVector(0, 0, 320.f), FVector(CD * 0.32f, CW * 0.25f, 195.f), CloudTopCol, 0.95f, 1.06f);
	}

	// =========================================================================
	// 8. TEE 1 CANYON WILDERNESS FOREGROUND (LANTERN POSTS, TIMBER RAIL, BOULDERS, HERO PINE)
	// =========================================================================
	{
		const FLinearColor WarmLantern(1.0f, 0.72f, 0.22f);
		for (float Side : { -6.4f, 6.4f })
		{
			const FVector LP = At(7.2f, Side, -0.15f);
			VoxBuf.AddBox(LP + FVector(0, 0, 22.f), FVector(42.f, 42.f, 24.f), RockMid, 0.08f);
			VoxBuf.AddBox(LP + FVector(0, 0, 128.f), FVector(18.f, 18.f, 88.f), TimberCol, 0.55f);
			VoxBuf.AddBox(LP + FVector(0, 0, 232.f), FVector(28.f, 28.f, 10.f), RockDark, 0.08f);
			GlowBuf.AddBox(LP + FVector(0, 0, 264.f), FVector(18.f, 18.f, 22.f), WarmLantern, 0.08f);
			VoxBuf.AddBox(LP + FVector(0, 0, 294.f), FVector(26.f, 26.f, 8.f), RockDark, 0.08f);
			AddLight(Owner, HoleParts, LP + FVector(0, 0, 265.f), WarmLantern, 4200.f, 750.f);
		}
		// Mossy foreground voxel boulders & wildflower tufts beside Tee 1
		for (int32 Bi = 0; Bi < 10; Bi++)
		{
			const float Side = (Bi % 2 == 0) ? -1.f : 1.f;
			const FVector BP = At(12.5f + Bi * 2.2f, Side * (13.5f + (Bi % 3) * 2.4f), -0.1f);
			const float R = 48.f + (Bi % 3) * 24.f;
			VoxBuf.AddBox(BP + FVector(0, 0, R * 0.45f), FVector(R, R * 0.85f, R * 0.55f), (Bi % 2 == 0) ? RockMid : RockWarm, 0.08f);
			VoxBuf.AddBox(BP + FVector(0, 0, R * 0.98f), FVector(R * 0.86f, R * 0.72f, 18.f), MossLedge, 0.30f);
		}
		// Graceful framing hero trees along Tee 1 flanks (pulled back so canopy never slabs into camera corner!)
		if (bAutumn)
		{
			AddVoxelDeciduous(At(24.5f, -21.5f, -0.35f), 980.f, 404);
			AddVoxelDeciduous(At(27.0f,  22.5f, -0.35f), 960.f, 409);
		}
		else
		{
			AddVoxelPine(At(24.5f, -21.5f, -0.35f), 1060.f, 404);
			AddVoxelPine(At(27.0f,  22.5f, -0.35f), 1020.f, 409);
		}
		// Stepped voxel shoulder boulders & wildflower tufts guiding the eye down the elevated tee drop!
		const FLinearColor FlwCols[3] = {
			FLinearColor(0.92f, 0.74f, 0.18f),
			FLinearColor(0.76f, 0.36f, 0.78f),
			FLinearColor(0.94f, 0.42f, 0.24f),
		};
		for (int32 wi = 0; wi < 18; wi++)
		{
			const float Side = (wi % 2 == 0) ? -1.f : 1.f;
			const FVector WP = At(12.f + wi * 3.2f, Side * (9.5f + (wi % 4) * 2.2f), 0.0f);
			VoxBuf.AddBox(WP + FVector(0, 0, 18.f), FVector(22.f, 22.f, 18.f), MossLedge, 0.30f);
			VoxBuf.AddBox(WP + FVector(0, 0, 42.f), FVector(16.f, 16.f, 14.f), FlwCols[wi % 3], 0.30f);
		}
	}

	// Pass 4: Crisp golden-capped voxel tee markers flanking Tee 1 (matching Block Kingdom polish)
	{
		const FLinearColor GoldCap(0.98f, 0.80f, 0.14f);
		if (Hole.PlayerTees.IsEmpty())
		for (float Side : { -2.25f, 2.25f })
		{
			const FVector MP = At(0.6f, Side, 0.0f);
			VoxBuf.AddBox(MP + FVector(0, 0, 14.f), FVector(22.f, 22.f, 16.f), RockDark, 0.08f, 0.92f);
			VoxBuf.AddBox(MP + FVector(0, 0, 38.f), FVector(16.f, 16.f, 12.f), GoldCap, 0.72f, 1.02f);
		}
		if (UStaticMesh* CrystalMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal"), nullptr, LOAD_NoWarn | LOAD_Quiet))
		{
			const FBox CB = CrystalMesh->GetBoundingBox();
			const float CH = FMath::Max(10.f, (float)(CB.Max.Z - CB.Min.Z));
			for (int32 ci = 0; ci < 5; ++ci)
			{
				const float AlongC = 76.f + ci * 14.f;
				const float LatC = (ci % 2 == 0) ? (34.f + ci * 3.f) : (-34.f - ci * 2.5f);
				const FVector2D C2 = Tee2D + Fwd * AlongC + Right * LatC;
				if (!Hole.IsClearOfPlayable(C2.X, C2.Y, 10.f)) continue;
				const float GY = GroundY(C2);
				const float TargetH = 520.f + (ci % 3) * 240.f;
				const float Sc = TargetH / CH;
				FVector Loc = Hq::ToUnreal(C2.X, GY, C2.Y);
				Loc.Z += (float)(-CB.Min.Z) * Sc - 25.f;
				UStaticMeshComponent* MC = NewObject<UStaticMeshComponent>(Owner);
				MC->SetupAttachment(Owner->GetRootComponent());
				MC->SetMobility(EComponentMobility::Static);
				MC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				MC->SetStaticMesh(CrystalMesh);
				MC->SetWorldLocationAndRotation(Loc, FRotator(0.f, ci * 67.f, (ci % 2 == 0) ? 6.f : -6.f));
				MC->SetWorldScale3D(FVector(Sc));
				MC->RegisterComponent();
				HoleParts.Add(MC);
			}
		}
	}
	VoxBuf.Commit(Owner, HoleParts, MatVoxel, true);
	CloudBuf.Commit(Owner, HoleParts, MatVoxel, false);
	if (MatVoxelGlow) GlowBuf.Commit(Owner, HoleParts, MatVoxelGlow, false);
	if (MatRiver) RiverBuf.Commit(Owner, HoleParts, MatRiver, false);
	if (MatWaterfall) WaterfallBuf.Commit(Owner, HoleParts, MatWaterfall, false);
	if (MatFoam) FoamBuf.Commit(Owner, HoleParts, MatFoam, false);

	// =========================================================================
	// 9. BENCHMARK CAMERA VIEWS (-HqView=canyon|waterfall|overview)
	// =========================================================================
	OutViews.bValid = true;
	OutViews.CanyonCam     = At(55.f, 14.f, 16.f);
	OutViews.CanyonLook    = AtAbs(148.f, -26.f, RiverY + 18.f);
	OutViews.WaterfallCam  = At(74.f, -10.f, 14.f);
	OutViews.WaterfallLook = AtAbs(118.f, -52.f, RiverY + 14.f);
	OutViews.OverviewCam   = At(-28.f, 38.f, 72.f);
	OutViews.OverviewLook  = At(155.f, -8.f, 4.f);
}

} // namespace HqBlockValley

