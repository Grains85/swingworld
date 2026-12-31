#include "HqCliffCoast.h"
#include "ProceduralMeshComponent.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "HqStoneMaterials.h"
#include "Components/InstancedSkinnedMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/SkeletalMesh.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Modules/ModuleManager.h"

namespace HqCliffCoast
{
namespace
{
	// Simple procedural mesh section builder for crisp architectural & coastal geometry
	struct FMeshBuf
	{
		TArray<FVector> V, N;
		TArray<FVector2D> UV;
		TArray<int32> T;

		void AddTri(const FVector& A, const FVector& B, const FVector& C, const FVector2D& UA, const FVector2D& UB, const FVector2D& UC)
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

		void AddSmoothFrustum(const FVector& BaseCenter, float RBot, float RTop, float HeightCm, int32 Segs, bool bCapTop = false, bool bCapBot = false, float UVRepeatX = 4.f, float UVRepeatY = 2.f)
		{
			const int32 BaseIdx = V.Num();
			const float SlopeZ = (RBot - RTop) / FMath::Max(1.f, HeightCm);
			for (int32 i = 0; i <= Segs; i++)
			{
				const float Frac = (float)i / (float)Segs;
				const float Ang = Frac * UE_TWO_PI;
				const float Ca = FMath::Cos(Ang), Sa = FMath::Sin(Ang);
				const FVector Norm = FVector(Ca, Sa, SlopeZ).GetSafeNormal();
				V.Add(BaseCenter + FVector(Ca * RBot, Sa * RBot, 0.f));
				N.Add(Norm);
				UV.Add(FVector2D(Frac * UVRepeatX, 0.f));
				V.Add(BaseCenter + FVector(Ca * RTop, Sa * RTop, HeightCm));
				N.Add(Norm);
				UV.Add(FVector2D(Frac * UVRepeatX, UVRepeatY));
			}
			for (int32 i = 0; i < Segs; i++)
			{
				const int32 A = BaseIdx + i * 2;
				const int32 B = A + 1;
				const int32 C = A + 3;
				const int32 D = A + 2;
				T.Append({ A, D, C, A, C, B });
			}
			if (bCapTop && RTop > 1.f)
			{
				const int32 Ctr = V.Num();
				V.Add(BaseCenter + FVector(0, 0, HeightCm));
				N.Add(FVector::UpVector);
				UV.Add(FVector2D(0.5f, 0.5f));
				for (int32 i = 0; i <= Segs; i++)
				{
					const float Ang = ((float)i / (float)Segs) * UE_TWO_PI;
					V.Add(BaseCenter + FVector(FMath::Cos(Ang) * RTop, FMath::Sin(Ang) * RTop, HeightCm));
					N.Add(FVector::UpVector);
					UV.Add(FVector2D(0.5f + 0.5f * FMath::Cos(Ang), 0.5f + 0.5f * FMath::Sin(Ang)));
				}
				for (int32 i = 0; i < Segs; i++)
				{
					T.Append({ Ctr, Ctr + 1 + i, Ctr + 2 + i });
				}
			}
			if (bCapBot && RBot > 1.f)
			{
				const int32 Ctr = V.Num();
				V.Add(BaseCenter);
				N.Add(-FVector::UpVector);
				UV.Add(FVector2D(0.5f, 0.5f));
				for (int32 i = 0; i <= Segs; i++)
				{
					const float Ang = ((float)i / (float)Segs) * UE_TWO_PI;
					V.Add(BaseCenter + FVector(FMath::Cos(Ang) * RBot, FMath::Sin(Ang) * RBot, 0.f));
					N.Add(-FVector::UpVector);
					UV.Add(FVector2D(0.5f + 0.5f * FMath::Cos(Ang), 0.5f + 0.5f * FMath::Sin(Ang)));
				}
				for (int32 i = 0; i < Segs; i++)
				{
					T.Append({ Ctr, Ctr + 2 + i, Ctr + 1 + i });
				}
			}
		}

		void AddSmoothDome(const FVector& BaseCenter, float RadiusCm, float HeightCm, int32 Segs, int32 Rings)
		{
			const int32 BaseIdx = V.Num();
			for (int32 r = 0; r <= Rings; r++)
			{
				const float VFrac = (float)r / (float)Rings;
				const float Phi = VFrac * (UE_PI * 0.5f);
				const float RingR = RadiusCm * FMath::Cos(Phi);
				const float RingZ = HeightCm * FMath::Sin(Phi);
				for (int32 s = 0; s <= Segs; s++)
				{
					const float UFrac = (float)s / (float)Segs;
					const float Ang = UFrac * UE_TWO_PI;
					const float Ca = FMath::Cos(Ang), Sa = FMath::Sin(Ang);
					const FVector Pos = BaseCenter + FVector(Ca * RingR, Sa * RingR, RingZ);
					const FVector Norm = FVector(Ca * FMath::Cos(Phi) / FMath::Max(1.f, RadiusCm), Sa * FMath::Cos(Phi) / FMath::Max(1.f, RadiusCm), FMath::Sin(Phi) / FMath::Max(1.f, HeightCm)).GetSafeNormal();
					V.Add(Pos);
					N.Add(Norm);
					UV.Add(FVector2D(UFrac * 4.f, VFrac * 2.f));
				}
			}
			const int32 Stride = Segs + 1;
			for (int32 r = 0; r < Rings; r++)
			for (int32 s = 0; s < Segs; s++)
			{
				const int32 A = BaseIdx + r * Stride + s;
				const int32 B = A + 1;
				const int32 C = A + Stride + 1;
				const int32 D = A + Stride;
				T.Append({ A, B, C, A, C, D });
			}
		}

		void AddBox(const FVector& Center, const FVector& HalfSize, const FRotator& Rot = FRotator::ZeroRotator)
		{
			const FQuat Q(Rot);
			auto P = [&](float sx, float sy, float sz) { return Center + Q.RotateVector(FVector(sx * HalfSize.X, sy * HalfSize.Y, sz * HalfSize.Z)); };
			const FVector P000 = P(-1, -1, -1), P100 = P(1, -1, -1), P110 = P(1, 1, -1), P010 = P(-1, 1, -1);
			const FVector P001 = P(-1, -1,  1), P101 = P(1, -1,  1), P111 = P(1, 1,  1), P011 = P(-1, 1,  1);
			AddQuad(P001, P101, P111, P011); // +Z
			AddQuad(P010, P110, P100, P000); // -Z
			AddQuad(P100, P110, P111, P101); // +X
			AddQuad(P010, P000, P001, P011); // -X
			AddQuad(P110, P010, P011, P111); // +Y
			AddQuad(P000, P100, P101, P001); // -Y
		}

		void Commit(UProceduralMeshComponent* PMC, int32 SectionIdx, UMaterialInterface* Mat) const
		{
			if (V.Num() == 0 || T.Num() == 0) return;
			const TArray<FVector2D> EmptyUv;
			const TArray<FLinearColor> EmptyCol;
			const TArray<FProcMeshTangent> EmptyTan;
			PMC->CreateMeshSection_LinearColor(SectionIdx, V, T, N, UV, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
			if (Mat) PMC->SetMaterial(SectionIdx, Mat);
		}
	};

	bool SampleSurface(const FHqHole& Hole, float X, float Z, float& OutFw, float& OutGr, float& OutBk, float& OutTe, float& OutWa)
	{
		if (Hole.SurfaceRes <= 0 || Hole.Width <= 0.f || Hole.Depth <= 0.f) return false;
		const float U = (X - Hole.MinX) / Hole.Width;
		const float V = (Z - Hole.MinZ) / Hole.Depth;
		if (U <= 0.01f || V <= 0.01f || U >= 0.99f || V >= 0.99f) return false;
		const int32 Ix = FMath::Clamp(FMath::FloorToInt(U * Hole.SurfaceRes), 0, Hole.SurfaceRes - 1);
		const int32 Iz = FMath::Clamp(FMath::FloorToInt(V * Hole.SurfaceRes), 0, Hole.SurfaceRes - 1);
		const int32 I = (Iz * Hole.SurfaceRes + Ix) * 4;
		if (I + 3 >= Hole.SurfaceA.Num() || I + 3 >= Hole.SurfaceB.Num()) return false;
		OutFw = (Hole.SurfaceA[I] - 128) / 10.f;
		OutGr = Hole.SurfaceA[I + 1] / 100.f;
		OutBk = Hole.SurfaceA[I + 2] / 100.f;
		OutTe = (Hole.SurfaceA[I + 3] - 128) / 10.f;
		OutWa = Hole.SurfaceB[I + 1] / 100.f;
		return true;
	}

	UHierarchicalInstancedStaticMeshComponent* MakeHism(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts, UStaticMesh* Mesh, float CullStartM, float CullEndM, bool bShadow = true)
	{
		UHierarchicalInstancedStaticMeshComponent* H = NewObject<UHierarchicalInstancedStaticMeshComponent>(Owner);
		H->SetupAttachment(Owner->GetRootComponent());
		H->SetMobility(EComponentMobility::Static);
		H->SetStaticMesh(Mesh);
		ApplyScannedMaterials(H);
		H->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		H->SetCastShadow(bShadow);
		H->SetCullDistances(FMath::RoundToInt(CullStartM * 100.f), FMath::RoundToInt(CullEndM * 100.f));
		H->RegisterComponent();
		HoleParts.Add(H);
		return H;
	}

	void PlaceFabPackage(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts, const TCHAR* FolderPath, const FVector& WorldPos, float TargetMaxCm, float YawDeg, float RollDeg = 0.f)
	{
		if (!FModuleManager::Get().IsModuleLoaded(TEXT("AssetRegistry"))) return;
		IAssetRegistry& Reg = FModuleManager::LoadModuleChecked<FAssetRegistryModule>(TEXT("AssetRegistry")).Get();
		TArray<FAssetData> Assets;
		Reg.GetAssetsByPath(FName(FolderPath), Assets, /*bRecursive=*/true);
		TArray<UStaticMesh*> Meshes;
		FBox Combined(ForceInit);
		for (const FAssetData& Data : Assets)
		{
			if (Data.AssetClassPath.GetAssetName() != TEXT("StaticMesh")) continue;
			if (UStaticMesh* M = Cast<UStaticMesh>(Data.GetAsset()))
			{
				Meshes.AddUnique(M);
				Combined += M->GetBoundingBox();
			}
		}
		if (Meshes.Num() == 0 || !Combined.IsValid) return;
		const FVector Sz = Combined.GetSize();
		const double MaxDim = FMath::Max3(Sz.X, Sz.Y, Sz.Z);
		if (MaxDim < 1.0) return;
		const double Scale = (double)TargetMaxCm / MaxDim;
		const FRotator Rot(0.f, YawDeg, RollDeg);
		const FQuat Q(Rot);
		const FVector PivotOff(Combined.GetCenter().X, Combined.GetCenter().Y, Combined.Min.Z);
		for (UStaticMesh* M : Meshes)
		{
			UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(Owner);
			C->SetupAttachment(Owner->GetRootComponent());
			C->SetMobility(EComponentMobility::Static);
			C->SetStaticMesh(M);
			C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			C->SetCastShadow(true);
			C->SetWorldTransform(FTransform(Rot, WorldPos - Q.RotateVector(PivotOff * Scale), FVector(Scale)));
			C->RegisterComponent();
			HoleParts.Add(C);
		}
	}

