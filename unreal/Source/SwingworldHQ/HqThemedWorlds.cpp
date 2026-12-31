#include "HqThemedWorlds.h"
#include "HqStoneMaterials.h"
#include "ProceduralMeshComponent.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"

namespace HqThemedWorlds
{
bool IsThemedCourse(const FString& Course)
{
	return Course == TEXT("candy-land")
		|| Course == TEXT("giant-garden")
		|| Course == TEXT("horse-golf")
		|| Course == TEXT("robot-golf")
		|| Course == TEXT("space-hop")
		|| Course == TEXT("zombie-garden")
		|| Course == TEXT("dino-safari")
		|| Course == TEXT("pirate-island");
}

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

		void AddBox(const FVector& Center, const FVector& Half, const FRotator& Rot = FRotator::ZeroRotator, float UVScale = 0.008f)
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

		void AddCylinder(const FVector& BaseCenter, float RadiusBot, float RadiusTop, float Height, int32 Segs = 12)
		{
			const float Step = UE_TWO_PI / (float)Segs;
			for (int32 i = 0; i < Segs; ++i)
			{
				const float A0 = i * Step, A1 = (i + 1) * Step;
				const FVector B0 = BaseCenter + FVector(FMath::Cos(A0) * RadiusBot, FMath::Sin(A0) * RadiusBot, 0.f);
				const FVector B1 = BaseCenter + FVector(FMath::Cos(A1) * RadiusBot, FMath::Sin(A1) * RadiusBot, 0.f);
				const FVector T0 = BaseCenter + FVector(FMath::Cos(A0) * RadiusTop, FMath::Sin(A0) * RadiusTop, Height);
				const FVector T1 = BaseCenter + FVector(FMath::Cos(A1) * RadiusTop, FMath::Sin(A1) * RadiusTop, Height);
				const float U0 = (float)i / (float)Segs, U1 = (float)(i + 1) / (float)Segs;
				AddQuad(B0, B1, T1, T0, FVector2D(U0, 0), FVector2D(U1, 0), FVector2D(U1, 1), FVector2D(U0, 1));
				if (RadiusTop > 2.f)
				{
					AddTri(BaseCenter + FVector(0, 0, Height), T0, T1, FVector2D(0.5f, 0.5f), FVector2D(U0, 1), FVector2D(U1, 1));
				}
			}
		}

		void AddDome(const FVector& BaseCenter, float Radius, float Height, int32 Segs = 14, int32 Rings = 6)
		{
			const float Step = UE_TWO_PI / (float)Segs;
			for (int32 r = 0; r < Rings; ++r)
			{
				const float P0 = ((float)r / (float)Rings) * (UE_HALF_PI);
				const float P1 = ((float)(r + 1) / (float)Rings) * (UE_HALF_PI);
				const float R0 = FMath::Cos(P0) * Radius, Z0 = FMath::Sin(P0) * Height;
				const float R1 = FMath::Cos(P1) * Radius, Z1 = FMath::Sin(P1) * Height;
				for (int32 i = 0; i < Segs; ++i)
				{
					const float A0 = i * Step, A1 = (i + 1) * Step;
					const FVector V00 = BaseCenter + FVector(FMath::Cos(A0) * R0, FMath::Sin(A0) * R0, Z0);
					const FVector V10 = BaseCenter + FVector(FMath::Cos(A1) * R0, FMath::Sin(A1) * R0, Z0);
					const FVector V11 = BaseCenter + FVector(FMath::Cos(A1) * R1, FMath::Sin(A1) * R1, Z1);
					const FVector V01 = BaseCenter + FVector(FMath::Cos(A0) * R1, FMath::Sin(A0) * R1, Z1);
					if (r == Rings - 1)
						AddTri(V00, V10, BaseCenter + FVector(0, 0, Height), FVector2D(0, 0), FVector2D(1, 0), FVector2D(0.5f, 1));
					else
						AddQuad(V00, V10, V11, V01);
				}
			}
		}

		void AddGabledRoof(const FVector& BaseCenter, float HalfLen, float HalfWid, float RidgeH, const FRotator& Rot)
		{
			const FQuat Q(Rot);
			auto P = [&](float x, float y, float z) { return BaseCenter + Q.RotateVector(FVector(x, y, z)); };
			const FVector FL = P(-HalfLen, -HalfWid, 0), FR = P(HalfLen, -HalfWid, 0);
			const FVector BL = P(-HalfLen,  HalfWid, 0), BR = P(HalfLen,  HalfWid, 0);
			const FVector RL = P(-HalfLen, 0, RidgeH),   RR = P(HalfLen, 0, RidgeH);
			AddQuad(FL, FR, RR, RL);
			AddQuad(BR, BL, RL, RR);
			AddTri(FL, RL, BL, FVector2D(0,0), FVector2D(0.5f,1), FVector2D(1,0));
			AddTri(FR, BR, RR, FVector2D(0,0), FVector2D(1,0), FVector2D(0.5f,1));
		}

