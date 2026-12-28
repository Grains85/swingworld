#include "HqTeeSign.h"
#include "HqHole.h"

#include "Engine/Texture2D.h"
#include "TextureResource.h"

namespace
{
	struct FCol
	{
		float R, G, B, A;
		FCol() : R(0), G(0), B(0), A(1) {}
		FCol(uint8 InR, uint8 InG, uint8 InB, float InA = 1.f)
			: R(InR / 255.f), G(InG / 255.f), B(InB / 255.f), A(InA) {}
		static FCol Lerp(const FCol& X, const FCol& Y, float T)
		{
			FCol Out;
			Out.R = FMath::Lerp(X.R, Y.R, T);
			Out.G = FMath::Lerp(X.G, Y.G, T);
			Out.B = FMath::Lerp(X.B, Y.B, T);
			Out.A = FMath::Lerp(X.A, Y.A, T);
			return Out;
		}
	};

	struct FSignCanvas
	{
		int32 W, H;
		TArray<uint8> Bgra; // BGRA8 sRGB

		FSignCanvas(int32 InW, int32 InH) : W(InW), H(InH)
		{
			Bgra.SetNumZeroed(W * H * 4);
		}

		FORCEINLINE void BlendPixel(int32 X, int32 Y, const FCol& C, float Cov)
		{
			if ((uint32)X >= (uint32)W || (uint32)Y >= (uint32)H) return;
			const float Alpha = FMath::Clamp(C.A * Cov, 0.f, 1.f);
			if (Alpha <= 0.001f) return;
			uint8* P = Bgra.GetData() + (Y * W + X) * 4;
			const float Inv = 1.f - Alpha;
			const float OutB = P[0] * Inv + C.B * 255.f * Alpha;
			const float OutG = P[1] * Inv + C.G * 255.f * Alpha;
			const float OutR = P[2] * Inv + C.R * 255.f * Alpha;
			P[0] = (uint8)FMath::Clamp(FMath::RoundToInt(OutB), 0, 255);
			P[1] = (uint8)FMath::Clamp(FMath::RoundToInt(OutG), 0, 255);
			P[2] = (uint8)FMath::Clamp(FMath::RoundToInt(OutR), 0, 255);
			P[3] = 255;
		}

		FORCEINLINE void SetPixel(int32 X, int32 Y, uint8 R, uint8 G, uint8 B)
		{
			if ((uint32)X >= (uint32)W || (uint32)Y >= (uint32)H) return;
			uint8* P = Bgra.GetData() + (Y * W + X) * 4;
			P[0] = B; P[1] = G; P[2] = R; P[3] = 255;
		}

		void FillRect(float X0, float Y0, float X1, float Y1, const FCol& C)
		{
			const int32 Ix0 = FMath::Max(0, FMath::FloorToInt(X0));
			const int32 Iy0 = FMath::Max(0, FMath::FloorToInt(Y0));
			const int32 Ix1 = FMath::Min(W - 1, FMath::CeilToInt(X1));
			const int32 Iy1 = FMath::Min(H - 1, FMath::CeilToInt(Y1));
			for (int32 Y = Iy0; Y <= Iy1; Y++)
			{
				const float Cy = FMath::Clamp(FMath::Min((float)Y + 0.5f - Y0, Y1 - ((float)Y + 0.5f)) + 0.5f, 0.f, 1.f);
				for (int32 X = Ix0; X <= Ix1; X++)
				{
					const float Cx = FMath::Clamp(FMath::Min((float)X + 0.5f - X0, X1 - ((float)X + 0.5f)) + 0.5f, 0.f, 1.f);
					BlendPixel(X, Y, C, Cx * Cy);
				}
			}
		}

		void FillCircle(float Cx, float Cy, float Radius, const FCol& C)
		{
			const int32 Ix0 = FMath::Max(0, FMath::FloorToInt(Cx - Radius - 1.5f));
			const int32 Iy0 = FMath::Max(0, FMath::FloorToInt(Cy - Radius - 1.5f));
			const int32 Ix1 = FMath::Min(W - 1, FMath::CeilToInt(Cx + Radius + 1.5f));
			const int32 Iy1 = FMath::Min(H - 1, FMath::CeilToInt(Cy + Radius + 1.5f));
			for (int32 Y = Iy0; Y <= Iy1; Y++)
			{
				const float Dy = (float)Y + 0.5f - Cy;
				for (int32 X = Ix0; X <= Ix1; X++)
				{
					const float Dx = (float)X + 0.5f - Cx;
					const float D = FMath::Sqrt(Dx * Dx + Dy * Dy);
					const float Cov = FMath::Clamp((Radius + 0.65f - D) / 1.3f, 0.f, 1.f);
					if (Cov > 0.f) BlendPixel(X, Y, C, Cov);
				}
			}
		}

		void StrokeCircle(float Cx, float Cy, float Radius, float HalfThick, const FCol& C)
		{
			const float Outer = Radius + HalfThick + 1.5f;
			const int32 Ix0 = FMath::Max(0, FMath::FloorToInt(Cx - Outer));
			const int32 Iy0 = FMath::Max(0, FMath::FloorToInt(Cy - Outer));
			const int32 Ix1 = FMath::Min(W - 1, FMath::CeilToInt(Cx + Outer));
			const int32 Iy1 = FMath::Min(H - 1, FMath::CeilToInt(Cy + Outer));
			for (int32 Y = Iy0; Y <= Iy1; Y++)
			{
				const float Dy = (float)Y + 0.5f - Cy;
				for (int32 X = Ix0; X <= Ix1; X++)
				{
					const float Dx = (float)X + 0.5f - Cx;
					const float D = FMath::Abs(FMath::Sqrt(Dx * Dx + Dy * Dy) - Radius);
					const float Cov = FMath::Clamp((HalfThick + 0.65f - D) / 1.3f, 0.f, 1.f);
					if (Cov > 0.f) BlendPixel(X, Y, C, Cov);
				}
			}
		}

		void DrawDiamond(float Cx, float Cy, float Rad, const FCol& C)
		{
			const int32 Ix0 = FMath::Max(0, FMath::FloorToInt(Cx - Rad - 1.5f));
			const int32 Iy0 = FMath::Max(0, FMath::FloorToInt(Cy - Rad - 1.5f));
			const int32 Ix1 = FMath::Min(W - 1, FMath::CeilToInt(Cx + Rad + 1.5f));
			const int32 Iy1 = FMath::Min(H - 1, FMath::CeilToInt(Cy + Rad + 1.5f));
			for (int32 Y = Iy0; Y <= Iy1; Y++)
			{
				const float Dy = FMath::Abs((float)Y + 0.5f - Cy);
				for (int32 X = Ix0; X <= Ix1; X++)
				{
					const float Dx = FMath::Abs((float)X + 0.5f - Cx);
					const float D = (Dx + Dy) * 0.70710678f;
					const float Cov = FMath::Clamp((Rad * 0.70710678f + 0.65f - D) / 1.3f, 0.f, 1.f);
					if (Cov > 0.f) BlendPixel(X, Y, C, Cov);
				}
			}
		}

		void DrawCapsule(float X0, float Y0, float X1, float Y1, float Radius, const FCol& C)
		{
			const float Pad = Radius + 1.5f;
			const int32 Ix0 = FMath::Max(0, FMath::FloorToInt(FMath::Min(X0, X1) - Pad));
			const int32 Iy0 = FMath::Max(0, FMath::FloorToInt(FMath::Min(Y0, Y1) - Pad));
			const int32 Ix1 = FMath::Min(W - 1, FMath::CeilToInt(FMath::Max(X0, X1) + Pad));
			const int32 Iy1 = FMath::Min(H - 1, FMath::CeilToInt(FMath::Max(Y0, Y1) + Pad));
			const float Vx = X1 - X0;
			const float Vy = Y1 - Y0;
			const float LenSq = Vx * Vx + Vy * Vy;
			for (int32 Y = Iy0; Y <= Iy1; Y++)
			{
				const float Py = (float)Y + 0.5f;
				for (int32 X = Ix0; X <= Ix1; X++)
				{
					const float Px = (float)X + 0.5f;
					float T = 0.f;
					if (LenSq > 1e-4f)
					{
						T = FMath::Clamp(((Px - X0) * Vx + (Py - Y0) * Vy) / LenSq, 0.f, 1.f);
					}
					const float Dx = Px - (X0 + T * Vx);
					const float Dy = Py - (Y0 + T * Vy);
					const float D = FMath::Sqrt(Dx * Dx + Dy * Dy);
					const float Cov = FMath::Clamp((Radius + 0.65f - D) / 1.3f, 0.f, 1.f);
					if (Cov > 0.f) BlendPixel(X, Y, C, Cov);
				}
			}
		}