	void TintCoastalMegaplant(UInstancedSkinnedMeshComponent* Comp, USkeletalMesh* Mesh, bool bAutumn, bool bShrub, int32 VariantIdx)
	{
		if (!Comp || !Mesh) return;
		const FLinearColor PineTints[4] = {
			FLinearColor(0.022f, 0.068f, 0.024f, 1.f),
			FLinearColor(0.028f, 0.078f, 0.022f, 1.f),
			FLinearColor(0.018f, 0.056f, 0.026f, 1.f),
			FLinearColor(0.032f, 0.084f, 0.026f, 1.f),
		};
		const FLinearColor ShrubSummer[3] = {
			FLinearColor(0.042f, 0.110f, 0.030f, 1.f),
			FLinearColor(0.115f, 0.065f, 0.125f, 1.f), // coastal heather accent
			FLinearColor(0.065f, 0.125f, 0.034f, 1.f),
		};
		const FLinearColor ShrubAutumn[3] = {
			FLinearColor(0.240f, 0.130f, 0.032f, 1.f), // golden amber
			FLinearColor(0.210f, 0.075f, 0.042f, 1.f), // russet coastal heather
			FLinearColor(0.165f, 0.115f, 0.028f, 1.f), // ochre
		};
		const FLinearColor Tint = bShrub
			? (bAutumn ? ShrubAutumn[VariantIdx % 3] : ShrubSummer[VariantIdx % 3])
			: PineTints[VariantIdx % 4];

		const TArray<FSkeletalMaterial>& Mats = Mesh->GetMaterials();
		for (int32 MIdx = 0; MIdx < Mats.Num(); MIdx++)
		{
			UMaterialInterface* Base = Mats[MIdx].MaterialInterface;
			if (!Base) continue;
			const FString MName = Base->GetName().ToLower();
			if (MName.Contains(TEXT("bark")) || MName.Contains(TEXT("trunk")) || MName.Contains(TEXT("wood")) || MName.Contains(TEXT("branch"))) continue;
			UMaterialInstanceDynamic* Mid = UMaterialInstanceDynamic::Create(Base, Comp);
			if (!Mid) continue;
			Mid->SetScalarParameterValue(TEXT("Season Strength"), (bAutumn && bShrub) ? 0.80f : 0.0f);
			Mid->SetVectorParameterValue(TEXT("Season Color 1"), Tint);
			Mid->SetVectorParameterValue(TEXT("Season Color 2"), Tint * 0.65f);
			Mid->SetScalarParameterValue(TEXT("Tint BaseColor"), 0.55f);
			Mid->SetVectorParameterValue(TEXT("BaseColor Tint"), Tint);
			Mid->SetVectorParameterValue(TEXT("BaseColor Tint Leaves"), Tint);
			Mid->SetScalarParameterValue(TEXT("Tint Translucency"), 0.28f);
			Mid->SetVectorParameterValue(TEXT("Translucency Tint"), Tint * 0.75f);
			Mid->SetVectorParameterValue(TEXT("Translucency Tint Leaves"), Tint * 0.75f);
			Mid->SetScalarParameterValue(TEXT("AO Strength"), 1.55f);
			Mid->SetScalarParameterValue(TEXT("AO Min"), 0.14f);
			Mid->SetScalarParameterValue(TEXT("Roughness Leaves Strength"), 0.93f);
			Mid->SetScalarParameterValue(TEXT("Specular Leaves"), 0.15f);
			Comp->SetMaterial(MIdx, Mid);
		}
	}
} // namespace

void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqCliffCoastViews& OutViews)
{
	OutViews = FHqCliffCoastViews{};
	if (!Owner || Hole.SurfaceRes <= 0) return;

	const FVector2D Tee2(Hole.Tee.X, Hole.Tee.Z);
	const FVector2D Pin2(Hole.Pin.X, Hole.Pin.Z);
	const float HoleDist = FMath::Max(120.f, FVector2D::Distance(Tee2, Pin2));
	const FVector2D Fwd = (Pin2 - Tee2).GetSafeNormal();
	const FVector2D Right(-Fwd.Y, Fwd.X); // +X right, -X left (Atlantic sea side on Hole 1)
	const float TeeYawDeg = FMath::RadiansToDegrees(Hole.TeeHeading);
	const float WL = Hole.WaterLevel;
	FRandomStream Dice(Hole.Number * 6131 + 97);

	auto LoadMat = [](const TCHAR* Path) -> UMaterialInterface*
	{
		return LoadObject<UMaterialInterface>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
	};

	UMaterialInterface* MatWhite      = LoadMat(TEXT("/Game/SW/M_White.M_White"));
	UMaterialInterface* MatRed        = LoadMat(TEXT("/Game/SW/M_RedPaint.M_RedPaint"));
	UMaterialInterface* MatSlate      = LoadMat(TEXT("/Game/SW/M_SlateRoof.M_SlateRoof"));
	UMaterialInterface* MatRock       = LoadMat(TEXT("/Game/SW/M_Rock.M_Rock"));
	UMaterialInterface* MatDarkTimber = LoadMat(TEXT("/Game/SW/M_DarkTimber.M_DarkTimber"));
	UMaterialInterface* MatTimber     = LoadMat(TEXT("/Game/SW/M_Timber.M_Timber"));
	UMaterialInterface* MatEmissive   = LoadMat(TEXT("/Game/SW/M_VoxelEmissive.M_VoxelEmissive"));
	UMaterialInterface* MatFoam       = LoadMat(TEXT("/Game/SW/M_OceanFoam.M_OceanFoam"));

	// =========================================================================
	// 1. LOAD ALL 6 QUIXEL MEGASCANS PHOTO-SCANNED COASTAL CLIFFS + 15 SCULPTED BOULDERS
	// =========================================================================
	TArray<UStaticMesh*> CliffMeshes;
	static const TCHAR* CliffPaths[] = {
		TEXT("/Game/Megascans/Cliffs/Huge_Nordic_Coastal_Cliff/huge_nordic_coastal_cliff_venrdcgga_high/StaticMeshes/huge_nordic_coastal_cliff_venrdcgga_high.huge_nordic_coastal_cliff_venrdcgga_high"),
		TEXT("/Game/Megascans/Cliffs/Massive_Nordic_Coastal_Cliff/massive_nordic_coastal_cliff_vdssailfa_high/StaticMeshes/massive_nordic_coastal_cliff_vdssailfa_high.massive_nordic_coastal_cliff_vdssailfa_high"),
		TEXT("/Game/Megascans/Cliffs/Nordic_Beach_Rock_Formation/nordic_beach_rock_formation_vflrejtfa_high/StaticMeshes/nordic_beach_rock_formation_vflrejtfa_high.nordic_beach_rock_formation_vflrejtfa_high"),
		TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"),
		TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"),
		TEXT("/Game/Megascans/Cliffs/Volcanic_Dolerite_Cliff/volcanic_dolerite_cliff_qegwv_high/StaticMeshes/volcanic_dolerite_cliff_qegwv_high.volcanic_dolerite_cliff_qegwv_high"),
	};
	for (const TCHAR* P : CliffPaths)
	{
		if (UStaticMesh* M = LoadObject<UStaticMesh>(nullptr, P, nullptr, LOAD_NoWarn | LOAD_Quiet)) CliffMeshes.Add(M);
	}

	TArray<UHierarchicalInstancedStaticMeshComponent*> CliffHisms;
	TArray<FBox> CliffBoxes;
	TArray<TArray<FTransform>> CliffXforms;
	for (UStaticMesh* M : CliffMeshes)
	{
		CliffHisms.Add(MakeHism(Owner, HoleParts, M, 1800.f, 2800.f, true));
		CliffBoxes.Add(M->GetBoundingBox());
		CliffXforms.AddDefaulted();
	}

	TArray<UStaticMesh*> BoulderMeshes;
	for (int32 BIdx = 1; BIdx <= 15; BIdx++)
	{
		const FString NumStr = FString::Printf(TEXT("%02d"), BIdx);
		const FString Path = FString::Printf(TEXT("/Game/LandscapePackOne/Environments/Rocks/Rocks/%s/SM_Rock_%s_FBX.SM_Rock_%s_FBX"), *NumStr, *NumStr, *NumStr);
		if (UStaticMesh* M = LoadObject<UStaticMesh>(nullptr, *Path, nullptr, LOAD_NoWarn | LOAD_Quiet)) BoulderMeshes.Add(M);
	}
	TArray<UHierarchicalInstancedStaticMeshComponent*> BoulderHisms;
	TArray<FBox> BoulderBoxes;
	TArray<TArray<FTransform>> BoulderXforms;
	for (UStaticMesh* M : BoulderMeshes)
	{
		BoulderHisms.Add(MakeHism(Owner, HoleParts, M, 380.f, 680.f, true));
		BoulderBoxes.Add(M->GetBoundingBox());
		BoulderXforms.AddDefaulted();
	}

	// Helper: add a Megascans cliff scaled to target width (m) & top height (m)
	auto AddCliff = [&](int32 MIdx, float X, float Z, float TopY, float TargetWidthM, float YawDeg, float PitchDeg = 0.f, float RollDeg = 0.f, float ZBoost = 1.15f)
	{
		if (CliffMeshes.Num() == 0) return;
		const int32 Idx = ((MIdx % CliffMeshes.Num()) + CliffMeshes.Num()) % CliffMeshes.Num();
		const FBox& B = CliffBoxes[Idx];
		const double MaxXY = FMath::Max(120.0, FMath::Max(B.GetSize().X, B.GetSize().Y));
		// Avoid blocking a dogleg with a cliff whose centre is on the coast.
		// Keep the coastline itself intact. Only omit protruding set dressing.
		if (Hole.Season.Active || Hole.IsStylizedGolf())
		{
			const float R = TargetWidthM * 0.5f;
			if (!Hole.IsClearOfPlayable(X, Z, R + 6.f)) return;
			const float Height = B.GetSize().Z / MaxXY * TargetWidthM * ZBoost;
			if ((R >= 40.f || Height >= 35.f) &&
				FMath::Abs(FVector2D::DotProduct(FVector2D(X, Z) - Tee2, Right)) < R + 60.f &&
				FVector2D::DotProduct(FVector2D(X, Z) - Tee2, Fwd) < HoleDist + R + 150.f) return;
		}
		const double S = (TargetWidthM * 100.0) / MaxXY;
		const double SZ = S * (double)ZBoost;
		const FVector Pos = Hq::ToUnreal(X, TopY, Z) - FVector(0, 0, B.Max.Z * SZ);
		CliffXforms[Idx].Add(FTransform(FRotator(PitchDeg, YawDeg, RollDeg), Pos, FVector(S, S, SZ)));
	};

	auto AddBoulder = [&](int32 MIdx, float X, float Z, float GroundY, float TargetDiamM, float YawDeg, float SinkFrac = 0.32f, float FlatZ = 0.78f)
	{
		if (BoulderMeshes.Num() == 0) return;
		const int32 Idx = ((MIdx % BoulderMeshes.Num()) + BoulderMeshes.Num()) % BoulderMeshes.Num();
		const FBox& B = BoulderBoxes[Idx];
		const double MaxXY = FMath::Max(30.0, FMath::Max(B.GetSize().X, B.GetSize().Y));
		const double S = (TargetDiamM * 100.0) / MaxXY;
		const double SZ = S * (double)FlatZ;
		if (Hole.IsStylizedGolf() && B.GetSize().Z * SZ >= 250.0 &&
			!Hole.IsClearOfPlayable(X, Z, TargetDiamM * .5f + 6.f)) return;
		const double SinkCm = B.GetSize().Z * SZ * (double)SinkFrac;
		const FVector Pos = Hq::ToUnreal(X, GroundY, Z) - FVector(0, 0, B.Min.Z * SZ + SinkCm);
		BoulderXforms[Idx].Add(FTransform(FRotator(Dice.FRandRange(-8.f, 8.f), YawDeg, Dice.FRandRange(-8.f, 8.f)), Pos, FVector(S, S, SZ)));
	};

	// Ocean surf foam mesh builder
	UProceduralMeshComponent* FoamPMC = NewObject<UProceduralMeshComponent>(Owner);
	FoamPMC->SetupAttachment(Owner->GetRootComponent());
	FoamPMC->SetMobility(EComponentMobility::Static);
	FoamPMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	FoamPMC->SetCastShadow(false);
	FoamPMC->bUseAsyncCooking = true;
	FoamPMC->RegisterComponent();
	HoleParts.Add(FoamPMC);
	FMeshBuf FoamBuf;

	auto EmitSurfFoam = [&](float X, float Z, float OutX, float OutZ, float LenM, float WideM, float ElevOff = 0.04f)
	{
		const FVector2D Out = (FVector2D(OutX, OutZ).IsNearlyZero() ? FVector2D(-1.f, 0.f) : FVector2D(OutX, OutZ).GetSafeNormal());
		const FVector2D Tan(-Out.Y, Out.X);
		const float HalfL = LenM * 0.5f;
		const float HalfW = WideM * 0.5f;
		const float FY = WL + ElevOff;
		const FVector P0 = Hq::ToUnreal(X - Tan.X * HalfL - Out.X * HalfW, FY, Z - Tan.Y * HalfL - Out.Y * HalfW);
		const FVector P1 = Hq::ToUnreal(X + Tan.X * HalfL - Out.X * HalfW, FY, Z + Tan.Y * HalfL - Out.Y * HalfW);
		const FVector P2 = Hq::ToUnreal(X + Tan.X * HalfL + Out.X * HalfW, FY, Z + Tan.Y * HalfL + Out.Y * HalfW);
		const FVector P3 = Hq::ToUnreal(X - Tan.X * HalfL + Out.X * HalfW, FY, Z - Tan.Y * HalfL + Out.Y * HalfW);
		FoamBuf.AddQuad(P0, P1, P2, P3);
	};

	// =========================================================================
	// 2. CONTINUOUS STRATIFIED MEGASCANS COASTAL CLIFF HEADLANDS & BREAKING SURF
	// =========================================================================
	TArray<FVector2D> PlacedCliffs;
	FVector2D HeroCliffSpot = Tee2 + Fwd * 108.f + Right * (-44.f);
	float HeroCliffBestDist = 1e9f;

	for (int32 iz = 3; iz < Hole.SurfaceRes - 3; iz += 2)
	for (int32 ix = 3; ix < Hole.SurfaceRes - 3; ix += 2)
	{
		const float U = (ix + 0.5f) / (float)Hole.SurfaceRes;
		const float V = (iz + 0.5f) / (float)Hole.SurfaceRes;
		const float Wx = Hole.MinX + U * Hole.Width;
		const float Wz = Hole.MinZ + V * Hole.Depth;
		const float Y = Hole.HeightAt(Wx, Wz);
		if (Y < WL - 1.2f || Y > WL + 28.0f) continue;

		float Fw, Gr, Bk, Te, Wa;
		if (!SampleSurface(Hole, Wx, Wz, Fw, Gr, Bk, Te, Wa)) continue;
		if (Fw < 5.5f || Gr < 1.50f || Te < 8.5f) continue;

		// Detect coastal edge where land drops into Atlantic ocean (wider 16m probe catches the entire left headland!)
		const float Hpx = Hole.HeightAt(Wx + 15.f, Wz);
		const float Hmx = Hole.HeightAt(Wx - 15.f, Wz);
		const float Hpz = Hole.HeightAt(Wx, Wz + 15.f);
		const float Hmz = Hole.HeightAt(Wx, Wz - 15.f);
		const float MinN = FMath::Min(FMath::Min(Hpx, Hmx), FMath::Min(Hpz, Hmz));
		if (MinN > WL + 1.25f) continue;

		bool bTooClose = false;
		for (const FVector2D& Prev : PlacedCliffs)
		{
			if (FVector2D::DistSquared(Prev, FVector2D(Wx, Wz)) < 15.5f * 15.5f) { bTooClose = true; break; }
		}
		if (bTooClose) continue;
		PlacedCliffs.Add(FVector2D(Wx, Wz));

		const FVector2D OutDir = (FVector2D(Hmx - Hpx, Hmz - Hpz).IsNearlyZero() ? -Right : FVector2D(Hmx - Hpx, Hmz - Hpz).GetSafeNormal());
		const float OutYaw = FMath::RadiansToDegrees(FMath::Atan2(OutDir.Y, OutDir.X)) + Dice.FRandRange(-32.f, 32.f);
		const float WidthM = Dice.FRandRange(22.f, 38.f);
		const float TopY = FMath::Max(Y + 1.4f, WL + Dice.FRandRange(6.5f, 13.5f));

		if (PlacedCliffs.Num() <= 110)
		{
			// Cycle primarily through the 3 most organic 3D coastal granite cliff scans (0, 1, 2) + Granite (3)
			const int32 CoastalIdx = (PlacedCliffs.Num() % 4 == 3) ? 3 : (PlacedCliffs.Num() % 3);
			AddCliff(CoastalIdx, Wx + OutDir.X * 2.0f, Wz + OutDir.Y * 2.0f, TopY, WidthM, OutYaw,
				Dice.FRandRange(-5.f, 5.f), Dice.FRandRange(-5.f, 5.f), Dice.FRandRange(1.05f, 1.38f));
			// Layered lacy breaking surf foam wrapping tightly around the cliff base
			EmitSurfFoam(Wx + OutDir.X * 8.0f, Wz + OutDir.Y * 8.0f, OutDir.X, OutDir.Y,
				Dice.FRandRange(26.f, 40.f), Dice.FRandRange(16.f, 24.f), 0.04f);
		}

		// Track a dramatic foreground cliff spot on the left flank for -HqView=cliffs
		const float AlongTee = FVector2D::DotProduct(FVector2D(Wx, Wz) - Tee2, Fwd);
		const float LatTee = FVector2D::DotProduct(FVector2D(Wx, Wz) - Tee2, Right);
		if (AlongTee > 55.f && AlongTee < 185.f && LatTee < -16.f)
		{
			const float D = FMath::Abs(AlongTee - 115.f);
			if (D < HeroCliffBestDist) { HeroCliffBestDist = D; HeroCliffSpot = FVector2D(Wx, Wz); }
		}
	}

	// =========================================================================
	// 3. DRAMATIC OFFSHORE MEGASCANS SEA STACKS & NATURAL COASTAL ROCK ARCH
	// =========================================================================
	{
		// A) 4 dramatic offshore sea stacks rising from the turquoise left bay (multi-mesh 360-degree organic massing!)
		struct FSeaStackSpec { float FwdM; float LatM; float WidthM; float TopM; int32 MeshIdx; };
		const FSeaStackSpec Stacks[] = {
			{  92.f,  -86.f, 22.f, 13.5f, 2 },
			{ 146.f,  -98.f, 26.f, 18.0f, 0 },
			{ 196.f, -132.f, 32.f, 22.5f, 1 },
			{ 275.f, -162.f, 34.f, 21.0f, 0 },
		};
		for (int32 i = 0; i < UE_ARRAY_COUNT(Stacks); i++)
		{
			const FVector2D P = Tee2 + Fwd * Stacks[i].FwdM + Right * Stacks[i].LatM;
			const float BaseYaw = TeeYawDeg + i * 73.f + 18.f;
			AddCliff(Stacks[i].MeshIdx, P.X, P.Y, WL + Stacks[i].TopM, Stacks[i].WidthM, BaseYaw, 0.f, 0.f, 1.25f);
			// Back-to-back paired cliff + lower reef shoulder so every sea stack is organic from all 360 degrees
			AddCliff((Stacks[i].MeshIdx + 1) % 3, P.X - Fwd.X * 4.f, P.Y - Fwd.Y * 4.f, WL + Stacks[i].TopM * 0.78f, Stacks[i].WidthM * 0.85f, BaseYaw + 145.f, 0.f, 0.f, 1.05f);
			const FVector2D Sub = P + Fwd * 8.5f + Right * 6.0f;
			AddCliff(2, Sub.X, Sub.Y, WL + Stacks[i].TopM * 0.42f, Stacks[i].WidthM * 0.70f, BaseYaw - 42.f, 0.f, 0.f, 0.85f);
			// Organic lacy surf collar around each sea stack
			EmitSurfFoam(P.X, P.Y, 1.f, 0.f, Stacks[i].WidthM * 1.55f, Stacks[i].WidthM * 1.55f, 0.045f);
		}

		// A2) Explicit left-shoreline cliff sweep from Tee 1 (-25m) to Lighthouse (+145m) so zero smooth grassy edge meets the sea!
		for (float Along = -20.f; Along <= 148.f; Along += 16.f)
		{
			for (float Lat = -24.f; Lat >= -115.f; Lat -= 4.f)
			{
				const FVector2D SP = Tee2 + Fwd * Along + Right * Lat;
				const float SY = Hole.HeightAt(SP.X, SP.Y);
				if (SY <= WL + 2.2f)
				{
					bool bNear = false;
					for (const FVector2D& Prev : PlacedCliffs)
						if (FVector2D::DistSquared(Prev, SP) < 14.f * 14.f) { bNear = true; break; }
					if (!bNear)
					{
						PlacedCliffs.Add(SP);
						const int32 CIdx = PlacedCliffs.Num() % 3;
						const float TopY = FMath::Max(SY + 2.8f, WL + Dice.FRandRange(5.5f, 9.5f));
						AddCliff(CIdx, SP.X, SP.Y, TopY, Dice.FRandRange(22.f, 32.f), TeeYawDeg + Dice.FRandRange(-45.f, 45.f), 0.f, 0.f, 1.05f);
						EmitSurfFoam(SP.X - Right.X * 8.f, SP.Y - Right.Y * 8.f, -Right.X, -Right.Y, Dice.FRandRange(24.f, 36.f), Dice.FRandRange(15.f, 22.f), 0.04f);
					}
					break;
				}
			}
		}

		// B) Subtle distant misty coastal peninsulas (1600-2000m out — soft Pebble Beach horizon silhouette!)
		{
			const FVector2D CapeL = Tee2 + Fwd * 1620.f + Right * (-920.f);
			// Pass 3: Dramatic vertical stratified coastal sea-stack headlands (ZERO flat pancake slab!)
			AddCliff(1, CapeL.X, CapeL.Y, WL + 72.f, 220.f, TeeYawDeg + 18.f, 0.f, 0.f, 0.88f);
			AddCliff(0, CapeL.X + Right.X * 145.f - Fwd.X * 40.f, CapeL.Y + Right.Y * 145.f - Fwd.Y * 40.f, WL + 52.f, 155.f, TeeYawDeg + 132.f, 0.f, 0.f, 0.94f);
			AddCliff(2, CapeL.X - Right.X * 120.f + Fwd.X * 65.f, CapeL.Y - Right.Y * 120.f + Fwd.Y * 65.f, WL + 44.f, 140.f, TeeYawDeg - 52.f, 0.f, 0.f, 0.84f);
			const FVector2D CapeR = Tee2 + Fwd * 1950.f + Right * 260.f;
			AddCliff(2, CapeR.X, CapeR.Y, WL + 58.f, 195.f, TeeYawDeg - 58.f, 0.f, 0.f, 0.84f);
		}
	}

	// =========================================================================
	// 4. HEADLAND LIGHTHOUSE, KEEPER'S COTTAGE & STONE PARAPET (ARCHITECTURAL 32-SEG MESH)
	// =========================================================================
	// Monumental layered Megascans coastal granite escarpment along the visible left ocean cliff edge!
	if (!Hole.bBlock)
	{
		// Pass 3 R2: Continuous 3-layer monumental overlapping Megascans coastal cliff escarpment!
		const float EscarpSpots[][4] = {
			{  24.f, -34.f, 28.f,  12.f },
			{  48.f, -40.f, 34.f, -16.f },
			{  76.f, -46.f, 38.f,  18.f },
			{ 106.f, -52.f, 44.f, -14.f },
			{ 138.f, -58.f, 48.f,  22.f },
			{ 174.f, -64.f, 54.f, -18.f },
			{ 212.f, -70.f, 58.f,  15.f },
			{ 252.f, -76.f, 62.f, -20.f },
			{ 296.f, -84.f, 68.f,  24.f },
		};
		for (int32 ei = 0; ei < 9; ei++)
		{
			FVector2D EP = Tee2 + Fwd * EscarpSpots[ei][0] + Right * EscarpSpots[ei][1];
			if (Hole.FindClearLandmarkSpot(EP, -Right, 16.f, EP, 70.f))
			{
				const float EY = FMath::Max(Hole.HeightAt(EP.X, EP.Y) + 14.0f, WL + 26.f + ei * 3.8f);
				AddCliff(ei % 3, EP.X, EP.Y, EY, EscarpSpots[ei][2], TeeYawDeg + EscarpSpots[ei][3], 0.f, 0.f, 1.38f);
				EmitSurfFoam(EP.X - Right.X * 16.f, EP.Y - Right.Y * 16.f, -Right.X, -Right.Y, 48.f, 28.f, 0.05f);
				Hole.AddLandmarkExclusion(EP.X, EP.Y, 15.f);
			}
		}
		// Dense coastal golden fescue grass tufts breaking up smooth hills & framing tee edges!
		{
			TArray<UStaticMesh*> CoastGrass;
			for (const TCHAR* GP : { TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch.SM_Grass_patch"), TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch_02.SM_Grass_patch_02"), TEXT("/Game/DRUID_THRONE/MESHES/SM_Grass_patch_03.SM_Grass_patch_03") })
			{
				if (UStaticMesh* GM = LoadObject<UStaticMesh>(nullptr, GP, nullptr, LOAD_NoWarn | LOAD_Quiet)) CoastGrass.Add(GM);
			}
			if (!Hole.bCartoon && CoastGrass.Num() > 0)
			{
				TArray<UHierarchicalInstancedStaticMeshComponent*> CGComps;
				TArray<TArray<FTransform>> CGXfs;
				for (UStaticMesh* GM : CoastGrass)
				{
					UHierarchicalInstancedStaticMeshComponent* H = NewObject<UHierarchicalInstancedStaticMeshComponent>(Owner);
					H->SetupAttachment(Owner->GetRootComponent());
					H->SetMobility(EComponentMobility::Static);
					H->SetCollisionEnabled(ECollisionEnabled::NoCollision);
					H->SetStaticMesh(GM);
					H->SetCastShadow(false);
					H->SetCullDistances(0, 26000);
					H->RegisterComponent();
					HoleParts.Add(H);
					CGComps.Add(H);
					CGXfs.AddDefaulted();
				}
				for (int32 K = 0; K < 2600; K++)
				{
					const float FwdM = Dice.FRandRange(4.f, FMath::Min(FVector2D::Distance(Tee2, Pin2) * 0.92f, 240.f));
					const float LatM = Dice.FRandRange(-42.f, 76.f);
					const FVector2D P = Tee2 + Fwd * FwdM + Right * LatM;
					const float U = (P.X - Hole.MinX) / Hole.Width;
					const float V = (P.Y - Hole.MinZ) / Hole.Depth;
					if (U <= 0.01f || V <= 0.01f || U >= 0.99f || V >= 0.99f) continue;
					const int32 SI = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
					if (SI + 3 >= Hole.SurfaceA.Num() || SI + 1 >= Hole.SurfaceB.Num()) continue;
					const float Fw = (Hole.SurfaceA[SI] - 128) / 10.f;
					const float Gr = Hole.SurfaceA[SI + 1] / 100.f;
					const float Bk = Hole.SurfaceA[SI + 2] / 100.f;
					const float Te = (Hole.SurfaceA[SI + 3] - 128) / 10.f;
					const float Wa = Hole.SurfaceB[SI + 1] / 100.f;
					if (Fw < 1.8f || Te < 2.2f || Gr < 1.20f || Bk < 1.15f || Wa < 1.05f) continue;
					const float Y = Hole.HeightAt(P.X, P.Y);
					if (Y < WL + 1.0f) continue;
					const int32 Gi = K % CoastGrass.Num();
					const FBox Box = CoastGrass[Gi]->GetBoundingBox();
					const float S = (Dice.FRandRange(0.28f, 0.58f) * 100.f) / FMath::Max(10.f, (float)(Box.Max.Z - Box.Min.Z));
					CGXfs[Gi].Add(FTransform(FRotator(Dice.FRandRange(-6.f, 6.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-6.f, 6.f)), Hq::ToUnreal(P.X, Y - 0.08f, P.Y) - FVector(0.f, 0.f, Box.Min.Z * S), FVector(S * Dice.FRandRange(2.4f, 4.0f), S * Dice.FRandRange(2.4f, 4.0f), S)));
				}
				for (int32 i = 0; i < CGComps.Num(); i++) if (CGXfs[i].Num() > 0) CGComps[i]->AddInstances(CGXfs[i], false);
			}
		}
	}
	FVector2D LhPos = Tee2 + Fwd * FMath::Clamp(HoleDist * 0.34f, 110.f, 162.f) + Right * (-52.f);
	Hole.FindClearLandmarkSpot(LhPos, -Right + Fwd * 0.25f, 24.f, LhPos, 140.f);
	Hole.AddLandmarkExclusion(LhPos.X, LhPos.Y, 26.f);
	const float LhTerrainY = Hole.HeightAt(LhPos.X, LhPos.Y);
	const float LhY = FMath::Max(LhTerrainY + 2.5f, WL + 13.8f);
	{
		// Anchor the lighthouse on a monumental overlapping Megascans granite headland promontory!
		AddCliff(0, LhPos.X, LhPos.Y, LhY + 0.6f, 38.f, TeeYawDeg + 25.f, 0.f, 0.f, 1.18f);
		AddCliff(1, LhPos.X - Right.X * 11.f + Fwd.X * 6.f, LhPos.Y - Right.Y * 11.f + Fwd.Y * 6.f, LhY - 1.2f, 30.f, TeeYawDeg - 48.f, 0.f, 0.f, 1.12f);
		AddCliff(2, LhPos.X + Right.X * 10.f - Fwd.X * 8.f, LhPos.Y + Right.Y * 10.f - Fwd.Y * 8.f, LhY - 1.6f, 26.f, TeeYawDeg + 110.f, 0.f, 0.f, 1.05f);
		EmitSurfFoam(LhPos.X - Right.X * 18.f, LhPos.Y - Right.Y * 18.f, -Right.X, -Right.Y, 46.f, 28.f, 0.05f);
		EmitSurfFoam(LhPos.X + Fwd.X * 16.f - Right.X * 12.f, LhPos.Y + Fwd.Y * 16.f - Right.Y * 12.f, Fwd.X - Right.X, Fwd.Y - Right.Y, 38.f, 24.f, 0.045f);

		UProceduralMeshComponent* LhPMC = NewObject<UProceduralMeshComponent>(Owner);
		LhPMC->SetupAttachment(Owner->GetRootComponent());
		LhPMC->SetMobility(EComponentMobility::Static);
		LhPMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		LhPMC->SetCastShadow(true);
		LhPMC->bUseAsyncCooking = true;
		LhPMC->RegisterComponent();
		HoleParts.Add(LhPMC);

		FMeshBuf BWhite, BRed, BSlate, BRock, BIron, BGlow;
		const FVector BaseU = Hq::ToUnreal(LhPos.X, LhY, LhPos.Y);

		// A) Battered granite foundation plinth & stepped masonry base
		BRock.AddSmoothFrustum(BaseU + FVector(0, 0, -280.f), 540.f, 440.f, 460.f, 16, true, false, 6.f, 2.f);
		BRock.AddSmoothFrustum(BaseU + FVector(0, 0, 175.f),  445.f, 415.f,  65.f, 32, true, false, 6.f, 0.6f);

		// B) Smooth 32-segment tapered masonry tower (23.5m tall above plinth) with heritage crimson bands
		const float Z0 = 235.f;
		BWhite.AddSmoothFrustum(BaseU + FVector(0, 0, Z0),          395.f, 350.f, 560.f, 32, false, false, 6.f, 2.5f);
		// Pass 3: Stately classic white-washed stone coastal lighthouse (zero toy candy-striped cone!)
		BWhite.AddSmoothFrustum(BaseU + FVector(0, 0, Z0 + 560.f),  350.f, 322.f, 360.f, 32, false, false, 6.f, 1.5f);
		BWhite.AddSmoothFrustum(BaseU + FVector(0, 0, Z0 + 920.f),  322.f, 282.f, 520.f, 32, false, false, 6.f, 2.2f);
		BWhite.AddSmoothFrustum(BaseU + FVector(0, 0, Z0 + 1440.f), 282.f, 256.f, 340.f, 32, false, false, 6.f, 1.4f);
		BWhite.AddSmoothFrustum(BaseU + FVector(0, 0, Z0 + 1780.f), 256.f, 240.f, 210.f, 32, true,  false, 6.f, 1.0f);

		// Subtle stone stringcourses & 16 corbeled stone brackets supporting the cantilevered gallery
		BRock.AddSmoothFrustum(BaseU + FVector(0, 0, Z0 + 550.f),  356.f, 356.f, 26.f, 32, true, true);
		BRock.AddSmoothFrustum(BaseU + FVector(0, 0, Z0 + 1430.f), 288.f, 288.f, 26.f, 32, true, true);
		const float GalZ = Z0 + 1990.f;
		for (int32 b = 0; b < 16; b++)
		{
			const float Ang = ((float)b / 16.f) * UE_TWO_PI;
			const float Ca = FMath::Cos(Ang), Sa = FMath::Sin(Ang);
			const FVector BrkPos = BaseU + FVector(Ca * 278.f, Sa * 278.f, GalZ - 42.f);
			BRock.AddBox(BrkPos, FVector(46.f, 16.f, 44.f), FRotator(14.f, FMath::RadiansToDegrees(Ang), 0.f));
		}

		// C) Cantilevered dark-slate gallery deck + 24 iron stanchion posts + double circular railings
		BSlate.AddSmoothFrustum(BaseU + FVector(0, 0, GalZ),       342.f, 348.f, 48.f, 32, true, true);
		for (int32 s = 0; s < 24; s++)
		{
			const float Ang = ((float)s / 24.f) * UE_TWO_PI;
			const float Ca = FMath::Cos(Ang), Sa = FMath::Sin(Ang);
			BIron.AddBox(BaseU + FVector(Ca * 328.f, Sa * 328.f, GalZ + 112.f), FVector(5.f, 5.f, 68.f), FRotator(0.f, FMath::RadiansToDegrees(Ang), 0.f));
			// Rail segments connecting post s to post s+1
			const float Ang2 = ((float)(s + 1) / 24.f) * UE_TWO_PI;
			const FVector P1(Ca * 328.f, Sa * 328.f, 0.f);
			const FVector P2(FMath::Cos(Ang2) * 328.f, FMath::Sin(Ang2) * 328.f, 0.f);
			const FVector Mid = (P1 + P2) * 0.5f;
			const float SegHalf = FVector::Dist(P1, P2) * 0.52f;
			const float SegYaw = FMath::RadiansToDegrees(FMath::Atan2(P2.Y - P1.Y, P2.X - P1.X));
			BIron.AddBox(BaseU + Mid + FVector(0, 0, GalZ + 174.f), FVector(SegHalf, 5.5f, 5.5f), FRotator(0.f, SegYaw, 0.f));
			BIron.AddBox(BaseU + Mid + FVector(0, 0, GalZ + 115.f), FVector(SegHalf, 4.0f, 4.0f), FRotator(0.f, SegYaw, 0.f));
		}

		// D) Glazed Lantern Room: parapet base + 12 dark-iron mullions + glowing Fresnel beacon core + ribbed cupola dome + finial
		const float LanZ = GalZ + 48.f;
		BSlate.AddSmoothFrustum(BaseU + FVector(0, 0, LanZ),         215.f, 210.f,  92.f, 24, true, false);
		BGlow.AddSmoothFrustum( BaseU + FVector(0, 0, LanZ + 90.f),  176.f, 176.f, 250.f, 24, true, false);
		for (int32 m = 0; m < 12; m++)
		{
			const float Ang = ((float)m / 12.f) * UE_TWO_PI;
			const float Ca = FMath::Cos(Ang), Sa = FMath::Sin(Ang);
			BIron.AddBox(BaseU + FVector(Ca * 198.f, Sa * 198.f, LanZ + 215.f), FVector(6.f, 6.f, 130.f), FRotator(0.f, FMath::RadiansToDegrees(Ang), 0.f));
		}
		BSlate.AddSmoothFrustum(BaseU + FVector(0, 0, LanZ + 336.f), 228.f, 232.f,  34.f, 24, true, true);
		BSlate.AddSmoothDome(   BaseU + FVector(0, 0, LanZ + 368.f), 212.f, 185.f,  24, 10);
		// Weathervane ball finial & lightning spire
		BIron.AddSmoothFrustum(BaseU + FVector(0, 0, LanZ + 545.f),  24.f,  18.f,  32.f, 12, true, true);
		BIron.AddSmoothFrustum(BaseU + FVector(0, 0, LanZ + 575.f),   9.f,   2.f, 155.f, 10, true, false);

		// Recessed stone doorway + slit windows on the tower shaft (facing toward the course)
		const float DoorYaw = FMath::RadiansToDegrees(FMath::Atan2(Right.X, -Right.Y));
		const FQuat DoorQ(FRotator(0.f, DoorYaw, 0.f));
		BRock.AddBox(BaseU + DoorQ.RotateVector(FVector(385.f, 0.f, Z0 + 130.f)), FVector(38.f, 74.f, 130.f), FRotator(0.f, DoorYaw, 0.f));
		BIron.AddBox(BaseU + DoorQ.RotateVector(FVector(415.f, 0.f, Z0 + 120.f)), FVector(12.f, 54.f, 112.f), FRotator(0.f, DoorYaw, 0.f));
		for (float WinZ : { Z0 + 720.f, Z0 + 1220.f })
		{
			BIron.AddBox(BaseU + DoorQ.RotateVector(FVector(315.f, 0.f, WinZ)), FVector(28.f, 26.f, 52.f), FRotator(0.f, DoorYaw, 0.f));
			BGlow.AddBox(BaseU + DoorQ.RotateVector(FVector(335.f, 0.f, WinZ)), FVector(10.f, 18.f, 42.f), FRotator(0.f, DoorYaw, 0.f));
		}

		// E) Authentic Coastal Stone Keeper's Cottage with true pitched slate gable roof, overhanging eaves, chimney & warm-lit windows
		const FVector2D Cot2 = LhPos + Right * 11.2f - Fwd * 4.5f;
		const float CotY = FMath::Max(Hole.HeightAt(Cot2.X, Cot2.Y), LhY - 0.8f);
		const FVector CotU = Hq::ToUnreal(Cot2.X, CotY, Cot2.Y);
		const float CotYaw = TeeYawDeg + 22.f;
		const FQuat CotQ(FRotator(0.f, CotYaw, 0.f));
		auto CotPt = [&](float lx, float ly, float lz) { return CotU + CotQ.RotateVector(FVector(lx, ly, lz)); };

		// Stone foundation plinth + whitewashed cottage walls
		BRock.AddBox(CotPt(0.f, 0.f, -20.f),  FVector(520.f, 340.f, 110.f), FRotator(0.f, CotYaw, 0.f));
		BWhite.AddBox(CotPt(0.f, 0.f, 230.f), FVector(490.f, 315.f, 170.f), FRotator(0.f, CotYaw, 0.f));

		// Triangular gable end walls (+X and -X ends)
		const float WallTop = 400.f, RidgeZ = 625.f, HalfL = 490.f, HalfW = 315.f;
		BWhite.AddTri(CotPt( HalfL, -HalfW, WallTop), CotPt( HalfL,  HalfW, WallTop), CotPt( HalfL, 0.f, RidgeZ), FVector2D(0,0), FVector2D(1,0), FVector2D(0.5f,1));
		BWhite.AddTri(CotPt(-HalfL,  HalfW, WallTop), CotPt(-HalfL, -HalfW, WallTop), CotPt(-HalfL, 0.f, RidgeZ), FVector2D(0,0), FVector2D(1,0), FVector2D(0.5f,1));

		// Pitched slate gable roof planes with generous coastal eaves overhang (50cm overhang!)
		const float EaveL = 545.f, EaveW = 375.f, EaveZ = 372.f, RoofThick = 24.f;
		const float SlopeLen = FMath::Sqrt(EaveW * EaveW + (RidgeZ - EaveZ) * (RidgeZ - EaveZ));
		const float RoofRollDeg = FMath::RadiansToDegrees(FMath::Atan2(RidgeZ - EaveZ, EaveW));
		BSlate.AddBox(CotPt(0.f,  EaveW * 0.5f, (EaveZ + RidgeZ) * 0.5f + 12.f), FVector(EaveL, SlopeLen * 0.52f, RoofThick * 0.5f),
			(CotQ * FQuat(FRotator(0.f, 0.f, -RoofRollDeg))).Rotator());
		BSlate.AddBox(CotPt(0.f, -EaveW * 0.5f, (EaveZ + RidgeZ) * 0.5f + 12.f), FVector(EaveL, SlopeLen * 0.52f, RoofThick * 0.5f),
			(CotQ * FQuat(FRotator(0.f, 0.f,  RoofRollDeg))).Rotator());
		// Ridge cap + granite chimney stack + terracotta-dark chimney pot
		BSlate.AddBox(CotPt(0.f, 0.f, RidgeZ + 18.f), FVector(EaveL + 4.f, 22.f, 18.f), FRotator(0.f, CotYaw, 0.f));
		BRock.AddBox( CotPt(310.f, -110.f, 610.f), FVector(58.f, 58.f, 175.f), FRotator(0.f, CotYaw, 0.f));
		BSlate.AddBox(CotPt(310.f, -110.f, 795.f), FVector(68.f, 68.f,  16.f), FRotator(0.f, CotYaw, 0.f));
		BIron.AddSmoothFrustum(CotPt(310.f, -110.f, 808.f), 20.f, 16.f, 48.f, 10, true, false);

		// Recessed timber-framed warm-lit cottage windows & front doorway
		for (float Wx : { -240.f, 0.f, 240.f })
		{
			for (float Side : { -1.f, 1.f })
			{
				BIron.AddBox(CotPt(Wx, Side * 318.f, 240.f), FVector(52.f, 10.f, 64.f), FRotator(0.f, CotYaw, 0.f));
				BGlow.AddBox(CotPt(Wx, Side * 324.f, 240.f), FVector(40.f,  6.f, 52.f), FRotator(0.f, CotYaw, 0.f));
			}
		}

		// F) Old Head style secondary small whitewashed signal house + low weathered headland stone wall
		{
			const FVector2D Out2 = LhPos - Right * 7.8f + Fwd * 5.2f;
			const float OutY = FMath::Max(Hole.HeightAt(Out2.X, Out2.Y), LhY - 1.2f);
			const FVector OutU = Hq::ToUnreal(Out2.X, OutY, Out2.Y);
			const float OutYaw = TeeYawDeg - 15.f;
			const FQuat OutQ(FRotator(0.f, OutYaw, 0.f));
			auto OPt = [&](float lx, float ly, float lz) { return OutU + OutQ.RotateVector(FVector(lx, ly, lz)); };
			BRock.AddBox( OPt(0.f, 0.f, -20.f), FVector(280.f, 210.f, 95.f), FRotator(0.f, OutYaw, 0.f));
			BWhite.AddBox(OPt(0.f, 0.f, 165.f), FVector(260.f, 195.f, 125.f), FRotator(0.f, OutYaw, 0.f));
			BSlate.AddBox(OPt(0.f, 0.f, 305.f), FVector(285.f, 220.f,  26.f), FRotator(0.f, OutYaw, 0.f));
			// Low weathered stone courtyard parapet wall connecting lighthouse compound
			for (int32 w = 0; w < 9; w++)
			{
				const float Frac = (float)w / 8.f;
				const float Ang = FMath::Lerp(-0.6f, 2.2f, Frac);
				const FVector2D WP = LhPos + Right * (FMath::Cos(Ang) * 14.5f) + Fwd * (FMath::Sin(Ang) * 14.5f);
				const float WY = FMath::Max(Hole.HeightAt(WP.X, WP.Y), LhY - 1.5f);
				BRock.AddBox(Hq::ToUnreal(WP.X, WY + 0.55f, WP.Y), FVector(125.f, 28.f, 65.f), FRotator(0.f, FMath::RadiansToDegrees(Ang) + 90.f, 0.f));
			}
		}

		// Commit all 6 architectural sections
		UMaterialInstanceDynamic* BeaconMat = MatEmissive ? UMaterialInstanceDynamic::Create(MatEmissive, Owner) : nullptr;
		if (BeaconMat)
		{
			BeaconMat->SetVectorParameterValue(TEXT("Color"), FLinearColor(1.0f, 0.76f, 0.32f, 1.f));
			BeaconMat->SetScalarParameterValue(TEXT("Strength"), 9.5f);
		}
		BRock.Commit( LhPMC, 0, MatRock);
		BWhite.Commit(LhPMC, 1, MatWhite);
		BRed.Commit(  LhPMC, 2, MatRed);
		BSlate.Commit(LhPMC, 3, MatSlate);
		BIron.Commit( LhPMC, 4, MatDarkTimber);
		BGlow.Commit( LhPMC, 5, BeaconMat ? (UMaterialInterface*)BeaconMat : MatWhite);

		// Warm beacon PointLight inside the lighthouse lantern room
		UPointLightComponent* BeaconLight = NewObject<UPointLightComponent>(Owner);
		BeaconLight->SetupAttachment(Owner->GetRootComponent());
		BeaconLight->SetMobility(EComponentMobility::Static);
		BeaconLight->SetWorldLocation(BaseU + FVector(0, 0, LanZ + 220.f));
		BeaconLight->SetLightColor(FLinearColor(1.0f, 0.84f, 0.48f));
		BeaconLight->SetIntensity(38000.f);
		BeaconLight->SetAttenuationRadius(3600.f);
		BeaconLight->SetCastShadows(false);
		BeaconLight->RegisterComponent();
		HoleParts.Add(BeaconLight);
	}

