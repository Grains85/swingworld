#include "HqMiniGames.h"
#include "HqWorld.h"
#include "HqHole.h"
#include "HqTeeSign.h"

#include "AssetRegistry/AssetRegistryModule.h"
#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "ProceduralMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/SkeletalMesh.h"
#include "Animation/AnimationAsset.h"
#include "Engine/Texture2D.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"

namespace HqMiniGames
{
	namespace
	{
		TMap<FString, TWeakObjectPtr<USceneComponent>> GDynProps;
	}

	bool IsMiniGame(const FString& Course)
	{
		return Course == TEXT("driving-range")
			|| Course == TEXT("goal-shots")
			|| Course == TEXT("bowling")
			|| Course == TEXT("dart")
			|| Course == TEXT("bullseye")
			|| Course == TEXT("mini-golf")
			|| Course == TEXT("boss-battle");
	}

	void Clear()
	{
		GDynProps.Reset();
	}

	void ApplyProps(AHqWorld* World, const TArray<TSharedPtr<FJsonValue>>& Props)
	{
		if (!World || GDynProps.Num() == 0) return;
		for (const TSharedPtr<FJsonValue>& Val : Props)
		{
			if (!Val.IsValid() || Val->Type != EJson::Object) continue;
			const TSharedPtr<FJsonObject> Obj = Val->AsObject();
			FString Id;
			if (!Obj->TryGetStringField(TEXT("id"), Id)) continue;
			TWeakObjectPtr<USceneComponent>* Found = GDynProps.Find(Id);
			if (!Found || !Found->IsValid()) continue;
			USceneComponent* Comp = Found->Get();

			double X = 0.0, Y = 0.0, Z = 0.0;
			if (Obj->TryGetNumberField(TEXT("x"), X) && Obj->TryGetNumberField(TEXT("y"), Y) && Obj->TryGetNumberField(TEXT("z"), Z))
			{
				Comp->SetWorldLocation(Hq::ToUnreal(X, Y, Z));
			}

			double Rx = 0.0, Ry = 0.0, Rz = 0.0;
			const bool bHasRx = Obj->TryGetNumberField(TEXT("rx"), Rx);
			const bool bHasRy = Obj->TryGetNumberField(TEXT("ry"), Ry);
			const bool bHasRz = Obj->TryGetNumberField(TEXT("rz"), Rz);
			if (bHasRx || bHasRy || bHasRz)
			{
				const float PitchDeg = bHasRx ? FMath::RadiansToDegrees((float)Rx) : 0.f;
				const float YawDeg   = bHasRy ? -FMath::RadiansToDegrees((float)Ry) : 0.f;
				const float RollDeg  = bHasRz ? -FMath::RadiansToDegrees((float)Rz) : 0.f;
				Comp->SetWorldRotation(FRotator(PitchDeg, YawDeg, RollDeg));
			}

			double Sx = 1.0, Sy = 1.0, Sz = 1.0;
			const bool bHasSx = Obj->TryGetNumberField(TEXT("sx"), Sx);
			const bool bHasSy = Obj->TryGetNumberField(TEXT("sy"), Sy);
			const bool bHasSz = Obj->TryGetNumberField(TEXT("sz"), Sz);
			if (bHasSx || bHasSy || bHasSz)
			{
				Comp->SetWorldScale3D(FVector(
					FMath::Max(0.01, bHasSz ? Sz : 1.0),
					FMath::Max(0.01, bHasSx ? Sx : 1.0),
					FMath::Max(0.01, bHasSy ? Sy : 1.0)));
			}

			bool bVis = true;
			if (Obj->TryGetBoolField(TEXT("visible"), bVis))
			{
				Comp->SetVisibility(bVis, true);
			}
		}
	}

	namespace
	{
		UStaticMesh* FindFirstMeshInFolder(const TCHAR* FolderPath, const TCHAR* NameHint = nullptr)
		{
			FAssetRegistryModule& ARM = FModuleManager::LoadModuleChecked<FAssetRegistryModule>(TEXT("AssetRegistry"));
			TArray<FAssetData> Assets;
			ARM.Get().GetAssetsByPath(FName(FolderPath), Assets, true);
			UStaticMesh* Fallback = nullptr;
			for (const FAssetData& AD : Assets)
			{
				if (AD.AssetClassPath.GetAssetName() != FName(TEXT("StaticMesh"))) continue;
				const FString NameStr = AD.AssetName.ToString();
				if (NameHint && NameStr.Contains(NameHint))
				{
					if (UStaticMesh* M = Cast<UStaticMesh>(AD.GetAsset())) return M;
				}
				if (!Fallback) Fallback = Cast<UStaticMesh>(AD.GetAsset());
			}
			return Fallback;
		}

		struct FMiniGameCtx
		{
			AHqWorld* World = nullptr;
			const FHqHole* Hole = nullptr;
			TArray<TObjectPtr<UActorComponent>>* OutParts = nullptr;

			UStaticMesh* Cube = nullptr;
			UStaticMesh* Cyl = nullptr;
			UStaticMesh* Sphere = nullptr;
			UStaticMesh* Cone = nullptr;
			UStaticMesh* FlowerA = nullptr;
			UStaticMesh* FlowerB = nullptr;
			UStaticMesh* FlowerC = nullptr;
			UMaterialInterface* VoxelMat = nullptr;
			UMaterialInterface* BasicMat = nullptr;
			UMaterialInterface* GlowMat = nullptr;
			UMaterialInterface* PlaqueMat = nullptr;
			TMap<uint64, UMaterialInstanceDynamic*> MatCache;

			void Init(AHqWorld* W, const FHqHole& H, TArray<TObjectPtr<UActorComponent>>& Parts)
			{
				World = W;
				Hole = &H;
				OutParts = &Parts;
				Cube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				Cyl = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				Sphere = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				Cone = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				VoxelMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelBlock.M_VoxelBlock"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				BasicMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				GlowMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelEmissive.M_VoxelEmissive"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!GlowMat) GlowMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_MagicCrystal.M_MagicCrystal"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				PlaqueMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_Plaque.M_Plaque"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				FlowerA = FindFirstMeshInFolder(TEXT("/Game/Fab/Flowers/Bigleaf_Hydrangea"), TEXT("VarC"));
				FlowerB = FindFirstMeshInFolder(TEXT("/Game/Fab/Flowers/Field_Poppy"), TEXT("VarC"));
				FlowerC = FindFirstMeshInFolder(TEXT("/Game/Fab/Flowers/Phlox_Candystrip"));
			}