		/** Signed distance to a chamfered (octagonal-corner) rectangle. Negative inside. */
		static float ChamferRectSDF(float Px, float Py, float X0, float Y0, float X1, float Y1, float Chamfer)
		{
			const float Cx = 0.5f * (X0 + X1);
			const float Cy = 0.5f * (Y0 + Y1);
			const float Hw = 0.5f * (X1 - X0);
			const float Hh = 0.5f * (Y1 - Y0);
			const float Ax = FMath::Abs(Px - Cx);
			const float Ay = FMath::Abs(Py - Cy);
			const float DBox = FMath::Max(Ax - Hw, Ay - Hh);
			const float DCham = ((Ax - (Hw - Chamfer)) + (Ay - (Hh - Chamfer)) - Chamfer) * 0.70710678f;
			return FMath::Max(DBox, DCham);
		}

		void FillChamferRect(float X0, float Y0, float X1, float Y1, float Chamfer, const FCol& C)
		{
			const int32 Ix0 = FMath::Max(0, FMath::FloorToInt(X0 - 1.5f));
			const int32 Iy0 = FMath::Max(0, FMath::FloorToInt(Y0 - 1.5f));
			const int32 Ix1 = FMath::Min(W - 1, FMath::CeilToInt(X1 + 1.5f));
			const int32 Iy1 = FMath::Min(H - 1, FMath::CeilToInt(Y1 + 1.5f));
			for (int32 Y = Iy0; Y <= Iy1; Y++)
			{
				const float Py = (float)Y + 0.5f;
				for (int32 X = Ix0; X <= Ix1; X++)
				{
					const float D = ChamferRectSDF((float)X + 0.5f, Py, X0, Y0, X1, Y1, Chamfer);
					const float Cov = FMath::Clamp((0.65f - D) / 1.3f, 0.f, 1.f);
					if (Cov > 0.f) BlendPixel(X, Y, C, Cov);
				}
			}
		}

		void StrokeChamferRect(float X0, float Y0, float X1, float Y1, float Chamfer, float HalfThick, const FCol& C)
		{
			const float Pad = HalfThick + 1.5f;
			const int32 Ix0 = FMath::Max(0, FMath::FloorToInt(X0 - Pad));
			const int32 Iy0 = FMath::Max(0, FMath::FloorToInt(Y0 - Pad));
			const int32 Ix1 = FMath::Min(W - 1, FMath::CeilToInt(X1 + Pad));
			const int32 Iy1 = FMath::Min(H - 1, FMath::CeilToInt(Y1 + Pad));
			for (int32 Y = Iy0; Y <= Iy1; Y++)
			{
				const float Py = (float)Y + 0.5f;
				for (int32 X = Ix0; X <= Ix1; X++)
				{
					const float D = FMath::Abs(ChamferRectSDF((float)X + 0.5f, Py, X0, Y0, X1, Y1, Chamfer));
					const float Cov = FMath::Clamp((HalfThick + 0.65f - D) / 1.3f, 0.f, 1.f);
					if (Cov > 0.f) BlendPixel(X, Y, C, Cov);
				}
			}
		}

		void FillTriangle(FVector2f A, FVector2f B, FVector2f C, const FCol& Col)
		{
			const int32 Ix0 = FMath::Max(0, FMath::FloorToInt(FMath::Min3(A.X, B.X, C.X) - 1.f));
			const int32 Iy0 = FMath::Max(0, FMath::FloorToInt(FMath::Min3(A.Y, B.Y, C.Y) - 1.f));
			const int32 Ix1 = FMath::Min(W - 1, FMath::CeilToInt(FMath::Max3(A.X, B.X, C.X) + 1.f));
			const int32 Iy1 = FMath::Min(H - 1, FMath::CeilToInt(FMath::Max3(A.Y, B.Y, C.Y) + 1.f));
			auto Edge = [](FVector2f P0, FVector2f P1, float Px, float Py) { return (Px - P0.X) * (P1.Y - P0.Y) - (Py - P0.Y) * (P1.X - P0.X); };
			const float Area = Edge(A, B, C.X, C.Y);
			const float Sign = Area >= 0.f ? 1.f : -1.f;
			for (int32 Y = Iy0; Y <= Iy1; Y++)
			{
				const float Py = (float)Y + 0.5f;
				for (int32 X = Ix0; X <= Ix1; X++)
				{
					const float Px = (float)X + 0.5f;
					if (Edge(A, B, Px, Py) * Sign >= 0.f && Edge(B, C, Px, Py) * Sign >= 0.f && Edge(C, A, Px, Py) * Sign >= 0.f)
					{
						BlendPixel(X, Y, Col, 1.f);
					}
				}
			}
		}
	};

	// =========================================================================
	// Crisp Anti-Aliased Vector Stroke Typography (0-9, A-Z, Å, Ä, Ö, m, -, ·)
	// =========================================================================
	struct FSeg { float X0, Y0, X1, Y1; };

	struct FGlyphDesc
	{
		float Advance = 0.66f;
		TArray<FSeg> Segs;
		TArray<FVector3f> Dots;  // (x, y, radiusMul)
		TArray<FVector3f> Rings; // (x, y, radius)
	};

	void AddPoly(FGlyphDesc& G, std::initializer_list<FVector2f> Pts)
	{
		const FVector2f* Prev = nullptr;
		for (const FVector2f& P : Pts)
		{
			if (Prev) G.Segs.Add({ Prev->X, Prev->Y, P.X, P.Y });
			Prev = &P;
		}
	}

	void AddArc(FGlyphDesc& G, float Cx, float Cy, float Rx, float Ry, float Deg0, float Deg1, int32 Steps = 8)
	{
		float Px = 0.f, Py = 0.f;
		for (int32 I = 0; I <= Steps; I++)
		{
			const float T = (float)I / (float)Steps;
			const float A = FMath::DegreesToRadians(FMath::Lerp(Deg0, Deg1, T));
			const float X = Cx + FMath::Cos(A) * Rx;
			const float Y = Cy + FMath::Sin(A) * Ry;
			if (I > 0) G.Segs.Add({ Px, Py, X, Y });
			Px = X; Py = Y;
		}
	}

