#include "HqBlockKingdom.h"
#include "HqStoneMaterials.h"
#include "ProceduralMeshComponent.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/SkeletalMesh.h"
#include "Animation/AnimationAsset.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"

namespace HqBlockKingdom
{
namespace
{
	// =========================================================================
	// 1) NOISE & TERRAIN HEIGHTFIELD HELPERS (MULTI-OCTAVE RIDGED + DOMAIN-WARPED)
	// =========================================================================
	inline float Hash2D(int32 X, int32 Y, int32 Seed)
	{
		uint32 H = (uint32)(X * 374761393) + (uint32)(Y * 668265263) + (uint32)(Seed * 1442695041);
		H = (H ^ (H >> 13)) * 1274126177u;
		return (float)((H ^ (H >> 16)) & 0xFFFFu) / 65535.f;
	}

	inline float ValueNoise2D(float X, float Y, int32 Seed)
	{
		const int32 Xi = FMath::FloorToInt(X);
		const int32 Yi = FMath::FloorToInt(Y);
		const float Fx = X - (float)Xi;
		const float Fy = Y - (float)Yi;
		const float Ux = Fx * Fx * (3.f - 2.f * Fx);
		const float Uy = Fy * Fy * (3.f - 2.f * Fy);
		const float A = Hash2D(Xi, Yi, Seed);
		const float B = Hash2D(Xi + 1, Yi, Seed);
		const float C = Hash2D(Xi, Yi + 1, Seed);
		const float D = Hash2D(Xi + 1, Yi + 1, Seed);
		return FMath::Lerp(FMath::Lerp(A, B, Ux), FMath::Lerp(C, D, Ux), Uy);
	}

	inline float Fbm2D(float X, float Y, int32 Seed, int32 Octaves = 4)
	{
		float Sum = 0.f, Amp = 0.5f, Freq = 1.f, Norm = 0.f;
		for (int32 i = 0; i < Octaves; i++)
		{
			Sum += ValueNoise2D(X * Freq, Y * Freq, Seed + i * 97) * Amp;
			Norm += Amp;
			Freq *= 2.04f;
			Amp *= 0.48f;
		}
		return Sum / FMath::Max(Norm, 1e-4f);
	}

	inline float RidgedFbm2D(float X, float Y, int32 Seed, int32 Octaves = 4)
	{
		float Sum = 0.f, Amp = 0.55f, Freq = 1.f, Weight = 1.f, Norm = 0.f;
		for (int32 i = 0; i < Octaves; i++)
		{
			float N = ValueNoise2D(X * Freq, Y * Freq, Seed + i * 131);
			N = 1.f - FMath::Abs(N * 2.f - 1.f);
			N = N * N * Weight;
			Weight = FMath::Clamp(N * 1.8f, 0.25f, 1.f);
			Sum += N * Amp;
			Norm += Amp;
			Freq *= 2.08f;
			Amp *= 0.48f;
		}
		return Sum / FMath::Max(Norm, 1e-4f);
	}

	// =========================================================================
	// 2) VOXEL MATERIAL PALETTE (RGBA: RGB=SRGB Albedo, A=Material Channel)
	//    Channel A: 0.08=Stone/Slate, 0.30=Grass/Moss, 0.54=Timber, 0.76=Terracotta, 0.95=Snow
	// =========================================================================
	enum EVoxMat : uint8
	{
		VM_Air = 0,
		VM_SlateDark,
		VM_SlateMid,
		VM_SlateLight,
		VM_MossyRock,
		VM_Grass,
		VM_GrassDark,
		VM_AutumnGold,
		VM_AutumnAmber,
		VM_Dirt,
		VM_Snow,
		VM_CastleStone,
		VM_CastleStoneDark,
		VM_CastleTrim,
		VM_Timber,
		VM_TimberDark,
		VM_Plaster,
		VM_Terracotta,
		VM_TerracottaDark,
		VM_SlateRoof,
		VM_Gold,
		VM_BannerRed,
		VM_BannerBlue,
		VM_Foam,
		VM_WaterDeep,
		VM_WaterBright,
		VM_WaterMist,
		VM_WetRock,
		VM_CloudBright,
		VM_CloudShade,
		VM_BlossomPink,
		VM_BlossomLight,
		VM_AutumnRed,
		VM_Smoke,
		VM_GlowWindow,
		VM_GlowLantern
	};

	struct FVoxColorSpec
	{
		FColor Color;
		float MatChannel;
		bool bEmissive;
	};

	inline FVoxColorSpec GetVoxSpec(uint8 Mat, bool bAutumn)
	{
		switch (Mat)
		{
		case VM_SlateDark:       return { FColor(56, 62, 74),    0.08f, false };
		case VM_SlateMid:        return { FColor(78, 86, 98),    0.08f, false };
		case VM_SlateLight:      return { FColor(112, 118, 128), 0.08f, false };
		case VM_MossyRock:       return { bAutumn ? FColor(88, 92, 62) : FColor(72, 94, 62), 0.10f, false };
		case VM_Grass:           return { bAutumn ? FColor(82, 104, 52) : FColor(76, 112, 54), 0.30f, false };
		case VM_GrassDark:       return { bAutumn ? FColor(66, 86, 44) : FColor(58, 90, 44), 0.30f, false };
		case VM_AutumnGold:      return { FColor(196, 146, 46),  0.30f, false };
		case VM_AutumnAmber:     return { FColor(178, 92, 38),   0.30f, false };
		case VM_Dirt:            return { FColor(114, 78, 50),   0.30f, false };
		case VM_Snow:            return { FColor(238, 244, 250), 0.95f, false };
		case VM_CastleStone:     return { FColor(168, 166, 158), 0.08f, false };
		case VM_CastleStoneDark: return { FColor(118, 120, 126), 0.08f, false };
		case VM_CastleTrim:      return { FColor(196, 192, 180), 0.08f, false };
		case VM_Timber:          return { FColor(134, 86, 48),   0.54f, false };
		case VM_TimberDark:      return { FColor(74, 48, 28),    0.54f, false };
		case VM_Plaster:         return { FColor(226, 214, 188), 0.12f, false };
		case VM_Terracotta:      return { FColor(196, 72, 46),   0.76f, false };
		case VM_TerracottaDark:  return { FColor(154, 52, 36),   0.76f, false };
		case VM_SlateRoof:       return { FColor(62, 74, 96),    0.76f, false };
		case VM_Gold:            return { FColor(236, 188, 54),  0.76f, false };
		case VM_BannerRed:       return { FColor(198, 40, 42),   0.54f, false };
		case VM_BannerBlue:      return { FColor(42, 98, 186),   0.54f, false };
		case VM_Foam:            return { FColor(236, 248, 254), 0.95f, false };
		case VM_WaterDeep:       return { FColor(34, 118, 166),  0.88f, false };
		case VM_WaterBright:     return { FColor(78, 174, 212),  0.90f, false };
		case VM_WaterMist:       return { FColor(198, 232, 246), 0.94f, false };
		case VM_WetRock:         return { FColor(38, 46, 54),    0.08f, false };
		case VM_CloudBright:     return { FColor(246, 248, 252), 0.95f, false };
		case VM_CloudShade:      return { FColor(194, 210, 228), 0.95f, false };
		case VM_BlossomPink:     return { FColor(232, 146, 174), 0.30f, false };
		case VM_BlossomLight:    return { FColor(248, 196, 212), 0.30f, false };
		case VM_AutumnRed:       return { FColor(194, 62, 36),   0.30f, false };
		case VM_Smoke:           return { FColor(220, 224, 230), 0.95f, false };
		case VM_GlowWindow:      return { FColor(255, 204, 102), 0.95f, true };
		case VM_GlowLantern:     return { FColor(255, 224, 132), 0.95f, true };
		default:                 return { FColor(120, 120, 120), 0.08f, false };
		}
	}

	// =========================================================================
	// 3) TRUE HIDDEN-FACE-CULLED VOXEL MESHER WITH 4-LEVEL PER-VERTEX AO
	// =========================================================================
	struct FVoxMeshData
	{
		TArray<FVector> Verts;
		TArray<int32> Tris;
		TArray<FVector> Normals;
		TArray<FVector2D> UVs;
		TArray<FLinearColor> Colors;

		void Reserve(int32 QuadCount)
		{
			Verts.Reserve(QuadCount * 4);
			Tris.Reserve(QuadCount * 6);
			Normals.Reserve(QuadCount * 4);
			UVs.Reserve(QuadCount * 4);
			Colors.Reserve(QuadCount * 4);
		}

		void AddQuad(const FVector& V0, const FVector& V1, const FVector& V2, const FVector& V3,
			const FVector& N, const FLinearColor& C0, const FLinearColor& C1, const FLinearColor& C2, const FLinearColor& C3)
		{
			const int32 Base = Verts.Num();
			// Verify front-facing winding in Unreal LH space: Cross(V2-V0, V1-V0) should point along +N
			const bool bFlip = FVector::DotProduct(FVector::CrossProduct(V2 - V0, V1 - V0), N) < 0.0;
			if (!bFlip)
			{
				Verts.Append({ V0, V1, V2, V3 });
				Colors.Append({ C0, C1, C2, C3 });
			}
			else
			{
				Verts.Append({ V0, V3, V2, V1 });
				Colors.Append({ C0, C3, C2, C1 });
			}
			Normals.Append({ N, N, N, N });
			UVs.Append({ FVector2D(0, 0), FVector2D(1, 0), FVector2D(1, 1), FVector2D(0, 1) });
			Tris.Append({ Base, Base + 1, Base + 2, Base, Base + 2, Base + 3 });
		}
	};

	struct FVoxelGrid
	{
		int32 Nx = 0, Ny = 0, Nz = 0;
		float VoxelCm = 100.f;
		TArray<uint8> Cells;

		void Init(int32 InNx, int32 InNy, int32 InNz, float InVoxelM)
		{
			Nx = InNx; Ny = InNy; Nz = InNz;
			VoxelCm = InVoxelM * 100.f;
			Cells.Init(VM_Air, Nx * Ny * Nz);
		}

		inline bool InBounds(int32 X, int32 Y, int32 Z) const
		{
			return X >= 0 && X < Nx && Y >= 0 && Y < Ny && Z >= 0 && Z < Nz;
		}

		inline uint8 Get(int32 X, int32 Y, int32 Z) const
		{
			return InBounds(X, Y, Z) ? Cells[(Z * Ny + Y) * Nx + X] : VM_Air;
		}

		inline bool IsSolid(int32 X, int32 Y, int32 Z) const
		{
			return Get(X, Y, Z) != VM_Air;
		}

		inline void Set(int32 X, int32 Y, int32 Z, uint8 Mat)
		{
			if (InBounds(X, Y, Z)) Cells[(Z * Ny + Y) * Nx + X] = Mat;
		}

		void FillBox(int32 X0, int32 Y0, int32 Z0, int32 X1, int32 Y1, int32 Z1, uint8 Mat)
		{
			X0 = FMath::Max(0, X0); Y0 = FMath::Max(0, Y0); Z0 = FMath::Max(0, Z0);
			X1 = FMath::Min(Nx - 1, X1); Y1 = FMath::Min(Ny - 1, Y1); Z1 = FMath::Min(Nz - 1, Z1);
			for (int32 Z = Z0; Z <= Z1; Z++)
			for (int32 Y = Y0; Y <= Y1; Y++)
			for (int32 X = X0; X <= X1; X++)
				Cells[(Z * Ny + Y) * Nx + X] = Mat;
		}

		void FillHollowBox(int32 X0, int32 Y0, int32 Z0, int32 X1, int32 Y1, int32 Z1, uint8 Mat)
		{
			for (int32 Z = Z0; Z <= Z1; Z++)
			for (int32 Y = Y0; Y <= Y1; Y++)
			for (int32 X = X0; X <= X1; X++)
			{
				if (X == X0 || X == X1 || Y == Y0 || Y == Y1)
					Set(X, Y, Z, Mat);
			}
		}

		void BuildMesh(bool bAutumn, FVoxMeshData& OutSolid, FVoxMeshData& OutEmissive) const
		{
			static const float AoTable[4] = { 1.00f, 0.78f, 0.58f, 0.40f };
			auto VertexAo = [&](int32 Ox, int32 Oy, int32 Oz, int32 Ux, int32 Uy, int32 Uz, int32 Vx, int32 Vy, int32 Vz) -> float
			{
				const bool S1 = IsSolid(Ox + Ux, Oy + Uy, Oz + Uz);
				const bool S2 = IsSolid(Ox + Vx, Oy + Vy, Oz + Vz);
				const bool C  = IsSolid(Ox + Ux + Vx, Oy + Uy + Vy, Oz + Uz + Vz);
				const int32 Occ = (S1 && S2) ? 3 : ((S1 ? 1 : 0) + (S2 ? 1 : 0) + (C ? 1 : 0));
				return AoTable[Occ];
			};

			const float S = VoxelCm;
			for (int32 Z = 0; Z < Nz; Z++)
			for (int32 Y = 0; Y < Ny; Y++)
			for (int32 X = 0; X < Nx; X++)
			{
				const uint8 Mat = Cells[(Z * Ny + Y) * Nx + X];
				if (Mat == VM_Air) continue;
				const FVoxColorSpec Spec = GetVoxSpec(Mat, bAutumn);
				const FLinearColor BaseLin = FLinearColor::FromSRGBColor(Spec.Color);
				// Deterministic subtle per-voxel tone shift so adjacent blocks feel handcrafted
				const float Tone = 0.94f + 0.12f * Hash2D(X * 13 + Z * 7, Y * 17 - Z * 5, 409);
				FVoxMeshData& Target = Spec.bEmissive ? OutEmissive : OutSolid;

				auto MakeCol = [&](float DirShade, float Ao) -> FLinearColor
				{
					const float Mul = Spec.bEmissive ? 1.f : (DirShade * Ao * Tone);
					return FLinearColor(BaseLin.R * Mul, BaseLin.G * Mul, BaseLin.B * Mul, Spec.MatChannel);
				};

				const double X0 = X * S, X1 = (X + 1) * S;
				const double Y0 = Y * S, Y1 = (Y + 1) * S;
				const double Z0 = Z * S, Z1 = (Z + 1) * S;

				// +Z (Top face — brightest sunlit)
				if (!IsSolid(X, Y, Z + 1))
				{
					const float A0 = VertexAo(X, Y, Z + 1, -1, 0, 0, 0, -1, 0);
					const float A1 = VertexAo(X, Y, Z + 1,  1, 0, 0, 0, -1, 0);
					const float A2 = VertexAo(X, Y, Z + 1,  1, 0, 0, 0,  1, 0);
					const float A3 = VertexAo(X, Y, Z + 1, -1, 0, 0, 0,  1, 0);
					Target.AddQuad(FVector(X0, Y0, Z1), FVector(X1, Y0, Z1), FVector(X1, Y1, Z1), FVector(X0, Y1, Z1),
						FVector(0, 0, 1), MakeCol(1.04f, A0), MakeCol(1.04f, A1), MakeCol(1.04f, A2), MakeCol(1.04f, A3));
				}
				// -Z (Bottom face — skip Z==0 ground contact)
				if (Z > 0 && !IsSolid(X, Y, Z - 1))
				{
					Target.AddQuad(FVector(X0, Y0, Z0), FVector(X0, Y1, Z0), FVector(X1, Y1, Z0), FVector(X1, Y0, Z0),
						FVector(0, 0, -1), MakeCol(0.55f, 1.f), MakeCol(0.55f, 1.f), MakeCol(0.55f, 1.f), MakeCol(0.55f, 1.f));
				}
				// +X
				if (!IsSolid(X + 1, Y, Z))
				{
					const float A0 = VertexAo(X + 1, Y, Z, 0, -1, 0, 0, 0, -1);
					const float A1 = VertexAo(X + 1, Y, Z, 0,  1, 0, 0, 0, -1);
					const float A2 = VertexAo(X + 1, Y, Z, 0,  1, 0, 0, 0,  1);
					const float A3 = VertexAo(X + 1, Y, Z, 0, -1, 0, 0, 0,  1);
					Target.AddQuad(FVector(X1, Y0, Z0), FVector(X1, Y1, Z0), FVector(X1, Y1, Z1), FVector(X1, Y0, Z1),
						FVector(1, 0, 0), MakeCol(0.88f, A0), MakeCol(0.88f, A1), MakeCol(0.88f, A2), MakeCol(0.88f, A3));
				}
				// -X
				if (!IsSolid(X - 1, Y, Z))
				{
					const float A0 = VertexAo(X - 1, Y, Z, 0,  1, 0, 0, 0, -1);
					const float A1 = VertexAo(X - 1, Y, Z, 0, -1, 0, 0, 0, -1);
					const float A2 = VertexAo(X - 1, Y, Z, 0, -1, 0, 0, 0,  1);
					const float A3 = VertexAo(X - 1, Y, Z, 0,  1, 0, 0, 0,  1);
					Target.AddQuad(FVector(X0, Y1, Z0), FVector(X0, Y0, Z0), FVector(X0, Y0, Z1), FVector(X0, Y1, Z1),
						FVector(-1, 0, 0), MakeCol(0.82f, A0), MakeCol(0.82f, A1), MakeCol(0.82f, A2), MakeCol(0.82f, A3));
				}
				// +Y
				if (!IsSolid(X, Y + 1, Z))
				{
					const float A0 = VertexAo(X, Y + 1, Z,  1, 0, 0, 0, 0, -1);
					const float A1 = VertexAo(X, Y + 1, Z, -1, 0, 0, 0, 0, -1);
					const float A2 = VertexAo(X, Y + 1, Z, -1, 0, 0, 0, 0,  1);
					const float A3 = VertexAo(X, Y + 1, Z,  1, 0, 0, 0, 0,  1);
					Target.AddQuad(FVector(X1, Y1, Z0), FVector(X0, Y1, Z0), FVector(X0, Y1, Z1), FVector(X1, Y1, Z1),
						FVector(0, 1, 0), MakeCol(0.92f, A0), MakeCol(0.92f, A1), MakeCol(0.92f, A2), MakeCol(0.92f, A3));
				}
				// -Y
				if (!IsSolid(X, Y - 1, Z))
				{
					const float A0 = VertexAo(X, Y - 1, Z, -1, 0, 0, 0, 0, -1);
					const float A1 = VertexAo(X, Y - 1, Z,  1, 0, 0, 0, 0, -1);
					const float A2 = VertexAo(X, Y - 1, Z,  1, 0, 0, 0, 0,  1);
					const float A3 = VertexAo(X, Y - 1, Z, -1, 0, 0, 0, 0,  1);
					Target.AddQuad(FVector(X0, Y0, Z0), FVector(X1, Y0, Z0), FVector(X1, Y0, Z1), FVector(X0, Y0, Z1),
						FVector(0, -1, 0), MakeCol(0.76f, A0), MakeCol(0.76f, A1), MakeCol(0.76f, A2), MakeCol(0.76f, A3));
				}
			}
		}
	};

