#include "HqMiniGames.h"
#include "HqWorld.h"
#include "HqHole.h"

#include "Components/StaticMeshComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "ProceduralMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInstanceDynamic.h"

namespace HqMiniGames
{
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

	namespace
	{
		struct FMiniGameCtx
		{
			AHqWorld* World = nullptr;
			const FHqHole* Hole = nullptr;
			TArray<TObjectPtr<UActorComponent>>* OutParts = nullptr;

			UStaticMesh* Cube = nullptr;
			UStaticMesh* Cyl = nullptr;
			UStaticMesh* Sphere = nullptr;
			UStaticMesh* Cone = nullptr;
			UMaterialInterface* VoxelMat = nullptr;
			UMaterialInterface* BasicMat = nullptr;
			UMaterialInterface* GlowMat = nullptr;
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
				C->bAffectDistanceFieldLighting = false;
				C->bReceivesDecals = false;
				C->SetCanEverAffectNavigation(false);
				C->RegisterComponent();
				OutParts->Add(C);
				return C;
			}

			void Box(float GX, float GY, float GZ, float SX, float SY, float SZ, UMaterialInterface* Mat, float YawDeg = 0.f, float PitchDeg = 0.f, bool bShadow = true)
			{
				// Game axes: GX right -> U.Y, GY up -> U.Z, GZ back -> -U.X
				// Scale in U: (SZ_depth, SX_width, SY_height)
				SpawnMesh(Cube, Mat, Hq::ToUnreal(GX, GY, GZ), FRotator(PitchDeg, YawDeg, 0.f), FVector(SZ, SX, SY), bShadow);
			}

			void Cylinder(float GX, float GY, float GZ, float RadiusM, float HeightM, UMaterialInterface* Mat, const FRotator& Rot = FRotator::ZeroRotator, bool bShadow = true)
			{
				const float D = RadiusM * 2.f;
				SpawnMesh(Cyl, Mat, Hq::ToUnreal(GX, GY, GZ), Rot, FVector(D, D, HeightM), bShadow);
			}

			void Ball(float GX, float GY, float GZ, float RadiusM, UMaterialInterface* Mat, bool bShadow = true)
			{
				const float D = RadiusM * 2.f;
				SpawnMesh(Sphere, Mat, Hq::ToUnreal(GX, GY, GZ), FRotator::ZeroRotator, FVector(D, D, D), bShadow);
			}

			void SpawnAsset(const TCHAR* AssetPath, float GX, float GY, float GZ, float TargetH, float YawDeg, float SinkM = 0.15f, bool bShadow = true, UMaterialInterface* OverrideMat = nullptr)
			{
				UStaticMesh* SM = LoadObject<UStaticMesh>(nullptr, AssetPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!SM) return;
				const FBox B = SM->GetBoundingBox();
				const double BoxH = FMath::Max(15.0, B.Max.Z - B.Min.Z);
				const double Sc = (TargetH * 100.0) / BoxH;
				FVector Loc = Hq::ToUnreal(GX, GY - SinkM, GZ);
				Loc.Z += -B.Min.Z * Sc;
				UStaticMeshComponent* C = SpawnMesh(SM, OverrideMat, Loc, FRotator(0.f, YawDeg, 0.f), FVector(Sc), bShadow);
				(void)C;
			}

			void SpawnRing(float CenterX, float CenterY, float CenterZ, float RadiusM, float ThickM, float DepthM, UMaterialInterface* Mat, bool bVertical, int32 Segs = 28)
			{
				const float Step = UE_TWO_PI / (float)Segs;
				const float Chord = 2.f * RadiusM * FMath::Sin(Step * 0.5f) * 1.12f;
				for (int32 i = 0; i < Segs; i++)
				{
					const float A = (i + 0.5f) * Step;
					if (bVertical)
					{
						// Facing +Z (towards camera in game axes)
						const float X = CenterX + FMath::Cos(A) * RadiusM;
						const float Y = CenterY + FMath::Sin(A) * RadiusM;
						const float RollDeg = FMath::RadiansToDegrees(A) + 90.f;
						SpawnMesh(Cube, Mat, Hq::ToUnreal(X, Y, CenterZ), FRotator(0.f, 0.f, RollDeg), FVector(DepthM, Chord, ThickM), false);
					}
					else
					{
						// Flat on ground (XZ plane)
						const float X = CenterX + FMath::Cos(A) * RadiusM;
						const float Z = CenterZ + FMath::Sin(A) * RadiusM;
						const float YawDeg = -FMath::RadiansToDegrees(A);
						SpawnMesh(Cube, Mat, Hq::ToUnreal(X, CenterY, Z), FRotator(0.f, YawDeg, 0.f), FVector(Chord, ThickM, DepthM), false);
					}
				}
			}

			void SpawnFlag(float GX, float GZ, float PoleH, const FColor& ClothColor)
			{
				const float GY = Hole->HeightAt(GX, GZ);
				Cylinder(GX, GY + PoleH * 0.5f, GZ, 0.045f, PoleH, SwMat(TEXT("M_White")), FRotator::ZeroRotator, true);
				Box(GX + 0.65f, GY + PoleH - 0.42f, GZ, 1.3f, 0.80f, 0.04f, ColorMat(ClothColor, false, 0.95f), 8.f, 0.f, true);
				Ball(GX, GY + PoleH + 0.07f, GZ, 0.09f, SwMat(TEXT("M_Bronze")), false);
			}

			void SpawnParklandBackdrop(float DistZ, float HalfSpanX, float CliffScale = 34.f)
			{
				const TCHAR* Cliffs[] = {
					TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"),
					TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"),
				};
				for (int32 i = 0; i < 6; i++)
				{
					const float Frac = ((float)i / 5.f) * 2.f - 1.f;
					const float CX = Frac * HalfSpanX;
					const float CZ = DistZ - FMath::Abs(Frac) * 18.f - (i % 2) * 12.f;
					const float H = CliffScale * (0.85f + 0.35f * FMath::Abs(FMath::Sin(i * 1.4f)));
					SpawnAsset(Cliffs[i % 2], CX, Hole->HeightAt(CX, CZ), CZ, H, i * 37.f - 25.f, 3.5f, false);
				}
			}
		};