	FGlyphDesc BuildGlyph(TCHAR Ch)
	{
		FGlyphDesc G;
		// Normalize lowercase Swedish letters & ASCII (keep 'm' compact for "455 m")
		if (Ch == TEXT('m'))
		{
			G.Advance = 0.78f;
			AddPoly(G, { {0.08f, 1.0f}, {0.08f, 0.38f} });
			AddArc(G, 0.25f, 0.52f, 0.17f, 0.15f, 180.f, 360.f, 6);
			AddPoly(G, { {0.42f, 0.52f}, {0.42f, 1.0f} });
			AddArc(G, 0.59f, 0.52f, 0.17f, 0.15f, 180.f, 360.f, 6);
			AddPoly(G, { {0.76f, 0.52f}, {0.76f, 1.0f} });
			return G;
		}
		if (Ch >= TEXT('a') && Ch <= TEXT('z')) Ch = (TCHAR)(Ch - TEXT('a') + TEXT('A'));
		else if (Ch == 0x00E5) Ch = 0x00C5; // å -> Å
		else if (Ch == 0x00E4) Ch = 0x00C4; // ä -> Ä
		else if (Ch == 0x00F6) Ch = 0x00D6; // ö -> Ö

		switch (Ch)
		{
		case TEXT(' '): G.Advance = 0.42f; break;
		case TEXT('-'): G.Advance = 0.52f; AddPoly(G, { {0.10f, 0.52f}, {0.44f, 0.52f} }); break;
		case TEXT('/'): G.Advance = 0.54f; AddPoly(G, { {0.08f, 0.96f}, {0.46f, 0.04f} }); break;
		case TEXT(':'): G.Advance = 0.34f; G.Dots.Add(FVector3f(0.17f, 0.32f, 1.25f)); G.Dots.Add(FVector3f(0.17f, 0.72f, 1.25f)); break;
		case 0x00B7:    G.Advance = 0.38f; G.Dots.Add(FVector3f(0.19f, 0.50f, 1.3f)); break;

		// Digits 0-9 (smooth classic serif-free championship numerals)
		case TEXT('0'):
			G.Advance = 0.68f;
			AddArc(G, 0.34f, 0.28f, 0.26f, 0.28f, 180.f, 360.f, 8);
			AddPoly(G, { {0.60f, 0.28f}, {0.60f, 0.72f} });
			AddArc(G, 0.34f, 0.72f, 0.26f, 0.28f, 0.f, 180.f, 8);
			AddPoly(G, { {0.08f, 0.72f}, {0.08f, 0.28f} });
			break;
		case TEXT('1'):
			G.Advance = 0.50f;
			AddPoly(G, { {0.10f, 0.20f}, {0.28f, 0.02f}, {0.28f, 0.98f} });
			AddPoly(G, { {0.10f, 0.98f}, {0.44f, 0.98f} });
			break;
		case TEXT('2'):
			G.Advance = 0.66f;
			AddArc(G, 0.33f, 0.26f, 0.25f, 0.25f, 195.f, 385.f, 9);
			AddPoly(G, { {0.56f, 0.36f}, {0.08f, 0.98f}, {0.60f, 0.98f} });
			break;
		case TEXT('3'):
			G.Advance = 0.66f;
			AddArc(G, 0.32f, 0.25f, 0.25f, 0.24f, 200.f, 450.f, 9);
			AddArc(G, 0.32f, 0.73f, 0.27f, 0.26f, 270.f, 520.f, 10);
			break;
		case TEXT('4'):
			G.Advance = 0.68f;
			AddPoly(G, { {0.46f, 0.98f}, {0.46f, 0.02f}, {0.06f, 0.68f}, {0.62f, 0.68f} });
			break;
		case TEXT('5'):
			G.Advance = 0.66f;
			AddPoly(G, { {0.56f, 0.02f}, {0.12f, 0.02f}, {0.10f, 0.44f} });
			AddArc(G, 0.33f, 0.69f, 0.27f, 0.29f, 235.f, 515.f, 10);
			break;
		case TEXT('6'):
			G.Advance = 0.66f;
			AddArc(G, 0.34f, 0.28f, 0.25f, 0.26f, 180.f, 325.f, 7);
			AddPoly(G, { {0.09f, 0.28f}, {0.09f, 0.72f} });
			AddArc(G, 0.34f, 0.71f, 0.25f, 0.27f, 0.f, 360.f, 12);
			break;
		case TEXT('7'):
			G.Advance = 0.64f;
			AddPoly(G, { {0.07f, 0.02f}, {0.58f, 0.02f}, {0.24f, 0.98f} });
			break;
		case TEXT('8'):
			G.Advance = 0.68f;
			AddArc(G, 0.34f, 0.24f, 0.23f, 0.22f, 0.f, 360.f, 12);
			AddArc(G, 0.34f, 0.73f, 0.27f, 0.26f, 0.f, 360.f, 12);
			break;
		case TEXT('9'):
			G.Advance = 0.66f;
			AddArc(G, 0.33f, 0.29f, 0.25f, 0.27f, 0.f, 360.f, 12);
			AddPoly(G, { {0.58f, 0.29f}, {0.58f, 0.71f} });
			AddArc(G, 0.33f, 0.71f, 0.25f, 0.27f, 0.f, 150.f, 7);
			break;

		// Letters A-Z + Å Ä Ö
		case TEXT('A'):
			G.Advance = 0.72f;
			AddPoly(G, { {0.06f, 0.98f}, {0.36f, 0.02f}, {0.66f, 0.98f} });
			AddPoly(G, { {0.16f, 0.68f}, {0.56f, 0.68f} });
			break;
		case 0x00C5: // Å
			G = BuildGlyph(TEXT('A'));
			G.Rings.Add(FVector3f(0.36f, -0.18f, 0.095f));
			break;
		case 0x00C4: // Ä
			G = BuildGlyph(TEXT('A'));
			G.Dots.Add(FVector3f(0.22f, -0.16f, 1.15f));
			G.Dots.Add(FVector3f(0.50f, -0.16f, 1.15f));
			break;
		case TEXT('B'):
			G.Advance = 0.68f;
			AddPoly(G, { {0.10f, 0.98f}, {0.10f, 0.02f}, {0.36f, 0.02f} });
			AddArc(G, 0.36f, 0.25f, 0.22f, 0.23f, -90.f, 90.f, 7);
			AddPoly(G, { {0.36f, 0.48f}, {0.10f, 0.48f} });
			AddPoly(G, { {0.10f, 0.48f}, {0.38f, 0.48f} });
			AddArc(G, 0.38f, 0.73f, 0.24f, 0.25f, -90.f, 90.f, 7);
			AddPoly(G, { {0.38f, 0.98f}, {0.10f, 0.98f} });
			break;
		case TEXT('C'):
			G.Advance = 0.68f;
			AddArc(G, 0.38f, 0.50f, 0.30f, 0.48f, 45.f, 315.f, 12);
			break;
		case TEXT('D'):
			G.Advance = 0.72f;
			AddPoly(G, { {0.10f, 0.98f}, {0.10f, 0.02f}, {0.32f, 0.02f} });
			AddArc(G, 0.32f, 0.50f, 0.32f, 0.48f, -90.f, 90.f, 10);
			AddPoly(G, { {0.32f, 0.98f}, {0.10f, 0.98f} });
			break;
		case TEXT('E'):
			G.Advance = 0.62f;
			AddPoly(G, { {0.54f, 0.02f}, {0.10f, 0.02f}, {0.10f, 0.98f}, {0.56f, 0.98f} });
			AddPoly(G, { {0.10f, 0.49f}, {0.48f, 0.49f} });
			break;
		case TEXT('F'):
			G.Advance = 0.60f;
			AddPoly(G, { {0.54f, 0.02f}, {0.10f, 0.02f}, {0.10f, 0.98f} });
			AddPoly(G, { {0.10f, 0.49f}, {0.46f, 0.49f} });
			break;
		case TEXT('G'):
			G.Advance = 0.74f;
			AddArc(G, 0.40f, 0.50f, 0.31f, 0.48f, 15.f, 320.f, 12);
			AddPoly(G, { {0.66f, 0.96f}, {0.66f, 0.54f}, {0.42f, 0.54f} });
			break;
		case TEXT('H'):
			G.Advance = 0.70f;
			AddPoly(G, { {0.10f, 0.02f}, {0.10f, 0.98f} });
			AddPoly(G, { {0.60f, 0.02f}, {0.60f, 0.98f} });
			AddPoly(G, { {0.10f, 0.49f}, {0.60f, 0.49f} });
			break;
		case TEXT('I'):
			G.Advance = 0.34f;
			AddPoly(G, { {0.17f, 0.02f}, {0.17f, 0.98f} });
			AddPoly(G, { {0.06f, 0.02f}, {0.28f, 0.02f} });
			AddPoly(G, { {0.06f, 0.98f}, {0.28f, 0.98f} });
			break;
		case TEXT('J'):
			G.Advance = 0.58f;
			AddPoly(G, { {0.46f, 0.02f}, {0.46f, 0.74f} });
			AddArc(G, 0.27f, 0.74f, 0.19f, 0.24f, 0.f, 170.f, 7);
			break;
		case TEXT('K'):
			G.Advance = 0.68f;
			AddPoly(G, { {0.10f, 0.02f}, {0.10f, 0.98f} });
			AddPoly(G, { {0.60f, 0.02f}, {0.12f, 0.52f}, {0.62f, 0.98f} });
			break;
		case TEXT('L'):
			G.Advance = 0.58f;
			AddPoly(G, { {0.10f, 0.02f}, {0.10f, 0.98f}, {0.54f, 0.98f} });
			break;
		case TEXT('M'):
			G.Advance = 0.84f;
			AddPoly(G, { {0.08f, 0.98f}, {0.08f, 0.02f}, {0.42f, 0.64f}, {0.76f, 0.02f}, {0.76f, 0.98f} });
			break;
		case TEXT('N'):
			G.Advance = 0.72f;
			AddPoly(G, { {0.10f, 0.98f}, {0.10f, 0.02f}, {0.62f, 0.98f}, {0.62f, 0.02f} });
			break;
		case TEXT('O'):
			G.Advance = 0.76f;
			AddArc(G, 0.38f, 0.50f, 0.31f, 0.48f, 0.f, 360.f, 14);
			break;
		case 0x00D6: // Ö
			G = BuildGlyph(TEXT('O'));
			G.Dots.Add(FVector3f(0.24f, -0.16f, 1.15f));
			G.Dots.Add(FVector3f(0.52f, -0.16f, 1.15f));
			break;
		case TEXT('P'):
			G.Advance = 0.66f;
			AddPoly(G, { {0.10f, 0.98f}, {0.10f, 0.02f}, {0.36f, 0.02f} });
			AddArc(G, 0.36f, 0.27f, 0.23f, 0.25f, -90.f, 90.f, 8);
			AddPoly(G, { {0.36f, 0.52f}, {0.10f, 0.52f} });
			break;
		case TEXT('Q'):
			G = BuildGlyph(TEXT('O'));
			AddPoly(G, { {0.46f, 0.74f}, {0.70f, 1.02f} });
			break;
		case TEXT('R'):
			G.Advance = 0.68f;
			AddPoly(G, { {0.10f, 0.98f}, {0.10f, 0.02f}, {0.36f, 0.02f} });
			AddArc(G, 0.36f, 0.26f, 0.23f, 0.24f, -90.f, 90.f, 8);
			AddPoly(G, { {0.36f, 0.50f}, {0.10f, 0.50f} });
			AddPoly(G, { {0.36f, 0.50f}, {0.60f, 0.98f} });
			break;
		case TEXT('S'):
			G.Advance = 0.66f;
			AddArc(G, 0.33f, 0.25f, 0.24f, 0.23f, 110.f, 345.f, 9);
			AddArc(G, 0.33f, 0.73f, 0.26f, 0.25f, -70.f, 165.f, 9);
			break;
		case TEXT('T'):
			G.Advance = 0.64f;
			AddPoly(G, { {0.04f, 0.02f}, {0.60f, 0.02f} });
			AddPoly(G, { {0.32f, 0.02f}, {0.32f, 0.98f} });
			break;
		case TEXT('U'):
			G.Advance = 0.70f;
			AddPoly(G, { {0.10f, 0.02f}, {0.10f, 0.70f} });
			AddArc(G, 0.35f, 0.70f, 0.25f, 0.28f, 180.f, 0.f, 8);
			AddPoly(G, { {0.60f, 0.70f}, {0.60f, 0.02f} });
			break;
		case TEXT('V'):
			G.Advance = 0.70f;
			AddPoly(G, { {0.06f, 0.02f}, {0.35f, 0.98f}, {0.64f, 0.02f} });
			break;
		case TEXT('W'):
			G.Advance = 0.92f;
			AddPoly(G, { {0.06f, 0.02f}, {0.24f, 0.98f}, {0.46f, 0.34f}, {0.68f, 0.98f}, {0.86f, 0.02f} });
			break;
		case TEXT('X'):
			G.Advance = 0.68f;
			AddPoly(G, { {0.08f, 0.02f}, {0.60f, 0.98f} });
			AddPoly(G, { {0.60f, 0.02f}, {0.08f, 0.98f} });
			break;
		case TEXT('Y'):
			G.Advance = 0.66f;
			AddPoly(G, { {0.06f, 0.02f}, {0.33f, 0.48f}, {0.60f, 0.02f} });
			AddPoly(G, { {0.33f, 0.48f}, {0.33f, 0.98f} });
			break;
		case TEXT('Z'):
			G.Advance = 0.64f;
			AddPoly(G, { {0.08f, 0.02f}, {0.58f, 0.02f}, {0.08f, 0.98f}, {0.58f, 0.98f} });
			break;
		default:
			G.Advance = 0.50f;
			break;
		}
		return G;
	}

