#include "HqMagicGolf.h"
#include "ProceduralMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/InstancedSkinnedMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/SkeletalMesh.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Modules/ModuleManager.h"

namespace HqMagicGolf
{
namespace
{
	struct FMeshBuf
	{
		TArray<FVector> V, N;
		TArray<FVector2D> UV;
		TArray<FLinearColor> C;
		TArray<int32> T;

		void AddTri(const FVector& A, const FVector& B, const FVector& Cpt,
		            const FVector2D& UA, const FVector2D& UB, const FVector2D& UC,
		            const FLinearColor& Col = FLinearColor::White)
		{
			const FVector Norm = FVector::CrossProduct(Cpt - A, B - A).GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
			const int32 Base = V.Num();
			V.Add(A); V.Add(B); V.Add(Cpt);
			N.Add(Norm); N.Add(Norm); N.Add(Norm);
			UV.Add(UA); UV.Add(UB); UV.Add(UC);
			C.Add(Col); C.Add(Col); C.Add(Col);
			T.Add(Base); T.Add(Base + 1); T.Add(Base + 2);
		}

		void AddQuad(const FVector& A, const FVector& B, const FVector& Cpt, const FVector& D,
		             const FVector2D& UA = FVector2D(0, 0), const FVector2D& UB = FVector2D(1, 0),
		             const FVector2D& UC = FVector2D(1, 1), const FVector2D& UD = FVector2D(0, 1),
		             const FLinearColor& Col = FLinearColor::White)
		{
			AddTri(A, B, Cpt, UA, UB, UC, Col);
			AddTri(A, Cpt, D, UA, UC, UD, Col);
		}

		void AddBox(const FVector& Center, const FVector& Half, const FLinearColor& Col = FLinearColor::White, float UVScale = 0.01f)
		{
			const FVector P[8] = {
				Center + FVector(-Half.X, -Half.Y, -Half.Z),
				Center + FVector( Half.X, -Half.Y, -Half.Z),
				Center + FVector( Half.X,  Half.Y, -Half.Z),
				Center + FVector(-Half.X,  Half.Y, -Half.Z),
				Center + FVector(-Half.X, -Half.Y,  Half.Z),
				Center + FVector( Half.X, -Half.Y,  Half.Z),
				Center + FVector( Half.X,  Half.Y,  Half.Z),
				Center + FVector(-Half.X,  Half.Y,  Half.Z),
			};
			const float Ux = Half.X * 2.f * UVScale, Uy = Half.Y * 2.f * UVScale, Uz = Half.Z * 2.f * UVScale;
			AddQuad(P[4], P[5], P[6], P[7], FVector2D(0,0), FVector2D(Ux,0), FVector2D(Ux,Uy), FVector2D(0,Uy), Col);
			AddQuad(P[0], P[3], P[2], P[1], FVector2D(0,0), FVector2D(Uy,0), FVector2D(Uy,Ux), FVector2D(0,Ux), Col * 0.72f);
			AddQuad(P[1], P[2], P[6], P[5], FVector2D(0,0), FVector2D(Uy,0), FVector2D(Uy,Uz), FVector2D(0,Uz), Col * 0.92f);
			AddQuad(P[3], P[0], P[4], P[7], FVector2D(0,0), FVector2D(Uy,0), FVector2D(Uy,Uz), FVector2D(0,Uz), Col * 0.86f);
			AddQuad(P[2], P[3], P[7], P[6], FVector2D(0,0), FVector2D(Ux,0), FVector2D(Ux,Uz), FVector2D(0,Uz), Col * 0.90f);
			AddQuad(P[0], P[1], P[5], P[4], FVector2D(0,0), FVector2D(Ux,0), FVector2D(Ux,Uz), FVector2D(0,Uz), Col * 0.84f);
		}

		void AddOrientedBox(const FVector& Center, const FVector& AxisX, const FVector& AxisY, const FVector& AxisZ,
		                    const FVector& Half, const FLinearColor& Col = FLinearColor::White)
		{
			auto Pt = [&](float sx, float sy, float sz) {
				return Center + AxisX * (sx * Half.X) + AxisY * (sy * Half.Y) + AxisZ * (sz * Half.Z);
			};
			const FVector P[8] = {
				Pt(-1,-1,-1), Pt(1,-1,-1), Pt(1,1,-1), Pt(-1,1,-1),
				Pt(-1,-1, 1), Pt(1,-1, 1), Pt(1,1, 1), Pt(-1,1, 1),
			};
			AddQuad(P[4], P[5], P[6], P[7], FVector2D(0,0), FVector2D(1,0), FVector2D(1,1), FVector2D(0,1), Col);
			AddQuad(P[0], P[3], P[2], P[1], FVector2D(0,0), FVector2D(1,0), FVector2D(1,1), FVector2D(0,1), Col * 0.72f);
			AddQuad(P[1], P[2], P[6], P[5], FVector2D(0,0), FVector2D(1,0), FVector2D(1,1), FVector2D(0,1), Col * 0.92f);
			AddQuad(P[3], P[0], P[4], P[7], FVector2D(0,0), FVector2D(1,0), FVector2D(1,1), FVector2D(0,1), Col * 0.86f);
			AddQuad(P[2], P[3], P[7], P[6], FVector2D(0,0), FVector2D(1,0), FVector2D(1,1), FVector2D(0,1), Col * 0.90f);
			AddQuad(P[0], P[1], P[5], P[4], FVector2D(0,0), FVector2D(1,0), FVector2D(1,1), FVector2D(0,1), Col * 0.84f);
		}

		void AddVoxelBlob(const FVector& Center, float Rx, float Ry, float Rz, float StepCm, const FLinearColor& ColA, const FLinearColor& ColB, uint32 Seed)
		{
			const int32 Nx = FMath::Max(1, FMath::CeilToInt(Rx / StepCm));
			const int32 Ny = FMath::Max(1, FMath::CeilToInt(Ry / StepCm));
			const int32 Nz = FMath::Max(1, FMath::CeilToInt(Rz / StepCm));
			const float Half = StepCm * 0.51f;
			for (int32 iz = -Nz; iz <= Nz; iz++)
			for (int32 iy = -Ny; iy <= Ny; iy++)
			for (int32 ix = -Nx; ix <= Nx; ix++)
			{
				const float dx = (ix * StepCm) / FMath::Max(1.f, Rx);
				const float dy = (iy * StepCm) / FMath::Max(1.f, Ry);
				const float dz = (iz * StepCm) / FMath::Max(1.f, Rz);
				const uint32 H = (uint32)(ix * 73856093 ^ iy * 19349663 ^ iz * 83492791 ^ Seed);
				const float J = ((H & 31u) / 31.f - 0.5f) * 0.24f;
				if (dx * dx + dy * dy + dz * dz <= 1.0f + J)
				{
					const FLinearColor Cpick = ((H & 3u) == 0u) ? ColB : ColA;
					const float Shade = FMath::Lerp(0.84f, 1.08f, FMath::Clamp(dz * 0.5f + 0.5f, 0.f, 1.f));
					AddBox(Center + FVector(ix * StepCm, iy * StepCm, iz * StepCm), FVector(Half), Cpick * Shade);
				}
			}
		}

		// Circular notched 3D waterlily pad (ZERO square quads!)
		void AddLilyPad(const FVector& Center, float RadiusCm, float RotRad, const FLinearColor& PadCol, const FLinearColor& LotusCol, bool bWithLotus)
		{
			const int32 Segs = 10;
			const int32 Ctr = V.Num();
			V.Add(Center); N.Add(FVector::UpVector); UV.Add(FVector2D(0.5f, 0.5f)); C.Add(PadCol * 0.85f);
			// Leave a 30-degree V-notch like a real lily pad
			for (int32 i = 0; i <= Segs; i++)
			{
				const float Ang = RotRad + 0.26f + ((float)i / (float)Segs) * (UE_TWO_PI - 0.52f);
				V.Add(Center + FVector(FMath::Cos(Ang) * RadiusCm, FMath::Sin(Ang) * RadiusCm, 2.f));
				N.Add(FVector::UpVector);
				UV.Add(FVector2D(0.5f + 0.5f * FMath::Cos(Ang), 0.5f + 0.5f * FMath::Sin(Ang)));
				C.Add(PadCol);
			}
			for (int32 i = 0; i < Segs; i++) T.Append({ Ctr, Ctr + 1 + i, Ctr + 2 + i });

			if (bWithLotus)
			{
				const float LR = RadiusCm * 0.36f;
				for (int32 p = 0; p < 6; p++)
				{
					const float A0 = RotRad + p * (UE_TWO_PI / 6.f);
					const float A1 = A0 + 0.45f;
					const FVector Base = Center + FVector(0, 0, 5.f);
					const FVector Tip = Center + FVector(FMath::Cos(A0 + 0.22f) * LR, FMath::Sin(A0 + 0.22f) * LR, LR * 0.65f);
					const FVector L = Center + FVector(FMath::Cos(A0) * LR * 0.55f, FMath::Sin(A0) * LR * 0.55f, LR * 0.25f);
					const FVector R = Center + FVector(FMath::Cos(A1) * LR * 0.55f, FMath::Sin(A1) * LR * 0.55f, LR * 0.25f);
					AddTri(Base, L, Tip, FVector2D(0.5f,0.5f), FVector2D(0,1), FVector2D(1,1), LotusCol);
					AddTri(Base, Tip, R, FVector2D(0.5f,0.5f), FVector2D(1,1), FVector2D(0,1), LotusCol * 0.92f);
				}
			}
		}