		// =========================================================================
		// 1. DRIVING RANGE — Championship Stadium Practice Facility (8 target greens)
		// =========================================================================
		void BuildDrivingRange(FMiniGameCtx& C)
		{
			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Timber = C.SwMat(TEXT("M_Timber"));
			UMaterialInterface* Bronze = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* MatRubber = C.ColorMat(FColor(42, 62, 44), false, 0.30f);
			UMaterialInterface* MatBorder = C.ColorMat(FColor(38, 42, 48), false, 0.08f);
			UMaterialInterface* RoofSlate = C.SwMat(TEXT("M_SlateRoof"));

			// Hitting mat + tee bay dividers (flanking the player without blocking sightline!)
			C.Box(0.f, 0.025f, 0.f, 2.2f, 0.05f, 2.0f, MatBorder, 0.f, 0.f, false);
			C.Box(0.f, 0.045f, 0.f, 1.95f, 0.04f, 1.75f, MatRubber, 0.f, 0.f, false);
			// Golf ball pyramid tray on right side of hitting mat
			C.Box(1.55f, 0.08f, -0.35f, 0.52f, 0.14f, 0.52f, DarkTimber, 0.f, 0.f, true);
			for (int32 bx = -1; bx <= 1; bx++)
				for (int32 bz = -1; bz <= 1; bz++)
					C.Ball(1.55f + bx * 0.11f, 0.20f, -0.35f + bz * 0.11f, 0.055f, White, false);
			C.Ball(1.55f, 0.30f, -0.35f, 0.055f, White, false);

			// Covered championship range bays flanking left & right (X = +-4.5m..+-26m, Z = +1.5m..+6.5m)
			for (int32 bay = -4; bay <= 4; bay++)
			{
				const float BX = bay * 4.8f;
				if (bay != 0)
				{
					// Adjacent hitting mat
					C.Box(BX, 0.03f, 0.f, 1.95f, 0.05f, 1.75f, MatRubber, 0.f, 0.f, false);
				}
				// Low white-and-timber bay divider
				const float DivX = BX - 2.4f;
				if (FMath::Abs(DivX) > 2.0f)
				{
					C.Box(DivX, 0.42f, 0.8f, 0.12f, 0.84f, 3.6f, White, 0.f, 0.f, true);
					C.Box(DivX, 0.86f, 0.8f, 0.16f, 0.08f, 3.68f, DarkTimber, 0.f, 0.f, true);
				}
				// Timber pergola upright posts behind the tee line (Z = +4.2m)
				C.Box(BX - 2.4f, 2.3f, 4.4f, 0.26f, 4.6f, 0.26f, DarkTimber, 0.f, 0.f, true);
			}
			// Overhead pitched pergola canopy behind the tee (Z = +4.4m, well clear of camera & loft!)
			C.Box(0.f, 4.7f, 4.4f, 42.f, 0.28f, 5.2f, RoofSlate, 0.f, -6.f, true);
			C.Box(0.f, 4.52f, 1.9f, 42.2f, 0.22f, 0.22f, Timber, 0.f, 0.f, true);

			// All 8 exact championship target greens (50m .. 260m) with crisp color-coded flags & yardage boards!
			struct FRangeTarget { float Dist; float X; float Z; float R; FColor Col; };
			const FRangeTarget Targets[] = {
				{  50.f, -10.f,  -50.f,  6.2f, FColor(239,  68,  68) },
				{  80.f,  12.f,  -80.f,  6.8f, FColor(249, 115,  22) },
				{ 100.f, -14.f, -100.f,  7.4f, FColor(250, 204,  21) },
				{ 125.f,  11.f, -125.f,  8.0f, FColor( 34, 197,  94) },
				{ 150.f,  -9.f, -150.f,  8.6f, FColor( 56, 189, 248) },
				{ 180.f,  14.f, -180.f,  9.2f, FColor(168,  85, 247) },
				{ 220.f, -11.f, -220.f,  9.8f, FColor(244,  63,  94) },
				{ 260.f,   6.f, -260.f, 10.6f, FColor(248, 250, 252) },
			};
			for (const FRangeTarget& T : Targets)
			{
				const float GY = C.Hole->HeightAt(T.X, T.Z);
				// Crisp white target ring outlining the sculpted green
				C.SpawnRing(T.X, GY + 0.08f, T.Z, T.R * 0.96f, 0.32f, 0.08f, White, false, 32);
				C.SpawnRing(T.X, GY + 0.10f, T.Z, T.R * 0.48f, 0.24f, 0.08f, C.ColorMat(T.Col, false, 0.95f), false, 24);
				// Tall championship pin flag
				C.SpawnFlag(T.X, T.Z, 6.2f + T.Dist * 0.016f, T.Col);
				// Angled distance marker board beside the green
				const float BoardX = T.X + (T.X < 0 ? -T.R - 2.4f : T.R + 2.4f);
				const float BoardY = C.Hole->HeightAt(BoardX, T.Z + 2.f);
				C.Box(BoardX, BoardY + 1.25f, T.Z + 2.f, 3.6f, 2.0f, 0.24f, DarkTimber, 0.f, -14.f, true);
				C.Box(BoardX, BoardY + 1.28f, T.Z + 2.14f, 3.15f, 1.55f, 0.06f, C.ColorMat(T.Col, false, 0.95f), 0.f, -14.f, false);
			}

			// Championship distance lane markers down both range flanks (50, 100, 150, 200, 250m)
			for (int32 m = 50; m <= 250; m += 50)
			{
				for (float Side : { -42.f, 42.f })
				{
					const float Y = C.Hole->HeightAt(Side, -(float)m);
					C.Cylinder(Side, Y + 1.6f, -(float)m, 0.14f, 3.2f, White, FRotator::ZeroRotator, true);
					C.Ball(Side, Y + 3.35f, -(float)m, 0.26f, Bronze, false);
				}
			}

			// Dramatic Megascans granite mountain ridge behind the 260m range
			C.SpawnParklandBackdrop(-315.f, 165.f, 52.f);
		}

