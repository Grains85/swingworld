#include "HqThemedWorlds.h"
#include "ProceduralMeshComponent.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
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
			const float Along = 60.f + (float)c * (DistM * 0.14f);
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

		// 3) Theme hero landmark tower / pavilion on elevated scenic ridge beyond the green
		const FVector2D HeroP = Tee2 + Fwd2 * (DistM * 0.72f) + Right2 * ((Hole.Number % 2 == 0 ? -1.f : 1.f) * 44.f);
		const float HeroGY = GroundMin(Hole, HeroP, 8.f);
		for (int32 ix = -2; ix <= 2; ++ix)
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
	void BuildRealisticTheme(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& Parts,
	                         const FVector2D& Tee2, const FVector2D& Fwd2, const FVector2D& Right2, float DistM, float CourseYaw)
	{
		UMaterialInterface* MatWhite    = LoadMat(TEXT("M_White"));
		UMaterialInterface* MatSlate    = LoadMat(TEXT("M_SlateRoof"));
		UMaterialInterface* MatRed      = LoadMat(TEXT("M_RedPaint"));
		UMaterialInterface* MatTimber   = LoadMat(TEXT("M_Timber"));
		UMaterialInterface* MatDarkTimb = LoadMat(TEXT("M_DarkTimber"));
		UMaterialInterface* MatGlass    = LoadMat(TEXT("M_Glass"));
		UMaterialInterface* MatRock     = LoadMat(TEXT("M_Rock"));
		UMaterialInterface* MatLantern  = LoadMat(TEXT("M_LanternGlow"));
		UMaterialInterface* MatCrystal  = LoadMat(TEXT("M_MagicCrystal"));
		UMaterialInterface* MatVoxGlow  = LoadMat(TEXT("M_VoxelEmissive"));
		UMaterialInterface* MatWater    = LoadMat(TEXT("M_Water"));
		UMaterialInterface* MatWfall    = LoadMat(TEXT("M_Waterfall"));
		UMaterialInterface* MatFoam     = LoadMat(TEXT("M_OceanFoam"));

		UStaticMesh* CliffVolcanic = LoadSM(TEXT("/Game/Megascans/Cliffs/Volcanic_Dolerite_Cliff/volcanic_dolerite_cliff_qegwv_high/StaticMeshes/volcanic_dolerite_cliff_qegwv_high.volcanic_dolerite_cliff_qegwv_high"));
		UStaticMesh* CliffCoastal  = LoadSM(TEXT("/Game/Megascans/Cliffs/Huge_Nordic_Coastal_Cliff/huge_nordic_coastal_cliff_venrdcgga_high/StaticMeshes/huge_nordic_coastal_cliff_venrdcgga_high.huge_nordic_coastal_cliff_venrdcgga_high"));
		UStaticMesh* CliffGranite  = LoadSM(TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"));
		UStaticMesh* CliffForest   = LoadSM(TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"));
		UStaticMesh* CliffBeach    = LoadSM(TEXT("/Game/Megascans/Cliffs/Nordic_Beach_Rock_Formation/nordic_beach_rock_formation_vflrejtfa_high/StaticMeshes/nordic_beach_rock_formation_vflrejtfa_high.nordic_beach_rock_formation_vflrejtfa_high"));

		UStaticMesh* TropFernA     = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_fern_02_fern_02_a.SM_fern_02_fern_02_a"));
		UStaticMesh* TropAnthurA   = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_anthurium_botany_01_a.SM_anthurium_botany_01_a"));
		UStaticMesh* TropCalathea  = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_calathea_orbifolia_01_a.SM_calathea_orbifolia_01_a"));
		UStaticMesh* IslandTree1   = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_island_tree_01.SM_island_tree_01"));
		UStaticMesh* IslandTree2   = LoadSM(TEXT("/Game/Smugglers_cove/meshes/foliage/SM_island_tree_02.SM_island_tree_02"));

		const float SideSign = (Hole.Number % 2 == 0) ? 1.f : -1.f;
		FRandomStream Rng(Hole.Number * 4099 + 29);

		// Camera-aligned Tee 1 sightline vectors so EVERY hero landmark is framed cleanly from the gameplay camera!
		const FVector2D CamFwd(FMath::Sin(Hole.TeeHeading), -FMath::Cos(Hole.TeeHeading));
		const FVector2D CamRight(FMath::Cos(Hole.TeeHeading), FMath::Sin(Hole.TeeHeading));

		auto PickSafeSpot = [&](float AlongM, float LatM, float ClearM) -> FVector2D
		{
			for (int32 step = 0; step < 6; ++step)
			{
				const float Sign = (LatM >= 0.f) ? 1.f : -1.f;
				const FVector2D Cand = Tee2 + CamFwd * AlongM + CamRight * (LatM + Sign * step * 6.f);
				if (IsClearOfPlay(Hole, Cand, ClearM)) return Cand;
			}
			return Tee2 + CamFwd * AlongM + CamRight * LatM;
		};

		// ---------------------------------------------------------------------
		// 1. CANDY LAND — Pastel Botanical Blossom Wonderland & White Pavilion
		// ---------------------------------------------------------------------
		if (Hole.Course == TEXT("candy-land"))
		{
			// Sculpted crystal-white & glass blossom garden pavilion prominently framed in the Tee 1 vista
			const FVector2D PavP = PickSafeSpot(72.f, 26.f * SideSign, 9.f);
			const float GY = GroundMin(Hole, PavP, 6.f);
			const FVector BaseU = Hq::ToUnreal(PavP.X, GY - 0.6f, PavP.Y);
			FMeshBuf WhiteB, GlassB, GlowB;
			WhiteB.AddCylinder(BaseU, 620.f, 590.f, 110.f, 16);
			for (int32 c = 0; c < 8; ++c)
			{
				const float A = c * (UE_TWO_PI / 8.f);
				const FVector CP = BaseU + FVector(FMath::Cos(A) * 500.f, FMath::Sin(A) * 500.f, 105.f);
				WhiteB.AddCylinder(CP, 30.f, 26.f, 440.f, 10);
			}
			WhiteB.AddCylinder(BaseU + FVector(0, 0, 540.f), 590.f, 560.f, 65.f, 16);
			GlassB.AddDome(BaseU + FVector(0, 0, 600.f), 540.f, 360.f, 16, 6);
			GlowB.AddDome(BaseU + FVector(0, 0, 950.f), 58.f, 105.f, 10, 4);
			WhiteB.Flush(Owner, Parts, MatWhite, true);
			GlassB.Flush(Owner, Parts, MatGlass, true);
			GlowB.Flush(Owner, Parts, MakeTintedMat(Owner, MatLantern, TEXT("EmissiveColor"), FLinearColor(1.0f, 0.72f, 0.88f) * 4.2f), false);

			// Mossy granite blossom garden rock terraces framing the pond & rolling flanks
			for (int32 i = 0; i < 6; ++i)
			{
				const float s = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D RP = PickSafeSpot(45.f + i * 22.f, s * (34.f + Rng.FRandRange(0.f, 14.f)), 11.f);
				const float RGY = GroundMin(Hole, RP, 7.f);
				SpawnMesh(Owner, Parts, CliffGranite, Hq::ToUnreal(RP.X, RGY, RP.Y), FRotator(0.f, CourseYaw + i * 48.f, 0.f), Rng.FRandRange(8.5f, 14.f), 2.8f);
			}
		}

		// ---------------------------------------------------------------------
		// 2. GIANT GARDEN — Sunlit Glasshouse Conservatory & Colossal Ferns
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("giant-garden"))
		{
			// Grand Victorian Glasshouse Conservatory framed prominently from Tee 1
			const FVector2D ConsP = PickSafeSpot(66.f, 24.f, 9.f);
			const float GY = GroundMin(Hole, ConsP, 9.f);
			const FVector BaseU = Hq::ToUnreal(ConsP.X, GY - 0.8f, ConsP.Y);
			const FRotator Rot(0.f, CourseYaw + 22.f * SideSign, 0.f);
			FMeshBuf WhiteB, GlassB;
			WhiteB.AddBox(BaseU + FVector(0, 0, 110.f), FVector(1080.f, 580.f, 130.f), Rot);
			GlassB.AddBox(BaseU + FVector(0, 0, 440.f), FVector(1000.f, 520.f, 250.f), Rot);
			GlassB.AddDome(BaseU + FVector(0, 0, 680.f), 540.f, 440.f, 16, 6);
			WhiteB.AddCylinder(BaseU + FVector(0, 0, 1110.f), 52.f, 20.f, 150.f, 8);
			WhiteB.Flush(Owner, Parts, MatWhite, true);
			GlassB.Flush(Owner, Parts, MatGlass, true);

			// Towering mossy Megascans cliffs + colossal tropical ferns framing both tee flanks
			for (int32 i = 0; i < 6; ++i)
			{
				const float s = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D CP = PickSafeSpot(48.f + i * 24.f, s * (38.f + Rng.FRandRange(0.f, 14.f)), 12.f);
				const float CGY = GroundMin(Hole, CP, 8.f);
				SpawnMesh(Owner, Parts, CliffForest, Hq::ToUnreal(CP.X, CGY, CP.Y), FRotator(0.f, CourseYaw + i * 52.f, 0.f), Rng.FRandRange(12.f, 18.f), 3.2f);
			}
			for (int32 i = 0; i < 14; ++i)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D P = PickSafeSpot(20.f + (float)i * 7.5f, Side * (20.f + Rng.FRandRange(0.f, 10.f)), 8.f);
				const float PGY = Hole.HeightAt(P.X, P.Y);
				UStaticMesh* Plant = (i % 3 == 0) ? TropFernA : ((i % 3 == 1) ? TropAnthurA : TropCalathea);
				SpawnMesh(Owner, Parts, Plant, Hq::ToUnreal(P.X, PGY, P.Y), FRotator(0.f, Rng.FRandRange(0.f, 360.f), 0.f), Rng.FRandRange(5.2f, 8.8f), 0.25f);
			}
		}

		// ---------------------------------------------------------------------
		// 3. HORSE GOLF — Swedish Equestrian Estate, Falun-Red Stables & White Paddocks
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("horse-golf"))
		{
			// Handcrafted PBR Falun-red Swedish stable prominently framed on the sunlit ridge from Tee 1!
			const FVector2D BarnP = PickSafeSpot(84.f, -30.f, 10.f);
			const float GY = GroundMin(Hole, BarnP, 9.f);
			const FVector BaseU = Hq::ToUnreal(BarnP.X, GY - 0.9f, BarnP.Y);
			const FRotator Rot(0.f, CourseYaw + 68.f, 0.f);
			FMeshBuf StoneB, RedB, WhiteB, RoofB, DarkB;
			StoneB.AddBox(BaseU + FVector(0, 0, 95.f), FVector(1120.f, 600.f, 130.f), Rot);
			RedB.AddBox(BaseU + FVector(0, 0, 460.f), FVector(1050.f, 550.f, 270.f), Rot);
			const FQuat Q(Rot);
			for (float sx : {-1.f, 1.f}) for (float sy : {-1.f, 1.f})
			{
				WhiteB.AddBox(BaseU + Q.RotateVector(FVector(sx * 1055.f, sy * 555.f, 460.f)), FVector(32.f, 32.f, 278.f), Rot);
			}
			WhiteB.AddBox(BaseU + Q.RotateVector(FVector(0, -558.f, 370.f)), FVector(220.f, 18.f, 200.f), Rot);
			DarkB.AddBox(BaseU + Q.RotateVector(FVector(0, -564.f, 360.f)), FVector(190.f, 18.f, 182.f), Rot);
			RoofB.AddGabledRoof(BaseU + FVector(0, 0, 720.f), 1130.f, 650.f, 440.f, Rot);
			StoneB.Flush(Owner, Parts, MatRock, true);
			RedB.Flush(Owner, Parts, MatRed, true);
			WhiteB.Flush(Owner, Parts, MatWhite, true);
			DarkB.Flush(Owner, Parts, MatDarkTimb, true);
			RoofB.Flush(Owner, Parts, MatSlate, true);

			// Continuous crisp white timber 2-rail equestrian paddock fences framing BOTH flanks along CamFwd
			FMeshBuf FenceB;
			for (int32 s = -1; s <= 1; s += 2)
			{
				for (int32 seg = 0; seg < 16; ++seg)
				{
					const float A0 = 18.f + seg * 7.5f;
					const float A1 = A0 + 7.5f;
					const FVector2D P0 = Tee2 + CamFwd * A0 + CamRight * ((float)s * 24.f);
					const FVector2D P1 = Tee2 + CamFwd * A1 + CamRight * ((float)s * 24.f);
					if (!IsClearOfPlay(Hole, P0, 8.f) || !IsClearOfPlay(Hole, P1, 8.f)) continue;
					const float Y0 = Hole.HeightAt(P0.X, P0.Y);
					const float Y1 = Hole.HeightAt(P1.X, P1.Y);
					const FVector U0 = Hq::ToUnreal(P0.X, Y0, P0.Y);
					const FVector U1 = Hq::ToUnreal(P1.X, Y1, P1.Y);
					FenceB.AddBox(U0 + FVector(0, 0, 68.f), FVector(10.f, 10.f, 82.f));
					const FVector Mid = (U0 + U1) * 0.5f;
					const FRotator FRot = (U1 - U0).Rotation();
					const float HalfD = (U1 - U0).Size() * 0.5f;
					FenceB.AddBox(Mid + FVector(0, 0, 122.f), FVector(HalfD, 5.f, 9.f), FRot);
					FenceB.AddBox(Mid + FVector(0, 0, 72.f),  FVector(HalfD, 5.f, 9.f), FRot);
				}
			}
			FenceB.Flush(Owner, Parts, MatWhite, true);

			// Real Fab spotted horses grazing peacefully inside the left white-fenced paddock
			UStaticMesh* HorseBlack = LoadSM(TEXT("/Game/Fab/Horses/Black_Spotted/a_black_spotted_horse/StaticMeshes/a_black_spotted_horse.a_black_spotted_horse"));
			UStaticMesh* HorseWhite = LoadSM(TEXT("/Game/Fab/Horses/White_Spotted/a_white_spotted_horse/StaticMeshes/a_white_spotted_horse.a_white_spotted_horse"));
			const FVector2D H1 = PickSafeSpot(50.f, -26.f, 9.f);
			const FVector2D H2 = PickSafeSpot(58.f, -30.f, 9.f);
			SpawnMesh(Owner, Parts, HorseBlack, Hq::ToUnreal(H1.X, Hole.HeightAt(H1.X, H1.Y), H1.Y), FRotator(0.f, CourseYaw + 45.f, 0.f), 2.6f, 0.08f);
			SpawnMesh(Owner, Parts, HorseWhite, Hq::ToUnreal(H2.X, Hole.HeightAt(H2.X, H2.Y), H2.Y), FRotator(0.f, CourseYaw + 110.f, 0.f), 2.5f, 0.08f);
		}

		// ---------------------------------------------------------------------
		// 4. ROBOT GOLF — Futuristic Solarpunk Eco-Domes, Sky-Ring & Energy Pylons
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("robot-golf"))
		{
			UMaterialInterface* CyanGlow = MakeTintedMat(Owner, MatVoxGlow ? MatVoxGlow : MatLantern, TEXT("EmissiveColor"), FLinearColor(0.08f, 0.94f, 1.0f) * 5.2f);

			// TWO sleek white-travertine & glass Solarpunk Eco-Domes prominently framed from Tee 1!
			for (int32 d = 0; d < 2; ++d)
			{
				const FVector2D DomeP = PickSafeSpot(d == 0 ? 74.f : 114.f, d == 0 ? -30.f : 34.f, 10.f);
				const float GY = GroundMin(Hole, DomeP, 9.f);
				const FVector BaseU = Hq::ToUnreal(DomeP.X, GY - 0.8f, DomeP.Y);
				const float S = (d == 0) ? 1.05f : 1.25f;
				FMeshBuf WhiteB, GlassB, GlowB;
				WhiteB.AddCylinder(BaseU, 820.f * S, 780.f * S, 150.f * S, 20);
				GlassB.AddDome(BaseU + FVector(0, 0, 145.f * S), 720.f * S, 580.f * S, 18, 7);
				GlowB.AddCylinder(BaseU + FVector(0, 0, 148.f * S), 795.f * S, 795.f * S, 34.f * S, 20);
				GlowB.AddCylinder(BaseU + FVector(0, 0, 440.f * S), 580.f * S, 580.f * S, 24.f * S, 18);
				WhiteB.AddCylinder(BaseU + FVector(0, 0, 710.f * S), 75.f * S, 24.f * S, 320.f * S, 10);
				GlowB.AddDome(BaseU + FVector(0, 0, 1020.f * S), 65.f * S, 85.f * S, 10, 4);
				WhiteB.Flush(Owner, Parts, MatWhite, true);
				GlassB.Flush(Owner, Parts, MatGlass, true);
				GlowB.Flush(Owner, Parts, CyanGlow, false);
			}

			// Sleek brushed-titanium solar energy pylons framing both flanks along CamFwd
			FMeshBuf PylonB, RingB;
			for (int32 i = 0; i < 8; ++i)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D PP = PickSafeSpot(24.f + i * 16.f, Side * 22.f, 8.f);
				const float GY = Hole.HeightAt(PP.X, PP.Y);
				const FVector U = Hq::ToUnreal(PP.X, GY - 0.3f, PP.Y);
				PylonB.AddCylinder(U, 46.f, 26.f, 520.f, 10);
				RingB.AddCylinder(U + FVector(0, 0, 460.f), 64.f, 64.f, 34.f, 12);
			}
			PylonB.Flush(Owner, Parts, MatWhite, true);
			RingB.Flush(Owner, Parts, CyanGlow, false);
		}

		// ---------------------------------------------------------------------
		// 5. SPACE HOP — Volcanic Basalt Crater Rims, Faceted Crystals & Lunar Habitat
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("space-hop"))
		{
			UMaterialInterface* CyanGlow = MakeTintedMat(Owner, MatVoxGlow ? MatVoxGlow : MatLantern, TEXT("EmissiveColor"), FLinearColor(0.16f, 0.90f, 1.0f) * 4.8f);

			// Dramatic deeply-grounded Megascans Volcanic Dolerite basalt crater rims framing BOTH flanks along CamFwd
			for (int32 i = 0; i < 12; ++i)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D CP = PickSafeSpot(30.f + i * 16.f, Side * (34.f + Rng.FRandRange(0.f, 16.f)), 11.f);
				const float GY = GroundMin(Hole, CP, 9.f);
				SpawnMesh(Owner, Parts, CliffVolcanic, Hq::ToUnreal(CP.X, GY, CP.Y),
				          FRotator(0.f, CourseYaw + Rng.FRandRange(-45.f, 45.f), 0.f), Rng.FRandRange(14.f, 24.f), 4.2f);
			}

			// Sleek Titanium-and-Glass Lunar Observatory Habitat Dome seated firmly on the right ridge
			const FVector2D HabP = PickSafeSpot(86.f, 30.f, 10.f);
			const float HabGY = GroundMin(Hole, HabP, 8.f);
			const FVector HabU = Hq::ToUnreal(HabP.X, HabGY - 1.2f, HabP.Y);
			FMeshBuf SlateB, GlassB, GlowB;
			SlateB.AddCylinder(HabU, 780.f, 740.f, 180.f, 18);
			GlassB.AddDome(HabU + FVector(0, 0, 175.f), 690.f, 520.f, 18, 6);
			GlowB.AddCylinder(HabU + FVector(0, 0, 178.f), 755.f, 755.f, 32.f, 18);
			SlateB.Flush(Owner, Parts, MatSlate, true);
			GlassB.Flush(Owner, Parts, MatGlass, true);
			GlowB.Flush(Owner, Parts, CyanGlow, false);

			// Faceted glowing crystal spire clusters emerging cleanly from the basalt flanks
			FMeshBuf CrystCyan, CrystViolet;
			for (int32 c = 0; c < 10; ++c)
			{
				const float Side = (c % 2 == 0) ? -1.f : 1.f;
				const FVector2D CP = PickSafeSpot(24.f + c * 14.f, Side * (22.f + Rng.FRandRange(0.f, 8.f)), 8.f);
				const float GY = GroundMin(Hole, CP, 3.f);
				const FVector U = Hq::ToUnreal(CP.X, GY - 0.8f, CP.Y);
				FMeshBuf& CB = (c % 2 == 0) ? CrystCyan : CrystViolet;
				CB.AddCrystalSpire(U, 125.f, 760.f, FRotator(8.f, c * 47.f, 6.f), 6);
				CB.AddCrystalSpire(U + FVector(110.f, 45.f, 0.f), 84.f, 520.f, FRotator(-14.f, c * 47.f + 50.f, 12.f), 6);
				CB.AddCrystalSpire(U + FVector(-95.f, 55.f, 0.f), 72.f, 440.f, FRotator(14.f, c * 47.f + 130.f, -10.f), 6);
			}
			CrystCyan.Flush(Owner, Parts, MatCrystal ? MatCrystal : CyanGlow, true);
			CrystViolet.Flush(Owner, Parts, MakeTintedMat(Owner, MatVoxGlow ? MatVoxGlow : MatCrystal, TEXT("EmissiveColor"), FLinearColor(0.62f, 0.34f, 1.0f) * 4.2f), true);
		}

		// ---------------------------------------------------------------------
		// 6. ZOMBIE GARDEN — Sunlit Gothic Manor Estate, Stone Ruin & Amber Lanterns
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("zombie-garden"))
		{
			// Weathered Gothic Medieval Stone Watchtower & Curtain Wall framed cleanly on the ridge from Tee 1
			UStaticMesh* TowerSM = LoadSM(TEXT("/Game/Fab/Castles/Medieval_Tower/SM_F16_Tower_Round_r400/StaticMeshes/SM_F16_Tower_Round_r400.SM_F16_Tower_Round_r400"));
			UStaticMesh* WallSM  = LoadSM(TEXT("/Game/Fab/Castles/Medieval_Wall_10m/SM_F16_Curtain_Wall_10m/StaticMeshes/SM_F16_Curtain_Wall_10m.SM_F16_Curtain_Wall_10m"));
			const FVector2D RuinP = PickSafeSpot(72.f, -22.f, 9.f);
			const float RuinGY = GroundMin(Hole, RuinP, 8.f);
			SpawnMesh(Owner, Parts, TowerSM, Hq::ToUnreal(RuinP.X, RuinGY, RuinP.Y), FRotator(0.f, CourseYaw + 30.f, 0.f), 22.f, 1.5f);
			const FVector2D RuinR = PickSafeSpot(78.f, 24.f, 9.f);
			SpawnMesh(Owner, Parts, TowerSM, Hq::ToUnreal(RuinR.X, GroundMin(Hole, RuinR, 7.f), RuinR.Y), FRotator(0.f, CourseYaw - 25.f, 0.f), 18.f, 1.5f);
			const FVector2D WallP = RuinP + CamRight * 8.5f;
			SpawnMesh(Owner, Parts, WallSM, Hq::ToUnreal(WallP.X, GroundMin(Hole, WallP, 6.f), WallP.Y), FRotator(0.f, CourseYaw + 18.f, 0.f), 8.5f, 1.2f);

			// Mossy Megascans outcrops framing the Gothic estate flanks
			for (int32 i = 0; i < 6; ++i)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D CP = PickSafeSpot(38.f + i * 20.f, Side * (34.f + Rng.FRandRange(0.f, 12.f)), 11.f);
				const float GY = GroundMin(Hole, CP, 6.f);
				SpawnMesh(Owner, Parts, (i % 2 == 0) ? CliffGranite : CliffForest, Hq::ToUnreal(CP.X, GY, CP.Y),
				          FRotator(0.f, CourseYaw + i * 55.f, 0.f), Rng.FRandRange(9.f, 15.f), 2.5f);
			}

			// Handcrafted wrought-iron Gothic lantern posts with warm amber M_LanternGlow lamps lining Tee 1 vista
			FMeshBuf IronB, LampB;
			for (int32 i = 0; i < 8; ++i)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D LP = PickSafeSpot(16.f + i * 12.f, Side * 14.f, 5.f);
				const float GY = Hole.HeightAt(LP.X, LP.Y);
				const FVector U = Hq::ToUnreal(LP.X, GY - 0.2f, LP.Y);
				IronB.AddCylinder(U, 24.f, 12.f, 340.f, 8);
				IronB.AddBox(U + FVector(0, 0, 345.f), FVector(38.f, 38.f, 10.f));
				LampB.AddCylinder(U + FVector(0, 0, 355.f), 24.f, 28.f, 52.f, 6);
				IronB.AddDome(U + FVector(0, 0, 405.f), 42.f, 30.f, 6, 3);
			}
			IronB.Flush(Owner, Parts, MatSlate, true);
			LampB.Flush(Owner, Parts, MakeTintedMat(Owner, MatLantern, TEXT("EmissiveColor"), FLinearColor(1.0f, 0.66f, 0.20f) * 5.2f), false);
		}

		// ---------------------------------------------------------------------
		// 7. DINO SAFARI — Primordial Volcanic Megascans Canyon & Giant Ferns
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("dino-safari"))
		{
			for (int32 i = 0; i < 10; ++i)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D CP = PickSafeSpot(36.f + i * 18.f, Side * (40.f + Rng.FRandRange(0.f, 18.f)), 13.f);
				const float GY = GroundMin(Hole, CP, 9.f);
				SpawnMesh(Owner, Parts, (i % 2 == 0) ? CliffVolcanic : CliffForest, Hq::ToUnreal(CP.X, GY, CP.Y),
				          FRotator(0.f, CourseYaw + i * 43.f, 0.f), Rng.FRandRange(16.f, 26.f), 3.8f);
			}
			for (int32 f = 0; f < 12; ++f)
			{
				const float Side = (f % 2 == 0) ? -1.f : 1.f;
				const FVector2D FP = PickSafeSpot(16.f + f * 7.f, Side * (18.f + Rng.FRandRange(0.f, 10.f)), 8.f);
				const float GY = Hole.HeightAt(FP.X, FP.Y);
				SpawnMesh(Owner, Parts, (f % 2 == 0) ? TropFernA : TropCalathea, Hq::ToUnreal(FP.X, GY, FP.Y),
				          FRotator(0.f, Rng.FRandRange(0.f, 360.f), 0.f), Rng.FRandRange(3.4f, 6.0f), 0.2f);
			}
			// Iconic towering Argentinosaurus & TRex framed cleanly in the Tee 1 jungle vista
			UStaticMesh* ArgSM = LoadSM(TEXT("/Game/Fab/Dinosaurs/Argentinosaurus/Argentinosaurus.Argentinosaurus"));
			UStaticMesh* TRexSM = LoadSM(TEXT("/Game/Fab/Dinosaurs/TRex/SM_trex_highpoly.SM_trex_highpoly"));
			const FVector2D ArgP = PickSafeSpot(96.f, -24.f, 10.f);
			SpawnMesh(Owner, Parts, ArgSM, Hq::ToUnreal(ArgP.X, GroundMin(Hole, ArgP, 5.f), ArgP.Y), FRotator(0.f, CourseYaw + 65.f, 0.f), 19.f, 0.4f);
			const FVector2D RexP = PickSafeSpot(74.f, 24.f, 9.f);
			SpawnMesh(Owner, Parts, TRexSM, Hq::ToUnreal(RexP.X, GroundMin(Hole, RexP, 4.f), RexP.Y), FRotator(0.f, CourseYaw - 115.f, 0.f), 8.5f, 0.3f);
		}

		// ---------------------------------------------------------------------
		// 8. PIRATE ISLAND — Volcanic Tropical Cove, Prominent Coastal Lighthouse & Palms
		// ---------------------------------------------------------------------
		else if (Hole.Course == TEXT("pirate-island"))
		{
			// Prominent red-and-white striped Coastal Stone Lighthouse framed directly in Tee 1 vista!
			const FVector2D LhP = PickSafeSpot(104.f, 21.f, 9.f);
			const float LhGY = FMath::Max(GroundMin(Hole, LhP, 7.f), Hole.WaterLevel + 2.5f);
			SpawnMesh(Owner, Parts, CliffCoastal, Hq::ToUnreal(LhP.X, LhGY, LhP.Y), FRotator(0.f, CourseYaw + 40.f, 0.f), 11.f, 3.5f);
			const FVector BaseU = Hq::ToUnreal(LhP.X, LhGY + 3.2f, LhP.Y);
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

			// Dramatic Megascans coastal volcanic headlands framing the turquoise cove
			for (int32 i = 0; i < 8; ++i)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const FVector2D CP = PickSafeSpot(42.f + i * 18.f, Side * (42.f + Rng.FRandRange(0.f, 16.f)), 13.f);
				const float GY = GroundMin(Hole, CP, 9.f);
				SpawnMesh(Owner, Parts, (i % 2 == 0) ? CliffCoastal : CliffBeach, Hq::ToUnreal(CP.X, GY, CP.Y),
				          FRotator(0.f, CourseYaw + i * 60.f, 0.f), Rng.FRandRange(13.f, 21.f), 3.4f);
			}
			for (int32 t = 0; t < 8; ++t)
			{
				const float Side = (t % 2 == 0) ? -1.f : 1.f;
				const FVector2D TP = PickSafeSpot(22.f + t * 11.f, Side * (22.f + Rng.FRandRange(0.f, 10.f)), 9.f);
				const float GY = Hole.HeightAt(TP.X, TP.Y);
				SpawnMesh(Owner, Parts, (t % 2 == 0) ? IslandTree1 : IslandTree2, Hq::ToUnreal(TP.X, GY, TP.Y),
				          FRotator(0.f, Rng.FRandRange(0.f, 360.f), 0.f), Rng.FRandRange(8.f, 12.5f), 0.35f);
			}
		}

		// Suppress unused local warnings cleanly
		(void)MatTimber; (void)MatWater; (void)MatWfall; (void)MatFoam;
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