		void AddSmoothFrustum(const FVector& BaseCenter, float RBot, float RTop, float HeightCm, int32 Segs,
		                      bool bCapTop = false, bool bCapBot = false, float UVX = 2.f, float UVY = 2.f,
		                      const FLinearColor& Col = FLinearColor::White)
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
				N.Add(Norm); UV.Add(FVector2D(Frac * UVX, 0.f)); C.Add(Col);
				V.Add(BaseCenter + FVector(Ca * RTop, Sa * RTop, HeightCm));
				N.Add(Norm); UV.Add(FVector2D(Frac * UVX, UVY)); C.Add(Col);
			}
			for (int32 i = 0; i < Segs; i++)
			{
				const int32 A = BaseIdx + i * 2;
				T.Append({ A, A + 1, A + 3, A, A + 3, A + 2 });
			}
			if (bCapTop && RTop > 0.5f)
			{
				const int32 Ctr = V.Num();
				V.Add(BaseCenter + FVector(0, 0, HeightCm)); N.Add(FVector::UpVector); UV.Add(FVector2D(0.5f, 0.5f)); C.Add(Col);
				for (int32 i = 0; i <= Segs; i++)
				{
					const float Ang = ((float)i / Segs) * UE_TWO_PI;
					V.Add(BaseCenter + FVector(FMath::Cos(Ang) * RTop, FMath::Sin(Ang) * RTop, HeightCm));
					N.Add(FVector::UpVector); UV.Add(FVector2D(0.5f + 0.5f * FMath::Cos(Ang), 0.5f + 0.5f * FMath::Sin(Ang))); C.Add(Col);
				}
				for (int32 i = 0; i < Segs; i++) T.Append({ Ctr, Ctr + 1 + i, Ctr + 2 + i });
			}
			if (bCapBot && RBot > 0.5f)
			{
				const int32 Ctr = V.Num();
				V.Add(BaseCenter); N.Add(FVector::DownVector); UV.Add(FVector2D(0.5f, 0.5f)); C.Add(Col * 0.7f);
				for (int32 i = 0; i <= Segs; i++)
				{
					const float Ang = ((float)i / Segs) * UE_TWO_PI;
					V.Add(BaseCenter + FVector(FMath::Cos(Ang) * RBot, FMath::Sin(Ang) * RBot, 0.f));
					N.Add(FVector::DownVector); UV.Add(FVector2D(0.5f + 0.5f * FMath::Cos(Ang), 0.5f + 0.5f * FMath::Sin(Ang))); C.Add(Col * 0.7f);
				}
				for (int32 i = 0; i < Segs; i++) T.Append({ Ctr, Ctr + 2 + i, Ctr + 1 + i });
			}
		}

		void AddCurvedTube(const TArray<FVector>& Pts, const TArray<float>& Radii, int32 Segs, float TwistRad = 0.f,
		                   const FLinearColor& Col = FLinearColor::White)
		{
			if (Pts.Num() < 2 || Pts.Num() != Radii.Num()) return;
			const int32 BaseIdx = V.Num();
			float CumLen = 0.f;
			for (int32 k = 0; k < Pts.Num(); k++)
			{
				if (k > 0) CumLen += FVector::Distance(Pts[k], Pts[k - 1]);
				FVector Tan = (k == 0) ? (Pts[1] - Pts[0])
					: (k == Pts.Num() - 1) ? (Pts[k] - Pts[k - 1])
					: (Pts[k + 1] - Pts[k - 1]);
				Tan = Tan.GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
				FVector UpRef = (FMath::Abs(Tan.Z) > 0.92f) ? FVector(1, 0, 0) : FVector::UpVector;
				FVector SideA = FVector::CrossProduct(Tan, UpRef).GetSafeNormal();
				FVector SideB = FVector::CrossProduct(Tan, SideA).GetSafeNormal();
				const float R = Radii[k];
				const float FracK = (float)k / (float)(Pts.Num() - 1);
				for (int32 i = 0; i <= Segs; i++)
				{
					const float FracI = (float)i / (float)Segs;
					const float Ang = FracI * UE_TWO_PI + FracK * TwistRad;
					const float Flute = 1.0f + 0.11f * FMath::Sin(Ang * 5.f + FracK * 4.5f) * (1.0f - FracK * 0.55f);
					const FVector Dir = (SideA * FMath::Cos(Ang) + SideB * FMath::Sin(Ang)).GetSafeNormal();
					V.Add(Pts[k] + Dir * (R * Flute)); N.Add(Dir); UV.Add(FVector2D(FracI, CumLen / 180.f)); C.Add(Col);
				}
			}
			const int32 Stride = Segs + 1;
			for (int32 k = 0; k < Pts.Num() - 1; k++)
			{
				for (int32 i = 0; i < Segs; i++)
				{
					const int32 A = BaseIdx + k * Stride + i;
					const int32 B = A + Stride;
					T.Append({ A, B, B + 1, A, B + 1, A + 1 });
				}
			}
		}

		void AddOrganicDome(const FVector& Center, float Rx, float Ry, float Rz, int32 Rings, int32 Segs,
		                    float MinPhi, float MaxPhi, float NoiseAmp, uint32 Seed,
		                    const FLinearColor& Col = FLinearColor::White)
		{
			const int32 BaseIdx = V.Num();
			for (int32 r = 0; r <= Rings; r++)
			{
				const float Vr = (float)r / (float)Rings;
				const float Phi = FMath::Lerp(MinPhi, MaxPhi, Vr);
				const float Cp = FMath::Cos(Phi), Sp = FMath::Sin(Phi);
				for (int32 s = 0; s <= Segs; s++)
				{
					const float Vs = (float)s / (float)Segs;
					const float Th = Vs * UE_TWO_PI;
					const float Ct = FMath::Cos(Th), St = FMath::Sin(Th);
					const float Wob = 1.0f + NoiseAmp * (
						0.55f * FMath::Sin(Th * 3.f + Phi * 2.5f + Seed * 0.73f) +
						0.35f * FMath::Cos(Th * 5.f - Phi * 3.1f + Seed * 1.19f) +
						0.20f * FMath::Sin(Th * 7.f + Phi * 4.0f + Seed * 0.41f));
					const FVector Local(Cp * Ct * Rx * Wob, Cp * St * Ry * Wob, Sp * Rz * Wob);
					V.Add(Center + Local);
					N.Add(FVector(Cp * Ct / FMath::Max(1.f, Rx), Cp * St / FMath::Max(1.f, Ry), Sp / FMath::Max(1.f, Rz)).GetSafeNormal());
					UV.Add(FVector2D(Vs, Vr));
					const float Shade = FMath::Lerp(0.76f, 1.08f, FMath::Clamp(Sp * 0.5f + 0.5f, 0.f, 1.f));
					C.Add(Col * Shade);
				}
			}
			const int32 Stride = Segs + 1;
			for (int32 r = 0; r < Rings; r++)
			{
				for (int32 s = 0; s < Segs; s++)
				{
					const int32 A = BaseIdx + r * Stride + s;
					const int32 B = A + Stride;
					T.Append({ A, B, B + 1, A, B + 1, A + 1 });
				}
			}
		}