		// =========================================================================
		// 2. GOAL SHOTS (MÅLSKOTT) — Sunlit European Championship Football Stadium
		// =========================================================================
		void BuildGoalShots(FMiniGameCtx& C)
		{
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* NetMat = C.ColorMat(FColor(235, 242, 250), false, 0.95f);
			UMaterialInterface* Concrete = C.ColorMat(FColor(168, 174, 182), false, 0.08f);
			UMaterialInterface* StandDark = C.ColorMat(FColor(54, 62, 74), false, 0.08f);
			UMaterialInterface* RedBanner = C.ColorMat(FColor(214, 42, 48), false, 0.95f);
			UMaterialInterface* BlueBanner = C.ColorMat(FColor(28, 96, 206), false, 0.95f);
			UMaterialInterface* GoldGlow = C.ColorMat(FColor(255, 212, 64), true);
			UMaterialInterface* RedGlow = C.ColorMat(FColor(255, 76, 68), true);
			UMaterialInterface* FloodGlow = C.ColorMat(FColor(255, 250, 232), true);

			constexpr float GoalZ = -14.f;
			constexpr float HalfW = 3.75f;
			constexpr float GoalH = 2.55f;

			// Crisp white pitch lines (goal line, 6-yard box, 18-yard penalty box, penalty spot)
			C.Box(0.f, 0.03f, GoalZ, 44.f, 0.04f, 0.16f, White, 0.f, 0.f, false);
			C.Box(0.f, 0.03f, GoalZ + 4.5f, 11.f, 0.04f, 0.14f, White, 0.f, 0.f, false);
			C.Box(-5.5f, 0.03f, GoalZ + 2.25f, 0.14f, 0.04f, 4.5f, White, 0.f, 0.f, false);
			C.Box( 5.5f, 0.03f, GoalZ + 2.25f, 0.14f, 0.04f, 4.5f, White, 0.f, 0.f, false);
			C.Box(0.f, 0.03f, GoalZ + 12.5f, 20.f, 0.04f, 0.14f, White, 0.f, 0.f, false);
			C.Box(-10.f, 0.03f, GoalZ + 6.25f, 0.14f, 0.04f, 12.5f, White, 0.f, 0.f, false);
			C.Box( 10.f, 0.03f, GoalZ + 6.25f, 0.14f, 0.04f, 12.5f, White, 0.f, 0.f, false);
			C.Cylinder(0.f, 0.03f, 0.f, 0.16f, 0.04f, White, FRotator::ZeroRotator, false);

			// Authentic 3D championship goalpost + crossbar + back stanchions + net lattice
			for (float S : { -1.f, 1.f })
			{
				C.Cylinder(S * HalfW, GoalH * 0.5f, GoalZ, 0.085f, GoalH, White, FRotator::ZeroRotator, true);
				C.Cylinder(S * HalfW, GoalH * 0.5f, GoalZ - 1.55f, 0.04f, GoalH, White, FRotator::ZeroRotator, true);
				C.Box(S * HalfW, GoalH - 0.04f, GoalZ - 0.78f, 0.07f, 0.07f, 1.55f, White, 0.f, 0.f, true);
				C.Box(S * HalfW, 0.04f, GoalZ - 0.78f, 0.07f, 0.07f, 1.55f, White, 0.f, 0.f, false);
			}
			C.Box(0.f, GoalH, GoalZ, HalfW * 2.f + 0.18f, 0.15f, 0.15f, White, 0.f, 0.f, true);
			C.Box(0.f, GoalH - 0.04f, GoalZ - 1.55f, HalfW * 2.f, 0.06f, 0.06f, White, 0.f, 0.f, false);
			// Crisp vertical & horizontal goal net strands
			for (int32 nx = -8; nx <= 8; nx++)
			{
				const float X = (nx / 8.f) * HalfW;
				C.Box(X, GoalH * 0.5f, GoalZ - 1.55f, 0.025f, GoalH, 0.025f, NetMat, 0.f, 0.f, false);
				C.Box(X, GoalH - 0.03f, GoalZ - 0.78f, 0.022f, 0.022f, 1.55f, NetMat, 0.f, 0.f, false);
			}
			for (int32 ny = 1; ny <= 6; ny++)
			{
				const float Y = (ny / 7.f) * GoalH;
				C.Box(0.f, Y, GoalZ - 1.55f, HalfW * 2.f, 0.024f, 0.024f, NetMat, 0.f, 0.f, false);
				C.Box(-HalfW, Y, GoalZ - 0.78f, 0.024f, 0.024f, 1.55f, NetMat, 0.f, 0.f, false);
				C.Box( HalfW, Y, GoalZ - 0.78f, 0.024f, 0.024f, 1.55f, NetMat, 0.f, 0.f, false);
			}

			// Glowing top-corner target rings inside the goal (signature Målskott targets!)
			C.SpawnRing(-2.55f, 1.85f, GoalZ - 0.12f, 0.52f, 0.09f, 0.06f, GoldGlow, true, 24);
			C.SpawnRing( 2.55f, 1.85f, GoalZ - 0.12f, 0.52f, 0.09f, 0.06f, GoldGlow, true, 24);
			C.SpawnRing( 0.00f, 1.25f, GoalZ - 0.12f, 0.62f, 0.09f, 0.06f, RedGlow,  true, 24);

			// Corner flags
			C.SpawnFlag(-21.f, GoalZ, 1.75f, FColor(239, 68, 68));
			C.SpawnFlag( 21.f, GoalZ, 1.75f, FColor(239, 68, 68));

			// Perimeter LED advertising boards behind goal & flanks
			C.Box(0.f, 0.55f, GoalZ - 5.2f, 38.f, 1.1f, 0.25f, BlueBanner, 0.f, 0.f, true);
			C.Box(-11.f, 0.57f, GoalZ - 5.05f, 9.5f, 0.75f, 0.05f, RedBanner, 0.f, 0.f, false);
			C.Box( 11.f, 0.57f, GoalZ - 5.05f, 9.5f, 0.75f, 0.05f, RedBanner, 0.f, 0.f, false);

			// Tiered sunlit stadium grandstands behind the goal & flanking left/right!
			for (int32 tier = 0; tier < 6; tier++)
			{
				const float TZ = GoalZ - 8.5f - tier * 1.65f;
				const float TY = 1.2f + tier * 1.05f;
				C.Box(0.f, TY, TZ, 46.f, 1.05f, 1.75f, (tier % 2 == 0) ? Concrete : StandDark, 0.f, 0.f, true);
				// Colorful stadium seating strip
				C.Box(0.f, TY + 0.56f, TZ + 0.35f, 44.f, 0.28f, 0.55f, (tier % 2 == 0) ? BlueBanner : RedBanner, 0.f, 0.f, false);
				// Side stands
				for (float S : { -1.f, 1.f })
				{
					const float SX = S * (24.f + tier * 1.55f);
					C.Box(SX, TY, -4.f, 1.65f, 1.05f, 34.f, (tier % 2 == 0) ? Concrete : StandDark, 0.f, 0.f, true);
					C.Box(SX - S * 0.35f, TY + 0.56f, -4.f, 0.52f, 0.28f, 32.f, (tier % 2 == 0) ? RedBanner : BlueBanner, 0.f, 0.f, false);
				}
			}
			// Stadium canopy roof behind the goal
			C.Box(0.f, 11.4f, GoalZ - 14.5f, 48.f, 0.45f, 11.5f, White, 0.f, -8.f, true);

			// Round 3 Stadium Depth: vertical structural stand ribs, gold fascia & in-frame floodlight towers
			for (int32 rib = -4; rib <= 4; rib++)
			{
				C.Box(rib * 5.2f, 6.2f, GoalZ - 14.5f, 0.36f, 10.5f, 0.42f, Concrete, 0.f, 0.f, true);
			}
			C.Box(0.f, 11.1f, GoalZ - 8.7f, 48.2f, 0.35f, 0.32f, GoldGlow, 0.f, 0.f, false);
			for (float SX : { -16.5f, 16.5f })
			{
				C.Cylinder(SX, 7.2f, GoalZ - 11.5f, 0.24f, 14.4f, Concrete, FRotator::ZeroRotator, true);
				C.Box(SX, 14.4f, GoalZ - 11.5f, 3.6f, 1.7f, 0.45f, StandDark, SX < 0 ? 18.f : -18.f, 14.f, true);
				C.Box(SX, 14.4f, GoalZ - 11.2f, 3.2f, 1.3f, 0.12f, FloodGlow, SX < 0 ? 18.f : -18.f, 14.f, false);
			}

			// 4 Towering stadium floodlight pylons
			for (float SX : { -25.f, 25.f })
			{
				for (float SZ : { GoalZ - 10.f, 8.f })
				{
					C.Cylinder(SX, 9.5f, SZ, 0.32f, 19.f, Concrete, FRotator::ZeroRotator, true);
					C.Box(SX, 19.2f, SZ, 4.2f, 2.2f, 0.5f, StandDark, SX < 0 ? 25.f : -25.f, 18.f, true);
					C.Box(SX, 19.2f, SZ + 0.28f, 3.8f, 1.8f, 0.12f, FloodGlow, SX < 0 ? 25.f : -25.f, 18.f, false);
				}
			}
		}