	float MeasureTextWidth(const FString& Text, float HeightPx, float Tracking = 0.14f)
	{
		float X = 0.f;
		for (int32 I = 0; I < Text.Len(); I++)
		{
			const FGlyphDesc G = BuildGlyph(Text[I]);
			X += G.Advance * HeightPx;
			if (I + 1 < Text.Len()) X += Tracking * HeightPx;
		}
		return X;
	}

	void DrawVectorText(FSignCanvas& Cv, const FString& Text, float X, float Y, float HeightPx, float StrokeRadius, const FCol& Color, float Tracking = 0.14f, bool bShadow = true)
	{
		auto RenderPass = [&](float Ox, float Oy, const FCol& PassCol, float RadExtra)
		{
			float Cx = X + Ox;
			const float Cy = Y + Oy;
			const float R = StrokeRadius + RadExtra;
			for (int32 I = 0; I < Text.Len(); I++)
			{
				const FGlyphDesc G = BuildGlyph(Text[I]);
				for (const FSeg& S : G.Segs)
				{
					Cv.DrawCapsule(Cx + S.X0 * HeightPx, Cy + S.Y0 * HeightPx, Cx + S.X1 * HeightPx, Cy + S.Y1 * HeightPx, R, PassCol);
				}
				for (const FVector3f& D : G.Dots)
				{
					Cv.FillCircle(Cx + D.X * HeightPx, Cy + D.Y * HeightPx, R * D.Z, PassCol);
				}
				for (const FVector3f& Rg : G.Rings)
				{
					Cv.StrokeCircle(Cx + Rg.X * HeightPx, Cy + Rg.Y * HeightPx, Rg.Z * HeightPx, R * 0.72f, PassCol);
				}
				Cx += (G.Advance + Tracking) * HeightPx;
			}
		};

		if (bShadow)
		{
			const float Sh = FMath::Max(1.8f, StrokeRadius * 0.55f);
			RenderPass(Sh * 0.8f, Sh * 1.1f, FCol(4, 16, 10, 0.58f), 0.7f);
		}
		RenderPass(0.f, 0.f, Color, 0.f);
	}

	FString CourseTitleFor(const FHqHole& Hole)
	{
		const FString Id = Hole.Course.IsEmpty() ? Hole.Key : Hole.Course;
		if (Id.Contains(TEXT("cliff-coast")))   return TEXT("KLIPPKUSTEN");
		if (Id.Contains(TEXT("old-heath")))     return TEXT("KÖRSBÄRSDALEN");
		if (Id.Contains(TEXT("dino-safari")))   return TEXT("DINO SAFARI");
		if (Id.Contains(TEXT("pirate-island"))) return TEXT("PIRATÖN");
		if (Id.Contains(TEXT("magic-golf")))    return TEXT("MAGISK GOLF");
		return TEXT("HÖSTPARKEN");
	}

	struct FTeeRow
	{
		FString Label;
		int32 DistM = 0;
		FCol DotColor;
	};

	void BuildTeeRows(const FHqHole& Hole, TArray<FTeeRow>& OutRows)
	{
		auto DistM = [&](const FVector3f& From) -> int32
		{
			return FMath::Max(10, FMath::RoundToInt(FVector2D::Distance(FVector2D(From.X, From.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z))));
		};

		TSet<FString> Seen;
		// Always include the championship back tee (VIT)
		OutRows.Add({ TEXT("VIT"), DistM(Hole.Tee), FCol(246, 248, 250) });
		Seen.Add(TEXT("VIT"));

		for (const FHqTeeMarker& T : Hole.Tees)
		{
			FString Label;
			FCol Col(240, 210, 90);
			if (T.Id.Equals(TEXT("white"), ESearchCase::IgnoreCase)) { Label = TEXT("VIT"); Col = FCol(246, 248, 250); }
			else if (T.Id.Equals(TEXT("yellow"), ESearchCase::IgnoreCase)) { Label = TEXT("GUL"); Col = FCol(248, 206, 36); }
			else if (T.Id.Equals(TEXT("blue"), ESearchCase::IgnoreCase)) { Label = TEXT("BLÅ"); Col = FCol(68, 146, 245); }
			else if (T.Id.Equals(TEXT("red"), ESearchCase::IgnoreCase)) { Label = TEXT("RÖD"); Col = FCol(232, 66, 62); }
			else if (T.Id.Equals(TEXT("orange"), ESearchCase::IgnoreCase)) { Label = TEXT("ORANGE"); Col = FCol(246, 136, 38); }
			else continue;
			if (Seen.Contains(Label)) continue;
			Seen.Add(Label);
			OutRows.Add({ Label, DistM(T.Pos), Col });
		}

		OutRows.Sort([](const FTeeRow& A, const FTeeRow& B) { return A.DistM > B.DistM; });
		if (OutRows.Num() > 5) OutRows.SetNum(5);
	}