		UProceduralMeshComponent* Commit(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts,
		                                 UMaterialInterface* Mat, bool bCastShadow = true)
		{
			if (V.Num() == 0 || T.Num() == 0 || !Owner) return nullptr;
			UProceduralMeshComponent* PMC = NewObject<UProceduralMeshComponent>(Owner);
			PMC->SetupAttachment(Owner->GetRootComponent());
			PMC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			PMC->SetCastShadow(bCastShadow);
			PMC->RegisterComponent();
			TArray<FVector2D> EmptyUV;
			TArray<FProcMeshTangent> EmptyTan;
			PMC->CreateMeshSection_LinearColor(0, V, T, N, UV, EmptyUV, EmptyUV, EmptyUV, C, EmptyTan, false);
			if (Mat) PMC->SetMaterial(0, Mat);
			Parts.Add(PMC);
			return PMC;
		}
	};

	UMaterialInterface* LoadMat(const TCHAR* Path) { return LoadObject<UMaterialInterface>(nullptr, Path); }

	UStaticMesh* FindFirstMeshInFolder(const TCHAR* FolderPath, const TCHAR* PreferSub = TEXT(""), const TCHAR* SkipSub = TEXT(""))
	{
		FAssetRegistryModule& ARM = FModuleManager::LoadModuleChecked<FAssetRegistryModule>("AssetRegistry");
		TArray<FAssetData> Assets;
		ARM.Get().GetAssetsByPath(FName(FolderPath), Assets, true);
		UStaticMesh* Best = nullptr;
		float BestVol = -1.f;
		for (const FAssetData& AD : Assets)
		{
			if (AD.AssetClassPath.GetAssetName() != FName("StaticMesh")) continue;
			const FString Name = AD.AssetName.ToString();
			if (SkipSub && SkipSub[0] && Name.Contains(SkipSub)) continue;
			if (PreferSub && PreferSub[0] && !Name.Contains(PreferSub)) continue;
			if (UStaticMesh* M = Cast<UStaticMesh>(AD.GetAsset()))
			{
				const FVector Sz = M->GetBoundingBox().GetSize();
				const float Vol = Sz.X * Sz.Y * Sz.Z;
				if (Vol > BestVol) { BestVol = Vol; Best = M; }
			}
		}
		if (!Best && PreferSub && PreferSub[0]) return FindFirstMeshInFolder(FolderPath, TEXT(""), SkipSub);
		return Best;
	}

	UStaticMeshComponent* SpawnMeshFit(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts,
	                                   UStaticMesh* Mesh, const FVector& WorldPos, const FRotator& Rot,
	                                   float TargetHeightM, float SinkM = 0.25f, bool bCastShadow = true)
	{
		if (!Owner || !Mesh) return nullptr;
		const FBox Box = Mesh->GetBoundingBox();
		const float RawH = FMath::Max(1.f, (float)Box.GetSize().Z);
		const float Scale = (TargetHeightM * 100.f) / RawH;
		const float MinZOff = -(float)Box.Min.Z * Scale - SinkM * 100.f;
		UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(Owner);
		Comp->SetupAttachment(Owner->GetRootComponent());
		Comp->SetStaticMesh(Mesh);
		Comp->SetWorldLocation(WorldPos + FVector(0, 0, MinZOff));
		Comp->SetWorldRotation(Rot);
		Comp->SetWorldScale3D(FVector(Scale));
		Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Comp->SetCastShadow(bCastShadow);
		Comp->RegisterComponent();
		Parts.Add(Comp);
		return Comp;
	}

	void AddWarmLight(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts,
	                  const FVector& WorldPos, const FLinearColor& Color, float Intensity, float RadiusCm)
	{
		UPointLightComponent* PL = NewObject<UPointLightComponent>(Owner);
		PL->SetupAttachment(Owner->GetRootComponent());
		PL->SetWorldLocation(WorldPos);
		PL->SetLightColor(Color);
		PL->SetIntensity(Intensity);
		PL->SetAttenuationRadius(RadiusCm);
		PL->SetCastShadows(false);
		PL->RegisterComponent();
		Parts.Add(PL);
	}
} // namespace


	// Real weathered-stone fairy-tale castle using Fab/Castles (SM_F16_*) + ModularFantasyCastle (ZERO MatWhite!)
	static void SpawnFairyTaleCastle(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		const FVector& Origin, float Yaw, UMaterialInterface* Rock,
		TFunctionRef<float(float, float)> GroundYM, bool bGrandKeep)
	{
		if (!Owner || !Owner->GetRootComponent()) return;
		const FRotator Rot(0.f, Yaw, 0.f);
		auto ToWorld = [&](double X, double Y) { return Origin + Rot.RotateVector(FVector(X, Y, 0.0) * 100.0); };

		const double Deck = Origin.Z / 100.0;
		auto Load = [](const FString& Dir, const FString& Name)
		{
			return LoadObject<UStaticMesh>(nullptr, *FString::Printf(TEXT("%s/%s.%s"), *Dir, *Name, *Name), nullptr, LOAD_NoWarn | LOAD_Quiet);
		};
		auto F16 = [&](const TCHAR* Pack, const TCHAR* Name)
		{
			return Load(FString::Printf(TEXT("/Game/Fab/Castles/%s/%s/StaticMeshes"), Pack, Name), Name);
		};
		auto MFC = [&](const TCHAR* Name) { return Load(TEXT("/Game/ModularFantasyCastle/Meshes"), Name); };

		UStaticMesh* Tower   = F16(TEXT("Medieval_Tower"), TEXT("SM_F16_Tower_Round_r400"));
		UStaticMesh* RoofBig = F16(TEXT("Medieval_Tower_Roof"), TEXT("SM_F16_Roof_Cone_Slate_r470"));
		UStaticMesh* RoofSm  = F16(TEXT("Medieval_Tower_Roof_Small"), TEXT("SM_F16_Roof_Cone_Slate_r350"));
		UStaticMesh* Wall    = F16(TEXT("Medieval_Wall_10m"), TEXT("SM_F16_Curtain_Wall_10m"));
		UStaticMesh* Gate    = F16(TEXT("Medieval_Gatehouse"), TEXT("SM_F16_Gatehouse_Block"));
		UStaticMesh* Chamber = F16(TEXT("Medieval_Guard_Chamber"), TEXT("SM_F16_Guard_Chamber_Shell"));

		UStaticMesh* Cube = Load(TEXT("/Engine/BasicShapes"), TEXT("Cube"));
		UStaticMesh* Cyl  = Load(TEXT("/Engine/BasicShapes"), TEXT("Cylinder"));
		UStaticMesh* Cone = Load(TEXT("/Engine/BasicShapes"), TEXT("Cone"));

		auto Place = [&](UStaticMesh* Mesh, UStaticMesh* Fallback, FVector Pos, float LocalYaw, FVector Size, bool bSpan = false) -> double
		{
			bool bFallback = false;
			if (!Mesh) { Mesh = Fallback; bFallback = true; }
			if (!Mesh || (bFallback && !Rock)) return Pos.Z;

			const FBox B = Mesh->GetBoundingBox();
			const FVector E = B.GetSize().ComponentMax(FVector(1.0));
			const bool bSwap = bSpan && !bFallback && E.Y > E.X;
			const double Long = bSwap ? E.Y : E.X, Thick = bSwap ? E.X : E.Y;
			const double SL = Size.X * 100.0 / Long;
			const double ST = Size.Y > 0.0 ? Size.Y * 100.0 / Thick : SL;
			const double SZ = Size.Z > 0.0 ? Size.Z * 100.0 / E.Z : SL;
			const FVector Scale = bSwap ? FVector(ST, SL, SZ) : FVector(SL, ST, SZ);
			const FRotator R(0.f, Yaw + LocalYaw - (bSwap ? 90.f : 0.f), 0.f);

			FVector Base = ToWorld(Pos.X, Pos.Y);
			Base.Z = Pos.Z * 100.0;
			const FVector Pivot(B.GetCenter().X, B.GetCenter().Y, B.Min.Z);

			UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(Owner);
			C->SetupAttachment(Owner->GetRootComponent());
			C->SetMobility(EComponentMobility::Static);
			C->SetStaticMesh(Mesh);
			C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			C->SetCastShadow(true);
			for (int32 M = 0; Rock && M < C->GetNumMaterials(); ++M)
			{
				const UMaterialInterface* Mat = C->GetMaterial(M);
				if (bFallback || !Mat || Mat->GetName().Contains(TEXT("WorldGrid"))
					|| Mat->GetName().Contains(TEXT("DefaultMaterial"))
					|| Mat->GetName().Contains(TEXT("BasicShape")))
				{
					C->SetMaterial(M, Rock);
				}
			}
			C->SetWorldTransform(FTransform(R, Base - R.RotateVector(Pivot * Scale), Scale));
			C->RegisterComponent();
			HoleParts.Add(C);
			return Pos.Z + E.Z * SZ / 100.0;
		};

		auto MakeTower = [&](double X, double Y, double D, double H, UStaticMesh* Roof)
		{
			const double Top = Place(Tower, Cyl, { X, Y, Deck - 1.5 }, 0.f, { D, D, H + 1.5 });
			Place(Roof, Cone, { X, Y, Top - 0.35 }, 0.f, { D * 1.22, 0.0, 0.0 });
			Place(MFC(TEXT("IvyRound01")), nullptr, { X, Y, Deck }, FMath::RadiansToDegrees(FMath::Atan2((float)Y, (float)X)), { D * 1.04, D * 1.04, H * 0.42 });
		};

		if (bGrandKeep)
		{
			MakeTower( 12, -13, 6.5, 16.0, RoofSm);
			MakeTower( 12,  13, 6.5, 18.0, RoofSm);
			MakeTower(-12, -13, 7.5, 20.0, RoofBig);
			MakeTower(-12,  13, 7.5, 17.0, RoofSm);
			MakeTower( -6,   2, 8.2, 28.0, RoofBig);

			auto MakeWall = [&](FVector2D A, FVector2D Bp)
			{
				const FVector2D D = Bp - A, Mid = (A + Bp) * 0.5f;
				const float Ang = FMath::RadiansToDegrees(FMath::Atan2(D.Y, D.X));
				const double Top = Place(Wall, Cube, { Mid.X, Mid.Y, Deck - 1.5 }, Ang, { D.Size(), 2.2, 9.5 }, true);
				Place(MFC(TEXT("Battlements")), nullptr, { Mid.X, Mid.Y, Top - 0.1 }, Ang, { D.Size() * 0.82, 2.3, 1.2 }, true);
			};
			MakeWall({ 12, -10 }, { 12, -4 });
			MakeWall({ 12,   4 }, { 12, 10 });
			MakeWall({-12, -10 }, {-12, 10 });
			MakeWall({ -9, -13 }, {  9, -13 });
			MakeWall({ -9,  13 }, {  9,  13 });

			const double GateTop = Place(Gate, Cube, { 12, 0, Deck - 1.5 }, 90.f, { 11.0, 6.5, 13.5 }, true);
			Place(MFC(TEXT("Battlements")), nullptr, { 12, 0, GateTop - 0.1 }, 90.f, { 10.5, 6.5, 1.2 }, true);
			const double KeepTop = Place(Chamber, Cube, { -3, -4, Deck - 1.0 }, 0.f, { 11.5, 10.5, 12.0 });
			const double Upper = Place(MFC(TEXT("Wall2x2")), Cube, { -3, -4, KeepTop - 0.1 }, 0.f, { 7.5, 7.5, 6.0 });
			Place(RoofBig, Cone, { -3, -4, Upper - 0.3 }, 45.f, { 10.5, 0.0, 0.0 });
		}
		else
		{
			MakeTower(0, 0, 7.2, 22.0, RoofBig);
			MakeTower(-9, 7, 5.4, 14.0, RoofSm);
			Place(MFC(TEXT("Wall2x2_Destroyed1")), Wall, { -5, 4, Deck - 1.2 }, 35.f, { 9.5, 2.2, 7.5 }, true);
			Place(MFC(TEXT("Wall2x2_Destroyed2")), Wall, {  7, -5, Deck - 1.2 }, -42.f, { 8.5, 2.0, 6.0 }, true);
		}
	}