		// =========================================================================
		// 3. BOWLING — Sunlit Boutique Resort Bowling Pavilion
		// =========================================================================
		void BuildBowling(FMiniGameCtx& C)
		{
			UMaterialInterface* LaneWood = C.ColorMat(FColor(214, 168, 104), false, 0.55f);
			UMaterialInterface* LanePlank = C.ColorMat(FColor(198, 150, 88), false, 0.55f);
			UMaterialInterface* Gutter = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Timber = C.SwMat(TEXT("M_Timber"));
			UMaterialInterface* Bronze = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* Crimson = C.ColorMat(FColor(216, 36, 44), false, 0.95f);
			UMaterialInterface* WarmGlow = C.ColorMat(FColor(255, 224, 138), true);
			UMaterialInterface* Stone = C.SwMat(TEXT("M_Rock"));

			constexpr float HalfW = 2.65f;
			constexpr float PinHeadZ = -17.4f;
			constexpr float RowStep = 0.66f;
			constexpr float ColStep = 0.82f;

			// Polished honey-maple bowling lane deck + subtle plank lanes
			C.Box(0.f, 0.08f, -5.0f, HalfW * 2.f, 0.16f, 32.f, LaneWood, 0.f, 0.f, true);
			for (int32 p = -2; p <= 2; p++)
			{
				C.Box(p * 1.02f, 0.165f, -5.0f, 0.24f, 0.015f, 31.8f, LanePlank, 0.f, 0.f, false);
			}
			// Foul line + inlaid directional approach arrows
			C.Box(0.f, 0.175f, 3.2f, HalfW * 2.f, 0.02f, 0.14f, Crimson, 0.f, 0.f, false);
			for (int32 a = -2; a <= 2; a++)
			{
				C.Box(a * 0.72f, 0.175f, -2.5f - FMath::Abs(a) * 0.55f, 0.14f, 0.02f, 0.55f, Gutter, 0.f, 0.f, false);
			}

			// Dark walnut gutters & raised resort curbing
			for (float S : { -1.f, 1.f })
			{
				C.Box(S * (HalfW + 0.36f), 0.02f, -5.0f, 0.62f, 0.12f, 32.f, Gutter, 0.f, 0.f, true);
				C.Box(S * (HalfW + 0.92f), 0.18f, -5.0f, 0.52f, 0.36f, 32.4f, Timber, 0.f, 0.f, true);
				C.Box(S * (HalfW + 0.72f), 0.38f, -5.0f, 0.12f, 0.06f, 32.4f, Bronze, 0.f, 0.f, false);
			}

			// 10 Sculpted 3D White Bowling Pins with twin crimson neck bands!
			for (int32 row = 0; row < 4; row++)
			{
				const float PZ = PinHeadZ - row * RowStep;
				for (int32 col = 0; col <= row; col++)
				{
					const float PX = ((float)col - (float)row * 0.5f) * ColStep;
					// Pin belly, waist, neck, twin crimson stripes, and rounded head
					C.Ball(PX, 0.34f, PZ, 0.19f, White, true);
					C.Cylinder(PX, 0.44f, PZ, 0.14f, 0.46f, White, FRotator::ZeroRotator, true);
					C.Cylinder(PX, 0.66f, PZ, 0.09f, 0.055f, Crimson, FRotator::ZeroRotator, false);
					C.Cylinder(PX, 0.75f, PZ, 0.085f, 0.055f, Crimson, FRotator::ZeroRotator, false);
					C.Ball(PX, 0.88f, PZ, 0.115f, White, true);
				}
			}

			// Architectural Timber & Bronze Pin-Deck Pavilion Arch + Backstop
			C.Box(0.f, 1.85f, PinHeadZ - 3.6f, HalfW * 2.f + 3.2f, 3.7f, 0.55f, Gutter, 0.f, 0.f, true);
			C.Box(0.f, 2.35f, PinHeadZ - 3.28f, HalfW * 2.f + 1.4f, 1.55f, 0.12f, WarmGlow, 0.f, 0.f, false);
			for (float S : { -1.f, 1.f })
			{
				C.Box(S * (HalfW + 1.45f), 2.55f, PinHeadZ + 0.6f, 0.46f, 5.1f, 0.46f, Gutter, 0.f, 0.f, true);
				C.Box(S * (HalfW + 1.45f), 2.55f, PinHeadZ - 3.4f, 0.46f, 5.1f, 0.46f, Gutter, 0.f, 0.f, true);
			}
			C.Box(0.f, 5.15f, PinHeadZ - 1.4f, HalfW * 2.f + 4.4f, 0.42f, 5.2f, Timber, 0.f, -4.f, true);
			C.Box(0.f, 4.78f, PinHeadZ + 0.85f, HalfW * 2.f + 2.8f, 0.35f, 0.22f, Bronze, 0.f, 0.f, true);
			// Warm overhead pin-deck lamps
			for (float LX : { -1.6f, 0.f, 1.6f })
			{
				C.Ball(LX, 4.55f, PinHeadZ + 0.4f, 0.22f, WarmGlow, false);
			}

			// Flanking sunlit resort stone planters + benches + warm lantern posts
			for (int32 i = 0; i < 4; i++)
			{
				const float FZ = 2.f - i * 6.0f;
				for (float S : { -1.f, 1.f })
				{
					C.Box(S * 5.8f, 0.45f, FZ, 1.5f, 0.9f, 2.6f, Stone, 0.f, 0.f, true);
					C.Box(S * 5.8f, 1.0f, FZ, 1.2f, 0.35f, 2.2f, C.ColorMat(FColor(52, 92, 46), false, 0.30f), 0.f, 0.f, false);
					C.Cylinder(S * 5.8f, 1.95f, FZ + 1.5f, 0.08f, 2.9f, Gutter, FRotator::ZeroRotator, true);
					C.Ball(S * 5.8f, 3.50f, FZ + 1.5f, 0.22f, WarmGlow, false);
				}
			}
			// Round 3 Resort Pergola: warm timber overhead arches & blooming flowers in planters
			const FColor BowlFlowers[] = { FColor(246, 102, 134), FColor(255, 206, 62), FColor(168, 118, 242), FColor(255, 138, 64) };
			for (int32 pi = 0; pi < 3; pi++)
			{
				const float PZ = -1.5f - pi * 6.0f;
				for (float S : { -1.f, 1.f })
				{
					C.Box(S * 4.55f, 2.75f, PZ, 0.28f, 5.5f, 0.28f, Timber, 0.f, 0.f, true);
					C.Ball(S * 5.8f, 1.32f, PZ + 0.5f, 0.34f, C.ColorMat(BowlFlowers[pi % 4], false, 0.95f), false);
					C.Ball(S * 5.8f, 1.28f, PZ - 0.5f, 0.30f, C.ColorMat(BowlFlowers[(pi + 2) % 4], false, 0.95f), false);
				}
				C.Box(0.f, 5.55f, PZ, 9.8f, 0.32f, 0.34f, Timber, 0.f, 0.f, true);
				C.Box(0.f, 5.32f, PZ, 9.2f, 0.14f, 0.16f, Bronze, 0.f, 0.f, false);
			}
			C.SpawnParklandBackdrop(-46.f, 48.f, 24.f);
		}

