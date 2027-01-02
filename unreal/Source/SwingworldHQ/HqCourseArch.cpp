// Swingworld - procedural course architecture.
#include "HqCourseArch.h"

#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "Components/InstancedSkinnedMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "GameFramework/Actor.h"
#include "HqHole.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "ProceduralMeshComponent.h"

namespace HqCourseArchDetail
{
	// ---------------------------------------------------------------------------------------------
	// Sampling helpers
	// ---------------------------------------------------------------------------------------------
	static FHqHole::FSurfaceSample Sample(const FHqHole& Hole, float X, float Z)
	{
		FHqHole::FSurfaceSample Result;
		if (!Hole.SampleSurface(X, Z, Result))
		{
			Result = FHqHole::FSurfaceSample();
		}
		return Result;
	}

	static float GroundY(const FHqHole& Hole, float X, float Z)
	{
		return HqCourseArch::DrawnGroundHeight(Hole, X, Z);
	}

	static float Noise(float X, float Z, float Wavelength, float Seed)
	{
		return FMath::PerlinNoise2D(FVector2D(X / Wavelength + Seed * 0.731f, Z / Wavelength - Seed * 0.417f));
	}

	static FVector ToU(const FVector2f& P, float Y)
	{
		return Hq::ToUnreal(P.X, Y, P.Y);
	}

	/** Game XZ direction to Unreal horizontal direction. */
	static FVector DirU(const FVector2f& D)
	{
		return FVector(-D.Y, D.X, 0.0);
	}

	static bool OnPlayable(const FHqHole::FSurfaceSample& S)
	{
		return S.Fairway < 0.6f || S.Green < 1.08f || S.Tee < 0.5f;
	}

	/** Approximate clearance in meters from the playable corridor. 4.5 marks the hill boundary. */
	static float LocalClearance(const FHqHole::FSurfaceSample& S)
	{
		float D = FMath::Min(S.Fairway, S.Tee);
		D = FMath::Min(D, 4.5f + (S.Green - 1.30f) * 30.0f);
		D = FMath::Min(D, 4.5f + (S.Bunker - 1.25f) * 30.0f);
		D = FMath::Min(D, 4.5f + (S.Water - 1.15f) * 30.0f);
		return D;
	}

	// ---------------------------------------------------------------------------------------------
	// Mesh buffer. Unreal front faces satisfy Normal = (C - A) x (B - A).
	// ---------------------------------------------------------------------------------------------
	struct FMeshBuf
	{
		TArray<FVector> Verts;
		TArray<int32> Tris;
		TArray<FVector> Normals;
		TArray<FVector2D> UVs;

		void IndexedTri(int32 A, int32 B, int32 C, const FVector& Hint)
		{
			const FVector N = FVector::CrossProduct(Verts[C] - Verts[A], Verts[B] - Verts[A]);
			if (FVector::DotProduct(N, Hint) < 0.0)
			{
				Swap(B, C);
			}
			Tris.Add(A);
			Tris.Add(B);
			Tris.Add(C);
		}

		void FlatTri(const FVector& A, FVector B, FVector C, const FVector& Hint)
		{
			FVector N = FVector::CrossProduct(C - A, B - A);
			if (FVector::DotProduct(N, Hint) < 0.0)
			{
				Swap(B, C);
				N = -N;
			}
			if (!N.Normalize())
			{
				return;
			}
			const int32 Base = Verts.Num();
			const FVector Points[3] = { A, B, C };
			const FVector AbsN = N.GetAbs();
			for (const FVector& P : Points)
			{
				Verts.Add(P);
				Normals.Add(N);
				if (AbsN.Z >= AbsN.X && AbsN.Z >= AbsN.Y)
				{
					UVs.Add(FVector2D(P.X, P.Y) / 100.0);
				}
				else if (AbsN.X >= AbsN.Y)
				{
					UVs.Add(FVector2D(P.Y, P.Z) / 100.0);
				}
				else
				{
					UVs.Add(FVector2D(P.X, P.Z) / 100.0);
				}
			}
			Tris.Add(Base);
			Tris.Add(Base + 1);
			Tris.Add(Base + 2);
		}

		/** Corners in perimeter order. */
		void Quad(const FVector& A, const FVector& B, const FVector& C, const FVector& D, const FVector& Hint)
		{
			FlatTri(A, B, C, Hint);
			FlatTri(A, C, D, Hint);
		}

		/** Oriented box, unit axes, half extents in cm. */
		void Box(const FVector& Center, const FVector& AX, const FVector& AY, const FVector& AZ, double HX, double HY, double HZ)
		{
			const FVector X = AX * HX;
			const FVector Y = AY * HY;
			const FVector Z = AZ * HZ;
			auto Face = [this, &Center](const FVector& N, const FVector& U, const FVector& V, const FVector& Hint)
			{
				const FVector M = Center + N;
				Quad(M - U - V, M + U - V, M + U + V, M - U + V, Hint);
			};
			Face(X, Y, Z, AX);
			Face(-X, Y, Z, -AX);
			Face(Y, X, Z, AY);
			Face(-Y, X, Z, -AY);
			Face(Z, X, Y, AZ);
			Face(-Z, X, Y, -AZ);
		}

		void Beam(const FVector& A, const FVector& B, double HalfW, double HalfH)
		{
			FVector X = B - A;
			const double Len = X.Size();
			if (Len < 1.0)
			{
				return;
			}
			X /= Len;
			FVector Y = FVector::CrossProduct(FVector::UpVector, X);
			if (!Y.Normalize())
			{
				Y = FVector::RightVector;
			}
			const FVector Z = FVector::CrossProduct(X, Y).GetSafeNormal();
			Box((A + B) * 0.5, X, Y, Z, Len * 0.5, HalfW, HalfH);
		}

		/** Vertical square post from BottomY to TopY (game meters). */
		void Post(const FVector2f& P, float BottomY, float TopY, float HalfM)
		{
			const FVector Lo = ToU(P, BottomY);
			const FVector Hi = ToU(P, TopY);
			Box((Lo + Hi) * 0.5, FVector::ForwardVector, FVector::RightVector, FVector::UpVector,
				HalfM * 100.0, HalfM * 100.0, (Hi.Z - Lo.Z) * 0.5);
		}

		/** Faceted organic boulder (jittered icosahedron). */
		void Boulder(const FVector& Center, const FVector& Radii, float Yaw, FRandomStream& Rng)
		{
			const double Phi = 1.6180339887;
			const FVector Base[12] = {
				FVector(-1, Phi, 0), FVector(1, Phi, 0), FVector(-1, -Phi, 0), FVector(1, -Phi, 0),
				FVector(0, -1, Phi), FVector(0, 1, Phi), FVector(0, -1, -Phi), FVector(0, 1, -Phi),
				FVector(Phi, 0, -1), FVector(Phi, 0, 1), FVector(-Phi, 0, -1), FVector(-Phi, 0, 1) };
			static const int32 Faces[60] = {
				0,11,5, 0,5,1, 0,1,7, 0,7,10, 0,10,11,
				1,5,9, 5,11,4, 11,10,2, 10,7,6, 7,1,8,
				3,9,4, 3,4,2, 3,2,6, 3,6,8, 3,8,9,
				4,9,5, 2,4,11, 6,2,10, 8,6,7, 9,8,1 };
			const FQuat Rot(FVector::UpVector, Yaw);
			FVector P[12];
			for (int32 I = 0; I < 12; ++I)
			{
				const FVector Dir = Base[I].GetSafeNormal() * static_cast<double>(Rng.FRandRange(0.72f, 1.20f));
				P[I] = Center + Rot.RotateVector(Dir * Radii);
			}
			for (int32 F = 0; F < 60; F += 3)
			{
				const FVector A = P[Faces[F]];
				const FVector B = P[Faces[F + 1]];
				const FVector C = P[Faces[F + 2]];
				FlatTri(A, B, C, (A + B + C) / 3.0 - Center);
			}
		}
	};

	// ---------------------------------------------------------------------------------------------
	// Foliage
	// ---------------------------------------------------------------------------------------------
	struct FSprig
	{
		FVector Location = FVector::ZeroVector;
		float Yaw = 0.0f;
		float HeightM = 0.35f;
		float Width = 1.0f;
	};

	static void AddSprig(TArray<FSprig>& List, int32 Cap, const FVector2f& P, float Y, float HeightM, float Width, FRandomStream& Rng)
	{
		if (List.Num() >= Cap)
		{
			return;
		}
		FSprig Sprig;
		Sprig.Location = ToU(P, Y);
		Sprig.Yaw = Rng.FRandRange(0.0f, 360.0f);
		Sprig.HeightM = HeightM;
		Sprig.Width = Width;
		List.Add(Sprig);
	}

	struct FContext
	{
		AActor* Owner = nullptr;
		const FHqHole* Hole = nullptr;
		TArray<TObjectPtr<UActorComponent>>* Parts = nullptr;

		FMeshBuf Gravel;
		HqCourseArch::FPathAudit PathAudit;
		FMeshBuf DarkTimber;
		FMeshBuf Timber;
		FMeshBuf Lip;
		FMeshBuf Rock;

		TArray<FSprig> LipGrass;
		TArray<FSprig> Reeds;
		TArray<FSprig> Sedge;
		TArray<FSprig> BankBracken;
		TArray<FSprig> BankHeather;
		TArray<FSprig> UnderBracken;
		TArray<FSprig> UnderHeather;
		TArray<FSprig> UnderGrass;
	};

	static void PrepareComponent(const FContext& Ctx, USceneComponent* Comp)
	{
		Comp->SetMobility(EComponentMobility::Static);
		USceneComponent* Root = Ctx.Owner->GetRootComponent();
		if (Root && Root->Mobility == EComponentMobility::Static)
		{
			Comp->SetupAttachment(Root);
		}
		// All geometry is authored in world space.
		Comp->SetUsingAbsoluteLocation(true);
		Comp->SetUsingAbsoluteRotation(true);
		Comp->SetUsingAbsoluteScale(true);
	}

	static UMaterialInterface* LoadMaterial(const TCHAR* Path)
	{
		return LoadObject<UMaterialInterface>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
	}

	static void SpawnMesh(const FContext& Ctx, const FMeshBuf& Buf, const TCHAR* MaterialPath)
	{
		if (Buf.Tris.Num() == 0)
		{
			return;
		}
		UProceduralMeshComponent* Comp = NewObject<UProceduralMeshComponent>(Ctx.Owner);
		PrepareComponent(Ctx, Comp);
		Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Comp->SetCanEverAffectNavigation(false);
		Comp->CreateMeshSection_LinearColor(0, Buf.Verts, Buf.Tris, Buf.Normals, Buf.UVs,
			TArray<FLinearColor>(), TArray<FProcMeshTangent>(), false);
		if (UMaterialInterface* Material = LoadMaterial(MaterialPath))
		{
			Comp->SetMaterial(0, Material);
		}
		Comp->RegisterComponent();
		Ctx.Parts->Add(Comp);
	}

	static void MakeTransforms(const TArray<FSprig>& Sprigs, double MeshHeightCm, TArray<FTransform>& Out)
	{
		const double SafeHeight = FMath::Max(MeshHeightCm, 1.0);
		Out.Reserve(Sprigs.Num());
		for (const FSprig& Sprig : Sprigs)
		{
			const double Scale = Sprig.HeightM * 100.0 / SafeHeight;
			Out.Add(FTransform(FRotator(0.0, Sprig.Yaw, 0.0), Sprig.Location,
				FVector(Scale * Sprig.Width, Scale * Sprig.Width, Scale)));
		}
	}

