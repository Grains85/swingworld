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

	const bool bRidgePines = Hole.IsReferenceStand() && Hole.bSummerStudy &&
		((Hole.Season.Active && Hole.IsReferenceStand() && Hole.bSummerStudy) || FParse::Param(FCommandLine::Get(),TEXT("RidgePines")));
	const bool bWoodland = Hole.IsReferenceStand() && Hole.bSummerStudy &&
		((Hole.Season.Active && Hole.IsReferenceStand() && Hole.bSummerStudy) || FParse::Param(FCommandLine::Get(),TEXT("HqBank")));
	// Distance to the playable window from each tee, both to the pin and
	// along the intended drive. Callers account for full canopy width.
	auto WindowDistance = [&](const FVector2D& At)
	{
		auto Distance = [&](FVector2D Start, double Direction)
		{
			const FVector2D Aim = Start + FVector2D(FMath::Sin(Direction),-FMath::Cos(Direction))*HoleLen;
			return FMath::Min(FVector2D::Distance(At,FMath::ClosestPointOnSegment2D(At,Start,Pin2D)),
				FVector2D::Distance(At,FMath::ClosestPointOnSegment2D(At,Start,Aim)));
		};
		double D = Distance(Tee2D,Hole.TeeHeading);
		for (const FHqTeeMarker& T : Hole.Tees)
			D = FMath::Min(D,Distance(FVector2D(T.Pos.X,T.Pos.Z),T.Heading));
		return D;
	};
	if (bWoodland)
	{
		// Native-scale maples beyond playable ground. Use the actual imported
		// origin and extents, including lateral offset from the trunk.
		FRandomStream Grove(48192);
		TArray<FVector2D> EdgeRoots;
		double Clearance = 1.e6;
		for (const TCHAR* Variant : {TEXT("Field_01"),TEXT("Forest_01"),TEXT("Forest_05"),TEXT("Sapling_01")})
		{
			const FString N = FString(TEXT("SM_NorwayMaple_"))+Variant;
			UStaticMesh* Maple = LoadSM(*FString::Printf(TEXT("/Game/NorwayMaple/Geometry/SimpleWind/%s.%s"),*N,*N));
			if (!Maple) continue;
			const FBox Box = Maple->GetBoundingBox();
			const double Radius = .01*(Box.GetExtent().Size2D()+Box.GetCenter().Size2D());
			TArray<FTransform> Group;
			for (FVector2D Centre : {FVector2D(-29,-179),FVector2D(98,-194),FVector2D(-52,-442),
				FVector2D(52,-465),FVector2D(-34,-557),FVector2D(35,-567),FVector2D(5,-613)})
			{
				for (int32 I=0; I<30; ++I)
				{
					const FVector2D P = Centre+FVector2D(Grove.FRandRange(-14,14),Grove.FRandRange(-18,18));
					const double Margin = WindowDistance(P)-Radius;
					if (Margin<10. || !Hole.IsClearOfPlayable(P.X,P.Y,Radius+4.) ||
						Hole.IsInsideLandmarkExclusion(P.X,P.Y,Radius)) continue;
					FHqHole::FSurfaceSample Soil;
					if (!Hole.SampleSurface(P.X,P.Y,Soil) || Soil.Water<1.17 || Soil.Green<1.45 ||
						Soil.Bunker<1.25 || Soil.Tee<Radius+4. || Soil.Fairway<Radius+2.) continue;
					if (EdgeRoots.ContainsByPredicate([&](FVector2D K){ return (K-P).Size()<FMath::Max(4.,Radius*.85); })) continue;
					const float Height = HqCourseArch::DrawnGroundHeight(Hole,P.X,P.Y);
					Group.Emplace(FRotator(0,Grove.FRandRange(0,360),0),Hq::ToUnreal(P.X,Height-.11f,P.Y),FVector::OneVector);
					EdgeRoots.Add(P);
					Clearance = FMath::Min(Clearance,Margin);
					break;
				}
			}
			PlaceScans(Owner,HoleParts,Maple,Group,450.f,true,true);
			UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] maple=%s count=%d scale=1 clearance=%.2f"),Variant,Group.Num(),Clearance);
		}
		// Editor study. Keep the original bed and the packet's obstacle trees.
		// A separate seed prevents the new groups from perturbing other layers.
		if (FParse::Param(FCommandLine::Get(),TEXT("RidgeDepth")) &&
			!FParse::Param(FCommandLine::Get(),TEXT("RidgeLightOnly")))
		{
			FRandomStream Layer(73102);
			const FVector2D Shelves[] = {
				{3,-125},{-3,-129},{-12,-132},{-19,-174},{-7,-189},
				{-19,-218},{-7,-238},{-9,-278},{-15,-306},{-4,-324},
				{7,-339},{16,-356},{78,-248},{98,-291},{95,-166},{89,-181}
			};
			for (const TCHAR* Variant : {TEXT("Forest_03"),TEXT("Forest_05"),TEXT("Forest_07"),
				TEXT("Sapling_01"),TEXT("Sapling_02"),TEXT("Seedling_01")})
			{
				const FString Name=FString(TEXT("SM_NorwayMaple_"))+Variant;
				auto* Tree=LoadSM(*FString::Printf(TEXT("/Game/NorwayMaple/Geometry/SimpleWind/%s.%s"),*Name,*Name));
				if (!Tree) continue;
				const FBox Bounds=Tree->GetBoundingBox();
				const double R=.01*(Bounds.GetExtent().Size2D()+Bounds.GetCenter().Size2D());
				const bool Low=Bounds.GetSize().Z<500.;
				TArray<FTransform> Instances;
				for (const FVector2D& Centre : Shelves)
				{
					const bool Near=Centre.Y > -140;
					const int32 Limit=Low ? 6 : Near ? 1 : 3;
					int32 Planted=0;
					for (int32 J=0; J<40 && Planted<Limit; ++J)
					{
						const FVector2D P=Centre+FVector2D(Layer.FRandRange(-10,10),Layer.FRandRange(-10,10))*(Near?.53:1.);
						const double Margin=WindowDistance(P)-R;
						if (Margin<12. || Hole.IsInsideLandmarkExclusion(P.X,P.Y,R)) continue;
						if (!Near && !Hole.IsClearOfPlayable(P.X,P.Y,R+3.)) continue;
						if (FVector2D::Distance(Tee2D,P)<22.+R) continue;
						const float H=HqCourseArch::DrawnGroundHeight(Hole,P.X,P.Y);
						if (H<Hole.WaterLevel+.38f) continue;
						FHqHole::FSurfaceSample Soil;
						if (!Hole.SampleSurface(P.X,P.Y,Soil) || Soil.Green<1.45 ||
							Soil.Tee<R+5. || Soil.Bunker<1.25 || Soil.Fairway<R+1.) continue;
						if (EdgeRoots.ContainsByPredicate([&](FVector2D K){return (K-P).Size()<(Low ? 1.25 : 5.);})) continue;
						Instances.Emplace(FRotator(0,Layer.FRandRange(0,360),0),Hq::ToUnreal(P.X,H-.08f,P.Y),FVector::OneVector);
						EdgeRoots.Add(P);
						Clearance=FMath::Min(Clearance,Margin);
						++Planted;
					}
				}
				PlaceScans(Owner,HoleParts,Tree,Instances,450.f,true,true);
				UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] layer=%s count=%d clearance=%.2f"),Variant,Instances.Num(),Clearance);
			}
		}
		// Follow the new contour, leaving open stretches for sky reflections.
		// Ground each irregular granite group at the actual mesh bounds centre.
		FRandomStream Shore(33901);
		const FVector2D Banks[] = {{-14,-174},{4,-181},{21,-174},{52,-174},{67,-177},{93,-157},{15,-126}};
		for (const FVector2D& Bank : Banks)
		{
			for (int32 J=0; J<9 && !BoulderMeshes.IsEmpty(); ++J)
			{
				const float X = Bank.X + Shore.FRandRange(-4,4);
				float Q = -Bank.Y;
				float Best = 100.f;
				for (int32 I=-64; I<=64; ++I)
				{
					const float S = -Bank.Y+.25f*I;
					const float Error = FMath::Abs(HqCourseArch::DrawnGroundHeight(Hole,X,-S)-Hole.WaterLevel);
					if (Error<Best) { Best=Error; Q=S; }
				}
				if (Best>.22f || WindowDistance(FVector2D(X,-Q))<9.) continue;
				UStaticMesh* Rock=BoulderMeshes[Shore.RandRange(0,BoulderMeshes.Num()-1)];
				const FBox Box=Rock->GetBoundingBox();
				const double Span=FMath::Max(Box.GetSize().X,Box.GetSize().Y);
				if (Span<1.) continue;
				const double Scale=(J<2 ? Shore.FRandRange(190,340) : Shore.FRandRange(45,154))/Span;
				const FRotator Turn(Shore.FRandRange(-14,14),Shore.FRandRange(0,360),Shore.FRandRange(-10,10));
				const FVector Centre=Hq::ToUnreal(X,Hole.WaterLevel-.05f,-Q)-Turn.RotateVector(Box.GetCenter()*Scale);
				PlaceScans(Owner,HoleParts,Rock,{FTransform(Turn,Centre,FVector(Scale))},320.f,true,true);
			}
		}
		// Pebble fans on exposed mud, with open intervals for reflections.
		UMaterialInterface* PebbleMat = LoadObject<UMaterialInterface>(nullptr,
			TEXT("/Game/Megascans/Hostsjon_R2/M_Pebbles01.M_Pebbles01"));
		FRandomStream Fan(45721);
		for (int32 Variant : {0,3,5})
		{
			const FString N = FString::Printf(TEXT("SM_Stone%d"),Variant);
			UStaticMesh* Stone = LoadSM(*FString::Printf(TEXT("/Game/Megascans/Hostsjon_R2/%s.%s"),*N,*N));
			if (!Stone || !PebbleMat) continue;
			TArray<FTransform> Bed;
			for (int32 I=0; I<24000 && Bed.Num()<470; ++I)
			{
				const FVector2D P(Fan.FRandRange(-24,91),Fan.FRandRange(-188,-100));
				if (FMath::PerlinNoise2D(P*.28)<.13 || WindowDistance(P)<8.6) continue;
				FHqHole::FSurfaceSample Soil;
				if (!Hole.SampleSurface(P.X,P.Y,Soil) || Soil.Water<.93 || Soil.Water>1.1 || Soil.Tee<4 || Soil.Fairway<2.) continue;
				const double Base = HqCourseArch::DrawnGroundHeight(Hole,P.X,P.Y)-Hole.WaterLevel;
				if (Base<-.04 || Base>.23) continue;
				for (int32 J=0; J<16; ++J)
				{
					const FVector2D Q = P+FVector2D(Fan.FRandRange(-.49,.49),Fan.FRandRange(-.28,.28));
					const float Ground = HqCourseArch::DrawnGroundHeight(Hole,Q.X,Q.Y);
					if (Ground<Hole.WaterLevel-.035f || Ground>Hole.WaterLevel+.29f) continue;
					const FRotator Turn(Fan.FRandRange(-18,18),Fan.FRandRange(0,360),Fan.FRandRange(-16,16));
					Bed.Emplace(Turn,Hq::ToUnreal(Q.X,Ground+.005f,Q.Y),FVector::OneVector);
				}
			}
			MakeHISM(Owner,HoleParts,Stone,92.f,true,PebbleMat)->AddInstances(Bed,false,true,false);
			UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] pebble=%d placed=%d"),Variant,Bed.Num());
		}
	}

	// The range is exported as contiguous sections. Preserve a common origin
	// and a single transform so the section seams line up on the horizon.
	bool bGreenRange = false;
	if (bWoodland)
	{
		TArray<UStaticMesh*> Sections;
		FBox Extent(ForceInit);
		for (int32 Id=4; Id<=44; ++Id)
		{
			const FString Path = FString::Printf(TEXT("/Game/Fab/Mountains/Lush_Green_Mountains/lush_green_mountains/StaticMeshes/Object_%d.Object_%d"),Id,Id);
			if (UStaticMesh* Section = LoadSM(*Path))
			{
				Extent += Section->GetBoundingBox();
				Sections.Add(Section);
			}
		}
		if (Sections.Num()==41 && Extent.GetSize().Z>0.)
		{
			const FVector Size = Extent.GetSize();
			const double Width = FMath::Max(Size.X,Size.Y);
			const double Scale = 175000./Width;
			// Tilt around the buried front edge so increased relief cannot expose the base.
			const FRotator Facing(10.f,YawDeg,0);
			const FVector2D Back = Pin2D+Fwd*1210.;
			const FVector Foot(Extent.GetCenter().X,Extent.GetCenter().Y,Extent.Min.Z);
			const FVector Origin = Hq::ToUnreal(Back.X,Hole.WaterLevel+88.f,Back.Y)-Facing.RotateVector(Foot*Scale);
			const TArray<FTransform> Range = { FTransform(Facing,Origin,FVector(Scale)) };
			// Give the continuous scanned ridge a cool, low-contrast wooded
			// surface at kilometre range, keeping the real terrain silhouette.
			UMaterialInstanceDynamic* FarMat = nullptr;
			if (bRidgePines)
			{
				if (auto* Base = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/RidgeNight/M_RidgeForest.M_RidgeForest"), nullptr, LOAD_NoWarn | LOAD_Quiet))
				{
					FarMat = UMaterialInstanceDynamic::Create(Base, Owner);
					FarMat->SetVectorParameterValue(TEXT("HazeTint"), FLinearColor(.025f,.058f,.082f));
					FarMat->SetVectorParameterValue(TEXT("PeakTint"), FLinearColor(.020f,.048f,.063f));
				}
			}
			for (UStaticMesh* Section : Sections)
			{
				if (FarMat) MakeHISM(Owner,HoleParts,Section,4200.f,false,FarMat)->AddInstances(Range,false);
				else PlaceScans(Owner,HoleParts,Section,Range,4200.f,false,true);
			}
			bGreenRange = true;
			UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] green hills sections=%d box=%s"),Sections.Num(),*Size.ToString());
		}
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
	if (!bGreenRange && PeakMeshes.Num() > 0 && !Hole.bBlock && !Hole.bCartoon)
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
			const float Relief = Hole.IsReferenceStand() ? 0.67f : 1.f;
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
			// Test broader crowns on the side slopes only. Preserve the seed,
			// spacing, shot corridors and separate packet-driven obstacles.
			const TCHAR* TreePath = Trees[TIdx].Path;
			if (Hole.IsReferenceStand() && Hole.bSummerStudy)
			{
				if (TIdx == 0) TreePath = TEXT("/Game/Megaplant_Library/Tree_European_Beech/Tree_European_Beech_01/Tree_European_Beech_01_B.Tree_European_Beech_01_B");
				if (TIdx == 2) TreePath = TEXT("/Game/Megaplant_Library/Tree_Hornbeam/Tree_Hornbeam_01/Tree_Hornbeam_01_A.Tree_Hornbeam_01_A");
			}
			// Only the decorative flank stand, outside the collision corridor.
			if (bRidgePines && TIdx == 3)
				TreePath = TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_A.Tree_Baltic_Pine_01_A");
			USkeletalMesh* SK = LoadSK(TreePath);
			if (!SK && TreePath != Trees[TIdx].Path) SK = LoadSK(Trees[TIdx].Path);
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
			// Use the original scanned leaf colour and translucency in the summer pilot.
			if (!(Hole.IsReferenceStand() && Hole.bSummerStudy))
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
				const float H = bRidgePines && TIdx == 3 ? Crown.FRandRange(16.f,24.f) : Crown.FRandRange(Trees[TIdx].MinH, Trees[TIdx].MaxH);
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
			{
				// Alternating high back canopy and younger trees on the shelves.
				// All crowns have to clear the playable footprint at final scale.
				const FVector2D Clusters[] = {
					{-47,-165},{-28,-216},{81,-212},{81,-272},{-58,-336},
					{71,-381},{-39,-425},{-39,-496},{77,-502},{-54,-591},
					{-22,-638},{23,-646},{50,-604},{53,-568}
				};
				FRandomStream Stand(4221+TIdx);
				for (const FVector2D& Centre : Clusters)
				for (int32 J=0; J<3; ++J)
				{
					const float Height = bRidgePines && TIdx == 3 ? Stand.FRandRange(15.f,23.f) : Stand.FRandRange(6.f,18.f);
					const float S = 100.f*Height/MeshH;
					const FVector Extent = SK->GetBounds().BoxExtent*S;
					const float Radius = float(FMath::Max(Extent.X,Extent.Y)*0.01);
					const float X = Centre.X + Stand.FRandRange(-16.f,16.f);
					const float Z = Centre.Y + Stand.FRandRange(-13.f,13.f);
					if (Hole.IsInsideLandmarkExclusion(X,Z,Radius) || !Hole.IsClearOfPlayable(X,Z,Radius+6.f)) continue;
					FHqHole::FSurfaceSample Soil;
					if (!Hole.SampleSurface(X,Z,Soil) || Soil.Water < 1.15f || Soil.Bunker < 1.38f) continue;
					const float Y = HqCourseArch::DrawnGroundHeight(Hole,X,Z);
					if (Y < Hole.WaterLevel + 0.6f) continue;
					Xfs.Emplace(FRotator(0.f,Stand.FRandRange(0.f,360.f),0.f),Hq::ToUnreal(X,Y-0.31f,Z),FVector(S));
				}
			}
			if (Hole.IsReferenceStand() && Hole.bSummerStudy && TIdx < 3 &&
				((Hole.Season.Active && Hole.IsReferenceStand() && Hole.bSummerStudy) || FParse::Param(FCommandLine::Get(),TEXT("HqBankBeds"))))
			{
				struct FStand { FVector2D Edge, Back; };
				const FStand Lines[] = {
					{{104,-152},{.91,.4}}, {{109,-177},{1,0}}, {{108,-210},{.96,-.28}},
					{{-98,-456},{-.92,.38}}, {{-94,-480},{-.98,-.19}}, {{-80,-513},{-.92,-.38}},
					{{-40,-613},{-.83,-.55}}, {{-11,-625},{-.12,-.99}}, {{32,-613},{.65,-.76}},
					{{46,-593},{1,0}}, {{46,-418},{1,0}}
				};
				FRandomStream Grove(8314);
				int32 Added=0;
				for (const auto& StandSite : Lines)
				{
					const FVector2D Lateral(-StandSite.Back.Y,StandSite.Back.X);
					for (int32 Tier=0;Tier<3;Tier++)
					for (int32 K=0; K<3; K++)
					{
						const int32 Species = Grove.RandRange(0,2);
						const float H = (Tier==0 ? 6.f : Tier==1 ? 12.f : 18.f)+Grove.FRandRange(0.f,Tier==2 ? 4.f : 3.f);
						const auto At = StandSite.Edge + Lateral*((K-1)*7.3+Grove.FRandRange(-2.2f,2.2f)+Tier*1.3)
							+ StandSite.Back*(Tier*7.5+Grove.FRandRange(-1.7f,1.7f));
						const float Yaw=Grove.FRandRange(0.f,360.f);
						if (Species!=TIdx) continue;
						const float Scale=100.f*H/MeshH;
						const float Rad=SK->GetBounds().BoxExtent.Size2D()*Scale*.01;
						if (!Hole.IsClearOfPlayable(At.X,At.Y,Rad+6.f) || Hole.IsInsideLandmarkExclusion(At.X,At.Y,Rad)) continue;
						FHqHole::FSurfaceSample Soil;
						if (!Hole.SampleSurface(At.X,At.Y,Soil) || Soil.Water<1.18f || Soil.Bunker<1.4f) continue;
						const float Y=HqCourseArch::DrawnGroundHeight(Hole,At.X,At.Y);
						if (Y<Hole.WaterLevel+.6f) continue;
						Xfs.Emplace(FRotator(0,Yaw,0),Hq::ToUnreal(At.X,Y-.32f,At.Y),FVector(Scale));
						++Added;
					}
				}
				UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] tier species=%d added=%d"),TIdx,Added);
			}
			if (Hole.IsReferenceStand())
				UE_LOG(LogTemp, Display, TEXT("[HQ_STAND] flank=%s count=%d"), *SK->GetName(), Xfs.Num());
			if (Xfs.Num() > 0) { TArray<int32> Idx; Idx.Init(0, Xfs.Num()); Comp->AddInstances(Xfs, Idx, false); }
		}

		if (Hole.IsReferenceStand())
		{
			// Persistent pieces of landscape, independent of the ball/camera
			// grass rings. Each lens follows one contour rather than a row
			// of equally spaced plants. The inner shoulder carries granite,
			// the apron a drift of fine grass and occasional woody plants.
			struct FOutcrop { float X, Z, Length, Depth, Bearing; bool Stone; };
			TArray<FOutcrop> Shelves = {
				{-32,-153,12,4,0.84f,true}, {-17,-180,9,3,-0.4f,false},
				{63,-181,14,4,0.19f,true}, {84,-203,15,7,0.34f,false},
				{-22,-226,17,6,1.14f,false}, {69,-298,20,7,1.45f,false},
				{-46,-388,22,9,1.12f,false}, {-54,-422,16,7,0.93f,false},
				{-49,-457,23,10,1.65f,false}, {-34,-486,14,6,0.56f,false},
				{-34,-355,19,6,1.09f,false}, {53,-414,15,6,1.27f,false},
				{56,-475,14,8,1.27f,false}, {-24,-507,15,7,1.65f,false},
				{-28,-594,9,5,0.88f,true}, {-9,-602,12,5,-0.35f,false},
				{15,-599,11,4,0.18f,true}, {29,-586,13,5,1.24f,false}
			};
			const int32 OriginalBeds = Shelves.Num();
			if (bRidgePines && FParse::Param(FCommandLine::Get(),TEXT("RidgeEdge")))
			{
				// Broken ledges below the trunks, leaving the central saddle open.
				Shelves.Append({
					{-32,-202,10,5,0.63f,true}, {-29,-214,12,4,1.02f,false},
					{-31,-242,16,5,1.2f,true}, {-34,-257,9,5,0.41f,false},
					{113,-194,12,4,-0.36f,false}, {111,-211,15,6,-1.15f,true},
					{104,-229,11,5,-0.87f,false}, {101,-251,17,5,1.35f,true}
				});
			}
			UStaticMesh* Seed = LoadSM(TEXT("/Game/SW/Meshes/SM_SedgeDrift.SM_SedgeDrift"));
			UMaterialInterface* Meadow = LoadMat(TEXT("M_SedgeDrift"));
			USkeletalMesh* Bush = ((Hole.Season.Active && Hole.IsReferenceStand() && Hole.bSummerStudy) || FParse::Param(FCommandLine::Get(),TEXT("HqBankBeds")))
				? LoadSK(TEXT("/Game/Megaplant_Library/Shrub_Arroyo_Willow/Shrub_Arroyo_Willow_01/Shrub_Arroyo_Willow_01_A.Shrub_Arroyo_Willow_01_A"))
				: LoadSK(TEXT("/Game/Megaplant_Library/Shrub_European_Spindle/Shrub_European_Spindle_01/Shrub_European_Spindle_01_A.Shrub_European_Spindle_01_A"));
			FRandomStream Garden(29204);
			TArray<FTransform> GrassDrifts, Thicket;
			TArray<float> Pigment;
			TArray<TArray<FTransform>> Stone;
			Stone.SetNum(BoulderMeshes.Num());
			int32 Stones = 0;
			for (int32 BedId=0; BedId<Shelves.Num(); ++BedId)
			{
				const FOutcrop& Bed = Shelves[BedId];
				const bool Edge = BedId >= OriginalBeds;
				const FVector2D Axis(FMath::Cos(Bed.Bearing), FMath::Sin(Bed.Bearing));
				const FVector2D Normal(-Axis.Y,Axis.X);
				const FVector2D Centre(Bed.X,Bed.Z);
				auto Ground = [&](const FVector2D& At, float& Elev)
				{
					FHqHole::FSurfaceSample S;
					if (!Hole.SampleSurface(At.X,At.Y,S) || S.Fairway < 2.8f || S.Green < 1.36f ||
						S.Water < 1.025f || S.Tee < 5.f || S.Bunker < 1.22f || Hole.IsInsideLandmarkExclusion(At.X,At.Y,1.f)) return false;
					if (Edge && (WindowDistance(At)<11. || !Hole.IsClearOfPlayable(At.X,At.Y,5.f))) return false;
					Elev = HqCourseArch::DrawnGroundHeight(Hole,At.X,At.Y);
					return Elev > Hole.WaterLevel + 0.1f;
				};
				if (Bed.Stone && !BoulderMeshes.IsEmpty())
				for (int32 I=-3; I<=3; ++I)
				{
					const FVector2D At = Centre + Axis*(I*1.6) + Normal*Garden.FRandRange(-0.65f,0.65f);
					float Y;
					if (!Ground(At,Y)) continue;
					const int32 Idx = Garden.RandRange(0,BoulderMeshes.Num()-1);
					const FBox Box = BoulderMeshes[Idx]->GetBoundingBox();
					const bool GreenBank = Bed.Z < -570.f;
					const double H = (GreenBank ? 0.59 : 1.) * (2.05 - 0.43*FMath::Abs(I))*Garden.FRandRange(0.82f,1.15f);
					const double S = H*100./FMath::Max(10.,Box.GetSize().Z);
					const FVector Scale(S*1.08,S*1.16,S);
					const FRotator Rot(Garden.FRandRange(-9.f,9.f),Garden.FRandRange(0.f,360.f),Garden.FRandRange(-7.f,7.f));
					const FVector Loc = Hq::ToUnreal(At.X,Y+0.07*H,At.Y) - Rot.RotateVector(Box.GetCenter()*Scale);
					Stone[Idx].Emplace(Rot,Loc,Scale);
					++Stones;
				}
				const int32 Samples = int32(4.5f*Bed.Length*Bed.Depth);
				for (int32 I=0; I<Samples; ++I)
				{
					const float U = Garden.FRandRange(-1.f,1.f);
					const float V = Garden.FRandRange(-1.f,1.f);
					const FVector2D At = Centre + Axis*(U*Bed.Length) + Normal*((V+0.21f*FMath::Sin(4.3f*U))*Bed.Depth);
					const float Drift = FMath::PerlinNoise2D(At * 0.29);
					const float Cover = 1.f-U*U-V*V + Drift*0.68f;
					if (Cover < 0.f || (Bed.Stone && FMath::Abs(V)<0.14f && FMath::Abs(U)<0.34f)) continue;
					float Y;
					if (!Ground(At,Y)) continue;
					const float Strength = FMath::Clamp(Cover,0.f,1.f);
					const float Yaw = Garden.FRandRange(0.f,360.f);
					// Grow a lower understorey behind the green, including the
					// areas where the tall tree footprint must remain clear.
					const bool Low = Edge ? I%6 == 0 : Bed.Z < -570.f && I%13 == 0;
					if (Bush && Strength>0.28f && (Low || (I%37 == 0 && Hole.IsClearOfPlayable(At.X,At.Y,12.f))))
					{
						const FBox Bounds = Bush->GetImportedBounds().GetBox();
						const float S = (Edge ? Garden.FRandRange(55.f,95.f)+Strength*90.f : Low ? Garden.FRandRange(70.f,157.f) : Garden.FRandRange(125.f,310.f))/FMath::Max(10.f,float(Bounds.GetSize().Z));
						Thicket.Emplace(FRotator(0,Yaw,0),Hq::ToUnreal(At.X,Y-0.18f-Bounds.Min.Z*S*0.01,At.Y),FVector(S));
					}
					const float H = (0.32f+0.72f*Strength)*Garden.FRandRange(0.72f,1.12f);
					const float Spread = Garden.FRandRange(1.05f,1.68f);
					GrassDrifts.Emplace(FRotator(0,Yaw,0),Hq::ToUnreal(At.X,Y-0.048f,At.Y),FVector(Spread,Spread,H));
					const float Dry = FMath::SmoothStep(-0.35f,0.47f,Drift);
					Pigment.Append({0.037f + 0.079f*Dry,0.076f+0.025f*Dry,0.016f+0.015f*Dry,1.f});
				}
			}
			// Cover only selected coves. Vary density across the actual
			// inundation line, with open windows onto the landing area.
			FRandomStream Fen(77391);
			const int32 Before = GrassDrifts.Num(), Bushes = Thicket.Num();
			const FVector2D Coves[] = {
				{-11,-172}, {1,-180}, {17,-182}, {41,-171}, {51,-177},
				{72,-179}, {4,-130}, {39,-109}, {49,-100}
			};
			// A colony should spread up the slope and taper into open water.
			// Keep the low points of the bank visible between outcrops.
			const FVector2D Inlets[] = {
				{-15,-172}, {4,-181}, {11,-180}, {42,-174}, {63,-180},
				{73,-176}, {7,-126}, {36,-104}, {49,-97}, {92,-147}
			};
			const bool bInlets = Hole.bSummerStudy;
			const TArrayView<const FVector2D> Beds = bInlets
				? MakeArrayView(Inlets) : MakeArrayView(Coves);
			for (const FVector2D& Centre : Beds)
			{
				const float Radius = Fen.FRandRange(6.f,12.f);
				const float Shelter = bInlets ? Fen.FRandRange(0.52f,1.14f) : 1.f;
				for (int32 I=0; I<520; ++I)
				{
					const float Dx = Fen.FRandRange(-1.f,1.f);
					const float Dz = Fen.FRandRange(-1.f,1.f);
					const FVector2D At = Centre + FVector2D(Dx*Radius,Dz*7.);
					const float Mass = 1.f-Dx*Dx-Dz*Dz + 0.67f*FMath::PerlinNoise2D(At*0.31);
					if (Mass < 0.12f) continue;
					if (bInlets && FMath::Abs(At.X-42.) < 5. && At.Y < -150.) continue;
					FHqHole::FSurfaceSample S;
					if (!Hole.SampleSurface(At.X,At.Y,S) || S.Tee<4.f || S.Fairway<2.6f ||
						S.Green<1.4f || S.Bunker<1.24f || Hole.IsInsideLandmarkExclusion(At.X,At.Y,1.f)) continue;
					const float Y = HqCourseArch::DrawnGroundHeight(Hole,At.X,At.Y);
					const float Rise = Y-Hole.WaterLevel;
					if (Rise < -0.07f || Rise > 2.6f) continue;
					const float Vigor = FMath::Clamp(Mass,0.f,1.f)*(1.f-FMath::SmoothStep(0.7f,2.6f,Rise));
					const FRotator Rot(0,Fen.FRandRange(0.f,360.f),0);
					if (Bush && I%19 == 0 && Rise>0.38f && Mass>0.36f && Hole.IsClearOfPlayable(At.X,At.Y,7.f))
					{
						const FBox Bounds = Bush->GetImportedBounds().GetBox();
						const float Scale = Fen.FRandRange(75.f,196.f)/FMath::Max(10.f,float(Bounds.GetSize().Z));
						Thicket.Emplace(Rot,Hq::ToUnreal(At.X,Y-0.16f-Bounds.Min.Z*Scale*0.01,At.Y),FVector(Scale));
					}
					const float Height = Shelter*(0.32f+Vigor*1.08f)*Fen.FRandRange(0.76f,1.14f);
					const float Spread = Fen.FRandRange(1.f,1.8f);
					GrassDrifts.Emplace(Rot,Hq::ToUnreal(At.X,Y-0.055f,At.Y),FVector(Spread,Spread,Height));
					const float Straw = FMath::SmoothStep(0.26f,0.84f,Vigor);
					if (bInlets)
						Pigment.Append({0.027f+0.058f*Straw,0.055f+0.053f*Straw,0.010f+0.013f*Straw,1.f});
					else Pigment.Append({0.038f+0.099f*Straw,0.059f+0.058f*Straw,0.013f+0.016f*Straw,1.f});
				}
			}
			if (bInlets)
			{
				// Interleave low fans at the tee, taller sedges rooted at the
				// wet margin, and bleached hummocks up the opposite slope.
				// These are ground cover only. Keep the shot line open.
				FRandomStream Verge(310739);
				int32 Totals[3] = {};
				auto Fan = [&](float X, float Z, int32 Zone)
				{
					FHqHole::FSurfaceSample Soil;
					if (!Hole.SampleSurface(X,Z,Soil) || Soil.Tee < 0.8f ||
						Soil.Green < 1.25f || Soil.Bunker < 1.12f || Soil.Fairway < 0.42f) return;
					const float Y = HqCourseArch::DrawnGroundHeight(Hole,X,Z);
					const float Rise = Y-Hole.WaterLevel;
					if (Rise < -0.035f || (Zone != 0 && Rise > 2.45f)) return;
					const FVector2D Site(X,Z);
					const float Broad = FMath::PerlinNoise2D(Site*0.135);
					const float Fine = FMath::PerlinNoise2D(Site*0.63);
					const float Vigor = FMath::SmoothStep(-0.26f,0.52f,Broad+0.38f*Fine);
					if (Vigor < 0.14f || Verge.FRand() > .33f+.64f*Vigor) return;
					const float Dry = FMath::Clamp(Rise*.42f+Fine*.24f,0.f,1.f);
					const float Spread = Verge.FRandRange(.76f,1.43f);
					const float Reach = (Zone==0 ? .43f : 1.18f)*(.34f+.85f*Vigor)*Verge.FRandRange(.71f,1.13f);
					const float Turn = 17.f+Broad*79.f+Verge.FRandRange(-53.f,53.f);
					GrassDrifts.Emplace(FRotator(0,Turn,0),Hq::ToUnreal(X,Y-.049f,Z),FVector(Spread,Spread,Reach));
					const float Gold = Dry*(.35f+.65f*Vigor);
					Pigment.Append({.021f+.087f*Gold,.049f+.071f*Gold,.009f+.012f*Gold,1.f});
					++Totals[Zone];
				};
				// Work out from the actual tee markers. The mown centre
				// and front window between the two wings are kept clear.
				for (const FHqTeeMarker& T : Hole.Tees)
				{
					if (T.Pos.Z < -106.f || T.Pos.Z > -91.f) continue;
					const FVector2D Ahead(FMath::Sin(T.Heading),-FMath::Cos(T.Heading));
					const FVector2D Across(-Ahead.Y,Ahead.X);
					for (int32 Side : {-1,1})
					for (int32 I=0; I<1450; ++I)
					{
						const float Along = Verge.FRandRange(-2.f,12.f);
						const float Lateral = Verge.FRandRange(4.5f,9.3f)+.14f*Along;
						const FVector2D Spot = FVector2D(T.Pos.X,T.Pos.Z)+Along*Ahead+Side*Lateral*Across;
						Fan(Spot.X,Spot.Y,0);
					}
				}
				for (int32 J=0; J<258; ++J)
				for (int32 I=0; I<314; ++I)
				{
					const float X = -25.f+.39f*I+Verge.FRandRange(-.16f,.16f);
					const float Z = -192.f+.39f*J+Verge.FRandRange(-.16f,.16f);
					// Long open inlets break up the reflection line.
					if ((X>23 && X<35 && Z<-159) || (X>48 && X<60 && Z>-135)) continue;
					Fan(X,Z,Z>-145 ? 1 : 2);
				}
				UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] landscape tee=%d near=%d far=%d"),Totals[0],Totals[1],Totals[2]);
			}
			if (bInlets)
			{
				// The source meshes already carry their measured dimensions in cm.
				// Vary the species, spacing and heading, never stretch a tuft.
				auto Plant = [&](const TCHAR* Kind, int32 Variants, int32 Zone, int32 Budget)
				{
					FRandomStream Scatter(83910+Zone);
					TArray<FTransform> Groups[8];
					int32 Count = 0;
					for (int32 Patch=0; Patch<4200 && Count<Budget; ++Patch)
					{
						const float CX = Scatter.FRandRange(-25.f,94.f);
						const float CZ = Scatter.FRandRange(-196.f,-95.f);
						const float Wind = FMath::PerlinNoise2D(FVector2D(CX,CZ)*.084);
						if (Wind < -.18f || (Zone==2 && ((CX>23 && CX<35 && CZ<-159) ||
							(CX>48 && CX<60 && CZ>-135)))) continue;
						const int32 N = Scatter.RandRange(7,24);
						for (int32 J=0; J<N && Count<Budget; ++J)
						{
							const float Along = Scatter.FRandRange(-1.85f,1.85f);
							const float X = CX+Along;
							const float Z = CZ+Wind*Along+Scatter.FRandRange(-.61f,.61f);
							FHqHole::FSurfaceSample Soil;
							if (!Hole.SampleSurface(X,Z,Soil) || Soil.Tee<2.f || Soil.Green<1.38f ||
								Soil.Bunker<1.2f || Soil.Fairway<(Zone==0 ? .85f : 3.2f)) continue;
							const float Y = HqCourseArch::DrawnGroundHeight(Hole,X,Z);
							const float Rise = Y-Hole.WaterLevel;
							if (Zone==2 ? (Rise<-.07f || Rise>.37f) :
								(Rise<.33f || (Zone==0 ? Soil.Fairway>5.f : Soil.Fairway<4.2f))) continue;
							const int32 Variant = Scatter.RandRange(0,Variants-1);
							Groups[Variant].Emplace(FRotator(0,Scatter.FRandRange(-180.f,180.f),0),
								Hq::ToUnreal(X,Y-.012f,Z),FVector::OneVector);
							++Count;
						}
					}
					int32 Ready=0, Planted=0;
					for (int32 K=0; K<Variants; ++K)
					{
						const FString Name = FString::Printf(TEXT("SM_%s%c"),Kind,'A'+K);
						UStaticMesh* Mesh = LoadSM(*FString::Printf(TEXT("/Game/Megascans/Hostsjon_R1/%s.%s"),*Name,*Name));
						UMaterialInterface* Mat = Mesh ? Mesh->GetMaterial(0) : nullptr;
						if (!Mat || Mat->GetBlendMode()!=BLEND_Masked ||
							!Mat->CheckMaterialUsage_Concurrent(MATUSAGE_InstancedStaticMeshes)) continue;
						++Ready;
						MakeHISM(Owner,HoleParts,Mesh,185.f,true,Mat)->AddInstances(Groups[K],false,true,false);
						Planted+=Groups[K].Num();
					}
					UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] meadow %s maskedHISM=%d/%d placed=%d"),Kind,Ready,Variants,Planted);
				};
				Plant(TEXT("Clump"),3,0,2500);
				Plant(TEXT("Wild"),8,1,1250);
				Plant(TEXT("Swamp"),8,2,520);
			}
			// Shrub colonies occupy dry ledges, never the mown surface.
			// Check the full foliage footprint against both the pin and aim
			// from every tee, separately from the standard tall-tree audit.
			if (bInlets && Bush)
			{
				struct FBed { double X, Z, Radius; int32 Count; float Low, High; };
				const FBed Sites[] = {
					{36,-103,3,5,1.9f,2.4f}, {10.5,-126.5,2,2,1.2f,1.7f},
					{-14,-172,5,4,1.4f,2.2f}, {62,-181,5,3,1.2f,1.8f},
					{88,-168,6,7,1.6f,2.4f}
				};
				FRandomStream Shrubs(61932);
				const auto Bounds = Bush->GetBounds();
				const auto Box = Bounds.GetBox();
				const float FullHeight = FMath::Max(1.f,float(Box.GetSize().Z));
				const auto& Lane = WindowDistance;
				TArray<FVector2D> Roots;
				double MinLane = 1000.;
				for (const FBed& Site : Sites)
				{
					int32 Planted = 0;
					for (int32 I=0; I<128 && Planted<Site.Count; ++I)
					{
						const double A = Shrubs.FRand()*UE_TWO_PI;
						const double R = Site.Radius*FMath::Sqrt(Shrubs.FRand());
						const FVector2D At = FVector2D(Site.X,Site.Z)+FVector2D(FMath::Cos(A),FMath::Sin(A))*R;
						const float H = FMath::Lerp(Site.Low,Site.High,float(0.5+0.5*(At.X-Site.X)/Site.Radius));
						const float Scale = H*100.f/FullHeight;
						const double Radius = (Bounds.BoxExtent.Size2D()+Bounds.Origin.Size2D())*Scale*0.01;
						const double LaneEdge = Lane(At)-Radius;
						if (LaneEdge<8.5 || Hole.IsInsideLandmarkExclusion(At.X,At.Y,Radius)) continue;
						FHqHole::FSurfaceSample S;
						if (!Hole.SampleSurface(At.X,At.Y,S) || S.Fairway<Radius+1. || S.Tee<5.f+Radius ||
							S.Green<1.4f || S.Bunker<1.24f || S.Water<1.f) continue;
						const float Y = HqCourseArch::DrawnGroundHeight(Hole,At.X,At.Y);
						if (Y-Hole.WaterLevel<0.4f || Y-Hole.WaterLevel>3.9f) continue;
						if (Roots.ContainsByPredicate([&](const FVector2D& P){return FVector2D::Distance(P,At)<1.32;})) continue;
						Thicket.Emplace(FRotator(0,Shrubs.FRandRange(0.f,360.f),0),
							Hq::ToUnreal(At.X,Y-0.10f-Box.Min.Z*Scale*0.01f,At.Y),FVector(Scale));
						Roots.Add(At);
						MinLane = FMath::Min(MinLane,LaneEdge);
						++Planted;
					}
					UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] ledge x=%.1f z=%.1f shrubs=%d"),Site.X,Site.Z,Planted);
				}
				if (((Hole.Season.Active && Hole.IsReferenceStand() && Hole.bSummerStudy) || FParse::Param(FCommandLine::Get(),TEXT("HqBankBeds"))))
				{
					// Crescent-shaped thickets, taller on the uphill side.
					const FBed Skirts[] = {
						{101,-179,7,12,.44f,2.1f},{103,-192,4,5,.65f,1.9f},
						{97,-216,6,9,.5f,1.55f},{100,-166,5,8,.35f,1.3f},
						{34,-421,8,15,.55f,2.35f},{41,-413,5,7,.35f,1.24f},
						{32,-407,6,9,.4f,1.75f},{29,-432,4,5,.64f,1.61f}
					};
					FRandomStream Rim(451);
					for (const FBed& Site : Skirts)
					{
						int32 Accepted=0;
						for (int32 J=0; J<90 && Accepted<Site.Count; ++J)
						{
							const float Along=Rim.FRandRange(-1,1);
							const float Side=Rim.FRandRange(-1,1);
							const float Vigour=FMath::Clamp(1.f-Along*Along-.64f*Side*Side,0.f,1.f);
							if (Rim.FRand()>Vigour+.19f) continue;
							const FVector2D At(Site.X+Site.Radius*(.41*Side+.38*Along*Along),Site.Z+Site.Radius*Along);
							const float H=FMath::Lerp(Site.Low,Site.High,Vigour*Rim.FRandRange(.53f,1.f));
							const float Scale=100.f*H/FullHeight;
							const double Radius=(Bounds.BoxExtent.Size2D()+Bounds.Origin.Size2D())*Scale*.01;
							const double Gap=Lane(At)-Radius;
							if (Gap<8.5 || Hole.IsInsideLandmarkExclusion(At.X,At.Y,Radius)) continue;
							FHqHole::FSurfaceSample Soil;
							if (!Hole.SampleSurface(At.X,At.Y,Soil) || Soil.Fairway<Radius+3.f || Soil.Tee<5.f+Radius ||
								Soil.Green<1.4f || Soil.Bunker<1.3f || Soil.Water<1.1f) continue;
							if (Roots.ContainsByPredicate([&](const FVector2D& P){return FVector2D::Distance(P,At)<1.32;})) continue;
							const float Y=HqCourseArch::DrawnGroundHeight(Hole,At.X,At.Y);
							if (Y<Hole.WaterLevel+.4f) continue;
							Thicket.Emplace(FRotator(0,Rim.FRandRange(0.f,360.f),0),
								Hq::ToUnreal(At.X,Y-.06f-Box.Min.Z*Scale*.01,At.Y),FVector(Scale));
							Roots.Add(At);
							MinLane=FMath::Min(MinLane,Gap);
							++Accepted;
						}
						UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] skirt x=%.1f z=%.1f added=%d"),Site.X,Site.Z,Accepted);
					}
				}
				UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] shrub footprints=%d minLane=%.2f"),Roots.Num(),MinLane);
			}
			UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] fen grass=%d shrubs=%d"),GrassDrifts.Num()-Before,Thicket.Num()-Bushes);
			// Root submerged outcrops in the water hazard. Sample the whole
			// bounding circle, including the margin for a surface-map cell.
			if (bInlets && !BoulderMeshes.IsEmpty())
			{
				struct FReef { double X, Z, Angle, Height; };
				const FReef Reefs[] = {
					{-14.7,-167.6,0.64,1.52}, {-18.8,-158.5,1.14,0.92},
					{58.3,-175.0,0.31,1.42}, {71.8,-174.4,-0.52,1.15}
				};
				int32 RockCount = 0;
				for (const auto& K : Reefs)
				{
					for (int32 J=-1; J<=1; ++J)
					{
						const int32 Which = (RockCount+1)%BoulderMeshes.Num();
						const FBox Box = BoulderMeshes[Which]->GetBoundingBox();
						const double X = K.X + 2.05*J*FMath::Cos(K.Angle);
						const double Top = K.Height*(J<0 ? 0.53 : J>0 ? 0.69 : 1.);
						const double Radius = J ? 1.77 : 2.22;
						const double Wide = Radius*100./FMath::Max(1.,Box.GetExtent().Size2D());
						const FVector Scale(Wide,Wide,(Top+0.85)*100./FMath::Max(1.,Box.GetSize().Z));
						if (X+Radius>14. && X-Radius<47.) continue;
						for (int32 Step=0; Step<=18; ++Step)
						{
							const double Z = K.Z - 2.05*J*FMath::Sin(K.Angle)+Step*0.28;
							if (Hole.IsInsideLandmarkExclusion(X,Z,Radius)) continue;
							const FVector2D Centre(X,Z);
							auto LaneFree = [&](const FVector2D& Start,float Direction)
							{
								const FVector2D Target = Start+FVector2D(FMath::Sin(Direction),-FMath::Cos(Direction))*HoleLen;
								return FVector2D::Distance(Centre,FMath::ClosestPointOnSegment2D(Centre,Start,Pin2D)) >= Radius+8.5
									&& FVector2D::Distance(Centre,FMath::ClosestPointOnSegment2D(Centre,Start,Target)) >= Radius+8.5;
							};
							if (!LaneFree(Tee2D,Hole.TeeHeading) || Hole.Tees.ContainsByPredicate([&](const FHqTeeMarker& T){
								return !LaneFree(FVector2D(T.Pos.X,T.Pos.Z),T.Heading);
							})) continue;
							bool Wet = true;
							for (int32 P=0; P<25 && Wet; ++P)
							{
								const double A = P*UE_TWO_PI/24.;
								const double Rad = P ? Radius+0.45 : 0.;
								FHqHole::FSurfaceSample Soil;
								Wet = Hole.SampleSurface(X+Rad*FMath::Cos(A),Z+Rad*FMath::Sin(A),Soil)
									&& Soil.Water<1.f && Soil.Tee>6.f && Soil.Fairway>3.25f && Soil.Green>1.4f && Soil.Bunker>1.4f;
							}
							if (!Wet) continue;
							const FRotator Rot(0,37.+RockCount*137.5,0);
							const FVector At = Hq::ToUnreal(X,Hole.WaterLevel+(Top-0.85)*0.5,Z)-Rot.RotateVector(Box.GetCenter()*Scale);
							Stone[Which].Emplace(Rot,At,Scale);
							++RockCount;
							UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] reef x=%.2f z=%.2f radius=%.2f top=%.2f"),X,Z,Radius,Top);
							break;
						}
					}
				}
				Stones += RockCount;
				UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] granite=%d"),RockCount);
			}
			for (int32 I=0; I<Stone.Num(); ++I)
				PlaceScans(Owner,HoleParts,BoulderMeshes[I],Stone[I],260.f,true,true);
			if (Seed && Meadow && !GrassDrifts.IsEmpty())
			{
				auto* Bank = MakeHISM(Owner,HoleParts,Seed,185.f,bInlets,Meadow);
				Bank->NumCustomDataFloats = 4;
				const TArray<int32> Ids = Bank->AddInstances(GrassDrifts,true,true,false);
				for (int32 I=0; I<Ids.Num(); ++I)
					Bank->SetCustomData(Ids[I],MakeArrayView(Pigment.GetData()+4*I,4),false);
				Bank->MarkRenderStateDirty();
			}
			if (Bush && !Thicket.IsEmpty())
			{
				auto* Layer = NewObject<UInstancedSkinnedMeshComponent>(Owner);
				Layer->SetupAttachment(Owner->GetRootComponent());
				Layer->SetMobility(EComponentMobility::Static);
				Layer->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Layer->SetSkinnedAsset(Bush);
				Layer->SetCastShadow(true);
				Layer->SetCullDistances(0,23000);
				Layer->RegisterComponent();
				HoleParts.Add(Layer);
				TArray<int32> Idx;
				Idx.Init(0,Thicket.Num());
				Layer->AddInstances(Thicket,Idx,false);
			}
			UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] banks=%d rock=%d grass=%d bush=%d"),
				Shelves.Num(),Stones,Seed && Meadow ? GrassDrifts.Num() : 0,Thicket.Num());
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
				ReedC->SetCastShadow(Hole.IsReferenceStand() && Hole.bSummerStudy);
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
						// Dry stems occupy only the high pockets in summer. Leave shallow open
						// bays across the centre and let green rushes occupy sheltered corners.
						if (Hole.bSummerStudy)
						{
							const float Cove = FMath::PerlinNoise2D(Place*0.041 + FVector2D(2.84,7.77));
							const float Shelter = bWoodland && WindowDistance(Place)>10. ? .125f : 0.f;
							if (Cove + Mass*0.42f + Shelter < (RType == 0 ? 0.28f : -0.025f)) continue;
						}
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
	if (Hole.PlayerTees.IsEmpty())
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
				const bool bStudy = Hole.IsReferenceStand() && Hole.bSummerStudy;
				const float Surface = bStudy ? HqCourseArch::DrawnGroundHeight(Hole,X,Z) : Y;
				auto Part = [&](UStaticMesh* Mesh, UMaterialInterface* Finish, float Lift, const FVector& Scale)
				{
					auto* Comp = NewObject<UStaticMeshComponent>(Owner);
					Comp->SetupAttachment(Owner->GetRootComponent());
					Comp->SetMobility(EComponentMobility::Static);
					Comp->SetStaticMesh(Mesh);
					Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
					Comp->SetCastShadow(bStudy);
					Comp->SetWorldLocation(Hq::ToUnreal(X,Surface+Lift,Z));
					Comp->SetWorldScale3D(Scale);
					Comp->SetMaterial(0,Finish);
					Comp->RegisterComponent();
					HoleParts.Add(Comp);
				};
				UMaterialInterface* Paint = Mid ? static_cast<UMaterialInterface*>(Mid) : BaseMarkerMat;
				// Turned timber tee blocks with a narrow bronze rim and inset
				// enamel disc. Keep their footprint inside the original marker.
				if (bStudy)
				{
					auto* Drum = LoadSM(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
					auto* Oak = LoadMat(TEXT("M_DarkTimber"));
					auto* Metal = LoadMat(TEXT("M_Bronze"));
					if (Drum && Oak && Metal)
					{
						Part(Drum,Oak,.045f,FVector(.232,.232,.13));
						Part(Drum,Metal,.115f,FVector(.236,.236,.012));
						Part(Drum,Paint,.135f,FVector(.225,.225,.03));
						Part(Drum,Metal,.151f,FVector(.047,.047,.004));
						continue;
					}
				}
				if (Hole.IsStylizedGolf())
				{
					auto* Marker = Hole.bBlock ? LoadSM(TEXT("/Engine/BasicShapes/Cube.Cube")) : SphereM;
					auto* Enamel = Col.R > .9f && Col.G > .7f && Col.B < .2f ? LoadMat(TEXT("M_YellowPaint")) : Paint;
					if (Marker && Enamel)
					{
						Part(Marker,Enamel,.115f,FVector(.27,.27,.22));
						continue;
					}
				}
				Part(SphereM,Paint,bStudy ? .079f : .085f,FVector(.25,.25,.17));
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