		// =========================================================================
		// 4. DART — Championship Sunlit Outdoor Dartboard Arena
		// =========================================================================
		void BuildDart(FMiniGameCtx& C)
		{
			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Timber = C.SwMat(TEXT("M_Timber"));
			UMaterialInterface* Bronze = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* Obsidian = C.ColorMat(FColor(24, 26, 30), false, 0.08f);
			UMaterialInterface* Ivory = C.ColorMat(FColor(238, 228, 202), false, 0.95f);
			UMaterialInterface* Crimson = C.ColorMat(FColor(214, 38, 44), false, 0.95f);
			UMaterialInterface* Emerald = C.ColorMat(FColor(34, 146, 68), false, 0.95f);
			UMaterialInterface* BullGlow = C.ColorMat(FColor(246, 52, 52), true);
			UMaterialInterface* WarmGlow = C.ColorMat(FColor(255, 226, 142), true);

			constexpr float BoardZ = 0.f;
			constexpr float CenterY = 3.68f;
			constexpr float BoardR = 2.25f;

			// Grand architectural dark-timber & bronze championship stage behind the dartboard
			C.Box(0.f, 0.35f, BoardZ - 0.5f, 9.6f, 0.70f, 3.6f, Timber, 0.f, 0.f, true);
			C.Box(0.f, CenterY, BoardZ - 0.42f, 6.8f, 6.4f, 0.48f, DarkTimber, 0.f, 0.f, true);
			C.Box(0.f, CenterY + 3.25f, BoardZ - 0.35f, 7.4f, 0.38f, 0.85f, Bronze, 0.f, 0.f, true);

			// Catch ring backing disc (obsidian)
			C.Cylinder(0.f, CenterY, BoardZ - 0.14f, BoardR * 1.24f, 0.18f, Obsidian, FRotator(90.f, 0.f, 0.f), true);

			// 20 Exact ProceduralMesh pie-slice championship dartboard wedges (zero overlapping rectangles!)
			auto BuildAnnulusBatch = [&](UMaterialInterface* Mat, TFunctionRef<void(TArray<FVector>&, TArray<int32>&, TArray<FVector>&)> Fill)
			{
				UProceduralMeshComponent* PM = NewObject<UProceduralMeshComponent>(C.World);
				PM->SetupAttachment(C.World->GetRootComponent());
				PM->SetMobility(EComponentMobility::Static);
				PM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				PM->SetCastShadow(false);
				TArray<FVector> V, N;
				TArray<int32> T;
				TArray<FVector2D> UV;
				Fill(V, T, N);
				UV.Init(FVector2D(0.5f, 0.5f), V.Num());
				PM->CreateMeshSection(0, V, T, N, UV, TArray<FColor>(), TArray<FProcMeshTangent>(), false);
				if (Mat) PM->SetMaterial(0, Mat);
				PM->RegisterComponent();
				C.OutParts->Add(PM);
			};
			auto AddPieSector = [&](TArray<FVector>& V, TArray<int32>& T, TArray<FVector>& N, float A0, float A1, float RIn, float ROut, float ZOff)
			{
				const int32 Base = V.Num();
				const FVector P0 = Hq::ToUnreal(FMath::Cos(A0) * RIn,  CenterY + FMath::Sin(A0) * RIn,  BoardZ + ZOff);
				const FVector P1 = Hq::ToUnreal(FMath::Cos(A1) * RIn,  CenterY + FMath::Sin(A1) * RIn,  BoardZ + ZOff);
				const FVector P2 = Hq::ToUnreal(FMath::Cos(A1) * ROut, CenterY + FMath::Sin(A1) * ROut, BoardZ + ZOff);
				const FVector P3 = Hq::ToUnreal(FMath::Cos(A0) * ROut, CenterY + FMath::Sin(A0) * ROut, BoardZ + ZOff);
				V.Add(P0); V.Add(P1); V.Add(P2); V.Add(P3);
				for (int32 k = 0; k < 4; k++) N.Add(FVector(-1.f, 0.f, 0.f));
				T.Add(Base); T.Add(Base + 2); T.Add(Base + 1);
				T.Add(Base); T.Add(Base + 3); T.Add(Base + 2);
				T.Add(Base); T.Add(Base + 1); T.Add(Base + 2);
				T.Add(Base); T.Add(Base + 2); T.Add(Base + 3);
			};
			constexpr int32 Wedges = 20;
			const float Step = UE_TWO_PI / (float)Wedges;
			BuildAnnulusBatch(Obsidian, [&](auto& V, auto& T, auto& N) {
				for (int32 i = 0; i < Wedges; i += 2) {
					AddPieSector(V, T, N, i * Step, (i + 1) * Step, BoardR * 0.12f, BoardR * 0.56f, 0.00f);
					AddPieSector(V, T, N, i * Step, (i + 1) * Step, BoardR * 0.64f, BoardR * 0.92f, 0.00f);
				}
			});
			BuildAnnulusBatch(Ivory, [&](auto& V, auto& T, auto& N) {
				for (int32 i = 1; i < Wedges; i += 2) {
					AddPieSector(V, T, N, i * Step, (i + 1) * Step, BoardR * 0.12f, BoardR * 0.56f, 0.00f);
					AddPieSector(V, T, N, i * Step, (i + 1) * Step, BoardR * 0.64f, BoardR * 0.92f, 0.00f);
				}
			});
			BuildAnnulusBatch(Crimson, [&](auto& V, auto& T, auto& N) {
				for (int32 i = 0; i < Wedges; i += 2) {
					AddPieSector(V, T, N, i * Step, (i + 1) * Step, BoardR * 0.56f, BoardR * 0.64f, 0.01f);
					AddPieSector(V, T, N, i * Step, (i + 1) * Step, BoardR * 0.92f, BoardR * 1.00f, 0.01f);
				}
			});
			BuildAnnulusBatch(Emerald, [&](auto& V, auto& T, auto& N) {
				for (int32 i = 1; i < Wedges; i += 2) {
					AddPieSector(V, T, N, i * Step, (i + 1) * Step, BoardR * 0.56f, BoardR * 0.64f, 0.01f);
					AddPieSector(V, T, N, i * Step, (i + 1) * Step, BoardR * 0.92f, BoardR * 1.00f, 0.01f);
				}
			});
			// 10 Clean full-diameter bronze spider wires crossing the center
			for (int32 i = 0; i < 10; i++)
			{
				const float AW = i * Step;
				C.SpawnMesh(C.Cube, Bronze, Hq::ToUnreal(0.f, CenterY, BoardZ + 0.03f), FRotator(0.f, 0.f, FMath::RadiansToDegrees(AW)), FVector(0.025f, BoardR * 2.0f, 0.024f), false);
			}
			// Concentric brushed-bronze wire rings + outer bull (emerald) + glowing inner bull (crimson)
			C.SpawnRing(0.f, CenterY, BoardZ + 0.025f, BoardR * 1.00f, 0.038f, 0.03f, Bronze, true, 40);
			C.SpawnRing(0.f, CenterY, BoardZ + 0.025f, BoardR * 0.92f, 0.032f, 0.03f, Bronze, true, 40);
			C.SpawnRing(0.f, CenterY, BoardZ + 0.025f, BoardR * 0.64f, 0.032f, 0.03f, Bronze, true, 36);
			C.SpawnRing(0.f, CenterY, BoardZ + 0.025f, BoardR * 0.56f, 0.032f, 0.03f, Bronze, true, 36);
			C.Cylinder(0.f, CenterY, BoardZ + 0.01f, BoardR * 0.12f, 0.06f, Emerald, FRotator(90.f, 0.f, 0.f), false);
			C.Cylinder(0.f, CenterY, BoardZ + 0.025f, BoardR * 0.055f, 0.07f, BullGlow, FRotator(90.f, 0.f, 0.f), false);

			// Warm tournament sconce lamps & fluttering championship pennants flanking the board!
			for (float S : { -1.f, 1.f })
			{
				C.Box(S * 3.15f, CenterY + 1.4f, BoardZ + 0.18f, 0.25f, 0.18f, 0.65f, Bronze, 0.f, 0.f, true);
				C.Ball(S * 3.15f, CenterY + 1.25f, BoardZ + 0.42f, 0.22f, WarmGlow, false);
				C.SpawnFlag(S * 6.2f, BoardZ + 1.5f, 5.4f, S < 0 ? FColor(214, 38, 44) : FColor(250, 204, 21));
				C.SpawnFlag(S * 9.5f, BoardZ + 5.0f, 4.6f, S < 0 ? FColor(250, 204, 21) : FColor(214, 38, 44));
			}
			// Round 3 Dart Pavilion: angled scoreboard side wings, pitched canopy & flower planters
			UMaterialInterface* SlateRoof = C.SwMat(TEXT("M_SlateRoof"));
			UMaterialInterface* Stone = C.SwMat(TEXT("M_Rock"));
			C.Box(0.f, CenterY + 3.72f, BoardZ - 0.35f, 8.6f, 0.36f, 2.2f, SlateRoof, 0.f, -10.f, true);
			for (float S : { -1.f, 1.f })
			{
				// Angled tournament chalkboard scoreboard wing
				C.Box(S * 4.55f, CenterY - 0.15f, BoardZ + 0.15f, 2.1f, 4.4f, 0.28f, DarkTimber, S * -18.f, 0.f, true);
				C.Box(S * 4.50f, CenterY - 0.15f, BoardZ + 0.30f, 1.72f, 3.85f, 0.06f, Obsidian, S * -18.f, 0.f, false);
				C.Box(S * 4.50f, CenterY + 1.55f, BoardZ + 0.34f, 1.55f, 0.28f, 0.04f, Bronze, S * -18.f, 0.f, false);
				// Base stone flower planter box
				C.Box(S * 4.35f, 0.42f, BoardZ + 1.55f, 2.2f, 0.84f, 1.1f, Stone, 0.f, 0.f, true);
				C.Ball(S * 3.95f, 1.05f, BoardZ + 1.55f, 0.30f, C.ColorMat(FColor(246, 88, 108), false, 0.95f), false);
				C.Ball(S * 4.75f, 1.02f, BoardZ + 1.55f, 0.28f, C.ColorMat(FColor(255, 206, 62), false, 0.95f), false);
			}
			C.SpawnParklandBackdrop(-36.f, 44.f, 22.f);
		}