	void DrawHoleDiagram(FSignCanvas& Cv, const FHqHole& Hole, int32 BoxX0, int32 BoxY0, int32 BoxX1, int32 BoxY1)
	{
		// Outer brushed-gold inset frame
		Cv.FillRect((float)BoxX0 - 4.f, (float)BoxY0 - 4.f, (float)BoxX1 + 4.f, (float)BoxY1 + 4.f, FCol(6, 20, 13, 0.55f));
		Cv.FillRect((float)BoxX0 - 2.5f, (float)BoxY0 - 2.5f, (float)BoxX1 + 2.5f, (float)BoxY1 + 2.5f, FCol(216, 178, 88));
		Cv.FillRect((float)BoxX0, (float)BoxY0, (float)BoxX1, (float)BoxY1, FCol(13, 46, 29));

		if (Hole.SurfaceRes <= 0 || Hole.SurfaceA.Num() < Hole.SurfaceRes * Hole.SurfaceRes * 4) return;

		const float OriginX = Hole.Tee.X;
		const float OriginZ = Hole.Tee.Z;
		const float SinH = FMath::Sin(Hole.TeeHeading);
		const float CosH = FMath::Cos(Hole.TeeHeading);
		auto ToRF = [&](float X, float Z, float& OutR, float& OutF)
		{
			const float Dx = X - OriginX;
			const float Dz = Z - OriginZ;
			OutR = Dx * CosH + Dz * SinH;
			OutF = Dx * SinH - Dz * CosH;
		};

		float MinR = 1e9f, MaxR = -1e9f, MinF = 1e9f, MaxF = -1e9f;
		auto Include = [&](float X, float Z)
		{
			float R, F;
			ToRF(X, Z, R, F);
			MinR = FMath::Min(MinR, R); MaxR = FMath::Max(MaxR, R);
			MinF = FMath::Min(MinF, F); MaxF = FMath::Max(MaxF, F);
		};
		Include(Hole.Tee.X, Hole.Tee.Z);
		Include(Hole.Pin.X, Hole.Pin.Z);
		for (const FHqTeeMarker& T : Hole.Tees) Include(T.Pos.X, T.Pos.Z);

		const int32 Res = Hole.SurfaceRes;
		const int32 Step = FMath::Max(1, Res / 96);
		for (int32 J = 0; J < Res; J += Step)
		{
			for (int32 I = 0; I < Res; I += Step)
			{
				const int32 Idx = (J * Res + I) * 4;
				const bool bPlay = Hole.SurfaceA[Idx] < 130 || Hole.SurfaceA[Idx + 1] < 130 || Hole.SurfaceA[Idx + 2] < 126 || Hole.SurfaceA[Idx + 3] < 130;
				if (!bPlay) continue;
				const float X = Hole.MinX + ((float)I / (float)(Res - 1)) * Hole.Width;
				const float Z = Hole.MinZ + ((float)J / (float)(Res - 1)) * Hole.Depth;
				Include(X, Z);
			}
		}

		const float PadR = 22.f;
		const float PadF = 24.f;
		MinR -= PadR; MaxR += PadR;
		MinF -= PadF; MaxF += PadF;

		const int32 MapW = BoxX1 - BoxX0;
		const int32 MapH = BoxY1 - BoxY0;
		const float Aspect = (float)MapW / (float)MapH;
		const float SpanR = MaxR - MinR;
		const float SpanF = MaxF - MinF;
		if (SpanR / SpanF < Aspect)
		{
			const float Need = SpanF * Aspect - SpanR;
			MinR -= Need * 0.5f; MaxR += Need * 0.5f;
		}
		else
		{
			const float Need = SpanR / Aspect - SpanF;
			MinF -= Need * 0.5f; MaxF += Need * 0.5f;
		}

		auto WorldToPx = [&](float X, float Z) -> FVector2f
		{
			float R, F;
			ToRF(X, Z, R, F);
			const float U = (R - MinR) / FMath::Max(1.f, MaxR - MinR);
			const float V = 1.f - (F - MinF) / FMath::Max(1.f, MaxF - MinF);
			return FVector2f((float)BoxX0 + U * (float)MapW, (float)BoxY0 + V * (float)MapH);
		};

		for (int32 Py = BoxY0; Py < BoxY1; Py++)
		{
			const float V = (float)(Py - BoxY0) / (float)(MapH - 1);
			const float Fwd = MaxF - V * (MaxF - MinF);
			for (int32 Px = BoxX0; Px < BoxX1; Px++)
			{
				const float U = (float)(Px - BoxX0) / (float)(MapW - 1);
				const float Right = MinR + U * (MaxR - MinR);
				const float X = OriginX + Right * CosH + Fwd * SinH;
				const float Z = OriginZ + Right * SinH - Fwd * CosH;
				const float Su = (X - Hole.MinX) / Hole.Width;
				const float Sv = (Z - Hole.MinZ) / Hole.Depth;

				// Deep heritage forest background
				uint8 R = 14, G = 48, B = 31;
				if (Su >= 0.f && Su <= 1.f && Sv >= 0.f && Sv <= 1.f)
				{
					const int32 Si = FMath::Clamp(FMath::FloorToInt(Su * (Res - 1)), 0, Res - 1);
					const int32 Sj = FMath::Clamp(FMath::FloorToInt(Sv * (Res - 1)), 0, Res - 1);
					const int32 Idx = (Sj * Res + Si) * 4;
					const uint8 Fw = Hole.SurfaceA[Idx];
					const uint8 Gr = Hole.SurfaceA[Idx + 1];
					const uint8 Bk = Hole.SurfaceA[Idx + 2];
					const uint8 Te = Hole.SurfaceA[Idx + 3];
					const uint8 Fo = Hole.SurfaceB[Idx];
					const uint8 Wa = Hole.SurfaceB[Idx + 1];
					const float H = Hole.HeightAt(X, Z);

					// Rough vs woodland canopy
					if (Fo > 55) { R = 14; G = 44; B = 28; }
					else { R = 27; G = 76, B = 46; }

					// Fairway with crisp mowed stripes
					if (Fw < 130)
					{
						const bool bStripe = ((FMath::FloorToInt(Fwd / 10.f)) & 1) == 0;
						R = bStripe ? 74 : 62;
						G = bStripe ? 162 : 144;
						B = bStripe ? 80 : 68;
					}
					// Tee box
					if (Te < 130) { R = 92; G = 184; B = 96; }
					// Green fringe + putting surface
					if (Gr < 132) { R = 88; G = 192; B = 94; }
					if (Gr < 118) { R = 114; G = 222; B = 116; }
					// Sand bunkers with subtle rim
					if (Bk < 126 && Bk >= 116) { R = 186; G = 160; B = 104; }
					if (Bk < 116) { R = 238; G = 218; B = 166; }
					// Water hazard with crisp shoreline edge
					if (H < Hole.WaterLevel + 0.08f || Wa < 112)
					{
						const bool bShore = (Wa >= 102 && Wa < 112);
						R = bShore ? 92 : 42;
						G = bShore ? 176 : 132;
						B = bShore ? 228 : 196;
					}
				}
				Cv.SetPixel(Px, Py, R, G, B);
			}
		}

		// Subtle dashed centerline from Tee to Pin
		const FVector2f TeePx = WorldToPx(Hole.Tee.X, Hole.Tee.Z);
		const FVector2f PinPx = WorldToPx(Hole.Pin.X, Hole.Pin.Z);
		const float LineLen = FVector2f::Distance(TeePx, PinPx);
		if (LineLen > 12.f)
		{
			const FVector2f Dir = (PinPx - TeePx) / LineLen;
			for (float D = 12.f; D < LineLen - 12.f; D += 14.f)
			{
				const float D1 = FMath::Min(D + 7.f, LineLen - 12.f);
				Cv.DrawCapsule(TeePx.X + Dir.X * D, TeePx.Y + Dir.Y * D, TeePx.X + Dir.X * D1, TeePx.Y + Dir.Y * D1, 1.35f, FCol(246, 232, 186, 0.72f));
			}
		}

		// Forward tee dots on the diagram
		for (const FHqTeeMarker& T : Hole.Tees)
		{
			const FVector2f P = WorldToPx(T.Pos.X, T.Pos.Z);
			FCol Dot(248, 206, 36);
			if (T.Id.Equals(TEXT("blue"), ESearchCase::IgnoreCase)) Dot = FCol(68, 146, 245);
			else if (T.Id.Equals(TEXT("red"), ESearchCase::IgnoreCase)) Dot = FCol(232, 66, 62);
			else if (T.Id.Equals(TEXT("orange"), ESearchCase::IgnoreCase)) Dot = FCol(246, 136, 38);
			else if (T.Id.Equals(TEXT("white"), ESearchCase::IgnoreCase)) Dot = FCol(246, 248, 250);
			Cv.FillCircle(P.X, P.Y, 5.2f, FCol(8, 24, 15, 0.9f));
			Cv.FillCircle(P.X, P.Y, 3.8f, Dot);
		}

		// Main back tee dot
		Cv.FillCircle(TeePx.X, TeePx.Y, 7.5f, FCol(8, 24, 15, 0.95f));
		Cv.FillCircle(TeePx.X, TeePx.Y, 5.6f, FCol(252, 252, 250));

		// Cup + crimson tournament flagstick & pennant at Pin
		Cv.FillCircle(PinPx.X, PinPx.Y, 6.0f, FCol(8, 24, 15, 0.95f));
		Cv.FillCircle(PinPx.X, PinPx.Y, 4.2f, FCol(255, 255, 255));
		Cv.DrawCapsule(PinPx.X, PinPx.Y, PinPx.X, PinPx.Y - 28.f, 1.5f, FCol(255, 248, 224));
		Cv.FillTriangle(
			FVector2f(PinPx.X + 1.f, PinPx.Y - 28.f),
			FVector2f(PinPx.X + 20.f, PinPx.Y - 21.f),
			FVector2f(PinPx.X + 1.f, PinPx.Y - 14.f),
			FCol(232, 48, 44));
		Cv.FillCircle(PinPx.X, PinPx.Y - 28.5f, 2.2f, FCol(244, 212, 118));
	}
}