	// =========================================================================
	// 5. SLEEK COASTAL SAILBOATS IN THE ATLANTIC BAY & SOARING SEABIRDS
	// =========================================================================
	{
		auto BuildSailboat = [&](const FVector2D& Pos2, float ScaleM, float YawDeg, float HeelDeg)
		{
			UProceduralMeshComponent* BoatPMC = NewObject<UProceduralMeshComponent>(Owner);
			BoatPMC->SetupAttachment(Owner->GetRootComponent());
			BoatPMC->SetMobility(EComponentMobility::Static);
			BoatPMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			BoatPMC->SetCastShadow(true);
			BoatPMC->RegisterComponent();
			HoleParts.Add(BoatPMC);

			FMeshBuf BHull, BDeck, BMast, BSail, BTrim;
			const FVector Origin = Hq::ToUnreal(Pos2.X, WL, Pos2.Y);
			const FQuat Q(FRotator(0.f, YawDeg, HeelDeg));
			const float S = ScaleM * 100.f; // 1.0 = ~12m coastal yacht
			auto Pt = [&](float lx, float ly, float lz) { return Origin + Q.RotateVector(FVector(lx * S, ly * S, lz * S)); };

			// Sleek curved yacht hull (tapered bow + sculpted transom)
			const float Stations[5] = { -0.52f, -0.25f, 0.05f, 0.34f, 0.58f };
			const float HalfBeams[5] = { 0.11f,  0.17f, 0.18f, 0.12f, 0.008f };
			const float DeckZ[5]     = { 0.12f,  0.11f, 0.115f, 0.13f, 0.16f };
			const float KeelZ[5]     = { -0.02f, -0.05f, -0.06f, -0.04f, 0.02f };
			for (int32 i = 0; i < 4; i++)
			{
				// Starboard & port hull sides
				BHull.AddQuad(Pt(Stations[i], HalfBeams[i], KeelZ[i]), Pt(Stations[i+1], HalfBeams[i+1], KeelZ[i+1]),
				              Pt(Stations[i+1], HalfBeams[i+1], DeckZ[i+1]), Pt(Stations[i], HalfBeams[i], DeckZ[i]));
				BHull.AddQuad(Pt(Stations[i+1], -HalfBeams[i+1], KeelZ[i+1]), Pt(Stations[i], -HalfBeams[i], KeelZ[i]),
				              Pt(Stations[i], -HalfBeams[i], DeckZ[i]), Pt(Stations[i+1], -HalfBeams[i+1], DeckZ[i+1]));
				// Teak deck
				BDeck.AddQuad(Pt(Stations[i], -HalfBeams[i], DeckZ[i]), Pt(Stations[i], HalfBeams[i], DeckZ[i]),
				              Pt(Stations[i+1], HalfBeams[i+1], DeckZ[i+1]), Pt(Stations[i+1], -HalfBeams[i+1], DeckZ[i+1]));
			}
			// Transom stern + sleek low cabin house
			BHull.AddQuad(Pt(Stations[0], -HalfBeams[0], KeelZ[0]), Pt(Stations[0], HalfBeams[0], KeelZ[0]),
			              Pt(Stations[0], HalfBeams[0], DeckZ[0]), Pt(Stations[0], -HalfBeams[0], DeckZ[0]));
			BHull.AddBox(Pt(-0.04f, 0.f, 0.165f), FVector(0.22f * S, 0.105f * S, 0.05f * S), Q.Rotator());
			BTrim.AddBox(Pt(-0.04f, 0.f, 0.175f), FVector(0.18f * S, 0.108f * S, 0.018f * S), Q.Rotator());

			// Mast & boom
			BMast.AddSmoothFrustum(Pt(0.06f, 0.f, 0.12f), 0.014f * S, 0.008f * S, 1.28f * S, 10, true, false);
			BMast.AddBox(Pt(-0.18f, 0.f, 0.30f), FVector(0.25f * S, 0.010f * S, 0.012f * S), Q.Rotator());

			// Billowing curved mainsail + jib (double-sided for clean lighting from any angle!)
			const FVector MastTop = Pt(0.06f, 0.f, 1.36f);
			const FVector MastBot = Pt(0.06f, 0.f, 0.31f);
			const FVector BoomEnd = Pt(-0.42f, 0.09f, 0.31f);
			const FVector MainMid = Pt(-0.14f, 0.11f, 0.80f);
			BSail.AddTri(MastBot, BoomEnd, MainMid, FVector2D(0,0), FVector2D(1,0), FVector2D(0.5f,0.5f));
			BSail.AddTri(MastBot, MainMid, MastTop, FVector2D(0,0), FVector2D(0.5f,0.5f), FVector2D(0,1));
			BSail.AddTri(BoomEnd, MastBot, MainMid, FVector2D(1,0), FVector2D(0,0), FVector2D(0.5f,0.5f));
			BSail.AddTri(MainMid, MastBot, MastTop, FVector2D(0.5f,0.5f), FVector2D(0,0), FVector2D(0,1));

			const FVector BowTip  = Pt(0.56f, 0.f, 0.18f);
			const FVector JibTop  = Pt(0.08f, 0.f, 1.24f);
			const FVector JibClew = Pt(0.12f, 0.08f, 0.30f);
			const FVector JibMid  = Pt(0.30f, 0.07f, 0.62f);
			BSail.AddTri(BowTip, JibClew, JibMid, FVector2D(0,0), FVector2D(1,0), FVector2D(0.5f,0.5f));
			BSail.AddTri(BowTip, JibMid, JibTop, FVector2D(0,0), FVector2D(0.5f,0.5f), FVector2D(0,1));
			BSail.AddTri(JibClew, BowTip, JibMid, FVector2D(1,0), FVector2D(0,0), FVector2D(0.5f,0.5f));
			BSail.AddTri(JibMid, BowTip, JibTop, FVector2D(0.5f,0.5f), FVector2D(0,0), FVector2D(0,1));

			BHull.Commit(BoatPMC, 0, MatWhite);
			BDeck.Commit(BoatPMC, 1, MatTimber);
			BMast.Commit(BoatPMC, 2, MatDarkTimber);
			BSail.Commit(BoatPMC, 3, MatWhite);
			BTrim.Commit(BoatPMC, 4, MatSlate);
			// Subtle wake foam behind yacht
			EmitSurfFoam(Pos2.X, Pos2.Y, Fwd.X, Fwd.Y, ScaleM * 1.4f, ScaleM * 0.7f, 0.035f);
		};

		BuildSailboat(Tee2 + Fwd * 118.f + Right * (-114.f), 12.5f, TeeYawDeg + 42.f, 7.f);
		BuildSailboat(Tee2 + Fwd * 295.f + Right * (-215.f), 14.0f, TeeYawDeg - 52.f, -6.f);

		// Graceful soaring gull silhouettes banking high over the cliffs & bay
		UProceduralMeshComponent* BirdPMC = NewObject<UProceduralMeshComponent>(Owner);
		BirdPMC->SetupAttachment(Owner->GetRootComponent());
		BirdPMC->SetMobility(EComponentMobility::Static);
		BirdPMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		BirdPMC->SetCastShadow(false);
		BirdPMC->RegisterComponent();
		HoleParts.Add(BirdPMC);
		FMeshBuf BirdBuf;
		for (int32 b = 0; b < 11; b++)
		{
			const FVector2D BP = Tee2 + Fwd * Dice.FRandRange(95.f, 270.f) + Right * Dice.FRandRange(-135.f, -25.f);
			const float BY = WL + Dice.FRandRange(28.f, 58.f);
			const FVector Ctr = Hq::ToUnreal(BP.X, BY, BP.Y);
			const float Yaw = Dice.FRandRange(0.f, 360.f);
			const FQuat Q(FRotator(Dice.FRandRange(-8.f, 8.f), Yaw, Dice.FRandRange(-18.f, 18.f)));
			const float Span = Dice.FRandRange(105.f, 150.f);
			const FVector Nose = Ctr + Q.RotateVector(FVector(Span * 0.28f, 0.f, 0.f));
			const FVector Tail = Ctr + Q.RotateVector(FVector(-Span * 0.30f, 0.f, 0.f));
			const FVector MidL = Ctr + Q.RotateVector(FVector(Span * 0.05f, -Span * 0.45f, Span * 0.16f));
			const FVector TipL = Ctr + Q.RotateVector(FVector(-Span * 0.14f, -Span * 0.95f, Span * 0.04f));
			const FVector MidR = Ctr + Q.RotateVector(FVector(Span * 0.05f,  Span * 0.45f, Span * 0.16f));
			const FVector TipR = Ctr + Q.RotateVector(FVector(-Span * 0.14f,  Span * 0.95f, Span * 0.04f));
			BirdBuf.AddTri(Nose, MidL, Tail, FVector2D(0,0), FVector2D(1,0), FVector2D(0,1));
			BirdBuf.AddTri(MidL, TipL, Tail, FVector2D(0,0), FVector2D(1,0), FVector2D(0,1));
			BirdBuf.AddTri(Nose, Tail, MidR, FVector2D(0,0), FVector2D(1,0), FVector2D(0,1));
			BirdBuf.AddTri(MidR, Tail, TipR, FVector2D(0,0), FVector2D(1,0), FVector2D(0,1));
		}
		BirdBuf.Commit(BirdPMC, 0, MatWhite);
	}