		// =========================================================================
		// 5. BULLSEYE — Olympic Sunlit Target Arena
		// =========================================================================
		void BuildBullseye(FMiniGameCtx& C)
		{
			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Timber = C.SwMat(TEXT("M_Timber"));
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* Gold = C.ColorMat(FColor(255, 210, 62), true);
			UMaterialInterface* Red = C.ColorMat(FColor(229, 56, 59), false, 0.95f);
			UMaterialInterface* Blue = C.ColorMat(FColor(42, 125, 225), false, 0.95f);
			UMaterialInterface* Slate = C.ColorMat(FColor(48, 58, 76), false, 0.08f);

			// Hero elevated Olympic Bullseye target grandstand at Z = -58m (immediately dramatic from tee!)
			const float GrandZ = -58.f;
			const float GrandY = 9.5f;
			C.Box(0.f, 2.0f, GrandZ - 1.2f, 18.f, 4.0f, 3.2f, Timber, 0.f, 0.f, true);
			C.Box(-7.5f, 6.0f, GrandZ - 1.2f, 0.65f, 12.f, 0.65f, DarkTimber, 0.f, 0.f, true);
			C.Box( 7.5f, 6.0f, GrandZ - 1.2f, 0.65f, 12.f, 0.65f, DarkTimber, 0.f, 0.f, true);
			// 5 Concentric Olympic Bullseye discs on grandstand
			C.Cylinder(0.f, GrandY, GrandZ - 0.35f, 6.8f, 0.25f, White, FRotator(90.f, 0.f, 0.f), true);
			C.Cylinder(0.f, GrandY, GrandZ - 0.25f, 5.4f, 0.25f, Slate, FRotator(90.f, 0.f, 0.f), false);
			C.Cylinder(0.f, GrandY, GrandZ - 0.15f, 4.1f, 0.25f, Blue,  FRotator(90.f, 0.f, 0.f), false);
			C.Cylinder(0.f, GrandY, GrandZ - 0.05f, 2.7f, 0.25f, Red,   FRotator(90.f, 0.f, 0.f), false);
			C.Cylinder(0.f, GrandY, GrandZ + 0.05f, 1.3f, 0.28f, Gold,  FRotator(90.f, 0.f, 0.f), false);

			// Giant ground bullseye target rings at Z = -150m (exact gameplay target!)
			const float GroundRings[] = { 22.f, 17.5f, 13.f, 8.5f, 4.2f };
			UMaterialInterface* GroundMats[] = { White, Slate, Blue, Red, Gold };
			for (int32 r = 0; r < 5; r++)
			{
				C.SpawnRing(0.f, 0.10f + r * 0.02f, -150.f, GroundRings[r], 1.1f, 0.12f, GroundMats[r], false, 40);
			}
			C.SpawnFlag(0.f, -150.f, 8.5f, FColor(255, 210, 62));

			// Flanking tournament pennants along the fairway corridor
			for (int32 i = 0; i < 5; i++)
			{
				const float FZ = -20.f - i * 28.f;
				C.SpawnFlag(-24.f, FZ, 5.2f, i % 2 == 0 ? FColor(229, 56, 59) : FColor(42, 125, 225));
				C.SpawnFlag( 24.f, FZ, 5.2f, i % 2 == 0 ? FColor(42, 125, 225) : FColor(255, 210, 62));
			}
			// Round 3 Bullseye Depth: flanking bonus target towers + crisp yardage stripes across the turf
			for (float S : { -1.f, 1.f })
			{
				const float BX = S * 15.5f;
				const float BZ = -46.f;
				C.Box(BX, 1.4f, BZ - 0.6f, 6.2f, 2.8f, 1.8f, Timber, S * -12.f, 0.f, true);
				C.Cylinder(BX, 5.2f, BZ - 0.2f, 3.2f, 0.22f, White, FRotator(90.f, S * -12.f, 0.f), true);
				C.Cylinder(BX, 5.2f, BZ - 0.1f, 2.1f, 0.22f, Red,   FRotator(90.f, S * -12.f, 0.f), false);
				C.Cylinder(BX, 5.2f, BZ + 0.0f, 1.0f, 0.24f, Gold,  FRotator(90.f, S * -12.f, 0.f), false);
			}
			// Crisp championship yardage stripes & lane marker bollards
			for (int32 yd = 1; yd <= 3; yd++)
			{
				const float YZ = -yd * 16.f;
				C.Box(0.f, 0.04f, YZ, 34.f, 0.03f, 0.24f, White, 0.f, 0.f, false);
				for (float S : { -17.5f, 17.5f })
				{
					C.Cylinder(S, 1.1f, YZ, 0.16f, 2.2f, White, FRotator::ZeroRotator, true);
					C.Ball(S, 2.35f, YZ, 0.28f, yd == 2 ? Gold : Red, false);
				}
			}
			C.SpawnParklandBackdrop(-235.f, 145.f, 46.f);
		}

