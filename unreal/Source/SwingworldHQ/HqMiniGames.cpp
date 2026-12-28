#include "HqMiniGames.h"
#include "HqWorld.h"
#include "HqHole.h"
#include "HqTeeSign.h"

#include "AssetRegistry/AssetRegistryModule.h"
#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "ProceduralMeshComponent.h"
#include "Engine/StaticMesh.h"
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
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* Slate = C.ColorMat(FColor(42, 48, 56), false, 0.08f);
			UMaterialInterface* TurfMat = C.ColorMat(FColor(28, 128, 54), false, 0.30f);

			// Foreground tee-bay dividers & rubber hitting mats framing the player view
			for (int32 bay = -3; bay <= 3; bay++)
			{
				const float BX = (float)bay * 4.6f;
				const float GY = C.Hole->HeightAt(BX, 0.f);
				C.Box(BX, GY + 0.02f, 0.0f, 2.3f, 0.04f, 1.85f, TurfMat, 0.f, 0.f, false);
				C.Box(BX, GY + 0.015f, 0.0f, 2.48f, 0.03f, 2.04f, Slate, 0.f, 0.f, false);
				C.Box(BX + 2.3f, GY + 0.32f, -0.25f, 0.16f, 0.64f, 2.35f, DarkTimber, 0.f, 0.f, true);
				C.Box(BX + 2.3f, GY + 0.66f, -0.25f, 0.22f, 0.06f, 2.42f, Bronze, 0.f, 0.f, false);
			}

			// Championship Driving Range header gantry (high above so it never blocks high ball flights, crisp branding)
			const float HeaderZ = -26.f;
			for (float S : { -1.f, 1.f })
			{
				const float PX = S * 26.f;
				const float PY = C.Hole->HeightAt(PX, HeaderZ);
				C.Box(PX, PY + 3.8f, HeaderZ, 0.65f, 7.6f, 0.65f, DarkTimber, 0.f, 0.f, true);
				C.Box(PX, PY + 7.65f, HeaderZ, 0.85f, 0.20f, 0.85f, Bronze, 0.f, 0.f, false);
				// Side distance pylon signs on left/right range edge
				const FString SideLbl = (S < 0) ? TEXT("DRIVING RANGE") : TEXT("SWINGWORLD HQ");
				C.Box(PX, PY + 2.6f, HeaderZ + 0.35f, 4.4f, 1.7f, 0.18f, DarkTimber, S * -20.f, 0.f, true);
				UTexture2D* SideTex = HqBuildSignPlaqueTexture(SideLbl, TEXT("CHAMPIONSHIP"), FColor(12, 54, 34), FColor(8, 34, 22), FColor(224, 186, 94), FColor(250, 246, 234), FColor(224, 186, 94), 512, 256);
				C.SpawnSignQuad(PX, PY + 2.6f, HeaderZ + 0.48f, 4.1f, 1.48f, SideTex, S * -20.f, 0.f);
			}

			// Crisp dynamic UTexture2D Yardage Boards (50m to 260m) + Championship Flags on Target Greens!
			struct FRangeTarget { float X; float Z; int32 Dist; FColor Col; };
			const FRangeTarget Targets[] = {
				{ -10.f,  -50.f,  50, FColor(224,  58,  52) },
				{  12.f,  -75.f,  75, FColor(246, 178,  36) },
				{ -14.f, -100.f, 100, FColor( 44, 134, 232) },
				{  11.f, -125.f, 125, FColor(232,  64,  58) },
				{  -9.f, -150.f, 150, FColor(248, 194,  42) },
				{  14.f, -175.f, 175, FColor( 48, 146, 238) },
				{ -11.f, -200.f, 200, FColor(228,  56,  52) },
				{   6.f, -230.f, 230, FColor(244, 184,  40) },
				{  -4.f, -260.f, 260, FColor( 54, 156, 240) },
			};
			for (const FRangeTarget& T : Targets)
			{
				const float GY = C.Hole->HeightAt(T.X, T.Z);
				C.SpawnFlag(T.X, T.Z, 4.6f, T.Col);

				// Large crisp readable yardage board next to each target green
				const float ScaleF = 1.0f + FMath::Clamp((-T.Z - 50.f) / 180.f, 0.f, 1.35f);
				const float BW = 4.6f * ScaleF;
				const float BH = 2.25f * ScaleF;
				const float SignX = T.X + ((T.X < 0.f) ? -5.8f : 5.8f);
				const float SY = C.Hole->HeightAt(SignX, T.Z);
				C.Box(SignX - BW * 0.36f, SY + BH * 0.45f, T.Z, 0.24f, BH * 0.95f, 0.24f, DarkTimber, 0.f, 0.f, true);
				C.Box(SignX + BW * 0.36f, SY + BH * 0.45f, T.Z, 0.24f, BH * 0.95f, 0.24f, DarkTimber, 0.f, 0.f, true);
				C.Box(SignX, SY + BH * 0.88f, T.Z, BW + 0.28f, BH + 0.24f, 0.22f, DarkTimber, 0.f, -10.f, true);
				C.Box(SignX, SY + BH * 0.88f, T.Z + 0.04f, BW + 0.14f, BH + 0.12f, 0.18f, Bronze, 0.f, -10.f, false);

				const FString DistStr = FString::Printf(TEXT("%dm"), T.Dist);
				UTexture2D* YTex = HqBuildSignPlaqueTexture(DistStr, TEXT("TARGET"), FColor(12, 58, 36), FColor(8, 36, 22), FColor(232, 194, 96), FColor(255, 252, 240), T.Col, 512, 256);
				C.SpawnSignQuad(SignX, SY + BH * 0.88f, T.Z + 0.16f, BW, BH, YTex, 0.f, -10.f);
			}

			// Boundary yardage markers & white posts along both flanks
			for (float Z = -40.f; Z >= -260.f; Z -= 30.f)
			{
				for (float S : { -1.f, 1.f })
				{
					const float X = S * 44.f;
					const float GY = C.Hole->HeightAt(X, Z);
					C.CylP(X, GY + 1.15f, Z, 0.14f, 2.3f, White, 0.f, 0.f, 0.f, true);
					C.Ball(X, GY + 2.35f, Z, 0.18f, Bronze, false);
				}
			}

			C.SpawnParklandBackdrop(-305.f, 115.f, 34.f);
		}

		// =========================================================================
		// 2. MÅLSKOTT — Sunlit European Football Stadium + Live Goalkeeper & Rings + Crisp LED Scoreboard
		// =========================================================================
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

			// Pitch-side LED advertising fascia boards with crisp dynamic UTexture2D graphics
			const float StandZ = GoalZ - 8.2f;
			C.Box(0.f, 0.60f, StandZ + 2.4f, 44.f, 1.20f, 0.35f, Navy, 0.f, 0.f, true);
			UTexture2D* FasciaTex = HqBuildSignPlaqueTexture(TEXT("SWINGWORLD CUP"), TEXT("GOAL SHOTS ARENA"), FColor(12, 34, 86), FColor(8, 22, 58), FColor(250, 206, 56), FColor(255, 255, 255), FColor(250, 206, 56), 1024, 256);
			for (float Fx : { -11.5f, 0.f, 11.5f })
			{
				C.SpawnSignQuad(Fx, 0.62f, StandZ + 2.60f, 10.6f, 1.04f, FasciaTex, 0.f, 0.f);
			}

			// Tiered European stadium stands with stepped rows + colorful crowd micro-blocks
			for (int32 r = 0; r < 6; r++)
			{
				const float RY = 1.45f + (float)r * 0.78f;
				const float RZ = StandZ + 1.4f - (float)r * 1.15f;
				C.Box(0.f, RY, RZ, 46.f, 0.74f, 1.20f, Concrete, 0.f, 0.f, true);
				C.Box(0.f, RY + 0.44f, RZ + 0.15f, 44.f, 0.28f, 0.56f, (r % 2 == 0) ? BlueSeat : RedSeat, 0.f, 0.f, false);
				// Subtle colorful spectator silhouettes along the rows for authentic stadium life
				for (int32 c = -16; c <= 16; c += 2)
				{
					if (((c + r * 3) & 3) == 0) continue;
					const FColor Shirt = ((c + r) % 3 == 0) ? FColor(246, 208, 56) : (((c + r) % 3 == 1) ? FColor(238, 242, 248) : FColor(224, 62, 58));
					C.Box((float)c * 1.25f + ((r & 1) ? 0.35f : 0.f), RY + 0.72f, RZ + 0.10f, 0.42f, 0.48f, 0.30f, C.ColorMat(Shirt, false, 0.95f), 0.f, 0.f, false);
				}
			}

			// Stadium cantilevered roof canopy + crisp overhead LED Scoreboard ("MÅLSKOTT ARENA")
			C.Box(0.f, 8.6f, StandZ - 3.6f, 48.f, 0.42f, 7.6f, Steel, 0.f, -5.f, true);
			C.Box(0.f, 8.2f, StandZ + 0.2f, 12.6f, 2.6f, 0.40f, Navy, 0.f, 0.f, true);
			UTexture2D* ScoreTex = HqBuildSignPlaqueTexture(TEXT("MÅLSKOTT ARENA"), TEXT("SWINGWORLD CUP  ·  0 - 0"), FColor(10, 24, 62), FColor(6, 14, 38), FColor(250, 208, 62), FColor(255, 248, 224), FColor(84, 220, 255), 1024, 256);
			C.SpawnSignQuad(0.f, 8.2f, StandZ + 0.44f, 12.0f, 2.35f, ScoreTex, 0.f, 0.f);

			// Tall European stadium floodlight towers on both flanks
			for (float S : { -1.f, 1.f })
			{
				const float FX = S * 20.5f;
				const float FZ = StandZ + 1.5f;
				C.CylP(FX, 7.0f, FZ, 0.28f, 14.0f, Steel, 0.f, 0.f, 0.f, true);
				C.Box(FX, 14.2f, FZ + 0.4f, 3.2f, 1.5f, 0.45f, Steel, S * -18.f, -15.f, false);
				C.Box(FX, 14.2f, FZ + 0.65f, 2.8f, 1.15f, 0.12f, C.ColorMat(FColor(255, 250, 232), true), S * -18.f, -15.f, false);
			}

			C.SpawnParklandBackdrop(-42.f, 52.f, 26.f);
		}

		// =========================================================================
		// 3. RESORT BOWLING — Polished Maple Lane + Live 10-Pin Physics + Overhead LED Screen
		// =========================================================================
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
			const float CenterY = 3.15f;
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
			C.Box(0.f, 0.42f, BoardZ + 0.35f, 7.6f, 0.84f, 1.85f, DarkTimber, 0.f, 0.f, true);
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
			UMaterialInterface* Gold = C.ColorMat(FColor(255, 210, 62), true);
			UMaterialInterface* Red = C.ColorMat(FColor(229, 56, 59), false, 0.95f);
			UMaterialInterface* Blue = C.ColorMat(FColor(42, 125, 225), false, 0.95f);
			UMaterialInterface* Slate = C.ColorMat(FColor(48, 58, 76), false, 0.08f);

			auto BuildStand = [&](float X, float Z, float R, const TCHAR* PtsText, const TCHAR* DistText)
			{
				const float GY = C.Hole->HeightAt(X, Z);
				const float CY = GY + R * 1.12f + 1.6f;
				C.Box(X, GY + 1.25f, Z, R * 1.65f, 2.5f, 2.2f, DarkTimber, 0.f, 0.f, true);
				C.Box(X, GY + 2.55f, Z, R * 1.72f, 0.14f, 2.3f, Bronze, 0.f, 0.f, false);
				C.SpawnVerticalDisc(X, CY, Z + 1.16f, R * 1.00f, White, 44);
				C.SpawnVerticalDisc(X, CY, Z + 1.19f, R * 0.80f, Slate, 44);
				C.SpawnVerticalDisc(X, CY, Z + 1.22f, R * 0.60f, Blue,  44);
				C.SpawnVerticalDisc(X, CY, Z + 1.25f, R * 0.40f, Red,   40);
				C.SpawnVerticalDisc(X, CY, Z + 1.28f, R * 0.20f, Gold,  32);

				// Crisp UTexture2D point-value & yardage plaque on the timber pedestal!
				UTexture2D* PTex = HqBuildSignPlaqueTexture(PtsText, DistText, FColor(14, 44, 72), FColor(8, 26, 46), FColor(250, 206, 62), FColor(255, 248, 224), FColor(250, 206, 62), 512, 256);
				C.SpawnSignQuad(X, GY + 1.35f, Z + 1.20f, R * 1.35f, 1.85f, PTex, 0.f, 0.f);
			};

			BuildStand(  0.f, -150.f, 10.2f, TEXT("100 PTS"), TEXT("150m OLYMPIC"));
			BuildStand(-24.f, -108.f,  6.4f, TEXT("50 PTS"),  TEXT("108m BONUS"));
			BuildStand( 24.f, -108.f,  6.4f, TEXT("50 PTS"),  TEXT("108m BONUS"));

			// Crisp distance chalk lines & championship flags
			for (float Z : { -50.f, -100.f, -150.f })
			{
				const float GY = C.Hole->HeightAt(0.f, Z);
				C.Box(0.f, GY + 0.03f, Z, 74.f, 0.03f, 0.35f, White, 0.f, 0.f, false);
			}
			for (int32 i = -3; i <= 3; i++)
			{
				if (i == 0) continue;
				C.SpawnFlag((float)i * 14.5f, -72.f, 5.2f, ((i & 1) == 0) ? FColor(42, 125, 225) : FColor(246, 198, 46));
			}
			C.SpawnParklandBackdrop(-225.f, 92.f, 30.f);
		}

		// =========================================================================
		// 6. MINI-GOLF GARDEN — Sculpted Dutch Windmill + Live Spinning Blades + Crisp Resort Sign
		// =========================================================================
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

			// Sculpted Dutch Windmill with tapered tower, timber cross-bracing, arched doorway & pitched roof!
			const float WZ = -8.6f;
			for (float S : { -1.f, 1.f })
			{
				C.Box(S * 1.18f, 0.72f, WZ, 0.96f, 1.44f, 2.15f, CreamStucco, 0.f, 0.f, true);
				C.Box(S * 1.66f, 0.72f, WZ, 0.12f, 1.48f, 2.22f, DarkTimber, 0.f, 0.f, true);
			}
			C.Box(0.f, 1.85f, WZ, 3.30f, 0.92f, 2.10f, CreamStucco, 0.f, 0.f, true);
			C.Box(0.f, 2.85f, WZ, 2.65f, 1.15f, 1.85f, CreamStucco, 0.f, 0.f, true);
			C.Box(0.f, 3.72f, WZ, 2.10f, 0.65f, 1.55f, CreamStucco, 0.f, 0.f, true);
			// Timber trim bands & pitched terracotta roof cone
			C.Box(0.f, 1.42f, WZ, 3.42f, 0.14f, 2.22f, DarkTimber, 0.f, 0.f, false);
			C.Box(0.f, 2.34f, WZ, 2.80f, 0.14f, 1.96f, DarkTimber, 0.f, 0.f, false);
			C.ConeP(0.f, 4.65f, WZ, 1.62f, 1.45f, RoofRed, true);
			C.Ball(0.f, 5.42f, WZ, 0.16f, Bronze, false);

			// Dynamic Rotating Windmill Blades ("windmill_blades") synced live by mgProps!
			{
				USceneComponent* BladesRoot = C.CreateDynRoot(TEXT("windmill_blades"), 0.f, 2.95f, WZ + 1.02f);
				C.SpawnMeshAttached(BladesRoot, C.Cyl, Bronze, FVector(0, 0, 0), FRotator(90.f, 0.f, 0.f), FVector(0.32f, 0.32f, 0.24f));
				for (int32 b = 0; b < 4; b++)
				{
					const float Ang = (float)b * 90.f + 35.f;
					const FRotator R(0.f, 0.f, Ang);
					const FVector ArmOff = R.RotateVector(FVector(-6.f, 0.f, 118.f));
					C.SpawnMeshAttached(BladesRoot, C.Cube, DarkTimber, ArmOff, R, FVector(0.08f, 0.14f, 2.35f));
					const FVector SailOff = R.RotateVector(FVector(-9.f, 26.f, 138.f));
					C.SpawnMeshAttached(BladesRoot, C.Cube, White, SailOff, R, FVector(0.03f, 0.42f, 1.65f), false);
				}
			}

			// Crisp dynamic UTexture2D Wooden Resort Sign ("MINI-GOLF · HOLE 1 · PAR 2") — placed cleanly forward of planters
			C.Box(-2.85f, 1.38f, 1.35f, 1.95f, 0.88f, 0.14f, DarkTimber, 22.f, 0.f, true);
			C.CylP(-2.85f, 0.58f, 1.35f, 0.08f, 1.15f, DarkTimber, 0.f, 0.f, 0.f, true);
			UTexture2D* MgTex = HqBuildSignPlaqueTexture(TEXT("MINI-GOLF"), TEXT("HOLE 1 · PAR 2"), FColor(28, 72, 40), FColor(16, 46, 26), FColor(238, 198, 94), FColor(255, 250, 232), FColor(238, 198, 94), 512, 256);
			C.SpawnSignQuad(-2.79f, 1.38f, 1.46f, 1.78f, 0.76f, MgTex, 22.f, 0.f);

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
			UMaterialInterface* Obsidian   = C.ColorMat(FColor(26, 30, 44), false, 0.08f);
			UMaterialInterface* ArmorPlate = C.ColorMat(FColor(44, 52, 74), false, 0.08f);
			UMaterialInterface* CyanGlow   = C.ColorMat(FColor(62, 224, 255), true);
			UMaterialInterface* GoldGlow   = C.ColorMat(FColor(255, 206, 52), true);
			UMaterialInterface* FlameGlow  = C.ColorMat(FColor(255, 118, 36), true);

			// Colosseum raised arena dais with stepped bronze trim
			C.Box(0.f, 1.2f, BossZ, 30.f, 2.4f, 22.f, Stone, 0.f, 0.f, true);
			C.Box(0.f, 2.5f, BossZ, 31.f, 0.28f, 23.f, Bronze, 0.f, 0.f, false);

			// Sculpted Multi-Part Towering Titan Colossus ("boss") synced live by mgProps!
			{
				USceneComponent* BossRoot = C.CreateDynRoot(TEXT("boss"), 0.f, 0.f, BossZ);
				// Massive armored legs & knee guards
				for (float S : { -1.f, 1.f })
				{
					C.SpawnMeshAttached(BossRoot, C.Cube, Obsidian,   FVector(0, S * 420.f, 650.f), FRotator::ZeroRotator, FVector(4.6f, 4.2f, 9.5f));
					C.SpawnMeshAttached(BossRoot, C.Cube, Bronze,     FVector(-240.f, S * 420.f, 740.f), FRotator::ZeroRotator, FVector(0.8f, 3.6f, 2.2f));
					// Huge shoulder pauldrons + spiked crests
					C.SpawnMeshAttached(BossRoot, C.Cube, ArmorPlate, FVector(0, S * 960.f, 2020.f), FRotator(0, 0, S * 14.f), FVector(5.8f, 5.4f, 4.4f));
					C.SpawnMeshAttached(BossRoot, C.Cone, Bronze,     FVector(0, S * 1120.f, 2320.f), FRotator(0, 0, S * -18.f), FVector(2.2f, 2.2f, 3.4f));
					// Articulated colossal arms & gauntlets
					C.SpawnMeshAttached(BossRoot, C.Cube, Obsidian,   FVector(-120.f, S * 1180.f, 1460.f), FRotator(0, 0, S * 8.f), FVector(3.8f, 3.4f, 7.6f));
					C.SpawnMeshAttached(BossRoot, C.Cube, Bronze,     FVector(-220.f, S * 1240.f, 1020.f), FRotator::ZeroRotator, FVector(4.4f, 4.0f, 3.2f));
				}
				// Armored torso + bronze chest ribs + glowing arcane reactor core
				C.SpawnMeshAttached(BossRoot, C.Cube, ArmorPlate, FVector(0, 0, 1580.f), FRotator::ZeroRotator, FVector(7.2f, 12.2f, 10.2f));
				C.SpawnMeshAttached(BossRoot, C.Cube, Bronze,     FVector(-380.f, 0, 1780.f), FRotator::ZeroRotator, FVector(0.8f, 10.4f, 1.2f));
				C.SpawnMeshAttached(BossRoot, C.Cube, Bronze,     FVector(-380.f, 0, 1340.f), FRotator::ZeroRotator, FVector(0.8f, 9.2f, 1.2f));
				C.SpawnMeshAttached(BossRoot, C.Sphere, GoldGlow, FVector(-390.f, 0, 1560.f), FRotator::ZeroRotator, FVector(4.6f), false);
				// Crowned colossus helm + glowing cyan visor + horns
				C.SpawnMeshAttached(BossRoot, C.Cube, Obsidian,   FVector(0, 0, 2380.f), FRotator::ZeroRotator, FVector(5.4f, 6.2f, 5.4f));
				C.SpawnMeshAttached(BossRoot, C.Cube, CyanGlow,   FVector(-290.f, 0, 2400.f), FRotator::ZeroRotator, FVector(0.6f, 4.6f, 1.2f), false);
				for (float S : { -1.f, 1.f })
				{
					C.SpawnMeshAttached(BossRoot, C.Cone, Bronze, FVector(0, S * 340.f, 2740.f), FRotator(0, 0, S * -24.f), FVector(1.8f, 1.8f, 4.2f));
				}
				// Floating arcane golden halo behind the Titan's head
				C.SpawnVerticalRing(0, 21.5f, 0, 10.5f, 9.5f, 0.35f, GoldGlow, BossRoot, 40);
			}

			// Dynamic Glowing Weak-Zone Target Rings ("weak_0", "weak_1", "weak_2") synced live by mgProps!
			{
				USceneComponent* W0 = C.CreateDynRoot(TEXT("weak_0"),  0.0f, 15.6f, BossZ + 4.4f);
				C.SpawnVerticalRing(0, 0, 0, 4.6f, 3.8f, 0.35f, GoldGlow, W0);
				USceneComponent* W1 = C.CreateDynRoot(TEXT("weak_1"), -9.6f, 20.2f, BossZ + 3.2f);
				C.SpawnVerticalRing(0, 0, 0, 3.2f, 2.5f, 0.30f, CyanGlow, W1);
				USceneComponent* W2 = C.CreateDynRoot(TEXT("weak_2"),  9.6f, 20.2f, BossZ + 3.2f);
				C.SpawnVerticalRing(0, 0, 0, 3.2f, 2.5f, 0.30f, CyanGlow, W2);
			}

			// Flanking Colosseum Crystal Obelisks with flaming bronze braziers + crisp Arena Banners!
			const float ObZ[3] = { -32.f, -62.f, -92.f };
			for (int32 i = 0; i < 3; i++)
			{
				for (float S : { -1.f, 1.f })
				{
					const float X = S * (22.f + (float)i * 6.5f);
					const float GY = C.Hole->HeightAt(X, ObZ[i]);
					C.CylP(X, GY + 6.8f, ObZ[i], 1.55f, 13.6f, Stone, 0.f, 0.f, 0.f, true);
					C.Box(X, GY + 13.8f, ObZ[i], 3.8f, 0.6f, 3.8f, Bronze, 0.f, 0.f, false);
					C.ConeP(X, GY + 16.0f, ObZ[i], 1.35f, 3.4f, (i == 1) ? FlameGlow : CyanGlow, false);
					if (i == 0)
					{
						UTexture2D* BanTex = HqBuildSignPlaqueTexture(TEXT("BOSS"), TEXT("COLOSSEUM"), FColor(72, 16, 20), FColor(38, 8, 12), FColor(238, 192, 74), FColor(255, 244, 212), FColor(238, 192, 74), 512, 256);
						C.SpawnSignQuad(X, GY + 7.5f, ObZ[i] + 1.68f, 3.2f, 1.65f, BanTex, S * -18.f, 0.f);
					}
				}
			}

			C.SpawnParklandBackdrop(-172.f, 110.f, 38.f);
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