	// =========================================================================
	// 4) COLUMN-BASED FINE-SCALE VOXEL TERRAIN / MOUNTAIN MESHER
	//    Generates thousands of crisp stepped voxel columns with hidden-face
	//    culling and per-vertex AO — ultra fast & zero wasted interior voxels!
	// =========================================================================
	void BuildVoxelHeightfieldMesh(
		int32 Gx, int32 Gy, float StepM, float BaseYM,
		const TArray<int32>& TopSteps, // Gx * Gy, <0 means empty
		const TArray<uint8>& TopMats,
		const TArray<uint8>& SideMats,
		bool bAutumn,
		FVoxMeshData& OutMesh)
	{
		const float S = StepM * 100.f;
		auto GetH = [&](int32 X, int32 Y) -> int32
		{
			if (X < 0 || X >= Gx || Y < 0 || Y >= Gy) return -9999;
			return TopSteps[Y * Gx + X];
		};
		auto ColFor = [&](uint8 Mat, float Shade, int32 X, int32 Y, int32 Z) -> FLinearColor
		{
			const FVoxColorSpec Spec = GetVoxSpec(Mat, bAutumn);
			const FLinearColor L = FLinearColor::FromSRGBColor(Spec.Color);
			const float T = 0.92f + 0.16f * Hash2D(X * 19 + Z * 11, Y * 23 - Z * 7, 733);
			const float M = Shade * T;
			return FLinearColor(L.R * M, L.G * M, L.B * M, Spec.MatChannel);
		};

		OutMesh.Reserve(Gx * Gy * 3);

		for (int32 Y = 0; Y < Gy; Y++)
		for (int32 X = 0; X < Gx; X++)
		{
			const int32 H = TopSteps[Y * Gx + X];
			if (H < 0) continue;

			const double X0 = X * S, X1 = (X + 1) * S;
			const double Y0 = Y * S, Y1 = (Y + 1) * S;
			const double ZTop = (BaseYM + (H + 1) * StepM) * 100.0;
			const uint8 TopM = TopMats[Y * Gx + X];
			const uint8 SideM = SideMats[Y * Gx + X];

			// 4-corner AO on top face from higher neighbors
			auto TopAo = [&](int32 Dx, int32 Dy) -> float
			{
				const bool S1 = GetH(X + Dx, Y) > H;
				const bool S2 = GetH(X, Y + Dy) > H;
				const bool C  = GetH(X + Dx, Y + Dy) > H;
				const int32 Occ = (S1 && S2) ? 3 : ((S1 ? 1 : 0) + (S2 ? 1 : 0) + (C ? 1 : 0));
				static const float Ao[4] = { 1.0f, 0.78f, 0.60f, 0.44f };
				return Ao[Occ];
			};

			OutMesh.AddQuad(
				FVector(X0, Y0, ZTop), FVector(X1, Y0, ZTop), FVector(X1, Y1, ZTop), FVector(X0, Y1, ZTop),
				FVector(0, 0, 1),
				ColFor(TopM, 1.04f * TopAo(-1, -1), X, Y, H),
				ColFor(TopM, 1.04f * TopAo( 1, -1), X, Y, H),
				ColFor(TopM, 1.04f * TopAo( 1,  1), X, Y, H),
				ColFor(TopM, 1.04f * TopAo(-1,  1), X, Y, H));

			// Emit stepped vertical cliff faces wherever neighbor is lower
			auto EmitWall = [&](int32 Nx, int32 Ny, const FVector& A0, const FVector& A1, const FVector& Norm, float DirShade)
			{
				const int32 NH = GetH(Nx, Ny);
				const int32 LowH = (NH < 0) ? FMath::Max(0, H - 14) : (NH + 1);
				if (LowH > H) return;
				// Emit individual vertical strata bands (2-voxel height chunks for rich rock-strata variety & AO!)
				for (int32 Z = LowH; Z <= H; Z++)
				{
					const double Za = (BaseYM + Z * StepM) * 100.0;
					const double Zb = (BaseYM + (Z + 1) * StepM) * 100.0;
					uint8 WallM = SideM;
					if (Z == H && TopM == VM_Snow) WallM = VM_Snow;
					else if (Z == H && (TopM == VM_Grass || TopM == VM_GrassDark)) WallM = VM_MossyRock;
					else if ((Z % 5) == 0) WallM = VM_SlateDark;
					const float BaseAo = (Z == LowH && NH >= 0) ? 0.68f : 0.96f;
					const float TopShade = (Z == H) ? 1.00f : 0.94f;
					const FLinearColor CLow  = ColFor(WallM, DirShade * BaseAo, X, Y, Z);
					const FLinearColor CHigh = ColFor(WallM, DirShade * TopShade, X, Y, Z);
					OutMesh.AddQuad(
						FVector(A0.X, A0.Y, Za), FVector(A1.X, A1.Y, Za),
						FVector(A1.X, A1.Y, Zb), FVector(A0.X, A0.Y, Zb),
						Norm, CLow, CLow, CHigh, CHigh);
				}
			};

			EmitWall(X + 1, Y, FVector(X1, Y0, 0), FVector(X1, Y1, 0), FVector( 1, 0, 0), 0.88f);
			EmitWall(X - 1, Y, FVector(X0, Y1, 0), FVector(X0, Y0, 0), FVector(-1, 0, 0), 0.80f);
			EmitWall(X, Y + 1, FVector(X1, Y1, 0), FVector(X0, Y1, 0), FVector(0,  1, 0), 0.92f);
			EmitWall(X, Y - 1, FVector(X0, Y0, 0), FVector(X1, Y0, 0), FVector(0, -1, 0), 0.74f);
		}
	}

	UProceduralMeshComponent* SpawnProcMesh(
		AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		const FVoxMeshData& Data, UMaterialInterface* Mat,
		const FVector& OriginU, const FRotator& Rot, bool bCastShadow)
	{
		if (Data.Verts.Num() == 0 || Data.Tris.Num() == 0) return nullptr;
		UProceduralMeshComponent* PM = NewObject<UProceduralMeshComponent>(Owner);
		PM->SetupAttachment(Owner->GetRootComponent());
		PM->SetMobility(EComponentMobility::Static);
		PM->SetWorldLocationAndRotation(OriginU, Rot);
		PM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		PM->SetCastShadow(bCastShadow);
		PM->bReceivesDecals = false;
		PM->SetCanEverAffectNavigation(false);
		TArray<FProcMeshTangent> EmptyTan;
		PM->CreateMeshSection_LinearColor(0, Data.Verts, Data.Tris, Data.Normals, Data.UVs, Data.Colors, EmptyTan, false);
		if (Mat) PM->SetMaterial(0, Mat);
		PM->RegisterComponent();
		HoleParts.Add(PM);
		return PM;
	}

	// =========================================================================
	// 5) FINE-VOXEL MEDIEVAL ARCHITECTURE BUILDERS (1.0m CASTLE & 0.75m COTTAGES)
	// =========================================================================
	void AddTerracottaPyramidalRoof(FVoxelGrid& G, int32 Cx, int32 Cy, int32 BaseZ, int32 HalfW, int32 Height, uint8 RoofMat, uint8 RoofDark, uint8 FinialMat)
	{
		for (int32 Dz = 0; Dz < Height; Dz++)
		{
			const float T = (float)Dz / (float)FMath::Max(1, Height - 1);
			const int32 R = FMath::Max(0, FMath::RoundToInt((float)HalfW * (1.f - T * 0.92f)));
			const uint8 M = ((Dz & 1) == 0) ? RoofMat : RoofDark;
			G.FillBox(Cx - R, Cy - R, BaseZ + Dz, Cx + R, Cy + R, BaseZ + Dz, M);
		}
		// Gold finial spire
		G.Set(Cx, Cy, BaseZ + Height, FinialMat);
		G.Set(Cx, Cy, BaseZ + Height + 1, FinialMat);
	}

	void AddStoneTower(FVoxelGrid& G, int32 Cx, int32 Cy, int32 BaseZ, int32 HalfW, int32 WallH, int32 RoofH, bool bBannerRed)
	{
		// Stone shaft with dark corner quoins
		G.FillBox(Cx - HalfW, Cy - HalfW, BaseZ, Cx + HalfW, Cy + HalfW, BaseZ + WallH, VM_CastleStone);
		for (int32 Z = BaseZ; Z <= BaseZ + WallH; Z++)
		{
			const uint8 Q = ((Z & 1) == 0) ? VM_CastleStoneDark : VM_CastleTrim;
			G.Set(Cx - HalfW, Cy - HalfW, Z, Q);
			G.Set(Cx + HalfW, Cy - HalfW, Z, Q);
			G.Set(Cx - HalfW, Cy + HalfW, Z, Q);
			G.Set(Cx + HalfW, Cy + HalfW, Z, Q);
		}
		// Overhanging machicolation & battlement crown
		const int32 TopZ = BaseZ + WallH;
		G.FillBox(Cx - HalfW - 1, Cy - HalfW - 1, TopZ, Cx + HalfW + 1, Cy + HalfW + 1, TopZ + 1, VM_CastleStoneDark);
		for (int32 Dx = -HalfW - 1; Dx <= HalfW + 1; Dx += 2)
		{
			G.Set(Cx + Dx, Cy - HalfW - 1, TopZ + 2, VM_CastleTrim);
			G.Set(Cx + Dx, Cy + HalfW + 1, TopZ + 2, VM_CastleTrim);
		}
		for (int32 Dy = -HalfW - 1; Dy <= HalfW + 1; Dy += 2)
		{
			G.Set(Cx - HalfW - 1, Cy + Dy, TopZ + 2, VM_CastleTrim);
			G.Set(Cx + HalfW + 1, Cy + Dy, TopZ + 2, VM_CastleTrim);
		}
		// Warm glowing arrow-slit windows on all 4 faces
		for (int32 Wz = BaseZ + 5; Wz < TopZ - 2; Wz += 5)
		{
			G.Set(Cx - HalfW, Cy, Wz, VM_GlowWindow);
			G.Set(Cx - HalfW, Cy, Wz + 1, VM_GlowWindow);
			G.Set(Cx + HalfW, Cy, Wz, VM_GlowWindow);
			G.Set(Cx, Cy - HalfW, Wz, VM_GlowWindow);
			G.Set(Cx, Cy + HalfW, Wz, VM_GlowWindow);
		}
		// Steep warm terracotta pitched roof + spire + banner
		AddTerracottaPyramidalRoof(G, Cx, Cy, TopZ + 2, HalfW + 1, RoofH, VM_Terracotta, VM_TerracottaDark, VM_Gold);
		const uint8 Ban = bBannerRed ? VM_BannerRed : VM_BannerBlue;
		for (int32 Bi = 1; Bi <= 3; Bi++)
			G.Set(Cx, Cy + Bi, TopZ + RoofH + 2, Ban);
	}