void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqMagicGolfViews& OutViews)
{
	OutViews = FHqMagicGolfViews{};
	if (!Owner) return;

	const bool bBlock = Hole.bBlock;
	const bool bCartoon = Hole.bCartoon && !bBlock;
	const bool bAutumn = Hole.bAutumn;

	const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
	const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
	const float HoleDist = FMath::Max(80.f, FVector2D::Distance(Tee2D, Pin2D));
	const FVector2D Fwd = (Pin2D - Tee2D).GetSafeNormal();
	const FVector2D Right(-Fwd.Y, Fwd.X);
	const float CourseYawDeg = -FMath::RadiansToDegrees(Hole.TeeHeading);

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

	UMaterialInterface* MatBarkBase   = LoadMat(TEXT("/Game/SW/M_EnchantedBark.M_EnchantedBark"));
	UMaterialInterface* MatStylFol    = LoadMat(TEXT("/Game/SW/M_StylizedFoliage.M_StylizedFoliage"));
	UMaterialInterface* MatLantern    = LoadMat(TEXT("/Game/SW/M_LanternGlow.M_LanternGlow"));
	UMaterialInterface* MatToadCap    = LoadMat(TEXT("/Game/SW/M_ToadstoolCap.M_ToadstoolCap"));
	UMaterialInterface* MatSunbeam    = LoadMat(TEXT("/Game/SW/M_Sunbeam.M_Sunbeam"));
	UMaterialInterface* MatCrystal    = LoadMat(TEXT("/Game/SW/M_MagicCrystal.M_MagicCrystal"));
	UMaterialInterface* MatWaterfall  = LoadMat(TEXT("/Game/SW/M_Waterfall.M_Waterfall"));
	UMaterialInterface* MatFoam       = LoadMat(TEXT("/Game/SW/M_OceanFoam.M_OceanFoam"));
	UMaterialInterface* MatWaterBase  = LoadMat(TEXT("/Game/SW/M_Water.M_Water"));
	UMaterialInterface* MatRock       = LoadMat(TEXT("/Game/SW/M_Rock.M_Rock"));
	UMaterialInterface* MatTimber     = LoadMat(TEXT("/Game/SW/M_Timber.M_Timber"));
	UMaterialInterface* MatDarkTimber = LoadMat(TEXT("/Game/SW/M_DarkTimber.M_DarkTimber"));
	UMaterialInterface* MatSlate      = LoadMat(TEXT("/Game/SW/M_SlateRoof.M_SlateRoof"));
	UMaterialInterface* MatBronze     = LoadMat(TEXT("/Game/SW/M_Bronze.M_Bronze"));
	UMaterialInterface* MatWhite      = LoadMat(TEXT("/Game/SW/M_White.M_White"));
	UMaterialInterface* MatVoxel      = LoadMat(TEXT("/Game/SW/M_VoxelBlock.M_VoxelBlock"));
	UMaterialInterface* MatVoxelGlow  = LoadMat(TEXT("/Game/SW/M_VoxelEmissive.M_VoxelEmissive"));

	UStaticMesh* CliffGranite = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"));
	UStaticMesh* CliffForest  = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"));
	if (!CliffForest) CliffForest = CliffGranite;

	UMaterialInstanceDynamic* MatBark = nullptr;
	if (MatBarkBase)
	{
		MatBark = UMaterialInstanceDynamic::Create(MatBarkBase, Owner);
		MatBark->SetScalarParameterValue(TEXT("RuneStrength"), bCartoon ? 1.0f : 0.0f);
	}
	UMaterialInstanceDynamic* MatRiverWater = nullptr;
	if (MatWaterBase)
	{
		MatRiverWater = UMaterialInstanceDynamic::Create(MatWaterBase, Owner);
		MatRiverWater->SetScalarParameterValue(TEXT("Coastal"), 2.0f);
		MatRiverWater->SetScalarParameterValue(TEXT("Autumn"), bAutumn ? 1.0f : 0.0f);
	}

	FMeshBuf BarkBuf, FoliageBuf, StoneBuf, CastleWallBuf, CastleRoofBuf, GoldBuf, TimberBuf, LanternBuf, MetalBuf;
	FMeshBuf ToadCapBuf, ToadStemBuf, CrystalBuf, WaterfallBuf, FoamBuf, RiverBuf, SunbeamBuf;
	FMeshBuf VoxelBuf, VoxelGlowBuf;

	const FLinearColor LeafA = bAutumn ? FLinearColor(0.84f, 0.30f, 0.03f) : (bCartoon ? FLinearColor(0.08f, 0.36f, 0.11f) : FLinearColor(0.07f, 0.27f, 0.08f));
	const FLinearColor LeafB = bAutumn ? FLinearColor(0.95f, 0.58f, 0.06f) : (bCartoon ? FLinearColor(0.15f, 0.48f, 0.15f) : FLinearColor(0.12f, 0.36f, 0.10f));
	const FLinearColor LeafC = bAutumn ? FLinearColor(0.66f, 0.10f, 0.02f) : (bCartoon ? FLinearColor(0.05f, 0.27f, 0.12f) : FLinearColor(0.04f, 0.20f, 0.06f));
	const FLinearColor BlossomCol(0.96f, 0.54f, 0.72f);

	const FVector FwdU = Hq::Direction(FVector3f(Fwd.X, 0.f, Fwd.Y));
	const FVector RightU = Hq::Direction(FVector3f(Right.X, 0.f, Right.Y));

	auto AddHangingLantern = [&](const FVector& TopAnchor, float ChainLenCm, float SizeCm, bool bAddLight)
	{
		const FVector BodyTop = TopAnchor - FVector(0, 0, ChainLenCm);
		const FVector BodyMid = BodyTop - FVector(0, 0, SizeCm * 0.62f);
		if (bBlock)
		{
			VoxelBuf.AddBox(TopAnchor - FVector(0, 0, ChainLenCm * 0.5f), FVector(5.f, 5.f, ChainLenCm * 0.5f), FLinearColor(0.15f, 0.14f, 0.14f));
			VoxelBuf.AddBox(BodyTop, FVector(SizeCm * 0.65f, SizeCm * 0.65f, 9.f), FLinearColor(0.16f, 0.15f, 0.15f));
			VoxelGlowBuf.AddBox(BodyMid, FVector(SizeCm * 0.48f, SizeCm * 0.48f, SizeCm * 0.52f), FLinearColor(1.0f, 0.70f, 0.18f));
			VoxelBuf.AddBox(BodyMid - FVector(0, 0, SizeCm * 0.58f), FVector(SizeCm * 0.58f, SizeCm * 0.58f, 8.f), FLinearColor(0.16f, 0.15f, 0.15f));
		}
		else
		{
			MetalBuf.AddSmoothFrustum(BodyTop, 2.5f, 2.5f, ChainLenCm, 6);
			MetalBuf.AddSmoothFrustum(BodyTop - FVector(0, 0, SizeCm * 0.24f), SizeCm * 0.80f, SizeCm * 0.16f, SizeCm * 0.34f, 6, true, true);
			LanternBuf.AddSmoothFrustum(BodyMid - FVector(0, 0, SizeCm * 0.46f), SizeCm * 0.40f, SizeCm * 0.50f, SizeCm * 0.94f, 6, true, true);
			MetalBuf.AddSmoothFrustum(BodyMid - FVector(0, 0, SizeCm * 0.62f), SizeCm * 0.52f, SizeCm * 0.42f, SizeCm * 0.16f, 6, true, true);
		}
		if (bAddLight) AddWarmLight(Owner, HoleParts, BodyMid, FLinearColor(1.0f, 0.66f, 0.22f), 5200.f, 850.f);
	};

	auto AddToadstool = [&](const FVector& BasePos, float HeightCm, float CapR, uint32 Seed)
	{
		if (bBlock)
		{
			const float StemW = FMath::Max(11.f, CapR * 0.34f);
			VoxelBuf.AddBox(BasePos + FVector(0, 0, HeightCm * 0.38f), FVector(StemW, StemW, HeightCm * 0.38f), FLinearColor(0.92f, 0.87f, 0.74f));
			VoxelBuf.AddBox(BasePos + FVector(0, 0, HeightCm * 0.76f), FVector(CapR, CapR, HeightCm * 0.16f), FLinearColor(0.84f, 0.11f, 0.08f));
			VoxelBuf.AddBox(BasePos + FVector(0, 0, HeightCm * 0.96f), FVector(CapR * 0.68f, CapR * 0.68f, HeightCm * 0.12f), FLinearColor(0.88f, 0.14f, 0.10f));
			VoxelBuf.AddBox(BasePos + FVector(CapR * 0.40f, CapR * 0.22f, HeightCm * 0.96f), FVector(CapR * 0.20f, CapR * 0.20f, 7.f), FLinearColor(0.97f, 0.95f, 0.88f));
			VoxelBuf.AddBox(BasePos + FVector(-CapR * 0.34f, -CapR * 0.28f, HeightCm * 0.96f), FVector(CapR * 0.18f, CapR * 0.18f, 7.f), FLinearColor(0.97f, 0.95f, 0.88f));
		}
		else
		{
			const float LeanX = FMath::Sin(Seed * 1.7f) * HeightCm * 0.12f;
			const float LeanY = FMath::Cos(Seed * 2.3f) * HeightCm * 0.12f;
			TArray<FVector> StemPts = {
				BasePos - FVector(0, 0, 8.f),
				BasePos + FVector(LeanX * 0.5f, LeanY * 0.5f, HeightCm * 0.45f),
				BasePos + FVector(LeanX, LeanY, HeightCm * 0.82f)
			};
			TArray<float> StemRad = { CapR * 0.30f, CapR * 0.21f, CapR * 0.24f };
			ToadStemBuf.AddCurvedTube(StemPts, StemRad, 8, 0.f, FLinearColor(0.94f, 0.89f, 0.78f));
			ToadCapBuf.AddOrganicDome(StemPts.Last() - FVector(0, 0, CapR * 0.14f), CapR, CapR, CapR * 0.62f, 6, 12, -0.18f, UE_HALF_PI, 0.06f, Seed);
		}
	};

	// =========================================================================
	// 1. FOREGROUND TEE HERO: REAL MEGAPLANT OAK SHIFTED FAR LEFT (ZERO BLOB TREE, ZERO TEE SHADOW!)
	// =========================================================================
	{
		// Placed well left of the launch corridor (Lat = -15.5m, Along = 14.5m) with bCastShadow=false
		// so the launch window is 100% open and ZERO dark shadow ever crosses the tee or ball!
		FVector2D Tree2D = Tee2D + Fwd * 14.5f + Right * (-24.0f);
		Hole.FindClearLandmarkSpot(Tree2D, -Right, 18.f, Tree2D, 40.f);
		const FVector TreeBase = Hq::ToUnreal(Tree2D.X, GroundY(Tree2D) - 0.35f, Tree2D.Y);
		if (bBlock)
		{
			VoxelBuf.AddBox(TreeBase + FVector(0, 0, 320.f), FVector(75.f, 75.f, 320.f), FLinearColor(0.28f, 0.19f, 0.12f));
			VoxelBuf.AddVoxelBlob(TreeBase + FVector(0, 0, 740.f), 360.f, 340.f, 240.f, 100.f, LeafA, LeafB, 101);
		}
		else if (USkeletalMesh* HeroOak = LoadObject<USkeletalMesh>(nullptr, TEXT("/Game/Megaplant_Library/Tree_English_Oak_Forest/Tree_English_Oak_Forest_01/Tree_English_Oak_Forest_01_A.Tree_English_Oak_Forest_01_A"), nullptr, LOAD_NoWarn | LOAD_Quiet))
		{
			UInstancedSkinnedMeshComponent* OakC = NewObject<UInstancedSkinnedMeshComponent>(Owner);
			OakC->SetupAttachment(Owner->GetRootComponent());
			OakC->SetMobility(EComponentMobility::Static);
			OakC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			OakC->SetSkinnedAsset(HeroOak);
			OakC->SetCastShadow(false); // Never cast dark shadow onto tee/ball!
			OakC->RegisterComponent();
			HoleParts.Add(OakC);
			const FBox B = HeroOak->GetImportedBounds().GetBox();
			const float MeshH = FMath::Max(10.f, (float)(B.Max.Z - B.Min.Z));
			const float S = (13.5f * 100.f) / MeshH;
			TArray<FTransform> Xf = { FTransform(FRotator(0.f, CourseYawDeg + 35.f, 0.f), TreeBase, FVector(S)) };
			TArray<int32> Anims = { 0 };
			OakC->AddInstances(Xf, Anims, false, false);
			// Warm hanging lanterns tucked gently on the left outer branch
			AddHangingLantern(TreeBase + RightU * 260.f + FVector(0, 0, 560.f), 85.f, 34.f, true);
		}
	}

	// =========================================================================
	// 2. FOREGROUND TEE 1 HERO (RIGHT): STONE PILLAR LANTERN, TIMBER FENCE,
	//    TOADSTOOLS (Tecknat & Block only!) & WILDFLOWERS
	// =========================================================================
	{
		const FVector PillarPos = At(6.8f, 6.0f, -0.15f);
		if (bBlock)
		{
			VoxelBuf.AddBox(PillarPos + FVector(0, 0, 18.f), FVector(46.f, 46.f, 20.f), FLinearColor(0.36f, 0.41f, 0.34f));
			VoxelBuf.AddBox(PillarPos + FVector(0, 0, 96.f), FVector(34.f, 34.f, 58.f), FLinearColor(0.42f, 0.44f, 0.40f));
			VoxelBuf.AddBox(PillarPos + FVector(0, 0, 162.f), FVector(42.f, 42.f, 12.f), FLinearColor(0.30f, 0.44f, 0.26f));
			VoxelGlowBuf.AddBox(PillarPos + FVector(0, 0, 198.f), FVector(20.f, 20.f, 24.f), FLinearColor(1.0f, 0.70f, 0.20f));
			VoxelBuf.AddBox(PillarPos + FVector(0, 0, 228.f), FVector(28.f, 28.f, 8.f), FLinearColor(0.16f, 0.16f, 0.18f));
		}
		else
		{
			StoneBuf.AddSmoothFrustum(PillarPos, 44.f, 38.f, 26.f, 8, true, false, 2.f, 1.f, FLinearColor(0.34f, 0.40f, 0.32f));
			StoneBuf.AddSmoothFrustum(PillarPos + FVector(0, 0, 24.f), 32.f, 27.f, 128.f, 8, true, false, 2.f, 2.f, FLinearColor(0.40f, 0.43f, 0.37f));
			StoneBuf.AddSmoothFrustum(PillarPos + FVector(0, 0, 152.f), 36.f, 33.f, 14.f, 8, true, true, 2.f, 1.f, FLinearColor(0.32f, 0.42f, 0.28f));
			MetalBuf.AddSmoothFrustum(PillarPos + FVector(0, 0, 166.f), 22.f, 18.f, 8.f, 6, true, true);
			LanternBuf.AddSmoothFrustum(PillarPos + FVector(0, 0, 174.f), 17.f, 22.f, 40.f, 6, true, true);
			MetalBuf.AddSmoothFrustum(PillarPos + FVector(0, 0, 214.f), 30.f, 5.f, 22.f, 6, true, true);
		}
		AddWarmLight(Owner, HoleParts, PillarPos + FVector(0, 0, 195.f), FLinearColor(1.0f, 0.68f, 0.24f), 5000.f, 800.f);

		TArray<FVector> FencePosts;
		for (int32 i = 0; i < 5; i++)
		{
			const FVector P = At(8.4f + i * 2.3f, 6.7f + i * 0.55f, -0.15f);
			FencePosts.Add(P);
			if (bBlock) VoxelBuf.AddBox(P + FVector(0, 0, 50.f), FVector(12.f, 12.f, 52.f), FLinearColor(0.28f, 0.19f, 0.11f));
			else TimberBuf.AddSmoothFrustum(P, 10.f, 8.5f, 98.f, 6, true, false);
		}
		for (int32 i = 0; i < FencePosts.Num() - 1; i++)
		{
			for (float H : { 42.f, 78.f })
			{
				const FVector A = FencePosts[i] + FVector(0, 0, H);
				const FVector B = FencePosts[i + 1] + FVector(0, 0, H);
				if (bBlock) VoxelBuf.AddBox((A + B) * 0.5f, FVector(FVector::Distance(A, B) * 0.5f, 7.f, 7.f), FLinearColor(0.32f, 0.22f, 0.13f));
				else { TArray<FVector> RP = { A, B }; TArray<float> RR = { 6.f, 5.5f }; TimberBuf.AddCurvedTube(RP, RR, 6); }
			}
		}

		if (bCartoon || bBlock)
		{
			const float Toads[][4] = {
				{ 5.6f,  5.3f, 74.f, 42.f }, { 6.2f,  6.7f, 52.f, 30.f }, { 7.6f,  7.2f, 60.f, 35.f },
				{ 10.0f, 7.5f, 88.f, 50.f }, { 10.8f, 8.3f, 54.f, 32.f }, { 13.0f, 8.8f, 70.f, 40.f },
				{ 7.5f, -6.1f, 82.f, 46.f }, { 8.4f, -5.5f, 48.f, 28.f }, { 12.6f, -7.0f, 74.f, 42.f },
				{ 44.0f, 16.5f, 86.f, 48.f }, { 45.2f, 17.8f, 54.f, 31.f },
			};
			for (int32 Ti = 0; Ti < 11; Ti++) AddToadstool(At(Toads[Ti][0], Toads[Ti][1], -0.05f), Toads[Ti][2], Toads[Ti][3], 300 + Ti);
		}

		UStaticMesh* HydrangeaM = FindFirstMeshInFolder(TEXT("/Game/Fab/Flowers/Bigleaf_Hydrangea"), TEXT("VarC"));
		UStaticMesh* PoppyM     = FindFirstMeshInFolder(TEXT("/Game/Fab/Flowers/Field_Poppy"), TEXT("VarC"));
		UStaticMesh* PhloxM     = FindFirstMeshInFolder(TEXT("/Game/Fab/Flowers/Phlox_Candystrip"));
		FRandomStream FR(Hole.Number * 419 + 7);
		for (int32 Fi = 0; Fi < 16; Fi++)
		{
			// Pass 6: Asymmetric organic botanical drifts with generous negative space (no repetitive purple blob rows!)
			const float Side = (Fi % 3 == 0) ? -1.f : 1.f;
			const float Along = (Fi < 8) ? FR.FRandRange(12.f, 28.f) : FR.FRandRange(34.f, 78.f);
			const float Lat = Side * ((Fi < 8) ? FR.FRandRange(12.f, 19.f) : FR.FRandRange(18.f, 30.f));
			const FVector2D FP2D = Tee2D + Fwd * Along + Right * Lat;
			if (!Hole.IsClearOfPlayable(FP2D.X, FP2D.Y, 6.0f)) continue;
			const FVector FP = At(Along, Lat, -0.08f);
			if (bBlock)
			{
				const FLinearColor FCol = (Fi % 3 == 0) ? FLinearColor(0.68f, 0.28f, 0.88f)
					: (Fi % 3 == 1) ? FLinearColor(0.95f, 0.42f, 0.65f) : FLinearColor(0.98f, 0.78f, 0.16f);
				VoxelBuf.AddBox(FP + FVector(0, 0, 16.f), FVector(16.f, 16.f, 16.f), FLinearColor(0.14f, 0.36f, 0.10f));
				VoxelBuf.AddBox(FP + FVector(0, 0, 38.f), FVector(22.f, 22.f, 12.f), FCol);
			}
			else
			{
				UStaticMesh* Pick = (Fi % 3 == 0) ? HydrangeaM : ((Fi % 3 == 1) ? PhloxM : PoppyM);
				if (Pick) SpawnMeshFit(Owner, HoleParts, Pick, FP, FRotator(0.f, FR.FRandRange(0.f, 360.f), 0.f), FR.FRandRange(0.48f, 0.86f), 0.08f, false);
			}
		}
	}

	// MAGIC_HERO_CRYSTALS: Unmistakable glowing amethyst/cyan fairy crystal spires framing Tee 1!
	{
		UStaticMesh* MagicCrys = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		const float CrysPos[6][3] = {
			{ 26.f, -15.5f, 7.2f },
			{ 32.f,  16.0f, 8.0f },
			{ 52.f, -21.0f, 9.5f },
			{ 58.f,  21.5f, 9.0f },
			{ 82.f, -24.0f, 11.0f },
			{ 88.f,  24.0f, 10.5f },
		};
		for (int32 ci = 0; ci < 6; ++ci)
		{
			const FVector2D C2D = Tee2D + Fwd * CrysPos[ci][0] + Right * CrysPos[ci][1];
			if (!Hole.IsClearOfPlayable(C2D.X, C2D.Y, 5.5f)) continue;
			const FVector CP = At(CrysPos[ci][0], CrysPos[ci][1], -0.35f);
			if (MagicCrys)
				SpawnMeshFit(Owner, HoleParts, MagicCrys, CP, FRotator(0.f, CourseYawDeg + ci * 57.f, 0.f), CrysPos[ci][2], 0.35f, false);
			AddWarmLight(Owner, HoleParts, CP + FVector(0, 0, CrysPos[ci][2] * 55.f), (ci % 2 == 0) ? FLinearColor(0.55f, 0.85f, 1.0f) : FLinearColor(0.95f, 0.55f, 1.0f), 6500.f, 1100.f);
		}
	}

	// Per-hole deterministic landmark archetype so Holes 1..18 feel genuinely varied (zero copy-paste!)
	const int32 Archetype = FMath::Abs(Hole.Number) % 4;
	const float HoleSide = (Hole.Number % 2 == 0) ? -1.f : 1.f;

	// =========================================================================
	// 3. ENCHANTED SAPPHIRE-EMERALD RIVER, 3D WATERLILIES & CURVED STONE BRIDGE
	//    Strictly cleared from the playable corridor on EVERY hole!
	// =========================================================================
	FVector BridgeCenterWorld = At(FMath::Min(108.f, HoleDist * 0.55f), HoleSide * 38.f, 0.6f);
	if (HoleDist >= 165.f && (Archetype == 1 || Archetype == 2))
	{
		TArray<FVector2D> RiverPts;
		const int32 RSteps = 14;
		const float RStart = FMath::Clamp(HoleDist * 0.28f, 65.f, 90.f);
		const float REnd = FMath::Clamp(HoleDist * 0.82f, RStart + 65.f, HoleDist - 18.f);
		bool bRiverClear = true;
		for (int32 i = 0; i <= RSteps; i++)
		{
			const float T = (float)i / (float)RSteps;
			const float Along = FMath::Lerp(RStart, REnd, T);
			const float Lat = HoleSide * (38.f + 7.f * FMath::Sin(T * UE_PI * 1.15f));
			const FVector2D WP = Tee2D + Fwd * Along + Right * Lat;
			if (!Hole.IsClearOfPlayable(WP.X, WP.Y, 12.f)) { bRiverClear = false; break; }
			RiverPts.Add(FVector2D(Along, Lat));
		}
		if (bRiverClear && RiverPts.Num() == RSteps + 1)
		{
			for (int32 i = 0; i < RSteps; i++)
			{
				const FVector2D P0 = RiverPts[i], P1 = RiverPts[i + 1];
				const FVector2D Dir = (P1 - P0).GetSafeNormal();
				const FVector2D Perp(-Dir.Y, Dir.X);
				const float HalfW0 = 6.5f + 1.8f * FMath::Sin((float)i * 0.85f);
				const float HalfW1 = 6.5f + 1.8f * FMath::Sin((float)(i + 1) * 0.85f);
				const float Y0 = GroundY(Tee2D + Fwd * P0.X + Right * P0.Y) + 0.55f;
				const float Y1 = GroundY(Tee2D + Fwd * P1.X + Right * P1.Y) + 0.55f;
				const FVector A = AtAbs(P0.X - Perp.X * HalfW0, P0.Y - Perp.Y * HalfW0, Y0);
				const FVector B = AtAbs(P0.X + Perp.X * HalfW0, P0.Y + Perp.Y * HalfW0, Y0);
				const FVector C = AtAbs(P1.X + Perp.X * HalfW1, P1.Y + Perp.Y * HalfW1, Y1);
				const FVector D = AtAbs(P1.X - Perp.X * HalfW1, P1.Y - Perp.Y * HalfW1, Y1);
				RiverBuf.AddQuad(A, B, C, D, FVector2D(0, i), FVector2D(1, i), FVector2D(1, i + 1), FVector2D(0, i + 1));

				if (i >= 1 && i <= RSteps - 2)
				{
					for (int32 Li = 0; Li < 2; Li++)
					{
						const float Fr = 0.28f + Li * 0.36f;
						const FVector LP = FMath::Lerp(FMath::Lerp(A, B, Fr), FMath::Lerp(D, C, Fr), 0.45f) + FVector(0, 0, 14.f);
						const float LR = 68.f + ((i + Li) % 3) * 18.f;
						const FLinearColor LCol = ((i + Li) % 2 == 0) ? FLinearColor(0.98f, 0.48f, 0.72f) : FLinearColor(0.99f, 0.94f, 0.96f);
						FoliageBuf.AddLilyPad(LP, LR, (float)(i * 1.3 + Li * 2.1), FLinearColor(0.08f, 0.38f, 0.11f), LCol, true);
					}
				}
				for (int32 Bi = 0; Bi < 2; Bi++)
				{
					const FVector BankP = (Bi == 0) ? FMath::Lerp(A, D, 0.35f) : FMath::Lerp(B, C, 0.65f);
					const float RScale = 0.75f + 0.45f * FMath::Abs(FMath::Sin((float)(i * 2.3 + Bi * 1.7)));
					if (bBlock) VoxelBuf.AddBox(BankP + FVector(0, 0, 18.f), FVector(80.f * RScale, 80.f * RScale, 44.f * RScale), FLinearColor(0.35f, 0.42f, 0.34f));
					else StoneBuf.AddOrganicDome(BankP + FVector(0, 0, 4.f), 135.f * RScale, 110.f * RScale, 68.f * RScale, 4, 9, -0.35f, UE_HALF_PI, 0.22f, 700 + i * 3 + Bi, FLinearColor(0.34f, 0.40f, 0.33f));
				}
			}

			const FVector2D BrP = RiverPts[4];
			const float BrY = GroundY(Tee2D + Fwd * BrP.X + Right * BrP.Y) + 0.55f;
			BridgeCenterWorld = AtAbs(BrP.X, BrP.Y, BrY);
			const int32 ArchSegs = 12;
			const float HalfSpan = 920.f;
			const float ArchRise = 280.f;
			const float DeckHalfW = 195.f;
			for (int32 s = -ArchSegs / 2; s <= ArchSegs / 2; s++)
			{
				const float Fr = (float)s / (float)(ArchSegs / 2);
				const float ArchZ = (1.f - Fr * Fr) * ArchRise + 60.f;
				const FVector SegPos = BridgeCenterWorld + RightU * (Fr * HalfSpan) + FVector(0, 0, ArchZ);
				if (bBlock) VoxelBuf.AddBox(SegPos, FVector(95.f, DeckHalfW, 48.f), FLinearColor(0.55f, 0.52f, 0.47f));
				else
				{
					StoneBuf.AddOrientedBox(SegPos, RightU, FwdU, FVector::UpVector, FVector(96.f, DeckHalfW, 46.f), FLinearColor(0.56f, 0.53f, 0.48f));
					StoneBuf.AddOrientedBox(SegPos + FwdU * (DeckHalfW - 22.f) + FVector(0, 0, 74.f), RightU, FwdU, FVector::UpVector, FVector(96.f, 22.f, 52.f), FLinearColor(0.49f, 0.47f, 0.43f));
					StoneBuf.AddOrientedBox(SegPos - FwdU * (DeckHalfW - 22.f) + FVector(0, 0, 74.f), RightU, FwdU, FVector::UpVector, FVector(96.f, 22.f, 52.f), FLinearColor(0.49f, 0.47f, 0.43f));
				}
			}
		}
	}

	// =========================================================================
	// 4. SOARING WATERFALL CLIFF & REAL STONE FAIRY-TALE CASTLE (MODULAR FAB ASSETS!)
	//    STRICTLY PLAYABLE-CORRIDOR CLEARED ON EVERY HOLE (Hole 1..18) + VARIED BY ARCHETYPE!
	// =========================================================================
	const float DesiredAlong = (Archetype == 0 || Archetype == 2)
		? (HoleDist + 58.f)
		: FMath::Clamp(HoleDist * 0.72f, 130.f, HoleDist + 45.f);
	const float DesiredLat = HoleSide * (Archetype == 3 ? 88.f : 78.f);
	const FVector2D DesiredCliff2D = Tee2D + Fwd * FMath::Max(DesiredAlong, HoleDist + 95.f) + Right * DesiredLat;
	FVector2D Cliff2D = DesiredCliff2D;
	const bool bHasCliffLandmark = Hole.FindClearLandmarkSpot(
		DesiredCliff2D, (Right * HoleSide + Fwd * 0.55f).GetSafeNormal(), 54.f, Cliff2D, 220.f);
	const float CliffBaseY = GroundY(Cliff2D) - 2.0f;
	const float CliffTopY = CliffBaseY + 34.f;
	const FVector CastleBaseWorld = Hq::ToUnreal(Cliff2D.X, CliffTopY - 2.5f, Cliff2D.Y);

	if (bHasCliffLandmark)
	{
		Hole.AddLandmarkExclusion(Cliff2D.X, Cliff2D.Y, 38.f);

		if (bBlock)
		{
			FRandomStream CR(808 + Hole.Number * 17);
			for (int32 Layer = 0; Layer < 10; Layer++)
			{
				const float Fr = (float)Layer / 9.f;
				const float R = FMath::Lerp(2200.f, 1400.f, Fr);
				const FVector Ctr = Hq::ToUnreal(Cliff2D.X, CliffBaseY + Layer * 3.4f, Cliff2D.Y);
				VoxelBuf.AddBox(Ctr, FVector(R, R * 0.85f, 200.f), (Layer >= 8) ? LeafA : FLinearColor(0.34f, 0.37f, 0.34f));
			}
		}
		else
		{
			// Face all single-sided Megascans cliffs outward/back-to-back so zero open-backed see-through silhouettes occur
			const float Offsets[][4] = {
				{  0.f,  0.f, 38.f,   0.f },
				{ 10.f, 10.f, 34.f,  42.f },
				{-10.f, 10.f, 33.f, -42.f },
				{  8.f, -8.f, 31.f,  25.f },
				{ -8.f, -8.f, 30.f, -25.f },
			};
			for (int32 i = 0; i < 5; i++)
			{
				UStaticMesh* M = (i % 2 == 0) ? CliffGranite : CliffForest;
				const FVector2D CP = Cliff2D + Fwd * Offsets[i][0] + Right * Offsets[i][1];
				if (M) SpawnMeshFit(Owner, HoleParts, M, Hq::ToUnreal(CP.X, CliffBaseY, CP.Y), FRotator(0.f, CourseYawDeg + Offsets[i][3], 0.f), Offsets[i][2], 3.5f, true);
			}
		}

		// Organic Multi-Channel Cascading Waterfalls on Archetypes 0, 1, 2 (Archetype 3 = pure dry woodland citadel)
		// UVs strictly [0..1] in V so WATERFALL_CODE top crest + dissolving mist foot render with ZERO horizontal bar!
		if (Archetype != 3)
		{
			const FVector2D FaceDir = (Tee2D + Fwd * (HoleDist * 0.45f) - Cliff2D).GetSafeNormal();
			const FVector2D FacePerp(-FaceDir.Y, FaceDir.X);
			const float Channels[][3] = {
				{ -4.2f, 4.6f, 32.f },
				{  1.6f, 5.8f, 34.f },
				{  7.4f, 3.8f, 29.f },
			};
			const int32 NumCh = (Archetype == 2) ? 2 : 3;
			for (int32 Ci = 0; Ci < NumCh; Ci++)
			{
				const float LatOff = Channels[Ci][0];
				const float HalfW = Channels[Ci][1] * 0.5f;
				const float FallH = Channels[Ci][2];
				const int32 Steps = 10;
				for (int32 s = 0; s < Steps; s++)
				{
					const float T0 = (float)s / (float)Steps;
					const float T1 = (float)(s + 1) / (float)Steps;
					const float Out0 = 15.5f + FMath::Pow(T0, 1.30f) * 9.5f;
					const float Out1 = 15.5f + FMath::Pow(T1, 1.30f) * 9.5f;
					const float Y0 = CliffBaseY + FallH * (1.f - T0);
					const float Y1 = CliffBaseY + FallH * (1.f - T1);
					const FVector2D C0 = Cliff2D + FaceDir * Out0 + FacePerp * LatOff;
					const FVector2D C1 = Cliff2D + FaceDir * Out1 + FacePerp * LatOff;
					WaterfallBuf.AddQuad(
						Hq::ToUnreal(C0.X - FacePerp.X * HalfW, Y0, C0.Y - FacePerp.Y * HalfW),
						Hq::ToUnreal(C0.X + FacePerp.X * HalfW, Y0, C0.Y + FacePerp.Y * HalfW),
						Hq::ToUnreal(C1.X + FacePerp.X * HalfW, Y1, C1.Y + FacePerp.Y * HalfW),
						Hq::ToUnreal(C1.X - FacePerp.X * HalfW, Y1, C1.Y - FacePerp.Y * HalfW),
						FVector2D(0.f, T0), FVector2D(1.f, T0), FVector2D(1.f, T1), FVector2D(0.f, T1));
				}
				const FVector2D Splash2D = Cliff2D + FaceDir * 25.5f + FacePerp * LatOff;
				const FVector Sp = Hq::ToUnreal(Splash2D.X, CliffBaseY + 1.4f, Splash2D.Y);
				const float PR = 520.f;
				FoamBuf.AddQuad(Sp + FVector(-PR, -PR, 0), Sp + FVector(PR, -PR, 0), Sp + FVector(PR, PR, 0), Sp + FVector(-PR, PR, 0));
			}
		}

		// Real textured stone castle (SM_F16_* + ModularFantasyCastle) — ZERO glowing flat-white MatWhite!
		if (bBlock)
		{
			VoxelBuf.AddBox(CastleBaseWorld + FVector(0, 0, 700.f), FVector(1100.f, 950.f, 700.f), FLinearColor(0.58f, 0.56f, 0.52f));
			VoxelBuf.AddBox(CastleBaseWorld + FVector(0, 0, 1500.f), FVector(650.f, 580.f, 450.f), FLinearColor(0.52f, 0.50f, 0.46f));
		}
		else
		{
			const bool bGrandKeep = (Archetype == 1 || Archetype == 3);
			SpawnFairyTaleCastle(Owner, HoleParts, CastleBaseWorld, CourseYawDeg + (HoleSide > 0.f ? 28.f : -28.f),
				MatRock, [&](float X, float Z) { return Hole.HeightAt(X, Z); }, bGrandKeep);
			AddWarmLight(Owner, HoleParts, CastleBaseWorld + FVector(0, 0, 1400.f), FLinearColor(1.0f, 0.78f, 0.38f), 16000.f, 3400.f);
		}
	}

	// =========================================================================
	// 5. ANCIENT MAGICAL SANCTUARY RUINS WITH GLOWING FLOATING CYAN CRYSTAL
	//    Cleared from playable corridor on opposite flank!
	// =========================================================================
	FVector2D Ruins2D = Tee2D + Fwd * FMath::Clamp(HoleDist * 0.42f, 95.f, 155.f) + Right * (-HoleSide * 38.f);
	if (Hole.FindClearLandmarkSpot(Ruins2D, -Right * HoleSide, 18.f, Ruins2D, 120.f))
	{
		Hole.AddLandmarkExclusion(Ruins2D.X, Ruins2D.Y, 15.f);
		const FVector RuinsPos = Hq::ToUnreal(Ruins2D.X, GroundY(Ruins2D) - 0.2f, Ruins2D.Y);
		if (bBlock)
		{
			VoxelBuf.AddBox(RuinsPos + FVector(0, -240.f, 340.f), FVector(95.f, 95.f, 340.f), FLinearColor(0.46f, 0.49f, 0.44f));
			VoxelBuf.AddBox(RuinsPos + FVector(0,  240.f, 340.f), FVector(95.f, 95.f, 340.f), FLinearColor(0.46f, 0.49f, 0.44f));
			VoxelBuf.AddBox(RuinsPos + FVector(0,    0.f, 700.f), FVector(110.f, 360.f, 85.f), FLinearColor(0.38f, 0.48f, 0.36f));
			VoxelGlowBuf.AddBox(RuinsPos + FVector(0, 0.f, 380.f), FVector(75.f, 75.f, 165.f), FLinearColor(0.14f, 0.92f, 1.0f));
		}
		else
		{
			UStaticMesh* ArchSM = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Fab/Ruins/Stone_Archway/medieval_village_stone_archway/StaticMeshes/Model_material0_0.Model_material0_0"), nullptr, LOAD_NoWarn | LOAD_Quiet);
			if (ArchSM)
			{
				SpawnMeshFit(Owner, HoleParts, ArchSM, RuinsPos, FRotator(0.f, CourseYawDeg + 20.f, 0.f), 8.5f, 0.4f, true);
			}
			else
			{
				StoneBuf.AddSmoothFrustum(RuinsPos - RightU * 240.f, 86.f, 68.f, 640.f, 8, true, false, 2.f, 3.f, FLinearColor(0.42f, 0.46f, 0.40f));
				StoneBuf.AddSmoothFrustum(RuinsPos + RightU * 240.f, 86.f, 68.f, 640.f, 8, true, false, 2.f, 3.f, FLinearColor(0.42f, 0.46f, 0.40f));
				StoneBuf.AddOrientedBox(RuinsPos + FVector(0, 0, 675.f), RightU, FwdU, FVector::UpVector, FVector(340.f, 95.f, 75.f), FLinearColor(0.38f, 0.45f, 0.36f));
			}
			CrystalBuf.AddSmoothFrustum(RuinsPos + FVector(0, 0, 260.f), 46.f, 8.f, 220.f, 6, true, true);
			CrystalBuf.AddSmoothFrustum(RuinsPos + FVector(0, 0, 260.f), 46.f, 8.f, -150.f, 6, true, true);
		}
		AddWarmLight(Owner, HoleParts, RuinsPos + FVector(0, 0, 320.f), FLinearColor(0.18f, 0.85f, 1.0f), 9000.f, 1600.f);
	}

	// =========================================================================
	// 6. DISTANT HIGH SKY-CRAGS (TECKNAT/CARTOON BACKDROP ONLY, ZERO SHADOWS!)
	//    Eliminated completely in Realistic/Sommar & Host; never low over fairway!
	// =========================================================================
	if ((false) && bCartoon && (Archetype == 0 || Archetype == 1) && CliffGranite)
	{
		const float SkyCrags[][4] = {
			{ HoleDist + 135.f, -HoleSide * 95.f, 108.f, 24.f },
			{ HoleDist + 185.f,  HoleSide * 115.f, 128.f, 28.f },
		};
		for (int32 Ii = 0; Ii < 2; Ii++)
		{
			const FVector2D SC2D = Tee2D + Fwd * SkyCrags[Ii][0] + Right * SkyCrags[Ii][1];
			const FVector ICtr = Hq::ToUnreal(SC2D.X, GroundY(SC2D) + SkyCrags[Ii][2], SC2D.Y);
			SpawnMeshFit(Owner, HoleParts, CliffGranite, ICtr, FRotator(180.f, CourseYawDeg + Ii * 85.f, 0.f), SkyCrags[Ii][3], 0.f, false);
			if (CliffForest)
				SpawnMeshFit(Owner, HoleParts, CliffForest, ICtr + FVector(0, 0, 120.f), FRotator(8.f, CourseYawDeg + Ii * 130.f, -6.f), SkyCrags[Ii][3] * 0.72f, 0.f, false);
		}
	}

	// =========================================================================
	// 7. SUBTLE ATMOSPHERIC SUNBEAMS (TECKNAT ONLY) & MAGIC FIREFLY MOTES
	// =========================================================================
	if (bCartoon)
	{
		const float Beams[][4] = {
			{ 42.f,  HoleSide * 26.f, 2600.f, 170.f },
			{ 98.f,  HoleSide * 34.f, 3400.f, 210.f },
			{ 165.f, HoleSide * 38.f, 4200.f, 240.f },
		};
		for (int32 Bi = 0; Bi < 3; Bi++)
		{
			const FVector Bot = At(Beams[Bi][0], Beams[Bi][1], 1.5f);
			const FVector Top = Bot + RightU * (Beams[Bi][2] * 0.36f) + FVector(0, 0, Beams[Bi][2]);
			const FVector HalfW = (RightU * 0.5f + FwdU * 0.5f).GetSafeNormal() * Beams[Bi][3];
			SunbeamBuf.AddQuad(Bot - HalfW, Bot + HalfW, Top + HalfW, Top - HalfW);
		}
	}

	{
		FRandomStream MR(Hole.Number * 991 + 13);
		for (int32 Mi = 0; Mi < 28; Mi++)
		{
			const bool bNearTee = (Mi < 18);
			const float Along = bNearTee ? MR.FRandRange(5.f, 22.f) : MR.FRandRange(75.f, FMath::Min(135.f, HoleDist * 0.7f));
			const float Side = (Mi % 2 == 0) ? -1.f : 1.f;
			const float Lat = bNearTee ? (Side * MR.FRandRange(5.4f, 11.0f)) : (HoleSide * MR.FRandRange(22.f, 44.f));
			const FVector MP = At(Along, Lat, MR.FRandRange(0.7f, 3.8f));
			const float R = MR.FRandRange(6.f, 10.f);
			if (bBlock) VoxelGlowBuf.AddBox(MP, FVector(R, R, R), (Mi % 3 == 0) ? FLinearColor(0.20f, 0.95f, 1.0f) : FLinearColor(1.0f, 0.80f, 0.28f));
			else if (Mi % 3 == 0) CrystalBuf.AddOrganicDome(MP, R, R, R, 3, 6, -UE_HALF_PI, UE_HALF_PI, 0.f, 1400 + Mi);
			else LanternBuf.AddOrganicDome(MP, R, R, R, 3, 6, -UE_HALF_PI, UE_HALF_PI, 0.f, 1400 + Mi);
		}
	}

	if (bAutumn && !bBlock)
	{
		FRandomStream ALR(Hole.Number * 613 + 31);
		for (int32 Li = 0; Li < 42; Li++)
		{
			const float Side = (Li % 2 == 0) ? 1.f : -1.f;
			const float Along = ALR.FRandRange(2.5f, 16.5f);
			const float Lat = Side * ALR.FRandRange(4.2f, 9.5f);
			const FVector LP = At(Along, Lat, 0.04f);
			const float R = ALR.FRandRange(18.f, 34.f);
			const FLinearColor LCol = (Li % 3 == 0) ? FLinearColor(0.88f, 0.22f, 0.04f)
				: (Li % 3 == 1) ? FLinearColor(0.95f, 0.56f, 0.06f) : FLinearColor(0.76f, 0.14f, 0.03f);
			FoliageBuf.AddOrganicDome(LP, R, R * 0.85f, 6.f, 2, 6, 0.f, UE_HALF_PI, 0.20f, 1600 + Li, LCol);
		}
	}

	BarkBuf.Commit(Owner, HoleParts, MatBark ? (UMaterialInterface*)MatBark : MatTimber, false);
	FoliageBuf.Commit(Owner, HoleParts, MatStylFol ? MatStylFol : MatVoxel, false);
	StoneBuf.Commit(Owner, HoleParts, MatRock, true);
	CastleRoofBuf.Commit(Owner, HoleParts, MatSlate, true);
	GoldBuf.Commit(Owner, HoleParts, MatBronze, true);
	TimberBuf.Commit(Owner, HoleParts, MatTimber, true);
	MetalBuf.Commit(Owner, HoleParts, MatDarkTimber, true);
	LanternBuf.Commit(Owner, HoleParts, MatLantern, false);
	ToadCapBuf.Commit(Owner, HoleParts, MatToadCap, true);
	ToadStemBuf.Commit(Owner, HoleParts, MatWhite, true);
	CrystalBuf.Commit(Owner, HoleParts, MatCrystal, false);
	WaterfallBuf.Commit(Owner, HoleParts, MatWaterfall, false);
	FoamBuf.Commit(Owner, HoleParts, MatFoam, false);
	RiverBuf.Commit(Owner, HoleParts, MatRiverWater ? (UMaterialInterface*)MatRiverWater : MatWaterBase, false);
	SunbeamBuf.Commit(Owner, HoleParts, MatSunbeam, false);
	if (bBlock)
	{
		VoxelBuf.Commit(Owner, HoleParts, MatVoxel, true);
		VoxelGlowBuf.Commit(Owner, HoleParts, MatVoxelGlow, false);
	}

	// =========================================================================
	// 8. BENCHMARK CAMERA VIEWPOINTS (CLEAN, UNOBSTRUCTED, HERO COMPOSITIONS!)
	// =========================================================================
	OutViews.bValid = true;
	// tree: Hero frame of Handcrafted Curved Stone Arch Bridge, Turquoise River with 3D Waterlilies & Castle/Waterfall behind!
	OutViews.TreeCam  = At(74.f, 14.f, 8.5f);
	OutViews.TreeLook = BridgeCenterWorld + FVector(0, 0, 220.f);
	// ruins: Unobstructed Hero frame of Fairy-Tale Spire Castle on Waterfall Cliff, Crystal Sanctuary Ruins & Floating Islands!
	OutViews.RuinsCam  = At(96.f, -20.f, 24.f);
	OutViews.RuinsLook = CastleBaseWorld + FVector(0, 0, 520.f);
	// grass: Close-up of Stylized Painterly Fairway, Sculpted Cream-Sand Bunker & Wildflower/Toadstool Transition!
	OutViews.GrassCam  = At(34.f, 2.f, 4.2f);
	OutViews.GrassLook = At(62.f, 16.f, 0.2f);
	// overview: High unobstructed 360° Magical Valley Overview!
	OutViews.OverviewCam  = At(-24.f, -18.f, 92.f);
	OutViews.OverviewLook = At(185.f, 12.f, 28.f);
}
} // namespace HqMagicGolf