UTexture2D* HqBuildTeeSignTexture(const FHqHole& Hole, UObject* Outer)
{
	constexpr int32 W = 1024;
	constexpr int32 H = 640;
	FSignCanvas Cv(W, H);

	// 1. Deep heritage forest-green enamel background with subtle vertical gradient & vignette
	const FCol TopGreen(22, 68, 46);
	const FCol BotGreen(10, 36, 24);
	for (int32 Y = 0; Y < H; Y++)
	{
		const float V = (float)Y / (float)(H - 1);
		for (int32 X = 0; X < W; X++)
		{
			const float U = (float)X / (float)(W - 1);
			const float Dx = (U - 0.5f) * 2.f;
			const float Dy = (V - 0.42f) * 2.f;
			const float Vig = FMath::Clamp(1.f - 0.24f * (Dx * Dx + Dy * Dy), 0.72f, 1.0f);
			// subtle diagonal satin enamel sheen
			const float Sheen = 0.04f * FMath::Exp(-FMath::Square((U * 0.85f + V * 0.65f - 0.55f) * 4.5f));
			const FCol Base = FCol::Lerp(TopGreen, BotGreen, V);
			const uint8 R = (uint8)FMath::Clamp(FMath::RoundToInt((Base.R * Vig + Sheen) * 255.f), 0, 255);
			const uint8 G = (uint8)FMath::Clamp(FMath::RoundToInt((Base.G * Vig + Sheen * 1.1f) * 255.f), 0, 255);
			const uint8 B = (uint8)FMath::Clamp(FMath::RoundToInt((Base.B * Vig + Sheen * 0.8f) * 255.f), 0, 255);
			Cv.SetPixel(X, Y, R, G, B);
		}
	}

	// 2. Classic double brushed-gold chamfered frame + corner diamonds
	const FCol GoldBright(242, 214, 134);
	const FCol GoldMid(216, 178, 88);
	const FCol GoldDeep(142, 106, 36);
	const FCol Ivory(255, 253, 244);

	Cv.StrokeChamferRect(20.f, 20.f, W - 20.f, H - 20.f, 24.f, 3.6f, GoldMid);
	Cv.StrokeChamferRect(18.5f, 18.5f, W - 21.5f, H - 21.5f, 24.f, 1.1f, GoldBright);
	Cv.StrokeChamferRect(32.f, 32.f, W - 32.f, H - 32.f, 16.f, 1.35f, GoldMid);
	// Corner diamond ornaments
	for (const float Cx : { 46.f, (float)W - 46.f })
	{
		for (const float Cy : { 46.f, (float)H - 46.f })
		{
			Cv.DrawDiamond(Cx, Cy, 5.2f, GoldBright);
		}
	}

	// 3. Top Header Bar: Course Name + gold ornamental rules
	const FString CourseTitle = CourseTitleFor(Hole);
	const float TitleH = 34.f;
	const float TitleTrack = 0.28f;
	const float TitleW = MeasureTextWidth(CourseTitle, TitleH, TitleTrack);
	const float TitleX = 0.5f * ((float)W - TitleW);
	DrawVectorText(Cv, CourseTitle, TitleX, 54.f, TitleH, 3.0f, GoldBright, TitleTrack, true);

	// Flanking ornamental lines + diamonds
	const float RuleY = 71.f;
	const float LeftEnd = FMath::Max(76.f, TitleX - 28.f);
	const float RightStart = FMath::Min((float)W - 76.f, TitleX + TitleW + 28.f);
	if (LeftEnd > 84.f)
	{
		Cv.FillRect(72.f, RuleY - 1.2f, LeftEnd - 12.f, RuleY + 1.2f, GoldMid);
		Cv.DrawDiamond(LeftEnd, RuleY, 5.5f, GoldBright);
	}
	if (RightStart < (float)W - 84.f)
	{
		Cv.DrawDiamond(RightStart, RuleY, 5.5f, GoldBright);
		Cv.FillRect(RightStart + 12.f, RuleY - 1.2f, (float)W - 72.f, RuleY + 1.2f, GoldMid);
	}
	// Full header divider rule
	Cv.FillRect(54.f, 108.f, (float)W - 54.f, 111.f, GoldMid);
	Cv.FillRect(54.f, 111.f, (float)W - 54.f, 112.5f, GoldDeep);

	// 4. Left Info Column: Huge "HÅL X" + "PAR Y" badge
	const FString HalLabel = TEXT("HÅL");
	DrawVectorText(Cv, HalLabel, 64.f, 152.f, 32.f, 3.0f, GoldBright, 0.18f, true);

	const FString NumStr = FString::Printf(TEXT("%d"), FMath::Max(1, Hole.Number));
	const float NumH = (NumStr.Len() > 1) ? 98.f : 112.f;
	const float NumY = (NumStr.Len() > 1) ? 148.f : 138.f;
	const float NumX = (NumStr.Len() > 1) ? 168.f : 192.f;
	DrawVectorText(Cv, NumStr, NumX, NumY, NumH, (NumStr.Len() > 1) ? 8.2f : 9.4f, Ivory, 0.12f, true);

	// Gold-framed PAR badge
	const float BadgeX0 = 348.f, BadgeY0 = 160.f, BadgeX1 = 528.f, BadgeY1 = 228.f;
	Cv.FillChamferRect(BadgeX0, BadgeY0, BadgeX1, BadgeY1, 8.f, FCol(8, 30, 20, 0.92f));
	Cv.StrokeChamferRect(BadgeX0, BadgeY0, BadgeX1, BadgeY1, 8.f, 2.0f, GoldMid);
	const FString ParStr = FString::Printf(TEXT("PAR %d"), FMath::Clamp(Hole.Par, 3, 6));
	const float ParH = 32.f;
	const float ParW = MeasureTextWidth(ParStr, ParH, 0.16f);
	DrawVectorText(Cv, ParStr, 0.5f * (BadgeX0 + BadgeX1 - ParW), BadgeY0 + 18.f, ParH, 3.0f, Ivory, 0.16f, true);

	// Horizontal divider between header & tee yardage table
	Cv.FillRect(58.f, 274.f, 530.f, 276.5f, GoldMid);

	// 5. Tee Yardage Table (VIT, GUL, BLÅ, RÖD, ORANGE)
	TArray<FTeeRow> Rows;
	BuildTeeRows(Hole, Rows);
	const float RowStep = (Rows.Num() >= 5) ? 56.f : 68.f;
	const float StartY = (Rows.Num() >= 5) ? 298.f : 308.f;

	for (int32 I = 0; I < Rows.Num(); I++)
	{
		const FTeeRow& Row = Rows[I];
		const float Ry = StartY + I * RowStep;
		const float MidY = Ry + 16.f;

		// Subtle alternating band for effortless projector readability
		if ((I & 1) == 0)
		{
			Cv.FillRect(58.f, Ry - 8.f, 530.f, Ry + 40.f, FCol(255, 255, 255, 0.04f));
		}

		// Colored circular tee dot with dark shadow + gold rim
		Cv.FillCircle(82.f, MidY + 2.f, 13.5f, FCol(4, 14, 9, 0.65f));
		Cv.FillCircle(80.f, MidY, 13.5f, GoldBright);
		Cv.FillCircle(80.f, MidY, 11.2f, Row.DotColor);

		// Tee label
		const float LblH = 29.f;
		DrawVectorText(Cv, Row.Label, 112.f, Ry + 2.f, LblH, 2.6f, FCol(240, 232, 204), 0.14f, true);

		// Distance right-aligned
		const FString DistStr = FString::Printf(TEXT("%d m"), Row.DistM);
		const float DistH = 31.f;
		const float DistW = MeasureTextWidth(DistStr, DistH, 0.12f);
		const float DistX = 520.f - DistW;
		DrawVectorText(Cv, DistStr, DistX, Ry + 1.f, DistH, 2.9f, Ivory, 0.12f, true);

		// Subtle gold leader dots between label & distance
		const float LblEnd = 112.f + MeasureTextWidth(Row.Label, LblH, 0.14f) + 16.f;
		const float DotEnd = DistX - 16.f;
		for (float Dx = LblEnd; Dx < DotEnd; Dx += 11.f)
		{
			Cv.FillCircle(Dx, MidY + 4.f, 1.5f, FCol(216, 178, 88, 0.42f));
		}
	}

	// 6. Right Inset Panel: Real Top-Down Hole Diagram
	DrawHoleDiagram(Cv, Hole, 562, 136, 968, 582);

	// Upload BGRA8 to transient UTexture2D
	UTexture2D* Tex = UTexture2D::CreateTransient(W, H, PF_B8G8R8A8);
	if (!Tex || !Tex->GetPlatformData() || Tex->GetPlatformData()->Mips.Num() == 0) return nullptr;
	Tex->SRGB = true;
	Tex->Filter = TF_Bilinear;
	Tex->AddressX = TA_Clamp;
	Tex->AddressY = TA_Clamp;
	Tex->NeverStream = true;

	FTexture2DMipMap& Mip = Tex->GetPlatformData()->Mips[0];
	void* Dst = Mip.BulkData.Lock(LOCK_READ_WRITE);
	FMemory::Memcpy(Dst, Cv.Bgra.GetData(), Cv.Bgra.Num());
	Mip.BulkData.Unlock();
	Tex->UpdateResource();
	return Tex;
}