	void BuildMonumentalCastle(
		AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		UMaterialInterface* VoxMat, UMaterialInterface* EmisMat,
		const FVector& OriginU, const FRotator& Rot, bool bAutumn)
	{
		// 64 x 64 x 84 grid at 1.0m voxel precision = 64m x 64m x 84m monumental cliff fortress!
		FVoxelGrid G;
		G.Init(64, 64, 84, 1.0f);
		const int32 Cx = 32, Cy = 32;

		// 1) Dramatic Stepped Mossy Dark-Slate Cliff Promontory (Z = 0..24)
		for (int32 Y = 2; Y < 62; Y++)
		for (int32 X = 2; X < 62; X++)
		{
			const float Dx = (float)(X - Cx) / 29.f;
			const float Dy = (float)(Y - Cy) / 30.f;
			const float R = FMath::Sqrt(Dx * Dx + Dy * Dy);
			const float N = Fbm2D(X * 0.13f, Y * 0.13f, 301, 4);
			const float Crag = RidgedFbm2D(X * 0.16f, Y * 0.16f, 419, 3);
			const float Rim = 1.12f - R + (N - 0.5f) * 0.44f + (Crag - 0.45f) * 0.24f;
			if (Rim <= 0.f) continue;
			// Stepped rocky cliff terraces with overhanging crags (Ref 2!)
			int32 CliffH = FMath::Clamp(FMath::RoundToInt(FMath::Pow(FMath::Clamp(Rim, 0.f, 1.f), 0.72f) * 27.f), 1, 24);
			if (FMath::Abs(X - Cx) <= 18 && FMath::Abs(Y - Cy) <= 20) CliffH = 24;
			for (int32 Z = 0; Z <= CliffH; Z++)
			{
				uint8 M = (Crag > 0.56f) ? VM_SlateLight : VM_SlateMid;
				if (Z == CliffH) M = (CliffH >= 23) ? VM_CastleStoneDark : ((N > 0.36f) ? VM_Grass : VM_MossyRock);
				else if (Z >= CliffH - 2 && CliffH < 23) M = (N > 0.42f) ? VM_MossyRock : VM_Dirt;
				else if (((Z + (int32)(N * 6.f)) % 5) == 0) M = VM_SlateDark;
				G.Set(X, Y, Z, M);
			}
		}

		// 2) Lower Outer Bailey & Stepped Curtain Walls (Z = 24..37)
		const int32 Wx0 = 13, Wx1 = 50, Wy0 = 11, Wy1 = 52;
		G.FillBox(Wx0, Wy0, 24, Wx1, Wy1, 25, VM_CastleStoneDark); // courtyard paving
		G.FillHollowBox(Wx0, Wy0, 25, Wx1, Wy1, 36, VM_CastleStone);
		G.FillHollowBox(Wx0 + 1, Wy0 + 1, 25, Wx1 - 1, Wy1 - 1, 35, VM_CastleStoneDark);
		// Fine 1m crenelated battlements along all 4 curtain walls
		for (int32 X = Wx0; X <= Wx1; X += 2)
		{
			G.Set(X, Wy0, 37, VM_CastleTrim);
			G.Set(X, Wy1, 37, VM_CastleTrim);
		}
		for (int32 Y = Wy0; Y <= Wy1; Y += 2)
		{
			G.Set(Wx0, Y, 37, VM_CastleTrim);
			G.Set(Wx1, Y, 37, VM_CastleTrim);
		}
		// Stone buttresses along walls
		for (int32 Y = Wy0 + 6; Y <= Wy1 - 6; Y += 7)
		{
			G.FillBox(Wx0 - 1, Y, 22, Wx0 - 1, Y + 1, 34, VM_CastleStoneDark);
			G.FillBox(Wx1 + 1, Y, 22, Wx1 + 1, Y + 1, 34, VM_CastleStoneDark);
		}

		// 3) Grand Arched Gatehouse facing the golf valley (-X side)
		G.FillBox(Wx0 - 3, Cy - 6, 24, Wx0 + 2, Cy + 6, 42, VM_CastleStone);
		G.FillBox(Wx0 - 3, Cy - 3, 25, Wx0 + 2, Cy + 3, 33, VM_Air); // open archway
		G.FillBox(Wx0 - 1, Cy - 2, 25, Wx0, Cy + 2, 32, VM_TimberDark); // oak portcullis gate
		G.FillBox(Wx0 - 3, Cy - 3, 34, Wx0 - 3, Cy + 3, 34, VM_Gold); // golden crest lintel
		// Flanking gatehouse turrets & warm glowing lanterns
		G.Set(Wx0 - 4, Cy - 4, 30, VM_GlowLantern);
		G.Set(Wx0 - 4, Cy + 4, 30, VM_GlowLantern);
		AddTerracottaPyramidalRoof(G, Wx0 - 1, Cy - 5, 43, 3, 7, VM_Terracotta, VM_TerracottaDark, VM_Gold);
		AddTerracottaPyramidalRoof(G, Wx0 - 1, Cy + 5, 43, 3, 7, VM_Terracotta, VM_TerracottaDark, VM_Gold);

		// 4) 4 Monumental Corner Towers + 2 Soaring Inner Royal Towers (Ref 2 silhouette!)
		AddStoneTower(G, Wx0,     Wy0,     24, 4, 20, 10, true);
		AddStoneTower(G, Wx0,     Wy1,     24, 4, 22, 11, false);
		AddStoneTower(G, Wx1,     Wy0,     24, 4, 24, 12, false);
		AddStoneTower(G, Wx1,     Wy1,     24, 4, 21, 10, true);
		AddStoneTower(G, Cx + 8,  Cy - 11, 26, 4, 30, 13, true);
		AddStoneTower(G, Cx + 8,  Cy + 11, 26, 4, 28, 12, false);

		// 5) Towering Multi-Tier Central Royal Keep (Z = 25..78)
		const int32 Kx0 = Cx - 7, Kx1 = Cx + 10, Ky0 = Cy - 9, Ky1 = Cy + 9;
		G.FillBox(Kx0, Ky0, 25, Kx1, Ky1, 52, VM_CastleStone);
		// Half-timbered medieval royal upper gallery (Z = 53..59)
		G.FillBox(Kx0 - 1, Ky0 - 1, 53, Kx1 + 1, Ky1 + 1, 59, VM_Plaster);
		for (int32 Z = 53; Z <= 59; Z++)
		{
			for (int32 X = Kx0 - 1; X <= Kx1 + 1; X += 3)
			{
				G.Set(X, Ky0 - 1, Z, VM_TimberDark);
				G.Set(X, Ky1 + 1, Z, VM_TimberDark);
			}
			for (int32 Y = Ky0 - 1; Y <= Ky1 + 1; Y += 3)
			{
				G.Set(Kx0 - 1, Y, Z, VM_TimberDark);
				G.Set(Kx1 + 1, Y, Z, VM_TimberDark);
			}
		}
		// Warm glowing arched royal windows on the keep
		for (int32 Wy : { Cy - 5, Cy, Cy + 5 })
		{
			G.FillBox(Kx0, Wy - 1, 39, Kx0, Wy, 43, VM_GlowWindow);
			G.FillBox(Kx0 - 1, Wy - 1, 55, Kx0 - 1, Wy, 57, VM_GlowWindow);
			G.FillBox(Kx1, Wy - 1, 39, Kx1, Wy, 43, VM_GlowWindow);
		}
		// Grand steeped terracotta gable roof + central royal spire (Z = 60..81)
		for (int32 Dz = 0; Dz < 13; Dz++)
		{
			const int32 Rx = FMath::Max(1, 9 - Dz);
			const int32 Ry = FMath::Max(2, 11 - (Dz * 10) / 13);
			const uint8 RM = ((Dz & 1) == 0) ? VM_Terracotta : VM_TerracottaDark;
			G.FillBox(Cx + 1 - Rx, Cy - Ry, 60 + Dz, Cx + 2 + Rx, Cy + Ry, 60 + Dz, RM);
		}
		AddStoneTower(G, Cx + 2, Cy, 68, 2, 5, 7, true);

		FVoxMeshData Solid, Emis;
		G.BuildMesh(bAutumn, Solid, Emis);
		// Center grid horizontally on OriginU
		const FVector Centered = OriginU - Rot.RotateVector(FVector(Cx * 100.f, Cy * 100.f, 0.f));
		SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, Centered, Rot, true);
		SpawnProcMesh(Owner, HoleParts, Emis, EmisMat, Centered, Rot, false);

		// Real warm medieval lantern & royal keep point light!
		UPointLightComponent* PL = NewObject<UPointLightComponent>(Owner);
		PL->SetupAttachment(Owner->GetRootComponent());
		PL->SetWorldLocation(OriginU + Rot.RotateVector(FVector(-2000.f, 0.f, 3400.f)));
		PL->SetLightColor(FLinearColor(1.0f, 0.72f, 0.34f));
		PL->SetIntensity(85000.f);
		PL->SetAttenuationRadius(5200.f);
		PL->SetCastShadows(false);
		PL->RegisterComponent();
		HoleParts.Add(PL);
	}

	void BuildHalfTimberCottage(
		AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		UMaterialInterface* VoxMat, UMaterialInterface* EmisMat,
		const FVector& OriginU, const FRotator& Rot, bool bAutumn, int32 Variant)
	{
		// 14 x 16 x 18 grid at 0.75m voxels = charming handcrafted medieval cottage (Ref 4!)
		FVoxelGrid G;
		G.Init(14, 16, 18, 0.75f);
		const int32 X0 = 2, X1 = 11, Y0 = 2, Y1 = 13;
		const uint8 RoofA = (Variant % 3 == 0) ? VM_SlateRoof : VM_Terracotta;
		const uint8 RoofB = (Variant % 3 == 0) ? VM_SlateDark : VM_TerracottaDark;

		// Stone foundation (Z = 0..2)
		G.FillBox(X0, Y0, 0, X1, Y1, 2, VM_CastleStoneDark);
		// Ground floor plaster + dark oak timber frame (Z = 3..6)
		G.FillBox(X0, Y0, 3, X1, Y1, 6, VM_Plaster);
		for (int32 Z = 3; Z <= 6; Z++)
		{
			for (int32 X : { X0, (X0 + X1) / 2, X1 }) { G.Set(X, Y0, Z, VM_TimberDark); G.Set(X, Y1, Z, VM_TimberDark); }
			for (int32 Y : { Y0, (Y0 + Y1) / 2, Y1 }) { G.Set(X0, Y, Z, VM_TimberDark); G.Set(X1, Y, Z, VM_TimberDark); }
		}
		// Overhanging half-timbered upper story (Z = 7..10)
		G.FillBox(X0 - 1, Y0, 7, X1 + 1, Y1, 10, VM_Plaster);
		G.FillHollowBox(X0 - 1, Y0, 7, X1 + 1, Y1, 7, VM_TimberDark);
		G.FillHollowBox(X0 - 1, Y0, 10, X1 + 1, Y1, 10, VM_TimberDark);
		for (int32 Z = 7; Z <= 10; Z++)
		{
			for (int32 X : { X0 - 1, (X0 + X1) / 2, X1 + 1 }) { G.Set(X, Y0, Z, VM_TimberDark); G.Set(X, Y1, Z, VM_TimberDark); }
			for (int32 Y : { Y0, (Y0 + Y1) / 2, Y1 }) { G.Set(X0 - 1, Y, Z, VM_TimberDark); G.Set(X1 + 1, Y, Z, VM_TimberDark); }
		}
		// Oak door & glowing warm windows
		G.FillBox(X0, 7, 3, X0, 8, 5, VM_Timber);
		G.FillBox(X0, 4, 4, X0, 5, 5, VM_GlowWindow);
		G.FillBox(X0 - 1, 5, 8, X0 - 1, 6, 9, VM_GlowWindow);
		G.FillBox(X0 - 1, 9, 8, X0 - 1, 10, 9, VM_GlowWindow);
		G.FillBox(X1 + 1, 7, 8, X1 + 1, 8, 9, VM_GlowWindow);
		// Warm lantern beside front door
		G.Set(X0 - 1, 6, 5, VM_GlowLantern);
		// Steep gabled terracotta/slate roof (Z = 10..16)
		for (int32 Dz = 0; Dz <= 6; Dz++)
		{
			const int32 Rx0 = X0 - 1 + Dz;
			const int32 Rx1 = X1 + 1 - Dz;
			if (Rx0 > Rx1) break;
			const uint8 RM = ((Dz & 1) == 0) ? RoofA : RoofB;
			G.FillBox(Rx0, Y0 - 1, 10 + Dz, Rx1, Y1 + 1, 10 + Dz, RM);
			if (Rx0 + 1 <= Rx1 - 1)
				G.FillBox(Rx0 + 1, Y0, 10 + Dz, Rx1 - 1, Y1, 10 + Dz, VM_Plaster);
		}
		// Stone chimney
		G.FillBox(X1 - 2, Y1 - 2, 11, X1 - 1, Y1 - 1, 17, VM_CastleStone);

		FVoxMeshData Solid, Emis;
		G.BuildMesh(bAutumn, Solid, Emis);
		const FVector Centered = OriginU - Rot.RotateVector(FVector(7.f * 75.f, 8.f * 75.f, 150.f));
		SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, Centered, Rot, true);
		SpawnProcMesh(Owner, HoleParts, Emis, EmisMat, Centered, Rot, false);
	}

	void BuildStoneArchBridge(
		AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		UMaterialInterface* VoxMat, UMaterialInterface* EmisMat,
		const FVector& OriginU, const FRotator& Rot, bool bAutumn)
	{
		// 26 x 10 x 11 grid at 0.75m voxels = 19.5m arched medieval voxel stone bridge!
		FVoxelGrid G;
		G.Init(26, 10, 11, 0.75f);
		for (int32 X = 0; X < 26; X++)
		{
			const float T = ((float)X - 12.5f) / 12.5f; // -1..+1
			const int32 DeckZ = 4 + FMath::RoundToInt((1.f - T * T) * 2.4f);
			const int32 ArchZ = FMath::RoundToInt((1.f - T * T) * 4.5f);
			for (int32 Y = 1; Y <= 8; Y++)
			{
				for (int32 Z = 0; Z <= DeckZ; Z++)
				{
					// Carve graceful stone arch over the turquoise river
					if (X >= 4 && X <= 21 && Z < ArchZ) continue;
					const uint8 M = (Z == DeckZ) ? VM_CastleTrim : (((X + Z) & 1) == 0 ? VM_CastleStone : VM_CastleStoneDark);
					G.Set(X, Y, Z, M);
				}
			}
			// Stone parapets & lantern posts
			G.Set(X, 1, DeckZ + 1, VM_CastleStone);
			G.Set(X, 8, DeckZ + 1, VM_CastleStone);
			if (X == 2 || X == 12 || X == 23)
			{
				G.Set(X, 1, DeckZ + 2, VM_CastleStoneDark);
				G.Set(X, 8, DeckZ + 2, VM_CastleStoneDark);
				G.Set(X, 1, DeckZ + 3, VM_GlowLantern);
				G.Set(X, 8, DeckZ + 3, VM_GlowLantern);
			}
		}
		FVoxMeshData Solid, Emis;
		G.BuildMesh(bAutumn, Solid, Emis);
		const FVector Centered = OriginU - Rot.RotateVector(FVector(13.f * 75.f, 5.f * 75.f, 220.f));
		SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, Centered, Rot, true);
		SpawnProcMesh(Owner, HoleParts, Emis, EmisMat, Centered, Rot, false);
	}

	void BuildMedievalTeeMarker(
		AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		UMaterialInterface* VoxMat, UMaterialInterface* EmisMat,
		const FVector& OriginU, const FRotator& Rot, bool bAutumn)
	{
		// Refined compact voxel stone tee marker with subtle gold royal cap (no oversized foreground blocks!)
		FVoxelGrid G;
		G.Init(4, 4, 4, 0.088f);
		G.FillBox(0, 0, 0, 3, 3, 0, VM_CastleStoneDark);
		G.FillBox(1, 1, 1, 2, 2, 2, VM_CastleStone);
		G.FillBox(1, 1, 3, 2, 2, 3, VM_Gold);
		FVoxMeshData Solid, Emis;
		G.BuildMesh(bAutumn, Solid, Emis);
		const FVector Centered = OriginU - Rot.RotateVector(FVector(17.6f, 17.6f, 4.f));
		SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, Centered, Rot, true);
	}

	void BuildTeeLanternPillar(
		AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		UMaterialInterface* VoxMat, UMaterialInterface* EmisMat,
		const FVector& OriginU, const FRotator& Rot, bool bAutumn)
	{
		// Compact mossy stone-block pillar topped with warm glowing amber voxel lantern!
		FVoxelGrid G;
		G.Init(6, 6, 11, 0.185f);
		G.FillBox(1, 1, 0, 4, 4, 1, VM_CastleStoneDark);
		G.Set(1, 1, 1, VM_MossyRock); G.Set(4, 4, 1, VM_MossyRock);
		G.FillBox(2, 2, 2, 3, 3, 6, VM_CastleStone);
		G.Set(2, 3, 3, VM_MossyRock); G.Set(3, 2, 5, VM_CastleStoneDark);
		G.FillBox(1, 1, 7, 4, 4, 7, VM_CastleTrim);
		// Warm glowing amber lantern cage
		G.FillBox(2, 2, 8, 3, 3, 9, VM_GlowLantern);
		G.Set(1, 1, 8, VM_TimberDark); G.Set(4, 1, 8, VM_TimberDark);
		G.Set(1, 4, 8, VM_TimberDark); G.Set(4, 4, 8, VM_TimberDark);
		G.FillBox(1, 1, 10, 4, 4, 10, VM_TimberDark);
		G.FillBox(2, 2, 10, 3, 3, 10, VM_SlateRoof);
		FVoxMeshData Solid, Emis;
		G.BuildMesh(bAutumn, Solid, Emis);
		const FVector Centered = OriginU - Rot.RotateVector(FVector(55.5f, 55.5f, 10.f));
		SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, Centered, Rot, true);
		SpawnProcMesh(Owner, HoleParts, Emis, EmisMat, Centered, Rot, false);

		UPointLightComponent* PL = NewObject<UPointLightComponent>(Owner);
		PL->SetupAttachment(Owner->GetRootComponent());
		PL->SetWorldLocation(OriginU + FVector(0.f, 0.f, 175.f));
		PL->SetLightColor(FLinearColor(1.0f, 0.72f, 0.30f));
		PL->SetIntensity(14000.f);
		PL->SetAttenuationRadius(1100.f);
		PL->SetCastShadows(false);
		PL->RegisterComponent();
		HoleParts.Add(PL);
	}

	void BuildVoxelCloud(
		AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		UMaterialInterface* VoxMat, const FVector& OriginU, const FRotator& Rot, int32 Seed, float ScaleM)
	{
		// Majestic broad flat-bottomed cumulus 3D voxel cloud (volumetric sunlit domes + cool shaded base!)
		FVoxelGrid G;
		G.Init(28, 16, 8, ScaleM);
		FRandomStream Rnd(Seed);
		struct FPuff { float Cx, Cy, Rx, Ry, H; };
		TArray<FPuff> Puffs;
		const int32 NumPuffs = 6;
		for (int32 i = 0; i < NumPuffs; i++)
		{
			const float T = (float)i / (float)(NumPuffs - 1);
			FPuff Pf;
			Pf.Cx = 5.0f + T * 18.f + Rnd.FRandRange(-1.4f, 1.4f);
			Pf.Cy = 8.0f + Rnd.FRandRange(-2.5f, 2.5f);
			Pf.Rx = Rnd.FRandRange(3.8f, 6.2f);
			Pf.Ry = Rnd.FRandRange(3.2f, 5.2f);
			Pf.H  = 2.6f + (1.f - FMath::Abs(T - 0.45f) * 1.35f) * 3.2f + Rnd.FRandRange(-0.4f, 0.6f);
			Puffs.Add(Pf);
		}
		for (int32 Y = 1; Y < 15; Y++)
		for (int32 X = 1; X < 27; X++)
		{
			float MaxZ = 0.f;
			for (const FPuff& Pf : Puffs)
			{
				const float Dx = (X - Pf.Cx) / Pf.Rx;
				const float Dy = (Y - Pf.Cy) / Pf.Ry;
				const float D2 = Dx * Dx + Dy * Dy;
				if (D2 < 1.0f) MaxZ = FMath::Max(MaxZ, 1.0f + Pf.H * FMath::Sqrt(1.0f - D2));
			}
			const int32 TopZ = FMath::Clamp(FMath::RoundToInt(MaxZ), 0, 7);
			for (int32 Z = 1; Z <= TopZ; Z++)
			{
				G.Set(X, Y, Z, (Z == 1) ? VM_CloudShade : VM_CloudBright);
			}
		}
		FVoxMeshData Solid, Emis;
		G.BuildMesh(false, Solid, Emis);
		const FVector Centered = OriginU - Rot.RotateVector(FVector(14.f * ScaleM * 100.f, 8.f * ScaleM * 100.f, 0.f));
		SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, Centered, Rot, false);
	}

	void BuildAccentVoxelTree(
		AActor* Owner, TArray<TObjectPtr<UActorComponent>>& HoleParts,
		UMaterialInterface* VoxMat, const FVector& OriginU, const FRotator& Rot, bool bAutumn, int32 Seed, bool bOverhangBough)
	{
		// Handcrafted voxel Cherry-Blossom (Summer) or Crimson-Gold Maple (Autumn) tree with optional overhanging bough!
		FVoxelGrid G;
		G.Init(20, 22, 22, 0.43f);
		FRandomStream Rnd(Seed);
		const int32 Cx = 9, Cy = 9;
		// Gnarled trunk + roots
		G.FillBox(Cx - 1, Cy - 1, 0, Cx + 1, Cy + 1, 1, VM_TimberDark);
		G.FillBox(Cx, Cy, 1, Cx + 1, Cy + 1, 10, VM_TimberDark);
		G.Set(Cx - 1, Cy, 2, VM_Timber); G.Set(Cx + 1, Cy + 2, 1, VM_MossyRock);
		const uint8 LeafA = bAutumn ? VM_AutumnRed : VM_BlossomPink;
		const uint8 LeafB = bAutumn ? VM_AutumnGold : VM_BlossomLight;
		const uint8 LeafC = bAutumn ? VM_AutumnAmber : VM_Grass;

		auto FillCanopy = [&](float Ox, float Oy, float Oz, float Rx, float Ry, float Rz)
		{
			for (int32 Z = FMath::Max(5, (int32)(Oz - Rz)); Z <= FMath::Min(20, (int32)(Oz + Rz)); Z++)
			for (int32 Y = FMath::Max(1, (int32)(Oy - Ry)); Y <= FMath::Min(20, (int32)(Oy + Ry)); Y++)
			for (int32 X = FMath::Max(1, (int32)(Ox - Rx)); X <= FMath::Min(18, (int32)(Ox + Rx)); X++)
			{
				const float Dx = (X - Ox) / Rx;
				const float Dy = (Y - Oy) / Ry;
				const float Dz = (Z - Oz) / Rz;
				const float D2 = Dx * Dx + Dy * Dy + Dz * Dz;
				if (D2 <= 1.0f + (Hash2D(X, Y + Z * 7, Seed) - 0.5f) * 0.25f)
				{
					const float R = Hash2D(X * 3 + Z, Y * 5, Seed + 17);
					const uint8 M = (R < 0.52f) ? LeafA : ((R < 0.88f) ? LeafB : LeafC);
					G.Set(X, Y, Z, M);
				}
			}
		};
		FillCanopy((float)Cx, (float)Cy, 14.5f, 5.5f, 5.5f, 4.2f);
		FillCanopy((float)Cx - 3.f, (float)Cy + 2.f, 12.0f, 3.8f, 3.8f, 3.0f);
		FillCanopy((float)Cx + 3.f, (float)Cy - 2.f, 12.5f, 3.6f, 3.6f, 2.8f);
		if (bOverhangBough)
		{
			// Graceful overhanging bough reaching toward +Y (into upper-left tee frame without blocking corridor!)
			G.FillBox(Cx, Cy + 1, 9, Cx + 1, Cy + 7, 10, VM_TimberDark);
			FillCanopy((float)Cx + 1.f, (float)Cy + 7.5f, 12.0f, 4.2f, 4.8f, 3.0f);
		}
		FVoxMeshData Solid, Emis;
		G.BuildMesh(bAutumn, Solid, Emis);
		const FVector Centered = OriginU - Rot.RotateVector(FVector(Cx * 43.f, Cy * 43.f, 18.f));
		if (auto* Tree=SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, Centered, Rot, true))
			Tree->ComponentTags.Add(TEXT("BlockTree"));
	}
} // anonymous namespace