		void AddCrystalSpire(const FVector& Base, float Radius, float Height, const FRotator& Tilt, int32 Sides = 6)
		{
			const FQuat Q(Tilt);
			const float Step = UE_TWO_PI / (float)Sides;
			const float MidH = Height * 0.72f;
			const FVector Tip = Base + Q.RotateVector(FVector(0, 0, Height));
			for (int32 i = 0; i < Sides; ++i)
			{
				const float A0 = i * Step, A1 = (i + 1) * Step;
				const FVector B0 = Base + Q.RotateVector(FVector(FMath::Cos(A0) * Radius, FMath::Sin(A0) * Radius, 0.f));
				const FVector B1 = Base + Q.RotateVector(FVector(FMath::Cos(A1) * Radius, FMath::Sin(A1) * Radius, 0.f));
				const FVector M0 = Base + Q.RotateVector(FVector(FMath::Cos(A0) * Radius * 0.88f, FMath::Sin(A0) * Radius * 0.88f, MidH));
				const FVector M1 = Base + Q.RotateVector(FVector(FMath::Cos(A1) * Radius * 0.88f, FMath::Sin(A1) * Radius * 0.88f, MidH));
				AddQuad(B0, B1, M1, M0);
				AddTri(M0, M1, Tip, FVector2D(0,0), FVector2D(1,0), FVector2D(0.5f,1));
			}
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

	UMaterialInstanceDynamic* MakeTintedMat(AActor* Owner, UMaterialInterface* Base, const FName& Param, const FLinearColor& Col)
	{
		if (!Base) return nullptr;
		UMaterialInstanceDynamic* MID = UMaterialInstanceDynamic::Create(Base, Owner);
		if (MID) MID->SetVectorParameterValue(Param, Col);
		return MID;
	}

	float GroundMin(const FHqHole& Hole, const FVector2D& P, float RadiusM)
	{
		float Y = Hole.HeightAt(P.X, P.Y);
		const float Offs[8][2] = {{1,0},{-1,0},{0,1},{0,-1},{0.7f,0.7f},{-0.7f,0.7f},{0.7f,-0.7f},{-0.7f,-0.7f}};
		for (int32 i = 0; i < 8; ++i)
		{
			Y = FMath::Min(Y, Hole.HeightAt(P.X + Offs[i][0] * RadiusM, P.Y + Offs[i][1] * RadiusM));
		}
		return Y;
	}

	bool IsClearOfPlay(const FHqHole& Hole, const FVector2D& P, float MinFairwayClearM = 10.f)
	{
		if (!Hole.IsClearOfPlayable(P.X, P.Y, MinFairwayClearM)) return false;
		const FVector2D Tee2(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Pin2(Hole.Pin.X, Hole.Pin.Z);
		if (FVector2D::DistSquared(P, Tee2) < FMath::Square(18.f)) return false;
		if (FVector2D::DistSquared(P, Pin2) < FMath::Square(20.f)) return false;
		if (Hole.SurfaceRes <= 0 || Hole.Width <= 1.f || Hole.Depth <= 1.f) return true;
		const float U = (P.X - Hole.MinX) / Hole.Width;
		const float V = (P.Y - Hole.MinZ) / Hole.Depth;
		if (U <= 0.01f || V <= 0.01f || U >= 0.99f || V >= 0.99f) return true;
		const int32 Ix = FMath::Clamp(FMath::FloorToInt(U * Hole.SurfaceRes), 0, Hole.SurfaceRes - 1);
		const int32 Iz = FMath::Clamp(FMath::FloorToInt(V * Hole.SurfaceRes), 0, Hole.SurfaceRes - 1);
		const int32 Idx = (Iz * Hole.SurfaceRes + Ix) * 4;
		if (Idx + 3 >= Hole.SurfaceA.Num()) return true;
		const float FairwayM = (Hole.SurfaceA[Idx] - 128) / 10.f;
		const float GreenM   = (Hole.SurfaceA[Idx + 1] - 128) / 10.f;
		const float TeeM     = (Hole.SurfaceA[Idx + 3] - 128) / 10.f;
		return FairwayM > MinFairwayClearM && GreenM > 8.f && TeeM > 8.f;
	}

	void SpawnMesh(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, UStaticMesh* Mesh,
	               const FVector& PosU, const FRotator& Rot, float TargetHeightM, float SinkM = 0.4f,
	               bool bShadow = true, UMaterialInterface* OverrideMat = nullptr)
	{
		if (!Mesh) return;
		const FBoxSphereBounds B = Mesh->GetBounds();
		const float SrcH = FMath::Max(10.f, (float)B.BoxExtent.Z * 2.f);
		const float Scale = (TargetHeightM * 100.f) / SrcH;
		const float BottomOffset = ((float)B.Origin.Z - (float)B.BoxExtent.Z) * Scale;
		UStaticMeshComponent* SMC = NewObject<UStaticMeshComponent>(Owner);
		SMC->SetupAttachment(Owner->GetRootComponent());
		SMC->SetMobility(EComponentMobility::Static);
		SMC->SetStaticMesh(Mesh);
		SMC->SetWorldLocation(PosU + FVector(0.f, 0.f, -BottomOffset - SinkM * 100.f));
		SMC->SetWorldRotation(Rot);
		SMC->SetWorldScale3D(FVector(Scale));
		SMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		SMC->SetCastShadow(bShadow);
		if (OverrideMat)
		{
			const int32 NumMats = FMath::Max(1, Mesh->GetStaticMaterials().Num());
			for (int32 m = 0; m < NumMats; ++m) SMC->SetMaterial(m, OverrideMat);
		}
		SMC->RegisterComponent();
		Parts.Add(SMC);
	}

	void AddInstancedMeshBatch(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, UStaticMesh* Mesh,
	                           const TArray<FTransform>& Transforms, UMaterialInterface* Mat = nullptr, bool bShadow = true)
	{
		if (!Mesh || Transforms.Num() == 0) return;
		UHierarchicalInstancedStaticMeshComponent* HISM = NewObject<UHierarchicalInstancedStaticMeshComponent>(Owner);
		HISM->SetupAttachment(Owner->GetRootComponent());
		HISM->SetMobility(EComponentMobility::Static);
		HISM->SetStaticMesh(Mesh);
		if (!Mat) ApplyScannedMaterials(HISM);
		if (Mat) HISM->SetMaterial(0, Mat);
		HISM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		HISM->SetCastShadow(bShadow);
		HISM->bAffectDistanceFieldLighting = false;
		HISM->RegisterComponent();
		HISM->AddInstances(Transforms, false, false);
		Parts.Add(HISM);
	}

	// =========================================================================
	// STYLE 1: FULL PBR VOXEL MODE (Hole.bBlock) FOR ALL 8 THEMED COURSES
	// =========================================================================
	void BuildVoxelTheme(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& Parts,
	                     const FVector2D& Tee2, const FVector2D& Fwd2, const FVector2D& Right2, float DistM, float CourseYaw)
	{
		UStaticMesh* CubeMesh = LoadSM(TEXT("/Engine/BasicShapes/Cube.Cube"));
		UMaterialInterface* MatVoxelBase = LoadMat(TEXT("M_VoxelBlock"));
		UMaterialInterface* MatVoxelGlowBase = LoadMat(TEXT("M_VoxelEmissive"));
		if (!CubeMesh || !MatVoxelBase) return;

		auto MakeVoxMat = [&](const FLinearColor& Col, float Rough = 0.78f) -> UMaterialInstanceDynamic*
		{
			UMaterialInstanceDynamic* MID = UMaterialInstanceDynamic::Create(MatVoxelBase, Owner);
			if (MID)
			{
				MID->SetVectorParameterValue(TEXT("Color"), Col);
				MID->SetVectorParameterValue(TEXT("BaseColor"), Col);
				MID->SetScalarParameterValue(TEXT("Roughness"), Rough);
			}
			return MID;
		};
		auto MakeGlowMat = [&](const FLinearColor& Col, float Boost = 4.5f) -> UMaterialInstanceDynamic*
		{
			UMaterialInstanceDynamic* MID = UMaterialInstanceDynamic::Create(MatVoxelGlowBase ? MatVoxelGlowBase : MatVoxelBase, Owner);
			if (MID)
			{
				MID->SetVectorParameterValue(TEXT("Color"), Col * Boost);
				MID->SetVectorParameterValue(TEXT("EmissiveColor"), Col * Boost);
			}
			return MID;
		};

		// Per-theme PBR voxel palette
		FLinearColor CliffCol(0.36f, 0.35f, 0.33f);
		FLinearColor AccentCol(0.24f, 0.52f, 0.22f);
		FLinearColor HeroCol(0.82f, 0.36f, 0.48f);
		FLinearColor GlowCol(0.25f, 0.90f, 1.0f);

		if (Hole.Course == TEXT("candy-land"))
		{
			CliffCol = FLinearColor(0.82f, 0.72f, 0.76f);
			AccentCol = FLinearColor(0.95f, 0.58f, 0.74f);
			HeroCol = FLinearColor(0.98f, 0.88f, 0.92f);
			GlowCol = FLinearColor(1.0f, 0.55f, 0.82f);
		}
		else if (Hole.Course == TEXT("giant-garden"))
		{
			CliffCol = FLinearColor(0.30f, 0.36f, 0.28f);
			AccentCol = FLinearColor(0.18f, 0.58f, 0.26f);
			HeroCol = FLinearColor(0.88f, 0.26f, 0.22f);
			GlowCol = FLinearColor(1.0f, 0.84f, 0.28f);
		}
		else if (Hole.Course == TEXT("horse-golf"))
		{
			CliffCol = FLinearColor(0.46f, 0.44f, 0.40f);
			AccentCol = FLinearColor(0.94f, 0.94f, 0.92f);
			HeroCol = FLinearColor(0.56f, 0.11f, 0.08f);
			GlowCol = FLinearColor(1.0f, 0.82f, 0.35f);
		}
		else if (Hole.Course == TEXT("robot-golf"))
		{
			CliffCol = FLinearColor(0.76f, 0.78f, 0.80f);
			AccentCol = FLinearColor(0.20f, 0.30f, 0.38f);
			HeroCol = FLinearColor(0.88f, 0.90f, 0.92f);
			GlowCol = FLinearColor(0.10f, 0.92f, 1.0f);
		}
		else if (Hole.Course == TEXT("space-hop"))
		{
			CliffCol = FLinearColor(0.20f, 0.21f, 0.26f);
			AccentCol = FLinearColor(0.32f, 0.30f, 0.42f);
			HeroCol = FLinearColor(0.72f, 0.76f, 0.82f);
			GlowCol = FLinearColor(0.48f, 0.36f, 1.0f);
		}
		else if (Hole.Course == TEXT("zombie-garden"))
		{
			CliffCol = FLinearColor(0.30f, 0.30f, 0.33f);
			AccentCol = FLinearColor(0.78f, 0.38f, 0.10f);
			HeroCol = FLinearColor(0.22f, 0.23f, 0.26f);
			GlowCol = FLinearColor(1.0f, 0.56f, 0.12f);
		}
		else if (Hole.Course == TEXT("dino-safari"))
		{
			CliffCol = FLinearColor(0.28f, 0.25f, 0.22f);
			AccentCol = FLinearColor(0.16f, 0.46f, 0.18f);
			HeroCol = FLinearColor(0.56f, 0.32f, 0.18f);
			GlowCol = FLinearColor(1.0f, 0.42f, 0.10f);
		}
		else if (Hole.Course == TEXT("pirate-island"))
		{
			CliffCol = FLinearColor(0.38f, 0.34f, 0.28f);
			AccentCol = FLinearColor(0.86f, 0.76f, 0.54f);
			HeroCol = FLinearColor(0.52f, 0.34f, 0.20f);
			GlowCol = FLinearColor(1.0f, 0.84f, 0.36f);
		}

		TArray<FTransform> CliffX, AccentX, HeroX, GlowX, CloudX;
		FRandomStream Rng(Hole.Number * 1933 + 17);

		// 1) Stepped fine-scale PBR voxel cliffs framing both flanks (clear of fairway)
		const float BlockM = 1.6f;
		for (int32 Side = -1; Side <= 1; Side += 2)
		{
			for (int32 i = 0; i < 18; ++i)
			{
				const float Along = 30.f + (DistM * 0.92f) * ((float)i / 17.f);
				const float Lat = (float)Side * (36.f + Rng.FRandRange(0.f, 18.f));
				const FVector2D Base = Tee2 + Fwd2 * Along + Right2 * Lat;
				if (!IsClearOfPlay(Hole, Base, 14.f)) continue;
				const float GY = GroundMin(Hole, Base, 4.f);
				const int32 ColH = Rng.RandRange(3, 8);
				for (int32 iz = 0; iz < ColH; ++iz)
				{
					const float StepShrink = 1.f - (float)iz * 0.08f;
					const FVector PosU = Hq::ToUnreal(Base.X, GY + iz * BlockM * 0.95f - 0.8f, Base.Y);
					const FVector Scl(BlockM * 2.1f * StepShrink, BlockM * 2.1f * StepShrink, BlockM * 1.05f);
					(iz == ColH - 1 ? AccentX : CliffX).Add(FTransform(FRotator(0.f, CourseYaw, 0.f), PosU, Scl * 0.01f * 100.f / 100.f));
				}
			}
		}

		// 2) Sunlit 3D cumulus voxel clouds floating cleanly across the sky
		for (int32 c = 0; c < 10; ++c)
		{
			const float Along = DistM + 175.f + (float)c * 27.f;
			const float Lat = Rng.FRandRange(-130.f, 130.f);
			const float Alt = Hole.Tee.Y + 46.f + Rng.FRandRange(0.f, 24.f);
			const FVector2D CP = Tee2 + Fwd2 * Along + Right2 * Lat;
			for (int32 p = 0; p < 5; ++p)
			{
				const FVector Off(Rng.FRandRange(-900.f, 900.f), Rng.FRandRange(-700.f, 700.f), (p == 0 ? 220.f : 0.f));
				const FVector Scl(Rng.FRandRange(8.f, 15.f), Rng.FRandRange(6.f, 12.f), Rng.FRandRange(2.4f, 4.2f));
				CloudX.Add(FTransform(FRotator(0.f, CourseYaw, 0.f), Hq::ToUnreal(CP.X, Alt, CP.Y) + Off, Scl));
			}
		}

		// The legacy central pedestal occludes play. Stylized golf uses the flank landmark instead.
		const FVector2D HeroP = Tee2 + Fwd2 * (DistM * 0.72f) + Right2 * ((Hole.Number % 2 == 0 ? -1.f : 1.f) * 44.f);
		const float HeroGY = GroundMin(Hole, HeroP, 8.f);
		for (int32 ix = -2; !Hole.IsStylizedGolf() && ix <= 2; ++ix)
		{
			for (int32 iy = -2; iy <= 2; ++iy)
			{
				const int32 H = (FMath::Abs(ix) <= 1 && FMath::Abs(iy) <= 1) ? 8 : 4;
				for (int32 iz = 0; iz < H; ++iz)
				{
					const FVector2D P = HeroP + Fwd2 * (ix * 2.2f) + Right2 * (iy * 2.2f);
					const FVector PosU = Hq::ToUnreal(P.X, HeroGY + iz * 2.0f - 0.5f, P.Y);
					const bool bGlow = (iz == H - 1 && ix == 0 && iy == 0) || (iz == 3 && (FMath::Abs(ix) == 2 || FMath::Abs(iy) == 2));
					(bGlow ? GlowX : (iz >= H - 2 ? AccentX : HeroX)).Add(FTransform(FRotator(0.f, CourseYaw, 0.f), PosU, FVector(2.2f, 2.2f, 2.0f)));
				}
			}
		}

		AddInstancedMeshBatch(Owner, Parts, CubeMesh, CliffX, MakeVoxMat(CliffCol, 0.84f), true);
		AddInstancedMeshBatch(Owner, Parts, CubeMesh, AccentX, MakeVoxMat(AccentCol, 0.72f), true);
		AddInstancedMeshBatch(Owner, Parts, CubeMesh, HeroX, MakeVoxMat(HeroCol, 0.68f), true);
		AddInstancedMeshBatch(Owner, Parts, CubeMesh, GlowX, MakeGlowMat(GlowCol, 5.0f), false);
		AddInstancedMeshBatch(Owner, Parts, CubeMesh, CloudX, MakeVoxMat(FLinearColor(0.98f, 0.98f, 0.99f), 0.92f), false);
	}

	// =========================================================================
	// STYLE 2: ANIMATED-FILM TECKNAT (Hole.bCartoon) FOR ALL 8 THEMED COURSES
	// =========================================================================
	void BuildCartoonTheme(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& Parts,
	                       const FVector2D& Tee2, const FVector2D& Fwd2, const FVector2D& Right2, float DistM, float CourseYaw)
	{
		UMaterialInterface* MatBark = LoadMat(TEXT("M_EnchantedBark"));
		UMaterialInterface* MatFolBase = LoadMat(TEXT("M_StylizedFoliage"));
		UMaterialInterface* MatLantern = LoadMat(TEXT("M_LanternGlow"));
		UMaterialInterface* MatToad = LoadMat(TEXT("M_ToadstoolCap"));
		UMaterialInterface* MatSunbeam = LoadMat(TEXT("M_Sunbeam"));

		FLinearColor CanopyA(0.18f, 0.62f, 0.24f), CanopyB(0.32f, 0.76f, 0.30f);
		FLinearColor LanternCol(1.0f, 0.84f, 0.34f);

		if (Hole.Course == TEXT("candy-land"))
		{
			CanopyA = FLinearColor(0.96f, 0.56f, 0.74f);
			CanopyB = FLinearColor(0.99f, 0.76f, 0.86f);
			LanternCol = FLinearColor(1.0f, 0.68f, 0.88f);
		}
		else if (Hole.Course == TEXT("giant-garden"))
		{
			CanopyA = FLinearColor(0.14f, 0.66f, 0.32f);
			CanopyB = FLinearColor(0.38f, 0.82f, 0.28f);
			LanternCol = FLinearColor(1.0f, 0.90f, 0.38f);
		}
		else if (Hole.Course == TEXT("horse-golf"))
		{
			CanopyA = FLinearColor(0.20f, 0.58f, 0.22f);
			CanopyB = FLinearColor(0.46f, 0.74f, 0.24f);
		}
		else if (Hole.Course == TEXT("robot-golf"))
		{
			CanopyA = FLinearColor(0.14f, 0.60f, 0.50f);
			CanopyB = FLinearColor(0.26f, 0.78f, 0.64f);
			LanternCol = FLinearColor(0.16f, 0.95f, 1.0f);
		}
		else if (Hole.Course == TEXT("space-hop"))
		{
			CanopyA = FLinearColor(0.32f, 0.38f, 0.88f);
			CanopyB = FLinearColor(0.62f, 0.34f, 0.92f);
			LanternCol = FLinearColor(0.44f, 0.88f, 1.0f);
		}
		else if (Hole.Course == TEXT("zombie-garden"))
		{
			CanopyA = FLinearColor(0.76f, 0.34f, 0.14f);
			CanopyB = FLinearColor(0.92f, 0.56f, 0.16f);
			LanternCol = FLinearColor(1.0f, 0.62f, 0.18f);
		}
		else if (Hole.Course == TEXT("dino-safari"))
		{
			CanopyA = FLinearColor(0.12f, 0.54f, 0.22f);
			CanopyB = FLinearColor(0.30f, 0.72f, 0.24f);
			LanternCol = FLinearColor(1.0f, 0.76f, 0.28f);
		}
		else if (Hole.Course == TEXT("pirate-island"))
		{
			CanopyA = FLinearColor(0.16f, 0.64f, 0.28f);
			CanopyB = FLinearColor(0.36f, 0.78f, 0.32f);
		}

		UMaterialInterface* FolA = MakeTintedMat(Owner, MatFolBase, TEXT("LeafColor"), CanopyA);
		UMaterialInterface* FolB = MakeTintedMat(Owner, MatFolBase, TEXT("LeafColor"), CanopyB);
		UMaterialInterface* LantMID = MakeTintedMat(Owner, MatLantern, TEXT("EmissiveColor"), LanternCol * 4.0f);

		FMeshBuf TrunkBuf, CanopyABuf, CanopyBBuf, GlowBuf, ToadBuf;
		FRandomStream Rng(Hole.Number * 3571 + 11);

		// Sculpted expressive animated-film trees flanking tee & mid-fairway
		const int32 NumTrees = (Hole.Course == TEXT("space-hop")) ? 4 : 10;
		for (int32 i = 0; i < NumTrees; ++i)
		{
			const float Side = (i % 2 == 0) ? -1.f : 1.f;
			const float Along = 24.f + (DistM * 0.85f) * ((float)i / (float)FMath::Max(1, NumTrees - 1));
			const float Lat = Side * (24.f + Rng.FRandRange(0.f, 14.f));
			const FVector2D P = Tee2 + Fwd2 * Along + Right2 * Lat;
			if (!IsClearOfPlay(Hole, P, 11.f)) continue;
			const float GY = GroundMin(Hole, P, 3.f);
			const float H = Rng.FRandRange(9.5f, 16.5f) * ((Hole.Course == TEXT("giant-garden")) ? 1.35f : 1.0f);
			const FVector BaseU = Hq::ToUnreal(P.X, GY - 0.5f, P.Y);
			TrunkBuf.AddCylinder(BaseU, H * 6.5f, H * 2.8f, H * 55.f, 10);
			FMeshBuf& CB = (i % 2 == 0) ? CanopyABuf : CanopyBBuf;
			const FVector CrownU = BaseU + FVector(0, 0, H * 52.f);
			CB.AddDome(CrownU, H * 36.f, H * 28.f, 12, 5);
			CB.AddDome(CrownU + FVector(H * 16.f, H * 10.f, -H * 6.f), H * 24.f, H * 20.f, 10, 4);
			CB.AddDome(CrownU + FVector(-H * 14.f, -H * 12.f, -H * 4.f), H * 22.f, H * 18.f, 10, 4);

			// Hanging warm storybook lantern on near-tee trees
			if (i < 4)
			{
				const FVector LP = BaseU + FVector(0, 0, H * 30.f) + Hq::ToUnreal(-Right2.X * Side * 2.2f, 0, -Right2.Y * Side * 2.2f) - Hq::ToUnreal(0, 0, 0);
				GlowBuf.AddDome(LP, 42.f, 58.f, 8, 4);
			}
			// Giant fairytale toadstools under Giant Garden / Candy Land / Zombie Garden trees
			if (Hole.Course == TEXT("giant-garden") || Hole.Course == TEXT("candy-land") || Hole.Course == TEXT("zombie-garden"))
			{
				const FVector MP = BaseU + FVector(Rng.FRandRange(-240.f, 240.f), Rng.FRandRange(-240.f, 240.f), 0.f);
				TrunkBuf.AddCylinder(MP, 36.f, 24.f, 130.f, 8);
				ToadBuf.AddDome(MP + FVector(0, 0, 120.f), 115.f, 75.f, 12, 5);
			}
		}

		TrunkBuf.Flush(Owner, Parts, MatBark ? MatBark : LoadMat(TEXT("M_DarkTimber")), true);
		CanopyABuf.Flush(Owner, Parts, FolA ? FolA : MatFolBase, true);
		CanopyBBuf.Flush(Owner, Parts, FolB ? FolB : MatFolBase, true);
		GlowBuf.Flush(Owner, Parts, LantMID ? LantMID : MatLantern, false);
		ToadBuf.Flush(Owner, Parts, MatToad, true);

		// Soft volumetric golden sunbeam shafts across the vista
		if (MatSunbeam)
		{
			FMeshBuf BeamBuf;
			for (int32 b = 0; b < 3; ++b)
			{
				const FVector2D BP = Tee2 + Fwd2 * (42.f + b * 48.f) + Right2 * ((b % 2 == 0 ? -1.f : 1.f) * 20.f);
				const float GY = Hole.HeightAt(BP.X, BP.Y);
				const FVector Bot = Hq::ToUnreal(BP.X, GY + 1.f, BP.Y);
				const FVector Top = Bot + FVector(900.f, -650.f, 2800.f);
				const FVector SideVec(0.f, 240.f, 0.f);
				BeamBuf.AddQuad(Bot - SideVec, Bot + SideVec, Top + SideVec * 1.8f, Top - SideVec * 1.8f);
			}
			BeamBuf.Flush(Owner, Parts, MatSunbeam, false);
		}
	}

	// =========================================================================
	// STYLE 3: REALISTIC (Sommar & Höst) PER-WORLD ARCHITECTURAL & BOTANICAL PASS
	// =========================================================================
	UStaticMeshComponent* SpawnMeshAuto(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, UStaticMesh* Mesh,
	                                    const FVector2D& XZ, float GroundY, float YawDeg, float TargetHeightM,
	                                    float SinkM = 0.25f, float PitchDeg = 0.f, float RollDeg = 0.f, bool bCastShadow = true)
	{
		if (!Mesh) return nullptr;
		const FBox Box = Mesh->GetBoundingBox();
		const float BoxH = FMath::Max(1.0f, (float)(Box.Max.Z - Box.Min.Z));
		const float Scale = (TargetHeightM * 100.f) / BoxH;
		FVector Loc = Hq::ToUnreal(XZ.X, GroundY - SinkM, XZ.Y);
		Loc.Z += (float)(-Box.Min.Z) * Scale;
		UStaticMeshComponent* MC = NewObject<UStaticMeshComponent>(Owner);
		MC->SetupAttachment(Owner->GetRootComponent());
		MC->SetMobility(EComponentMobility::Static);
		MC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		MC->SetCastShadow(bCastShadow);
		MC->SetStaticMesh(Mesh);
		MC->SetWorldLocationAndRotation(Loc, FRotator(PitchDeg, YawDeg, RollDeg));
		MC->SetWorldScale3D(FVector(Scale));
		MC->RegisterComponent();
		Parts.Add(MC);
		return MC;
	}

	USkeletalMeshComponent* SpawnSkeletalAuto(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts, const TCHAR* Path,
	                                          const FVector2D& XZ, float GroundY, float YawDeg, float TargetHeightM, float SinkM = 0.15f)
	{
		USkeletalMesh* Skel = LoadObject<USkeletalMesh>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!Skel) return nullptr;
		const FBoxSphereBounds B = Skel->GetImportedBounds();
		const float BoxH = FMath::Max(1.0f, (float)(B.BoxExtent.Z * 2.0));
		const float Scale = (TargetHeightM * 100.f) / BoxH;
		const float MinZ = (float)(B.Origin.Z - B.BoxExtent.Z);
		FVector Loc = Hq::ToUnreal(XZ.X, GroundY - SinkM, XZ.Y);
		Loc.Z += (-MinZ) * Scale;
		USkeletalMeshComponent* SC = NewObject<USkeletalMeshComponent>(Owner);
		SC->SetupAttachment(Owner->GetRootComponent());
		SC->SetMobility(EComponentMobility::Static);
		SC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		SC->SetCastShadow(true);
		SC->SetSkeletalMesh(Skel);
		SC->SetWorldLocationAndRotation(Loc, FRotator(0.f, YawDeg, 0.f));
		SC->SetWorldScale3D(FVector(Scale));
		SC->RegisterComponent();
		Parts.Add(SC);
		return SC;
	}

	void BuildRealisticTheme(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& Parts,
	                         const FVector2D& Tee2, const FVector2D& Fwd2, const FVector2D& Right2, float DistM, float CourseYaw)
	{
		UMaterialInterface* MatWhite    = LoadMat(TEXT("M_White"));
		UMaterialInterface* MatSlate    = LoadMat(TEXT("M_SlateRoof"));
		UMaterialInterface* MatRed      = LoadMat(TEXT("M_RedPaint"));
		UMaterialInterface* MatDarkTimb = LoadMat(TEXT("M_DarkTimber"));
		UMaterialInterface* MatRock     = LoadMat(TEXT("M_Rock"));
		UMaterialInterface* MatLantern  = LoadMat(TEXT("M_LanternGlow"));

		UStaticMesh* CliffVolcanic = LoadSM(TEXT("/Game/Megascans/Cliffs/Volcanic_Dolerite_Cliff/volcanic_dolerite_cliff_qegwv_high/StaticMeshes/volcanic_dolerite_cliff_qegwv_high.volcanic_dolerite_cliff_qegwv_high"));
		UStaticMesh* CliffCoastal  = LoadSM(TEXT("/Game/Megascans/Cliffs/Huge_Nordic_Coastal_Cliff/huge_nordic_coastal_cliff_venrdcgga_high/StaticMeshes/huge_nordic_coastal_cliff_venrdcgga_high.huge_nordic_coastal_cliff_venrdcgga_high"));
		UStaticMesh* CliffGranite  = LoadSM(TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"));
		UStaticMesh* CliffBeach    = LoadSM(TEXT("/Game/Megascans/Cliffs/Nordic_Beach_Rock_Formation/nordic_beach_rock_formation_vflrejtfa_high/StaticMeshes/nordic_beach_rock_formation_vflrejtfa_high.nordic_beach_rock_formation_vflrejtfa_high"));

		UStaticMesh* TropFernA     = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_fern_02_fern_02_a.SM_fern_02_fern_02_a"));
		UStaticMesh* TropAnthurA   = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_anthurium_botany_01_a.SM_anthurium_botany_01_a"));
		UStaticMesh* TropCalathea  = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_calathea_orbifolia_01_a.SM_calathea_orbifolia_01_a"));
		UStaticMesh* IslandTree1   = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_island_tree_01.SM_island_tree_01"));
		UStaticMesh* IslandTree2   = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_island_tree_02.SM_island_tree_02"));

		const float SideSign = (Hole.Number % 2 == 0) ? 1.f : -1.f;
		FRandomStream Rng(Hole.Number * 4099 + 29);

		// Camera-aligned sightline vectors for EVERY hole 1-18
		const FVector2D CamFwd(FMath::Sin(Hole.TeeHeading), -FMath::Cos(Hole.TeeHeading));
		const FVector2D CamRight(FMath::Cos(Hole.TeeHeading), FMath::Sin(Hole.TeeHeading));

		// Strict corridor-safe placement: NEVER falls back into the fairway/green/tee corridor!
		auto TryPickClearSpot = [&](float AlongM, float LatM, float ClearM, float ExclM, FVector2D& OutXZ) -> bool
		{
			const float ClampedAlong = FMath::Clamp(AlongM, 18.f, FMath::Max(40.f, DistM + 45.f));
			const float MinTeeDist = (ExclM >= 10.f) ? 38.f : 22.f;
			const FVector2D Desired = Tee2 + CamFwd * ClampedAlong + CamRight * LatM;
			const FVector2D PushDir = (LatM >= 0.f) ? CamRight : -CamRight;
			if (!Hole.FindClearLandmarkSpot(Desired, PushDir, FMath::Max(ClearM, ExclM), OutXZ, 125.f)) return false;
			if (!Hole.IsClearOfPlayable(OutXZ.X, OutXZ.Y, ClearM)) return false;
			// Protect ALL 5 tee boxes (white/yellow/blue/red/orange) + direct launch sightline
			if (FVector2D::Distance(OutXZ, Tee2) < MinTeeDist) return false;
			for (const auto& TB : Hole.Tees)
			{
				if (FVector2D::Distance(OutXZ, FVector2D(TB.Pos.X, TB.Pos.Z)) < MinTeeDist) return false;
			}
			if (ExclM > 0.f) Hole.AddLandmarkExclusion(OutXZ.X, OutXZ.Y, ExclM);
			return true;
		};

		// ---------------------------------------------------------------------
		// 1. CANDY LAND — Fairytale Pastel Castle, Wisteria Arches, Golden Blossom & Candy-Stripe Phlox
		// ---------------------------------------------------------------------
		if (Hole.Course == TEXT("candy-land"))
		{
			UStaticMesh* TowerRound = LoadSM(TEXT("/Game/Fab/Castles/SM_F16_Tower_Round_r400.SM_F16_Tower_Round_r400"));
			UStaticMesh* RoofCone   = LoadSM(TEXT("/Game/Fab/Castles/SM_F16_Roof_Cone_Slate_r470.SM_F16_Roof_Cone_Slate_r470"));
			UStaticMesh* CurtainW   = LoadSM(TEXT("/Game/Fab/Castles/SM_F16_Curtain_Wall_10m.SM_F16_Curtain_Wall_10m"));
			UStaticMesh* Phlox      = LoadSM(TEXT("/Game/Fab/Flowers/Phlox_Candystrip/phlox_candystrip_cluster_glb/StaticMeshes/Phlox_Candy_Stripe.Phlox_Candy_Stripe"));
			UStaticMesh* PergolaFol = LoadSM(TEXT("/Game/Fab/Garden/Wisteria_Pergola/wisteria_pergola_arch/StaticMeshes/Trellis_EndArch_VineWrapped_Foliage_001.Trellis_EndArch_VineWrapped_Foliage_001"));
			UStaticMesh* PergolaPst = LoadSM(TEXT("/Game/Fab/Garden/Wisteria_Pergola/wisteria_pergola_arch/StaticMeshes/Wrapped_Trellis_EndArch_Clean_Posts_001.Wrapped_Trellis_EndArch_Clean_Posts_001"));
			UStaticMesh* YellowMai  = LoadSM(TEXT("/Game/YellowMaiSample/YellowMai_Y015/SM_YellowMai_Y015.SM_YellowMai_Y015"));
			UStaticMesh* PetalCarp  = LoadSM(TEXT("/Game/YellowMaiSample/YellowMai_Y015/Petals/SM_YellowMai_Y015_PetalCarpet_FullBloom.SM_YellowMai_Y015_PetalCarpet_FullBloom"));
			UStaticMesh* Crystal    = LoadSM(TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal"));

			// Hero Fairytale Castle overlooking the fairway flank (real Fab/Castles PBR towers!)
			FVector2D CastP;
			if (TryPickClearSpot(FMath::Min(95.f, DistM * 0.62f), 34.f * SideSign, 16.f, 18.f, CastP))
			{
				const float GY = GroundMin(Hole, CastP, 8.f);
				SpawnMeshAuto(Owner, Parts, TowerRound, CastP, GY, CourseYaw, 18.f, 0.8f);
				SpawnMeshAuto(Owner, Parts, RoofCone, CastP, GY + 16.5f, CourseYaw, 9.5f, 0.2f);
				const FVector2D SideT1 = CastP + CamRight * (7.5f * SideSign) + CamFwd * 5.f;
				const FVector2D SideT2 = CastP - CamFwd * 6.5f + CamRight * (4.f * SideSign);
				SpawnMeshAuto(Owner, Parts, TowerRound, SideT1, GroundMin(Hole, SideT1, 4.f), CourseYaw + 30.f, 13.5f, 0.8f);
				SpawnMeshAuto(Owner, Parts, RoofCone, SideT1, GroundMin(Hole, SideT1, 4.f) + 12.2f, CourseYaw + 30.f, 7.2f, 0.2f);
				SpawnMeshAuto(Owner, Parts, CurtainW, SideT2, GroundMin(Hole, SideT2, 4.f), CourseYaw + 15.f, 9.0f, 0.8f);
			}

			// Opposite flank flowering Wisteria Pergola & Golden Mai blossom grove
			for (int32 a = 0; a < 3; ++a)
			{
				FVector2D AP;
				const float s = (a % 2 == 0) ? -SideSign : SideSign;
				if (TryPickClearSpot(36.f + a * 26.f, s * (22.f + a * 4.f), 11.f, 7.f, AP))
				{
					const float GY = Hole.HeightAt(AP.X, AP.Y);
					SpawnMeshAuto(Owner, Parts, PergolaPst, AP, GY, CourseYaw + 90.f, 6.2f, 0.2f);
					SpawnMeshAuto(Owner, Parts, PergolaFol, AP, GY, CourseYaw + 90.f, 6.5f, 0.2f);
					SpawnMeshAuto(Owner, Parts, Crystal, AP + CamRight * (s * 4.5f), GY, CourseYaw + a * 55.f, 3.8f, 0.15f);
				}
			}

			// Vibrant Candy-Stripe Phlox flowerbeds & golden petal carpets framing BOTH flanks from Tee!
			for (int32 f = 0; f < 18; ++f)
			{
				FVector2D FP;
				const float s = (f % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(20.f + f * 6.5f, s * (16.f + (f % 4) * 4.5f), 8.f, 0.f, FP))
				{
					const float GY = Hole.HeightAt(FP.X, FP.Y);
					SpawnMeshAuto(Owner, Parts, Phlox, FP, GY, Rng.FRandRange(0.f, 360.f), Rng.FRandRange(2.2f, 4.2f), 0.12f, 0.f, 0.f, false);
					// Removed PetalCarp (inflated thin mesh 17x into flat neon yellow sheet across tee!)
				}
			}
			for (int32 t = 0; t < 4; ++t)
			{
				FVector2D TP;
				const float s = (t % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(38.f + t * 28.f, s * (28.f + t * 4.f), 14.f, 8.f, TP))
				{
					SpawnMeshAuto(Owner, Parts, YellowMai, TP, Hole.HeightAt(TP.X, TP.Y), Rng.FRandRange(0.f, 360.f), Rng.FRandRange(9.5f, 13.5f), 0.35f);
				}
			}
		}
		// ---------------------------------------------------------------------
		// 2. GIANT GARDEN — Sunlit Enchanted Botanical Wonderland (ZERO blocking cliffs, ZERO dark tee shadows!)
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("giant-garden"))
		{
			UStaticMesh* Phlox      = LoadSM(TEXT("/Game/Fab/Flowers/Phlox_Candystrip/phlox_candystrip_cluster_glb/StaticMeshes/Phlox_Candy_Stripe.Phlox_Candy_Stripe"));
			UStaticMesh* PergolaFol = LoadSM(TEXT("/Game/Fab/Garden/Wisteria_Pergola/wisteria_pergola_arch/StaticMeshes/Trellis_EndArch_VineWrapped_Foliage_001.Trellis_EndArch_VineWrapped_Foliage_001"));
			UStaticMesh* PergolaPst = LoadSM(TEXT("/Game/Fab/Garden/Wisteria_Pergola/wisteria_pergola_arch/StaticMeshes/Wrapped_Trellis_EndArch_Clean_Posts_001.Wrapped_Trellis_EndArch_Clean_Posts_001"));
			UStaticMesh* PergolaTop = LoadSM(TEXT("/Game/Fab/Garden/Wisteria_Pergola/wisteria_pergola_arch/StaticMeshes/Wrapped_Trellis_EndArch_Clean_CrossWood_001.Wrapped_Trellis_EndArch_Clean_CrossWood_001"));
			UStaticMesh* DruidFlw1  = LoadSM(TEXT("/Game/DRUID_THRONE/MESHES/SM_Flower_01.SM_Flower_01"));
			UStaticMesh* DruidFlw2  = LoadSM(TEXT("/Game/DRUID_THRONE/MESHES/SM_Flower_02.SM_Flower_02"));
			UStaticMesh* YellowMai  = LoadSM(TEXT("/Game/YellowMaiSample/YellowMai_Y015/SM_YellowMai_Y015.SM_YellowMai_Y015"));
			UStaticMesh* MaiCluster = LoadSM(TEXT("/Game/YellowMaiSample/Clusters/SM_MaiCluster_Bloom_L_1_D07.SM_MaiCluster_Bloom_L_1_D07"));

			// Hero Colossal Wisteria Pergola Arches flanking the sunlit fairway (clearly visible on ALL 18 holes!)
			for (int32 a = 0; a < 4; ++a)
			{
				FVector2D AP;
				const float s = (a % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(34.f + a * 26.f, s * (22.f + (a % 2) * 5.f), 12.f, 9.f, AP))
				{
					const float GY = GroundMin(Hole, AP, 4.f);
					const float Yaw = CourseYaw + s * 22.f;
					SpawnMeshAuto(Owner, Parts, PergolaPst, AP, GY, Yaw, 9.5f, 0.35f);
					// Removed PergolaTop (thin crosswood beam inflated 30x into brown cardboard slabs!)
					SpawnMeshAuto(Owner, Parts, PergolaFol, AP, GY, Yaw, 10.2f, 0.35f);
				}
			}

			// Oversized Enchanted Flowers (4m - 8.5m tall!) lining BOTH fairway flanks from Tee!
			for (int32 i = 0; i < 22; ++i)
			{
				FVector2D FP;
				const float s = (i % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(22.f + i * 6.5f, s * (16.f + (i % 4) * 5.5f), 9.f, 3.5f, FP))
				{
					const float GY = Hole.HeightAt(FP.X, FP.Y);
					UStaticMesh* FM = (i % 3 == 0) ? Phlox : ((i % 3 == 1) ? DruidFlw1 : DruidFlw2);
					if (!FM) FM = Phlox;
					SpawnMeshAuto(Owner, Parts, FM, FP, GY, Rng.FRandRange(0.f, 360.f), Rng.FRandRange(4.2f, 7.8f), 0.2f);
				}
			}

			// Truly GIANT whimsical garden landmarks at forest edge (off the playing line): colossal spotted toadstools & giant watering can!
			{
				UMaterialInterface* MRedCap   = MakeTintedMat(Owner, MatRed,   TEXT("Color"), FLinearColor(0.86f, 0.14f, 0.12f));
				UMaterialInterface* MCreamSt  = MakeTintedMat(Owner, MatWhite, TEXT("Color"), FLinearColor(0.95f, 0.90f, 0.78f));
				UMaterialInterface* MCanSage  = MakeTintedMat(Owner, MatWhite, TEXT("Color"), FLinearColor(0.32f, 0.62f, 0.48f));
				UMaterialInterface* MBrass    = MakeTintedMat(Owner, MatWhite, TEXT("Color"), FLinearColor(0.88f, 0.72f, 0.28f));
				for (int32 m = 0; m < 6; ++m)
				{
					FVector2D MP;
					const float ms = (m % 2 == 0) ? -1.f : 1.f;
					if (TryPickClearSpot(32.f + m * 24.f, ms * (26.f + (m % 3) * 6.f), 14.f, 6.f, MP))
					{
						const float GY = GroundMin(Hole, MP, 3.f);
						const float MH = 9.5f + (m % 3) * 2.4f;
						const FVector BaseU = Hq::ToUnreal(MP.X, GY - 0.6f, MP.Y);
						FMeshBuf StemB, CapB, SpotB;
						StemB.AddCylinder(BaseU, MH * 22.f, MH * 16.f, MH * 74.f, 12);
						CapB.AddDome(BaseU + FVector(0, 0, MH * 68.f), MH * 54.f, MH * 36.f, 14, 6);
						for (int32 sp = 0; sp < 6; ++sp)
						{
							const float sa = sp * 1.047f + m;
							SpotB.AddDome(BaseU + FVector(FMath::Cos(sa) * MH * 34.f, FMath::Sin(sa) * MH * 34.f, MH * 86.f), MH * 9.f, MH * 6.f, 8, 4);
						}
						StemB.Flush(Owner, Parts, MCreamSt, true);
						CapB.Flush(Owner, Parts, MRedCap, true);
						SpotB.Flush(Owner, Parts, MCreamSt, false);
					}
				}
				// Giant 13m Vintage Watering Can resting on the sunlit flank!
				FVector2D WP;
				if (TryPickClearSpot(72.f, 34.f * SideSign, 16.f, 10.f, WP))
				{
					const float GY = GroundMin(Hole, WP, 5.f);
					const FVector BaseU = Hq::ToUnreal(WP.X, GY - 0.5f, WP.Y);
					FMeshBuf CanB, BrassB;
					CanB.AddCylinder(BaseU, 420.f, 380.f, 920.f, 16);
					CanB.AddCylinder(BaseU + FVector(320.f, 0.f, 440.f), 110.f, 65.f, 680.f, 10);
					BrassB.AddCylinder(BaseU + FVector(520.f, 0.f, 1020.f), 160.f, 210.f, 140.f, 12);
					CanB.Flush(Owner, Parts, MCanSage, true);
					BrassB.Flush(Owner, Parts, MBrass, true);
				}
			}
			// Giant tropical ferns & golden flowering Mai trees in outer botanical borders
			for (int32 i = 0; i < 14; ++i)
			{
				FVector2D PP;
				const float s = (i % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(26.f + i * 9.f, s * (24.f + (i % 3) * 7.f), 11.f, 4.f, PP))
				{
					const float GY = Hole.HeightAt(PP.X, PP.Y);
					UStaticMesh* Plant = (i % 4 == 0 && YellowMai) ? YellowMai : ((i % 4 == 1 && MaiCluster) ? MaiCluster : ((i % 2 == 0) ? TropFernA : TropCalathea));
					const float H = (Plant == YellowMai) ? Rng.FRandRange(11.f, 15.f) : Rng.FRandRange(4.8f, 8.2f);
					SpawnMeshAuto(Owner, Parts, Plant, PP, GY, Rng.FRandRange(0.f, 360.f), H, 0.25f);
				}
			}
		}
		// ---------------------------------------------------------------------
		// 3. HORSE GOLF — Swedish Equestrian Estate: Real Horses, White Paddocks, Show Jumps & Falun-Red Stable
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("horse-golf"))
		{
			UStaticMesh* HorseBlk  = LoadSM(TEXT("/Game/Fab/Horses/Black_Spotted/a_black_spotted_horse/StaticMeshes/a_black_spotted_horse.a_black_spotted_horse"));
			UStaticMesh* HorseWht  = LoadSM(TEXT("/Game/Fab/Horses/White_Spotted/a_white_spotted_horse/StaticMeshes/a_white_spotted_horse.a_white_spotted_horse"));
			UStaticMesh* HorseStat = LoadSM(TEXT("/Game/Fab/Horses/Bronze_Statue/bronze_horse_statue/StaticMeshes/defaultMaterial.defaultMaterial"));
			UStaticMesh* Fence3m   = LoadSM(TEXT("/Game/PK_Equestrian/Meshes/PaddockSand/SM_Paddock_Fence_Panel_3m.SM_Paddock_Fence_Panel_3m"));
			UStaticMesh* FencePost = LoadSM(TEXT("/Game/PK_Equestrian/Meshes/PaddockSand/SM_Paddock_Post_01.SM_Paddock_Post_01"));
			UStaticMesh* JumpStd   = LoadSM(TEXT("/Game/PK_Equestrian/Meshes/JumpVertical/SM_Jump_Standard_01.SM_Jump_Standard_01"));
			UStaticMesh* JumpPole  = LoadSM(TEXT("/Game/PK_Equestrian/Meshes/JumpVertical/SM_Jump_Pole_3m_01.SM_Jump_Pole_3m_01"));
			UStaticMesh* Obs1      = LoadSM(TEXT("/Game/Fab/Horses/Obstacle_Set/horse_riding_obstacles_box_1_to_10_wooden_fence/StaticMeshes/No_1_Box_No_1_Box_mat_0.No_1_Box_No_1_Box_mat_0"));
			UStaticMesh* Obs2      = LoadSM(TEXT("/Game/Fab/Horses/Obstacle_Set/horse_riding_obstacles_box_1_to_10_wooden_fence/StaticMeshes/No_2_Box_No_2_Box_mat_0.No_2_Box_No_2_Box_mat_0"));
			UStaticMesh* Obs3      = LoadSM(TEXT("/Game/Fab/Horses/Obstacle_Set/horse_riding_obstacles_box_1_to_10_wooden_fence/StaticMeshes/No_3_Box_No_3_Box_mat_0.No_3_Box_No_3_Box_mat_0"));

			// Real white equestrian paddock fence runs lining BOTH fairway flanks visible from Tee!
			for (int32 side = 0; side < 2; ++side)
			{
				const float s = (side == 0) ? -1.f : 1.f;
				for (int32 seg = 0; seg < 10; ++seg)
				{
					FVector2D FP;
					if (TryPickClearSpot(22.f + seg * 7.5f, s * 17.5f, 8.f, 0.f, FP))
					{
						const float GY = Hole.HeightAt(FP.X, FP.Y);
						SpawnMeshAuto(Owner, Parts, Fence3m, FP, GY, CourseYaw + 90.f, 1.85f, 0.08f);
						if (seg % 2 == 0) SpawnMeshAuto(Owner, Parts, FencePost, FP, GY, CourseYaw, 1.95f, 0.08f);
					}
				}
			}

			// Real grazing horses & bronze equestrian statue prominently visible in the paddocks from Tee!
			for (int32 h = 0; h < 6; ++h)
			{
				FVector2D HP;
				const float s = (h % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(28.f + h * 15.f, s * (23.f + (h % 3) * 4.5f), 11.f, 5.f, HP))
				{
					const float GY = Hole.HeightAt(HP.X, HP.Y);
					UStaticMesh* HM = (h % 2 == 0) ? HorseWht : HorseBlk;
					if (!HM) HM = HorseWht ? HorseWht : HorseBlk;
					SpawnMeshAuto(Owner, Parts, HM, HP, GY, CourseYaw + Rng.FRandRange(-80.f, 80.f), Rng.FRandRange(2.4f, 2.9f), 0.05f);
				}
			}
			FVector2D StatP;
			if (HorseStat && TryPickClearSpot(32.f, 18.f * SideSign, 9.f, 5.f, StatP))
			{
				SpawnMeshAuto(Owner, Parts, HorseStat, StatP, Hole.HeightAt(StatP.X, StatP.Y), CourseYaw - 90.f * SideSign, 4.5f, 0.05f);
			}

			// Show-jumping arena obstacles on the opposite flank
			UStaticMesh* ObsArr[3] = { Obs1, Obs2, Obs3 };
			for (int32 j = 0; j < 4; ++j)
			{
				FVector2D JP;
				const float s = (j % 2 == 0) ? -SideSign : SideSign;
				if (TryPickClearSpot(38.f + j * 18.f, s * (24.f + j * 3.f), 11.f, 5.f, JP))
				{
					const float GY = Hole.HeightAt(JP.X, JP.Y);
					if (ObsArr[j % 3]) SpawnMeshAuto(Owner, Parts, ObsArr[j % 3], JP, GY, CourseYaw + 20.f * s, 2.1f, 0.05f);
					if (JumpStd && JumpPole)
					{
						SpawnMeshAuto(Owner, Parts, JumpStd, JP + CamRight * (s * 3.2f), GY, CourseYaw, 2.2f, 0.05f);
						SpawnMeshAuto(Owner, Parts, JumpPole, JP + CamRight * (s * 3.2f), GY + 1.1f, CourseYaw + 90.f, 0.22f, 0.0f);
					}
				}
			}

			// Cleanly grounded Falun-red Swedish Stable on the outer flank (above terrain, never buried!)
			FVector2D BarnP;
			if (TryPickClearSpot(72.f, -32.f * SideSign, 16.f, 18.f, BarnP))
			{
				const float GY = Hole.HeightAt(BarnP.X, BarnP.Y);
				const FVector BaseU = Hq::ToUnreal(BarnP.X, GY, BarnP.Y);
				const FRotator Rot(0.f, CourseYaw + 18.f * SideSign, 0.f);
				FMeshBuf RedB, WhiteB, SlateB;
				RedB.AddBox(BaseU + FVector(0, 0, 290.f), FVector(880.f, 460.f, 300.f), Rot);
				SlateB.AddGabledRoof(BaseU + FVector(0, 0, 580.f), 940.f, 520.f, 320.f, Rot);
				WhiteB.AddBox(BaseU + FVector(0, 0, 290.f) + Rot.RotateVector(FVector(885.f, 465.f, 0)), FVector(22.f, 22.f, 300.f), Rot);
				WhiteB.AddBox(BaseU + FVector(0, 0, 290.f) + Rot.RotateVector(FVector(885.f, -465.f, 0)), FVector(22.f, 22.f, 300.f), Rot);
				RedB.Flush(Owner, Parts, MatRed, true);
				WhiteB.Flush(Owner, Parts, MatWhite, true);
				SlateB.Flush(Owner, Parts, MatSlate, true);
			}
		}
		// ---------------------------------------------------------------------
		// 4. ROBOT GOLF — AAA Sci-Fi Robotics Complex: Giant R-21 Sentinels, StarSparrow Drones & Sci-Fi Towers
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("robot-golf"))
		{
			UStaticMesh* Facade1 = LoadSM(TEXT("/Game/Fab/Space/Scifi_Buildings/sci_fi_buildings_modular_background/StaticMeshes/building_facade1_Buildings_Background_Basecolor_0.building_facade1_Buildings_Background_Basecolor_0"));
			UStaticMesh* Facade4 = LoadSM(TEXT("/Game/Fab/Space/Scifi_Buildings/sci_fi_buildings_modular_background/StaticMeshes/building_facade4_Buildings_Background_Basecolor_0.building_facade4_Buildings_Background_Basecolor_0"));
			UStaticMesh* Facade7 = LoadSM(TEXT("/Game/Fab/Space/Scifi_Buildings/sci_fi_buildings_modular_background/StaticMeshes/building_facade7_Buildings_Background_Basecolor_0.building_facade7_Buildings_Background_Basecolor_0"));
			UStaticMesh* EnergyC = LoadSM(TEXT("/Game/StarterBundle/ModularScifiHallways/Meshes/SM_EnergyCore_A.SM_EnergyCore_A"));
			UStaticMesh* CrateA  = LoadSM(TEXT("/Game/StarterBundle/ModularScifiHallways/Meshes/SM_Crate_A.SM_Crate_A"));
			UStaticMesh* Drone1  = LoadSM(TEXT("/Game/StarSparrow/Meshes/Examples/SM_StarSparrow02.SM_StarSparrow02"));
			UStaticMesh* Drone2  = LoadSM(TEXT("/Game/StarSparrow/Meshes/Examples/SM_StarSparrow05.SM_StarSparrow05"));
			UStaticMesh* Facades[3] = { Facade1, Facade4, Facade7 };

			// Giant Hero R-21 Sentinel Robots flanking the fairway (unmistakable silhouette on ALL 18 holes!)
			for (int32 r = 0; r < 4; ++r)
			{
				FVector2D RP;
				const float s = (r % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(34.f + r * 24.f, s * (21.f + (r % 2) * 5.f), 11.f, 8.f, RP))
				{
					const float GY = Hole.HeightAt(RP.X, RP.Y);
					const float Yaw = CourseYaw + (s < 0.f ? 55.f : -55.f);
					SpawnSkeletalAuto(Owner, Parts, TEXT("/Game/Robot_scout_R_21/Mesh/SK_Robot_scout_R21.SK_Robot_scout_R21"), RP, GY, Yaw, Rng.FRandRange(8.5f, 12.5f), 0.1f);
					if (EnergyC) SpawnMeshAuto(Owner, Parts, EnergyC, RP + CamRight * (s * 4.5f), GY, Yaw, 4.2f, 0.1f);
					if (CrateA)  SpawnMeshAuto(Owner, Parts, CrateA,  RP - CamFwd * 4.5f, GY, Yaw + 25.f, 2.2f, 0.1f);
				}
			}

			// Dark-metallic Sci-Fi Robotics Towers (real PBR Fab/Space facades — ZERO white primitive boxes!)
			for (int32 b = 0; b < 6; ++b)
			{
				FVector2D BP;
				const float s = (b % 2 == 0) ? 1.f : -1.f;
				if (b < 0 && TryPickClearSpot(96.f + b * 32.f, s * (58.f + (b % 3) * 12.f), 20.f, 16.f, BP))
				{
					const float GY = GroundMin(Hole, BP, 6.f);
					SpawnMeshAuto(Owner, Parts, Facades[b % 3], BP, GY, CourseYaw + (s > 0.f ? -90.f : 90.f), Rng.FRandRange(20.f, 32.f), 1.0f, 0.f, 0.f, false);
				}
			}

			// Hovering StarSparrow Patrol Drones above the flanks
			for (int32 d = 0; d < 3; ++d)
			{
				FVector2D DP;
				const float s = (d % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(58.f + d * 32.f, s * (26.f + d * 5.f), 12.f, 0.f, DP))
				{
					const float GY = Hole.HeightAt(DP.X, DP.Y) + 14.f + d * 5.f;
					SpawnMeshAuto(Owner, Parts, (d % 2 == 0) ? Drone1 : Drone2, DP, GY, CourseYaw + s * 35.f, 4.8f, 0.f, -8.f, s * 14.f, false);
				}
			}
		}
		// ---------------------------------------------------------------------
		// 5. SPACE HOP — Starport & Alien Crystal Frontier (Real StarSparrow Fleet, Sci-Fi Towers, Glowing Crystals!)
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("space-hop"))
		{
			UStaticMesh* Ship1   = LoadSM(TEXT("/Game/StarSparrow/Meshes/Examples/SM_StarSparrow01.SM_StarSparrow01"));
			UStaticMesh* Ship3   = LoadSM(TEXT("/Game/StarSparrow/Meshes/Examples/SM_StarSparrow03.SM_StarSparrow03"));
			UStaticMesh* Ship7   = LoadSM(TEXT("/Game/StarSparrow/Meshes/Examples/SM_StarSparrow07.SM_StarSparrow07"));
			UStaticMesh* Ship10  = LoadSM(TEXT("/Game/StarSparrow/Meshes/Examples/SM_StarSparrow10.SM_StarSparrow10"));
			UStaticMesh* Facade2 = LoadSM(TEXT("/Game/Fab/Space/Scifi_Buildings/sci_fi_buildings_modular_background/StaticMeshes/building_facade2_Buildings_Background_Basecolor_0.building_facade2_Buildings_Background_Basecolor_0"));
			UStaticMesh* Facade6 = LoadSM(TEXT("/Game/Fab/Space/Scifi_Buildings/sci_fi_buildings_modular_background/StaticMeshes/building_facade6_Buildings_Background_Basecolor_0.building_facade6_Buildings_Background_Basecolor_0"));
			UStaticMesh* Facade9 = LoadSM(TEXT("/Game/Fab/Space/Scifi_Buildings/sci_fi_buildings_modular_background/StaticMeshes/building_facade9_Buildings_Background_Basecolor_0.building_facade9_Buildings_Background_Basecolor_0"));
			UStaticMesh* EnergyC = LoadSM(TEXT("/Game/StarterBundle/ModularScifiHallways/Meshes/SM_EnergyCore_A.SM_EnergyCore_A"));
			UStaticMesh* Crystal = LoadSM(TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal"));
			UStaticMesh* Ships[4]   = { Ship1, Ship3, Ship7, Ship10 };
			UStaticMesh* Facades[3] = { Facade2, Facade6, Facade9 };

			// Parked & Soaring StarSparrow Starships prominently visible from Tee on ALL 18 holes!
			for (int32 i = 0; i < 5; ++i)
			{
				FVector2D SP;
				const float s = (i % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(36.f + i * 24.f, s * (23.f + (i % 2) * 7.f), 12.f, 8.f, SP))
				{
					const float GY = Hole.HeightAt(SP.X, SP.Y);
					const bool bFlying = (i >= 2);
					const float YPos = bFlying ? (GY + 12.f + (i - 2) * 7.f) : (GY + 0.6f);
					SpawnMeshAuto(Owner, Parts, Ships[i % 4], SP, YPos, CourseYaw + s * (bFlying ? 25.f : -45.f),
					              bFlying ? 6.5f : 5.5f, 0.f, bFlying ? 12.f : 0.f, bFlying ? (s * 18.f) : 0.f, !bFlying);
				}
			}

			// Monumental Sci-Fi Starport Towers & Energy Cores framing the horizon (ZERO white primitive boxes!)
			for (int32 b = 0; b < 8; ++b)
			{
				FVector2D BP;
				const float s = (b % 2 == 0) ? -1.f : 1.f;
				if (b < 0 && TryPickClearSpot(96.f + b * 30.f, s * (58.f + (b % 3) * 12.f), 20.f, 14.f, BP))
				{
					const float GY = GroundMin(Hole, BP, 6.f);
					SpawnMeshAuto(Owner, Parts, Facades[b % 3], BP, GY, CourseYaw + (s > 0.f ? -90.f : 90.f), Rng.FRandRange(22.f, 38.f), 1.2f, 0.f, 0.f, false);
					if (EnergyC && b < 4)
						SpawnMeshAuto(Owner, Parts, EnergyC, BP - CamRight * (s * 8.f), GY, CourseYaw, 6.5f, 0.2f);
				}
			}

			// Prominent Glowing Alien Crystal Spires & Starport Energy Cores framing both flanks from Tee 1!
			for (int32 c = 0; c < 16; ++c)
			{
				FVector2D CP;
				const float s = (c % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(18.f + c * 16.f, s * (17.f + (c % 3) * 7.f), 8.f, 4.f, CP))
				{
					const float GY = Hole.HeightAt(CP.X, CP.Y);
					SpawnMeshAuto(Owner, Parts, Crystal, CP, GY, Rng.FRandRange(0.f, 360.f), Rng.FRandRange(7.5f, 15.5f), 0.4f, Rng.FRandRange(-10.f, 10.f), Rng.FRandRange(-10.f, 10.f));
					if (EnergyC && c < 6 && (c % 2 == 0))
						SpawnMeshAuto(Owner, Parts, EnergyC, CP + CamRight * (s * 6.f), GY, CourseYaw, 9.5f, 0.3f);
				}
			}
		}
		// ---------------------------------------------------------------------
		// 6. ZOMBIE GARDEN — Gothic Haunted Abbey Ruins, Cursed Druid Throne, Scarecrows & Pumpkins!
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("zombie-garden"))
		{
			UStaticMesh* Ruin1     = Hole.Season.Active ? LoadSM(TEXT("/Game/Fab/Castles/Medieval_Gatehouse/SM_F16_Gatehouse_Block/StaticMeshes/SM_F16_Gatehouse_Block.SM_F16_Gatehouse_Block")) : LoadSM(TEXT("/Game/Maridalen/Meshes/Ruins/SM_ChuchModule_01.SM_ChuchModule_01"));
			UStaticMesh* Ruin2     = Hole.Season.Active ? LoadSM(TEXT("/Game/Fab/Castles/Medieval_Wall_10m/SM_F16_Curtain_Wall_10m/StaticMeshes/SM_F16_Curtain_Wall_10m.SM_F16_Curtain_Wall_10m")) : LoadSM(TEXT("/Game/Maridalen/Meshes/Ruins/SM_ChurchModule_02.SM_ChurchModule_02"));
			UStaticMesh* RuinSlabs = LoadSM(TEXT("/Game/Maridalen/Meshes/Ruins/SM_MargaretakirkenSlabs.SM_MargaretakirkenSlabs"));
			UStaticMesh* StoneArch = LoadSM(TEXT("/Game/Fab/Ruins/Stone_Archway/medieval_village_stone_archway/StaticMeshes/Model_material0_0.Model_material0_0"));
			UStaticMesh* DruidBase = LoadSM(TEXT("/Game/DRUID_THRONE/MESHES/SM_Druidic_Throne_Base.SM_Druidic_Throne_Base"));
			UStaticMesh* DruidS1   = LoadSM(TEXT("/Game/DRUID_THRONE/MESHES/SM_Druidic_Throne_Sample_01.SM_Druidic_Throne_Sample_01"));
			UStaticMesh* Scarecrow = LoadSM(TEXT("/Game/Fab/Halloween/Scarecrow/scarecrow/StaticMeshes/Plane_005_Scarecrow_0.Plane_005_Scarecrow_0"));
			UStaticMesh* Pumpkin   = LoadSM(TEXT("/Game/Fab/Halloween/Pumpkin_Scan/pumpkin_tgmkaehpa_raw/StaticMeshes/pumpkin_tgmkaehpa_raw.pumpkin_tgmkaehpa_raw"));
			UStaticMesh* Crystal   = LoadSM(TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal"));

			// Hero Gothic Ruined Abbey on right/left flank (immediately visible from Tee!)
			FVector2D AbbeyP;
			if (TryPickClearSpot(64.f, 26.f * SideSign, 14.f, 16.f, AbbeyP))
			{
				const float GY = GroundMin(Hole, AbbeyP, 6.f);
				SpawnMeshAuto(Owner, Parts, Ruin1, AbbeyP, GY, CourseYaw + 20.f * SideSign, 14.5f, 0.6f);
				SpawnMeshAuto(Owner, Parts, Ruin2, AbbeyP + CamFwd * 12.f + CamRight * (5.f * SideSign), GY, CourseYaw - 15.f * SideSign, 12.5f, 0.6f);
				if (RuinSlabs) SpawnMeshAuto(Owner, Parts, RuinSlabs, AbbeyP - CamFwd * 8.f, GY, CourseYaw, 2.2f, 0.2f);
			}

			// Cursed Druid Throne Altar on opposite flank!
			FVector2D ThroneP;
			if (TryPickClearSpot(46.f, -24.f * SideSign, 12.f, 12.f, ThroneP))
			{
				const float GY = GroundMin(Hole, ThroneP, 5.f);
				SpawnMeshAuto(Owner, Parts, DruidBase, ThroneP, GY, CourseYaw + 90.f * SideSign, 8.5f, 0.4f);
				if (DruidS1) SpawnMeshAuto(Owner, Parts, DruidS1, ThroneP + CamFwd * 5.f, GY, CourseYaw, 6.5f, 0.3f);
				if (Crystal) SpawnMeshAuto(Owner, Parts, Crystal, ThroneP - CamRight * (4.f * SideSign), GY, CourseYaw, 4.8f, 0.2f);
			}

			// Mossy Gothic Stone Archways & Scarecrows flanking the tee approach
			for (int32 i = 0; i < 4; ++i)
			{
				FVector2D AP;
				const float s = (i % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(30.f + i * 22.f, s * (19.f + (i % 2) * 5.f), 10.f, 6.f, AP))
				{
					const float GY = Hole.HeightAt(AP.X, AP.Y);
					SpawnMeshAuto(Owner, Parts, StoneArch, AP, GY, CourseYaw + s * 25.f, 6.5f, 0.3f);
					if (Scarecrow) SpawnMeshAuto(Owner, Parts, Scarecrow, AP - CamFwd * 4.5f, GY, CourseYaw + s * 40.f, 3.4f, 0.1f);
				}
			}

			// Oversized Halloween Pumpkin Patches lining BOTH fairway flanks from Tee!
			for (int32 p = 0; p < 14; ++p)
			{
				FVector2D PP;
				const float s = (p % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(20.f + p * 7.5f, s * (15.f + (p % 3) * 4.f), 7.f, 0.f, PP))
				{
					const float GY = Hole.HeightAt(PP.X, PP.Y);
					if (p % 3 == 0)
						SpawnSkeletalAuto(Owner, Parts, TEXT("/Game/HalloweenPumpkin/Mesh/SK_Pumpkin.SK_Pumpkin"), PP, GY, Rng.FRandRange(0.f, 360.f), Rng.FRandRange(1.6f, 2.6f), 0.05f);
					else
						SpawnMeshAuto(Owner, Parts, Pumpkin, PP, GY, Rng.FRandRange(0.f, 360.f), Rng.FRandRange(1.4f, 2.5f), 0.08f);
				}
			}
		}
		// ---------------------------------------------------------------------
		// 7. DINO SAFARI — Towering Prehistoric Dinosaurs (T-Rex, Spinosaurus, Argentinosaurus) & Palms!
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("dino-safari"))
		{
			UStaticMesh* TRex   = LoadSM(TEXT("/Game/Fab/Dinosaurs/TRex/SM_trex_highpoly.SM_trex_highpoly"));
			UStaticMesh* Spino  = LoadSM(TEXT("/Game/Fab/Dinosaurs/Spinosaurus/SM_spinosaur.SM_spinosaur"));
			UStaticMesh* Argen  = LoadSM(TEXT("/Game/Fab/Dinosaurs/Argentinosaurus/Argentinosaurus.Argentinosaurus"));
			UStaticMesh* Plesio = LoadSM(TEXT("/Game/Fab/Dinosaurs/Plesiosaurus/SM_plesiosaurus_highpoly.SM_plesiosaurus_highpoly"));
			UStaticMesh* JScan  = LoadSM(TEXT("/Game/Fab/Dinosaurs/Jurassic_Scan/dino/StaticMeshes/dino.dino"));
			UStaticMesh* FanPlm = LoadSM(TEXT("/Game/Fab/Palms/Chinese_Fan_Palm/ud4geejja_tier_1/StaticMeshes/SM_ud4geejja_VarA.SM_ud4geejja_VarA"));

			// Hero Towering Argentinosaurus on one flank (18m tall — unmistakable from Tee on ALL 18 holes!)
			FVector2D ArgP;
			if (Argen && TryPickClearSpot(76.f, 28.f * SideSign, 14.f, 14.f, ArgP))
			{
				SpawnMeshAuto(Owner, Parts, Argen, ArgP, GroundMin(Hole, ArgP, 5.f), CourseYaw - 75.f * SideSign, 18.5f, 0.35f);
			}
			// Hero T-Rex on the opposite closer flank (11m tall, facing across the fairway!)
			FVector2D TRexP;
			if (TRex && TryPickClearSpot(44.f, -22.f * SideSign, 12.f, 11.f, TRexP))
			{
				SpawnMeshAuto(Owner, Parts, TRex, TRexP, GroundMin(Hole, TRexP, 4.f), CourseYaw + 70.f * SideSign, 11.5f, 0.25f);
			}
			// Hero Spinosaurus & Jurassic Dino further downrange
			FVector2D SpinoP;
			if (Spino && TryPickClearSpot(108.f, -28.f * SideSign, 14.f, 12.f, SpinoP))
			{
				SpawnMeshAuto(Owner, Parts, Spino, SpinoP, GroundMin(Hole, SpinoP, 4.f), CourseYaw + 85.f * SideSign, 11.0f, 0.25f);
			}
			FVector2D ScanP;
			if (JScan && TryPickClearSpot(54.f, 24.f * SideSign, 11.f, 8.f, ScanP))
			{
				SpawnMeshAuto(Owner, Parts, JScan, ScanP, Hole.HeightAt(ScanP.X, ScanP.Y), CourseYaw - 60.f * SideSign, 7.5f, 0.2f);
			}
			if (Plesio && TryPickClearSpot(92.f, 34.f * SideSign, 12.f, 8.f, ScanP))
			{
				SpawnMeshAuto(Owner, Parts, Plesio, ScanP, Hole.HeightAt(ScanP.X, ScanP.Y), CourseYaw - 45.f * SideSign, 7.0f, 0.2f);
			}

			// Dense prehistoric Fan Palms, Island Jungle Trees & Giant Ferns flanking both sides
			for (int32 i = 0; i < 16; ++i)
			{
				FVector2D FP;
				const float s = (i % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(24.f + i * 9.f, s * (20.f + (i % 3) * 6.5f), 10.f, 4.f, FP))
				{
					const float GY = Hole.HeightAt(FP.X, FP.Y);
					UStaticMesh* PM = (i % 3 == 0 && FanPlm) ? FanPlm : ((i % 3 == 1) ? TropFernA : IslandTree1);
					const float H = (PM == IslandTree1) ? Rng.FRandRange(11.f, 15.f) : Rng.FRandRange(4.8f, 8.2f);
					SpawnMeshAuto(Owner, Parts, PM, FP, GY, Rng.FRandRange(0.f, 360.f), H, 0.25f);
				}
			}

			// Peripheral volcanic canyon walls STRICTLY outside the playable valley (>58m lateral!)
			for (int32 i = 0; i < 6; ++i)
			{
				FVector2D CP;
				const float s = (i % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(65.f + i * 28.f, s * (62.f + (i % 2) * 14.f), 26.f, 18.f, CP))
				{
					SpawnMeshAuto(Owner, Parts, CliffVolcanic, CP, GroundMin(Hole, CP, 9.f), CourseYaw + i * 55.f, Rng.FRandRange(22.f, 32.f), 2.5f);
				}
			}
		}
		// ---------------------------------------------------------------------
		// 8. PIRATE ISLAND — Smugglers Cove Galleon, Coastal Stone Fort, Cannons, Lighthouse & Tropical Palms!
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("pirate-island"))
		{
			UStaticMesh* ShipHull  = LoadSM(TEXT("/Game/Smugglers_cove/meshes/ships/SM_dutch_ship_large_01_hull.SM_dutch_ship_large_01_hull"));
			UStaticMesh* ShipSails = LoadSM(TEXT("/Game/Smugglers_cove/meshes/ships/SM_dutch_ship_large_01_sails.SM_dutch_ship_large_01_sails"));
			UStaticMesh* FortTower = LoadSM(TEXT("/Game/Smugglers_cove/meshes/structures/SM_fort_01_tower_round.SM_fort_01_tower_round"));
			UStaticMesh* FortWall  = LoadSM(TEXT("/Game/Smugglers_cove/meshes/structures/SM_fort_01_wall_thick_corner_01.SM_fort_01_wall_thick_corner_01"));
			UStaticMesh* Cannon    = LoadSM(TEXT("/Game/Fab/Pirate/Cannon_Wood_02/historic_medieval_weapon_cannon_wood_02_xjwmeenr_raw/StaticMeshes/historic_medieval_weapon_cannon_wood_02_xjwmeenr_raw.historic_medieval_weapon_cannon_wood_02_xjwmeenr_raw"));

			// Full Smugglers Cove Pirate Galleon anchored on the cove flank!
			FVector2D ShipP;
			if (ShipHull && TryPickClearSpot(74.f, -34.f * SideSign, 16.f, 16.f, ShipP))
			{
				const float GY = FMath::Min(Hole.WaterLevel - 0.5f, Hole.HeightAt(ShipP.X, ShipP.Y));
				const float SYaw = CourseYaw + 42.f * SideSign;
				SpawnMeshAuto(Owner, Parts, ShipHull, ShipP, GY, SYaw, 16.f, 0.8f);
				if (ShipSails) SpawnMeshAuto(Owner, Parts, ShipSails, ShipP, GY + 3.2f, SYaw, 16.f, 0.f);
			}

			// Coastal Stone Pirate Fort + Cannons on the opposite headland
			FVector2D FortP;
			if (TryPickClearSpot(62.f, 32.f * SideSign, 15.f, 15.f, FortP))
			{
				const float GY = GroundMin(Hole, FortP, 6.f);
				SpawnMeshAuto(Owner, Parts, FortTower, FortP, GY, CourseYaw, 14.5f, 0.8f);
				if (FortWall) SpawnMeshAuto(Owner, Parts, FortWall, FortP + CamFwd * 8.f, GY, CourseYaw + 30.f, 9.5f, 0.8f);
				if (Cannon)
				{
					SpawnMeshAuto(Owner, Parts, Cannon, FortP - CamRight * (5.f * SideSign), GY + 0.5f, CourseYaw - 85.f * SideSign, 2.2f, 0.05f);
					SpawnMeshAuto(Owner, Parts, Cannon, FortP - CamRight * (5.f * SideSign) + CamFwd * 4.5f, GY + 0.5f, CourseYaw - 75.f * SideSign, 2.2f, 0.05f);
				}
			}

			// Classic red-and-white Coastal Lighthouse on the far headland
			FVector2D LhP;
			if (TryPickClearSpot(108.f, 38.f * SideSign, 16.f, 14.f, LhP))
			{
				const float GY = GroundMin(Hole, LhP, 6.f);
				const FVector BaseU = Hq::ToUnreal(LhP.X, GY - 1.2f, LhP.Y);
				FMeshBuf RockB, WhiteB, RedB, GlowB;
				RockB.AddCylinder(BaseU, 520.f, 440.f, 380.f, 14);
				WhiteB.AddCylinder(BaseU + FVector(0, 0, 370.f), 380.f, 290.f, 960.f, 14);
				RedB.AddCylinder(BaseU + FVector(0, 0, 740.f), 348.f, 326.f, 230.f, 14);
				GlowB.AddCylinder(BaseU + FVector(0, 0, 1320.f), 230.f, 230.f, 260.f, 12);
				RedB.AddDome(BaseU + FVector(0, 0, 1570.f), 290.f, 250.f, 12, 5);
				RockB.Flush(Owner, Parts, MatRock, true);
				WhiteB.Flush(Owner, Parts, MatWhite, true);
				RedB.Flush(Owner, Parts, MatRed, true);
				GlowB.Flush(Owner, Parts, MakeTintedMat(Owner, MatLantern, TEXT("EmissiveColor"), FLinearColor(1.0f, 0.88f, 0.45f) * 6.5f), false);
			}

			// Dramatic Megascans coastal headlands + tropical palms strictly outside corridor
			for (int32 i = 0; i < 6; ++i)
			{
				FVector2D CP;
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(46.f + i * 20.f, Side * (48.f + (i % 2) * 14.f), 22.f, 14.f, CP))
				{
					SpawnMeshAuto(Owner, Parts, (i % 2 == 0) ? CliffCoastal : CliffBeach, CP, GroundMin(Hole, CP, 8.f), CourseYaw + i * 60.f, Rng.FRandRange(18.f, 26.f), 2.2f);
				}
			}
			for (int32 t = 0; t < 22; ++t)
			{
				FVector2D TP;
				const float Side = (t % 3 == 0) ? -1.f : 1.f;
				if (TryPickClearSpot(18.f + t * 9.5f, Side * (18.f + (t % 4) * 5.5f), 9.f, 4.f, TP))
				{
					SpawnMeshAuto(Owner, Parts, (t % 2 == 0) ? IslandTree1 : IslandTree2, TP, Hole.HeightAt(TP.X, TP.Y), Rng.FRandRange(0.f, 360.f), Rng.FRandRange(15.f, 23.f), 0.45f);
				}
			}
		}

		(void)MatDarkTimb; (void)CliffGranite; (void)TropAnthurA; (void)Fwd2; (void)Right2;
	}
} // namespace

void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& Parts)
{
	if (!Owner || !IsThemedCourse(Hole.Course) || Hole.SurfaceRes <= 0) return;

	const FVector2D Tee2(Hole.Tee.X, Hole.Tee.Z);
	const FVector2D Pin2(Hole.Pin.X, Hole.Pin.Z);
	const float DistM = FMath::Max(80.f, FVector2D::Distance(Tee2, Pin2));
	const FVector2D Fwd2 = (Pin2 - Tee2).GetSafeNormal();
	const FVector2D Right2(-Fwd2.Y, Fwd2.X);
	const float CourseYaw = -FMath::RadiansToDegrees(Hole.TeeHeading);

	if (Hole.bBlock)
	{
		BuildVoxelTheme(Owner, Hole, Parts, Tee2, Fwd2, Right2, DistM, CourseYaw);
	}
	else if (Hole.bCartoon)
	{
		BuildCartoonTheme(Owner, Hole, Parts, Tee2, Fwd2, Right2, DistM, CourseYaw);
	}
	else
	{
		BuildRealisticTheme(Owner, Hole, Parts, Tee2, Fwd2, Right2, DistM, CourseYaw);
	}
}
} // namespace HqThemedWorlds
