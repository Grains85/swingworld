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
	// 1. FOREGROUND TEE 1 HERO: GIANT GNARLED ENCHANTED TREE (LEFT)
	// =========================================================================
	{
		const FVector TreeBase = At(9.2f, -7.6f, -0.45f);
		if (bBlock)
		{
			for (int32 s = 0; s < 22; s++)
			{
				const float Fr = (float)s / 21.f;
				const FVector Ctr = TreeBase + RightU * (Fr * Fr * 180.f) + FwdU * (FMath::Sin(Fr * 3.2f) * 45.f) + FVector(0, 0, s * 42.f);
				const float R = FMath::Lerp(110.f, 44.f, Fr);
				VoxelBuf.AddVoxelBlob(Ctr, R, R, 34.f, 44.f, FLinearColor(0.24f, 0.15f, 0.09f), FLinearColor(0.19f, 0.12f, 0.07f), 50 + s);
			}
			for (int32 b = 0; b < 8; b++)
			{
				const float Fb = (float)b / 7.f;
				const FVector Bp = TreeBase + FVector(0, 0, 580.f + FMath::Sin(Fb * 2.4f) * 120.f) + RightU * (110.f + Fb * 520.f) + FwdU * (Fb * 140.f);
				VoxelBuf.AddBox(Bp, FVector(38.f, 38.f, 32.f), FLinearColor(0.24f, 0.15f, 0.09f));
				const FLinearColor C1 = (b % 2 == 0) ? BlossomCol : LeafB;
				const FLinearColor C2 = (b % 2 == 0) ? LeafA : BlossomCol;
				VoxelBuf.AddVoxelBlob(Bp + FVector(0, 0, 95.f), 145.f, 145.f, 95.f, 46.f, C1, C2, 120 + b);
			}
			AddHangingLantern(TreeBase + FVector(0, 0, 610.f) + RightU * 270.f + FwdU * 60.f, 95.f, 32.f, true);
			AddHangingLantern(TreeBase + FVector(0, 0, 650.f) + RightU * 470.f + FwdU * 110.f, 125.f, 28.f, true);
		}
		else if (!bCartoon)
		{
			// REALISTIC SOMMAR & HOST: 100% photographic Nanite Megaplant oak (Sommar) / crimson-gold maple (Host)!
			const TCHAR* MpPath = bAutumn
				? TEXT("/Game/Megaplant_Library/Tree_Norway_Maple/Tree_Norway_Maple_Forest_01/Tree_Norway_Maple_Forest_01_A.Tree_Norway_Maple_Forest_01_A")
				: TEXT("/Game/Megaplant_Library/Tree_English_Oak/Tree_English_Oak_Forest_01/Tree_English_Oak_Forest_01_A.Tree_English_Oak_Forest_01_A");
			USkeletalMesh* HeroMp = LoadObject<USkeletalMesh>(nullptr, MpPath);
			if (HeroMp)
			{
				UInstancedSkinnedMeshComponent* Sk = NewObject<UInstancedSkinnedMeshComponent>(Owner);
				Sk->SetupAttachment(Owner->GetRootComponent());
				Sk->SetMobility(EComponentMobility::Static);
				Sk->SetSkinnedAssetAndUpdate(HeroMp);
				Sk->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Sk->bEnableUpdateRateOptimizations = true;
				const FBox B = HeroMp->GetImportedBounds().GetBox();
				const float MeshH = FMath::Max(100.f, (float)B.GetSize().Z);
				const float HeroScale = 1280.f / MeshH;
				const FVector P1 = TreeBase - FVector(0, 0, B.Min.Z * HeroScale + 18.f);
				Sk->AddInstance(FTransform(FRotator(0.f, CourseYawDeg + 38.f, 0.f), P1, FVector(HeroScale)), 0, true);
				// Companion realistic canopy behind-left for natural woodland framing
				const FVector P2Base = At(16.2f, -13.2f, -0.35f);
				const float CompScale = 1080.f / MeshH;
				const FVector P2 = P2Base - FVector(0, 0, B.Min.Z * CompScale + 18.f);
				Sk->AddInstance(FTransform(FRotator(0.f, CourseYawDeg + 155.f, 0.f), P2, FVector(CompScale)), 0, true);
				// Apply rich botanical seasonal foliage tint so Host blazes crimson-gold & Sommar stays deep photographic oak green
				const int32 NumMats = HeroMp->GetMaterials().Num();
				for (int32 Mi = 0; Mi < NumMats; Mi++)
				{
					UMaterialInterface* BaseM = HeroMp->GetMaterials()[Mi].MaterialInterface;
					if (!BaseM) continue;
					const FString MN = BaseM->GetName();
					if (MN.Contains(TEXT("Bark")) || MN.Contains(TEXT("Trunk")) || MN.Contains(TEXT("Wood"))) continue;
					UMaterialInstanceDynamic* Mid = UMaterialInstanceDynamic::Create(BaseM, Owner);
					if (bAutumn)
					{
						Mid->SetScalarParameterValue(TEXT("Season Strength"), 0.94f);
						Mid->SetVectorParameterValue(TEXT("Season Color 1"), FLinearColor(0.84f, 0.24f, 0.02f, 1.f));
						Mid->SetVectorParameterValue(TEXT("Season Color 2"), FLinearColor(0.96f, 0.58f, 0.05f, 1.f));
						Mid->SetVectorParameterValue(TEXT("Translucency Color"), FLinearColor(1.0f, 0.52f, 0.08f, 1.f));
					}
					else
					{
						Mid->SetScalarParameterValue(TEXT("Season Strength"), 0.0f);
						Mid->SetVectorParameterValue(TEXT("Base Color Tint"), FLinearColor(0.18f, 0.36f, 0.14f, 1.f));
						Mid->SetScalarParameterValue(TEXT("Base Color Tint Weight"), 0.30f);
					}
					Sk->SetMaterial(Mi, Mid);
				}
				Sk->RegisterComponent();
				HoleParts.Add(Sk);
			}
			else
			{
				UStaticMesh* FallbackTree = LoadObject<UStaticMesh>(nullptr, bAutumn ? TEXT("/Game/SW/Meshes/SM_maple_0.SM_maple_0") : TEXT("/Game/SW/Meshes/SM_oak_0.SM_oak_0"));
				if (FallbackTree) SpawnMeshFit(Owner, HoleParts, FallbackTree, TreeBase, FRotator(0.f, CourseYawDeg + 38.f, 0.f), 12.5f);
			}
		}
		else
		{
			// TECKNAT (CARTOON): Handcrafted gnarled enchanted tree with glowing cyan spiral runes & warm amber lanterns!
			TArray<FVector> TrunkPts = {
				TreeBase - FVector(0, 0, 80.f),
				TreeBase + FVector(0, 0, 180.f) + RightU * 25.f,
				TreeBase + FVector(0, 0, 390.f) + RightU * 85.f + FwdU * 35.f,
				TreeBase + FVector(0, 0, 610.f) + RightU * 170.f + FwdU * 75.f,
				TreeBase + FVector(0, 0, 840.f) + RightU * 220.f + FwdU * 95.f,
				TreeBase + FVector(0, 0, 1040.f) + RightU * 160.f + FwdU * 65.f,
			};
			TArray<float> TrunkRad = { 138.f, 104.f, 82.f, 64.f, 46.f, 22.f };
			BarkBuf.AddCurvedTube(TrunkPts, TrunkRad, 18, 1.5f);

			for (int32 R = 0; R < 5; R++)
			{
				const float Ang = -0.6f + R * 1.25f;
				const FVector RDir = (FwdU * FMath::Cos(Ang) + RightU * FMath::Sin(Ang)).GetSafeNormal();
				TArray<FVector> RootPts = {
					TreeBase + FVector(0, 0, 145.f) + RDir * 40.f,
					TreeBase + FVector(0, 0, 60.f) + RDir * 155.f,
					TreeBase + FVector(0, 0, 10.f) + RDir * 270.f,
					TreeBase - FVector(0, 0, 50.f) + RDir * 365.f,
				};
				TArray<float> RootRad = { 52.f, 36.f, 22.f, 9.f };
				BarkBuf.AddCurvedTube(RootPts, RootRad, 8, 0.8f);
			}

			TArray<FVector> BoughPts = {
				TrunkPts[3] - FVector(0, 0, 30.f),
				TrunkPts[3] + RightU * 210.f + FwdU * 90.f + FVector(0, 0, 55.f),
				TrunkPts[3] + RightU * 430.f + FwdU * 145.f + FVector(0, 0, 95.f),
				TrunkPts[3] + RightU * 620.f + FwdU * 170.f + FVector(0, 0, 50.f),
			};
			TArray<float> BoughRad = { 48.f, 34.f, 22.f, 10.f };
			BarkBuf.AddCurvedTube(BoughPts, BoughRad, 12, 1.1f);

			// Lush painterly multi-layered leaf canopy using M_StylizedFoliage (smooth organic silhouettes!)
			FRandomStream CR(Hole.Number * 77 + 29);
			const TArray<FVector> CrownCenters = {
				TrunkPts[4] + FVector(0, 0, 120.f),
				TrunkPts[5] + FVector(0, 0, 80.f),
				BoughPts[1] + FVector(0, 0, 95.f),
				BoughPts[2] + FVector(0, 0, 95.f),
				BoughPts[3] + FVector(0, 0, 75.f),
				BoughPts[1] - FwdU * 90.f + FVector(0, 0, 60.f),
			};
			for (int32 Ci = 0; Ci < CrownCenters.Num(); Ci++)
			{
				for (int32 Sub = 0; Sub < 5; Sub++)
				{
					const FVector J(CR.FRandRange(-165.f, 165.f), CR.FRandRange(-165.f, 165.f), CR.FRandRange(-50.f, 115.f));
					const float R = CR.FRandRange(125.f, 220.f);
					const FLinearColor Col = (Sub % 3 == 0) ? LeafA : ((Sub % 3 == 1) ? LeafB : LeafC);
					FoliageBuf.AddOrganicDome(CrownCenters[Ci] + J, R, R * 0.94f, R * 0.64f, 6, 12, -0.55f, UE_HALF_PI, 0.16f, Ci * 19 + Sub, Col);
				}
			}

			AddHangingLantern(BoughPts[1] - FVector(0, 0, 10.f), 85.f, 36.f, true);
			AddHangingLantern(BoughPts[2] - FVector(0, 0, 10.f), 125.f, 34.f, true);
			AddHangingLantern(BoughPts[3] - FVector(0, 0, 5.f), 85.f, 30.f, true);
			AddWarmLight(Owner, HoleParts, BoughPts[1] - FVector(0, 0, 95.f), FLinearColor(1.0f, 0.72f, 0.24f), 8500.f, 1100.f);
			AddWarmLight(Owner, HoleParts, BoughPts[2] - FVector(0, 0, 135.f), FLinearColor(1.0f, 0.72f, 0.24f), 7500.f, 1050.f);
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
		for (int32 Fi = 0; Fi < 30; Fi++)
		{
			const float Side = (Fi % 2 == 0) ? 1.f : -1.f;
			const float Along = (Fi < 18) ? FR.FRandRange(4.8f, 22.f) : FR.FRandRange(30.f, 72.f);
			const float Lat = Side * ((Fi < 18) ? FR.FRandRange(5.6f, 11.5f) : FR.FRandRange(15.f, 25.f));
			const FVector FP = At(Along, Lat, -0.05f);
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
				if (Pick) SpawnMeshFit(Owner, HoleParts, Pick, FP, FRotator(0.f, FR.FRandRange(0.f, 360.f), 0.f), FR.FRandRange(0.90f, 1.55f), 0.08f, false);
			}
		}
	}

	// =========================================================================
	// 3. CRYSTAL-CLEAR TURQUOISE RIVER (STARTS PAST BUNKER AT ALONG=78m!),
	//    3D ROUND WATERLILIES & HANDCRAFTED CURVED STONE ARCH BRIDGE!
	// =========================================================================
	FVector BridgeCenterWorld = At(108.f, 28.f, 0.6f);
	{
		TArray<FVector2D> RiverPts;
		const int32 RSteps = 16;
		for (int32 i = 0; i <= RSteps; i++)
		{
			const float T = (float)i / (float)RSteps;
			const float Along = FMath::Lerp(78.f, 212.f, T);
			const float Lat = 28.f + 7.f * FMath::Sin(T * UE_PI * 1.15f);
			RiverPts.Add(FVector2D(Along, Lat));
		}
		for (int32 i = 0; i < RSteps; i++)
		{
			const FVector2D P0 = RiverPts[i], P1 = RiverPts[i + 1];
			const FVector2D Dir = (P1 - P0).GetSafeNormal();
			const FVector2D Perp(-Dir.Y, Dir.X);
			const float HalfW0 = 7.2f + 2.2f * FMath::Sin((float)i * 0.85f) + 0.9f * FMath::Cos((float)i * 1.7f);
			const float HalfW1 = 7.2f + 2.2f * FMath::Sin((float)(i + 1) * 0.85f) + 0.9f * FMath::Cos((float)(i + 1) * 1.7f);
			const float Y0 = GroundY(Tee2D + Fwd * P0.X + Right * P0.Y) + 0.65f;
			const float Y1 = GroundY(Tee2D + Fwd * P1.X + Right * P1.Y) + 0.65f;
			const FVector A = AtAbs(P0.X - Perp.X * HalfW0, P0.Y - Perp.Y * HalfW0, Y0);
			const FVector B = AtAbs(P0.X + Perp.X * HalfW0, P0.Y + Perp.Y * HalfW0, Y0);
			const FVector C = AtAbs(P1.X + Perp.X * HalfW1, P1.Y + Perp.Y * HalfW1, Y1);
			const FVector D = AtAbs(P1.X - Perp.X * HalfW1, P1.Y - Perp.Y * HalfW1, Y1);
			RiverBuf.AddQuad(A, B, C, D, FVector2D(0, i), FVector2D(1, i), FVector2D(1, i + 1), FVector2D(0, i + 1));

			// 3D circular notched emerald lily pads + glowing pink/white lotus blossoms floating cleanly on top!
			if (i >= 1 && i <= 13)
			{
				for (int32 Li = 0; Li < 3; Li++)
				{
					const float Fr = 0.22f + Li * 0.28f + 0.08f * FMath::Sin((float)(i * 3 + Li));
					const FVector MidAB = FMath::Lerp(A, B, Fr);
					const FVector MidDC = FMath::Lerp(D, C, Fr);
					const FVector LP = FMath::Lerp(MidAB, MidDC, 0.35f + (Li % 2) * 0.32f) + FVector(0, 0, 18.f);
					const float LR = 72.f + ((i + Li) % 3) * 20.f;
					const FLinearColor LCol = ((i + Li) % 2 == 0) ? FLinearColor(0.98f, 0.48f, 0.72f) : FLinearColor(0.99f, 0.94f, 0.96f);
					FoliageBuf.AddLilyPad(LP, LR, (float)(i * 1.3 + Li * 2.1), FLinearColor(0.08f, 0.38f, 0.11f), LCol, true);
				}
			}
			// Staggered organic mossy riverbank boulders & shoreline clusters framing both banks naturally
			for (int32 Bi = 0; Bi < 2; Bi++)
			{
				const FVector BankP = (Bi == 0) ? FMath::Lerp(A, D, 0.35f) : FMath::Lerp(B, C, 0.65f);
				const float RScale = 0.75f + 0.55f * FMath::Abs(FMath::Sin((float)(i * 2.3 + Bi * 1.7)));
				if (bBlock) VoxelBuf.AddBox(BankP + FVector(0, 0, 18.f), FVector(85.f * RScale, 85.f * RScale, 46.f * RScale), FLinearColor(0.35f, 0.42f, 0.34f));
				else
				{
					StoneBuf.AddOrganicDome(BankP + FVector(0, 0, 6.f), 145.f * RScale, 118.f * RScale, 74.f * RScale, 4, 9, -0.35f, UE_HALF_PI, 0.22f, 700 + i * 3 + Bi, FLinearColor(0.34f, 0.40f, 0.33f));
					StoneBuf.AddOrganicDome(BankP + FwdU * 140.f + FVector(0, 0, 2.f), 95.f * RScale, 82.f * RScale, 50.f * RScale, 4, 8, -0.35f, UE_HALF_PI, 0.20f, 750 + i * 3 + Bi, FLinearColor(0.30f, 0.38f, 0.30f));
				}
			}
		}

		// HANDCRAFTED CURVED STONE ARCH BRIDGE (ZERO broken Fab submeshes!) spanning river at i = 4 (along ~111m)
		const FVector2D BrP = RiverPts[4];
		const float BrY = GroundY(Tee2D + Fwd * BrP.X + Right * BrP.Y) + 0.65f;
		BridgeCenterWorld = AtAbs(BrP.X, BrP.Y, BrY);
		const int32 ArchSegs = 12;
		const float HalfSpan = 1020.f; // 20.4m total span from bank to bank!
		const float ArchRise = 310.f;
		const float DeckHalfW = 210.f;
		for (int32 s = -ArchSegs / 2; s <= ArchSegs / 2; s++)
		{
			const float Fr = (float)s / (float)(ArchSegs / 2);
			const float ArchZ = (1.f - Fr * Fr) * ArchRise + 65.f;
			const float Slope = -2.f * Fr * ArchRise / HalfSpan;
			const FVector Tang = (RightU + FVector(0, 0, Slope)).GetSafeNormal();
			const FVector UpN = FVector::CrossProduct(FwdU, Tang).GetSafeNormal();
			const FVector Sp = BridgeCenterWorld + RightU * (Fr * HalfSpan) + FVector(0, 0, ArchZ);
			const float SegHalfL = (HalfSpan / (ArchSegs * 0.5f)) * 0.56f;
			if (bBlock)
			{
				VoxelBuf.AddBox(Sp, FVector(SegHalfL, DeckHalfW, 48.f), FLinearColor(0.54f, 0.52f, 0.48f));
				VoxelBuf.AddBox(Sp + FwdU * (DeckHalfW - 22.f) + FVector(0, 0, 74.f), FVector(SegHalfL * 0.96f, 26.f, 52.f), FLinearColor(0.45f, 0.48f, 0.42f));
				VoxelBuf.AddBox(Sp - FwdU * (DeckHalfW - 22.f) + FVector(0, 0, 74.f), FVector(SegHalfL * 0.96f, 26.f, 52.f), FLinearColor(0.45f, 0.48f, 0.42f));
			}
			else
			{
				// Sculpted stone arch deck + stone parapet walls + mossy coping stones
				StoneBuf.AddOrientedBox(Sp, Tang, FwdU, UpN, FVector(SegHalfL, DeckHalfW, 46.f), FLinearColor(0.50f, 0.49f, 0.44f));
				StoneBuf.AddOrientedBox(Sp + FwdU * (DeckHalfW - 22.f) + UpN * 76.f, Tang, FwdU, UpN, FVector(SegHalfL * 0.96f, 24.f, 50.f), FLinearColor(0.44f, 0.47f, 0.41f));
				StoneBuf.AddOrientedBox(Sp - FwdU * (DeckHalfW - 22.f) + UpN * 76.f, Tang, FwdU, UpN, FVector(SegHalfL * 0.96f, 24.f, 50.f), FLinearColor(0.44f, 0.47f, 0.41f));
			}
		}
		// Stone bridge abutments anchoring cleanly into both riverbanks
		for (float Side : { -1.f, 1.f })
		{
			const FVector Abut = BridgeCenterWorld + RightU * (Side * HalfSpan) - FVector(0, 0, 60.f);
			if (bBlock) VoxelBuf.AddBox(Abut, FVector(160.f, DeckHalfW + 30.f, 180.f), FLinearColor(0.40f, 0.43f, 0.38f));
			else StoneBuf.AddBox(Abut, FVector(160.f, DeckHalfW + 30.f, 180.f), FLinearColor(0.40f, 0.43f, 0.38f));
		}
		// 4 Warm glowing amber lanterns perched proudly on stone posts above the bridge parapets!
		for (float Side : { -0.42f, 0.42f })
		{
			const float Z = (1.f - Side * Side) * ArchRise + 185.f;
			for (float FSide : { -1.f, 1.f })
			{
				const FVector PostBase = BridgeCenterWorld + RightU * (Side * HalfSpan) + FwdU * (FSide * (DeckHalfW - 22.f)) + FVector(0, 0, Z);
				if (bBlock)
				{
					VoxelBuf.AddBox(PostBase + FVector(0, 0, 42.f), FVector(20.f, 20.f, 44.f), FLinearColor(0.44f, 0.46f, 0.42f));
					VoxelGlowBuf.AddBox(PostBase + FVector(0, 0, 108.f), FVector(22.f, 22.f, 26.f), FLinearColor(1.0f, 0.72f, 0.20f));
				}
				else
				{
					StoneBuf.AddSmoothFrustum(PostBase, 22.f, 18.f, 72.f, 6, true, true, 1.f, 1.f, FLinearColor(0.42f, 0.45f, 0.40f));
					LanternBuf.AddSmoothFrustum(PostBase + FVector(0, 0, 72.f), 16.f, 21.f, 42.f, 6, true, true);
					MetalBuf.AddSmoothFrustum(PostBase + FVector(0, 0, 114.f), 28.f, 5.f, 20.f, 6, true, true);
				}
				if (Side > 0.f && FSide > 0.f) AddWarmLight(Owner, HoleParts, PostBase + FVector(0, 0, 96.f), FLinearColor(1.0f, 0.68f, 0.24f), 4600.f, 780.f);
			}
		}
	}

	// =========================================================================
	// 4. SOARING WATERFALL CLIFF & ARCHITECTURAL FAIRY-TALE SPIRE CASTLE!
	//    Positioned in the OPEN SKY GAP (along = 228m, lat = +22m) so it frames
	//    heroically from Tee 1 AND RuinsCam with ZERO trees blocking it!
	// =========================================================================
	const float CliffAlong = FMath::Clamp(HoleDist * 0.56f, 200.f, 232.f);
	const float CliffLat = 22.f;
	const FVector2D Cliff2D = Tee2D + Fwd * CliffAlong + Right * CliffLat;
	const float CliffBaseY = GroundY(Cliff2D) - 2.0f;
	const float CliffTopY = CliffBaseY + 38.f;
	const FVector CastleBaseWorld = AtAbs(CliffAlong + 6.f, CliffLat + 2.f, CliffTopY - 2.0f);
	{
		if (bBlock)
		{
			FRandomStream CR(808);
			for (int32 Layer = 0; Layer < 11; Layer++)
			{
				const float Fr = (float)Layer / 10.f;
				const float R = FMath::Lerp(2400.f, 1480.f, Fr);
				const FVector Ctr = AtAbs(CliffAlong + 5.f, CliffLat + 2.f, CliffBaseY + Layer * 3.6f);
				VoxelBuf.AddBox(Ctr, FVector(R, R * 0.85f, 210.f), (Layer >= 9) ? LeafA : FLinearColor(0.34f, 0.37f, 0.34f));
				for (int32 k = 0; k < 3; k++)
				{
					const FVector Off(CR.FRandRange(-R * 0.5f, R * 0.5f), CR.FRandRange(-R * 0.5f, R * 0.5f), 0.f);
					VoxelBuf.AddBox(Ctr + Off, FVector(R * 0.42f, R * 0.38f, 195.f), (Layer >= 9) ? LeafB : FLinearColor(0.30f, 0.35f, 0.31f));
				}
			}
		}
		else
		{
			const float Offsets[][4] = {
				{  0.f,  0.f, 42.f,   0.f },
				{ 14.f, 12.f, 38.f,  68.f },
				{-12.f, 14.f, 36.f, -52.f },
				{ 16.f,-10.f, 34.f, 135.f },
				{-10.f,-12.f, 30.f, 210.f },
			};
			for (int32 i = 0; i < 5; i++)
			{
				UStaticMesh* M = (i % 2 == 0) ? CliffGranite : CliffForest;
				if (M) SpawnMeshFit(Owner, HoleParts, M, AtAbs(CliffAlong + Offsets[i][0], CliffLat + Offsets[i][1], CliffBaseY), FRotator(0.f, CourseYawDeg + Offsets[i][3], 0.f), Offsets[i][2], 3.5f, true);
			}
		}

		// 3 Organic Multi-Channel Cascading Waterfalls plunging down the cliff face facing Tee 1!
		const FVector2D FaceDir = (-Fwd * 0.88f - Right * 0.47f).GetSafeNormal();
		const FVector2D FacePerp(-FaceDir.Y, FaceDir.X);
		const float Channels[][3] = {
			{ -4.5f, 5.4f, 36.f },
			{  1.8f, 6.8f, 38.f },
			{  8.0f, 4.4f, 32.f },
		};
		for (int32 Ci = 0; Ci < 3; Ci++)
		{
			const float LatOff = Channels[Ci][0];
			const float HalfW = Channels[Ci][1] * 0.5f;
			const float FallH = Channels[Ci][2];
			const int32 Steps = 10;
			for (int32 s = 0; s < Steps; s++)
			{
				const float T0 = (float)s / (float)Steps;
				const float T1 = (float)(s + 1) / (float)Steps;
				const float Out0 = 17.5f + FMath::Pow(T0, 1.25f) * 12.5f;
				const float Out1 = 17.5f + FMath::Pow(T1, 1.25f) * 12.5f;
				const float Y0 = CliffBaseY + FallH * (1.f - T0);
				const float Y1 = CliffBaseY + FallH * (1.f - T1);
				const FVector2D C0 = Cliff2D + FaceDir * Out0 + FacePerp * LatOff;
				const FVector2D C1 = Cliff2D + FaceDir * Out1 + FacePerp * LatOff;
				WaterfallBuf.AddQuad(
					Hq::ToUnreal(C0.X - FacePerp.X * HalfW, Y0, C0.Y - FacePerp.Y * HalfW),
					Hq::ToUnreal(C0.X + FacePerp.X * HalfW, Y0, C0.Y + FacePerp.Y * HalfW),
					Hq::ToUnreal(C1.X + FacePerp.X * HalfW, Y1, C1.Y + FacePerp.Y * HalfW),
					Hq::ToUnreal(C1.X - FacePerp.X * HalfW, Y1, C1.Y - FacePerp.Y * HalfW),
					FVector2D(0, T0 * 3.f), FVector2D(1, T0 * 3.f), FVector2D(1, T1 * 3.f), FVector2D(0, T1 * 3.f));
			}
			const FVector2D Splash2D = Cliff2D + FaceDir * 30.5f + FacePerp * LatOff;
			const FVector Sp = Hq::ToUnreal(Splash2D.X, CliffBaseY + 2.2f, Splash2D.Y);
			const float PR = 1050.f;
			FoamBuf.AddQuad(Sp + FVector(-PR, -PR, 0), Sp + FVector(PR, -PR, 0), Sp + FVector(PR, PR, 0), Sp + FVector(-PR, PR, 0));
		}

		// HANDCRAFTED ARCHITECTURAL FAIRY-TALE SPIRE CASTLE (ZERO broken Fab submeshes!)
		if (bBlock)
		{
			VoxelBuf.AddBox(CastleBaseWorld + FVector(0, 0, 700.f), FVector(1100.f, 950.f, 700.f), FLinearColor(0.76f, 0.74f, 0.68f));
			const float Towers[][4] = {
				{  0.f,    0.f, 2300.f, 360.f },
				{-900.f,  750.f, 1680.f, 280.f },
				{ 900.f,  750.f, 1780.f, 280.f },
				{-850.f, -750.f, 1580.f, 260.f },
				{ 850.f, -750.f, 1620.f, 260.f },
			};
			for (int32 Ti = 0; Ti < 5; Ti++)
			{
				const FVector TP = CastleBaseWorld + FVector(Towers[Ti][0], Towers[Ti][1], 0.f);
				const float TH = Towers[Ti][2], TW = Towers[Ti][3];
				VoxelBuf.AddBox(TP + FVector(0, 0, TH * 0.5f), FVector(TW, TW, TH * 0.5f), FLinearColor(0.80f, 0.78f, 0.72f));
				for (int32 R = 0; R < 6; R++)
				{
					const float Fr = 1.f - (float)R / 6.f;
					VoxelBuf.AddBox(TP + FVector(0, 0, TH + R * 135.f + 70.f), FVector(TW * 1.15f * Fr, TW * 1.15f * Fr, 72.f), FLinearColor(0.16f, 0.28f, 0.52f));
				}
				VoxelGlowBuf.AddBox(TP + FVector(-TW - 8.f, 0.f, TH * 0.72f), FVector(12.f, 55.f, 95.f), FLinearColor(1.0f, 0.74f, 0.24f));
			}
		}
		else
		{
			// Grand cream-limestone fairy-tale castle keep, curtain walls, 5 tall turrets, royal-blue conical spires & golden finials!
			const FLinearColor WarmStone(0.82f, 0.79f, 0.72f);
			const FLinearColor TrimStone(0.70f, 0.68f, 0.62f);
			// Curtain wall base & central palace keep (heroic skyline scale!)
			CastleWallBuf.AddBox(CastleBaseWorld + FVector(0, 0, 640.f), FVector(1420.f, 1200.f, 680.f), WarmStone);
			CastleWallBuf.AddBox(CastleBaseWorld + FVector(0, 0, 1440.f), FVector(960.f, 820.f, 590.f), WarmStone * 1.03f);
			// Steep palace gable roof
			CastleRoofBuf.AddSmoothFrustum(CastleBaseWorld + FVector(0, 0, 2000.f), 1060.f, 95.f, 940.f, 4, true, true, 4.f, 3.f);

			const float Towers[][5] = {
				// dx, dy, heightCm, radCm, spireH
				{     0.f,    0.f, 2900.f, 410.f, 1680.f }, // Grand central spire
				{ -1140.f,  940.f, 2220.f, 310.f, 1220.f },
				{  1140.f,  940.f, 2320.f, 320.f, 1280.f },
				{ -1080.f, -920.f, 2020.f, 295.f, 1140.f },
				{  1080.f, -920.f, 2100.f, 300.f, 1180.f },
			};
			for (int32 Ti = 0; Ti < 5; Ti++)
			{
				const FVector TP = CastleBaseWorld + RightU * Towers[Ti][0] + FwdU * Towers[Ti][1];
				const float TH = Towers[Ti][2], TR = Towers[Ti][3], SH = Towers[Ti][4];
				// Tower shaft + flared corbel collar
				CastleWallBuf.AddSmoothFrustum(TP - FVector(0, 0, 120.f), TR * 1.08f, TR * 0.94f, TH + 120.f, 12, true, false, 3.f, 5.f, WarmStone);
				CastleWallBuf.AddSmoothFrustum(TP + FVector(0, 0, TH - 90.f), TR * 0.96f, TR * 1.14f, 110.f, 12, true, true, 3.f, 1.f, TrimStone);
				// Tall fairy-tale conical spire roof + golden finial!
				CastleRoofBuf.AddSmoothFrustum(TP + FVector(0, 0, TH + 15.f), TR * 1.24f, 14.f, SH, 12, false, true, 4.f, 4.f);
				GoldBuf.AddSmoothFrustum(TP + FVector(0, 0, TH + SH), 18.f, 4.f, 240.f, 6, true, true);
				// Warm glowing arched tower windows facing Tee 1!
				const FVector WinPos = TP - FwdU * (TR * 0.98f) + FVector(0, 0, TH * 0.76f);
				LanternBuf.AddOrientedBox(WinPos, RightU, FwdU, FVector::UpVector, FVector(52.f, 14.f, 96.f));
			}
			AddWarmLight(Owner, HoleParts, CastleBaseWorld + FVector(0, 0, 1800.f), FLinearColor(1.0f, 0.78f, 0.36f), 22000.f, 4200.f);
		}
	}

	// =========================================================================
	// 5. ANCIENT MAGICAL SANCTUARY RUINS WITH GLOWING FLOATING CYAN CRYSTAL
	// =========================================================================
	const FVector RuinsPos = At(FMath::Clamp(HoleDist * 0.34f, 128.f, 148.f), 14.f, -0.2f);
	{
		if (bBlock)
		{
			VoxelBuf.AddBox(RuinsPos + FVector(0, -240.f, 340.f), FVector(95.f, 95.f, 340.f), FLinearColor(0.46f, 0.49f, 0.44f));
			VoxelBuf.AddBox(RuinsPos + FVector(0,  240.f, 340.f), FVector(95.f, 95.f, 340.f), FLinearColor(0.46f, 0.49f, 0.44f));
			VoxelBuf.AddBox(RuinsPos + FVector(0,    0.f, 700.f), FVector(110.f, 360.f, 85.f), FLinearColor(0.38f, 0.48f, 0.36f));
			VoxelGlowBuf.AddBox(RuinsPos + FVector(0, 0.f, 380.f), FVector(75.f, 75.f, 165.f), FLinearColor(0.14f, 0.92f, 1.0f));
		}
		else
		{
			// Sculpted mossy stone sanctuary arch + 5 runic standing stones + levitating cyan crystal!
			StoneBuf.AddSmoothFrustum(RuinsPos - RightU * 240.f, 86.f, 68.f, 640.f, 8, true, false, 2.f, 3.f, FLinearColor(0.42f, 0.46f, 0.40f));
			StoneBuf.AddSmoothFrustum(RuinsPos + RightU * 240.f, 86.f, 68.f, 640.f, 8, true, false, 2.f, 3.f, FLinearColor(0.42f, 0.46f, 0.40f));
			StoneBuf.AddOrientedBox(RuinsPos + FVector(0, 0, 675.f), RightU, FwdU, FVector::UpVector, FVector(340.f, 95.f, 75.f), FLinearColor(0.38f, 0.45f, 0.36f));
			for (int32 Si = 0; Si < 5; Si++)
			{
				const float Ang = Si * (UE_TWO_PI / 5.f) + 0.3f;
				const FVector SP = RuinsPos + FVector(FMath::Cos(Ang) * 520.f, FMath::Sin(Ang) * 520.f, -30.f);
				StoneBuf.AddSmoothFrustum(SP, 72.f, 44.f, 310.f + (Si % 3) * 80.f, 6, true, false, 2.f, 2.f, FLinearColor(0.40f, 0.45f, 0.39f));
			}
			const FVector CPos = RuinsPos + FVector(0, 0, 380.f);
			CrystalBuf.AddSmoothFrustum(CPos, 95.f, 12.f, 240.f, 6);
			CrystalBuf.AddSmoothFrustum(CPos - FVector(0, 0, 195.f), 12.f, 95.f, 195.f, 6);
		}
		AddWarmLight(Owner, HoleParts, RuinsPos + FVector(0, 0, 420.f), FLinearColor(0.18f, 0.90f, 1.0f), 9500.f, 1400.f);
	}

	// =========================================================================
	// 6. 3 CRAGGY SEAMLESS FLOATING ENCHANTED ISLANDS (ZERO GAP, ZERO CONES!)
	// =========================================================================
	const float Islands[][5] = {
		{ 205.f, -48.f, 74.f, 18.f, 40.f },
		{ 282.f, -12.f, 90.f, 23.f, 48.f },
		{ 332.f,  62.f, 84.f, 19.f, 44.f },
	};
	for (int32 Ii = 0; Ii < 3; Ii++)
	{
		const float IAlong = Islands[Ii][0], ILat = Islands[Ii][1];
		const float IElev = Islands[Ii][2];
		const float IRad = Islands[Ii][3] * 100.f;
		const float IFall = Islands[Ii][4] * 100.f;
		const FVector ICtr = AtAbs(IAlong, ILat, IElev);

		if (bBlock)
		{
			VoxelBuf.AddVoxelBlob(ICtr + FVector(0, 0, 120.f), IRad, IRad * 0.90f, 160.f, 130.f, LeafA, LeafB, 600 + Ii);
			VoxelBuf.AddVoxelBlob(ICtr - FVector(0, 0, 260.f), IRad * 0.78f, IRad * 0.74f, 260.f, 140.f, FLinearColor(0.36f, 0.35f, 0.32f), FLinearColor(0.28f, 0.31f, 0.29f), 620 + Ii);
			VoxelBuf.AddVoxelBlob(ICtr - FVector(0, 0, 620.f), IRad * 0.36f, IRad * 0.34f, 240.f, 130.f, FLinearColor(0.26f, 0.29f, 0.27f), FLinearColor(0.22f, 0.24f, 0.24f), 640 + Ii);
			for (int32 t = 0; t < 3; t++)
			{
				const float Ang = t * 2.1f + Ii;
				const FVector TP = ICtr + FVector(FMath::Cos(Ang) * IRad * 0.42f, FMath::Sin(Ang) * IRad * 0.42f, 280.f);
				VoxelBuf.AddBox(TP + FVector(0, 0, 220.f), FVector(65.f, 65.f, 220.f), FLinearColor(0.26f, 0.17f, 0.10f));
				VoxelBuf.AddVoxelBlob(TP + FVector(0, 0, 520.f), 280.f, 280.f, 210.f, 95.f, (t == 0) ? BlossomCol : LeafB, LeafA, 660 + Ii * 5 + t);
			}
		}
		else
		{
			if (CliffGranite)
			{
				SpawnMeshFit(Owner, HoleParts, CliffGranite, ICtr - FVector(0, 0, IRad * 0.12f), FRotator(180.f, CourseYawDeg + Ii * 75.f, 0.f), Islands[Ii][3] * 1.15f, 0.f, true);
				SpawnMeshFit(Owner, HoleParts, CliffForest ? CliffForest : CliffGranite, ICtr + FVector(IRad * 0.26f, -IRad * 0.16f, -IRad * 0.08f), FRotator(172.f, CourseYawDeg + Ii * 110.f + 50.f, 8.f), Islands[Ii][3] * 0.85f, 0.f, true);
				SpawnMeshFit(Owner, HoleParts, CliffGranite, ICtr + FVector(-IRad * 0.24f, IRad * 0.18f, -IRad * 0.10f), FRotator(175.f, CourseYawDeg + Ii * 140.f + 130.f, -6.f), Islands[Ii][3] * 0.78f, 0.f, true);
			}
			// Seamlessly draped mossy grass plateau wrapping OVER the rock rim (ZERO air gap!)
			FoliageBuf.AddOrganicDome(ICtr - FVector(0, 0, IRad * 0.12f), IRad * 1.08f, IRad * 0.98f, IRad * 0.34f, 5, 14, -0.30f, UE_HALF_PI, 0.12f, 1100 + Ii, LeafA);
			for (int32 t = 0; t < 4; t++)
			{
				const float Ang = t * 1.58f + Ii * 0.9f;
				const FVector TP = ICtr + FVector(FMath::Cos(Ang) * IRad * 0.44f, FMath::Sin(Ang) * IRad * 0.44f, IRad * 0.06f);
				BarkBuf.AddSmoothFrustum(TP, 62.f, 30.f, 440.f + (t % 2) * 140.f, 7);
				FoliageBuf.AddOrganicDome(TP + FVector(0, 0, 500.f + (t % 2) * 120.f), 340.f, 320.f, 260.f, 5, 10, -0.45f, UE_HALF_PI, 0.16f, 1200 + Ii * 7 + t, (t % 2 == 1) ? LeafB : LeafA);
			}
			CrystalBuf.AddSmoothFrustum(ICtr + FVector(0, 0, IRad * 0.14f), 85.f, 14.f, 340.f, 6);
		}
		const FVector Rim = ICtr - FwdU * (IRad * 0.72f) - FVector(0, 0, IRad * 0.08f);
		const float WfTop = 140.f, WfMid = 175.f, WfBot = 65.f;
		WaterfallBuf.AddQuad(
			Rim - RightU * WfTop, Rim + RightU * WfTop,
			Rim + RightU * WfMid - FVector(0, 0, IFall * 0.68f), Rim - RightU * WfMid - FVector(0, 0, IFall * 0.68f),
			FVector2D(0, 0), FVector2D(1, 0), FVector2D(1, 2.5f), FVector2D(0, 2.5f));
		WaterfallBuf.AddQuad(
			Rim - RightU * WfMid - FVector(0, 0, IFall * 0.68f), Rim + RightU * WfMid - FVector(0, 0, IFall * 0.68f),
			Rim + RightU * WfBot - FVector(0, 0, IFall), Rim - RightU * WfBot - FVector(0, 0, IFall),
			FVector2D(0, 2.5f), FVector2D(1, 2.5f), FVector2D(1, 3.8f), FVector2D(0, 3.8f));
		// Soft dispersing mist plume at bottom of floating island cascade
		const FVector MistCtr = Rim - FVector(0, 0, IFall * 0.94f);
		FoamBuf.AddQuad(MistCtr - RightU * 380.f + FVector(0,0,260.f), MistCtr + RightU * 380.f + FVector(0,0,260.f),
		                MistCtr + RightU * 420.f - FVector(0,0,220.f), MistCtr - RightU * 420.f - FVector(0,0,220.f));
	}

	// =========================================================================
	// 7. VOLUMETRIC GOLDEN SUNBEAMS & MAGIC FIREFLY MOTES
	// =========================================================================
	if (bCartoon)
	{
		// Rich volumetric golden god-rays streaming through the enchanted canopy (Tecknat signature!)
		const float Beams[][4] = {
			{ 18.f,  -5.f, 2500.f, 360.f },
			{ 36.f,   4.f, 2800.f, 420.f },
			{ 62.f,  14.f, 3200.f, 460.f },
			{ 106.f, 24.f, 3800.f, 540.f },
			{ 165.f, 20.f, 4800.f, 680.f },
			{ 230.f, -8.f, 5600.f, 760.f },
		};
		for (int32 Bi = 0; Bi < 6; Bi++)
		{
			const FVector Bot = At(Beams[Bi][0], Beams[Bi][1], 0.5f);
			const FVector Top = Bot + RightU * (Beams[Bi][2] * 0.48f) + FVector(0, 0, Beams[Bi][2]);
			const FVector HalfW = (RightU * 0.5f + FwdU * 0.5f).GetSafeNormal() * Beams[Bi][3];
			SunbeamBuf.AddQuad(Bot - HalfW, Bot + HalfW, Top + HalfW, Top - HalfW);
		}
	}

	{
		FRandomStream MR(Hole.Number * 991 + 13);
		for (int32 Mi = 0; Mi < 34; Mi++)
		{
			const bool bNearTee = (Mi < 22);
			const float Along = bNearTee ? MR.FRandRange(5.f, 22.f) : MR.FRandRange(82.f, 138.f);
			const float Side = (Mi % 2 == 0) ? -1.f : 1.f;
			const float Lat = bNearTee ? (Side * MR.FRandRange(5.4f, 11.0f)) : MR.FRandRange(18.f, 40.f);
			const FVector MP = At(Along, Lat, MR.FRandRange(0.7f, 3.8f));
			const float R = MR.FRandRange(6.f, 11.f);
			if (bBlock) VoxelGlowBuf.AddBox(MP, FVector(R, R, R), (Mi % 3 == 0) ? FLinearColor(0.20f, 0.95f, 1.0f) : FLinearColor(1.0f, 0.80f, 0.28f));
			else if (Mi % 3 == 0) CrystalBuf.AddOrganicDome(MP, R, R, R, 3, 6, -UE_HALF_PI, UE_HALF_PI, 0.f, 1400 + Mi);
			else LanternBuf.AddOrganicDome(MP, R, R, R, 3, 6, -UE_HALF_PI, UE_HALF_PI, 0.f, 1400 + Mi);
		}
	}

	// Realistic Autumn (Höst): scatter golden-crimson fallen maple leaf clusters around Tee 1 border!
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

	BarkBuf.Commit(Owner, HoleParts, MatBark ? (UMaterialInterface*)MatBark : MatTimber, true);
	FoliageBuf.Commit(Owner, HoleParts, MatStylFol ? MatStylFol : MatVoxel, true);
	StoneBuf.Commit(Owner, HoleParts, MatRock, true);
	CastleWallBuf.Commit(Owner, HoleParts, MatWhite, true);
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