UTexture2D* HqCreateFlagTexture(int32 HoleNumber, bool bKidsOrAlt)
{
	constexpr int32 W = 512;
	constexpr int32 H = 320;
	FSignCanvas Cv(W, H);

	// 1. Rich championship crimson/scarlet cloth with a soft fold shading and a fine woven grain
	const FCol TopRed = bKidsOrAlt ? FCol(236, 52, 44) : FCol(214, 26, 22);
	const FCol BotRed = bKidsOrAlt ? FCol(196, 24, 40) : FCol(168, 12, 16);
	for (int32 Y = 0; Y < H; Y++)
	{
		const float V = (float)Y / (float)(H - 1);
		for (int32 X = 0; X < W; X++)
		{
			const float U = (float)X / (float)(W - 1);
			const FCol Base = FCol::Lerp(TopRed, BotRed, V * 0.85f + 0.05f);
			// gentle vertical folds running away from the pole (right edge = pole side is arbitrary; keep symmetric)
			const float Fold = 0.045f * FMath::Sin(U * 6.2832f * 2.5f + V * 1.3f) + 0.02f * FMath::Sin(U * 6.2832f * 5.5f - V * 2.1f);
			// fine woven grain
			const float Weave = (((X & 1) ^ (Y & 1)) ? 0.012f : -0.012f);
			const float Dx = (U - 0.5f) * 2.f;
			const float Dy = (V - 0.5f) * 2.f;
			const float Vig = 1.f - 0.10f * (Dx * Dx * 0.6f + Dy * Dy * 0.6f);
			const float K = (1.f + Fold + Weave) * Vig;
			Cv.SetPixel(X, Y,
				(uint8)FMath::Clamp(FMath::RoundToInt(Base.R * K * 255.f), 0, 255),
				(uint8)FMath::Clamp(FMath::RoundToInt(Base.G * K * 255.f), 0, 255),
				(uint8)FMath::Clamp(FMath::RoundToInt(Base.B * K * 255.f), 0, 255));
		}
	}

	// 2. Woven gold/cream inner border trim (double line)
	const FCol Cream(250, 236, 196);
	const float In = 20.f;
	Cv.FillRect(In, In, W - In, In + 5.f, Cream);
	Cv.FillRect(In, H - In - 5.f, W - In, H - In, Cream);
	Cv.FillRect(In, In, In + 5.f, H - In, Cream);
	Cv.FillRect(W - In - 5.f, In, W - In, H - In, Cream);
	const float In2 = 32.f;
	Cv.FillRect(In2, In2, W - In2, In2 + 2.f, FCol(236, 196, 104, 0.85f));
	Cv.FillRect(In2, H - In2 - 2.f, W - In2, H - In2, FCol(236, 196, 104, 0.85f));
	Cv.FillRect(In2, In2, In2 + 2.f, H - In2, FCol(236, 196, 104, 0.85f));
	Cv.FillRect(W - In2 - 2.f, In2, W - In2, H - In2, FCol(236, 196, 104, 0.85f));

	// 3. Large bold hole number, centred, cream-white with a dark edge and drop shadow
	const FString Num = FString::Printf(TEXT("%d"), FMath::Clamp(HoleNumber, 1, 99));
	const float NumH = 196.f;
	const float Track = 0.06f;
	const float NumW = MeasureTextWidth(Num, NumH, Track);
	const float NumX = 0.5f * ((float)W - NumW);
	const float NumY = 0.5f * ((float)H - NumH) - 2.f;
	const float Stroke = 15.f;
	// dark drop shadow
	DrawVectorText(Cv, Num, NumX + 5.f, NumY + 7.f, NumH, Stroke + 5.f, FCol(60, 4, 6, 0.55f), Track, false);
	// dark outline (drawn as a thicker stroke underneath)
	DrawVectorText(Cv, Num, NumX, NumY, NumH, Stroke + 4.5f, FCol(92, 6, 8, 0.95f), Track, false);
	// main cream-white numeral
	DrawVectorText(Cv, Num, NumX, NumY, NumH, Stroke, FCol(255, 252, 240), Track, false);

	UTexture2D* Tex = UTexture2D::CreateTransient(W, H, PF_B8G8R8A8);
	if (!Tex || !Tex->GetPlatformData() || Tex->GetPlatformData()->Mips.Num() == 0) return nullptr;
	Tex->SRGB = true;
	Tex->Filter = TF_Bilinear;
	Tex->AddressX = TA_Clamp;
	Tex->AddressY = TA_Clamp;
	Tex->NeverStream = true;
	FTexture2DMipMap& Mip = Tex->GetPlatformData()->Mips[0];
	void* Dst = Mip.BulkData.Lock(LOCK_READ_WRITE);
	FMemory::Memcpy(Dst, Cv.Bgra.GetData(), Cv.Bgra.Num());
	Mip.BulkData.Unlock();
	Tex->UpdateResource();
	return Tex;
}