	// =========================================================================
	// 6. SCULPTED COASTAL BOULDERS (LandscapePackOne SM_Rock_01..15 — ZERO PRIMITIVES!)
	// =========================================================================
	if (BoulderMeshes.Num() > 0)
	{
		// A) Natural weathered coastal boulder clusters framing the tee overlook flanks (low & scenic, never blocking ocean!)
		for (int32 i = 0; i < 6; i++)
		{
			const float Side = (i < 3) ? -1.f : 1.f;
			const float Lat = Side * Dice.FRandRange(10.5f, 16.5f);
			const float FwdOff = Dice.FRandRange(11.f, 28.f);
			const FVector2D P = Tee2 + Fwd * FwdOff + Right * Lat;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(Hole, P.X, P.Y, Fw, Gr, Bk, Te, Wa)) continue;
			if (Fw < 2.8f || Te < 5.5f || Wa < 1.05f) continue;
			const float GY = Hole.HeightAt(P.X, P.Y);
			const float Diam = Dice.FRandRange(1.4f, 2.8f);
			AddBoulder(i * 3, P.X, P.Y, GY, Diam, Dice.FRandRange(0.f, 360.f), 0.36f, 0.65f);
			AddBoulder(i * 3 + 1, P.X + Dice.FRandRange(-1.4f, 1.4f), P.Y + Dice.FRandRange(-1.4f, 1.4f), GY, Diam * 0.58f, Dice.FRandRange(0.f, 360.f), 0.38f, 0.62f);
		}