void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqBlockKingdomViews& OutViews)
{
	if (!Owner || !Owner->GetRootComponent()) return;

	UMaterialInterface* VoxMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelBlock.M_VoxelBlock"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UMaterialInterface* EmisMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_VoxelEmissive.M_VoxelEmissive"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UMaterialInterface* WaterMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_Water.M_Water"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UMaterialInterface* WfMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_Waterfall.M_Waterfall"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UStaticMesh* PlaneMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Plane.Plane"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	if (!VoxMat) VoxMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	if (!EmisMat) EmisMat = VoxMat;

	const FVector2D Tee2(Hole.Tee.X, Hole.Tee.Z);
	const FVector2D Pin2(Hole.Pin.X, Hole.Pin.Z);
	const FVector2D Fwd2 = (Pin2 - Tee2).GetSafeNormal();
	const FVector2D Right2(-Fwd2.Y, Fwd2.X);
	const float HoleDistM = FMath::Max(160.f, FVector2D::Distance(Tee2, Pin2));
	// Exact Unreal yaw matching Fwd2 -> local +X and Right2 -> local +Y (ZERO rotation drift on dogleg holes!)
	const float CourseYaw = FMath::RadiansToDegrees(FMath::Atan2(Fwd2.X, -Fwd2.Y));
	const float ValleyBaseY = FMath::Min(Hole.Tee.Y, Hole.Pin.Y);
	const int32 Seed = Hole.Number * 1973 + 421;
	const bool bAut = Hole.bAutumn;

	// Helper: convert (FwdM, LatM) in hole-local coordinates to Swingworld (X, Z)
	auto HoleXZ = [&](float FwdM, float LatM) -> FVector2D
	{
		return Tee2 + Fwd2 * FwdM + Right2 * LatM;
	};

	// Helper: sample playable golf surface clearances so voxel cliffs/trees NEVER intrude on fairways/greens/bunkers/tees!
	auto ClearOfPlay = [&](float Wx, float Wz, float PadM) -> bool
	{
		if (Hole.SurfaceRes <= 0 || Hole.SurfaceA.Num() < Hole.SurfaceRes * Hole.SurfaceRes * 4) return true;
		const float U = (Wx - Hole.MinX) / FMath::Max(1.f, Hole.Width);
		const float V = (Wz - Hole.MinZ) / FMath::Max(1.f, Hole.Depth);
		if (U < 0.f || U > 1.f || V < 0.f || V > 1.f) return true;
		const int32 I = FMath::Clamp(FMath::FloorToInt(U * Hole.SurfaceRes), 0, Hole.SurfaceRes - 1);
		const int32 J = FMath::Clamp(FMath::FloorToInt(V * Hole.SurfaceRes), 0, Hole.SurfaceRes - 1);
		const int32 Idx = (J * Hole.SurfaceRes + I) * 4;
		const float Fw = (Hole.SurfaceA[Idx] - 128) / 10.f;
		const float Gr = (Hole.SurfaceA[Idx + 1] - 128) / 10.f;
		const float Bk = (Hole.SurfaceA[Idx + 2] - 128) / 10.f;
		const float Te = (Hole.SurfaceA[Idx + 3] - 128) / 10.f;
		return (Fw > PadM && Gr > PadM && Bk > PadM && Te > PadM);
	};

	// =========================================================================
	// A) 3-LAYER FINE-SCALE PROCEDURAL VOXEL ALPINE MOUNTAIN RANGE (Ref 1 & Ref 3)
	//    Zero giant gray boxes! Thousands of crisp stepped voxel columns with
	//    ridged alpine peaks, rock strata, mossy ledges, grass terraces, and snow!
	// =========================================================================
	struct FMountainSampler
	{
		float FwdMin, FwdMax, LatMin, LatMax;
		int32 Gx, Gy;
		float StepM, BaseYM;
		TArray<int32> Steps;
	};
	TArray<FMountainSampler> SlopeSamplers;

	auto BuildMountainRange = [&](float FwdMin, float FwdMax, float LatMin, float LatMax,
		float StepM, float MaxPeakM, float SnowLineM, bool bCastShadow, bool bAvoidFairway, int32 LayerSeed)
	{
		const int32 Gx = FMath::Clamp(FMath::RoundToInt((FwdMax - FwdMin) / StepM), 16, 220);
		const int32 Gy = FMath::Clamp(FMath::RoundToInt((LatMax - LatMin) / StepM), 16, 220);
		const float BaseYM = ValleyBaseY - 14.f;
		TArray<int32> Steps;
		TArray<uint8> TopMats, SideMats;
		Steps.Init(-1, Gx * Gy);
		TopMats.Init(VM_Grass, Gx * Gy);
		SideMats.Init(VM_SlateMid, Gx * Gy);

		for (int32 Y = 0; Y < Gy; Y++)
		for (int32 X = 0; X < Gx; X++)
		{
			const float FwdM = FwdMin + (X + 0.5f) * StepM;
			const float LatM = LatMin + (Y + 0.5f) * StepM;
			const FVector2D W = HoleXZ(FwdM, LatM);

			// Carve a graceful scenic golf & river valley corridor through the near/mid layer
			if (bAvoidFairway)
			{
				const float ValleyCenterLat = -18.f * FMath::Sin(FMath::Clamp(FwdM / HoleDistM, 0.f, 1.f) * PI);
				const float DistFromCenter = FMath::Abs(LatM - ValleyCenterLat);
				// Keep castle cliff & village terrace open for their dedicated handcrafted meshes
				const bool bInPlayCorridor = (FwdM > -25.f && FwdM < HoleDistM + 55.f && DistFromCenter < 56.f);
				if (bInPlayCorridor || !ClearOfPlay(W.X, W.Y, 10.f)) continue;
				// Clear river channel on right flank (Lat +32..+60, Fwd 60..320)
				if (FwdM > 50.f && FwdM < 320.f && LatM > 26.f && LatM < 62.f) continue;
			}
			else
			{
				// Far range sits behind the hole & wide flanks
				if (FwdM > -80.f && FwdM < HoleDistM + 110.f && FMath::Abs(LatM) < 165.f) continue;
			}

			// Domain-warped multi-octave ridged alpine noise for natural craggy peaks & ridgelines!
			const float WarpX = Fbm2D(FwdM * 0.0045f, LatM * 0.0045f, LayerSeed + 11, 3) * 58.f;
			const float WarpY = Fbm2D(FwdM * 0.0045f + 7.3f, LatM * 0.0045f - 4.1f, LayerSeed + 29, 3) * 58.f;
			const float Ridge = RidgedFbm2D((FwdM + WarpX) * 0.0048f, (LatM + WarpY) * 0.0048f, LayerSeed + 53, 4);
			const float Broad = Fbm2D((FwdM - WarpY * 0.5f) * 0.0032f, (LatM + WarpX * 0.5f) * 0.0032f, LayerSeed + 79, 3);

			// Smooth distance envelope rising organically from the valley floor into dramatic peaks!
			float EdgeEnv = 1.f;
			if (bAvoidFairway)
			{
				const float ValleyCenterLat = -18.f * FMath::Sin(FMath::Clamp(FwdM / HoleDistM, 0.f, 1.f) * PI);
				const float DistLat = FMath::Abs(LatM - ValleyCenterLat);
				const float DistFwd = FMath::Max(0.f, FwdM - (HoleDistM + 45.f));
				const float DistOut = FMath::Max(DistLat - 52.f, DistFwd);
				EdgeEnv = FMath::SmoothStep(0.f, 105.f, DistOut);
				// Also taper outer rim slightly so it blends into Layer 2/3
				const float OuterTaper = FMath::SmoothStep(0.f, 45.f, FMath::Min(
					FMath::Min(FwdM - FwdMin, FwdMax - FwdM),
					FMath::Min(LatM - LatMin, LatMax - LatM)));
				EdgeEnv *= OuterTaper;
			}
			else
			{
				const float OuterTaper = FMath::SmoothStep(0.f, 70.f, FMath::Min(
					FMath::Min(FwdM - FwdMin, FwdMax - FwdM),
					FMath::Min(LatM - LatMin, LatMax - LatM)));
				EdgeEnv = OuterTaper;
			}

			// Asymmetric alpine ridgelines + carved scenic valley pass behind the green (no uniform circular bowl wall!)
			const float RidgeSwell = 0.78f + 0.44f * Fbm2D(FwdM * 0.0038f + 3.1f, LatM * 0.0038f - 1.9f, LayerSeed + 211, 2);
			const float SideAsym = ((LatM < 0.f) ? 1.18f : 0.84f) * RidgeSwell;
			const float PassCenter = -28.f + FMath::Sin(FwdM * 0.008f) * 24.f;
			const float PassMask = (bAvoidFairway && FwdM > HoleDistM - 20.f)
				? FMath::Lerp(0.32f, 1.0f, FMath::SmoothStep(18.f, 95.f, FMath::Abs(LatM - PassCenter)))
				: 1.0f;
			const float PeakShape = FMath::Pow(FMath::Clamp(Ridge * 0.72f + Broad * 0.42f, 0.f, 1.f), 1.38f);
			const float ElevM = PeakShape * MaxPeakM * EdgeEnv * SideAsym * PassMask;
			if (ElevM < 2.2f) continue;

			const float WorldYM = ValleyBaseY + ElevM;
			const int32 StepH = FMath::Max(0, FMath::RoundToInt((WorldYM - BaseYM) / StepM));
			Steps[Y * Gx + X] = StepH;

			// Biome & elevation-dependent material selection (Ref 1: lush grass terraces -> mossy dark slate -> alpine snow!)
			const float LocalVar = Fbm2D(FwdM * 0.03f, LatM * 0.03f, LayerSeed + 109, 2);
			const float SnowThresh = SnowLineM + (LocalVar - 0.5f) * 22.f;
			uint8 TopM = VM_Grass;
			uint8 SideM = VM_SlateDark;
			if (ElevM > SnowThresh)
			{
				TopM = VM_Snow;
				SideM = VM_SlateDark;
			}
			else if (ElevM > SnowThresh * 0.62f)
			{
				TopM = (LocalVar > 0.52f) ? VM_SlateMid : VM_MossyRock;
				SideM = VM_SlateDark;
			}
			else if (ElevM > 14.f)
			{
				if (bAut && LocalVar > 0.62f) TopM = VM_AutumnGold;
				else TopM = (LocalVar > 0.48f) ? VM_Grass : VM_GrassDark;
				SideM = (LocalVar > 0.45f) ? VM_SlateMid : VM_SlateDark;
			}
			else
			{
				TopM = (LocalVar > 0.50f) ? VM_Grass : VM_GrassDark;
				SideM = VM_MossyRock;
			}
			TopMats[Y * Gx + X] = TopM;
			SideMats[Y * Gx + X] = SideM;
		}

		FVoxMeshData Mesh;
		BuildVoxelHeightfieldMesh(Gx, Gy, StepM, BaseYM, Steps, TopMats, SideMats, bAut, Mesh);
		// Position grid in world space aligned to the hole frame
		const FVector2D OriginXZ = HoleXZ(FwdMin, LatMin);
		const FVector OriginU = Hq::ToUnreal(OriginXZ.X, 0.f, OriginXZ.Y);
		// Note: our local X is Fwd, local Y is Right; Hq::ToUnreal maps -Z->X, X->Y, so yaw = CourseYaw aligns local +X with Fwd2!
		const FRotator GridRot(0.f, CourseYaw, 0.f);
		SpawnProcMesh(Owner, HoleParts, Mesh, VoxMat, OriginU, GridRot, bCastShadow);

		if (bAvoidFairway)
		{
			SlopeSamplers.Add({ FwdMin, FwdMax, LatMin, LatMax, Gx, Gy, StepM, BaseYM, MoveTemp(Steps) });
		}
	};

	// Layer 1: Near & Mid-Ground Fine-Scale Alpine Voxel Valley Walls & Mountains (2.6m voxels — crisp Ref 1 steps!)
	BuildMountainRange(-55.f, HoleDistM + 250.f, -275.f, 275.f, 2.6f, 124.f, 84.f, true, true, Seed + 17);
	// Layer 2: Towering Far Alpine Voxel Horizon Massifs (5.0m voxels — seamless 360° alpine backdrop!)
	BuildMountainRange(HoleDistM + 95.f, HoleDistM + 690.f, -680.f, 680.f, 5.4f, 225.f, 132.f, false, false, Seed + 91);
	// Wide Left & Right distant alpine wings sealing the entire horizon
	BuildMountainRange(-160.f, HoleDistM + 320.f, -680.f, -210.f, 5.2f, 188.f, 115.f, false, false, Seed + 143);
	BuildMountainRange(-160.f, HoleDistM + 320.f,  210.f,  680.f, 5.2f, 188.f, 115.f, false, false, Seed + 197);

	// Helper: query combined voxel mountain + golf terrain height for grounding slope-climbing trees!
	auto SampleSlopeY = [&](float FwdM, float LatM, bool& bOutOnMountain) -> float
	{
		bOutOnMountain = false;
		const FVector2D W = HoleXZ(FwdM, LatM);
		float BestY = Hole.HeightAt(W.X, W.Y);
		for (const FMountainSampler& S : SlopeSamplers)
		{
			if (FwdM < S.FwdMin || FwdM >= S.FwdMax || LatM < S.LatMin || LatM >= S.LatMax) continue;
			const int32 Xi = FMath::Clamp(FMath::FloorToInt((FwdM - S.FwdMin) / S.StepM), 0, S.Gx - 1);
			const int32 Yi = FMath::Clamp(FMath::FloorToInt((LatM - S.LatMin) / S.StepM), 0, S.Gy - 1);
			const int32 H = S.Steps[Yi * S.Gx + Xi];
			if (H >= 0)
			{
				const float MY = S.BaseYM + (H + 1) * S.StepM;
				if (MY > BestY) { BestY = MY; bOutOnMountain = true; }
			}
		}
		return BestY;
	};

	// =========================================================================
	// B) MONUMENTAL MULTI-TIERED MEDIEVAL VOXEL CASTLE ON CLIFF PROMONTORY (Ref 2!)
	// =========================================================================
	const float CastFwd = FMath::Clamp(HoleDistM * 0.64f, 195.f, 275.f);
	const float CastLat = 82.f;
	const FVector2D CastXZ = HoleXZ(CastFwd, CastLat);
	const float CastBaseY = FMath::Clamp(Hole.HeightAt(CastXZ.X, CastXZ.Y) - 2.f, ValleyBaseY + 6.f, ValleyBaseY + 22.f);
	const FRotator CastRot(0.f, CourseYaw - 24.f, 0.f);
	const FVector CastOriginU = Hq::ToUnreal(CastXZ.X, CastBaseY, CastXZ.Y);
	BuildMonumentalCastle(Owner, HoleParts, VoxMat, EmisMat, CastOriginU, CastRot, bAut);

	// =========================================================================
	// C) SPARKLING TURQUOISE RIVER, STONE ARCH BRIDGE & 3-TIER WATERFALL (Ref 1 & Ref 3!)
	//    River sits cleanly ABOVE the valley ground inside stepped mossy voxel banks!
	// =========================================================================
	const float BridgeFwd = 178.f;
	const float BridgeLat = 45.f;
	const FVector2D BridgeXZ = HoleXZ(BridgeFwd, BridgeLat);
	// Seat river firmly on the real valley floor (NEVER lift to high outer mountain blocks!)
	const FVector2D MidFwXZ = HoleXZ(BridgeFwd, 12.f);
	const float ValleyFloorY = FMath::Min(ValleyBaseY + 2.2f, Hole.HeightAt(MidFwXZ.X, MidFwXZ.Y));
	const float RiverY = ValleyFloorY + 0.65f;

	// Stepped mossy voxel riverbank walls grounded deep into the valley floor (ZERO floating banks!)
	{
		const int32 BGx = 120, BGy = 32;
		const float BStep = 1.6f;
		const float BBaseY = RiverY - 12.0f;
		TArray<int32> BSteps; BSteps.Init(-1, BGx * BGy);
		TArray<uint8> BTop; BTop.Init(VM_Grass, BGx * BGy);
		TArray<uint8> BSide; BSide.Init(VM_MossyRock, BGx * BGy);
		for (int32 Y = 0; Y < BGy; Y++)
		for (int32 X = 0; X < BGx; X++)
		{
			const float RFwd = 78.f + X * BStep;
			const float RCenter = 45.f + FMath::Sin((RFwd - 84.f) / 17.f * 0.52f) * 6.5f;
			const float RLat = 20.f + Y * BStep;
			const float Dist = FMath::Abs(RLat - RCenter);
			if (Dist < 9.2f || Dist > 18.5f) continue;
			const FVector2D W = HoleXZ(RFwd, RLat);
			if (!ClearOfPlay(W.X, W.Y, 3.0f)) continue;
			const float N = Fbm2D(X * 0.22f, Y * 0.22f, 613, 2);
			const float EndTaper = FMath::SmoothStep(0.f, 14.f, (float)FMath::Min(X, BGx - 1 - X));
			const float RimH = ((Dist < 12.2f) ? (1.1f + N * 1.1f) : FMath::Max(0.2f, 1.8f - (Dist - 12.2f) * 0.30f + N * 0.6f)) * EndTaper;
			if (EndTaper < 0.12f) continue;
			BSteps[Y * BGx + X] = FMath::Max(1, FMath::RoundToInt((RiverY + RimH - BBaseY) / BStep));
			BTop[Y * BGx + X] = (Dist < 11.2f && N > 0.45f) ? VM_MossyRock : ((N > 0.5f) ? VM_Grass : VM_GrassDark);
			BSide[Y * BGx + X] = (N > 0.4f) ? VM_MossyRock : VM_SlateDark;
		}
		FVoxMeshData BankMesh;
		BuildVoxelHeightfieldMesh(BGx, BGy, BStep, BBaseY, BSteps, BTop, BSide, bAut, BankMesh);
		const FVector2D BOrig = HoleXZ(78.f, 20.f);
		SpawnProcMesh(Owner, HoleParts, BankMesh, VoxMat, Hq::ToUnreal(BOrig.X, 0.f, BOrig.Y), FRotator(0.f, CourseYaw, 0.f), true);
	}

	if (PlaneMesh && WaterMat)
	{
		// Winding reflective turquoise river channel cleanly nested between the voxel riverbanks
		for (int32 Ri = 0; Ri < 12; Ri++)
		{
			const float RFwd = 84.f + Ri * 17.f;
			const float RLat = 45.f + FMath::Sin(Ri * 0.52f) * 6.5f;
			const FVector2D RXZ = HoleXZ(RFwd, RLat);
			UStaticMeshComponent* WSeg = NewObject<UStaticMeshComponent>(Owner);
			WSeg->SetupAttachment(Owner->GetRootComponent());
			WSeg->SetMobility(EComponentMobility::Static);
			WSeg->SetStaticMesh(PlaneMesh);
			WSeg->SetMaterial(0, WaterMat);
			WSeg->SetWorldLocationAndRotation(Hq::ToUnreal(RXZ.X, RiverY, RXZ.Y), FRotator(0.f, CourseYaw + FMath::Cos(Ri * 0.52f) * 14.f, 0.f));
			WSeg->SetWorldScale3D(FVector(24.f, 22.f, 1.f));
			WSeg->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			WSeg->SetCastShadow(false);
			WSeg->RegisterComponent();
			HoleParts.Add(WSeg);
		}
	}

	// Handcrafted 0.75m fine-voxel Arched Stone Bridge crossing the river!
	BuildStoneArchBridge(Owner, HoleParts, VoxMat, EmisMat,
		Hq::ToUnreal(BridgeXZ.X, RiverY + 0.6f, BridgeXZ.Y),
		FRotator(0.f, CourseYaw + 86.f, 0.f), bAut);

	// Organic Asymmetrical S-Curving Mountainside Voxel Waterfall with Staggered Mossy Ledges & Billowing Mist!
	{
		const FVector2D WfXZ = HoleXZ(228.f, 44.f);
		FVoxelGrid WG;
		WG.Init(48, 58, 46, 1.0f);

		// 1) Broad irregular rocky mountainside bastion seamlessly rising toward the castle ridge (+Y) and mountain wall (+X)
		for (int32 Y = 1; Y < 57; Y++)
		for (int32 X = 1; X < 47; X++)
		{
			const float Xn = (float)X / 47.f;
			const float Yn = (float)Y / 57.f;
			const float LeftTaper  = FMath::SmoothStep(0.01f, 0.24f, Yn);
			const float RightTaper = FMath::SmoothStep(0.01f, 0.18f, 1.f - Yn);
			const float CastleRise = FMath::Lerp(0.62f, 1.24f, Yn);
			const float BackRise   = FMath::SmoothStep(0.04f, 0.85f, Xn);
			const float CragN = RidgedFbm2D(X * 0.085f + 1.4f, Y * 0.085f - 2.1f, 811, 3);
			const float RoughN = Fbm2D(X * 0.17f, Y * 0.17f, 823, 3);

			// Staggered organic cliff height (asymmetric ledges, NO flat uniform tiers or trapezoid silhouette!)
			float RawH = (BackRise * 34.f * CastleRise + CragN * 11.f + (RoughN - 0.5f) * 6.5f) * LeftTaper * RightTaper;

			// S-curving main cascade gorge + mid-cliff pool shelf + split side veil around mossy rock outcrop
			const float MainY = 26.f + FMath::Sin(Xn * 4.8f - 0.4f) * 5.2f;
			const float MainD = FMath::Abs((float)Y - MainY);
			const bool bMainGorge = (X >= 9 && X <= 42 && MainD < (3.8f + FMath::Sin(Xn * 7.f) * 0.9f));

			// Secondary delicate split cascade curving to the castle side (splits at X=28, Y=37)
			const float VeilY = 38.5f + FMath::Cos(Xn * 4.2f) * 2.6f;
			const float VeilD = FMath::Abs((float)Y - VeilY);
			const bool bVeilGorge = (X >= 11 && X <= 36 && VeilD < 2.1f);

			// Carve a natural sunken turquoise plunge pool basin at the front base (X=2..14, Y=16..42)
			const float Pdx = ((float)X - 7.5f) / 7.5f;
			const float Pdy = ((float)Y - 29.0f) / 15.0f;
			if (Pdx * Pdx + Pdy * Pdy < 1.0f) RawH = FMath::Min(RawH, 2.f);

			if (bMainGorge)
			{
				// Staggered organic drop profile: upper lip (X>30), mid-cliff turquoise pool shelf (X=19..24), lower plunge (X<16)
				if (X >= 31) RawH = FMath::Min(RawH, 31.f + (RoughN - 0.5f) * 2.f);
				else if (X >= 19) RawH = FMath::Min(RawH, 17.5f + (RoughN - 0.5f) * 2.5f);
				else RawH = FMath::Min(RawH, 6.5f + (RoughN - 0.5f) * 1.5f);
			}
			else if (bVeilGorge)
			{
				// Asymmetric higher shelf on the castle side so left & right drops NEVER align horizontally!
				if (X >= 25) RawH = FMath::Min(RawH, 24.5f + (RoughN - 0.5f) * 2.f);
				else RawH = FMath::Min(RawH, 10.5f + (RoughN - 0.5f) * 1.5f);
			}

			const int32 H = FMath::Clamp(FMath::RoundToInt(RawH), 0, 43);
			if (H <= 0) continue;

			const bool bWet = (MainD < 6.2f || VeilD < 3.8f || (Pdx * Pdx + Pdy * Pdy < 1.35f));
			for (int32 Z = 0; Z <= H; Z++)
			{
				uint8 M = VM_SlateMid;
				if (Z == H)
				{
					if (bWet) M = (Hash2D(X, Y, 911) < 0.58f) ? VM_MossyRock : VM_WetRock;
					else M = (Hash2D(X, Y, 919) < 0.35f) ? VM_MossyRock : ((Hash2D(X, Y, 923) < 0.68f) ? VM_Grass : VM_GrassDark);
				}
				else if (Z == H - 1 && !bWet) M = VM_Dirt;
				else
				{
					const float R = Hash2D(X * 3 + Z, Y * 5, 937);
					M = bWet ? ((R < 0.58f) ? VM_WetRock : VM_MossyRock) : ((R < 0.38f) ? VM_SlateDark : ((R < 0.80f) ? VM_SlateMid : VM_SlateLight));
				}
				WG.Set(X, Y, Z, M);
			}
		}

		// 2) Sculpt organic S-curving 3D water sheets, foaming mid-cliff pools & billowing mist clouds!
		auto PourOrganicFall = [&](float BaseY, float HalfW, int32 XStart, int32 XEnd, float Freq, float Phase, float Amp, int32 CSeed)
		{
			int32 PrevTopZ = 34;
			for (int32 X = XEnd; X >= XStart; X--)
			{
				const float Xn = (float)X / 47.f;
				const float Cy = BaseY + FMath::Sin(Xn * Freq + Phase) * Amp;
				int32 ShelfZ = 3;
				const int32 YiC = FMath::Clamp(FMath::RoundToInt(Cy), 2, 55);
				for (int32 Z = 42; Z >= 1; Z--) { if (WG.Get(X, YiC, Z) != VM_Air) { ShelfZ = Z; break; } }
				const int32 WaterTop = FMath::Clamp(ShelfZ + 1, 4, 38);
				const int32 FallBot = FMath::Max(4, FMath::Min(WaterTop, PrevTopZ));
				const int32 FallTop = FMath::Max(WaterTop, PrevTopZ);
				const bool bSteepDrop = (FallTop - FallBot) >= 3;

				for (int32 Y = FMath::Max(2, FMath::FloorToInt(Cy - HalfW)); Y <= FMath::Min(55, FMath::CeilToInt(Cy + HalfW)); Y++)
				{
					const float Edge = FMath::Abs((float)Y - Cy) / FMath::Max(0.5f, HalfW);
					// Organic irregular edges (skip occasional outer blocks so water edge isn't ruler-straight!)
					if (Edge > 0.82f && Hash2D(X * 3, Y * 5, CSeed + 19) < 0.45f) continue;
					for (int32 Z = FallBot; Z <= FallTop; Z++)
					{
						const float R = Hash2D(X * 7 + Z * 3, Y * 11, CSeed);
						uint8 WM = VM_WaterDeep;
						if (bSteepDrop && (Edge > 0.60f || R > 0.62f)) WM = VM_WaterMist;
						else if (R > 0.34f) WM = VM_WaterBright;
						if (Z <= FallBot + 1 && bSteepDrop && R > 0.30f) WM = VM_Foam;
						WG.Set(X, Y, Z, WM);
					}
					// Billowing splash foam & rising mist puffs at every cascade landing!
					if (bSteepDrop && X > 3)
					{
						if (Hash2D(X, Y, CSeed + 51) > 0.20f) { WG.Set(X - 1, Y, FallBot, VM_Foam); WG.Set(X - 1, Y, FallBot + 1, VM_Foam); }
						if (Hash2D(X, Y, CSeed + 79) > 0.42f) { WG.Set(X - 2, Y, FallBot + 1, VM_WaterMist); WG.Set(X - 1, Y, FallBot + 2, VM_WaterMist); }
						if (Hash2D(X, Y, CSeed + 97) > 0.68f) WG.Set(X - 2, Y, FallBot + 3, VM_WaterMist);
					}
				}
				PrevTopZ = WaterTop;
			}
		};
		PourOrganicFall(26.f, 3.6f, 9, 42, 4.8f, -0.4f, 5.2f, 2101);
		PourOrganicFall(38.5f, 1.8f, 11, 36, 4.2f, 1.57f, 2.6f, 2201);

		// 3) Billowing organic mist & whitewater foam cloud around the natural plunge pool
		for (int32 Y = 15; Y <= 43; Y++)
		for (int32 X = 5; X <= 13; X++)
		{
			const float R = Hash2D(X * 5, Y * 7, 2409);
			const bool bNearSplash = (X >= 7 && X <= 12) && (FMath::Abs(Y - 25) <= 6 || FMath::Abs(Y - 38) <= 3);
			if (bNearSplash)
			{
				if (R > 0.22f) { WG.Set(X, Y, 4, VM_Foam); WG.Set(X, Y, 5, VM_Foam); }
				if (R > 0.48f) WG.Set(X, Y, 6, VM_WaterMist);
				if (R > 0.74f) WG.Set(X, Y, 7, VM_WaterMist);
			}
		}

		FVoxMeshData Solid, Emis;
		WG.BuildMesh(bAut, Solid, Emis);
		const FRotator WfRot(0.f, CourseYaw - 12.f, 0.f);
		const FVector WfOriginU = Hq::ToUnreal(WfXZ.X, RiverY - 4.2f, WfXZ.Y);
		const FVector WfCentered = WfOriginU - WfRot.RotateVector(FVector(1600.f, 2900.f, 0.f));
		SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, WfCentered, WfRot, true);

		// Sparkling natural turquoise plunge pool merging seamlessly into the valley river
		if (PlaneMesh && WaterMat)
		{
			UStaticMeshComponent* Pool = NewObject<UStaticMeshComponent>(Owner);
			Pool->SetupAttachment(Owner->GetRootComponent());
			Pool->SetMobility(EComponentMobility::Static);
			Pool->SetStaticMesh(PlaneMesh);
			Pool->SetMaterial(0, WaterMat);
			Pool->SetWorldLocationAndRotation(Hq::ToUnreal(WfXZ.X, RiverY + 0.05f, WfXZ.Y) + WfRot.RotateVector(FVector(-920.f, 0.f, 0.f)), WfRot);
			Pool->SetWorldScale3D(FVector(38.f, 40.f, 1.f));
			Pool->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Pool->SetCastShadow(false);
			Pool->RegisterComponent();
			HoleParts.Add(Pool);
		}
	}

	// =========================================================================
	// D) CLUSTERED MEDIEVAL VOXEL VILLAGE ALONG THE RIVER & SLOPE (Ref 2 & Ref 4!)
	// =========================================================================
	auto SpawnProp = [&](const TCHAR* Path, const FVector2D& XZ, float YOff, float TargetHM, float YawDeg, bool bShadow = true)
	{
		UStaticMesh* M = LoadObject<UStaticMesh>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!M) return;
		const FBox B = M->GetBoundingBox();
		const float BoxH = FMath::Max(20.f, (float)(B.Max.Z - B.Min.Z));
		const float Sc = (TargetHM * 100.f) / BoxH;
		bool bOnMtn = false;
		const float FwdProj = FVector2D::DotProduct(XZ - Tee2, Fwd2);
		const float LatProj = FVector2D::DotProduct(XZ - Tee2, Right2);
		const float GY = SampleSlopeY(FwdProj, LatProj, bOnMtn);
		FVector Loc = Hq::ToUnreal(XZ.X, GY + YOff, XZ.Y);
		Loc.Z += -B.Min.Z * Sc;
		UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(Owner);
		C->SetupAttachment(Owner->GetRootComponent());
		C->SetMobility(EComponentMobility::Static);
		C->SetStaticMesh(M);
		if (Hole.Season.Active || Hole.IsStylizedGolf()) ApplyScannedMaterials(C);
		C->SetWorldLocationAndRotation(Loc, FRotator(0.f, YawDeg, 0.f));
		C->SetWorldScale3D(FVector(Sc));
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->SetCastShadow(bShadow);
		C->RegisterComponent();
		HoleParts.Add(C);
	};

	// 12 Custom Fine-Voxel Half-Timbered Medieval Cottages clustered organically below the castle & along the river!
	struct FCottagePos { float Fwd, Lat, YawOff; int32 Var; };
	const FCottagePos Cottages[] = {
		{ 142.f, 66.f,  -75.f, 1 },
		{ 156.f, 72.f,  -95.f, 2 },
		{ 170.f, 70.f,  -80.f, 0 },
		{ 186.f, 68.f,  -105.f, 1 },
		{ 150.f, 86.f,  -65.f, 2 },
		{ 166.f, 90.f,  -85.f, 1 },
		{ 182.f, 88.f,  -100.f, 0 },
		{ 198.f, 84.f,  -88.f, 2 },
		{ 214.f, 88.f,  -76.f, 1 },
		{ 230.f, 92.f,  -95.f, 0 },
		{ 132.f, 78.f,  -60.f, 1 },
		{ 144.f, 96.f,  -70.f, 2 },
		{ 162.f, 104.f, -88.f, 1 },
		{ 178.f, 102.f, -94.f, 0 },
		{ 196.f, 100.f, -82.f, 2 },
		{ 212.f, 104.f, -72.f, 1 },
		{ 244.f, 76.f,  -110.f, 2 },
		{ 258.f, 72.f,  -98.f, 1 },
		{ 160.f, 24.f,   75.f, 2 }, // riverside inn on the near bank!
		{ 146.f, 26.f,   88.f, 1 }, // riverside baker cottage!
	};
	for (const FCottagePos& CP : Cottages)
	{
		const FVector2D XZ = HoleXZ(CP.Fwd, CP.Lat);
		if (!ClearOfPlay(XZ.X, XZ.Y, 6.f)) continue;
		bool bOnMtn = false;
		const float GY = SampleSlopeY(CP.Fwd, CP.Lat, bOnMtn);
		BuildHalfTimberCottage(Owner, HoleParts, VoxMat, EmisMat,
			Hq::ToUnreal(XZ.X, GY, XZ.Y), FRotator(0.f, CourseYaw + CP.YawOff, 0.f), bAut, CP.Var);
	}

	// Complement with our richest handcrafted local voxel medieval buildings & spinning windmill!
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_Cabin_A.SM_Cabin_A"), HoleXZ(144.f, 48.f), -0.3f, 8.5f, CourseYaw - 70.f);
	SpawnProp(TEXT("/Game/VoxelHalloween/Meshes/SM_Farmhouse.SM_Farmhouse"), HoleXZ(224.f, 76.f), -0.3f, 10.5f, CourseYaw - 95.f);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_Watchtower.SM_Watchtower"), HoleXZ(132.f, 56.f), -0.3f, 13.5f, CourseYaw - 45.f);
	SpawnProp(TEXT("/Game/VoxelHalloween/Meshes/SM_Bell_Tower.SM_Bell_Tower"), HoleXZ(182.f, 74.f), -0.3f, 15.0f, CourseYaw - 80.f);

	// Animated spinning low-poly windmill on a terraced hill overlooking the village!
	if (USkeletalMesh* WmMesh = LoadObject<USkeletalMesh>(nullptr, TEXT("/Game/Fab/Voxel/Windmill/low_poly_windmill/SkeletalMeshes/low_poly_windmill.low_poly_windmill"), nullptr, LOAD_NoWarn | LOAD_Quiet))
	{
		const FVector2D WmXZ = HoleXZ(118.f, 66.f);
		bool bOnMtn = false;
		const float WmY = SampleSlopeY(118.f, 66.f, bOnMtn);
		const FBox B = WmMesh->GetBounds().GetBox();
		const float Sc = 1850.f / FMath::Max(50.f, (float)(B.Max.Z - B.Min.Z));
		FVector Loc = Hq::ToUnreal(WmXZ.X, WmY - 0.5f, WmXZ.Y);
		Loc.Z += -B.Min.Z * Sc;
		USkeletalMeshComponent* Wm = NewObject<USkeletalMeshComponent>(Owner);
		Wm->SetupAttachment(Owner->GetRootComponent());
		Wm->SetSkeletalMesh(WmMesh);
		Wm->SetWorldLocationAndRotation(Loc, FRotator(0.f, CourseYaw - 125.f, 0.f));
		Wm->SetWorldScale3D(FVector(Sc));
		Wm->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Wm->SetCastShadow(true);
		Wm->RegisterComponent();
		if (UAnimationAsset* Anim = LoadObject<UAnimationAsset>(nullptr, TEXT("/Game/Fab/Voxel/Windmill/low_poly_windmill/SkeletalMeshes/low_poly_windmill_Anim.low_poly_windmill_Anim"), nullptr, LOAD_NoWarn | LOAD_Quiet))
			Wm->PlayAnimation(Anim, true);
		HoleParts.Add(Wm);
	}

	// Village square living details: market stalls, well, tents, lanterns, carts, barrels, hay bales!
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_Well.SM_Well"), HoleXZ(174.f, 64.f), -0.15f, 3.6f, CourseYaw);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_MarketStall.SM_MarketStall"), HoleXZ(168.f, 66.f), -0.15f, 3.8f, CourseYaw - 85.f);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_MarketStall.SM_MarketStall"), HoleXZ(180.f, 64.f), -0.15f, 3.8f, CourseYaw - 95.f);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_Tent_Red.SM_Tent_Red"), HoleXZ(152.f, 64.f), -0.15f, 4.2f, CourseYaw - 60.f);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_Tent_Green.SM_Tent_Green"), HoleXZ(198.f, 64.f), -0.15f, 4.0f, CourseYaw - 110.f);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_Cart.SM_Cart"), HoleXZ(166.f, 63.f), -0.12f, 2.2f, CourseYaw + 20.f);
	SpawnProp(TEXT("/Game/VoxelHalloween/Meshes/SM_Hay_Wagon.SM_Hay_Wagon"), HoleXZ(128.f, 62.f), -0.15f, 3.0f, CourseYaw - 40.f);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_CrateStack.SM_CrateStack"), HoleXZ(171.f, 61.f), -0.12f, 2.2f, CourseYaw + 15.f);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_Barrel.SM_Barrel"), HoleXZ(173.f, 62.f), -0.10f, 1.3f, CourseYaw);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_LanternPost.SM_LanternPost"), HoleXZ(175.f, 60.f), -0.15f, 4.4f, CourseYaw);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_LanternPost.SM_LanternPost"), HoleXZ(162.f, 62.f), -0.15f, 4.4f, CourseYaw);
	SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_LanternPost.SM_LanternPost"), HoleXZ(188.f, 61.f), -0.15f, 4.4f, CourseYaw);

	// =========================================================================
	// E) DENSE LAYERED VOXEL FORESTS CLIMBING THE MOUNTAIN SLOPES (Ref 1 & Ref 2!)
	//    Zero empty flat lawn! Hundreds of HISM voxel pines & oaks climbing the
	//    terraced voxel mountain slopes + lush deciduous fairway corridors +
	//    rich micro-scale bushes, flowers, grass tufts, mushrooms & mossy rocks!
	// =========================================================================
	struct FHismPool
	{
		UStaticMesh* Mesh = nullptr;
		FBox Box;
		UHierarchicalInstancedStaticMeshComponent* Comp = nullptr;
		TArray<FTransform> Xforms;
	};

	auto MakePool = [&](const TCHAR* Path, bool bShadow, float CullEndM = 0.f) -> FHismPool
	{
		FHismPool P;
		P.Mesh = LoadObject<UStaticMesh>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!P.Mesh) return P;
		P.Box = P.Mesh->GetBoundingBox();
		UHierarchicalInstancedStaticMeshComponent* H = NewObject<UHierarchicalInstancedStaticMeshComponent>(Owner);
		H->SetupAttachment(Owner->GetRootComponent());
		H->SetMobility(EComponentMobility::Static);
		H->SetStaticMesh(P.Mesh);
		if (Hole.Season.Active || Hole.IsStylizedGolf()) ApplyScannedMaterials(H);
		H->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		H->SetCastShadow(bShadow);
		H->bReceivesDecals = false;
		H->SetCanEverAffectNavigation(false);
		if (CullEndM > 0.f) H->SetCullDistances(0, FMath::RoundToInt(CullEndM * 100.f));
		H->RegisterComponent();
		HoleParts.Add(H);
		P.Comp = H;
		return P;
	};

	auto PushToPool = [&Hole](FHismPool& P, const FVector2D& XZ, float GroundY, float TargetHM, float YawDeg, float SinkM)
	{
		if (!P.Comp) return;
		if (TargetHM >= ((Hole.Season.Active || Hole.IsStylizedGolf()) ? 2.5f : 3.0f) && !Hole.IsClearOfPlayable(XZ.X, XZ.Y, FMath::Clamp(TargetHM * 0.85f, 14.f, 22.f))) return;
		const float BoxH = FMath::Max(20.f, (float)(P.Box.Max.Z - P.Box.Min.Z));
		const float Sc = (TargetHM * 100.f) / BoxH;
		if (Hole.IsStylizedGolf() && TargetHM >= 2.5f)
		{
			const float Radius = float(FMath::Max(P.Box.GetExtent().X, P.Box.GetExtent().Y)) * Sc / 100.f;
			if (!Hole.IsClearOfPlayable(XZ.X, XZ.Y, Radius + 6.f)) return;
		}
		FVector Loc = Hq::ToUnreal(XZ.X, GroundY - SinkM, XZ.Y);
		Loc.Z += -P.Box.Min.Z * Sc;
		P.Xforms.Add(FTransform(FRotator(0.f, YawDeg, 0.f), Loc, FVector(Sc)));
	};

	auto FlushPool = [](FHismPool& P)
	{
		if (P.Comp && P.Xforms.Num() > 0)
		{
			P.Comp->AddInstances(P.Xforms, false, true, false);
			P.Comp->MarkRenderStateDirty();
		}
	};

	// Alpine Pine Pools (for mountain slopes — Ref 1!)
	TArray<FHismPool> PinePools;
	PinePools.Add(MakePool(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_L.SM_Pine_L"), true, 900.f));
	PinePools.Add(MakePool(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_L_B.SM_Pine_L_B"), true, 900.f));
	PinePools.Add(MakePool(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_M.SM_Pine_M"), true, 900.f));
	PinePools.Add(MakePool(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_M_B.SM_Pine_M_B"), true, 900.f));
	PinePools.Add(MakePool(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_S.SM_Pine_S"), false, 700.f));

	TArray<FHismPool> SnowPinePools;
	SnowPinePools.Add(MakePool(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_L_Snow.SM_Pine_L_Snow"), false, 1100.f));
	SnowPinePools.Add(MakePool(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_M_Snow.SM_Pine_M_Snow"), false, 1100.f));

	// Deciduous Forest Pools (Summer lush emerald oaks/birches vs Autumn blazing orange/red/gold!)
	TArray<FHismPool> DecidPools;
	if (bAut)
	{
		DecidPools.Add(MakePool(TEXT("/Game/VoxelHalloween/Meshes/SM_Tree_Autumn_Orange.SM_Tree_Autumn_Orange"), true, 850.f));
		DecidPools.Add(MakePool(TEXT("/Game/VoxelHalloween/Meshes/SM_Tree_Autumn_Red.SM_Tree_Autumn_Red"), true, 850.f));
		DecidPools.Add(MakePool(TEXT("/Game/VoxelHalloween/Meshes/SM_Tree_Autumn_Yellow.SM_Tree_Autumn_Yellow"), true, 850.f));
		DecidPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_A.SM_Birch_A"), true, 850.f));
	}
	else
	{
		DecidPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_A.SM_Oak_A"), true, 850.f));
		DecidPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_B.SM_Oak_B"), true, 850.f));
		DecidPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_A.SM_Birch_A"), true, 850.f));
		DecidPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_B.SM_Birch_B"), true, 850.f));
		DecidPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_AppleTree.SM_AppleTree"), true, 850.f));
	}

	// Micro-Scale Undergrowth Pools (bushes, flowers, grass tufts, mushrooms, mossy boulders, reeds!)
	TArray<FHismPool> BushPools;
	BushPools.Add(MakePool(bAut ? TEXT("/Game/VoxelHalloween/Meshes/SM_Bush_Autumn.SM_Bush_Autumn") : TEXT("/Game/VoxelMeadow/Meshes/SM_Bush_Wild.SM_Bush_Wild"), false, 360.f));
	BushPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Bush_Lilac.SM_Bush_Lilac"), false, 360.f));

	TArray<FHismPool> FlowerPools;
	FlowerPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Blue.SM_Flowers_Blue"), false, 240.f));
	FlowerPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Daisy.SM_Flowers_Daisy"), false, 240.f));
	FlowerPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Lavender.SM_Flowers_Lavender"), false, 240.f));
	FlowerPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Wild.SM_Flowers_Wild"), false, 240.f));
	FlowerPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Grass_Tuft_A.SM_Grass_Tuft_A"), false, 220.f));
	FlowerPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Mushrooms_Red.SM_Mushrooms_Red"), false, 200.f));

	TArray<FHismPool> RockPools;
	RockPools.Add(MakePool(TEXT("/Game/VoxelHalloween/Meshes/SM_Boulder_Mossy.SM_Boulder_Mossy"), true, 420.f));
	RockPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Rock_Large.SM_Rock_Large"), true, 420.f));
	RockPools.Add(MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Rock_Meadow.SM_Rock_Meadow"), false, 360.f));

	FHismPool ReedPool = MakePool(TEXT("/Game/VoxelWinter/Meshes/SM_Reeds.SM_Reeds"), false, 320.f);
	FHismPool AutumnExtraPool = bAut
		? MakePool(TEXT("/Game/VoxelHalloween/Meshes/SM_Pumpkin_Large.SM_Pumpkin_Large"), false, 260.f)
		: MakePool(TEXT("/Game/VoxelMeadow/Meshes/SM_Log_Fallen.SM_Log_Fallen"), false, 260.f);

	FRandomStream FDice(Seed + 881);

	// 1) Dense Alpine Pine & Deciduous Forests CLIMBING BOTH VOXEL MOUNTAIN SLOPES (Ref 1 & Ref 2!)
	//    Sample directly across the voxel mountain grid so EVERY terrace on left, right & back slopes is richly forested!
	for (const FMountainSampler& S : SlopeSamplers)
	{
		for (int32 Yi = 2; Yi < S.Gy - 2; Yi += 2)
		for (int32 Xi = 2; Xi < S.Gx - 2; Xi += 2)
		{
			const int32 H = S.Steps[Yi * S.Gx + Xi];
			if (H < 0) continue;
			const float FwdM = S.FwdMin + (Xi + FDice.FRandRange(0.1f, 1.8f)) * S.StepM;
			const float LatM = S.LatMin + (Yi + FDice.FRandRange(0.1f, 1.8f)) * S.StepM;
			if (FMath::Abs(FwdM - CastFwd) < 30.f && FMath::Abs(LatM - CastLat) < 30.f) continue;
			if (FwdM > 70.f && FwdM < 290.f && LatM > 32.f && LatM < 58.f) continue;
			const float GY = S.BaseYM + (H + 1) * S.StepM;
			const float RelH = GY - ValleyBaseY;
			if (RelH > 92.f) continue;
			const float Clump = Fbm2D(FwdM * 0.025f, LatM * 0.025f, Seed + 313, 2);
			// Denser on lower/mid slopes, alpine clusters higher up (exact Ref 1 rhythm!)
			const float Prob = (RelH < 46.f) ? 0.56f : ((RelH < 72.f) ? 0.34f : 0.18f);
			if (Clump < 0.24f || FDice.FRand() > Prob) continue;
			const FVector2D XZ = HoleXZ(FwdM, LatM);
			const float Yaw = FDice.FRandRange(0.f, 360.f);
			if (RelH > 58.f && SnowPinePools.Num() > 0)
			{
				const int32 V = FDice.RandRange(0, SnowPinePools.Num() - 1);
				PushToPool(SnowPinePools[V], XZ, GY, FDice.FRandRange(10.5f, 18.5f), Yaw, 1.5f);
			}
			else if (RelH > 22.f || FDice.FRand() < 0.56f)
			{
				const int32 V = FDice.RandRange(0, PinePools.Num() - 1);
				PushToPool(PinePools[V], XZ, GY, FDice.FRandRange(12.f, 22.f), Yaw, 1.2f);
			}
			else
			{
				const int32 V = FDice.RandRange(0, DecidPools.Num() - 1);
				PushToPool(DecidPools[V], XZ, GY, FDice.FRandRange(10.5f, 18.f), Yaw, 0.9f);
			}
		}
	}

	// 1B) Lush Foreground & Fairway-Flank Forest Groves (framing Tee 1, Enchanted Forest View & Castle Base!)
	for (int32 i = 0; i < 650; i++)
	{
		const float FwdM = FDice.FRandRange(8.f, HoleDistM + 85.f);
		const float Side = (i % 2 == 0) ? -1.f : 1.f;
		const float LatM = Side * FDice.FRandRange(16.f, 92.f);
		if (FMath::Abs(FwdM - CastFwd) < 28.f && FMath::Abs(LatM - CastLat) < 28.f) continue;
		if (FwdM > 70.f && FwdM < 290.f && LatM > 33.f && LatM < 57.f) continue;
		const FVector2D XZ = HoleXZ(FwdM, LatM);
		if (!ClearOfPlay(XZ.X, XZ.Y, 4.2f)) continue;
		bool bOnMtn = false;
		const float GY = SampleSlopeY(FwdM, LatM, bOnMtn);
		const float Yaw = FDice.FRandRange(0.f, 360.f);
		if (FDice.FRand() < 0.44f)
		{
			const int32 V = FDice.RandRange(0, PinePools.Num() - 1);
			PushToPool(PinePools[V], XZ, GY, FDice.FRandRange(10.f, 19.f), Yaw, 0.9f);
		}
		else
		{
			const int32 V = FDice.RandRange(0, DecidPools.Num() - 1);
			PushToPool(DecidPools[V], XZ, GY, FDice.FRandRange(8.5f, 16.5f), Yaw, 0.6f);
		}
	}

	// 2) Lush Forest Corridors & Micro-Scale Undergrowth framing Tee 1, Fairway, Village & River!
	for (int32 i = 0; i < 1600; i++)
	{
		const float FwdM = FDice.FRandRange(-12.f, HoleDistM + 60.f);
		const float Side = (i % 2 == 0) ? -1.f : 1.f;
		const float LatM = Side * FDice.FRandRange(18.f, 118.f);
		if (FwdM > 56.f && FwdM < 322.f && LatM > 20.f && LatM < 68.f) continue;
		const FVector2D XZ = HoleXZ(FwdM, LatM);
		if (!ClearOfPlay(XZ.X, XZ.Y, 3.0f)) continue;

		bool bOnMtn = false;
		const float GY = SampleSlopeY(FwdM, LatM, bOnMtn);
		if (GY - ValleyBaseY > 36.f) continue;
		const float Yaw = FDice.FRandRange(0.f, 360.f);
		const float R = FDice.FRand();
		if (R < 0.24f)
		{
			const int32 V = FDice.RandRange(0, BushPools.Num() - 1);
			PushToPool(BushPools[V], XZ, GY, FDice.FRandRange(1.4f, 3.2f), Yaw, 0.20f);
		}
		else if (R < 0.76f)
		{
			const int32 V = FDice.RandRange(0, FlowerPools.Num() - 1);
			PushToPool(FlowerPools[V], XZ, GY, FDice.FRandRange(0.65f, 1.55f), Yaw, 0.08f);
		}
		else if (R < 0.92f)
		{
			const int32 V = FDice.RandRange(0, RockPools.Num() - 1);
			PushToPool(RockPools[V], XZ, GY, FDice.FRandRange(1.2f, 3.8f), Yaw, 0.35f);
		}
		else
		{
			PushToPool(AutumnExtraPool, XZ, GY, FDice.FRandRange(0.9f, 1.8f), Yaw, 0.12f);
		}
	}

	// 3) Riverbank Reeds & Mossy Boulders hugging both shores of the turquoise river!
	for (int32 Ri = 0; Ri < 140; Ri++)
	{
		const float RFwd = 66.f + (float)Ri * 1.82f;
		const float RCenter = 44.f + FMath::Sin((RFwd - 68.f) / 21.f * 0.55f) * 8.5f;
		const float BankSign = (Ri % 2 == 0) ? -1.f : 1.f;
		const float RLat = RCenter + BankSign * FDice.FRandRange(9.5f, 13.5f);
		const FVector2D XZ = HoleXZ(RFwd, RLat);
		PushToPool(ReedPool, XZ, RiverY, FDice.FRandRange(1.6f, 2.8f), FDice.FRandRange(0.f, 360.f), 0.25f);
		if (Ri % 3 == 0)
		{
			const int32 V = Ri % RockPools.Num();
			PushToPool(RockPools[V], XZ, RiverY + 0.1f, FDice.FRandRange(1.8f, 3.6f), FDice.FRandRange(0.f, 360.f), 0.45f);
		}
	}

	for (FHismPool& P : PinePools) FlushPool(P);
	for (FHismPool& P : SnowPinePools) FlushPool(P);
	for (FHismPool& P : DecidPools) FlushPool(P);
	for (FHismPool& P : BushPools) FlushPool(P);
	for (FHismPool& P : FlowerPools) FlushPool(P);
	for (FHismPool& P : RockPools) FlushPool(P);
	FlushPool(ReedPool);
	FlushPool(AutumnExtraPool);

	// =========================================================================
	// F) HERO ELEVATED TEE 1 VOXEL DECK, FOREGROUND FRAMING, ACCENT TREES & 3D VOXEL CLOUDS
	// =========================================================================
	{
		const float TeeY = Hole.HeightAt(Hole.Tee.X, Hole.Tee.Z);

		// 1) Compact refined medieval voxel tee markers (small, crisp, never oversized!)
		if (Hole.PlayerTees.IsEmpty())
		{
			const FVector2D TeeL = HoleXZ(3.2f, -2.5f);
			const FVector2D TeeR = HoleXZ(3.2f,  2.5f);
			BuildMedievalTeeMarker(Owner, HoleParts, VoxMat, EmisMat,
				Hq::ToUnreal(TeeL.X, Hole.HeightAt(TeeL.X, TeeL.Y), TeeL.Y), FRotator(0.f, CourseYaw, 0.f), bAut);
			BuildMedievalTeeMarker(Owner, HoleParts, VoxMat, EmisMat,
				Hq::ToUnreal(TeeR.X, Hole.HeightAt(TeeR.X, TeeR.Y), TeeR.Y), FRotator(0.f, CourseYaw, 0.f), bAut);
		}

		// 2) Stepped mossy stone-block retaining wall & exposed dirt/grass voxel ledges framing Tee 1 shoulders!
		{
			FVoxelGrid TG;
			TG.Init(18, 28, 12, 0.50f);
			for (int32 Y = 0; Y < 28; Y++)
			for (int32 X = 0; X < 18; X++)
			{
				const float Dy = FMath::Abs((float)Y - 13.5f);
				// Only build retaining walls on the front lip (X >= 11) and outer left/right flanks (Dy >= 9.5)
				const bool bFlank = (Dy >= 9.2f && Dy <= 13.5f && X >= 2 && X <= 15);
				const bool bFrontLip = (X >= 12 && X <= 16 && Dy <= 11.5f);
				if (!bFlank && !bFrontLip) continue;
				int32 TopZ = 7;
				if (bFrontLip) TopZ = FMath::Max(1, 7 - (X - 11) * 2);
				else TopZ = FMath::Max(2, 8 - FMath::RoundToInt((Dy - 9.2f) * 1.4f));
				for (int32 Z = 0; Z <= TopZ; Z++)
				{
					uint8 M = VM_CastleStoneDark;
					if (Z == TopZ) M = (Hash2D(X, Y, 301) < 0.65f) ? VM_Grass : VM_MossyRock;
					else if (Z == TopZ - 1) M = (Hash2D(X, Y, 307) < 0.60f) ? VM_Dirt : VM_MossyRock;
					else M = ((X + Y + Z) & 1) == 0 ? VM_CastleStoneDark : VM_CastleStone;
					TG.Set(X, Y, Z, M);
				}
			}
			FVoxMeshData Solid, Emis;
			TG.BuildMesh(bAut, Solid, Emis);
			const FRotator TRot(0.f, CourseYaw, 0.f);
			const FVector TOrg = Hq::ToUnreal(Hole.Tee.X, TeeY - 4.25f, Hole.Tee.Z);
			const FVector TCentered = TOrg - TRot.RotateVector(FVector(50.f, 700.f, 0.f));
			SpawnProcMesh(Owner, HoleParts, Solid, VoxMat, TCentered, TRot, true);
		}

		// 3) Compact mossy stone-block pillars topped with warm glowing amber voxel lanterns framing Tee 1!
		const FVector2D PilL = HoleXZ(8.2f, -5.4f);
		const FVector2D PilR = HoleXZ(8.2f,  5.4f);
		BuildTeeLanternPillar(Owner, HoleParts, VoxMat, EmisMat,
			Hq::ToUnreal(PilL.X, Hole.HeightAt(PilL.X, PilL.Y), PilL.Y), FRotator(0.f, CourseYaw, 0.f), bAut);
		BuildTeeLanternPillar(Owner, HoleParts, VoxMat, EmisMat,
			Hq::ToUnreal(PilR.X, Hole.HeightAt(PilR.X, PilR.Y), PilR.Y), FRotator(0.f, CourseYaw, 0.f), bAut);

		// 4) Low timber post-and-rail voxel fences flanking the elevated tee shoulders
		for (const float Side : { -1.f, 1.f })
		{
			SpawnProp(TEXT("/Game/VoxelMeadow/Meshes/SM_Mod_Fence_Wood.SM_Mod_Fence_Wood"), HoleXZ(7.8f, Side * 6.0f), -0.05f, 1.05f, CourseYaw + Side * 20.f);
			SpawnProp(TEXT("/Game/VoxelMeadow/Meshes/SM_Mod_Fence_Wood.SM_Mod_Fence_Wood"), HoleXZ(10.8f, Side * 7.2f), -0.05f, 1.05f, CourseYaw + Side * 14.f);
			SpawnProp(TEXT("/Game/VoxelMeadow/Meshes/SM_Mod_Fence_Wood.SM_Mod_Fence_Wood"), HoleXZ(14.0f, Side * 8.2f), -0.05f, 1.05f, CourseYaw + Side * 8.f);
		}

		// 5) Lush foreground botanical framing on both sides of Tee 1 (lupines, wildflowers, red toadstools, grass tufts, mossy stones!)
		const TCHAR* FgFlowers[] = {
			TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Lavender.SM_Flowers_Lavender"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Blue.SM_Flowers_Blue"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Wild.SM_Flowers_Wild"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Daisy.SM_Flowers_Daisy"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Mushrooms_Red.SM_Mushrooms_Red"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Grass_Tuft_A.SM_Grass_Tuft_A"),
			TEXT("/Game/VoxelMeadow/Meshes/SM_Grass_Tuft_B.SM_Grass_Tuft_B"),
		};
		FRandomStream FgRnd(Seed + 551);
		for (int32 i = 0; i < 64; i++)
		{
			const float Side = (i % 2 == 0) ? -1.f : 1.f;
			const float Fwd = FgRnd.FRandRange(2.2f, 18.5f);
			const float Lat = Side * FgRnd.FRandRange(4.1f, 11.5f);
			const TCHAR* MeshPath = FgFlowers[i % 7];
			const float TargetH = (i % 7 == 4) ? FgRnd.FRandRange(0.38f, 0.68f) : FgRnd.FRandRange(0.42f, 0.88f);
			SpawnProp(MeshPath, HoleXZ(Fwd, Lat), -0.05f, TargetH, FgRnd.FRandRange(0.f, 360.f), false);
		}
		// Mossy boulders & fallen log framing tee shoulder edges
		SpawnProp(TEXT("/Game/VoxelHalloween/Meshes/SM_Boulder_Mossy.SM_Boulder_Mossy"), HoleXZ(6.8f, -6.8f), -0.25f, 1.85f, CourseYaw + 35.f);
		SpawnProp(TEXT("/Game/VoxelHalloween/Meshes/SM_Boulder_Mossy.SM_Boulder_Mossy"), HoleXZ(8.4f,  6.9f), -0.25f, 1.65f, CourseYaw - 42.f);
		SpawnProp(TEXT("/Game/VoxelMeadow/Meshes/SM_Log_Fallen.SM_Log_Fallen"), HoleXZ(13.2f, -10.2f), -0.10f, 1.25f, CourseYaw + 58.f);
		SpawnProp(TEXT("/Game/VoxelMeadow/Meshes/SM_Signpost.SM_Signpost"), HoleXZ(11.5f, -8.8f), -0.10f, 2.35f, CourseYaw + 28.f);
		if (bAut)
		{
			SpawnProp(TEXT("/Game/VoxelHalloween/Meshes/SM_Pumpkin_Large.SM_Pumpkin_Large"), HoleXZ(4.8f, -4.4f), -0.05f, 0.72f, CourseYaw + 22.f);
			SpawnProp(TEXT("/Game/VoxelHalloween/Meshes/SM_Pumpkin_Large.SM_Pumpkin_Large"), HoleXZ(6.2f,  4.5f), -0.05f, 0.65f, CourseYaw - 18.f);
		}

		// 6) Overhanging mature voxel Cherry-Blossom (Summer) / Crimson Maple (Autumn) tree framing upper-left Tee 1!
		{
			const FVector2D BoughXZ = HoleXZ(9.8f, -10.2f);
			BuildAccentVoxelTree(Owner, HoleParts, VoxMat,
				Hq::ToUnreal(BoughXZ.X, Hole.HeightAt(BoughXZ.X, BoughXZ.Y) + 1.1f, BoughXZ.Y),
				FRotator(0.f, CourseYaw, 0.f), bAut, Seed + 901, true);
		}

		// 7) Strategic Cherry-Blossom / Crimson-Maple accent trees along fairway-to-forest transitions & village!
		const FVector2D AccentSpots[] = {
			{ 38.f, -26.f }, { 78.f, -34.f }, { 132.f, -44.f }, { 195.f, -52.f },
			{ 46.f,  26.f }, { 96.f,  30.f }, { 168.f,  58.f }, { 248.f,  42.f },
			{ 310.f, -28.f }, { 348.f, 26.f }
		};
		for (int32 Ai = 0; Ai < UE_ARRAY_COUNT(AccentSpots); Ai++)
		{
			const FVector2D XZ = HoleXZ(AccentSpots[Ai].X, AccentSpots[Ai].Y);
			if (!ClearOfPlay(XZ.X, XZ.Y, 3.8f)) continue;
			bool bOnMtn = false;
			const float GY = SampleSlopeY(AccentSpots[Ai].X, AccentSpots[Ai].Y, bOnMtn);
			BuildAccentVoxelTree(Owner, HoleParts, VoxMat,
				Hq::ToUnreal(XZ.X, GY, XZ.Y), FRotator(0.f, CourseYaw + Ai * 47.f, 0.f), bAut, Seed + 1200 + Ai * 37, false);
		}

		// 8) Dense Fairway-to-Rough transition band (wildflowers, grass tufts, mushrooms, mossy stones along both corridor edges!)
		FRandomStream TrRnd(Seed + 777);
		for (int32 Ti = 0; Ti < 240; Ti++)
		{
			const float FwdM = TrRnd.FRandRange(18.f, HoleDistM + 10.f);
			const float Side = (Ti % 2 == 0) ? -1.f : 1.f;
			const float ValleyShift = -18.f * FMath::Sin(FMath::Clamp(FwdM / HoleDistM, 0.f, 1.f) * PI);
			const float LatM = ValleyShift + Side * TrRnd.FRandRange(15.5f, 26.5f);
			const FVector2D XZ = HoleXZ(FwdM, LatM);
			if (!ClearOfPlay(XZ.X, XZ.Y, 2.2f)) continue;
			const TCHAR* MP = FgFlowers[Ti % 7];
			SpawnProp(MP, XZ, -0.05f, TrRnd.FRandRange(0.55f, 1.35f), TrRnd.FRandRange(0.f, 360.f), false);
		}

		// 9) Enchanted forest trail lanterns along left-mid forest grove
		SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_LanternPost.SM_LanternPost"), HoleXZ(92.f, -48.f), -0.12f, 3.8f, CourseYaw + 15.f);
		SpawnProp(TEXT("/Game/VoxelWinter/Meshes/SM_LanternPost.SM_LanternPost"), HoleXZ(112.f, -62.f), -0.12f, 3.8f, CourseYaw - 15.f);

		// 10) Stylized Multi-Block Volumetric-Shaded 3D Voxel Clouds across the alpine sky!
		FRandomStream ClRnd(Seed + 2027);
		for (int32 Ci = 0; Ci < 15; Ci++)
		{
			const float CFwd = ClRnd.FRandRange(-40.f, HoleDistM + 360.f);
			const float CLat = ClRnd.FRandRange(-320.f, 340.f);
			const float CAlt = ValleyBaseY + ClRnd.FRandRange(138.f, 215.f);
			const FVector2D CXZ = HoleXZ(CFwd, CLat);
			BuildVoxelCloud(Owner, HoleParts, VoxMat,
				Hq::ToUnreal(CXZ.X, CAlt, CXZ.Y),
				FRotator(0.f, CourseYaw + ClRnd.FRandRange(-25.f, 25.f), 0.f),
				Seed + 3100 + Ci * 71, ClRnd.FRandRange(3.6f, 5.2f));
		}
	}

	// =========================================================================
	// G) STORE DETERMINISTIC HERO BENCHMARK CAMERA VIEWPOINTS (-HqView=...)
	// =========================================================================
	OutViews.bValid = true;
	// 1) Monumental Castle & Clustered Village Hero Close-Up
	{
		const FVector2D CamXZ = HoleXZ(CastFwd - 102.f, CastLat - 46.f);
		const FVector2D LookXZ = HoleXZ(CastFwd, CastLat + 4.f);
		OutViews.CastleCam  = Hq::ToUnreal(CamXZ.X, CastBaseY + 52.f, CamXZ.Y);
		OutViews.CastleLook = Hq::ToUnreal(LookXZ.X, CastBaseY + 36.f, LookXZ.Y);
	}
	// 2) Detailed Layered Voxel Forest & Slope-Climbing Pines View
	{
		const FVector2D CamXZ = HoleXZ(64.f, -34.f);
		const FVector2D LookXZ = HoleXZ(135.f, -88.f);
		OutViews.ForestCam  = Hq::ToUnreal(CamXZ.X, Hole.HeightAt(CamXZ.X, CamXZ.Y) + 6.5f, CamXZ.Y);
		OutViews.ForestLook = Hq::ToUnreal(LookXZ.X, ValleyBaseY + 24.f, LookXZ.Y);
	}
	// 3) Sparkling Turquoise River, Arched Stone Bridge & Reconstructed Asymmetrical Cliff Waterfall
	{
		const FVector2D CamXZ = HoleXZ(132.f, 44.f);
		const FVector2D LookXZ = HoleXZ(228.f, 46.f);
		OutViews.RiverCam  = Hq::ToUnreal(CamXZ.X, RiverY + 14.f, CamXZ.Y);
		OutViews.RiverLook = Hq::ToUnreal(LookXZ.X, RiverY + 15.f, LookXZ.Y);
	}
	// 4) Elevated World Overview (proving playable terrain integration + foreground-to-horizon continuity!)
	{
		const FVector2D CamXZ = HoleXZ(-45.f, -95.f);
		const FVector2D LookXZ = HoleXZ(HoleDistM * 0.58f, 32.f);
		OutViews.OverviewCam  = Hq::ToUnreal(CamXZ.X, ValleyBaseY + 115.f, CamXZ.Y);
		OutViews.OverviewLook = Hq::ToUnreal(LookXZ.X, ValleyBaseY + 18.f, LookXZ.Y);
	}
	// 5) Ground-Level Fairway Elevation & Undulation View (Pass 3)
	{
		const FVector2D CamXZ = HoleXZ(95.f, -14.f);
		const FVector2D LookXZ = HoleXZ(240.f, -18.f);
		OutViews.FairwayCam  = Hq::ToUnreal(CamXZ.X, Hole.HeightAt(CamXZ.X, CamXZ.Y) + 3.8f, CamXZ.Y);
		OutViews.FairwayLook = Hq::ToUnreal(LookXZ.X, Hole.HeightAt(LookXZ.X, LookXZ.Y) + 5.5f, LookXZ.Y);
	}
	// 6) Grass / Rough / Wildflower Transition Close-Up (Pass 3)
	{
		const FVector2D CamXZ = HoleXZ(54.f, -12.f);
		const FVector2D LookXZ = HoleXZ(82.f, -26.f);
		OutViews.GrassCam  = Hq::ToUnreal(CamXZ.X, Hole.HeightAt(CamXZ.X, CamXZ.Y) + 2.4f, CamXZ.Y);
		OutViews.GrassLook = Hq::ToUnreal(LookXZ.X, Hole.HeightAt(LookXZ.X, LookXZ.Y) + 1.2f, LookXZ.Y);
	}
	// 7) Reconstructed Asymmetrical Multi-Channel Waterfall Close-Up (Pass 3)
	{
		const FVector2D CamXZ = HoleXZ(172.f, 44.f);
		const FVector2D LookXZ = HoleXZ(228.f, 44.f);
		OutViews.WaterfallCam  = Hq::ToUnreal(CamXZ.X, RiverY + 13.f, CamXZ.Y);
		OutViews.WaterfallLook = Hq::ToUnreal(LookXZ.X, RiverY + 15.f, LookXZ.Y);
	}
	// 8) Elevated Green Approach & Guarded Bunkers View (Pass 3)
	{
		const FVector2D CamXZ = HoleXZ(HoleDistM - 68.f, -16.f);
		const FVector2D LookXZ = HoleXZ(HoleDistM, 0.f);
		OutViews.GreenCam  = Hq::ToUnreal(CamXZ.X, Hole.HeightAt(CamXZ.X, CamXZ.Y) + 5.5f, CamXZ.Y);
		OutViews.GreenLook = Hq::ToUnreal(LookXZ.X, Hole.HeightAt(LookXZ.X, LookXZ.Y) + 2.2f, LookXZ.Y);
	}
}
} // namespace HqBlockKingdom