		// =========================================================================
		// 6. MINI-GOLF — Lush Mediterranean Resort Adventure Mini-Golf Garden
		// =========================================================================
		void BuildMiniGolf(FMiniGameCtx& C)
		{
			UMaterialInterface* Timber = C.SwMat(TEXT("M_Timber"));
			UMaterialInterface* DarkTimber = C.SwMat(TEXT("M_DarkTimber"));
			UMaterialInterface* Stone = C.SwMat(TEXT("M_Rock"));
			UMaterialInterface* White = C.SwMat(TEXT("M_White"));
			UMaterialInterface* Terracotta = C.ColorMat(FColor(196, 86, 58), false, 0.08f);
			UMaterialInterface* WarmGlow = C.ColorMat(FColor(255, 224, 136), true);

			// Chamfered timber bumper rails framing the putting green (X = +-4.2m, Z = +6m .. -20m)
			C.Box(-4.2f, 0.24f, -7.f, 0.34f, 0.48f, 26.5f, Timber, 0.f, 0.f, true);
			C.Box( 4.2f, 0.24f, -7.f, 0.34f, 0.48f, 26.5f, Timber, 0.f, 0.f, true);
			C.Box( 0.0f, 0.24f, -20.2f, 8.7f, 0.48f, 0.34f, Timber, 0.f, 0.f, true);
			C.Box( 0.0f, 0.24f,   6.2f, 8.7f, 0.48f, 0.34f, Timber, 0.f, 0.f, true);

			// Charming Hero Dutch Windmill straddling the fairway at Z = -12.5m (open ball tunnel + centered crossed sails!)
			C.Box(-1.9f, 1.15f, -12.5f, 1.4f, 2.3f, 1.9f, White, 0.f, 0.f, true);
			C.Box( 1.9f, 1.15f, -12.5f, 1.4f, 2.3f, 1.9f, White, 0.f, 0.f, true);
			C.Box( 0.0f, 3.25f, -12.5f, 4.4f, 2.1f, 2.0f, White, 0.f, 0.f, true);
			C.SpawnMesh(C.Cone, Terracotta, Hq::ToUnreal(0.f, 5.25f, -12.5f), FRotator::ZeroRotator, FVector(3.1f, 3.1f, 2.0f), true);
			// Two clean crossed diagonal wooden windmill sails centered dead-on the hub!
			C.SpawnMesh(C.Cube, DarkTimber, Hq::ToUnreal(0.f, 3.6f, -11.35f), FRotator(0.f, 0.f,  32.f), FVector(0.08f, 4.8f, 0.36f), true);
			C.SpawnMesh(C.Cube, DarkTimber, Hq::ToUnreal(0.f, 3.6f, -11.35f), FRotator(0.f, 0.f, 122.f), FVector(0.08f, 4.8f, 0.36f), true);
			C.Ball(0.f, 3.6f, -11.24f, 0.28f, Terracotta, false);

			// Championship cup & bright red mini-golf flag at Z = -18m
			C.SpawnFlag(0.f, -18.f, 2.8f, FColor(239, 68, 68));

			// Resort garden stone walls, blooming flowerbeds & warm brass garden lanterns
			const FColor FlowerCols[] = { FColor(244, 102, 138), FColor(252, 204, 58), FColor(156, 108, 240), FColor(255, 132, 68) };
			for (int32 i = 0; i < 6; i++)
			{
				const float FZ = 3.f - i * 4.4f;
				for (float S : { -1.f, 1.f })
				{
					C.Box(S * 6.4f, 0.35f, FZ, 1.6f, 0.7f, 3.2f, Stone, 0.f, 0.f, true);
					C.Box(S * 6.4f, 0.80f, FZ, 1.3f, 0.28f, 2.8f, C.ColorMat(FColor(48, 92, 46), false, 0.30f), 0.f, 0.f, false);
					C.Ball(S * 6.4f, 1.05f, FZ - 0.6f, 0.32f, C.ColorMat(FlowerCols[i % 4], false, 0.95f), false);
					C.Ball(S * 6.4f, 1.02f, FZ + 0.6f, 0.28f, C.ColorMat(FlowerCols[(i + 2) % 4], false, 0.95f), false);
					if (i % 2 == 0)
					{
						C.Cylinder(S * 5.2f, 1.3f, FZ, 0.06f, 2.6f, DarkTimber, FRotator::ZeroRotator, true);
						C.Ball(S * 5.2f, 2.65f, FZ, 0.18f, WarmGlow, false);
					}
				}
			}
			C.SpawnParklandBackdrop(-48.f, 48.f, 22.f);
		}