		// B) Coastal rock outcrops along bunker lips, cliff rims & rough hill slopes across the hole
		int32 BCount = 0;
		for (int32 Attempt = 0; Attempt < 900 && BCount < 65; Attempt++)
		{
			const float U = Dice.FRandRange(0.06f, 0.94f);
			const float V = Dice.FRandRange(0.06f, 0.94f);
			const float Wx = Hole.MinX + U * Hole.Width;
			const float Wz = Hole.MinZ + V * Hole.Depth;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(Hole, Wx, Wz, Fw, Gr, Bk, Te, Wa)) continue;
			if (Fw < 4.5f || Gr < 1.45f || Te < 9.5f) continue;
			const float GY = Hole.HeightAt(Wx, Wz);
			if (GY < WL + 0.4f) continue;
			const bool bNearCliff = (Wa < 1.38f);
			const bool bNearBunker = (Bk > 1.14f && Bk < 1.75f);
			const float Slope = FMath::Abs(Hole.HeightAt(Wx + 3.f, Wz) - Hole.HeightAt(Wx - 3.f, Wz))
			                  + FMath::Abs(Hole.HeightAt(Wx, Wz + 3.f) - Hole.HeightAt(Wx, Wz - 3.f));
			if (!bNearCliff && !bNearBunker && Slope < 1.45f) continue;
			const float Diam = bNearCliff ? Dice.FRandRange(2.2f, 5.2f) : Dice.FRandRange(1.2f, 3.0f);
			AddBoulder(Attempt, Wx, Wz, GY, Diam, Dice.FRandRange(0.f, 360.f), 0.34f, 0.72f);
			BCount++;
		}
	}

	// =========================================================================
	// 7. WIND-SCULPTED COASTAL PINES/CYPRESSES & COASTAL HEATHER / SHRUB ECOSYSTEM
	// =========================================================================
	{
		static const TCHAR* PinePaths[] = {
			TEXT("/Game/Megaplant_Library/Tree_Aleppo_Pine/Tree_Aleppo_Pine_01/Tree_Aleppo_Pine_01_A.Tree_Aleppo_Pine_01_A"),
			TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_A.Tree_Baltic_Pine_01_A"),
			TEXT("/Game/Megaplant_Library/Tree_Japanese_Cypress/Tree_Japanese_Cypress_01/Tree_Japanese_Cypress_01_A.Tree_Japanese_Cypress_01_A"),
			TEXT("/Game/Megaplant_Library/Tree_Utah_Juniper/Tree_Utah_Juniper_01/Tree_Utah_Juniper_01_A.Tree_Utah_Juniper_01_A"),
		};
		TArray<USkeletalMesh*> PineMeshes;
		for (const TCHAR* P : PinePaths)
		{
			if (USkeletalMesh* SM = LoadObject<USkeletalMesh>(nullptr, P, nullptr, LOAD_NoWarn | LOAD_Quiet)) PineMeshes.Add(SM);
		}
		if (PineMeshes.Num() > 0)
		{
			TArray<UInstancedSkinnedMeshComponent*> PineComps;
			for (int32 i = 0; i < PineMeshes.Num(); i++)
			{
				UInstancedSkinnedMeshComponent* C = NewObject<UInstancedSkinnedMeshComponent>(Owner);
				C->SetupAttachment(Owner->GetRootComponent());
				C->SetMobility(EComponentMobility::Static);
				C->SetSkinnedAsset(PineMeshes[i]);
				C->SetBoundsScale(1.85f);
				C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				C->SetCastShadow(true);
				C->SetCullDistances(90000, 140000);
				TintCoastalMegaplant(C, PineMeshes[i], Hole.bAutumn, false, i);
				C->RegisterComponent();
				HoleParts.Add(C);
				PineComps.Add(C);
			}

			auto AddWindTree = [&](int32 Slot, float X, float Z, float GroundY, float Scale)
			{
				const int32 Idx = ((Slot % PineComps.Num()) + PineComps.Num()) % PineComps.Num();
				// Subtle wind-swept lean inland (away from the Atlantic sea on the left!)
				const float LeanRoll = Dice.FRandRange(3.f, 8.5f);
				const float LeanPitch = Dice.FRandRange(-3.f, 3.f);
				const FRotator Rot(LeanPitch, Dice.FRandRange(0.f, 360.f), LeanRoll);
				if (Hole.IsStylizedGolf())
				{
					const FVector Bounds = PineMeshes[Idx]->GetBounds().BoxExtent;
					const float Margin = float(FMath::Max(Bounds.X, Bounds.Y)) * Scale / 100.f + 6.f;
					if (!Hole.IsClearOfPlayable(X, Z, Margin)) return;
				}
				PineComps[Idx]->AddInstance(FTransform(Rot, Hq::ToUnreal(X, GroundY - 0.35f, Z), FVector(Scale)), 0, false);
			};

			// A) Iconic Monterey-style wind-sculpted pine cluster framing the lighthouse headland & keeper's cottage
			for (int32 k = 0; k < 10; k++)
			{
				const float Ang = Dice.FRandRange(-0.9f, 1.4f);
				const float Rad = Dice.FRandRange(13.f, 26.f);
				const FVector2D TP = LhPos + Right * (FMath::Cos(Ang) * Rad + 5.f) + Fwd * (FMath::Sin(Ang) * Rad - 4.f);
				const float TY = FMath::Max(Hole.HeightAt(TP.X, TP.Y), LhY - 2.2f);
				AddWindTree(k, TP.X, TP.Y, TY, Dice.FRandRange(0.68f, 1.15f));
			}

			// B) Asymmetrical coastal pine clusters along the inland right ridge, bunker hillside & distant bluff crests
			const float ClusterFwds[] = { 65.f, 125.f, 195.f, 275.f, 325.f, 360.f };
			for (int32 c = 0; c < UE_ARRAY_COUNT(ClusterFwds); c++)
			{
				const FVector2D Base = Tee2 + Fwd * ClusterFwds[c] + Right * Dice.FRandRange(48.f, 88.f);
				for (int32 k = 0; k < 5; k++)
				{
					const FVector2D TP = Base + FVector2D(Dice.FRandRange(-16.f, 16.f), Dice.FRandRange(-16.f, 16.f));
					if (!Hole.IsClearOfPlayable(TP.X, TP.Y, 18.f) || Hole.IsInsideLandmarkExclusion(TP.X, TP.Y, 8.f)) continue;
					float Fw, Gr, Bk, Te, Wa;
					if (!SampleSurface(Hole, TP.X, TP.Y, Fw, Gr, Bk, Te, Wa)) continue;
					if (Fw < 11.f || Gr < 1.8f || Te < 18.f || Wa < 1.15f) continue;
					const float TY = Hole.HeightAt(TP.X, TP.Y);
					if (TY < WL + 1.5f) continue;
					AddWindTree(c * 5 + k, TP.X, TP.Y, TY, Dice.FRandRange(0.75f, 1.35f));
				}
			}
			for (UInstancedSkinnedMeshComponent* C : PineComps) C->MarkRenderStateDirty();
		}

		// C) Coastal heather, beach rose & bracken fern clusters along cliff rims & rough slopes
		static const TCHAR* ShrubPaths[] = {
			TEXT("/Game/Megaplant_Library/Shrub_Heather/Shrub_Heather_01/Shrub_Heather_01_A.Shrub_Heather_01_A"),
			TEXT("/Game/Megaplant_Library/Shrub_Beach_Rose/Shrub_Beach_Rose_01/Shrub_Beach_Rose_01_A.Shrub_Beach_Rose_01_A"),
			TEXT("/Game/Megaplant_Library/Plant_Bracken_Fern/Plant_Bracken_Fern_01/Plant_Bracken_Fern_01_A.Plant_Bracken_Fern_01_A"),
		};
		TArray<USkeletalMesh*> ShrubMeshes;
		for (const TCHAR* P : ShrubPaths)
		{
			if (USkeletalMesh* SM = LoadObject<USkeletalMesh>(nullptr, P, nullptr, LOAD_NoWarn | LOAD_Quiet)) ShrubMeshes.Add(SM);
		}
		if (ShrubMeshes.Num() > 0)
		{
			TArray<UInstancedSkinnedMeshComponent*> ShrubComps;
			for (int32 i = 0; i < ShrubMeshes.Num(); i++)
			{
				UInstancedSkinnedMeshComponent* C = NewObject<UInstancedSkinnedMeshComponent>(Owner);
				C->SetupAttachment(Owner->GetRootComponent());
				C->SetMobility(EComponentMobility::Static);
				C->SetSkinnedAsset(ShrubMeshes[i]);
				C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				C->SetCastShadow(false);
				C->SetCullDistances(26000, 46000);
				TintCoastalMegaplant(C, ShrubMeshes[i], Hole.bAutumn, true, i);
				C->RegisterComponent();
				HoleParts.Add(C);
				ShrubComps.Add(C);
			}
			int32 SCount = 0;
			for (int32 Attempt = 0; Attempt < 1800 && SCount < 220; Attempt++)
			{
				const float U = Dice.FRandRange(0.05f, 0.95f);
				const float V = Dice.FRandRange(0.05f, 0.95f);
				const float Wx = Hole.MinX + U * Hole.Width;
				const float Wz = Hole.MinZ + V * Hole.Depth;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(Hole, Wx, Wz, Fw, Gr, Bk, Te, Wa)) continue;
				if (Fw < 3.8f || Gr < 1.38f || Bk < 1.20f || Te < 5.0f || Wa < 1.06f) continue;
				const float GY = Hole.HeightAt(Wx, Wz);
				if (GY < WL + 0.5f) continue;
				const int32 Idx = SCount % ShrubComps.Num();
				const float Sc = Dice.FRandRange(0.75f, 1.55f);
				ShrubComps[Idx]->AddInstance(FTransform(FRotator(Dice.FRandRange(-6.f, 6.f), Dice.FRandRange(0.f, 360.f), Dice.FRandRange(-6.f, 6.f)),
					Hq::ToUnreal(Wx, GY - 0.08f, Wz), FVector(Sc)), 0, false);
				SCount++;
			}
			for (UInstancedSkinnedMeshComponent* C : ShrubComps) C->MarkRenderStateDirty();
		}
	}

	// =========================================================================
	// 8. WEATHERED COASTAL LINKS TEE FURNITURE (STONE & DRIFTWOOD — UNOBSTRUCTED LEFT OCEAN!)
	// =========================================================================
	{
		UProceduralMeshComponent* FurnPMC = NewObject<UProceduralMeshComponent>(Owner);
		FurnPMC->SetupAttachment(Owner->GetRootComponent());
		FurnPMC->SetMobility(EComponentMobility::Static);
		FurnPMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		FurnPMC->SetCastShadow(true);
		FurnPMC->RegisterComponent();
		HoleParts.Add(FurnPMC);

		FMeshBuf FStone, FWood, FDark, FAccent;
		const float C = FMath::Cos(Hole.TeeHeading), S = FMath::Sin(Hole.TeeHeading);

		// A) Low weathered granite & driftwood links tee markers
		if (Hole.PlayerTees.IsEmpty())
		for (const float Side : { -2.2f, 2.2f })
		{
			const float Mx = Hole.Tee.X + C * Side;
			const float Mz = Hole.Tee.Z + S * Side;
			const float My = Hole.HeightAt(Mx, Mz);
			const FVector MU = Hq::ToUnreal(Mx, My, Mz);
			FStone.AddBox(MU + FVector(0, 0, 5.f),  FVector(14.f, 20.f, 6.f),  FRotator(0.f, TeeYawDeg, 0.f));
			FWood.AddBox( MU + FVector(0, 0, 12.f), FVector(9.f,  15.f, 4.5f), FRotator(0.f, TeeYawDeg, 0.f));
		}

		// A2) Iconic Pebble Beach #7 / Cape Kidnappers weathered timber 2-rail post-and-rail cliffside fence along left tee overlook!
		{
			TArray<FVector> PostTops;
			const int32 NumPosts = 13;
			for (int32 p = 0; p < NumPosts; p++)
			{
				const float FwdOff = -2.0f + p * 3.1f;
				const float CurveLat = -6.8f - FMath::Pow(FMath::Max(0.f, FwdOff) / 36.f, 1.35f) * 9.5f;
				const float Px = Hole.Tee.X + C * CurveLat + S * FwdOff;
				const float Pz = Hole.Tee.Z + S * CurveLat - C * FwdOff;
				const float Py = Hole.HeightAt(Px, Pz);
				if (Py < WL + 1.0f) break;
				const FVector BaseP = Hq::ToUnreal(Px, Py, Pz);
				PostTops.Add(BaseP);
				// Sturdy weathered timber fence post (1.05m tall, sunk 20cm into coastal turf)
				FWood.AddBox(BaseP + FVector(0, 0, 44.f), FVector(7.5f, 7.5f, 62.f), FRotator(0.f, TeeYawDeg, 0.f));
				// Sleek compact dark hole-number plaque mounted on post #3 (exact Pebble Beach #7 detail!)
				if (p == 3)
				{
					FAccent.AddBox(BaseP + FVector(0, 10.f, 66.f), FVector(2.5f, 14.f, 18.f), FRotator(0.f, TeeYawDeg - 15.f, 0.f));
				}
			}
			// Two rustic horizontal driftwood rails connecting consecutive posts along the cliff edge
			for (int32 p = 0; p + 1 < PostTops.Num(); p++)
			{
				const FVector A = PostTops[p];
				const FVector B = PostTops[p + 1];
				const FVector Delta = B - A;
				const float Len = Delta.Size();
				if (Len < 10.f) continue;
				const FRotator RailRot = Delta.Rotation();
				const FVector Mid = (A + B) * 0.5f;
				FWood.AddBox(Mid + FVector(0, 0, 82.f), FVector(Len * 0.52f, 3.8f, 6.2f), RailRot);
				FWood.AddBox(Mid + FVector(0, 0, 46.f), FVector(Len * 0.52f, 3.8f, 6.2f), RailRot);
			}
		}

		// B) Compact weathered driftwood & coastal stone signpost on the RIGHT flank (zero view obstruction!)
		{
			const float Sx = Hole.Tee.X + C * 6.4f + S * 7.8f;
			const float Sz = Hole.Tee.Z + S * 6.4f - C * 7.8f;
			const float Sy = Hole.HeightAt(Sx, Sz);
			const FVector SU = Hq::ToUnreal(Sx, Sy, Sz);
			const float SYaw = TeeYawDeg - 26.f;
			const FQuat SQ(FRotator(0.f, SYaw, 0.f));
			FStone.AddBox(SU + FVector(0, 0, 14.f), FVector(22.f, 52.f, 18.f), FRotator(0.f, SYaw, 0.f));
			FDark.AddBox( SU + SQ.RotateVector(FVector(0.f, -34.f, 72.f)), FVector(6.f, 6.f, 54.f), FRotator(0.f, SYaw, 0.f));
			FDark.AddBox( SU + SQ.RotateVector(FVector(0.f,  34.f, 72.f)), FVector(6.f, 6.f, 54.f), FRotator(0.f, SYaw, 0.f));
			FWood.AddBox( SU + SQ.RotateVector(FVector(0.f,   0.f, 96.f)), FVector(4.5f, 42.f, 26.f), FRotator(0.f, SYaw, 0.f));
			FAccent.AddBox(SU + SQ.RotateVector(FVector(0.f,  0.f, 124.f)), FVector(7.f, 46.f, 4.f), FRotator(0.f, SYaw, 0.f));
		}

		// C) Low coastal driftwood & stone bench tucked unobtrusively on the far right tee flank
		{
			const float Bx = Hole.Tee.X + C * 7.6f + S * 2.2f;
			const float Bz = Hole.Tee.Z + S * 7.6f - C * 2.2f;
			const float By = Hole.HeightAt(Bx, Bz);
			const FVector BU = Hq::ToUnreal(Bx, By, Bz);
			const float BYaw = TeeYawDeg - 65.f;
			const FQuat BQ(FRotator(0.f, BYaw, 0.f));
			FStone.AddBox(BU + BQ.RotateVector(FVector(0.f, -66.f, 22.f)), FVector(20.f, 14.f, 24.f), FRotator(0.f, BYaw, 0.f));
			FStone.AddBox(BU + BQ.RotateVector(FVector(0.f,  66.f, 22.f)), FVector(20.f, 14.f, 24.f), FRotator(0.f, BYaw, 0.f));
			FWood.AddBox( BU + BQ.RotateVector(FVector(0.f,   0.f, 47.f)), FVector(24.f, 88.f, 5.f),  FRotator(0.f, BYaw, 0.f));
		}

		FStone.Commit( FurnPMC, 0, MatRock);
		FWood.Commit(  FurnPMC, 1, MatTimber);
		FDark.Commit(  FurnPMC, 2, MatDarkTimber);
		FAccent.Commit(FurnPMC, 3, MatSlate);
	}

	// =========================================================================
	// 9. COMMIT ALL INSTANCED CLIFFS, BOULDERS & OCEAN SURF FOAM
	// =========================================================================
	for (int32 i = 0; i < CliffHisms.Num(); i++)
	{
		if (CliffXforms[i].Num() > 0)
		{
			CliffHisms[i]->AddInstances(CliffXforms[i], false);
			CliffHisms[i]->MarkRenderStateDirty();
		}
	}
	for (int32 i = 0; i < BoulderHisms.Num(); i++)
	{
		if (BoulderXforms[i].Num() > 0)
		{
			BoulderHisms[i]->AddInstances(BoulderXforms[i], false);
			BoulderHisms[i]->MarkRenderStateDirty();
		}
	}
	FoamBuf.Commit(FoamPMC, 0, MatFoam);

	// =========================================================================
	// 10. BENCHMARK CAMERA VIEWPOINTS (-HqView=cliffs|lighthouse|grass|overview)
	// =========================================================================
	{
		// View 2: Cliffs, Ocean Surf & Sea Stacks
		const FVector2D CliffsCam2 = HeroCliffSpot + Right * 24.f - Fwd * 58.f;
		const float CliffsCamY = FMath::Max(Hole.HeightAt(CliffsCam2.X, CliffsCam2.Y) + 12.f, WL + 20.f);
		const FVector2D CliffsLook2 = HeroCliffSpot + Fwd * 46.f - Right * 42.f;
		OutViews.CliffsCam  = Hq::ToUnreal(CliffsCam2.X, CliffsCamY, CliffsCam2.Y);
		OutViews.CliffsLook = Hq::ToUnreal(CliffsLook2.X, WL + 7.5f, CliffsLook2.Y);

		// View 3: Headland Lighthouse, Keeper's Cottage & Coastal Pines
		const FVector2D LhCam2 = LhPos + Right * 42.f - Fwd * 56.f;
		const float LhCamY = FMath::Max(Hole.HeightAt(LhCam2.X, LhCam2.Y) + 8.5f, LhY + 9.f);
		OutViews.LighthouseCam  = Hq::ToUnreal(LhCam2.X, LhCamY, LhCam2.Y);
		OutViews.LighthouseLook = Hq::ToUnreal(LhPos.X + Right.X * 3.f, LhY + 11.5f, LhPos.Y + Right.Y * 3.f);

		// View 4: Close-up Fairway, Rough, Golden Bunker Lip & Coastal Fescue Grass Quality
		const FVector2D GrassCam2 = Tee2 + Fwd * 296.f + Right * 36.f;
		const FVector2D GrassLook2 = Tee2 + Fwd * 334.f + Right * 54.f;
		OutViews.GrassCam  = Hq::ToUnreal(GrassCam2.X, Hole.HeightAt(GrassCam2.X, GrassCam2.Y) + 3.2f, GrassCam2.Y);
		OutViews.GrassLook = Hq::ToUnreal(GrassLook2.X, Hole.HeightAt(GrassLook2.X, GrassLook2.Y) + 0.2f, GrassLook2.Y);

		// View 5: Elevated 360° Coastal Headland Overview
		const FVector2D OvCam2 = Tee2 - Fwd * 42.f + Right * 72.f;
		const FVector2D OvLook2 = Tee2 + Fwd * 195.f - Right * 28.f;
		OutViews.OverviewCam  = Hq::ToUnreal(OvCam2.X, Hole.Tee.Y + 68.f, OvCam2.Y);
		OutViews.OverviewLook = Hq::ToUnreal(OvLook2.X, WL + 10.f, OvLook2.Y);

		OutViews.bValid = true;
	}
}
} // namespace HqCliffCoast