	/** The tuft mesh whose UVs fit the 2x2 atlas in M_Grass. Any other mesh shows loose scraps of the atlas. */
	static UStaticMesh* LoadGrassTuft()
	{
		return LoadObject<UStaticMesh>(nullptr, TEXT("/Game/SW/Meshes/SM_FescueTuftA.SM_FescueTuftA"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	}

	/** Adds tufts in the green of the rough round them (M_Grass reads R, G, B, Amount per instance). */
	static void AddGrassTufts(const FContext& Ctx, UHierarchicalInstancedStaticMeshComponent* Comp, const TArray<FTransform>& Xfs)
	{
		const bool bAutumn = Ctx.Hole && Ctx.Hole->bAutumn;
		const TArray<float> Tint = { bAutumn ? 0.034f : 0.026f, bAutumn ? 0.072f : 0.066f, bAutumn ? 0.017f : 0.015f, 1.0f };
		const TArray<int32> Ids = Comp->AddInstances(Xfs, true, false);
		for (const int32 Id : Ids) Comp->SetCustomData(Id, MakeArrayView(Tint.GetData(), 4), false);
		Comp->MarkRenderStateDirty();
	}

	static void SpawnFoliage(const FContext& Ctx, const TArray<FSprig>& Sprigs, const TCHAR* SkeletalPath,
		const TCHAR* FallbackMaterialPath, int32 CullEndCm)
	{
		if (Sprigs.Num() == 0)
		{
			return;
		}

		USkeletalMesh* Skeletal = SkeletalPath
			? LoadObject<USkeletalMesh>(nullptr, SkeletalPath, nullptr, LOAD_NoWarn | LOAD_Quiet)
			: nullptr;

		TArray<FTransform> Xfs;
		if (Skeletal)
		{
			MakeTransforms(Sprigs, Skeletal->GetBounds().BoxExtent.Z * 2.0, Xfs);
			UInstancedSkinnedMeshComponent* Comp = NewObject<UInstancedSkinnedMeshComponent>(Ctx.Owner);
			PrepareComponent(Ctx, Comp);
			Comp->SetSkinnedAssetAndUpdate(Skeletal);
			Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Comp->SetCanEverAffectNavigation(false);
			// Autumn Ridge host: untinted heather reads pink/lilac. Push it to autumn copper/olive.
			if (Ctx.Hole && Ctx.Hole->Course == TEXT("autumn-ridge") && !Ctx.Hole->bCartoon && !Ctx.Hole->bBlock
				&& Skeletal->GetName().Contains(TEXT("Heather")))
			{
				for (int32 Slot = 0; Slot < Comp->GetNumMaterials(); ++Slot)
				{
					if (UMaterialInterface* Base = Comp->GetMaterial(Slot))
					{
						UMaterialInstanceDynamic* Mid = UMaterialInstanceDynamic::Create(Base, Comp);
						Comp->SetMaterial(Slot, Mid);
						Mid->SetVectorParameterValue(TEXT("BaseColor Tint"), FLinearColor(0.62f, 0.42f, 0.16f, 1.f));
						Mid->SetVectorParameterValue(TEXT("Season Color 1"), FLinearColor(0.50f, 0.30f, 0.08f, 1.f));
						Mid->SetVectorParameterValue(TEXT("Season Color 2"), FLinearColor(0.36f, 0.32f, 0.08f, 1.f));
					}
				}
			}
			Comp->RegisterComponent();
			TArray<int32> Idx;
			Idx.Init(0, Xfs.Num());
			Comp->AddInstances(Xfs, Idx, false, false);
			Ctx.Parts->Add(Comp);
			return;
		}

		UStaticMesh* Tuft = FCString::Strstr(FallbackMaterialPath, TEXT("M_Grass")) ? LoadGrassTuft() : nullptr;
		UStaticMesh* Grass = Tuft ? Tuft : LoadObject<UStaticMesh>(nullptr, TEXT("/Game/SW/Meshes/SM_Grass.SM_Grass"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!Grass)
		{
			return;
		}
		MakeTransforms(Sprigs, Grass->GetBounds().BoxExtent.Z * 2.0, Xfs);
		UHierarchicalInstancedStaticMeshComponent* Comp = NewObject<UHierarchicalInstancedStaticMeshComponent>(Ctx.Owner);
		PrepareComponent(Ctx, Comp);
		Comp->SetStaticMesh(Grass);
		if (UMaterialInterface* Material = LoadMaterial(FallbackMaterialPath))
		{
			for (int32 Slot = 0; Slot < Comp->GetNumMaterials(); ++Slot)
			{
				Comp->SetMaterial(Slot, Material);
			}
		}
		Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Comp->SetCanEverAffectNavigation(false);
		Comp->SetCullDistances(CullEndCm * 3 / 4, CullEndCm);
		if (Tuft)
		{
			Comp->NumCustomDataFloats = 4;
			Comp->bEvaluateWorldPositionOffset = false; // (as PlaceGrass: the sway is not made for these UVs)
			Comp->RegisterComponent();
			AddGrassTufts(Ctx, Comp, Xfs);
		}
		else
		{
			Comp->RegisterComponent();
			Comp->AddInstances(Xfs, false, false);
		}
		Ctx.Parts->Add(Comp);
	}

	// ---------------------------------------------------------------------------------------------
	// Marching squares contour extraction (negative = inside feature)
	// ---------------------------------------------------------------------------------------------
	struct FSegment
	{
		FVector2f A;
		FVector2f B;
		FVector2f OutA;
		FVector2f OutB;
	};

	static FVector2f OutwardAt(TFunctionRef<float(float, float)> Field, const FVector2f& P, const FVector2f& Fallback)
	{
		const float H = 0.6f;
		const FVector2f G(Field(P.X + H, P.Y) - Field(P.X - H, P.Y), Field(P.X, P.Y + H) - Field(P.X, P.Y - H));
		return G.SizeSquared() > 1.e-10f ? G.GetSafeNormal() : Fallback;
	}

	static void March(const FHqHole& Hole, float Cell, TFunctionRef<float(float, float)> Field, TArray<FSegment>& Out)
	{
		Out.Reset();
		const int32 CellsX = FMath::Clamp(FMath::CeilToInt32(Hole.Width / Cell), 1, 2048);
		const int32 CellsZ = FMath::Clamp(FMath::CeilToInt32(Hole.Depth / Cell), 1, 2048);
		const float StepX = Hole.Width / static_cast<float>(CellsX);
		const float StepZ = Hole.Depth / static_cast<float>(CellsZ);

		TArray<float> Values;
		Values.SetNumUninitialized((CellsX + 1) * (CellsZ + 1));
		for (int32 J = 0; J <= CellsZ; ++J)
		{
			for (int32 I = 0; I <= CellsX; ++I)
			{
				Values[J * (CellsX + 1) + I] = Field(Hole.MinX + I * StepX, Hole.MinZ + J * StepZ);
			}
		}

		for (int32 J = 0; J < CellsZ; ++J)
		{
			for (int32 I = 0; I < CellsX; ++I)
			{
				const int32 Row = J * (CellsX + 1) + I;
				const float V[4] = { Values[Row], Values[Row + 1], Values[Row + CellsX + 2], Values[Row + CellsX + 1] };
				const float X0 = Hole.MinX + I * StepX;
				const float Z0 = Hole.MinZ + J * StepZ;
				const FVector2f C[4] = {
					FVector2f(X0, Z0), FVector2f(X0 + StepX, Z0), FVector2f(X0 + StepX, Z0 + StepZ), FVector2f(X0, Z0 + StepZ) };
				FVector2f Cross[4];
				int32 Count = 0;
				for (int32 E = 0; E < 4; ++E)
				{
					const int32 Next = (E + 1) % 4;
					if ((V[E] < 0.0f) != (V[Next] < 0.0f))
					{
						const float T = FMath::Clamp(V[E] / (V[E] - V[Next]), 0.0f, 1.0f);
						Cross[Count++] = C[E] + (C[Next] - C[E]) * T;
					}
				}
				for (int32 K = 0; K + 1 < Count; K += 2)
				{
					FSegment Seg;
					Seg.A = Cross[K];
					Seg.B = Cross[K + 1];
					const FVector2f Along = (Seg.B - Seg.A).GetSafeNormal();
					const FVector2f Perp(-Along.Y, Along.X);
					Seg.OutA = OutwardAt(Field, Seg.A, Perp);
					Seg.OutB = OutwardAt(Field, Seg.B, Perp);
					Out.Add(Seg);
				}
			}
		}
	}

	static float TotalLength(const TArray<FSegment>& Segments)
	{
		float Length = 0.0f;
		for (const FSegment& Seg : Segments)
		{
			Length += (Seg.B - Seg.A).Size();
		}
		return Length;
	}

	static int32 StochasticCount(float Expected, FRandomStream& Rng)
	{
		return FMath::FloorToInt32(Expected + Rng.FRand());
	}

	// ---------------------------------------------------------------------------------------------
	// A. Cart path, fences, bench, yardage post, bridges
	// ---------------------------------------------------------------------------------------------
	struct FPathPoint
	{
		FVector2f P = FVector2f::ZeroVector;
		FVector2f Outer = FVector2f::ZeroVector;
		float Along = 0.0f;
		float Ground = 0.0f;
		float DeckY = 0.0f;
		bool bWet = false;
	};

	static void BuildPath(FContext& Ctx)
	{
		const FHqHole& Hole = *Ctx.Hole;
		const FVector2f Tee(Hole.Tee.X, Hole.Tee.Z);
		const FVector2f Pin(Hole.Pin.X, Hole.Pin.Z);

		float HoleDist = (Pin - Tee).Size();
		FVector2f Fwd(FMath::Sin(Hole.TeeHeading), -FMath::Cos(Hole.TeeHeading));
		if (HoleDist > 15.0f)
		{
			Fwd = (Pin - Tee) / HoleDist;
		}
		else
		{
			HoleDist = 150.0f;
		}
		HoleDist = FMath::Min(HoleDist, 800.0f);
		const FVector2f Right(-Fwd.Y, Fwd.X);

		// Pick the drier side, preferring the left.
		int32 LeftWater = 0;
		int32 RightWater = 0;
		for (float A = 0.0f; A <= 120.0f; A += 6.0f)
		{
			for (float Lat = 10.0f; Lat <= 24.0f; Lat += 7.0f)
			{
				const FVector2f L = Tee + Fwd * A - Right * Lat;
				const FVector2f R = Tee + Fwd * A + Right * Lat;
				LeftWater += Sample(Hole, L.X, L.Y).Water < 1.0f ? 1 : 0;
				RightWater += Sample(Hole, R.X, R.Y).Water < 1.0f ? 1 : 0;
			}
		}
		const int32 Bias = Hole.Course == TEXT("autumn-ridge") ? 4 : 0;
		const float Side = (RightWater + Bias < LeftWater) ? 1.0f : -1.0f;

		// Omit cart path on short par 3s (<140 m) where a continuous road looks cluttered or nonsensical.
		if (HoleDist < 140.0f)
		{
			Ctx.PathAudit.OmitReason = TEXT("short_hole");
			return;
		}

		// Build one smooth, low-curvature path from sparse control points (every 35 m) — zero sine waves, zero per-sample jags.
		const float CtrlStep = 35.0f;
		const int32 NumCtrl = FMath::Max(3, FMath::CeilToInt((HoleDist + 16.0f) / CtrlStep) + 1);
		TArray<float> CtrlAlong;
		TArray<float> CtrlLat;
		CtrlAlong.SetNum(NumCtrl);
		CtrlLat.SetNum(NumCtrl);
		int32 BlockedCtrl = 0;
		int32 WetCtrl = 0;
		for (int32 C = 0; C < NumCtrl; ++C)
		{
			const float Frac = (float)C / (float)(NumCtrl - 1);
			const float Along = FMath::Lerp(-6.0f, HoleDist + 10.0f, Frac);
			CtrlAlong[C] = Along;
			float ChosenLat = -1.0f;
			float BestCost = MAX_flt;
			// Pass 1: prefer dry ground cleanly outside fairway/green/bunkers/tee
			for (float TryLat = 14.0f; TryLat <= 62.0f; TryLat += 2.0f)
			{
				const FVector2f P = Tee + Fwd * Along + Right * (Side * TryLat);
				const FHqHole::FSurfaceSample S = Sample(Hole, P.X, P.Y);
				const float Y = Hole.HeightAt(P.X, P.Y);
				if (S.Fairway >= (Hole.Course == TEXT("autumn-ridge") ? 7.2f : 3.2f) && S.Green >= 1.25f && S.Bunker >= 1.15f && S.Tee >= 2.2f && S.Water >= 1.06f && Y > Hole.WaterLevel + 0.25f)
				{
					if (!Hole.IsReferenceStand())
					{
						ChosenLat = TryLat;
						break;
					}
					// Prefer a contour-following line. Penalise steep approaches and
					// cross slopes before interpolation and clearance enforcement.
					const float Grade = FMath::Abs(Hole.HeightAt(P.X + Fwd.X * 5.f, P.Y + Fwd.Y * 5.f)
						- Hole.HeightAt(P.X - Fwd.X * 5.f, P.Y - Fwd.Y * 5.f)) * 0.1f;
					const float CrossGrade = FMath::Abs(Hole.HeightAt(P.X + Right.X * 2.f, P.Y + Right.Y * 2.f)
						- Hole.HeightAt(P.X - Right.X * 2.f, P.Y - Right.Y * 2.f)) * 0.25f;
					const float Change = C > 0 ? FMath::Abs(TryLat - CtrlLat[C - 1]) : 0.f;
					const float Cost = 0.20f * TryLat + 0.35f * Change + 20.f * CrossGrade + 100.f * FMath::Max(0.f, Grade - 0.12f);
					if (Cost < BestCost)
					{
						BestCost = Cost;
						ChosenLat = TryLat;
					}
				}
			}
			// Pass 2: allow short bridgeable water crossing (deck is built below) as long as playable surfaces are clear
			if (ChosenLat < 0.0f)
			{
				for (float TryLat = 14.0f; TryLat <= 62.0f; TryLat += 2.0f)
				{
					const FVector2f P = Tee + Fwd * Along + Right * (Side * TryLat);
					const FHqHole::FSurfaceSample S = Sample(Hole, P.X, P.Y);
					if (S.Fairway >= (Hole.Course == TEXT("autumn-ridge") ? 7.2f : 3.0f) && S.Green >= 1.22f && S.Bunker >= 1.12f && S.Tee >= 2.0f)
					{
						ChosenLat = TryLat;
						WetCtrl++;
						break;
					}
				}
			}
			if (ChosenLat < 0.0f)
			{
				BlockedCtrl++;
				ChosenLat = 28.0f;
			}
			CtrlLat[C] = ChosenLat;
		}
		// Omit if >35% of control points are over water or blocked by playable surfaces.
		if (BlockedCtrl * 3 > NumCtrl || WetCtrl * 3 > NumCtrl)
		{
			Ctx.PathAudit.OmitReason = (WetCtrl * 3 > NumCtrl) ? TEXT("excess_water") : TEXT("blocked_play");
			return;
		}

		// Smooth control points first, then sample densely along a smooth cubic curve.
		for (int32 Pass = 0; Pass < 4; ++Pass)
		{
			const TArray<float> Prev = CtrlLat;
			for (int32 C = 1; C + 1 < NumCtrl; ++C)
			{
				CtrlLat[C] = Prev[C - 1] * 0.25f + Prev[C] * 0.5f + Prev[C + 1] * 0.25f;
			}
		}

		const float Spacing = 2.0f;
		const int32 Num = FMath::FloorToInt32((HoleDist + 16.0f) / Spacing) + 1;
		TArray<float> Lateral;
		Lateral.SetNum(Num);
		for (int32 I = 0; I < Num; ++I)
		{
			const float Along = -6.0f + I * Spacing;
			const float U = FMath::Clamp((Along - CtrlAlong[0]) / FMath::Max(1.0f, CtrlAlong.Last() - CtrlAlong[0]), 0.0f, 1.0f);
			const float FIdx = U * (float)(NumCtrl - 1);
			const int32 K1 = FMath::Clamp(FMath::FloorToInt(FIdx), 0, NumCtrl - 2);
			const int32 K0 = FMath::Max(0, K1 - 1);
			const int32 K2 = FMath::Min(NumCtrl - 1, K1 + 1);
			const int32 K3 = FMath::Min(NumCtrl - 1, K1 + 2);
			const float T = FIdx - (float)K1;
			// Catmull-Rom interpolation for C1-smooth low-curvature spline
			const float T2 = T * T;
			const float T3 = T2 * T;
			const float P0 = CtrlLat[K0], P1 = CtrlLat[K1], P2 = CtrlLat[K2], P3 = CtrlLat[K3];
			Lateral[I] = 0.5f * ((2.0f * P1) + (-P0 + P2) * T + (2.0f * P0 - 5.0f * P1 + 4.0f * P2 - P3) * T2 + (-P0 + 3.0f * P1 - 3.0f * P2 + P3) * T3);
		}

		// Extra low-pass smoothing so the spline has gentle, natural curves.
		for (int32 Pass = 0; Pass < 16; ++Pass)
		{
			const TArray<float> Prev = Lateral;
			for (int32 I = 1; I + 1 < Num; ++I)
			{
				Lateral[I] = Prev[I - 1] * 0.25f + Prev[I] * 0.5f + Prev[I + 1] * 0.25f;
			}
		}
		// If smoothing pulled any sample inward toward a dogleg/bunker edge, gently nudge outward and re-smooth once.
		for (int32 I = 0; I < Num; ++I)
		{
			const float Along = -6.0f + I * Spacing;
			for (int32 Step = 0; Step < 28; ++Step)
			{
				const FVector2f P = Tee + Fwd * Along + Right * (Side * Lateral[I]);
				const FHqHole::FSurfaceSample S = Sample(Hole, P.X, P.Y);
				if (S.Fairway >= (Hole.Course == TEXT("autumn-ridge") ? 7.2f : 2.2f) && S.Green >= 1.16f && S.Bunker >= 1.08f) break;
				Lateral[I] += 1.5f;
			}
		}
		// Enforce gentle outward-preserving slope envelope so path never kinks sharply
		const float MaxStepLat = 0.28f * Spacing;
		for (int32 Sweep = 0; Sweep < 3; ++Sweep)
		{
			for (int32 I = 1; I < Num; ++I)
				if (Lateral[I] < Lateral[I - 1] - MaxStepLat) Lateral[I] = Lateral[I - 1] - MaxStepLat;
			for (int32 I = Num - 2; I >= 0; --I)
				if (Lateral[I] < Lateral[I + 1] - MaxStepLat) Lateral[I] = Lateral[I + 1] - MaxStepLat;
		}
		for (int32 Pass = 0; Pass < 18; ++Pass)
		{
			const TArray<float> Prev = Lateral;
			for (int32 I = 1; I + 1 < Num; ++I)
			{
				Lateral[I] = Prev[I - 1] * 0.25f + Prev[I] * 0.5f + Prev[I + 1] * 0.25f;
			}
		}
		// Round the corners left by the slope limiter over a 16 m window.
		// A convex average preserves the grade bound. Never move a point
		// inward past the route that was checked for playable surfaces.
		const TArray<float> Envelope = Lateral;
		constexpr int32 Radius = 4;
		for (int32 I = 0; I < Num; ++I)
		{
			float Sum = 0.f;
			for (int32 D = -Radius; D <= Radius; ++D)
				Sum += Envelope[FMath::Clamp(I + D, 0, Num - 1)] * (Radius + 1 - FMath::Abs(D));
			Lateral[I] = FMath::Max(Envelope[I], Sum / ((Radius + 1) * (Radius + 1)));
		}

		// Validate final smoothed path does not invade fairway/bunkers/green or climb extreme cliffs.
		int32 SteepCount = 0;
		int32 PlayableHits = 0;
		float PrevGroundY = 0.0f;
		for (int32 I = 0; I < Num; ++I)
		{
			const float Along = -6.0f + I * Spacing;
			const FVector2f P = Tee + Fwd * Along + Right * (Side * Lateral[I]);
			const FHqHole::FSurfaceSample S = Sample(Hole, P.X, P.Y);
			if (S.Fairway < 1.2f || S.Green < 1.08f || S.Bunker < 1.02f)
			{
				PlayableHits++;
			}
			const float GY = Hole.HeightAt(P.X, P.Y);
			if (I > 0 && FMath::Abs(GY - PrevGroundY) / Spacing > 0.28f)
			{
				SteepCount++;
			}
			PrevGroundY = GY;
		}
		if (PlayableHits > 8)
		{
			Ctx.PathAudit.OmitReason = TEXT("crosses_playable");
			return;
		}
		if (SteepCount * 4 > Num)
		{
			Ctx.PathAudit.OmitReason = TEXT("too_steep");
			return;
		}

		TArray<FPathPoint> Path;
		Path.SetNum(Num);
		float TotalPathLen = 0.0f;
		for (int32 I = 0; I < Num; ++I)
		{
			Path[I].Along = -6.0f + I * Spacing;
			Path[I].P = Tee + Fwd * Path[I].Along + Right * (Side * Lateral[I]);
			if (I > 0) TotalPathLen += (Path[I].P - Path[I - 1].P).Size();
		}
		float MaxDeg10m = 0.0f;
		const int32 Step10 = FMath::Max(1, FMath::RoundToInt(10.0f / Spacing));
		for (int32 I = Step10; I + Step10 < Num; ++I)
		{
			const FVector2f A = (Path[I].P - Path[I - Step10].P).GetSafeNormal();
			const FVector2f B = (Path[I + Step10].P - Path[I].P).GetSafeNormal();
			const float Deg = FMath::RadiansToDegrees(FMath::Acos(FMath::Clamp(FVector2f::DotProduct(A, B), -1.0f, 1.0f)));
			MaxDeg10m = FMath::Max(MaxDeg10m, Deg);
		}
		Ctx.PathAudit.bEmitted = true;
		Ctx.PathAudit.LengthM = TotalPathLen;
		Ctx.PathAudit.MaxDegPer10m = MaxDeg10m;
		Ctx.PathAudit.Points = Num;
		if (Hole.IsReferenceStand() && Hole.bSummerStudy)
			for (const auto& Pt : Path) Ctx.PathAudit.Centreline.Add(Pt.P);

		TArray<bool> RawWet;
		RawWet.SetNum(Num);
		for (int32 I = 0; I < Num; ++I)
		{
			FPathPoint& Pt = Path[I];
			const FVector2f T = (Path[FMath::Min(I + 1, Num - 1)].P - Path[FMath::Max(I - 1, 0)].P).GetSafeNormal();
			FVector2f N(-T.Y, T.X);
			if (FVector2f::DotProduct(N, Right * Side) < 0.0f)
			{
				N = -N;
			}
			Pt.Outer = N;
			const float RawY = Hole.HeightAt(Pt.P.X, Pt.P.Y);
			Pt.Ground = HqCourseArch::SculptGroundHeight(Hole, Pt.P.X, Pt.P.Y, RawY);
			RawWet[I] = RawY < Hole.WaterLevel + 0.12f || Sample(Hole, Pt.P.X, Pt.P.Y).Water < 1.01f;
		}
		for (int32 I = 0; I < Num; ++I)
		{
			Path[I].bWet = RawWet[I] || (I > 0 && RawWet[I - 1]) || (I + 1 < Num && RawWet[I + 1]);
			Path[I].DeckY = Path[I].bWet ? FMath::Max(Path[I].Ground, Hole.WaterLevel + 0.5f) : Path[I].Ground;
		}
		// Ramp the approaches up to each bridge deck.
		auto Ramp = [&Path](int32 I, int32 From)
		{
			if (Path[From].DeckY > Path[From].Ground + 0.01f)
			{
				Path[I].DeckY = FMath::Max(Path[I].DeckY, Path[From].DeckY - 0.18f);
			}
		};
		for (int32 I = 1; I < Num; ++I)
		{
			Ramp(I, I - 1);
		}
		for (int32 I = Num - 2; I >= 0; --I)
		{
			Ramp(I, I + 1);
		}

		// Crowned gravel ribbon. The ground is drawn in triangles about 1 m across, so the ribbon is laid on
		// it every 0.5 m along and about 0.6 m across: with the 2 m path points alone, humps between them
		// rose through the gravel and cut the path into pieces.
		constexpr int32 Cols = 7;
		constexpr int32 Sub = 4;
		const float Offsets[Cols] = { -1.42f, -1.03f, -0.515f, 0.0f, 0.515f, 1.03f, 1.42f };
		const float Heights[Cols] = { -0.15f, 0.065f, 0.11f, 0.135f, 0.11f, 0.065f, -0.15f };
		const int32 Rows = (Num - 1) * Sub + 1;
		FMeshBuf& Gravel = Ctx.Gravel;
		for (int32 R = 0; R < Rows; ++R)
		{
			const int32 I0 = R / Sub;
			const int32 I1 = FMath::Min(I0 + 1, Num - 1);
			const float T = (float)(R % Sub) / (float)Sub;
			const FVector2f Mid = FMath::Lerp(Path[I0].P, Path[I1].P, T);
			const FVector2f Outer = FMath::Lerp(Path[I0].Outer, Path[I1].Outer, T).GetSafeNormal();
			const float Lift = FMath::Lerp(Path[I0].DeckY - Path[I0].Ground, Path[I1].DeckY - Path[I1].Ground, T);
			const float Along = FMath::Lerp(Path[I0].Along, Path[I1].Along, T);
			for (int32 J = 0; J < Cols; ++J)
			{
				const FVector2f Q = Mid + Outer * Offsets[J];
				const bool bEdge = J == 0 || J == Cols - 1;
				const float Profile = Hole.IsReferenceStand() && !bEdge && Lift < 0.01f ? 0.42f : 1.f;
				const float Y = GroundY(Hole, Q.X, Q.Y) + Heights[J] * Profile + (bEdge ? 0.0f : Lift);
				Gravel.Verts.Add(ToU(Q, Y));
				Gravel.UVs.Add(FVector2D(Offsets[J] / 2.0f, Along / 2.0f));
			}
		}
		for (int32 R = 0; R < Rows; ++R)
		{
			for (int32 J = 0; J < Cols; ++J)
			{
				const FVector Tangent = Gravel.Verts[FMath::Min(R + 1, Rows - 1) * Cols + J] - Gravel.Verts[FMath::Max(R - 1, 0) * Cols + J];
				const FVector Across = Gravel.Verts[R * Cols + FMath::Min(J + 1, Cols - 1)] - Gravel.Verts[R * Cols + FMath::Max(J - 1, 0)];
				FVector N = FVector::CrossProduct(Tangent, Across).GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
				if (N.Z < 0.0)
				{
					N = -N;
				}
				Gravel.Normals.Add(N);
			}
		}
		for (int32 I = 0; I + 1 < Num; ++I)
		{
			if (Path[I].bWet || Path[I + 1].bWet)
			{
				continue;
			}
			for (int32 R = I * Sub; R < (I + 1) * Sub; ++R)
			{
				for (int32 J = 0; J + 1 < Cols; ++J)
				{
					const int32 A = R * Cols + J;
					const int32 B = A + Cols;
					Gravel.IndexedTri(A, B, B + 1, FVector::UpVector);
					Gravel.IndexedTri(A, B + 1, A + 1, FVector::UpVector);
				}
			}
		}

		// Plank bridges.
		FMeshBuf& Wood = Ctx.DarkTimber;
		for (int32 I = 0; I + 1 < Num; ++I)
		{
			const FPathPoint& P0 = Path[I];
			const FPathPoint& P1 = Path[I + 1];
			if (!P0.bWet && !P1.bWet)
			{
				continue;
			}
			const float SegLen = (P1.P - P0.P).Size();
			const int32 Planks = FMath::Max(1, FMath::CeilToInt32(SegLen / 0.34f));
			const FVector Start = ToU(P0.P, P0.DeckY + 0.05f);
			const FVector End = ToU(P1.P, P1.DeckY + 0.05f);
			const FVector Dir = (End - Start).GetSafeNormal();
			const FVector Across = FVector::CrossProduct(FVector::UpVector, Dir).GetSafeNormal();
			const FVector Up = FVector::CrossProduct(Dir, Across).GetSafeNormal();
			for (int32 K = 0; K < Planks; ++K)
			{
				const double T = (K + 0.5) / Planks;
				Wood.Box(FMath::Lerp(Start, End, T), Dir, Across, Up, SegLen * 50.0 / Planks - 1.0, 160.0, 4.0);
			}
			for (int32 Edge = -1; Edge <= 1; Edge += 2)
			{
				const FVector2f E0 = P0.P + P0.Outer * (1.52f * Edge);
				const FVector2f E1 = P1.P + P1.Outer * (1.52f * Edge);
				Wood.Beam(ToU(E0, P0.DeckY + 0.15f), ToU(E1, P1.DeckY + 0.15f), 8.0, 7.0);
				Wood.Beam(ToU(E0, P0.DeckY + 0.58f), ToU(E1, P1.DeckY + 0.58f), 3.0, 4.0);
				Wood.Beam(ToU(E0, P0.DeckY + 1.02f), ToU(E1, P1.DeckY + 1.02f), 5.0, 4.0);
				Wood.Post(E0, P0.DeckY - 1.8f, P0.DeckY + 1.06f, 0.07f);
				Wood.Post(E1, P1.DeckY - 1.8f, P1.DeckY + 1.06f, 0.07f);
			}
		}

		// Split-rail fence along the outer edge.
		bool bHasPrev = false;
		FVector2f PrevPost = FVector2f::ZeroVector;
		float PrevGround = 0.0f;
		float Travelled = 2.8f;
		for (int32 I = 0; I + 1 < Num; ++I)
		{
			const FPathPoint& P0 = Path[I];
			const FPathPoint& P1 = Path[I + 1];
			if (P0.Along < 2.0f || P0.Along > 92.0f)
			{
				continue;
			}
			if (P0.bWet || P1.bWet)
			{
				bHasPrev = false;
				Travelled = 2.8f;
				continue;
			}
			const FVector2f F0 = P0.P + P0.Outer * 2.2f;
			const FVector2f F1 = P1.P + P1.Outer * 2.2f;
			const float Len = (F1 - F0).Size();
			float D = FMath::Max(0.0f, 2.8f - Travelled);
			while (D <= Len)
			{
				const FVector2f Q = FMath::Lerp(F0, F1, Len > 0.0f ? D / Len : 0.0f);
				const FHqHole::FSurfaceSample S = Sample(Hole, Q.X, Q.Y);
				const bool bBlocked = OnPlayable(S) || S.Water < 1.02f || S.Bunker < 1.05f || Hole.IsInsideLandmarkExclusion(Q.X, Q.Y, 0.5f);
				if (!bBlocked)
				{
					const float G = GroundY(Hole, Q.X, Q.Y);
					Wood.Post(Q, G - 0.25f, G + 1.05f, 0.055f);
					if (bHasPrev)
					{
						Wood.Beam(ToU(PrevPost, PrevGround + 0.42f), ToU(Q, G + 0.42f), 2.5, 4.5);
						Wood.Beam(ToU(PrevPost, PrevGround + 0.86f), ToU(Q, G + 0.86f), 2.5, 4.5);
					}
					PrevPost = Q;
					PrevGround = G;
				}
				bHasPrev = !bBlocked;
				Travelled = D - Len;
				D += 2.8f;
			}
			Travelled = (D - 2.8f <= Len && D - 2.8f >= 0.0f) ? Len - (D - 2.8f) : Travelled + Len;
		}

		// Tee bench and yardage marker on the hole side of the path.
		auto FurnitureSpot = [&Path, &Hole, Num](float Along, FVector2f& OutPos, FVector2f& OutFacing) -> bool
		{
			const int32 Index = FMath::Clamp(FMath::RoundToInt32((Along + 8.0f) / 2.0f), 0, Num - 1);
			const FPathPoint& Pt = Path[Index];
			OutFacing = -Pt.Outer;
			OutPos = Pt.P + OutFacing * 2.7f;
			const FHqHole::FSurfaceSample S = Sample(Hole, OutPos.X, OutPos.Y);
			return !Pt.bWet && S.Tee > 0.5f && S.Green > 1.08f && S.Water > 1.05f && S.Bunker > 1.05f;
		};

		FVector2f Spot;
		FVector2f Facing;
		if (FurnitureSpot(4.5f, Spot, Facing))
		{
			const FVector2f AlongDir(-Facing.Y, Facing.X);
			const float G = GroundY(Hole, Spot.X, Spot.Y);
			const FVector AX = DirU(AlongDir);
			const FVector AY = DirU(Facing);
			FMeshBuf& Bench = Ctx.Timber;
			for (int32 Slat = -1; Slat <= 1; ++Slat)
			{
				Bench.Box(ToU(Spot + Facing * (0.15f * Slat), G + 0.46f), AX, AY, FVector::UpVector, 90.0, 6.5, 3.0);
			}
			Bench.Box(ToU(Spot - Facing * 0.27f, G + 0.70f), AX, AY, FVector::UpVector, 90.0, 3.0, 7.0);
			Bench.Box(ToU(Spot - Facing * 0.29f, G + 0.90f), AX, AY, FVector::UpVector, 90.0, 3.0, 7.0);
			for (int32 Leg = -1; Leg <= 1; Leg += 2)
			{
				const FVector2f L = Spot + AlongDir * (0.72f * Leg);
				Ctx.DarkTimber.Box(ToU(L, G + 0.17f), AX, AY, FVector::UpVector, 5.0, 21.0, 27.0);
				Ctx.DarkTimber.Post(L - Facing * 0.24f, G, G + 0.98f, 0.04f);
			}
		}
		if (FurnitureSpot(8.0f, Spot, Facing))
		{
			const float G = GroundY(Hole, Spot.X, Spot.Y);
			FRandomStream Rng(Hole.Number * 991 + 5);
			Ctx.Rock.Boulder(ToU(Spot, G + 0.08f), FVector(34.0, 34.0, 22.0), 0.3f, Rng);
			Ctx.Timber.Post(Spot, G, G + 0.95f, 0.085f);
			Ctx.DarkTimber.Post(Spot, G + 0.95f, G + 1.03f, 0.115f);
		}
	}

	// ---------------------------------------------------------------------------------------------
	// B. Bunker lips and rim fescue
	// ---------------------------------------------------------------------------------------------
	// March the same continuous contour as the terrain material. Nearest
	// texels can misplace a whole tuft into sand on a diagonal section.
	static float BankValue(const FHqHole& Hole, float X, float Z, float* Green = nullptr)
	{
		const int32 N = Hole.SurfaceRes;
		const float U = (X - Hole.MinX) * N / Hole.Width - 0.5f;
		const float V = (Z - Hole.MinZ) * N / Hole.Depth - 0.5f;
		const int32 I = FMath::FloorToInt(U), J = FMath::FloorToInt(V);
		if (I < 0 || J < 0 || I + 1 >= N || J + 1 >= N) return 2.55f;
		const uint8* Data = Hole.SurfaceA.GetData() + (J * N + I) * 4;
		auto Sample = [&](int32 C)
		{
			return FMath::Lerp(FMath::Lerp(float(Data[C]), float(Data[C + 4]), U - I),
				FMath::Lerp(float(Data[4*N + C]), float(Data[4*N + C + 4]), U - I), V - J);
		};
		if (Green) *Green = Sample(1);
		return Sample(2) / 100.f;
	}

	static void BuildBunkers(FContext& Ctx)
	{
		const FHqHole& Hole = *Ctx.Hole;
		auto Field = [&Hole](float X, float Z) -> float
		{
			return Hole.IsReferenceStand() ? BankValue(Hole,X,Z)-1.f : Sample(Hole,X,Z).Bunker-0.92f;
		};

		const float Stride = Hole.SurfaceRes > 128 ? 2.0f : 1.0f;
		float Cell = FMath::Clamp(Hole.Width / static_cast<float>(Hole.SurfaceRes) * Stride, 0.6f, 1.5f);
		TArray<FSegment> Segments;
		March(Hole, Cell, Field, Segments);
		// Coarsen rather than truncate so every bunker keeps a closed collar (2 quads per segment).
		for (int32 Try = 0; Try < 5 && Segments.Num() > 1750; ++Try)
		{
			Cell *= 1.3f;
			March(Hole, Cell, Field, Segments);
		}

		const bool bWild = Hole.Course == TEXT("old-heath") || Hole.Course == TEXT("cliff-coast");
		const float Density = bWild ? 3.2f : 1.8f;
		const float Length = TotalLength(Segments);
		const float Rate = Length > 0.0f ? FMath::Min(Density, 1800.0f / Length) : 0.0f;

		FRandomStream Rng(Hole.Number * 7919 + 11);
		FMeshBuf& Lip = Ctx.Lip;
		// Sand, exposed soil and the grass shoulder share the terrain surface.
		// A second rim built from coarse contour segments cannot match its triangles.
		// Clean manicured grass bunker lips: terrain itself already sculpts smooth recessed bunker bowls.
		// Only wild links/heathland courses get light outer rough fescue well outside the sand edge (never ragged brown walls or weeds in sand).
		if (bWild)
		{
			const int32 MaxSegments = FMath::Min(Segments.Num(), 1750);
			for (int32 I = 0; I < MaxSegments; ++I)
			{
				const FSegment& Seg = Segments[I];
				const int32 Tufts = StochasticCount(Rate * 0.35f * (Seg.B - Seg.A).Size(), Rng);
				for (int32 K = 0; K < Tufts; ++K)
				{
					const float T = Rng.FRand();
					const FVector2f Out = FMath::Lerp(Seg.OutA, Seg.OutB, T).GetSafeNormal();
					const FVector2f Q = FMath::Lerp(Seg.A, Seg.B, T) + Out * Rng.FRandRange(0.65f, 1.35f);
					const FHqHole::FSurfaceSample S = Sample(Hole, Q.X, Q.Y);
					if (S.Bunker > 1.25f && S.Green > 1.15f && S.Tee > 1.0f && S.Fairway > 0.8f)
					{
						AddSprig(Ctx.LipGrass, 900, Q, GroundY(Hole, Q.X, Q.Y) - 0.02f,
							0.32f * Rng.FRandRange(0.8f, 1.4f), Rng.FRandRange(0.8f, 1.1f), Rng);
					}
				}
			}
		}
		// v8 Autumn Ridge: v7 lip restored (no raised hedge). Sparse short fescue blades, 5-10 cm,
		// rooted on the lip and leaning slightly over the sand.
		if (!bWild && Hole.Course == TEXT("autumn-ridge") && !Hole.bCartoon && !Hole.bBlock)
		{
			UStaticMesh* Clump = Hole.IsReferenceStand()
				? LoadObject<UStaticMesh>(nullptr,TEXT("/Game/SW/Meshes/SM_FescueClumpB.SM_FescueClumpB"))
				: LoadGrassTuft();
			if (Clump)
			{
				const double MeshH = FMath::Max(1.0, Clump->GetBounds().BoxExtent.Z * 2.0);
				TArray<FTransform> Blades;
				FRandomStream LRng(Hole.Number * 4409 + 7);
				for (const FSegment& Seg : Segments)
				{
					const float Len = (Seg.B - Seg.A).Size();
					const float Spacing = Hole.IsReferenceStand() ? 0.073f : 0.55f;
					const int32 N = FMath::Max(1, FMath::RoundToInt(Len / Spacing));
					for (int32 K = 0; K < N; ++K)
					{
						const float Breaks = Hole.IsReferenceStand()
							? FMath::Lerp(0.04f, 0.44f, FMath::SmoothStep(-0.15f, 0.28f, Noise(Seg.A.X, Seg.A.Y, 2.5f, 3.2f))) : 0.35f;
						if (LRng.FRand() < Breaks) continue;
						const float T = (K + LRng.FRand()) / float(N);
						const FVector2f Out = FMath::Lerp(Seg.OutA, Seg.OutB, T).GetSafeNormal();
						const FVector2f Q = FMath::Lerp(Seg.A, Seg.B, T) + Out * LRng.FRandRange(0.02f, 0.16f);
						if (Hole.IsReferenceStand() && BankValue(Hole,Q.X,Q.Y) < 1.003f) continue;
						const float Hm = Hole.IsReferenceStand() ? LRng.FRandRange(0.055f, 0.16f) : LRng.FRandRange(0.05f, 0.10f);
						const double Scale = Hm * 100.0 / MeshH;
						const FVector Inward = Hq::Direction(FVector3f(-Out.X, 0.f, -Out.Y));
						const FVector Up = FMath::Lerp(FVector::UpVector, Inward, 0.38f).GetSafeNormal();
						const FQuat Rot = FQuat::FindBetweenNormals(FVector::UpVector, Up) * FQuat(FVector::UpVector, LRng.FRandRange(0.f, 2.f * PI));
						Blades.Add(FTransform(Rot, Hq::ToUnreal(Q.X, GroundY(Hole, Q.X, Q.Y) - 0.01f, Q.Y), Hole.IsReferenceStand() ? FVector(Scale*1.95,Scale*1.95,Scale) : FVector(Scale*0.7,Scale*0.7,Scale)));
					}
				}
				if (Blades.Num() > 0)
				{
					UHierarchicalInstancedStaticMeshComponent* Comp = NewObject<UHierarchicalInstancedStaticMeshComponent>(Ctx.Owner);
					PrepareComponent(Ctx, Comp);
					Comp->SetStaticMesh(Clump);
					if (Hole.IsReferenceStand())
						Comp->SetMaterial(0,LoadMaterial(TEXT("/Game/SW/M_Meadow.M_Meadow")));
					Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
					Comp->SetCanEverAffectNavigation(false);
					Comp->SetCastShadow(false);
					Comp->SetCullDistances(6000, 9000);
					Comp->NumCustomDataFloats = 4;
					Comp->bEvaluateWorldPositionOffset = false;
					Comp->RegisterComponent();
					AddGrassTufts(Ctx, Comp, Blades);
					Ctx.Parts->Add(Comp);
				}
			}
		}
		(void)Lip;
	}

	// ---------------------------------------------------------------------------------------------
	// C. Shoreline rip-rap and planting
	// ---------------------------------------------------------------------------------------------
	static void BuildShoreline(FContext& Ctx)
	{
		const FHqHole& Hole = *Ctx.Hole;
		auto Field = [&Hole](float X, float Z) -> float
		{
			FHqHole::FSurfaceSample S;
			if (!Hole.SampleSurface(X, Z, S))
			{
				return 1.0f;
			}
			if (Hole.IsReferenceStand())
			{
				// Place reeds at the visible waterline, not the outer edge
				// of the gameplay hazard. Ignore unrelated low ground.
				return FMath::Max(S.Water - 1.24f, GroundY(Hole, X, Z) - Hole.WaterLevel);
			}
			return FMath::Min(S.Water - 1.0f, Hole.HeightAt(X, Z) - Hole.WaterLevel - 0.08f);
		};

		TArray<FSegment> Segments;
		March(Hole, 1.35f, Field, Segments);

		const FVector2f Mid((Hole.Tee.X + Hole.Pin.X) * 0.5f, (Hole.Tee.Z + Hole.Pin.Z) * 0.5f);
		Segments.RemoveAll([&Mid](const FSegment& Seg)
		{
			return (Seg.A - Mid).SizeSquared() > 260.0f * 260.0f;
		});
		if (Segments.Num() == 0)
		{
			return;
		}

		const float Length = FMath::Max(TotalLength(Segments), 1.0f);
		const float ReedRate = FMath::Min(Hole.IsReferenceStand() ? 6.8f : 3.8f, 2400.0f / Length);
		const float SedgeRate = FMath::Min(4.2f, 2600.0f / Length);
		const float FernRate = FMath::Min(0.95f, 500.0f / Length);
		const bool bCoastal = (Hole.Course == TEXT("cliff-coast"));
		const bool bHeath = (Hole.Course == TEXT("old-heath"));
		FRandomStream Rng(Hole.Number * 1993 + 73);

		int32 BoulderCount = 0;
		for (const FSegment& Seg : Segments)
		{
			const float SegLen = (Seg.B - Seg.A).Size();
			if (SegLen < 0.05f) continue;

			const FVector2f P = (Seg.A + Seg.B) * 0.5f;
			const FVector2f Out = (Seg.OutA + Seg.OutB).GetSafeNormal();
			const FVector2f Along(-Out.Y, Out.X);
			const FHqHole::FSurfaceSample S = Sample(Hole, P.X, P.Y);
			if (S.Green < 1.04f || S.Tee < 0.5f) continue;

			// Alternate rocky granite points (~40%, higher on cliff-coast) with lush planted reed/sedge coves
			const float RockPatch = Noise(P.X, P.Y, 14.0f, 11.7f + Hole.Number * 1.3f);
			const float RockThresh = bCoastal ? -0.15f : 0.12f;
			if (RockPatch > RockThresh && BoulderCount < 1100)
			{
				const int32 Cluster = Rng.RandRange(1, 3);
				for (int32 K = 0; K < Cluster && BoulderCount < 1100; ++K)
				{
					const FVector2f Q = P + Along * Rng.FRandRange(-0.75f, 0.75f) + Out * Rng.FRandRange(-0.35f, 0.55f);
					const float R = Rng.FRandRange(0.28f, bCoastal ? 0.95f : 0.68f);
					const float QY = GroundY(Hole, Q.X, Q.Y);
					const FVector Radii(R * 100.0, R * Rng.FRandRange(75.0f, 125.0f), R * Rng.FRandRange(52.0f, 78.0f));
					Ctx.Rock.Boulder(ToU(Q, QY + R * 0.18f), Radii, Rng.FRandRange(0.0f, UE_TWO_PI), Rng);
					++BoulderCount;
				}
			}

			// Tier 1: Tall reeds right in the water margin (also tucked between rocky points)
			const float Colony = Hole.IsReferenceStand() ? (Hole.bSummerStudy ? 0.f : 0.16f) + 1.45f * FMath::SmoothStep(-0.25f, 0.22f, Noise(P.X, P.Y, 6.f, 7.f)) : 1.f;
			const int32 NReeds = StochasticCount(ReedRate * Colony * SegLen * (RockPatch > RockThresh ? 0.45f : 1.15f), Rng);
			for (int32 K = 0; K < NReeds; ++K)
			{
				const float T = Rng.FRand();
				const FVector2f O = FMath::Lerp(Seg.OutA, Seg.OutB, T).GetSafeNormal();
				const FVector2f Q = FMath::Lerp(Seg.A, Seg.B, T) + O * Rng.FRandRange(-0.45f, 0.25f);
				// Keep stems visible above the sculpted bank and shallow water.
				const float QY = FMath::Clamp(GroundY(Hole, Q.X, Q.Y), Hole.WaterLevel - 0.18f, Hole.WaterLevel + 0.20f);
				AddSprig(Ctx.Reeds, 2400, Q, QY - 0.06f, Rng.FRandRange(1.15f, 1.95f), Rng.FRandRange(0.75f, 1.15f), Rng);
			}

			// Tier 2: Dense golden-green sedge/fescue along the wet bank
			const int32 NSedge = StochasticCount(SedgeRate * SegLen * (Hole.bSummerStudy ? Colony : 1.f), Rng);
			for (int32 K = 0; K < NSedge; ++K)
			{
				const float T = Rng.FRand();
				const FVector2f O = FMath::Lerp(Seg.OutA, Seg.OutB, T).GetSafeNormal();
				const FVector2f Q = FMath::Lerp(Seg.A, Seg.B, T) + O * Rng.FRandRange(0.15f, 1.15f);
				const FHqHole::FSurfaceSample QS = Sample(Hole, Q.X, Q.Y);
				if (QS.Fairway > 0.2f && QS.Green > 1.05f && QS.Tee > 0.4f)
				{
					AddSprig(Ctx.Sedge, 2600, Q, GroundY(Hole, Q.X, Q.Y) - 0.03f, Rng.FRandRange(0.50f, 0.95f), Rng.FRandRange(0.95f, 1.45f), Rng);
				}
			}

			// Tier 3: Ferns / heather behind the bank
			const int32 NFern = StochasticCount(FernRate * SegLen, Rng);
			for (int32 K = 0; K < NFern; ++K)
			{
				const float T = Rng.FRand();
				const FVector2f O = FMath::Lerp(Seg.OutA, Seg.OutB, T).GetSafeNormal();
				const FVector2f Q = FMath::Lerp(Seg.A, Seg.B, T) + O * Rng.FRandRange(0.95f, 2.35f);
				const FHqHole::FSurfaceSample QS = Sample(Hole, Q.X, Q.Y);
				if (QS.Fairway > 0.8f && QS.Green > 1.08f && QS.Tee > 1.0f)
				{
					TArray<FSprig>& Dest = (bHeath || (K % 2 == 1)) ? Ctx.BankHeather : Ctx.BankBracken;
					AddSprig(Dest, 320, Q, GroundY(Hole, Q.X, Q.Y) - 0.04f, Rng.FRandRange(0.45f, 0.92f), Rng.FRandRange(1.0f, 1.45f), Rng);
				}
			}
		}
	}

	// ---------------------------------------------------------------------------------------------
	// D. Tree-to-ground undergrowth skirts
	// ---------------------------------------------------------------------------------------------
	static void BuildUndergrowth(FContext& Ctx)
	{
		const FHqHole& Hole = *Ctx.Hole;
		if (Hole.PlantFloats < 5 || Hole.Plants.Num() < Hole.PlantFloats)
		{
			return;
		}
		const FVector2f Tee2D(Hole.Tee.X, Hole.Tee.Z);
		const bool bHeath = (Hole.Course == TEXT("old-heath"));
		FRandomStream Rng(Hole.Number * 4099 + 19);

		for (int32 K = 0; K + 4 < Hole.Plants.Num(); K += Hole.PlantFloats)
		{
			const float PX = Hole.Plants[K + 1];
			const float PZ = Hole.Plants[K + 3];
			const float Height = Hole.Plants[K + 4];
			if (Height < 5.5f) continue;

			const FVector2f P(PX, PZ);
			if (!Hole.IsReferenceStand() && (P - Tee2D).SizeSquared() > 195.0f * 195.0f) continue;
			if (Rng.FRand() > 0.62f) continue;

			const int32 Count = Rng.RandRange(3, 5);
			for (int32 I = 0; I < Count; ++I)
			{
				const float Ang = Rng.FRandRange(0.0f, UE_TWO_PI);
				const float Rad = Rng.FRandRange(0.85f, 2.75f);
				const FVector2f Q(PX + FMath::Cos(Ang) * Rad, PZ + FMath::Sin(Ang) * Rad);
				const FHqHole::FSurfaceSample S = Sample(Hole, Q.X, Q.Y);
				if (S.Fairway <= 1.2f || S.Green <= 1.10f || S.Tee <= 1.5f || S.Bunker <= 1.05f || S.Water <= 1.05f)
				{
					continue;
				}
				const float QY = GroundY(Hole, Q.X, Q.Y) - 0.03f;
				if (I % 2 == 0)
				{
					AddSprig(Ctx.UnderGrass, 1200, Q, QY, Rng.FRandRange(0.35f, 0.72f), Rng.FRandRange(1.0f, 1.55f), Rng);
				}
				else if (bHeath || Rng.FRand() < 0.45f)
				{
					AddSprig(Ctx.UnderHeather, 450, Q, QY, Rng.FRandRange(0.45f, 0.88f), Rng.FRandRange(1.0f, 1.45f), Rng);
				}
				else
				{
					AddSprig(Ctx.UnderBracken, 450, Q, QY, Rng.FRandRange(0.48f, 0.92f), Rng.FRandRange(1.0f, 1.45f), Rng);
				}
			}
		}
	}

	// ---------------------------------------------------------------------------------------------
	// E. Foreground & Midground Course Architectural Framing (coastal outcrops, heathland fescue/heather & pines)
	// ---------------------------------------------------------------------------------------------
	static void BuildForegroundFraming(FContext& Ctx)
	{
		const FHqHole& Hole = *Ctx.Hole;
		const FVector2f Tee(Hole.Tee.X, Hole.Tee.Z);
		const FVector2f Pin(Hole.Pin.X, Hole.Pin.Z);
		float HoleDist = (Pin - Tee).Size();
		FVector2f Fwd(FMath::Sin(Hole.TeeHeading), -FMath::Cos(Hole.TeeHeading));
		if (HoleDist > 15.0f) Fwd = (Pin - Tee) / HoleDist;
		const FVector2f Right(-Fwd.Y, Fwd.X);
		FRandomStream Rng(Hole.Number * 6131 + 37);

		const bool bCoast = (Hole.Course == TEXT("cliff-coast"));
		const bool bHeath = (Hole.Course == TEXT("old-heath"));
		const bool bAutumn = (Hole.Course == TEXT("autumn-ridge"));

		auto SpawnTreeGrove = [&](const TCHAR* AssetPath, const TArray<FTransform>& Xfs, bool bCastShadow)
		{
			if (Xfs.Num() == 0) return;
			if (USkeletalMesh* SK = LoadObject<USkeletalMesh>(nullptr, AssetPath, nullptr, LOAD_NoWarn | LOAD_Quiet))
			{
				UInstancedSkinnedMeshComponent* Comp = NewObject<UInstancedSkinnedMeshComponent>(Ctx.Owner);
				PrepareComponent(Ctx, Comp);
				Comp->SetSkinnedAssetAndUpdate(SK);
				Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Comp->SetCastShadow(bCastShadow);
				Comp->RegisterComponent();
				TArray<int32> Idx;
				Idx.Init(0, Xfs.Num());
				Comp->AddInstances(Xfs, Idx, false, false);
				Ctx.Parts->Add(Comp);
			}
		};

		// 1. Subtle low fescue/fern framing tufts outside the far left/right front corners of the tee
		for (int32 SideI = -1; SideI <= 1; SideI += 2)
		{
			for (int32 K = 0; K < 22; ++K)
			{
				const float Along = Rng.FRandRange(5.0f, 24.0f);
				const float Lat = static_cast<float>(SideI) * Rng.FRandRange(7.5f, 15.5f);
				const FVector2f Q = Tee + Fwd * Along + Right * Lat;
				const FHqHole::FSurfaceSample S = Sample(Hole, Q.X, Q.Y);
				if (S.Tee <= 0.6f || S.Fairway <= 1.2f || S.Green <= 1.1f || S.Water <= 1.05f) continue;
				const float QY = GroundY(Hole, Q.X, Q.Y) - 0.03f;
				AddSprig(Ctx.UnderGrass, 2200, Q, QY, Rng.FRandRange(0.40f, 0.82f), Rng.FRandRange(1.0f, 1.55f), Rng);
				if (K % 3 == 0)
				{
					AddSprig(bHeath ? Ctx.UnderHeather : Ctx.UnderBracken, 900, Q, QY, Rng.FRandRange(0.48f, 0.92f), Rng.FRandRange(1.0f, 1.45f), Rng);
				}
			}
		}

		// 2. Cliff Coast: monumental coastal granite outcrops + wind-sculpted Monterey Cypress/Pine framing groves (GSPro Ombergs + Canyon Cliff!)
		if (bCoast)
		{
			for (int32 Cluster = 0; Cluster < 26; ++Cluster)
			{
				const float Side = (Cluster % 3 == 0) ? 1.0f : -1.0f;
				const float Along = Rng.FRandRange(16.0f, FMath::Min(HoleDist * 0.92f, 215.0f));
				const float Lat = Side * Rng.FRandRange(14.5f, 36.0f);
				const FVector2f Base = Tee + Fwd * Along + Right * Lat;
				const FHqHole::FSurfaceSample S = Sample(Hole, Base.X, Base.Y);
				if (S.Fairway <= 2.8f || S.Green <= 1.22f || S.Tee <= 4.5f || S.Bunker <= 1.12f || S.Water <= 1.04f) continue;
				const int32 RocksInCluster = Rng.RandRange(3, 5);
				for (int32 R = 0; R < RocksInCluster; ++R)
				{
					const FVector2f Q = Base + FVector2f(Rng.FRandRange(-2.8f, 2.8f), Rng.FRandRange(-2.8f, 2.8f));
					const float Rad = Rng.FRandRange(0.95f, 2.85f);
					const float QY = GroundY(Hole, Q.X, Q.Y);
					const FVector Radii(Rad * 125.0, Rad * Rng.FRandRange(80.0f, 135.0f), Rad * Rng.FRandRange(58.0f, 95.0f));
					Ctx.Rock.Boulder(ToU(Q, QY + Rad * 0.28f), Radii, Rng.FRandRange(0.0f, UE_TWO_PI), Rng);
				}
				for (int32 G = 0; G < 7; ++G)
				{
					const FVector2f Q = Base + FVector2f(Rng.FRandRange(-3.2f, 3.2f), Rng.FRandRange(-3.2f, 3.2f));
					AddSprig(Ctx.UnderGrass, 2200, Q, GroundY(Hole, Q.X, Q.Y) - 0.03f, Rng.FRandRange(0.50f, 1.05f), Rng.FRandRange(1.0f, 1.55f), Rng);
				}
			}

			// Inland right-ridge wind-sculpted coastal pine & cypress framing (keeps ocean left/horizon wide open!)
			const TCHAR* PinePath = TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_A.Tree_Baltic_Pine_01_A");
			if (USkeletalMesh* PineSK = LoadObject<USkeletalMesh>(nullptr, PinePath, nullptr, LOAD_NoWarn | LOAD_Quiet))
			{
				TArray<FTransform> Xfs;
				const double MeshH = FMath::Max(100.0, PineSK->GetBounds().BoxExtent.Z * 2.0);
				for (int32 G = 0; G < 9; ++G)
				{
					const float AlongC = Rng.FRandRange(38.0f, FMath::Min(HoleDist + 30.0f, 240.0f));
					const float LatC = Rng.FRandRange(22.0f, 52.0f);
					const int32 TreesInGrove = Rng.RandRange(4, 7);
					for (int32 T = 0; T < TreesInGrove; ++T)
					{
						const FVector2f Q = Tee + Fwd * (AlongC + Rng.FRandRange(-12.0f, 12.0f)) + Right * (LatC + Rng.FRandRange(-9.0f, 9.0f));
						if (Hole.IsInsideLandmarkExclusion(Q.X, Q.Y, 4.0f)) continue;
						const FHqHole::FSurfaceSample QS = Sample(Hole, Q.X, Q.Y);
						if (QS.Fairway <= 5.5f || QS.Green <= 1.30f || QS.Tee <= 14.0f || QS.Water <= 1.25f) continue;
						const float TargetH = Rng.FRandRange(9.5f, 17.5f);
						const double Sc = (TargetH * 100.0) / MeshH;
						Xfs.Add(FTransform(FRotator(0.0, Rng.FRandRange(0.0f, 360.0f), 0.0), ToU(Q, GroundY(Hole, Q.X, Q.Y) - 0.5f), FVector(Sc * Rng.FRandRange(0.95f, 1.25f), Sc * Rng.FRandRange(0.95f, 1.25f), Sc)));
					}
				}
				SpawnTreeGrove(PinePath, Xfs, true);
			}
		}

		// 3. Old Heath: dense clustered Scots pine & silver birch woodland walls + rich foreground heather/fescue drifts (GSPro 4 Heathland!)
		if (bHeath)
		{
			for (int32 Drift = 0; Drift < 42; ++Drift)
			{
				const float Side = (Drift % 2 == 0) ? -1.0f : 1.0f;
				const float Along = Rng.FRandRange(12.0f, FMath::Min(HoleDist * 0.92f, 215.0f));
				const float Lat = Side * Rng.FRandRange(11.5f, 40.0f);
				const FVector2f Base = Tee + Fwd * Along + Right * Lat;
				const FHqHole::FSurfaceSample S = Sample(Hole, Base.X, Base.Y);
				if (S.Fairway <= 2.2f || S.Green <= 1.18f || S.Tee <= 3.5f || S.Water <= 1.05f) continue;
				for (int32 K = 0; K < 8; ++K)
				{
					const FVector2f Q = Base + FVector2f(Rng.FRandRange(-3.5f, 3.5f), Rng.FRandRange(-3.5f, 3.5f));
					const FHqHole::FSurfaceSample QS = Sample(Hole, Q.X, Q.Y);
					if (QS.Fairway <= 1.6f || QS.Green <= 1.14f || QS.Tee <= 2.2f || QS.Water <= 1.05f) continue;
					const float QY = GroundY(Hole, Q.X, Q.Y) - 0.03f;
					AddSprig((K % 2 == 0) ? Ctx.UnderHeather : Ctx.UnderGrass, 2200, Q, QY, Rng.FRandRange(0.48f, 1.02f), Rng.FRandRange(1.1f, 1.65f), Rng);
				}
			}

			// Clustered Scots pine groves (18 groves x 6-8 trees) + Silver Birch accents covering flanking hills & horizon
			const TCHAR* PinePath = TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_A.Tree_Baltic_Pine_01_A");
			const TCHAR* BirchPath = TEXT("/Game/Megaplant_Library/Tree_Silver_Birch/Tree_Silver_Birch_01/Tree_Silver_Birch_01_A.Tree_Silver_Birch_01_A");
			USkeletalMesh* PineSK = LoadObject<USkeletalMesh>(nullptr, PinePath, nullptr, LOAD_NoWarn | LOAD_Quiet);
			USkeletalMesh* BirchSK = LoadObject<USkeletalMesh>(nullptr, BirchPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
			if (PineSK)
			{
				TArray<FTransform> PineXfs, BirchXfs;
				const double PineH = FMath::Max(100.0, PineSK->GetBounds().BoxExtent.Z * 2.0);
				const double BirchH = BirchSK ? FMath::Max(100.0, BirchSK->GetBounds().BoxExtent.Z * 2.0) : 1000.0;
				for (int32 Grove = 0; Grove < 20; ++Grove)
				{
					const float Side = (Grove % 2 == 0) ? -1.0f : 1.0f;
					const float AlongC = Rng.FRandRange(36.0f, FMath::Min(HoleDist + 75.0f, 300.0f));
					const float LatC = Side * Rng.FRandRange(22.0f, 74.0f);
					const int32 Count = Rng.RandRange(6, 9);
					for (int32 T = 0; T < Count; ++T)
					{
						const FVector2f Q = Tee + Fwd * (AlongC + Rng.FRandRange(-14.0f, 14.0f)) + Right * (LatC + Rng.FRandRange(-12.0f, 12.0f));
						if (Hole.IsInsideLandmarkExclusion(Q.X, Q.Y, 4.0f)) continue;
						const FHqHole::FSurfaceSample QS = Sample(Hole, Q.X, Q.Y);
						if (QS.Fairway <= 5.5f || QS.Green <= 1.32f || QS.Tee <= 14.0f || QS.Water <= 1.15f) continue;
						const float TargetH = Rng.FRandRange(12.5f, 22.0f);
						if (BirchSK && (T % 4 == 0))
						{
							const double Sc = (TargetH * 0.85 * 100.0) / BirchH;
							BirchXfs.Add(FTransform(FRotator(0.0, Rng.FRandRange(0.0f, 360.0f), 0.0), ToU(Q, GroundY(Hole, Q.X, Q.Y) - 0.45f), FVector(Sc * Rng.FRandRange(0.9f, 1.15f), Sc * Rng.FRandRange(0.9f, 1.15f), Sc)));
						}
						else
						{
							const double Sc = (TargetH * 100.0) / PineH;
							PineXfs.Add(FTransform(FRotator(0.0, Rng.FRandRange(0.0f, 360.0f), 0.0), ToU(Q, GroundY(Hole, Q.X, Q.Y) - 0.45f), FVector(Sc * Rng.FRandRange(0.92f, 1.18f), Sc * Rng.FRandRange(0.92f, 1.18f), Sc)));
						}
					}
				}
				SpawnTreeGrove(PinePath, PineXfs, true);
				SpawnTreeGrove(BirchPath, BirchXfs, true);
			}
		}

		// 4. Autumn Ridge: lush right-shoulder fescue/fern drifts & golden maple saplings to balance the left cart path + pond
		if (bAutumn)
		{
			for (int32 K = 0; K < 22; ++K)
			{
				const float Side = (K % 3 == 0) ? -1.0f : 1.0f;
				const float Along = Rng.FRandRange(16.0f, 95.0f);
				const float Lat = Side * Rng.FRandRange(12.5f, 28.0f);
				const FVector2f Q = Tee + Fwd * Along + Right * Lat;
				const FHqHole::FSurfaceSample S = Sample(Hole, Q.X, Q.Y);
				if (S.Fairway <= 2.4f || S.Green <= 1.18f || S.Tee <= 3.5f || S.Water <= 1.04f) continue;
				for (int32 G = 0; G < 8; ++G)
				{
					const FVector2f P = Q + FVector2f(Rng.FRandRange(-2.8f, 2.8f), Rng.FRandRange(-2.8f, 2.8f));
					AddSprig(Ctx.Sedge, 2600, P, GroundY(Hole, P.X, P.Y) - 0.03f, Rng.FRandRange(0.48f, 0.95f), Rng.FRandRange(1.0f, 1.55f), Rng);
				}
				if (K % 4 == 0)
				{
					const float Rad = Rng.FRandRange(0.45f, 0.95f);
					Ctx.Rock.Boulder(ToU(Q, GroundY(Hole, Q.X, Q.Y) + Rad * 0.15f), FVector(Rad * 110.0, Rad * 85.0, Rad * 55.0), Rng.FRandRange(0.0f, UE_TWO_PI), Rng);
				}
			}
		}
	}
} // namespace HqCourseArchDetail

namespace HqCourseArch
{
	bool IsEnabledFor(const FHqHole& Hole)
	{
		if (Hole.SurfaceRes < 8 || Hole.Width < 10.f || Hole.Depth < 10.f) return false;
		if (Hole.bBlock || Hole.Course == TEXT("block-kingdom") || Hole.Course == TEXT("block-valley")) return false;
		if (Hole.Course == TEXT("space-hop") || Hole.Course == TEXT("driving-range") || Hole.Course == TEXT("goal-shots")
			|| Hole.Course == TEXT("bowling") || Hole.Course == TEXT("dart") || Hole.Course == TEXT("bullseye")
			|| Hole.Course == TEXT("mini-golf") || Hole.Course == TEXT("boss-battle") || Hole.Course == TEXT("blockkaos"))
		{
			return false;
		}
		return true;
	}

	float SculptGroundHeight(const FHqHole& Hole, float X, float Z, float RawY)
	{
		if (!IsEnabledFor(Hole) || Hole.bHeightsSculpted) return RawY;
		FHqHole::FSurfaceSample S;
		if (!Hole.SampleSurface(X, Z, S)) return RawY;

		// 100% untouched physics on playable Fairway, Green, and Tee core!
		if (S.Fairway <= 0.4f || S.Green <= 1.04f || S.Tee <= 0.2f)
		{
			return RawY;
		}

		float Y = RawY;

		// 1. Deeply recessed 3D bunker bowls + sculpted raised turf lip berm
		if (S.Bunker < 1.0f)
		{
			const float Depth = (Hole.Course == TEXT("old-heath")) ? 1.18f
				: (Hole.Course == TEXT("cliff-coast")) ? 1.05f
				: (Hole.Course == TEXT("magic-golf")) ? 0.68f : 0.92f;
			const float T = FMath::SmoothStep(0.0f, 0.52f, 1.0f - S.Bunker);
			Y -= Depth * T;
			return Y;
		}
		if (S.Bunker < 1.32f)
		{
			const float U = (S.Bunker - 1.0f) / 0.32f;
			Y += 0.26f * FMath::Sin(UE_PI * U);
		}

		// 2. Carved natural water basin bank
		if (S.Water < 1.08f)
		{
			const float W = FMath::SmoothStep(1.08f, 0.45f, S.Water);
			Y -= FMath::Lerp(0.0f, 1.15f, W);
			return Y;
		}

		// 3. Sculpted tee platform shoulder & subtle drainage swale
		if (S.Tee > 0.2f && S.Tee < 6.0f && S.Bunker > 1.2f && S.Water > 1.12f)
		{
			if (S.Tee < 3.6f)
			{
				const float U = (S.Tee - 0.2f) / 3.4f;
				Y += 0.22f * FMath::Sin(UE_PI * U);
			}
			else
			{
				const float U = (S.Tee - 3.6f) / 2.4f;
				Y -= 0.11f * FMath::Sin(UE_PI * U);
			}
		}

		// 4. Dramatic flanking rolling hills strictly outside the playable corridor
		if (S.Fairway > 4.5f && S.Green > 1.30f && S.Tee > 4.5f && S.Bunker > 1.25f && S.Water > 1.15f)
		{
			const float DistM = FMath::Min(S.Fairway, S.Tee);
			float Mask = FMath::SmoothStep(4.5f, 22.0f, DistM);
			if (Hole.Course == TEXT("cliff-coast") && S.Water < 1.65f)
			{
				Mask *= FMath::SmoothStep(1.15f, 1.65f, S.Water);
			}
			const float Seed = static_cast<float>(Hole.Number) * 3.7f;
			const float N1 = HqCourseArchDetail::Noise(X, Z, 54.0f, Seed);
			const float N2 = HqCourseArchDetail::Noise(X, Z, 26.0f, Seed + 9.3f);
			const float Amp = (Hole.Course == TEXT("cliff-coast")) ? 5.2f
				: (Hole.Course == TEXT("autumn-ridge")) ? 4.4f
				: (Hole.Course == TEXT("old-heath")) ? 3.8f : 4.2f;
			const float Relief = (0.55f + 0.45f * N1) * Amp + N2 * (Amp * 0.28f);
			Y += Relief * Mask;
		}
		return Y;
	}

	// Same texel centres and bilinear interpolation as the ground shader.
	static float BankRise(const FHqHole& Hole, float X, float Z)
	{
		float Green = 0.f;
		const float B = HqCourseArchDetail::BankValue(Hole, X, Z, &Green);
		// Shape the wall across the *sand* contour. Fairway distance jumps
		// at the hazard and cannot serve as a continuous displacement mask.
		if (B <= 0.86f || B >= 1.29f) return 0.f;
		const float Clear = FMath::SmoothStep(101.f, 119.f, Green);
		const FVector2D Place(X, Z);
		const float Exposure = FMath::Clamp(0.52f + 0.85f * FMath::PerlinNoise2D(Place * 0.115), 0.f, 1.f);
		const float Wear = FMath::PerlinNoise2D(Place * 0.73);
		// Asymmetric section from sand toe to rolled sod. The toe stays
		// above the deep bowl and both ends meet the base with zero slope.
		const float Toe = FMath::SmoothStep(0.86f, 0.964f, B);
		const float Face = FMath::SmoothStep(0.966f, 1.018f, B);
		const float Crown = 1.f - FMath::SmoothStep(1.022f, 1.29f, B);
		const float Cut = FMath::Lerp(0.044f, 0.105f, Exposure);
		const float Roll = FMath::Lerp(0.095f, 0.215f, Exposure) + Wear * 0.034f;
		return Clear * FMath::Lerp(-Cut * Toe, Roll * Crown, Face);
	}

	bool RefineBank(const FHqHole& Hole, int32 I, int32 J)
	{
		if (!Hole.IsReferenceStand() || Hole.SurfaceRes < 2) return false;
		const int32 N = Hole.SurfaceRes;
		const int32 X0 = FMath::Max(0, I * N / (Hole.Nx - 1) - 1);
		const int32 X1 = FMath::Min(N - 1, (I + 1) * N / (Hole.Nx - 1) + 1);
		const int32 Z0 = FMath::Max(0, J * N / (Hole.Nz - 1) - 1);
		const int32 Z1 = FMath::Min(N - 1, (J + 1) * N / (Hole.Nz - 1) + 1);
		bool Inside = false, Outside = false;
		for (int32 Row = Z0; Row <= Z1; ++Row)
		for (int32 Col = X0; Col <= X1; ++Col)
		{
			const int32 B = Hole.SurfaceA[(Row * N + Col) * 4 + 2];
			Inside |= B < 129;
			Outside |= B > 86;
			if (Inside && Outside) return true;
		}
		return false;
	}

	float DrawnGroundHeight(const FHqHole& Hole, float X, float Z)
	{
		if (Hole.Nx < 2 || Hole.Nz < 2 || Hole.Heights.Num() < Hole.Nx * Hole.Nz || Hole.Width <= 1e-4f || Hole.Depth <= 1e-4f)
		{
			return Hole.HeightAt(X, Z);
		}
		if (!FMath::IsFinite(X) || !FMath::IsFinite(Z)) return 0.f;
		const float StepX = Hole.Width / (Hole.Nx - 1);
		const float StepZ = Hole.Depth / (Hole.Nz - 1);
		const bool bArch = IsEnabledFor(Hole);
		auto VY = [&](int32 CI, int32 CJ) -> float
		{
			CI = FMath::Clamp(CI, 0, Hole.Nx - 1);
			CJ = FMath::Clamp(CJ, 0, Hole.Nz - 1);
			const float RawY = Hole.Heights[CJ * Hole.Nx + CI];
			float Y = bArch ? SculptGroundHeight(Hole, Hole.MinX + CI * StepX, Hole.MinZ + CJ * StepZ, RawY) : RawY;
			if (Hole.SurfaceRes > 0 && Hole.SurfaceA.Num() >= Hole.SurfaceRes * Hole.SurfaceRes * 4 && !Hole.bBlock && !Hole.bHeightsSculpted)
			{
				const float U = (float)CI / FMath::Max(1, Hole.Nx - 1);
				const float V = (float)CJ / FMath::Max(1, Hole.Nz - 1);
				const int32 Si = FMath::Clamp(FMath::FloorToInt(U * Hole.SurfaceRes), 0, Hole.SurfaceRes - 1);
				const int32 Sj = FMath::Clamp(FMath::FloorToInt(V * Hole.SurfaceRes), 0, Hole.SurfaceRes - 1);
				const float Bk = Hole.SurfaceA[(Sj * Hole.SurfaceRes + Si) * 4 + 2] / 100.f;
				if (Bk >= 0.99f && Bk <= 1.26f)
				{
					Y += 0.18f * FMath::Sin(((Bk - 0.99f) / 0.27f) * UE_PI);
				}
				else if (Bk < 0.97f)
				{
					Y -= 0.08f * FMath::SmoothStep(0.97f, 0.84f, Bk);
				}
			}
			return Y;
		};
		const float U = FMath::Clamp((X - Hole.MinX) / Hole.Width, 0.f, 1.f) * (float)(Hole.Nx - 1);
		const float V = FMath::Clamp((Z - Hole.MinZ) / Hole.Depth, 0.f, 1.f) * (float)(Hole.Nz - 1);
		const int32 I = FMath::Clamp((int32)U, 0, Hole.Nx - 2);
		const int32 J = FMath::Clamp((int32)V, 0, Hole.Nz - 2);
		const float A = FMath::Clamp(U - (float)I, 0.f, 1.f);
		const float B = FMath::Clamp(V - (float)J, 0.f, 1.f);
		const float H00 = VY(I, J), H10 = VY(I + 1, J), H01 = VY(I, J + 1), H11 = VY(I + 1, J + 1);
		// BuildGround triangles: (I,J)-(I,J+1)-(I+1,J) and (I+1,J)-(I,J+1)-(I+1,J+1); diagonal A + B = 1
		const float Base = A + B <= 1.f ? H00 + A * (H10 - H00) + B * (H01 - H00)
			: H11 + (1.f - A) * (H01 - H11) + (1.f - B) * (H10 - H11);
		if (!RefineBank(Hole, I, J)) return Base;
		// Query the very same small triangles emitted by BuildGround. This
		// keeps even the ball and clump roots on the rendered cross-section.
		const float Tu = A * BankSteps, Tv = B * BankSteps;
		const int32 Si = FMath::Min(int32(Tu), BankSteps - 1), Sj = FMath::Min(int32(Tv), BankSteps - 1);
		const float F = Tu - Si, G = Tv - Sj;
		auto Rise = [&](int32 Di, int32 Dj) {
			return BankRise(Hole, Hole.MinX + (I + (Si + Di) / float(BankSteps)) * StepX,
				Hole.MinZ + (J + (Sj + Dj) / float(BankSteps)) * StepZ);
		};
		const float E = Rise(1, 0), S = Rise(0, 1);
		return Base + (F + G <= 1.f ? (1.f - F - G) * Rise(0, 0) + F * E + G * S
			: (F + G - 1.f) * Rise(1, 1) + (1.f - F) * S + (1.f - G) * E);
	}

	float SculptApronHeight(const FHqHole& Hole, float X, float Z, float RawY, int32 RingIdx)
	{
		if (Hole.Key.StartsWith(TEXT("wind-gate/"))) return Hole.WaterLevel - 16.f;
		if (!IsEnabledFor(Hole) || RingIdx <= 0) return RawY;
		// Keep Atlantic Ocean horizon open on Cliff Coast where apron is near sea level
		if (Hole.Course == TEXT("cliff-coast") && RawY < Hole.WaterLevel + 2.2f)
		{
			return RawY;
		}
		const float RingT = FMath::Clamp(static_cast<float>(RingIdx) / 4.0f, 0.0f, 1.0f);
		const float Seed = static_cast<float>(Hole.Number) * 5.1f;
		const float Ridge = 0.5f + 0.5f * HqCourseArchDetail::Noise(X, Z, 180.0f, Seed)
			+ 0.32f * HqCourseArchDetail::Noise(X, Z, 85.0f, Seed + 14.2f);
		const float MaxLift = (Hole.Course == TEXT("magic-golf")) ? 30.0f
			: (Hole.Course == TEXT("autumn-ridge")) ? 24.0f : 20.0f;
		return RawY + FMath::Max(0.0f, Ridge) * MaxLift * RingT;
	}

	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FPathAudit* OutPathAudit)
	{
		if (!Owner || !IsEnabledFor(Hole)) return;

		HqCourseArchDetail::FContext Ctx;
		Ctx.Owner = Owner;
		Ctx.Hole = &Hole;
		Ctx.Parts = &HoleParts;

		const bool bFloating = Hole.Key.StartsWith(TEXT("wind-gate/"));
		if (!bFloating) HqCourseArchDetail::BuildPath(Ctx);
		HqCourseArchDetail::BuildBunkers(Ctx);
		// The ocean lies far below these shelves. Its mask has no planted banks.
		if (!bFloating) HqCourseArchDetail::BuildShoreline(Ctx);
		HqCourseArchDetail::BuildUndergrowth(Ctx);
		HqCourseArchDetail::BuildForegroundFraming(Ctx);

		HqCourseArchDetail::SpawnMesh(Ctx, Ctx.Gravel, TEXT("/Game/SW/M_GravelPath.M_GravelPath"));
		if (OutPathAudit) *OutPathAudit = Ctx.PathAudit;
		HqCourseArchDetail::SpawnMesh(Ctx, Ctx.DarkTimber, TEXT("/Game/SW/M_DarkTimber.M_DarkTimber"));
		HqCourseArchDetail::SpawnMesh(Ctx, Ctx.Timber, TEXT("/Game/SW/M_Timber.M_Timber"));
		HqCourseArchDetail::SpawnMesh(Ctx, Ctx.Lip, TEXT("/Game/SW/M_DarkForestFloor.M_DarkForestFloor"));
		HqCourseArchDetail::SpawnMesh(Ctx, Ctx.Rock, TEXT("/Game/SW/M_Rock.M_Rock"));

		const TCHAR* ReedSK = Hole.IsReferenceStand()
			? TEXT("/Game/Megaplant_Library/Plant_Dry_Common_Reeds/Plant_Dry_Common_Reeds_01/Plant_Dry_Common_Reed_A.Plant_Dry_Common_Reed_A")
			: TEXT("/Game/Megaplant_Library/Plant_Common_Reed/Plant_Common_Reed_01/Plant_Common_Reed_01_A.Plant_Common_Reed_01_A");
		static const TCHAR* FernSK = TEXT("/Game/Megaplant_Library/Plant_Bracken_Fern/Plant_Bracken_Fern_01/Plant_Bracken_Fern_01_A.Plant_Bracken_Fern_01_A");
		const TCHAR* HeatherSK = Hole.IsReferenceStand()
			? TEXT("/Game/Megaplant_Library/Shrub_Heather/Shrub_Heather_01/Shrub_Heather_01_A.Shrub_Heather_01_A")
			: TEXT("/Game/Megaplant_Library/Plant_Heather/Plant_Heather_01/Plant_Heather_01_A.Plant_Heather_01_A");

		HqCourseArchDetail::SpawnFoliage(Ctx, Ctx.LipGrass, nullptr, TEXT("/Game/SW/M_Grass.M_Grass"), 16000);
		if (!Hole.bBlock && !Hole.bCartoon)
		{
			HqCourseArchDetail::SpawnFoliage(Ctx, Ctx.Reeds, ReedSK, TEXT("/Game/SW/M_Reed.M_Reed"), 24000);
			HqCourseArchDetail::SpawnFoliage(Ctx, Ctx.Sedge, nullptr, TEXT("/Game/SW/M_Grass.M_Grass"), 18000);
			HqCourseArchDetail::SpawnFoliage(Ctx, Ctx.BankBracken, FernSK, TEXT("/Game/SW/M_Grass.M_Grass"), 18000);
		}
		HqCourseArchDetail::SpawnFoliage(Ctx, Ctx.BankHeather, HeatherSK, TEXT("/Game/SW/M_Grass.M_Grass"), 18000);
		HqCourseArchDetail::SpawnFoliage(Ctx, Ctx.UnderBracken, FernSK, TEXT("/Game/SW/M_Grass.M_Grass"), 18000);
		HqCourseArchDetail::SpawnFoliage(Ctx, Ctx.UnderHeather, HeatherSK, TEXT("/Game/SW/M_Grass.M_Grass"), 18000);
		HqCourseArchDetail::SpawnFoliage(Ctx, Ctx.UnderGrass, nullptr, TEXT("/Game/SW/M_Grass.M_Grass"), 15000);
	}
} // namespace HqCourseArch