UTexture2D* HqBuildSignPlaqueTexture(
	const FString& MainText,
	const FString& SubText,
	const FColor& BgTop,
	const FColor& BgBot,
	const FColor& BorderCol,
	const FColor& TextCol,
	const FColor& SubCol,
	int32 W,
	int32 H)
{
	W = FMath::Clamp(W, 64, 1024);
	H = FMath::Clamp(H, 64, 1024);
	FSignCanvas Cv(W, H);

	const FCol TopC(BgTop.R, BgTop.G, BgTop.B);
	const FCol BotC(BgBot.R, BgBot.G, BgBot.B);
	const FCol Bord(BorderCol.R, BorderCol.G, BorderCol.B);
	const FCol BordSoft(BorderCol.R, BorderCol.G, BorderCol.B, 0.45f);
	const FCol Txt(TextCol.R, TextCol.G, TextCol.B);
	const FCol Sub(SubCol.R, SubCol.G, SubCol.B);

	for (int32 Y = 0; Y < H; Y++)
	{
		const float V = (float)Y / (float)FMath::Max(1, H - 1);
		const FCol RowC = FCol::Lerp(TopC, BotC, V);
		for (int32 X = 0; X < W; X++)
		{
			const float U = ((float)X / (float)FMath::Max(1, W - 1)) * 2.f - 1.f;
			const float Vig = 1.f - 0.14f * U * U;
			Cv.SetPixel(X, Y,
				(uint8)FMath::Clamp(FMath::RoundToInt(RowC.R * 255.f * Vig), 0, 255),
				(uint8)FMath::Clamp(FMath::RoundToInt(RowC.G * 255.f * Vig), 0, 255),
				(uint8)FMath::Clamp(FMath::RoundToInt(RowC.B * 255.f * Vig), 0, 255));
		}
	}

	const float Pad = FMath::Max(6.f, FMath::Min((float)W, (float)H) * 0.055f);
	const float Cham = FMath::Min(18.f, Pad * 1.1f);
	Cv.StrokeChamferRect(Pad, Pad, (float)W - Pad, (float)H - Pad, Cham, FMath::Max(2.2f, Pad * 0.24f), Bord);
	if (W >= 256 && H >= 128)
	{
		const float Pad2 = Pad + FMath::Max(6.f, Pad * 0.52f);
		Cv.StrokeChamferRect(Pad2, Pad2, (float)W - Pad2, (float)H - Pad2, Cham * 0.65f, 1.5f, BordSoft);
	}

	const bool bHasSub = !SubText.IsEmpty();
	const float MaxW = (float)W - Pad * 3.6f;

	float MainH = bHasSub ? ((float)H * 0.36f) : ((float)H * 0.50f);
	const float MainTrack = 0.14f;
	float MainW = MeasureTextWidth(MainText, MainH, MainTrack);
	if (MainW > MaxW && MainW > 1.f)
	{
		MainH *= (MaxW / MainW);
		MainW = MeasureTextWidth(MainText, MainH, MainTrack);
	}
	const float MainX = 0.5f * ((float)W - MainW);
	const float MainY = bHasSub ? ((float)H * 0.20f) : (0.5f * ((float)H - MainH));
	const float MainStroke = FMath::Clamp(MainH * 0.095f, 2.2f, 11.5f);
	DrawVectorText(Cv, MainText, MainX, MainY, MainH, MainStroke, Txt, MainTrack, true);

	if (bHasSub)
	{
		const float RuleY = MainY + MainH + (float)H * 0.08f;
		Cv.FillRect(Pad * 2.4f, RuleY - 1.5f, (float)W - Pad * 2.4f, RuleY + 1.5f, BordSoft);

		float SubH = (float)H * 0.16f;
		const float SubTrack = 0.20f;
		float SubW = MeasureTextWidth(SubText, SubH, SubTrack);
		if (SubW > MaxW && SubW > 1.f)
		{
			SubH *= (MaxW / SubW);
			SubW = MeasureTextWidth(SubText, SubH, SubTrack);
		}
		const float SubX = 0.5f * ((float)W - SubW);
		const float SubY = RuleY + (float)H * 0.06f;
		const float SubStroke = FMath::Clamp(SubH * 0.10f, 1.8f, 6.0f);
		DrawVectorText(Cv, SubText, SubX, SubY, SubH, SubStroke, Sub, SubTrack, true);
	}

	UTexture2D* Tex = UTexture2D::CreateTransient(W, H, PF_B8G8R8A8);
	if (!Tex || !Tex->GetPlatformData() || Tex->GetPlatformData()->Mips.Num() == 0) return nullptr;
	Tex->SRGB = true;
	Tex->Filter = TF_Bilinear;
	Tex->AddressX = TA_Clamp;
	Tex->AddressY = TA_Clamp;
	Tex->NeverStream = true;
	FTexture2DMipMap& Mip = Tex->GetPlatformData()->Mips[0];
	void* Dst = Mip.BulkData.Lock(LOCK_READ_WRITE);
	FMemory::Memcpy(Dst, Cv.Bgra.GetData(), Cv.Bgra.Num());
	Mip.BulkData.Unlock();
	Tex->UpdateResource();
	return Tex;
}

UTexture2D* HqBuildDartChalkboardTexture(const FString& PlayerTitle, int32 StartScore)
{
	constexpr int32 W = 512;
	constexpr int32 H = 768;
	FSignCanvas Cv(W, H);

	for (int32 Y = 0; Y < H; Y++)
	{
		const float V = (float)Y / (float)(H - 1);
		for (int32 X = 0; X < W; X++)
		{
			const float U = (float)X / (float)(W - 1);
			const float Dust = 0.5f + 0.5f * FMath::Sin(U * 11.f + V * 7.f) * FMath::Cos(U * 17.f - V * 13.f);
			const uint8 Base = (uint8)FMath::Clamp(FMath::RoundToInt(22.f + Dust * 10.f + (1.f - V) * 6.f), 16, 42);
			Cv.SetPixel(X, Y, Base, (uint8)(Base + 5), (uint8)(Base + 4));
		}
	}

	const FCol Gold(224, 186, 94);
	const FCol Chalk(244, 240, 224);
	const FCol ChalkDim(210, 206, 188, 0.72f);
	const FCol Rule(220, 214, 192, 0.42f);

	Cv.StrokeChamferRect(18.f, 18.f, W - 18.f, H - 18.f, 12.f, 3.0f, Gold);
	Cv.FillRect(30.f, 32.f, W - 30.f, 118.f, FCol(46, 36, 22, 0.85f));
	const float Th = 42.f;
	const float Tw = MeasureTextWidth(PlayerTitle, Th, 0.16f);
	DrawVectorText(Cv, PlayerTitle, 0.5f * (W - Tw), 54.f, Th, 4.0f, Gold, 0.16f, true);

	const FString ScoreStr = FString::Printf(TEXT("%d"), StartScore);
	const float Sh = 122.f;
	const float Sw = MeasureTextWidth(ScoreStr, Sh, 0.12f);
	DrawVectorText(Cv, ScoreStr, 0.5f * (W - Sw), 156.f, Sh, 10.5f, Chalk, 0.12f, true);

	Cv.FillRect(34.f, 310.f, W - 34.f, 314.f, Gold);
	Cv.FillRect(W * 0.52f, 314.f, W * 0.52f + 3.f, H - 40.f, Rule);

	const TCHAR* Rounds[] = { TEXT("R1"), TEXT("R2"), TEXT("R3"), TEXT("R4"), TEXT("R5") };
	const TCHAR* Vals[]   = { TEXT("60"), TEXT("45"), TEXT("81"), TEXT("26"), TEXT("--") };
	for (int32 i = 0; i < 5; i++)
	{
		const float Ry = 342.f + i * 78.f;
		DrawVectorText(Cv, Rounds[i], 64.f, Ry, 38.f, 3.5f, ChalkDim, 0.14f, true);
		DrawVectorText(Cv, Vals[i], W * 0.62f, Ry, 38.f, 3.6f, Chalk, 0.14f, true);
		if (i < 4) Cv.FillRect(38.f, Ry + 56.f, W - 38.f, Ry + 58.f, Rule);
	}

	UTexture2D* Tex = UTexture2D::CreateTransient(W, H, PF_B8G8R8A8);
	if (!Tex || !Tex->GetPlatformData() || Tex->GetPlatformData()->Mips.Num() == 0) return nullptr;
	Tex->SRGB = true;
	Tex->Filter = TF_Bilinear;
	Tex->AddressX = TA_Clamp;
	Tex->AddressY = TA_Clamp;
	Tex->NeverStream = true;
	FTexture2DMipMap& Mip = Tex->GetPlatformData()->Mips[0];
	void* Dst = Mip.BulkData.Lock(LOCK_READ_WRITE);
	FMemory::Memcpy(Dst, Cv.Bgra.GetData(), Cv.Bgra.Num());
	Mip.BulkData.Unlock();
	Tex->UpdateResource();
	return Tex;
}