			UMaterialInterface* SwMat(const TCHAR* Name)
			{
				const FString Path = FString::Printf(TEXT("/Game/SW/%s.%s"), Name, Name);
				return LoadObject<UMaterialInterface>(nullptr, *Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
			}

			UMaterialInstanceDynamic* ColorMat(const FColor& SRGB, bool bGlow = false, float MatChannel = 0.08f)
			{
				const uint32 Ch = (uint32)FMath::Clamp(FMath::RoundToInt(MatChannel * 10.f), 0, 15);
				const uint64 Key = ((uint64)SRGB.R) | ((uint64)SRGB.G << 8) | ((uint64)SRGB.B << 16) | ((uint64)(bGlow ? 1 : 0) << 24) | ((uint64)Ch << 26);
				if (UMaterialInstanceDynamic** Found = MatCache.Find(Key)) return *Found;
				const FLinearColor Lin = FLinearColor::FromSRGBColor(SRGB);
				UMaterialInstanceDynamic* M = nullptr;
				if (bGlow && GlowMat)
				{
					M = UMaterialInstanceDynamic::Create(GlowMat, World);
					M->SetVectorParameterValue(TEXT("Tint"), Lin);
				}
				else if (VoxelMat)
				{
					M = UMaterialInstanceDynamic::Create(VoxelMat, World);
					M->SetVectorParameterValue(TEXT("Tint"), Lin);
					M->SetScalarParameterValue(TEXT("MatChannel"), MatChannel);
				}
				else if (BasicMat)
				{
					M = UMaterialInstanceDynamic::Create(BasicMat, World);
					M->SetVectorParameterValue(TEXT("Color"), Lin);
				}
				if (M) MatCache.Add(Key, M);
				return M;
			}

			USceneComponent* CreateDynRoot(const FString& PropId, float X, float Y, float Z)
			{
				USceneComponent* Root = NewObject<USceneComponent>(World);
				Root->SetupAttachment(World->GetRootComponent());
				Root->SetMobility(EComponentMobility::Movable);
				Root->SetWorldLocation(Hq::ToUnreal(X, Y, Z));
				Root->RegisterComponent();
				OutParts->Add(Root);
				GDynProps.Add(PropId, Root);
				return Root;
			}

			UStaticMeshComponent* SpawnMeshAttached(USceneComponent* Parent, UStaticMesh* Mesh, UMaterialInterface* Mat, const FVector& RelLocU, const FRotator& RelRot, const FVector& Scale, bool bShadow = true)
			{
				if (!Mesh || !Parent) return nullptr;
				UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(World);
				C->SetupAttachment(Parent);
				C->SetMobility(EComponentMobility::Movable);
				C->SetStaticMesh(Mesh);
				if (Mat) C->SetMaterial(0, Mat);
				C->SetRelativeLocationAndRotation(RelLocU, RelRot);
				C->SetRelativeScale3D(Scale);
				C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				C->SetCastShadow(bShadow);
				C->RegisterComponent();
				OutParts->Add(C);
				return C;
			}

			UStaticMeshComponent* SpawnMesh(UStaticMesh* Mesh, UMaterialInterface* Mat, const FVector& LocU, const FRotator& Rot, const FVector& Scale, bool bShadow = true)
			{
				if (!Mesh) return nullptr;
				UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(World);
				C->SetupAttachment(World->GetRootComponent());
				C->SetMobility(EComponentMobility::Static);
				C->SetStaticMesh(Mesh);
				if (Mat) C->SetMaterial(0, Mat);
				C->SetWorldLocationAndRotation(LocU, Rot);
				C->SetWorldScale3D(Scale);
				C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				C->SetCastShadow(bShadow);
				C->RegisterComponent();
				OutParts->Add(C);
				return C;
			}

			void Box(float X, float Y, float Z, float W, float H, float D, UMaterialInterface* Mat, float YawDeg = 0.f, float PitchDeg = 0.f, bool bShadow = true)
			{
				SpawnMesh(Cube, Mat, Hq::ToUnreal(X, Y, Z), FRotator(PitchDeg, YawDeg, 0.f), FVector(D, W, H), bShadow);
			}

			void CylP(float X, float Y, float Z, float R, float H, UMaterialInterface* Mat, float PitchDeg = 0.f, float YawDeg = 0.f, float RollDeg = 0.f, bool bShadow = true)
			{
				SpawnMesh(Cyl, Mat, Hq::ToUnreal(X, Y, Z), FRotator(PitchDeg, YawDeg, RollDeg), FVector(R * 2.f, R * 2.f, H), bShadow);
			}

			void Ball(float X, float Y, float Z, float R, UMaterialInterface* Mat, bool bShadow = true)
			{
				SpawnMesh(Sphere, Mat, Hq::ToUnreal(X, Y, Z), FRotator::ZeroRotator, FVector(R * 2.f), bShadow);
			}

			void ConeP(float X, float Y, float Z, float R, float H, UMaterialInterface* Mat, bool bShadow = true)
			{
				SpawnMesh(Cone, Mat, Hq::ToUnreal(X, Y, Z), FRotator::ZeroRotator, FVector(R * 2.f, R * 2.f, H), bShadow);
			}

			/** Spawns a crisp front-facing dynamic UTexture2D sign quad using /Game/SW/M_Plaque. */
			void SpawnSignQuad(float X, float Y, float Z, float WidthM, float HeightM, UTexture2D* Tex, float YawDeg = 0.f, float PitchDeg = 0.f)
			{
				if (!Tex || !PlaqueMat) return;
				World->DynamicSignTextures.Add(Tex);
				UMaterialInstanceDynamic* Mat = UMaterialInstanceDynamic::Create(PlaqueMat, World);
				if (!Mat) return;
				Mat->SetTextureParameterValue(TEXT("SignTex"), Tex);

				UProceduralMeshComponent* PM = NewObject<UProceduralMeshComponent>(World);
				PM->SetupAttachment(World->GetRootComponent());
				PM->SetMobility(EComponentMobility::Static);
				PM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				PM->SetCastShadow(false);
				PM->bUseAsyncCooking = true;
				PM->RegisterComponent();
				OutParts->Add(PM);

				const FVector CenterU = Hq::ToUnreal(X, Y, Z);
				const FRotator Rot(PitchDeg, YawDeg, 0.f);
				const float HW = WidthM * 50.f;
				const float HH = HeightM * 50.f;
				const FVector TL = CenterU + Rot.RotateVector(FVector(0.f, -HW, +HH));
				const FVector TR = CenterU + Rot.RotateVector(FVector(0.f, +HW, +HH));
				const FVector BR = CenterU + Rot.RotateVector(FVector(0.f, +HW, -HH));
				const FVector BL = CenterU + Rot.RotateVector(FVector(0.f, -HW, -HH));
				const FVector N  = Rot.RotateVector(FVector(-1.f, 0.f, 0.f)).GetSafeNormal();

				TArray<FVector> Verts = { TL, TR, BR, BL };
				TArray<FVector> Norms = { N, N, N, N };
				TArray<FVector2D> Uvs = { FVector2D(0.0, 0.0), FVector2D(1.0, 0.0), FVector2D(1.0, 1.0), FVector2D(0.0, 1.0) };
				TArray<int32> Tris = { 0, 2, 1, 0, 3, 2 };
				const TArray<FVector2D> EmptyUv;
				const TArray<FLinearColor> EmptyCol;
				const TArray<FProcMeshTangent> EmptyTan;
				PM->CreateMeshSection_LinearColor(0, Verts, Tris, Norms, Uvs, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
				PM->SetMaterial(0, Mat);
			}

			/** Spawns a stone/timber planter filled with real Megascans flowers (zero sphere-blobs!). */
			void SpawnBotanicalPlanter(float X, float BaseY, float Z, float W, float H, float D, int32 Seed)
			{
				UMaterialInterface* Stone = SwMat(TEXT("M_Rock"));
				UMaterialInterface* DarkTimber = SwMat(TEXT("M_DarkTimber"));
				UMaterialInterface* Soil = ColorMat(FColor(54, 42, 30), false, 0.08f);
				Box(X, BaseY + H * 0.5f, Z, W, H, D, Stone, 0.f, 0.f, true);
				Box(X, BaseY + H + 0.04f, Z, W + 0.12f, 0.08f, D + 0.12f, DarkTimber, 0.f, 0.f, true);
				Box(X, BaseY + H - 0.02f, Z, W - 0.16f, 0.08f, D - 0.16f, Soil, 0.f, 0.f, false);

				UStaticMesh* Flowers[3] = { FlowerA, FlowerB, FlowerC };
				const int32 SafeSeed = FMath::Abs(Seed);
				const int32 Count = FMath::Clamp(FMath::RoundToInt(W * 2.5f), 3, 7);
				for (int32 i = 0; i < Count; i++)
				{
					const float Fr = (Count > 1) ? ((float)i / (float)(Count - 1) - 0.5f) : 0.f;
					const float FX = X + Fr * (W * 0.72f);
					const float FZ = Z + (((i + SafeSeed) % 2 == 0) ? 0.12f : -0.12f) * D;
					UStaticMesh* Pick = Flowers[(i + SafeSeed) % 3];
					if (!Pick) Pick = FlowerA ? FlowerA : (FlowerB ? FlowerB : FlowerC);
					if (Pick)
					{
						const float Sc = 1.45f + (float)((i * 7 + SafeSeed) % 4) * 0.22f;
						SpawnMesh(Pick, nullptr, Hq::ToUnreal(FX, BaseY + H - 0.03f, FZ), FRotator(0.f, (float)((i * 67 + SafeSeed * 29) % 360), 0.f), FVector(Sc), true);
					}
					else
					{
						// Foliage cluster fallback (never a giant pastel balloon)
						const FColor LeafCol = ((i + SafeSeed) % 2 == 0) ? FColor(44, 114, 52) : FColor(56, 134, 60);
						CylP(FX, BaseY + H + 0.22f, FZ, 0.22f, 0.44f, ColorMat(LeafCol, false, 0.30f), 0.f, 0.f, 0.f, false);
					}
				}
			}

			void SpawnVerticalRing(float Cx, float Cy, float Cz, float OuterR, float InnerR, float Thick, UMaterialInterface* Mat, USceneComponent* AttachParent = nullptr, int32 Segs = 32)
			{
				UProceduralMeshComponent* PM = NewObject<UProceduralMeshComponent>(World);
				PM->SetupAttachment(AttachParent ? AttachParent : World->GetRootComponent());
				PM->SetMobility(AttachParent ? EComponentMobility::Movable : EComponentMobility::Static);
				PM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				PM->SetCastShadow(false);
				PM->bUseAsyncCooking = true;
				PM->RegisterComponent();
				OutParts->Add(PM);

				TArray<FVector> V;
				TArray<FVector> N;
				TArray<int32> T;
				TArray<FVector2D> UV;
				const float HalfT = Thick * 50.f;
				const float OR = OuterR * 100.f;
				const float IR = InnerR * 100.f;
				const FVector CenterU = AttachParent ? FVector(-Cz * 100.f, Cx * 100.f, Cy * 100.f) : Hq::ToUnreal(Cx, Cy, Cz);
				for (int32 s = 0; s < Segs; s++)
				{
					const float A0 = (float)s / (float)Segs * TWO_PI;
					const float A1 = (float)(s + 1) / (float)Segs * TWO_PI;
					const FVector P0O(CenterU.X - HalfT, CenterU.Y + FMath::Cos(A0) * OR, CenterU.Z + FMath::Sin(A0) * OR);
					const FVector P1O(CenterU.X - HalfT, CenterU.Y + FMath::Cos(A1) * OR, CenterU.Z + FMath::Sin(A1) * OR);
					const FVector P0I(CenterU.X - HalfT, CenterU.Y + FMath::Cos(A0) * IR, CenterU.Z + FMath::Sin(A0) * IR);
					const FVector P1I(CenterU.X - HalfT, CenterU.Y + FMath::Cos(A1) * IR, CenterU.Z + FMath::Sin(A1) * IR);
					const int32 Base = V.Num();
					V.Add(P0I); V.Add(P0O); V.Add(P1O); V.Add(P1I);
					for (int32 k = 0; k < 4; k++) { N.Add(FVector(-1, 0, 0)); UV.Add(FVector2D(0, 0)); }
					T.Add(Base + 0); T.Add(Base + 1); T.Add(Base + 2);
					T.Add(Base + 0); T.Add(Base + 2); T.Add(Base + 3);
					T.Add(Base + 0); T.Add(Base + 2); T.Add(Base + 1);
					T.Add(Base + 0); T.Add(Base + 3); T.Add(Base + 2);
				}
				const TArray<FLinearColor> EmptyC;
				const TArray<FProcMeshTangent> EmptyTan;
				PM->CreateMeshSection_LinearColor(0, V, T, N, UV, {}, {}, {}, EmptyC, EmptyTan, false);
				if (Mat) PM->SetMaterial(0, Mat);
			}

			void SpawnVerticalDisc(float Cx, float Cy, float Cz, float Radius, UMaterialInterface* Mat, int32 Segs = 40)
			{
				SpawnVerticalRing(Cx, Cy, Cz, Radius, 0.001f, 0.04f, Mat, nullptr, Segs);
			}

			void SpawnFlag(float X, float Z, float Height, const FColor& FlagColor)
			{
				const float GY = Hole->HeightAt(X, Z);
				CylP(X, GY + Height * 0.5f, Z, 0.045f, Height, SwMat(TEXT("M_White")), 0.f, 0.f, 0.f, true);
				Ball(X, GY + Height + 0.06f, Z, 0.08f, SwMat(TEXT("M_Bronze")), false);
				Box(X + 0.55f, GY + Height - 0.36f, Z, 1.05f, 0.62f, 0.03f, ColorMat(FlagColor, false, 0.95f), 0.f, 0.f, true);
			}

			UStaticMesh* LoadMesh(const TCHAR* AssetPath)
			{
				return LoadObject<UStaticMesh>(nullptr, AssetPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
			}

			UInstancedStaticMeshComponent* MakeISM(UStaticMesh* Mesh, UMaterialInterface* Mat, bool bShadow = false)
			{
				if (!Mesh) return nullptr;
				UInstancedStaticMeshComponent* ISM = NewObject<UInstancedStaticMeshComponent>(World);
				ISM->SetupAttachment(World->GetRootComponent());
				ISM->SetMobility(EComponentMobility::Static);
				ISM->SetStaticMesh(Mesh);
				if (Mat) ISM->SetMaterial(0, Mat);
				ISM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				ISM->SetCastShadow(bShadow);
				ISM->RegisterComponent();
				OutParts->Add(ISM);
				return ISM;
			}

			// Sculpted raised-lip white-sand bunker clearly readable from the tee camera
			void SpawnTargetBunker(float X, float Z, float Rx, float Rz, float YawDeg = 0.f)
			{
				const float GY = Hole->HeightAt(X, Z);
				UMaterialInterface* Sand = ColorMat(FColor(246, 236, 206), false, 0.95f);
				UMaterialInterface* Lip  = ColorMat(FColor(34, 118, 46), false, 0.95f);
				// Raised back grass lip + bright warm-white sculpted sand bowl
				SpawnMesh(Sphere, Lip,  Hq::ToUnreal(X, GY - 0.15f, Z - Rz * 0.25f), FRotator(0.f, YawDeg, 0.f), FVector(Rz * 2.35f, Rx * 2.45f, 1.35f), false);
				SpawnMesh(Sphere, Sand, Hq::ToUnreal(X, GY - 0.10f, Z + Rz * 0.06f), FRotator(0.f, YawDeg, 0.f), FVector(Rz * 2.05f, Rx * 2.18f, 1.28f), false);
			}

			// Sculpted lush turf mound beneath arena targets
			void SpawnTurfMound(float X, float Z, float RadiusM, float HeightM)
			{
				const float GY = Hole->HeightAt(X, Z);
				UMaterialInterface* Turf = ColorMat(FColor(38, 138, 56), false, 0.95f);
				UMaterialInterface* Collar = ColorMat(FColor(242, 246, 240), false, 0.95f);
				SpawnMesh(Sphere, Turf, Hq::ToUnreal(X, GY - HeightM * 0.25f, Z), FRotator::ZeroRotator, FVector(RadiusM * 2.0f, RadiusM * 2.0f, HeightM * 1.8f), false);
				SpawnMesh(Cyl, Collar, Hq::ToUnreal(X, GY + 0.04f, Z), FRotator::ZeroRotator, FVector(RadiusM * 2.06f, RadiusM * 2.06f, 0.06f), false);
			}

			void SpawnParklandBackdrop(float BackZ, float HalfW, float RockScale = 24.f)
			{
				UStaticMesh* CliffA = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Fab/Megascans/3D/Mossy_Rock_Formation_rhgdd/Medium/rhgdd_tier_2.rhgdd_tier_2"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				UStaticMesh* CliffB = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Fab/Megascans/3D/Nordic_Coastal_Cliffs_vd1iecf/Medium/vd1iecf_tier_2.vd1iecf_tier_2"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!CliffA) CliffA = CliffB;
				if (!CliffB) CliffB = CliffA;
				if (!CliffA) return;
				for (int32 i = -3; i <= 3; i++)
				{
					const float X = (float)i * (HalfW * 0.62f);
					const float Z = BackZ - 24.f - FMath::Abs((float)i) * 10.f;
					const float GY = Hole->HeightAt(X, Z);
					UStaticMesh* M = ((i & 1) == 0) ? CliffA : CliffB;
					const float Sc = RockScale * (0.90f + 0.16f * FMath::Abs(FMath::Sin((float)i * 1.9f)));
					SpawnMesh(M, nullptr, Hq::ToUnreal(X, GY - 2.0f, Z), FRotator(0.f, (float)(i * 47), 0.f), FVector(Sc * 0.045f), false);
				}
			}
		};

		// =========================================================================
		// 1. DRIVING RANGE — Championship Stadium Practice Arena + Crisp UTexture2D Yardage Boards
		// =========================================================================
		void BuildDrivingRange(FMiniGameCtx& C)
		{
			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Timber = C.SwMat(TEXT("M_Timber"));
			UMaterialInterface* Bronze = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* Stone = C.SwMat(TEXT("M_Rock"));
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* Slate = C.ColorMat(FColor(42, 48, 56), false, 0.08f);
			UMaterialInterface* TurfMat = C.ColorMat(FColor(28, 128, 54), false, 0.30f);
			UMaterialInterface* GreenMat = C.ColorMat(FColor(34, 152, 62), false, 0.95f);

			// Rich timber & weathered-stone tee-bay framing, hitting mats & rubber ball trays
			for (int32 bay = -3; bay <= 3; bay++)
			{
				const float BX = (float)bay * 4.6f;
				const float GY = C.Hole->HeightAt(BX, 0.f);
				// Plush turf hitting mat + chamfered rubber base + ball tray
				C.Box(BX, GY + 0.025f, 0.0f, 2.35f, 0.04f, 1.85f, TurfMat, 0.f, 0.f, false);
				C.Box(BX, GY + 0.015f, 0.0f, 2.54f, 0.03f, 2.04f, Slate, 0.f, 0.f, false);
				C.Box(BX + 1.48f, GY + 0.045f, -0.35f, 0.42f, 0.08f, 0.56f, Slate, 0.f, 0.f, false);
				// Stone plinth + dark-timber bay divider + bronze cap rail
				C.Box(BX + 2.3f, GY + 0.22f, -0.25f, 0.34f, 0.44f, 2.48f, Stone, 0.f, 0.f, true);
				C.Box(BX + 2.3f, GY + 0.58f, -0.25f, 0.18f, 0.36f, 2.35f, DarkTimber, 0.f, 0.f, true);
				C.Box(BX + 2.3f, GY + 0.78f, -0.25f, 0.24f, 0.06f, 2.44f, Bronze, 0.f, 0.f, false);
				// Rear timber pergola column behind tee line (never blocks shot or casts shadow on ball)
				if (bay == -3 || bay == -1 || bay == 1 || bay == 3)
				{
					C.Box(BX + 2.3f, GY + 0.45f, 2.65f, 0.52f, 0.90f, 0.52f, Stone, 0.f, 0.f, true);
					C.Box(BX + 2.3f, GY + 2.45f, 2.65f, 0.28f, 3.60f, 0.28f, DarkTimber, 0.f, 0.f, false);
				}
			}
			// Rear overhead timber pergola fascia beam behind camera/tee bays
			C.Box(0.f, 4.35f, 2.65f, 32.0f, 0.32f, 0.44f, DarkTimber, 0.f, 0.f, false);
			C.Box(0.f, 4.54f, 2.65f, 32.2f, 0.08f, 0.50f, Bronze, 0.f, 0.f, false);

			// Championship Driving Range side pylons (clean SWINGWORLD branding, 1024x512 crisp plaques)
			const float HeaderZ = -26.f;
			for (float S : { -1.f, 1.f })
			{
				const float PX = S * 25.f;
				const float PY = C.Hole->HeightAt(PX, HeaderZ);
				C.Box(PX, PY + 0.65f, HeaderZ, 1.35f, 1.30f, 1.35f, Stone, 0.f, 0.f, true);
				C.Box(PX, PY + 4.1f, HeaderZ, 0.62f, 7.2f, 0.62f, DarkTimber, 0.f, 0.f, true);
				C.Box(PX, PY + 7.75f, HeaderZ, 0.88f, 0.22f, 0.88f, Bronze, 0.f, 0.f, false);
				const FString SideLbl = (S < 0) ? TEXT("DRIVING RANGE") : TEXT("SWINGWORLD");
				C.Box(PX, PY + 2.8f, HeaderZ + 0.35f, 5.2f, 2.15f, 0.20f, DarkTimber, S * -20.f, 0.f, true);
				UTexture2D* SideTex = HqBuildSignPlaqueTexture(SideLbl, TEXT("CHAMPIONSHIP RANGE"), FColor(10, 52, 32), FColor(6, 30, 18), FColor(238, 196, 86), FColor(255, 252, 240), FColor(238, 196, 86), 1024, 512);
				C.SpawnSignQuad(PX, PY + 2.8f, HeaderZ + 0.50f, 4.85f, 1.90f, SideTex, S * -20.f, 0.f);
			}

			// Crisp 1024x512 Yardage Boards (50m-260m) + Sculpted Target Greens + White-Sand Bunkers + Flags!
			struct FRangeTarget { float X; float Z; int32 Dist; FColor Col; float GreenR; };
			const FRangeTarget Targets[] = {
				{ -10.f,  -50.f,  50, FColor(224,  58,  52), 5.4f },
				{  12.f,  -75.f,  75, FColor(246, 178,  36), 6.2f },
				{ -14.f, -100.f, 100, FColor( 44, 134, 232), 7.2f },
				{  11.f, -125.f, 125, FColor(232,  64,  58), 7.8f },
				{  -9.f, -150.f, 150, FColor(248, 194,  42), 8.6f },
				{  14.f, -175.f, 175, FColor( 48, 146, 238), 9.2f },
				{ -11.f, -200.f, 200, FColor(228,  56,  52), 9.8f },
				{   6.f, -230.f, 230, FColor(244, 184,  40), 10.4f },
				{  -4.f, -260.f, 260, FColor( 54, 156, 240), 11.2f },
			};
			for (const FRangeTarget& T : Targets)
			{
				const float GY = C.Hole->HeightAt(T.X, T.Z);
				// Sculpted target green apron + white-sand bunkers hugging left/front edge!
				C.SpawnMesh(C.Cyl, GreenMat, Hq::ToUnreal(T.X, GY + 0.06f, T.Z), FRotator::ZeroRotator, FVector(T.GreenR * 1.85f, T.GreenR * 2.15f, 0.14f), false);
				const float BunkSide = (T.X < 0.f) ? 1.f : -1.f;
				C.SpawnTargetBunker(T.X + BunkSide * (T.GreenR * 0.92f), T.Z + T.GreenR * 0.58f, T.GreenR * 0.52f, T.GreenR * 0.34f, BunkSide * 22.f);
				if (T.Dist <= 175)
				{
					C.SpawnTargetBunker(T.X - BunkSide * (T.GreenR * 0.72f), T.Z - T.GreenR * 0.64f, T.GreenR * 0.44f, T.GreenR * 0.28f, -BunkSide * 18.f);
				}

				C.SpawnFlag(T.X, T.Z, 5.0f, T.Col);

				// Large high-contrast 1024x512 readable yardage board next to each target green
				const float ScaleF = 1.55f + FMath::Clamp((-T.Z - 50.f) / 145.f, 0.f, 1.65f);
				const float BW = 6.2f * ScaleF;
				const float BH = 3.10f * ScaleF;
				const float SignX = T.X + ((T.X < 0.f) ? -(T.GreenR + 2.8f) : (T.GreenR + 2.8f));
				const float SY = C.Hole->HeightAt(SignX, T.Z);
				C.Box(SignX - BW * 0.36f, SY + BH * 0.48f, T.Z, 0.28f, BH * 1.05f, 0.28f, DarkTimber, 0.f, 0.f, true);
				C.Box(SignX + BW * 0.36f, SY + BH * 0.48f, T.Z, 0.28f, BH * 1.05f, 0.28f, DarkTimber, 0.f, 0.f, true);
				C.Box(SignX, SY + BH * 0.94f, T.Z, BW + 0.34f, BH + 0.30f, 0.24f, DarkTimber, 0.f, -10.f, true);
				C.Box(SignX, SY + BH * 0.94f, T.Z + 0.05f, BW + 0.16f, BH + 0.14f, 0.18f, Bronze, 0.f, -10.f, false);

				const FString DistStr = FString::Printf(TEXT("%dm"), T.Dist);
				UTexture2D* YTex = HqBuildSignPlaqueTexture(DistStr, TEXT("TARGET GREEN"), FColor(10, 52, 32), FColor(6, 28, 16), FColor(246, 206, 86), FColor(255, 255, 245), T.Col, 1024, 512);
				C.SpawnSignQuad(SignX, SY + BH * 0.94f, T.Z + 0.18f, BW, BH, YTex, 0.f, -10.f);
			}

			// Boundary yardage markers & crisp white distance posts along both flanks
			for (int32 m = 50; m <= 250; m += 50)
			{
				for (float S : { -1.f, 1.f })
				{
					const float X = S * 42.f;
					const float Z = -(float)m;
					const float GY = C.Hole->HeightAt(X, Z);
					C.CylP(X, GY + 1.3f, Z, 0.24f, 2.6f, White, 0.f, 0.f, 0.f, true);
					C.Box(X, GY + 2.65f, Z, 0.56f, 0.38f, 0.56f, Bronze, 0.f, 0.f, false);
				}
			}
			C.SpawnParklandBackdrop(-305.f, 118.f, 34.f);
		}

		void BuildGoalShots(FMiniGameCtx& C)
		{
			const float GoalZ = -14.0f;
			const float HalfW = 3.66f;
			const float GoalH = 2.44f;
			const float GoalD = 1.90f;

			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* NetMat = C.ColorMat(FColor(246, 249, 254), false, 0.95f);
			UMaterialInterface* Concrete = C.ColorMat(FColor(196, 200, 206), false, 0.08f);
			UMaterialInterface* Steel = C.ColorMat(FColor(66, 76, 92), false, 0.08f);
			UMaterialInterface* Navy = C.ColorMat(FColor(20, 44, 96), false, 0.08f);
			UMaterialInterface* BlueSeat = C.ColorMat(FColor(34, 96, 202), false, 0.95f);
			UMaterialInterface* RedSeat = C.ColorMat(FColor(206, 42, 46), false, 0.95f);
			UMaterialInterface* GoldGlow = C.ColorMat(FColor(255, 212, 54), true);
			UMaterialInterface* CoralGlow = C.ColorMat(FColor(255, 92, 62), true);

			// Crisp white pitch lines + penalty box + penalty spot + goal line
			C.Box(0.f, 0.02f, GoalZ, 38.f, 0.03f, 0.14f, White, 0.f, 0.f, false);
			C.Box(0.f, 0.02f, GoalZ + 5.5f, 18.3f, 0.03f, 0.14f, White, 0.f, 0.f, false);
			C.Box(-9.15f, 0.02f, GoalZ + 2.75f, 0.14f, 0.03f, 5.5f, White, 0.f, 0.f, false);
			C.Box( 9.15f, 0.02f, GoalZ + 2.75f, 0.14f, 0.03f, 5.5f, White, 0.f, 0.f, false);
			C.Box(0.f, 0.02f, GoalZ + 11.0f, 32.0f, 0.03f, 0.14f, White, 0.f, 0.f, false);
			C.Box(-16.0f, 0.02f, GoalZ + 5.5f, 0.14f, 0.03f, 11.0f, White, 0.f, 0.f, false);
			C.Box( 16.0f, 0.02f, GoalZ + 5.5f, 0.14f, 0.03f, 11.0f, White, 0.f, 0.f, false);
			C.CylP(0.f, 0.025f, GoalZ + 11.0f, 0.16f, 0.03f, White, 0.f, 0.f, 0.f, false);
			// Corner flags
			for (float S : { -1.f, 1.f }) C.SpawnFlag(S * 17.5f, GoalZ + 0.1f, 1.8f, FColor(250, 204, 21));

			// Regulation football goal frame + crisp fine net mesh
			for (float S : { -1.f, 1.f })
			{
				C.CylP(S * HalfW, GoalH * 0.5f, GoalZ, 0.075f, GoalH, White, 0.f, 0.f, 0.f, true);
				C.CylP(S * HalfW, GoalH * 0.48f, GoalZ - GoalD, 0.055f, GoalH * 0.96f, Steel, 0.f, 0.f, 0.f, true);
				C.Box(S * HalfW, 0.05f, GoalZ - GoalD * 0.5f, 0.08f, 0.08f, GoalD, White, 0.f, 0.f, false);
				C.Box(S * HalfW, GoalH - 0.04f, GoalZ - GoalD * 0.5f, 0.07f, 0.07f, GoalD, White, 0.f, 0.f, false);
			}
			C.CylP(0.f, GoalH, GoalZ, 0.075f, HalfW * 2.f + 0.12f, White, 0.f, 0.f, 90.f, true);
			C.Box(0.f, 0.05f, GoalZ - GoalD, HalfW * 2.f, 0.08f, 0.08f, White, 0.f, 0.f, false);
			for (int32 i = -11; i <= 11; i++)
			{
				const float X = (float)i * (HalfW / 11.5f);
				C.Box(X, GoalH * 0.5f, GoalZ - GoalD, 0.018f, GoalH, 0.018f, NetMat, 0.f, 0.f, false);
				C.Box(X, GoalH - 0.02f, GoalZ - GoalD * 0.5f, 0.018f, 0.018f, GoalD, NetMat, 0.f, 0.f, false);
			}
			for (int32 j = 1; j <= 8; j++)
			{
				const float Y = (float)j * (GoalH / 9.f);
				C.Box(0.f, Y, GoalZ - GoalD, HalfW * 2.f, 0.018f, 0.018f, NetMat, 0.f, 0.f, false);
				for (float S : { -1.f, 1.f }) C.Box(S * HalfW, Y, GoalZ - GoalD * 0.5f, 0.018f, 0.018f, GoalD, NetMat, 0.f, 0.f, false);
			}

			// Dynamic Goalkeeper ("keeper") — athletic crouching stance, synced live by mgProps!
			{
				USceneComponent* KeeperRoot = C.CreateDynRoot(TEXT("keeper"), 0.f, 0.f, GoalZ + 0.55f);
				UMaterialInterface* Jersey = C.ColorMat(FColor(52, 224, 96), false, 0.95f);
				UMaterialInterface* Shorts = C.ColorMat(FColor(20, 26, 36), false, 0.08f);
				UMaterialInterface* Skin   = C.ColorMat(FColor(236, 194, 158), false, 0.95f);
				UMaterialInterface* Glove  = C.ColorMat(FColor(255, 244, 62), true);
				// Legs
				C.SpawnMeshAttached(KeeperRoot, C.Cyl, Shorts, FVector(0, -18, 42), FRotator::ZeroRotator, FVector(0.18f, 0.18f, 0.84f));
				C.SpawnMeshAttached(KeeperRoot, C.Cyl, Shorts, FVector(0,  18, 42), FRotator::ZeroRotator, FVector(0.18f, 0.18f, 0.84f));
				// Torso
				C.SpawnMeshAttached(KeeperRoot, C.Cube, Jersey, FVector(0, 0, 112), FRotator::ZeroRotator, FVector(0.28f, 0.54f, 0.66f));
				// Head
				C.SpawnMeshAttached(KeeperRoot, C.Sphere, Skin, FVector(0, 0, 162), FRotator::ZeroRotator, FVector(0.30f));
				// Outstretched arms + glowing goalie gloves
				C.SpawnMeshAttached(KeeperRoot, C.Cube, Jersey, FVector(-8, -46, 126), FRotator(0, 0, 22), FVector(0.14f, 0.48f, 0.14f));
				C.SpawnMeshAttached(KeeperRoot, C.Cube, Jersey, FVector(-8,  46, 126), FRotator(0, 0, -22), FVector(0.14f, 0.48f, 0.14f));
				C.SpawnMeshAttached(KeeperRoot, C.Sphere, Glove, FVector(-14, -72, 134), FRotator::ZeroRotator, FVector(0.22f), false);
				C.SpawnMeshAttached(KeeperRoot, C.Sphere, Glove, FVector(-14,  72, 134), FRotator::ZeroRotator, FVector(0.22f), false);
			}

			// Dynamic Glowing Corner & Center Target Rings ("ring_0", "ring_1", "ring_2")
			{
				USceneComponent* R0 = C.CreateDynRoot(TEXT("ring_0"), -2.4f, 1.88f, GoalZ + 0.08f);
				C.SpawnVerticalRing(0, 0, 0, 0.58f, 0.46f, 0.06f, GoldGlow, R0);
				USceneComponent* R1 = C.CreateDynRoot(TEXT("ring_1"),  0.0f, 1.32f, GoalZ + 0.08f);
				C.SpawnVerticalRing(0, 0, 0, 0.66f, 0.54f, 0.06f, CoralGlow, R1);
				USceneComponent* R2 = C.CreateDynRoot(TEXT("ring_2"),  2.4f, 1.88f, GoalZ + 0.08f);
				C.SpawnVerticalRing(0, 0, 0, 0.58f, 0.46f, 0.06f, GoldGlow, R2);
			}

			// Pitch-side LED advertising fascia boards wrapping main stand + left/right wings
			const float StandZ = GoalZ - 8.2f;
			C.Box(0.f, 0.62f, StandZ + 2.4f, 46.f, 1.24f, 0.38f, Navy, 0.f, 0.f, true);
			UTexture2D* FasciaTex = HqBuildSignPlaqueTexture(TEXT("SWINGWORLD CUP"), TEXT("GOAL SHOTS ARENA"), FColor(12, 34, 86), FColor(8, 22, 58), FColor(250, 206, 56), FColor(255, 255, 255), FColor(250, 206, 56), 1024, 256);
			for (float Fx : { -14.0f, 0.f, 14.0f })
			{
				C.SpawnSignQuad(Fx, 0.64f, StandZ + 2.62f, 12.6f, 1.08f, FasciaTex, 0.f, 0.f);
			}

			// Instanced team-color seats & spectators across 2-tier main stand + angled wraparound wing stands!
			UInstancedStaticMeshComponent* BlueSeatISM = C.MakeISM(C.Cube, BlueSeat, false);
			UInstancedStaticMeshComponent* RedSeatISM  = C.MakeISM(C.Cube, RedSeat, false);
			UInstancedStaticMeshComponent* GoldCrowdISM = C.MakeISM(C.Cube, C.ColorMat(FColor(246, 208, 56), false, 0.95f), false);
			UInstancedStaticMeshComponent* WhiteCrowdISM = C.MakeISM(C.Cube, C.ColorMat(FColor(240, 244, 250), false, 0.95f), false);
			UInstancedStaticMeshComponent* RedCrowdISM = C.MakeISM(C.Cube, C.ColorMat(FColor(224, 58, 54), false, 0.95f), false);

			auto AddStandSection = [&](float CenterX, float CenterZ, float YawDeg, float WidthM, int32 NumRows, float BaseY, bool bUpperTier)
			{
				const float Rad = FMath::DegreesToRadians(YawDeg);
				const FRotator Rot(0.f, YawDeg, 0.f);
				auto LocalToWorld = [&](float LX, float LY, float LZ) -> FVector
				{
					const float WX = CenterX + LX * FMath::Cos(Rad) - LZ * FMath::Sin(Rad);
					const float WZ = CenterZ + LX * FMath::Sin(Rad) + LZ * FMath::Cos(Rad);
					return Hq::ToUnreal(WX, LY, WZ);
				};

				for (int32 r = 0; r < NumRows; r++)
				{
					const float RY = BaseY + (float)r * 0.76f;
					const float RZ = -(float)r * 1.10f;
					C.SpawnMesh(C.Cube, Concrete, LocalToWorld(0.f, RY, RZ), Rot, FVector(1.18f, WidthM, 0.72f), true);

					const int32 Seats = FMath::Max(6, (int32)(WidthM / 0.72f));
					for (int32 s = 0; s < Seats; s++)
					{
						const float LX = -WidthM * 0.46f + (float)s * (WidthM * 0.92f / (float)FMath::Max(1, Seats - 1));
						// Team-colored seats (royal blue & crimson blocks)
						const bool bBlue = bUpperTier ? ((s / 8 + r) % 2 == 0) : (r % 2 == 0);
						UInstancedStaticMeshComponent* SeatISM = bBlue ? BlueSeatISM : RedSeatISM;
						if (SeatISM)
						{
							SeatISM->AddInstance(FTransform(Rot, LocalToWorld(LX, RY + 0.46f, RZ + 0.16f), FVector(0.46f, 0.56f, 0.34f)));
						}
						// Lively crowd silhouettes (~65% filled)
						const int32 H = (s * 7 + r * 13 + (bUpperTier ? 5 : 0)) & 7;
						if (H < 5)
						{
							UInstancedStaticMeshComponent* CISM = (H == 0 || H == 3) ? GoldCrowdISM : ((H == 1 || H == 4) ? WhiteCrowdISM : RedCrowdISM);
							if (CISM)
							{
								CISM->AddInstance(FTransform(Rot, LocalToWorld(LX, RY + 0.78f, RZ + 0.08f), FVector(0.30f, 0.44f, 0.54f)));
							}
						}
					}
				}
			};

			// Main 2-tier grandstand behind the goal
			AddStandSection(0.f, StandZ + 1.4f, 0.f, 46.f, 5, 1.42f, false);
			// Concrete mid-tier concourse fascia
			C.Box(0.f, 5.45f, StandZ - 3.2f, 47.f, 0.72f, 0.65f, Navy, 0.f, 0.f, true);
			C.Box(0.f, 5.84f, StandZ - 2.95f, 47.f, 0.12f, 0.16f, GoldGlow, 0.f, 0.f, false);
			AddStandSection(0.f, StandZ - 3.8f, 0.f, 46.f, 5, 5.95f, true);

			// Angled left & right wraparound wing stands framing the pitch!
			for (float S : { -1.f, 1.f })
			{
				const float WX = S * 26.5f;
				const float WZ = StandZ + 9.5f;
				const float WYaw = S * -52.f;
				AddStandSection(WX, WZ, WYaw, 24.f, 6, 1.42f, false);
				// Wing fascia + cantilevered wing canopy
				C.Box(WX - S * 1.4f, 0.62f, WZ + 1.2f, 24.f, 1.24f, 0.36f, Navy, WYaw, 0.f, true);
				C.SpawnSignQuad(WX - S * 1.6f, 0.64f, WZ + 1.35f, 12.0f, 1.04f, FasciaTex, WYaw, 0.f);
				C.Box(WX + S * 2.2f, 7.2f, WZ - 2.6f, 25.f, 0.34f, 6.2f, Steel, WYaw, -6.f, true);
			}

			// Overhead steel roof canopy + exposed structural steel trusses & diagonal bracing!
			const float RoofY = 11.4f;
			const float RoofZ = StandZ - 5.6f;
			C.Box(0.f, RoofY, RoofZ, 50.f, 0.36f, 10.6f, Steel, 0.f, -5.f, true);
			C.Box(0.f, RoofY - 0.55f, RoofZ + 4.9f, 50.f, 0.38f, 0.32f, White, 0.f, 0.f, false);
			for (int32 t = -5; t <= 5; t++)
			{
				const float TX = (float)t * 4.6f;
				// Vertical rear mast + cantilevered upper & lower truss chords
				C.Box(TX, RoofY * 0.5f, RoofZ - 4.8f, 0.34f, RoofY, 0.34f, Steel, 0.f, 0.f, true);
				C.Box(TX, RoofY - 0.35f, RoofZ + 0.2f, 0.22f, 0.22f, 10.4f, White, 0.f, -5.f, false);
				C.Box(TX, RoofY - 1.15f, RoofZ - 0.4f, 0.18f, 0.18f, 8.8f, Steel, 0.f, -2.f, false);
				// Diagonal truss struts
				C.Box(TX, RoofY - 0.72f, RoofZ + 1.8f, 0.14f, 1.15f, 0.14f, White, 0.f, 34.f, false);
				C.Box(TX, RoofY - 0.72f, RoofZ - 1.6f, 0.14f, 1.15f, 0.14f, White, 0.f, -34.f, false);
			}

			// Crisp overhead 1024x256 LED Scoreboard ("MÅLSKOTT ARENA")
			C.Box(0.f, 10.4f, StandZ - 0.4f, 14.2f, 2.9f, 0.45f, Navy, 0.f, 0.f, true);
			UTexture2D* ScoreTex = HqBuildSignPlaqueTexture(TEXT("MÅLSKOTT ARENA"), TEXT("SWINGWORLD CUP  ·  0 - 0"), FColor(10, 24, 62), FColor(6, 14, 38), FColor(250, 208, 62), FColor(255, 248, 224), FColor(84, 220, 255), 1024, 256);
			C.SpawnSignQuad(0.f, 10.4f, StandZ - 0.14f, 13.6f, 2.65f, ScoreTex, 0.f, 0.f);

			// Tall European stadium floodlight towers on both flanks
			for (float S : { -1.f, 1.f })
			{
				const float FX = S * 24.5f;
				const float FZ = StandZ + 1.0f;
				C.CylP(FX, 8.5f, FZ, 0.30f, 17.0f, Steel, 0.f, 0.f, 0.f, true);
				C.Box(FX, 17.2f, FZ + 0.4f, 3.6f, 1.7f, 0.45f, Steel, S * -22.f, -15.f, false);
				C.Box(FX, 17.2f, FZ + 0.68f, 3.2f, 1.35f, 0.12f, C.ColorMat(FColor(255, 250, 232), true), S * -22.f, -15.f, false);
			}

			C.SpawnParklandBackdrop(-48.f, 58.f, 28.f);
		}

		void BuildBowling(FMiniGameCtx& C)
		{
			const float LaneZ0 = 6.5f;
			const float LaneZ1 = -20.5f;
			const float LaneMidZ = 0.5f * (LaneZ0 + LaneZ1);
			const float LaneLen = LaneZ0 - LaneZ1;

			UMaterialInterface* MapleLight = C.ColorMat(FColor(232, 192, 128), false, 0.95f);
			UMaterialInterface* MapleMid   = C.ColorMat(FColor(210, 166, 102), false, 0.95f);
			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Bronze     = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* GutterMat  = C.ColorMat(FColor(38, 44, 56), false, 0.08f);
			UMaterialInterface* PinWhite   = C.ColorMat(FColor(252, 252, 255), false, 0.95f);
			UMaterialInterface* PinRed     = C.ColorMat(FColor(220, 38, 42), false, 0.95f);
			UMaterialInterface* WarmGlow   = C.ColorMat(FColor(255, 232, 164), true);

			// Polished varnished maple planks (alternating boards for rich specular lane grain)
			for (int32 b = -3; b <= 3; b++)
			{
				C.Box((float)b * 0.42f, 0.03f, LaneMidZ, 0.40f, 0.06f, LaneLen, ((b & 1) == 0) ? MapleLight : MapleMid, 0.f, 0.f, false);
			}
			// Crisp red foul line & directional chevron arrows
			C.Box(0.f, 0.065f, 3.2f, 3.1f, 0.015f, 0.14f, PinRed, 0.f, 0.f, false);
			for (int32 a = -2; a <= 2; a++)
			{
				C.Box((float)a * 0.44f, 0.066f, -1.8f - FMath::Abs((float)a) * 0.25f, 0.10f, 0.012f, 0.48f, DarkTimber, 0.f, 0.f, false);
			}
			// Recessed dark gutters + warm timber bumper rails
			for (float S : { -1.f, 1.f })
			{
				C.Box(S * 1.82f, 0.015f, LaneMidZ, 0.56f, 0.04f, LaneLen, GutterMat, 0.f, 0.f, false);
				C.Box(S * 2.28f, 0.22f, LaneMidZ, 0.34f, 0.42f, LaneLen, DarkTimber, 0.f, 0.f, true);
				C.Box(S * 2.28f, 0.44f, LaneMidZ, 0.38f, 0.05f, LaneLen, Bronze, 0.f, 0.f, false);
			}

			// Pinsetter back housing & crisp overhead LED Scoring Screen ("LANE 01 · X  X  9/")
			C.Box(0.f, 1.75f, LaneZ1 - 0.6f, 5.4f, 3.5f, 1.4f, GutterMat, 0.f, 0.f, true);
			C.Box(0.f, 3.55f, LaneZ1 - 0.4f, 5.8f, 0.22f, 1.6f, DarkTimber, 0.f, 0.f, true);
			UTexture2D* ScoreTex = HqBuildSignPlaqueTexture(TEXT("LANE 01 · X  X  9/"), TEXT("RESORT BOWLING"), FColor(12, 22, 42), FColor(6, 12, 24), FColor(250, 198, 62), FColor(255, 244, 184), FColor(112, 224, 255), 1024, 256);
			C.SpawnSignQuad(0.f, 2.68f, LaneZ1 + 0.14f, 4.4f, 1.10f, ScoreTex, 0.f, 0.f);

			// 10 Sculpted Dynamic Bowling Pins ("pin_0" .. "pin_9") synced live by mgProps!
			const float PinBaseZ = -17.4f;
			int32 PinIdx = 0;
			for (int32 row = 0; row < 4; row++)
			{
				const float PZ = PinBaseZ - (float)row * 0.44f;
				for (int32 col = 0; col <= row; col++)
				{
					const float PX = ((float)col - (float)row * 0.5f) * 0.46f;
					USceneComponent* PinRoot = C.CreateDynRoot(FString::Printf(TEXT("pin_%d"), PinIdx++), PX, 0.06f, PZ);
					C.SpawnMeshAttached(PinRoot, C.Cyl, PinWhite, FVector(0, 0, 16), FRotator::ZeroRotator, FVector(0.14f, 0.14f, 0.32f));
					C.SpawnMeshAttached(PinRoot, C.Cyl, PinRed,   FVector(0, 0, 34), FRotator::ZeroRotator, FVector(0.085f, 0.085f, 0.04f), false);
					C.SpawnMeshAttached(PinRoot, C.Cyl, PinWhite, FVector(0, 0, 38), FRotator::ZeroRotator, FVector(0.08f, 0.08f, 0.04f), false);
					C.SpawnMeshAttached(PinRoot, C.Cyl, PinRed,   FVector(0, 0, 42), FRotator::ZeroRotator, FVector(0.085f, 0.085f, 0.04f), false);
					C.SpawnMeshAttached(PinRoot, C.Sphere, PinWhite, FVector(0, 0, 50), FRotator::ZeroRotator, FVector(0.135f));
				}
			}

			// Warm dark-timber resort pergola arches + hanging brass lanterns + real Megascans flower planters (zero sphere blobs!)
			for (float Z : { 1.5f, -5.5f, -12.5f })
			{
				for (float S : { -1.f, 1.f })
				{
					C.Box(S * 3.15f, 2.1f, Z, 0.28f, 4.2f, 0.28f, DarkTimber, 0.f, 0.f, true);
					C.CylP(S * 2.75f, 1.45f, Z + 1.6f, 0.06f, 2.9f, DarkTimber, 0.f, 0.f, 0.f, true);
					C.Ball(S * 2.75f, 2.98f, Z + 1.6f, 0.16f, WarmGlow, false);
				}
				C.Box(0.f, 4.22f, Z, 6.8f, 0.28f, 0.34f, DarkTimber, 0.f, 0.f, true);
			}
			for (float Z : { 0.8f, -7.2f, -14.5f })
			{
				for (float S : { -1.f, 1.f })
				{
					C.SpawnBotanicalPlanter(S * 3.55f, 0.f, Z, 1.5f, 0.68f, 2.2f, (int32)(Z * 7.f + S * 11.f));
				}
			}

			C.SpawnParklandBackdrop(-36.f, 44.f, 22.f);
		}

		// =========================================================================
		// 4. DART ARENA — Championship 20-Sector Dartboard + Crisp Radial Numbers & Chalk Scoreboards
		// =========================================================================
		void BuildDart(FMiniGameCtx& C)
		{
			const float BoardZ = 0.0f;
			const float CenterY = 3.65f;
			const float BoardR = 2.55f;

			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Bronze     = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* SlateRoof  = C.SwMat(TEXT("M_SlateRoof"));
			UMaterialInterface* Obsidian   = C.ColorMat(FColor(18, 22, 28), false, 0.08f);
			UMaterialInterface* Cream      = C.ColorMat(FColor(246, 236, 206), false, 0.95f);
			UMaterialInterface* Red        = C.ColorMat(FColor(214, 34, 38), false, 0.95f);
			UMaterialInterface* Green      = C.ColorMat(FColor(22, 138, 62), false, 0.95f);
			UMaterialInterface* WarmGlow   = C.ColorMat(FColor(255, 234, 176), true);

			// Oak tournament cabinet + brass moldings + pitched slate canopy
			C.Box(0.f, 0.27f, BoardZ + 0.35f, 7.6f, 0.54f, 1.85f, DarkTimber, 0.f, 0.f, true);
			C.Box(0.f, CenterY, BoardZ - 0.32f, 6.9f, 6.3f, 0.48f, DarkTimber, 0.f, 0.f, true);
			C.Box(0.f, CenterY + 3.65f, BoardZ - 0.35f, 9.2f, 0.36f, 2.3f, SlateRoof, 0.f, -10.f, true);
			C.Box(0.f, CenterY + 3.12f, BoardZ - 0.04f, 6.4f, 0.56f, 0.14f, Bronze, 0.f, 0.f, false);

			// Crisp header plaque ("DART ARENA · CHAMPIONSHIP")
			UTexture2D* HeaderTex = HqBuildSignPlaqueTexture(TEXT("DART ARENA"), TEXT("SWINGWORLD CHAMPIONSHIP"), FColor(28, 20, 14), FColor(16, 12, 8), FColor(228, 188, 92), FColor(250, 240, 210), FColor(228, 188, 92), 1024, 256);
			C.SpawnSignQuad(0.f, CenterY + 3.12f, BoardZ + 0.06f, 4.6f, 0.78f, HeaderTex, 0.f, 0.f);

			// Outer black number ring backing
			C.SpawnVerticalDisc(0.f, CenterY, BoardZ - 0.04f, BoardR * 1.18f, Obsidian, 48);

			// Authentic 20-sector championship dartboard in UProceduralMeshComponent
			{
				UProceduralMeshComponent* PM = NewObject<UProceduralMeshComponent>(C.World);
				PM->SetupAttachment(C.World->GetRootComponent());
				PM->SetMobility(EComponentMobility::Static);
				PM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				PM->SetCastShadow(false);
				PM->bUseAsyncCooking = true;
				PM->RegisterComponent();
				C.OutParts->Add(PM);

				const float R0 = BoardR * 0.10f;
				const float R1 = BoardR * 0.54f;
				const float R2 = BoardR * 0.62f;
				const float R3 = BoardR * 0.92f;
				const float R4 = BoardR * 1.00f;
				const FVector CenterU = Hq::ToUnreal(0.f, CenterY, BoardZ);

				struct FBand { float RIn; float ROut; int32 MatA; int32 MatB; };
				const FBand Bands[4] = {
					{ R0, R1, 0, 1 },
					{ R1, R2, 2, 3 },
					{ R2, R3, 0, 1 },
					{ R3, R4, 2, 3 },
				};
				UMaterialInterface* SecMats[4] = { Obsidian, Cream, Red, Green };
				TArray<FVector> V[4], N[4];
				TArray<FVector2D> UV[4];
				TArray<int32> T[4];

				for (int32 sec = 0; sec < 20; sec++)
				{
					const float A0 = ((float)sec - 0.5f) / 20.f * TWO_PI + HALF_PI;
					const float A1 = ((float)sec + 0.5f) / 20.f * TWO_PI + HALF_PI;
					for (const FBand& B : Bands)
					{
						const int32 M = ((sec & 1) == 0) ? B.MatA : B.MatB;
						const int32 Base = V[M].Num();
						const float InC = B.RIn * 100.f, OutC = B.ROut * 100.f;
						V[M].Add(FVector(CenterU.X - 4.f, CenterU.Y + FMath::Cos(A0) * InC,  CenterU.Z + FMath::Sin(A0) * InC));
						V[M].Add(FVector(CenterU.X - 4.f, CenterU.Y + FMath::Cos(A0) * OutC, CenterU.Z + FMath::Sin(A0) * OutC));
						V[M].Add(FVector(CenterU.X - 4.f, CenterU.Y + FMath::Cos(A1) * OutC, CenterU.Z + FMath::Sin(A1) * OutC));
						V[M].Add(FVector(CenterU.X - 4.f, CenterU.Y + FMath::Cos(A1) * InC,  CenterU.Z + FMath::Sin(A1) * InC));
						for (int32 k = 0; k < 4; k++) { N[M].Add(FVector(-1, 0, 0)); UV[M].Add(FVector2D(0, 0)); }
						T[M].Add(Base + 0); T[M].Add(Base + 1); T[M].Add(Base + 2);
						T[M].Add(Base + 0); T[M].Add(Base + 2); T[M].Add(Base + 3);
					}
				}
				const TArray<FLinearColor> EmptyC;
				const TArray<FProcMeshTangent> EmptyTan;
				for (int32 m = 0; m < 4; m++)
				{
					PM->CreateMeshSection_LinearColor(m, V[m], T[m], N[m], UV[m], {}, {}, {}, EmptyC, EmptyTan, false);
					PM->SetMaterial(m, SecMats[m]);
				}
			}
			// Bullseye & spider wire rings
			C.SpawnVerticalDisc(0.f, CenterY, BoardZ + 0.05f, BoardR * 0.10f, Green, 32);
			C.SpawnVerticalDisc(0.f, CenterY, BoardZ + 0.065f, BoardR * 0.045f, Red, 24);
			C.SpawnVerticalRing(0.f, CenterY, BoardZ + 0.055f, BoardR * 1.015f, BoardR * 0.995f, 0.04f, Bronze);
			C.SpawnVerticalRing(0.f, CenterY, BoardZ + 0.055f, BoardR * 0.625f, BoardR * 0.610f, 0.04f, Bronze);

			// CRISP RADIAL DARTBOARD NUMBERS (20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5)
			const int32 DartNums[20] = { 20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5 };
			const float NumR = BoardR * 1.095f;
			for (int32 i = 0; i < 20; i++)
			{
				const float Ang = HALF_PI - ((float)i / 20.f) * TWO_PI; // 20 at top (12 o'clock), clockwise
				const float NX = FMath::Cos(Ang) * NumR;
				const float NY = CenterY + FMath::Sin(Ang) * NumR;
				UTexture2D* NTex = HqBuildSignPlaqueTexture(FString::Printf(TEXT("%d"), DartNums[i]), TEXT(""), FColor(16, 20, 26), FColor(12, 16, 22), FColor(186, 156, 84), FColor(252, 250, 244), FColor(252, 250, 244), 128, 128);
				C.SpawnSignQuad(NX, NY, BoardZ + 0.07f, 0.44f, 0.44f, NTex, 0.f, 0.f);
			}

			// Warm brass sconce lamps + angled tournament chalk scoreboards + real Megascans flower planters
			for (float S : { -1.f, 1.f })
			{
				C.Ball(S * 3.18f, CenterY + 1.65f, BoardZ + 0.20f, 0.22f, WarmGlow, false);
				C.SpawnFlag(S * 8.6f, BoardZ + 4.4f, 4.6f, S < 0 ? FColor(250, 204, 21) : FColor(214, 38, 44));

				// Angled scoreboard wing with crisp dynamic chalkboard UTexture2D
				C.Box(S * 4.65f, CenterY - 0.15f, BoardZ + 0.20f, 2.25f, 4.35f, 0.28f, DarkTimber, S * -18.f, 0.f, true);
				UTexture2D* ChalkTex = HqBuildDartChalkboardTexture(S < 0 ? TEXT("PLAYER 1") : TEXT("PLAYER 2"), 301);
				C.SpawnSignQuad(S * 4.58f, CenterY - 0.15f, BoardZ + 0.42f, 1.92f, 3.85f, ChalkTex, S * -18.f, 0.f);

				// Real Megascans botanical planter box (zero pastel sphere blobs!)
				C.SpawnBotanicalPlanter(S * 5.95f, 0.f, BoardZ + 1.35f, 1.9f, 0.72f, 1.05f, (S < 0) ? 13 : 29);
			}
			C.SpawnParklandBackdrop(-36.f, 44.f, 22.f);
		}

		// =========================================================================
		// 5. BULLSEYE — Olympic Sunlit Target Arena + Crisp UTexture2D Point Plaques
		// =========================================================================
		void BuildBullseye(FMiniGameCtx& C)
		{
			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Bronze = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* Concrete = C.ColorMat(FColor(198, 202, 208), false, 0.08f);
			UMaterialInterface* Navy = C.ColorMat(FColor(18, 42, 86), false, 0.08f);
			UMaterialInterface* Steel = C.ColorMat(FColor(64, 74, 90), false, 0.08f);
			UMaterialInterface* Gold = C.ColorMat(FColor(255, 210, 62), true);
			UMaterialInterface* Red = C.ColorMat(FColor(229, 56, 59), false, 0.95f);
			UMaterialInterface* Blue = C.ColorMat(FColor(42, 125, 225), false, 0.95f);
			UMaterialInterface* Slate = C.ColorMat(FColor(48, 58, 76), false, 0.08f);

			auto BuildStand = [&](float X, float Z, float R, const TCHAR* PtsText, const TCHAR* DistText)
			{
				// Sculpted turf target mound + flanking white-sand bunker so zero flat void shows!
				C.SpawnTurfMound(X, Z, R * 1.65f, 2.65f);
				const float GY = C.Hole->HeightAt(X, Z) + 1.45f;
				const float CY = GY + R * 1.08f + 2.2f;
				C.Box(X, GY + 1.45f, Z, R * 1.72f, 2.9f, 2.4f, DarkTimber, 0.f, 0.f, true);
				C.Box(X, GY + 2.96f, Z, R * 1.80f, 0.18f, 2.5f, Bronze, 0.f, 0.f, false);
				C.SpawnVerticalDisc(X, CY, Z + 1.24f, R * 1.00f, White, 44);
				C.SpawnVerticalDisc(X, CY, Z + 1.27f, R * 0.80f, Slate, 44);
				C.SpawnVerticalDisc(X, CY, Z + 1.30f, R * 0.60f, Blue,  44);
				C.SpawnVerticalDisc(X, CY, Z + 1.33f, R * 0.40f, Red,   40);
				C.SpawnVerticalDisc(X, CY, Z + 1.36f, R * 0.20f, Gold,  32);

				// Elevated high-resolution 1024x512 point-value & yardage plaque!
				UTexture2D* PTex = HqBuildSignPlaqueTexture(PtsText, DistText, FColor(12, 42, 76), FColor(6, 22, 44), FColor(250, 206, 62), FColor(255, 250, 232), FColor(250, 206, 62), 1024, 512);
				C.SpawnSignQuad(X, GY + 1.52f, Z + 1.28f, R * 1.52f, 2.35f, PTex, 0.f, 0.f);
			};

			// Olympic 4-tier Bullseye targets: 100 PTS, 50 PTS, 25 PTS, and 10 PTS!
			BuildStand(  0.f, -150.f, 10.6f, TEXT("100 PTS"), TEXT("150m OLYMPIC"));
			BuildStand(-26.f, -110.f,  6.8f, TEXT("50 PTS"),  TEXT("110m BONUS"));
			BuildStand( 26.f, -110.f,  6.8f, TEXT("50 PTS"),  TEXT("110m BONUS"));
			BuildStand(-34.f,  -74.f,  4.8f, TEXT("25 PTS"),  TEXT("74m PRECISION"));
			BuildStand( 34.f,  -74.f,  4.8f, TEXT("25 PTS"),  TEXT("74m PRECISION"));
			// Foreground 10 PTS target mounds flanking the 48m gate (outside center sightline!)
			BuildStand(-22.f,  -48.f,  3.6f, TEXT("10 PTS"),  TEXT("48m WARMUP"));
			BuildStand( 22.f,  -48.f,  3.6f, TEXT("10 PTS"),  TEXT("48m WARMUP"));

			// Curved amphitheater spectator grandstand framing the arena!
			UInstancedStaticMeshComponent* BlueSeatISM = C.MakeISM(C.Cube, Blue, false);
			UInstancedStaticMeshComponent* GoldSeatISM = C.MakeISM(C.Cube, C.ColorMat(FColor(246, 198, 46), false, 0.95f), false);
			UTexture2D* ArenaBanTex = HqBuildSignPlaqueTexture(TEXT("BULLSEYE ARENA"), TEXT("SWINGWORLD OLYMPIC TARGETS"), FColor(12, 38, 76), FColor(8, 22, 48), FColor(250, 206, 62), FColor(255, 252, 240), FColor(250, 206, 62), 1024, 256);

			const int32 ArcSegs = 15;
			const float ArcCenterZ = -104.f;
			const float ArcRadius = 64.f;
			for (int32 s = 0; s < ArcSegs; s++)
			{
				// Sweep from -72 deg (left flank) through 0 (behind 150m target) to +72 deg (right flank)
				const float T = (float)s / (float)(ArcSegs - 1);
				const float AngDeg = FMath::Lerp(-68.f, 68.f, T);
				const float AngRad = FMath::DegreesToRadians(AngDeg);
				const float SX = FMath::Sin(AngRad) * ArcRadius;
				const float SZ = ArcCenterZ - FMath::Cos(AngRad) * ArcRadius;
				const float GY = C.Hole->HeightAt(SX, SZ);
				const FRotator Rot(0.f, -AngDeg, 0.f);

				// Front navy fascia wall + banner every 2nd segment
				C.SpawnMesh(C.Cube, Navy, Hq::ToUnreal(SX, GY + 1.1f, SZ), Rot, FVector(0.8f, 18.8f, 2.2f), true);
				if ((s % 2) == 0)
				{
					const float FX = SX - FMath::Sin(AngRad) * 0.55f;
					const float FZ = SZ + FMath::Cos(AngRad) * 0.55f;
					C.SpawnSignQuad(FX, GY + 1.15f, FZ, 14.5f, 1.85f, ArenaBanTex, -AngDeg, 0.f);
				}

				// 6 stepped concrete spectator tiers + instanced seats + steel canopy roof
				for (int32 r = 0; r < 9; r++)
				{
					const float OutDist = 1.4f + (float)r * 1.65f;
					const float RX = SX + FMath::Sin(AngRad) * OutDist;
					const float RZ = SZ - FMath::Cos(AngRad) * OutDist;
					const float RY = GY + 2.3f + (float)r * 1.05f;
					C.SpawnMesh(C.Cube, Concrete, Hq::ToUnreal(RX, RY, RZ), Rot, FVector(1.70f, 19.2f, 1.0f), true);
					UInstancedStaticMeshComponent* SISM = ((r % 2) == 0) ? BlueSeatISM : GoldSeatISM;
					if (SISM)
					{
						for (int32 k = -4; k <= 4; k++)
						{
							const float Along = (float)k * 1.95f;
							const float KX = RX + FMath::Cos(AngRad) * Along;
							const float KZ = RZ + FMath::Sin(AngRad) * Along;
							SISM->AddInstance(FTransform(Rot, Hq::ToUnreal(KX, RY + 0.62f, KZ), FVector(0.75f, 1.55f, 0.45f)));
						}
					}
				}
				const float RoofX = SX + FMath::Sin(AngRad) * 6.5f;
				const float RoofZ = SZ - FMath::Cos(AngRad) * 6.5f;
				C.SpawnMesh(C.Cube, Steel, Hq::ToUnreal(RoofX, GY + 14.2f, RoofZ), Rot, FVector(15.5f, 16.5f, 0.46f), true);
			}

			// Crisp distance chalk lines & championship flags
			for (float Z : { -50.f, -100.f, -150.f })
			{
				const float GY = C.Hole->HeightAt(0.f, Z);
				C.Box(0.f, GY + 0.03f, Z, 74.f, 0.03f, 0.35f, White, 0.f, 0.f, false);
			}
			for (int32 i = -3; i <= 3; i++)
			{
				if (i == 0) continue;
				C.SpawnFlag((float)i * 14.5f, -64.f, 5.2f, ((i & 1) == 0) ? FColor(42, 125, 225) : FColor(246, 198, 46));
			}
			C.SpawnParklandBackdrop(-235.f, 115.f, 34.f);
		}

		void BuildMiniGolf(FMiniGameCtx& C)
		{
			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Timber = C.SwMat(TEXT("M_Timber"));
			UMaterialInterface* Bronze = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* CreamStucco = C.ColorMat(FColor(248, 240, 222), false, 0.95f);
			UMaterialInterface* RoofRed = C.ColorMat(FColor(186, 62, 42), false, 0.95f);
			UMaterialInterface* WarmGlow = C.ColorMat(FColor(255, 232, 152), true);

			// Stone-trimmed timber bumper rails along the putting green
			for (float S : { -1.f, 1.f })
			{
				C.Box(S * 2.55f, 0.22f, -6.5f, 0.30f, 0.44f, 24.5f, Timber, 0.f, 0.f, true);
				C.Box(S * 2.55f, 0.45f, -6.5f, 0.34f, 0.05f, 24.6f, DarkTimber, 0.f, 0.f, false);
			}
			C.Box(0.f, 0.22f, -18.8f, 5.4f, 0.44f, 0.32f, Timber, 0.f, 0.f, true);

			// Weathered Stone & Timber Masonry Windmill (real Fab/Castles + ModularFantasyCastle masonry + open pass-through arch!)
			const float WZ = -8.6f;
			UStaticMesh* StoneWall = C.LoadMesh(TEXT("/Game/ModularFantasyCastle/Meshes/WallRound2x2.WallRound2x2"));
			UStaticMesh* SlateRoof = C.LoadMesh(TEXT("/Game/Fab/Castles/Medieval_Tower_Roof_Small/SM_F16_Roof_Cone_Slate_r350/StaticMeshes/SM_F16_Roof_Cone_Slate_r350.SM_F16_Roof_Cone_Slate_r350"));
			UMaterialInterface* Stone = C.SwMat(TEXT("M_Rock"));

			// Tapered weathered stone base piers flanking the central ball pass-through tunnel
			for (float S : { -1.f, 1.f })
			{
				C.Box(S * 1.24f, 0.78f, WZ, 1.10f, 1.56f, 2.25f, Stone, 0.f, 0.f, true);
				C.Box(S * 1.78f, 0.78f, WZ, 0.14f, 1.60f, 2.32f, DarkTimber, 0.f, 0.f, true);
			}
			// Warm stone arch lintel over the ball tunnel
			C.Box(0.f, 1.56f, WZ, 3.55f, 0.24f, 2.32f, DarkTimber, 0.f, 0.f, true);
			// Tapered octagonal masonry upper tower (stone + timber half-timbering bands)
			C.CylP(0.f, 2.35f, WZ, 1.48f, 1.55f, Stone, 0.f, 0.f, 0.f, true);
			C.CylP(0.f, 3.45f, WZ, 1.26f, 1.25f, CreamStucco, 0.f, 0.f, 0.f, true);
			C.CylP(0.f, 4.25f, WZ, 1.10f, 0.65f, Stone, 0.f, 0.f, 0.f, true);
			if (StoneWall)
			{
				// Wrap real weathered castle masonry relief around the windmill drum
				for (int32 k = 0; k < 4; k++)
				{
					C.SpawnMesh(StoneWall, nullptr, Hq::ToUnreal(0.f, 1.55f, WZ), FRotator(0.f, (float)k * 90.f, 0.f), FVector(0.46f, 0.46f, 0.56f), true);
				}
			}
			// Timber cornice rings + pitched slate/terracotta roof cap
			C.CylP(0.f, 2.95f, WZ, 1.52f, 0.14f, DarkTimber, 0.f, 0.f, 0.f, false);
			C.CylP(0.f, 4.02f, WZ, 1.24f, 0.14f, DarkTimber, 0.f, 0.f, 0.f, false);
			if (SlateRoof)
			{
				C.SpawnMesh(SlateRoof, nullptr, Hq::ToUnreal(0.f, 4.42f, WZ), FRotator::ZeroRotator, FVector(0.46f, 0.46f, 0.46f), true);
			}
			else
			{
				C.ConeP(0.f, 5.15f, WZ, 1.52f, 1.55f, RoofRed, true);
			}
			C.Ball(0.f, 6.05f, WZ, 0.18f, Bronze, false);

			// Dynamic Rotating Windmill Blades ("windmill_blades") synced live by mgProps!
			{
				USceneComponent* BladesRoot = C.CreateDynRoot(TEXT("windmill_blades"), 0.f, 2.95f, WZ + 1.48f);
				C.SpawnMeshAttached(BladesRoot, C.Cyl, Bronze, FVector(0, 0, 0), FRotator(90.f, 0.f, 0.f), FVector(0.36f, 0.36f, 0.28f));
				for (int32 b = 0; b < 4; b++)
				{
					const float Ang = (float)b * 90.f + 35.f;
					const FRotator R(0.f, 0.f, Ang);
					const FVector ArmOff = R.RotateVector(FVector(-6.f, 0.f, 122.f));
					C.SpawnMeshAttached(BladesRoot, C.Cube, DarkTimber, ArmOff, R, FVector(0.08f, 0.15f, 2.45f));
					const FVector SailOff = R.RotateVector(FVector(-9.f, 28.f, 142.f));
					C.SpawnMeshAttached(BladesRoot, C.Cube, White, SailOff, R, FVector(0.03f, 0.48f, 1.72f), false);
					// Wooden lattice cross-battens on each sail
					for (float ZB : { 86.f, 142.f, 198.f })
					{
						const FVector BatOff = R.RotateVector(FVector(-11.f, 26.f, ZB));
						C.SpawnMeshAttached(BladesRoot, C.Cube, Timber, BatOff, R, FVector(0.04f, 0.50f, 0.05f), false);
					}
				}
			}

			// Crisp 1024x512 Wooden Resort Sign ("MINI-GOLF · HOLE 1 · PAR 2") — 100% unobstructed forward of planters
			C.Box(-2.85f, 1.38f, 1.35f, 2.05f, 0.94f, 0.14f, DarkTimber, 22.f, 0.f, true);
			C.CylP(-2.85f, 0.58f, 1.35f, 0.08f, 1.15f, DarkTimber, 0.f, 0.f, 0.f, true);
			UTexture2D* MgTex = HqBuildSignPlaqueTexture(TEXT("MINI-GOLF"), TEXT("HOLE 1 · PAR 2"), FColor(24, 68, 36), FColor(14, 42, 22), FColor(244, 204, 92), FColor(255, 252, 236), FColor(244, 204, 92), 1024, 512);
			C.SpawnSignQuad(-2.79f, 1.38f, 1.46f, 1.88f, 0.82f, MgTex, 22.f, 0.f);

			// Cup & red championship mini-flag
			C.CylP(0.f, 0.03f, -17.2f, 0.16f, 0.05f, C.ColorMat(FColor(16, 20, 24)), 0.f, 0.f, 0.f, false);
			C.SpawnFlag(0.f, -17.2f, 2.4f, FColor(236, 56, 52));

			// Warm brass garden lanterns + real Megascans flower planters (zero sphere blobs!)
			for (float Z : { -2.4f, -7.2f, -13.0f })
			{
				for (float S : { -1.f, 1.f })
				{
					C.SpawnBotanicalPlanter(S * 4.55f, 0.f, Z, 1.85f, 0.60f, 3.0f, (int32)(Z * 5.f + S * 17.f));
					C.CylP(S * 3.05f, 1.15f, Z, 0.06f, 2.3f, DarkTimber, 0.f, 0.f, 0.f, true);
					C.Ball(S * 3.05f, 2.35f, Z, 0.14f, WarmGlow, false);
				}
			}
			C.SpawnParklandBackdrop(-42.f, 48.f, 24.f);
		}

		// =========================================================================
		// 7. BOSS COLOSSEUM — Sculpted Towering Titan + Live Weak-Zone Sync + Colosseum Banners
		// =========================================================================
		void BuildBossBattle(FMiniGameCtx& C)
		{
			const float BossZ = -94.0f;
			UMaterialInterface* Stone      = C.SwMat(TEXT("M_Rock"));
			UMaterialInterface* Bronze     = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* CyanGlow   = C.ColorMat(FColor(62, 224, 255), true);
			UMaterialInterface* GoldGlow   = C.ColorMat(FColor(255, 206, 52), true);
			UMaterialInterface* FlameGlow  = C.ColorMat(FColor(255, 118, 36), true);

			// Colosseum raised weathered-stone dais with stepped bronze & arcane runic trim
			C.CylP(0.f, 1.35f, BossZ, 20.5f, 2.7f, Stone, 0.f, 0.f, 0.f, true);
			C.CylP(0.f, 2.76f, BossZ, 21.0f, 0.24f, Bronze, 0.f, 0.f, 0.f, false);
			C.CylP(0.f, 2.92f, BossZ, 18.2f, 0.08f, GoldGlow, 0.f, 0.f, 0.f, false);

			// Towering Real Rigged FourEvilDragonsPBR Dragon ("boss") attached to BossRoot for seamless mgProps live sync!
			{
				USceneComponent* BossRoot = C.CreateDynRoot(TEXT("boss"), 0.f, 0.f, BossZ);

				USkeletalMesh* DragonSK = LoadObject<USkeletalMesh>(nullptr, TEXT("/Game/FourEvilDragonsPBR/Meshes/DragonTheUsurper/DragonTheUsurperSK.DragonTheUsurperSK"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!DragonSK)
				{
					DragonSK = LoadObject<USkeletalMesh>(nullptr, TEXT("/Game/FourEvilDragonsPBR/Meshes/DragonTheTerrorBringer/DragonTheTerrorBringerSK.DragonTheTerrorBringerSK"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				}

				if (DragonSK)
				{
					const FBox B = DragonSK->GetImportedBounds().GetBox();
					const double BoxH = FMath::Max(50.0, B.Max.Z - B.Min.Z);
					// Scale dragon to an awe-inspiring ~23m towering silhouette aligned with weak_0 (chest 15.6m) & weak_1/2 (wings ±9.6m, 20.2m)
					const double Sc = (31.0 * 100.0) / BoxH;
					const double BaseZ = -160.0 - B.Min.Z * Sc;

					USkeletalMeshComponent* DragonComp = NewObject<USkeletalMeshComponent>(C.World);
					DragonComp->SetupAttachment(BossRoot);
					DragonComp->SetMobility(EComponentMobility::Movable);
					DragonComp->SetSkeletalMesh(DragonSK);
					if (UMaterialInterface* RedMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/FourEvilDragonsPBR/Materials/DragonTheUsurper/RedMat.RedMat"), nullptr, LOAD_NoWarn | LOAD_Quiet))
					{
						DragonComp->SetMaterial(0, RedMat);
					}
					// Face directly toward the player at Z=0 (-X in Unreal; DragonTheUsurper faces +Y in FBX so Yaw=+90 faces -X)
					DragonComp->SetRelativeLocationAndRotation(FVector(0.0, 0.0, BaseZ), FRotator(0.f, 90.f, 0.f));
					DragonComp->SetRelativeScale3D(FVector(Sc));
					DragonComp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
					DragonComp->SetCastShadow(true);
					DragonComp->RegisterComponent();

					if (UAnimationAsset* Anim = LoadObject<UAnimationAsset>(nullptr, TEXT("/Game/FourEvilDragonsPBR/Animations/DragonTheUsurper/FlyIdleAnim.FlyIdleAnim"), nullptr, LOAD_NoWarn | LOAD_Quiet))
					{
						DragonComp->PlayAnimation(Anim, true);
					}
					else if (UAnimationAsset* IdleAnim = LoadObject<UAnimationAsset>(nullptr, TEXT("/Game/FourEvilDragonsPBR/Animations/DragonTheUsurper/Idle01Anim.Idle01Anim"), nullptr, LOAD_NoWarn | LOAD_Quiet))
					{
						DragonComp->PlayAnimation(IdleAnim, true);
					}
					C.OutParts->Add(DragonComp);
				}

				// Dramatic golden arcane crown halo framing the dragon silhouette against the sky
				C.SpawnVerticalRing(0, 17.5f, -3.5f, 12.8f, 12.0f, 0.35f, GoldGlow, BossRoot, 44);
			}

			// Dynamic Glowing Weak-Zone Target Rings ("weak_0", "weak_1", "weak_2") synced live by mgProps!
			{
				USceneComponent* W0 = C.CreateDynRoot(TEXT("weak_0"),  0.0f, 15.6f, BossZ + 4.4f);
				C.SpawnVerticalRing(0, 0, 0, 3.2f, 2.65f, 0.30f, GoldGlow, W0);
				USceneComponent* W1 = C.CreateDynRoot(TEXT("weak_1"), -9.6f, 20.2f, BossZ + 3.2f);
				C.SpawnVerticalRing(0, 0, 0, 2.25f, 1.78f, 0.26f, CyanGlow, W1);
				USceneComponent* W2 = C.CreateDynRoot(TEXT("weak_2"),  9.6f, 20.2f, BossZ + 3.2f);
				C.SpawnVerticalRing(0, 0, 0, 2.25f, 1.78f, 0.26f, CyanGlow, W2);
			}

			// Monumental Weathered-Stone Colosseum Ring (Fab/Castles + Maridalen Ruins + ModularFantasyCastle arches!)
			UStaticMesh* CurtainWall = C.LoadMesh(TEXT("/Game/Fab/Castles/Medieval_Wall_10m/SM_F16_Curtain_Wall_10m/StaticMeshes/SM_F16_Curtain_Wall_10m.SM_F16_Curtain_Wall_10m"));
			UStaticMesh* RoundTower  = C.LoadMesh(TEXT("/Game/Fab/Castles/Medieval_Tower/SM_F16_Tower_Round_r400/StaticMeshes/SM_F16_Tower_Round_r400.SM_F16_Tower_Round_r400"));
			UStaticMesh* RuinArchA   = C.LoadMesh(TEXT("/Game/Maridalen/Meshes/Ruins/SM_ChuchModule_01.SM_ChuchModule_01"));
			UStaticMesh* RuinArchB   = C.LoadMesh(TEXT("/Game/Maridalen/Meshes/Ruins/SM_ChurchModule_02.SM_ChurchModule_02"));
			UStaticMesh* GateArch    = C.LoadMesh(TEXT("/Game/ModularFantasyCastle/Meshes/WallGate2x2.WallGate2x2"));

			const float ColRadius = 46.f;
			const int32 ColSegs = 11;
			for (int32 i = 0; i < ColSegs; i++)
			{
				const float T = (float)i / (float)(ColSegs - 1);
				const float AngDeg = FMath::Lerp(-78.f, 78.f, T);
				const float AngRad = FMath::DegreesToRadians(AngDeg);
				const float CX = FMath::Sin(AngRad) * ColRadius;
				const float CZ = BossZ - FMath::Cos(AngRad) * ColRadius + 10.f;
				const float GY = C.Hole->HeightAt(CX, CZ);
				const FRotator Rot(0.f, -AngDeg, 0.f);

				if ((i % 2) == 0 && CurtainWall)
				{
					C.SpawnMesh(CurtainWall, nullptr, Hq::ToUnreal(CX, GY - 0.5f, CZ), FRotator(0.f, -AngDeg + 90.f, 0.f), FVector(1.55f, 1.55f, 1.65f), true);
				}
				else if (RuinArchA || RuinArchB)
				{
					UStaticMesh* ArchM = ((i % 4) == 1 && RuinArchA) ? RuinArchA : (RuinArchB ? RuinArchB : RuinArchA);
					C.SpawnMesh(ArchM, nullptr, Hq::ToUnreal(CX, GY - 0.4f, CZ), Rot, FVector(1.45f, 1.45f, 1.55f), true);
				}
				else if (GateArch)
				{
					C.SpawnMesh(GateArch, nullptr, Hq::ToUnreal(CX, GY - 0.4f, CZ), Rot, FVector(3.2f, 3.2f, 3.4f), true);
				}

				// Flanking stone corner towers
				if ((i == 0 || i == 3 || i == 7 || i == 10) && RoundTower)
				{
					C.SpawnMesh(RoundTower, nullptr, Hq::ToUnreal(CX, GY - 0.6f, CZ), Rot, FVector(1.35f, 1.35f, 1.55f), true);
				}
			}

			// Flanking Colosseum Flaming Brazier Pillars + Crisp 1024x512 Arena Banners!
			const float ObZ[3] = { -32.f, -62.f, -90.f };
			for (int32 i = 0; i < 3; i++)
			{
				for (float S : { -1.f, 1.f })
				{
					const float X = S * (22.f + (float)i * 6.5f);
					const float GY = C.Hole->HeightAt(X, ObZ[i]);
					C.CylP(X, GY + 6.8f, ObZ[i], 1.55f, 13.6f, Stone, 0.f, 0.f, 0.f, true);
					C.Box(X, GY + 13.8f, ObZ[i], 3.8f, 0.6f, 3.8f, Bronze, 0.f, 0.f, false);
					C.ConeP(X, GY + 15.6f, ObZ[i], 1.25f, 2.8f, FlameGlow, false);
					if (i == 0)
					{
						UTexture2D* BanTex = HqBuildSignPlaqueTexture(TEXT("BOSS"), TEXT("DRAGON COLOSSEUM"), FColor(72, 16, 20), FColor(38, 8, 12), FColor(246, 202, 74), FColor(255, 246, 218), FColor(246, 202, 74), 1024, 512);
						C.SpawnSignQuad(X, GY + 7.5f, ObZ[i] + 1.68f, 3.6f, 1.85f, BanTex, S * -18.f, 0.f);
					}
				}
			}

			C.SpawnParklandBackdrop(-178.f, 118.f, 38.f);
		}
	}

	void Build(AHqWorld* World, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& OutParts)
	{
		if (!World) return;
		GDynProps.Reset();
		FMiniGameCtx C;
		C.Init(World, Hole, OutParts);

		if (Hole.Course == TEXT("driving-range"))    BuildDrivingRange(C);
		else if (Hole.Course == TEXT("goal-shots"))  BuildGoalShots(C);
		else if (Hole.Course == TEXT("bowling"))     BuildBowling(C);
		else if (Hole.Course == TEXT("dart"))        BuildDart(C);
		else if (Hole.Course == TEXT("bullseye"))    BuildBullseye(C);
		else if (Hole.Course == TEXT("mini-golf"))   BuildMiniGolf(C);
		else if (Hole.Course == TEXT("boss-battle")) BuildBossBattle(C);
	}
}