		// =========================================================================
		// 7. BOSS BATTLE — Sunlit Fantasy-Scifi Titan Colosseum
		// =========================================================================
		void BuildBossBattle(FMiniGameCtx& C)
		{
			UMaterialInterface* Stone = C.SwMat(TEXT("M_Rock"));
			UMaterialInterface* Bronze = C.SwMat(TEXT("M_Bronze"));
			UMaterialInterface* Crystal = C.ColorMat(FColor(64, 228, 255), true);
			UMaterialInterface* CoreGlow = C.ColorMat(FColor(255, 112, 42), true);
			UMaterialInterface* ArmorDark = C.ColorMat(FColor(46, 54, 68), false, 0.08f);
			UMaterialInterface* GoldGlow = C.ColorMat(FColor(255, 212, 68), true);

			// Ancient sunlit colosseum pillars with glowing cyan crystal obelisks lining the arena!
			for (int32 i = 0; i < 6; i++)
			{
				const float PZ = -18.f - i * 16.f;
				for (float S : { -1.f, 1.f })
				{
					const float PX = S * (24.f + (i % 2) * 4.f);
					C.Cylinder(PX, 5.5f, PZ, 1.35f, 11.f, Stone, FRotator::ZeroRotator, true);
					C.Box(PX, 11.3f, PZ, 3.2f, 0.7f, 3.2f, Bronze, 0.f, 0.f, true);
					C.SpawnMesh(C.Cone, Crystal, Hq::ToUnreal(PX, 13.5f, PZ), FRotator::ZeroRotator, FVector(1.2f, 1.2f, 3.8f), false);
				}
			}

			// Hero Titan Boss Centerpiece at Z = -94m (exact BossBattleMode distance!)
			const float BZ = -64.f;
			// Elevated boss dais
			C.Cylinder(0.f, 1.5f, BZ, 14.f, 3.0f, Stone, FRotator::ZeroRotator, true);
			C.SpawnRing(0.f, 3.08f, BZ, 13.2f, 0.55f, 0.14f, Crystal, false, 36);
			// Towering armored Titan mech silhouette + glowing weak-zone target rings!
			C.Box(-4.2f, 8.5f, BZ, 3.2f, 11.f, 3.6f, ArmorDark, 0.f, 0.f, true);
			C.Box( 4.2f, 8.5f, BZ, 3.2f, 11.f, 3.6f, ArmorDark, 0.f, 0.f, true);
			C.Box( 0.0f, 18.5f, BZ, 12.5f, 11.f, 6.2f, ArmorDark, 0.f, 0.f, true);
			C.Box(-9.5f, 21.5f, BZ + 0.5f, 5.2f, 5.2f, 5.2f, Bronze, 12.f, 0.f, true);
			C.Box( 9.5f, 21.5f, BZ + 0.5f, 5.2f, 5.2f, 5.2f, Bronze, -12.f, 0.f, true);
			C.Box( 0.0f, 26.8f, BZ + 0.4f, 5.4f, 4.6f, 4.8f, Bronze, 0.f, 0.f, true);
			// Glowing visor + chest core + 3 weak-zone target rings
			C.Box(0.f, 27.2f, BZ + 2.9f, 3.8f, 1.1f, 0.3f, Crystal, 0.f, 0.f, false);
			C.Ball(0.f, 18.5f, BZ + 3.2f, 2.4f, CoreGlow, false);
			C.SpawnRing( 0.0f, 18.5f, BZ + 3.6f, 3.5f, 0.36f, 0.16f, GoldGlow, true, 28);
			C.SpawnRing(-9.5f, 21.5f, BZ + 3.4f, 2.2f, 0.28f, 0.14f, Crystal, true, 24);
			C.SpawnRing( 9.5f, 21.5f, BZ + 3.4f, 2.2f, 0.28f, 0.14f, Crystal, true, 24);

			// Dramatic encircling Megascans granite cliffs
			C.SpawnParklandBackdrop(-138.f, 115.f, 56.f);
		}
	}

	void Build(AHqWorld* World, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& OutParts)
	{
		if (!World) return;
		FMiniGameCtx Ctx;
		Ctx.Init(World, Hole, OutParts);

		if (Hole.Course == TEXT("driving-range"))
		{
			BuildDrivingRange(Ctx);
		}
		else if (Hole.Course == TEXT("goal-shots"))
		{
			BuildGoalShots(Ctx);
		}
		else if (Hole.Course == TEXT("bowling"))
		{
			BuildBowling(Ctx);
		}
		else if (Hole.Course == TEXT("dart"))
		{
			BuildDart(Ctx);
		}
		else if (Hole.Course == TEXT("bullseye"))
		{
			BuildBullseye(Ctx);
		}
		else if (Hole.Course == TEXT("mini-golf"))
		{
			BuildMiniGolf(Ctx);
		}
		else if (Hole.Course == TEXT("boss-battle"))
		{
			BuildBossBattle(Ctx);
		}
	}
}
