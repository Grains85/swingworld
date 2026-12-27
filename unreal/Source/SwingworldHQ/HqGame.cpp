#include "HqGame.h"

#include "Engine/Canvas.h"
#include "CanvasItem.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "Engine/Texture2D.h"
#include "EngineUtils.h"
#include "HqWorld.h"

namespace
{
	FString FormatToPar(int32 ToPar)
	{
		if (ToPar == 0) return TEXT("E");
		return ToPar > 0 ? FString::Printf(TEXT("+%d"), ToPar) : FString::Printf(TEXT("%d"), ToPar);
	}

	FLinearColor ToParColor(int32 ToPar)
	{
		if (ToPar < 0) return FLinearColor(0.24f, 0.88f, 0.48f, 1.f);
		if (ToPar > 0) return FLinearColor(1.0f, 0.56f, 0.34f, 1.f);
		return FLinearColor(0.95f, 0.97f, 1.f, 1.f);
	}

	FString LocalizeLie(const FString& Lie, bool bEn)
	{
		if (Lie.Equals(TEXT("tee"), ESearchCase::IgnoreCase)) return TEXT("TEE");
		if (Lie.Equals(TEXT("fairway"), ESearchCase::IgnoreCase)) return TEXT("FAIRWAY");
		if (Lie.Equals(TEXT("green"), ESearchCase::IgnoreCase)) return TEXT("GREEN");
		if (Lie.Equals(TEXT("fringe"), ESearchCase::IgnoreCase)) return bEn ? TEXT("FRINGE") : TEXT("FÖRGREEN");
		if (Lie.Equals(TEXT("bunker"), ESearchCase::IgnoreCase)) return TEXT("BUNKER");
		if (Lie.Equals(TEXT("water"), ESearchCase::IgnoreCase)) return bEn ? TEXT("WATER") : TEXT("VATTEN");
		return TEXT("ROUGH");
	}

	FLinearColor LieColor(const FString& Lie)
	{
		if (Lie.Equals(TEXT("tee"), ESearchCase::IgnoreCase)) return FLinearColor(0.86f, 0.68f, 0.16f, 0.95f);
		if (Lie.Equals(TEXT("fairway"), ESearchCase::IgnoreCase)) return FLinearColor(0.18f, 0.66f, 0.32f, 0.95f);
		if (Lie.Equals(TEXT("green"), ESearchCase::IgnoreCase) || Lie.Equals(TEXT("fringe"), ESearchCase::IgnoreCase)) return FLinearColor(0.16f, 0.78f, 0.42f, 0.95f);
		if (Lie.Equals(TEXT("bunker"), ESearchCase::IgnoreCase)) return FLinearColor(0.82f, 0.68f, 0.38f, 0.95f);
		return FLinearColor(0.42f, 0.52f, 0.22f, 0.95f);
	}
}

AHqGameMode::AHqGameMode()
{
	HUDClass = AHqHud::StaticClass();
	DefaultPawnClass = nullptr;
}

void AHqGameMode::StartPlay()
{
	Super::StartPlay();
	GetWorld()->SpawnActor<AHqWorld>();
}

void AHqHud::Letter(const FString& Text, float X, float Y, float Height, const FLinearColor& Colour, bool bCentre, bool bRight)
{
	if (Text.IsEmpty() || !GEngine) return;
	UFont* Font = GEngine->GetLargeFont();
	float W = 0.f, H = 0.f;
	GetTextSize(Text, W, H, Font, 1.f);
	if (H <= 0.f) return;
	const float Scale = Height / H;
	float Left = X;
	if (bCentre) Left = X - W * Scale * 0.5f;
	else if (bRight) Left = X - W * Scale;
	const float Off = FMath::Max(1.f, Height * 0.06f);
	DrawText(Text, FLinearColor(0.f, 0.f, 0.f, 0.75f), Left + Off, Y + Off, Font, Scale);
	DrawText(Text, Colour, Left, Y, Font, Scale);
}

void AHqHud::Panel(float X, float Y, float W, float H, const FLinearColor& Bg, const FLinearColor& Border, float AccentH, const FLinearColor& Accent)
{
	DrawRect(Bg, X, Y, W, H);
	if (AccentH > 0.f) DrawRect(Accent, X, Y, W, AccentH);
	const float B = 1.5f;
	DrawLine(X, Y, X + W, Y, Border, B);
	DrawLine(X + W, Y, X + W, Y + H, Border, B);
	DrawLine(X + W, Y + H, X, Y + H, Border, B);
	DrawLine(X, Y + H, X, Y, Border, B);
}

void AHqHud::DrawCircleOutline(float Cx, float Cy, float Radius, int32 Segs, const FLinearColor& Col, float Thick)
{
	for (int32 I = 0; I < Segs; I++)
	{
		const float A0 = UE_TWO_PI * (float)I / (float)Segs;
		const float A1 = UE_TWO_PI * (float)(I + 1) / (float)Segs;
		DrawLine(Cx + FMath::Cos(A0) * Radius, Cy + FMath::Sin(A0) * Radius, Cx + FMath::Cos(A1) * Radius, Cy + FMath::Sin(A1) * Radius, Col, Thick);
	}
}

void AHqHud::DrawDot(float Cx, float Cy, float R, const FLinearColor& Col)
{
	DrawRect(Col, Cx - R, Cy - R, R * 2.f, R * 2.f);
}

void AHqHud::DrawHeader(float W, float H, float U)
{
	const bool bEn = World->bEnglish;
	const FLinearColor GlassBg(0.04f, 0.08f, 0.14f, 0.80f);
	const FLinearColor Border(0.88f, 0.94f, 1.f, 0.24f);
	const FLinearColor Gold(0.98f, 0.80f, 0.28f, 1.f);

	// 1. Top-left ← MENY button
	const float MenuX = 24.f * U, MenuY = 22.f * U, MenuW = 172.f * U, MenuH = 44.f * U;
	Panel(MenuX, MenuY, MenuW, MenuH, FLinearColor(0.05f, 0.10f, 0.18f, 0.86f), FLinearColor(0.98f, 0.80f, 0.28f, 0.65f));
	Letter(bEn ? TEXT("< MENU (Esc)") : TEXT("< MENY (Esc)"), MenuX + MenuW * 0.5f, MenuY + 11.f * U, 20.f * U, FLinearColor::White, true);

	// 2. Hole & Round Header card
	const float Hx = 210.f * U, Hy = 22.f * U, Hw = 490.f * U, Hh = 84.f * U;
	Panel(Hx, Hy, Hw, Hh, GlassBg, Border, 3.f * U, Gold);

	// Top row: Course Name + Season pill + Hole & Par
	const FString Course = World->CourseName.IsEmpty() ? (bEn ? TEXT("Autumn Ridge") : TEXT("Höstparken")) : World->CourseName;
	Letter(Course.ToUpper(), Hx + 16.f * U, Hy + 11.f * U, 21.f * U, Gold);

	const bool bSummer = World->SeasonName.Equals(TEXT("summer"), ESearchCase::IgnoreCase);
	const FString SeasonLbl = bSummer ? (bEn ? TEXT("SUMMER") : TEXT("SOMMAR")) : (bEn ? TEXT("AUTUMN") : TEXT("HÖST"));
	const FLinearColor SeasonBg = bSummer ? FLinearColor(0.14f, 0.56f, 0.28f, 0.90f) : FLinearColor(0.76f, 0.36f, 0.10f, 0.90f);
	DrawRect(SeasonBg, Hx + Hw - 98.f * U, Hy + 10.f * U, 84.f * U, 22.f * U);
	Letter(SeasonLbl, Hx + Hw - 56.f * U, Hy + 13.f * U, 15.f * U, FLinearColor::White, true);

	const FString HoleTag = FString::Printf(TEXT("%s %d  ·  PAR %d"), bEn ? TEXT("HOLE") : TEXT("HÅL"), World->HoleNum, World->HolePar);
	Letter(HoleTag, Hx + Hw - 112.f * U, Hy + 11.f * U, 20.f * U, FLinearColor(0.92f, 0.96f, 1.f, 1.f), false, true);

	// Divider
	DrawLine(Hx + 14.f * U, Hy + 40.f * U, Hx + Hw - 14.f * U, Hy + 40.f * U, FLinearColor(1.f, 1.f, 1.f, 0.14f), 1.f);

	// Bottom row: Distance to Pin + Plays-like + Player + Stroke + Score-to-Par
	const int32 DistM = FMath::Max(1, FMath::RoundToInt(World->ToPin));
	const int32 PlaysM = FMath::Max(1, FMath::RoundToInt(World->PlaysLike > 0.f ? World->PlaysLike : World->ToPin));
	Letter(FString::Printf(TEXT("%d m"), DistM), Hx + 16.f * U, Hy + 47.f * U, 30.f * U, FLinearColor::White);
	if (FMath::Abs(PlaysM - DistM) >= 2)
	{
		const FString Pl = bEn ? FString::Printf(TEXT("plays %d m"), PlaysM) : FString::Printf(TEXT("spelas %d m"), PlaysM);
		Letter(Pl, Hx + 112.f * U, Hy + 54.f * U, 18.f * U, FLinearColor(0.72f, 0.86f, 1.f, 0.95f));
	}

	const FString PlayerStr = FString::Printf(TEXT("%s  ·  %s %d"),
		*World->PlayerName,
		bEn ? TEXT("Stroke") : TEXT("Slag"),
		FMath::Max(1, World->StrokeNum));
	Letter(PlayerStr, Hx + Hw - 78.f * U, Hy + 52.f * U, 20.f * U, FLinearColor(0.90f, 0.94f, 1.f, 0.95f), false, true);

	// Score-to-Par badge
	const FString ParStr = FormatToPar(World->ToPar);
	const FLinearColor ParBg = World->ToPar < 0 ? FLinearColor(0.10f, 0.44f, 0.24f, 0.95f) : (World->ToPar > 0 ? FLinearColor(0.50f, 0.22f, 0.12f, 0.95f) : FLinearColor(0.18f, 0.24f, 0.34f, 0.95f));
	DrawRect(ParBg, Hx + Hw - 64.f * U, Hy + 47.f * U, 50.f * U, 28.f * U);
	Letter(ParStr, Hx + Hw - 39.f * U, Hy + 51.f * U, 20.f * U, ToParColor(World->ToPar), true);
}

void AHqHud::DrawWind(float W, float H, float U)
{
	const bool bEn = World->bEnglish;
	const float Size = 110.f * U;
	const float X = W - 208.f * U - Size - 12.f * U;
	const float Y = 22.f * U;
	Panel(X, Y, Size, Size, FLinearColor(0.04f, 0.08f, 0.14f, 0.80f), FLinearColor(0.88f, 0.94f, 1.f, 0.24f));

	Letter(bEn ? TEXT("WIND") : TEXT("VIND"), X + Size * 0.5f, Y + 7.f * U, 14.f * U, FLinearColor(0.72f, 0.86f, 1.f, 0.90f), true);

	const float Cx = X + Size * 0.5f;
	const float Cy = Y + 52.f * U;
	const float Rad = 26.f * U;
	DrawCircleOutline(Cx, Cy, Rad, 24, FLinearColor(0.72f, 0.88f, 1.f, 0.38f), 1.5f * U);

	// Wind direction relative to current aim (0 = tailwind away from player = UP on screen)
	const float Rel = World->WindDirRad - World->AimHeading;
	const float Dx = FMath::Sin(Rel);
	const float Dy = -FMath::Cos(Rel);
	const float Len = Rad * 0.78f;
	const float X0 = Cx - Dx * Len * 0.65f;
	const float Y0 = Cy - Dy * Len * 0.65f;
	const float X1 = Cx + Dx * Len;
	const float Y1 = Cy + Dy * Len;
	const FLinearColor ArrowCol(0.32f, 0.86f, 1.f, 1.f);
	DrawLine(X0, Y0, X1, Y1, ArrowCol, 3.f * U);
	// Arrowhead
	const float Px = -Dy, Py = Dx;
	const float Head = 8.f * U;
	DrawLine(X1, Y1, X1 - Dx * Head + Px * Head * 0.55f, Y1 - Dy * Head + Py * Head * 0.55f, ArrowCol, 2.8f * U);
	DrawLine(X1, Y1, X1 - Dx * Head - Px * Head * 0.55f, Y1 - Dy * Head - Py * Head * 0.55f, ArrowCol, 2.8f * U);

	Letter(FString::Printf(TEXT("%.1f m/s"), World->WindSpeedMs), Cx, Y + Size - 24.f * U, 17.f * U, FLinearColor::White, true);
}

void AHqHud::DrawMinimap(float W, float H, float U)
{
	if (!World->MinimapTex) return;
	const bool bEn = World->bEnglish;
	const float CardW = 184.f * U;
	const float CardH = 260.f * U;
	const float CardX = W - CardW - 24.f * U;
	const float CardY = 22.f * U;
	Panel(CardX, CardY, CardW, CardH, FLinearColor(0.04f, 0.08f, 0.14f, 0.82f), FLinearColor(0.88f, 0.94f, 1.f, 0.28f), 3.f * U, FLinearColor(0.32f, 0.82f, 0.46f, 1.f));

	const float ImgX = CardX + 10.f * U;
	const float ImgY = CardY + 10.f * U;
	const float ImgW = CardW - 20.f * U;
	const float ImgH = 222.f * U;
	DrawTextureSimple(World->MinimapTex, ImgX, ImgY, ImgW / (float)World->MinimapTex->GetSizeX());

	auto ToScreen = [&](float X, float Z) -> FVector2D
	{
		const FVector2D UV = World->WorldToMinimapUV(X, Z);
		return FVector2D(ImgX + FMath::Clamp(UV.X, 0.02f, 0.98f) * ImgW, ImgY + FMath::Clamp(UV.Y, 0.02f, 0.98f) * ImgH);
	};

	const FHqHole& Hole = World->GetHole();
	const FVector2D TeePt = ToScreen(Hole.Tee.X, Hole.Tee.Z);
	const FVector2D PinPt = ToScreen(Hole.Pin.X, Hole.Pin.Z);
	const FVector2D BallPt = ToScreen(World->BallWorldXZ.X, World->BallWorldXZ.Y);

	// Aim line from ball along AimHeading
	const float AimLenM = FMath::Min(World->ToPin, 160.f);
	const float AimEndX = World->BallWorldXZ.X + FMath::Sin(World->AimHeading) * AimLenM;
	const float AimEndZ = World->BallWorldXZ.Y - FMath::Cos(World->AimHeading) * AimLenM;
	const FVector2D AimPt = ToScreen(AimEndX, AimEndZ);
	DrawLine(BallPt.X, BallPt.Y, AimPt.X, AimPt.Y, FLinearColor(1.f, 0.88f, 0.30f, 0.88f), 2.f * U);

	// Tee marker (gold dot)
	DrawDot(TeePt.X, TeePt.Y, 3.5f * U, FLinearColor(0.98f, 0.78f, 0.22f, 1.f));

	// Pin marker (white ring + crimson dot)
	DrawDot(PinPt.X, PinPt.Y, 5.f * U, FLinearColor::White);
	DrawDot(PinPt.X, PinPt.Y, 3.2f * U, FLinearColor(0.92f, 0.16f, 0.16f, 1.f));

	// Live Ball marker (gold halo + crisp white dot)
	DrawDot(BallPt.X, BallPt.Y, 5.5f * U, FLinearColor(1.f, 0.84f, 0.22f, 0.95f));
	DrawDot(BallPt.X, BallPt.Y, 3.5f * U, FLinearColor::White);

	// Footer
	Letter(bEn ? TEXT("MINIMAP") : TEXT("MINIKARTA"), CardX + 12.f * U, CardY + CardH - 22.f * U, 14.f * U, FLinearColor(0.75f, 0.85f, 0.96f, 0.9f));
	Letter(FString::Printf(TEXT("%d m"), FMath::RoundToInt(World->ToPin)), CardX + CardW - 12.f * U, CardY + CardH - 22.f * U, 15.f * U, FLinearColor::White, false, true);
}

void AHqHud::DrawBottomBar(float W, float H, float U)
{
	const bool bEn = World->bEnglish;
	const float BarW = 790.f * U;
	const float BarH = 66.f * U;
	const float BarX = 24.f * U;
	const float BarY = H - BarH - 22.f * U;
	Panel(BarX, BarY, BarW, BarH, FLinearColor(0.04f, 0.08f, 0.14f, 0.82f), FLinearColor(0.88f, 0.94f, 1.f, 0.24f));

	// Lie pill
	const FString LieLbl = LocalizeLie(World->LieName, bEn);
	const float PillW = 108.f * U, PillH = 30.f * U;
	DrawRect(LieColor(World->LieName), BarX + 14.f * U, BarY + 10.f * U, PillW, PillH);
	Letter(LieLbl, BarX + 14.f * U + PillW * 0.5f, BarY + 16.f * U, 17.f * U, FLinearColor::White, true);

	// Club & Elevation
	const FString ClubStr = World->ClubName.IsEmpty() ? TEXT("Driver") : World->ClubName;
	Letter(ClubStr, BarX + 136.f * U, BarY + 13.f * U, 24.f * U, FLinearColor::White);

	const FString ElevStr = FString::Printf(TEXT("%s%.1f m"), World->ElevM >= 0.f ? TEXT("+") : TEXT(""), World->ElevM);
	const FLinearColor ElevCol = World->ElevM > 0.4f ? FLinearColor(1.f, 0.68f, 0.42f, 1.f) : (World->ElevM < -0.4f ? FLinearColor(0.46f, 0.88f, 1.f, 1.f) : FLinearColor(0.80f, 0.88f, 0.95f, 1.f));
	Letter(ElevStr, BarX + 274.f * U, BarY + 16.f * U, 19.f * U, ElevCol);

	// Aim offset
	const int32 AimDeg = FMath::RoundToInt(World->AimOffsetDeg);
	FString AimStr;
	if (AimDeg == 0) AimStr = bEn ? TEXT("Aim: Center") : TEXT("Sikte: Rakt");
	else if (AimDeg > 0) AimStr = bEn ? FString::Printf(TEXT("Aim: +%d deg R"), AimDeg) : FString::Printf(TEXT("Sikte: +%d gr H"), AimDeg);
	else AimStr = bEn ? FString::Printf(TEXT("Aim: %d deg L"), AimDeg) : FString::Printf(TEXT("Sikte: %d gr V"), AimDeg);
	Letter(AimStr, BarX + 378.f * U, BarY + 16.f * U, 19.f * U, FLinearColor(1.f, 0.88f, 0.42f, 1.f));

	// Controls hint row
	const FString Hints = bEn
		? TEXT("Left/Right Aim  ·  Space Hit  ·  Tab Scorecard  ·  G Grid  ·  Esc Menu")
		: TEXT("Vänster/Höger Sikta  ·  Mellanslag Slå  ·  Tab Scorekort  ·  G Rutnät  ·  Esc Meny");
	Letter(Hints, BarX + 14.f * U, BarY + 45.f * U, 14.f * U, FLinearColor(0.72f, 0.82f, 0.94f, 0.88f));
}

void AHqHud::DrawTelemetry(float W, float H, float U)
{
	if (!World->Telemetry.bValid) return;
	const bool bEn = World->bEnglish;
	const FHqTelemetry& T = World->Telemetry;

	const float CardW = 602.f * U;
	const float CardH = 86.f * U;
	const float CardX = W - CardW - 24.f * U;
	const float CardY = H - CardH - 22.f * U;
	Panel(CardX, CardY, CardW, CardH, FLinearColor(0.04f, 0.08f, 0.14f, 0.86f), FLinearColor(0.98f, 0.80f, 0.28f, 0.45f), 3.f * U, FLinearColor(0.98f, 0.80f, 0.28f, 1.f));

	struct FCol { FString Lbl; FString Val; FLinearColor Col; };
	const FLinearColor Gold(1.f, 0.86f, 0.34f, 1.f);
	const FLinearColor Cyan(0.45f, 0.90f, 1.f, 1.f);
	const FString OffStr = FMath::Abs(T.Offline) < 0.15f
		? TEXT("0.0 m")
		: FString::Printf(TEXT("%.1f %s"), FMath::Abs(T.Offline), T.Offline > 0 ? (bEn ? TEXT("R") : TEXT("H")) : (bEn ? TEXT("L") : TEXT("V")));

	const FCol Cols[7] = {
		{ TEXT("CARRY"), FString::Printf(TEXT("%.0f m"), T.Carry), Gold },
		{ TEXT("TOTAL"), FString::Printf(TEXT("%.0f m"), T.Total), FLinearColor::White },
		{ bEn ? TEXT("BALL SPD") : TEXT("HAST."), FString::Printf(TEXT("%.1f m/s"), T.BallSpd), Cyan },
		{ bEn ? TEXT("LAUNCH") : TEXT("UTGÅNG"), FString::Printf(TEXT("%.1f°"), T.Launch), FLinearColor::White },
		{ bEn ? TEXT("SPIN") : TEXT("SPINN"), FString::Printf(TEXT("%d"), T.Spin), FLinearColor::White },
		{ bEn ? TEXT("PEAK") : TEXT("TOPP"), FString::Printf(TEXT("%.1f m"), T.Peak), FLinearColor::White },
		{ bEn ? TEXT("OFFLINE") : TEXT("SIDLED"), OffStr, Cyan },
	};

	const float ColW = CardW / 7.f;
	for (int32 I = 0; I < 7; I++)
	{
		const float Cx = CardX + ColW * (I + 0.5f);
		if (I > 0) DrawLine(CardX + ColW * I, CardY + 14.f * U, CardX + ColW * I, CardY + CardH - 12.f * U, FLinearColor(1.f, 1.f, 1.f, 0.12f), 1.f);
		Letter(Cols[I].Lbl, Cx, CardY + 14.f * U, 13.f * U, FLinearColor(0.70f, 0.80f, 0.92f, 0.90f), true);
		Letter(Cols[I].Val, Cx, CardY + 40.f * U, 22.f * U, Cols[I].Col, true);
	}
}

void AHqHud::DrawPuttGrid(float W, float H, float U)
{
	if (!World->bPutting) return;
	const bool bEn = World->bEnglish;
	const FHqHole& Hole = World->GetHole();

	// 1. Projected 3D green contour grid when enabled (G)
	if (World->bGreenGrid)
	{
		const float Bx = World->BallWorldXZ.X, Bz = World->BallWorldXZ.Y;
		const float Px = Hole.Pin.X, Pz = Hole.Pin.Z;
		const float Mx = (Bx + Px) * 0.5f;
		const float Mz = (Bz + Pz) * 0.5f;
		const float Span = FMath::Clamp(FMath::Max(World->ToPin * 0.65f, 4.f), 4.f, 8.f);
		constexpr int32 N = 8;
		const float Step = (Span * 2.f) / (float)N;

		auto SamplePt = [&](float X, float Z, FVector& OutScreen, float& OutY) -> bool
		{
			OutY = Hole.HeightAt(X, Z);
			OutScreen = Project(Hq::ToUnreal(X, OutY + 0.03f, Z), false);
			return OutScreen.Z > 0.f;
		};

		for (int32 J = 0; J <= N; J++)
		{
			const float Z = Mz - Span + J * Step;
			for (int32 I = 0; I < N; I++)
			{
				const float X0 = Mx - Span + I * Step;
				const float X1 = X0 + Step;
				FVector S0, S1; float Y0, Y1;
				if (SamplePt(X0, Z, S0, Y0) && SamplePt(X1, Z, S1, Y1))
				{
					const float Slope = (Y1 - Y0) / Step;
					const FLinearColor Col = Slope > 0.015f ? FLinearColor(1.f, 0.58f, 0.34f, 0.52f) : (Slope < -0.015f ? FLinearColor(0.38f, 0.82f, 1.f, 0.52f) : FLinearColor(0.90f, 1.f, 0.92f, 0.34f));
					DrawLine(S0.X, S0.Y, S1.X, S1.Y, Col, 1.6f * U);
				}
			}
		}
		for (int32 I = 0; I <= N; I++)
		{
			const float X = Mx - Span + I * Step;
			for (int32 J = 0; J < N; J++)
			{
				const float Z0 = Mz - Span + J * Step;
				const float Z1 = Z0 + Step;
				FVector S0, S1; float Y0, Y1;
				if (SamplePt(X, Z0, S0, Y0) && SamplePt(X, Z1, S1, Y1))
				{
					const float Slope = (Y1 - Y0) / Step;
					const FLinearColor Col = Slope > 0.015f ? FLinearColor(1.f, 0.58f, 0.34f, 0.52f) : (Slope < -0.015f ? FLinearColor(0.38f, 0.82f, 1.f, 0.52f) : FLinearColor(0.90f, 1.f, 0.92f, 0.34f));
					DrawLine(S0.X, S0.Y, S1.X, S1.Y, Col, 1.6f * U);
				}
			}
		}
	}

	// 2. Compact Putting Read banner above bottom bar
	const float Pw = 520.f * U, Ph = 42.f * U;
	const float Px = 24.f * U, Py = H - 142.f * U;
	Panel(Px, Py, Pw, Ph, FLinearColor(0.05f, 0.14f, 0.10f, 0.86f), FLinearColor(0.30f, 0.90f, 0.52f, 0.55f));
	FString PuttTxt = bEn
		? FString::Printf(TEXT("PUTT  %.1f m  ·  Elev %+.2f m  ·  Plays %.1f m"), World->ToPin, World->ElevM, World->PlaysLike)
		: FString::Printf(TEXT("PUTT  %.1f m  ·  Höjd %+.2f m  ·  Spelas %.1f m"), World->ToPin, World->ElevM, World->PlaysLike);
	if (World->bHasPuttAim && FMath::Abs(World->PuttAimOffsetM) > 0.02f)
	{
		const int32 Cm = FMath::RoundToInt(FMath::Abs(World->PuttAimOffsetM) * 100.f);
		const TCHAR* Dir = World->PuttAimOffsetM > 0 ? (bEn ? TEXT("R") : TEXT("H")) : (bEn ? TEXT("L") : TEXT("V"));
		PuttTxt += FString::Printf(TEXT("  ·  %s %d cm %s"), bEn ? TEXT("Aim") : TEXT("Sikte"), Cm, Dir);
	}
	Letter(PuttTxt, Px + 16.f * U, Py + 11.f * U, 18.f * U, FLinearColor(0.86f, 1.f, 0.90f, 1.f));
}

void AHqHud::DrawScorecard(float W, float H, float U)
{
	if (!World->bShowScorecard) return;
	const bool bEn = World->bEnglish;
	const FHqScorecard& Card = World->Scorecard;

	// Build fallback 9-hole card if no live frame yet (e.g., standalone screenshot test)
	TArray<int32> Pars = Card.Pars;
	TArray<int32> Scores = Card.Scores;
	int32 HoleIdx = Card.HoleIdx;
	if (Pars.Num() == 0)
	{
		Pars = { 4, 3, 5, 4, 4, 3, 4, 5, 4 };
		Scores.Init(0, 9);
		HoleIdx = FMath::Clamp(World->HoleNum - 1, 0, 8);
	}
	const int32 TotalHoles = Pars.Num();
	const bool bTwoRows = TotalHoles > 9;

	const float Mw = 900.f * U;
	const float Mh = (bTwoRows ? 410.f : 280.f) * U;
	const float Mx = (W - Mw) * 0.5f;
	const float My = (H - Mh) * 0.5f;

	// Dimmer backdrop
	DrawRect(FLinearColor(0.f, 0.f, 0.f, 0.45f), 0.f, 0.f, W, H);
	Panel(Mx, My, Mw, Mh, FLinearColor(0.05f, 0.09f, 0.16f, 0.95f), FLinearColor(0.98f, 0.80f, 0.28f, 0.65f), 4.f * U, FLinearColor(0.98f, 0.80f, 0.28f, 1.f));

	// Header
	const FString TitleStr = FString::Printf(TEXT("%s  —  %s"),
		*(World->CourseName.IsEmpty() ? (bEn ? TEXT("Autumn Ridge") : TEXT("Höstparken")) : World->CourseName).ToUpper(),
		bEn ? TEXT("SCORECARD") : TEXT("SCOREKORT"));
	Letter(TitleStr, Mx + 24.f * U, My + 18.f * U, 24.f * U, FLinearColor(0.98f, 0.82f, 0.30f, 1.f));

	const FString RightHdr = FString::Printf(TEXT("%s   ·   %s: %d (%s)"),
		*World->PlayerName,
		bEn ? TEXT("Total") : TEXT("Totalt"),
		Card.TotalStrokes,
		*FormatToPar(Card.ToPar));
	Letter(RightHdr, Mx + Mw - 24.f * U, My + 20.f * U, 20.f * U, ToParColor(Card.ToPar), false, true);

	auto DrawNine = [&](int32 StartIdx, int32 Count, float Y0, const TCHAR* SumLbl)
	{
		const float Tx = Mx + 24.f * U;
		const float Tw = Mw - 48.f * U;
		const float LblW = 92.f * U;
		const float SumW = 86.f * U;
		const float CellW = (Tw - LblW - SumW) / 9.f;
		const float RowH = 38.f * U;

		// Header row (HÅL)
		DrawRect(FLinearColor(0.10f, 0.16f, 0.26f, 0.95f), Tx, Y0, Tw, RowH);
		Letter(bEn ? TEXT("HOLE") : TEXT("HÅL"), Tx + 12.f * U, Y0 + 10.f * U, 17.f * U, FLinearColor(0.76f, 0.86f, 0.98f, 1.f));
		// Par row
		DrawRect(FLinearColor(0.07f, 0.12f, 0.20f, 0.90f), Tx, Y0 + RowH, Tw, RowH);
		Letter(TEXT("PAR"), Tx + 12.f * U, Y0 + RowH + 10.f * U, 17.f * U, FLinearColor(0.76f, 0.86f, 0.98f, 1.f));
		// Score row
		DrawRect(FLinearColor(0.05f, 0.09f, 0.15f, 0.95f), Tx, Y0 + RowH * 2.f, Tw, RowH);
		Letter(bEn ? TEXT("SCORE") : TEXT("SLAG"), Tx + 12.f * U, Y0 + RowH * 2.f + 10.f * U, 17.f * U, FLinearColor::White);

		int32 SumPar = 0, SumScore = 0;
		for (int32 I = 0; I < Count; I++)
		{
			const int32 Idx = StartIdx + I;
			const float Cx = Tx + LblW + I * CellW;
			const bool bCur = (Idx == HoleIdx);
			if (bCur) DrawRect(FLinearColor(0.98f, 0.80f, 0.28f, 0.22f), Cx, Y0, CellW, RowH * 3.f);
			DrawLine(Cx, Y0, Cx, Y0 + RowH * 3.f, FLinearColor(1.f, 1.f, 1.f, 0.10f), 1.f);

			const int32 P = Pars[Idx];
			const int32 Sc = Idx < Scores.Num() ? Scores[Idx] : 0;
			SumPar += P;
			SumScore += Sc;

			Letter(FString::Printf(TEXT("%d"), Idx + 1), Cx + CellW * 0.5f, Y0 + 10.f * U, 18.f * U, bCur ? FLinearColor(1.f, 0.86f, 0.34f, 1.f) : FLinearColor::White, true);
			Letter(FString::Printf(TEXT("%d"), P), Cx + CellW * 0.5f, Y0 + RowH + 10.f * U, 18.f * U, FLinearColor(0.80f, 0.88f, 0.96f, 1.f), true);

			if (Sc > 0)
			{
				const int32 Diff = Sc - P;
				if (Diff < 0) DrawRect(FLinearColor(0.14f, 0.56f, 0.30f, 0.85f), Cx + 10.f * U, Y0 + RowH * 2.f + 5.f * U, CellW - 20.f * U, RowH - 10.f * U);
				else if (Diff > 0) DrawRect(FLinearColor(0.56f, 0.24f, 0.14f, 0.78f), Cx + 10.f * U, Y0 + RowH * 2.f + 5.f * U, CellW - 20.f * U, RowH - 10.f * U);
				Letter(FString::Printf(TEXT("%d"), Sc), Cx + CellW * 0.5f, Y0 + RowH * 2.f + 9.f * U, 19.f * U, FLinearColor::White, true);
			}
			else
			{
				Letter(TEXT("-"), Cx + CellW * 0.5f, Y0 + RowH * 2.f + 9.f * U, 18.f * U, FLinearColor(0.50f, 0.58f, 0.68f, 0.75f), true);
			}
		}

		// Summary column
		const float Sx = Tx + Tw - SumW;
		DrawLine(Sx, Y0, Sx, Y0 + RowH * 3.f, FLinearColor(1.f, 1.f, 1.f, 0.22f), 1.5f);
		Letter(SumLbl, Sx + SumW * 0.5f, Y0 + 10.f * U, 17.f * U, FLinearColor(0.98f, 0.82f, 0.30f, 1.f), true);
		Letter(FString::Printf(TEXT("%d"), SumPar), Sx + SumW * 0.5f, Y0 + RowH + 10.f * U, 18.f * U, FLinearColor(0.84f, 0.90f, 0.98f, 1.f), true);
		Letter(SumScore > 0 ? FString::Printf(TEXT("%d"), SumScore) : TEXT("-"), Sx + SumW * 0.5f, Y0 + RowH * 2.f + 9.f * U, 19.f * U, FLinearColor::White, true);
	};

	DrawNine(0, FMath::Min(9, TotalHoles), My + 70.f * U, bEn ? TEXT("OUT") : TEXT("UT"));
	if (bTwoRows) DrawNine(9, FMath::Min(9, TotalHoles - 9), My + 206.f * U, TEXT("IN"));

	// Footer hint
	Letter(bEn ? TEXT("Press Tab or S to close") : TEXT("Tryck Tab eller S för att stänga"), Mx + Mw * 0.5f, My + Mh - 32.f * U, 16.f * U, FLinearColor(0.72f, 0.82f, 0.94f, 0.90f), true);
}

namespace
{
	/** One projected piece of the ball trail: screen points in front of the camera, in order from the tee towards the ball. */
	struct FHqTrailRun
	{
		TArray<FVector2D> Pts;
	};

	/** Chaikin corner cutting: each span becomes two points at 1/4 and 3/4, ends kept. No overshoot, so the line never leaves the ball's path. */
	void HqChaikin(TArray<FVector2D>& Pts)
	{
		if (Pts.Num() < 3) return;
		TArray<FVector2D> Out;
		Out.Reserve(Pts.Num() * 2 + 2);
		Out.Add(Pts[0]);
		for (int32 I = 0; I + 1 < Pts.Num(); I++)
		{
			const FVector2D& P = Pts[I];
			const FVector2D& Q = Pts[I + 1];
			Out.Add(P * 0.75f + Q * 0.25f);
			Out.Add(P * 0.25f + Q * 0.75f);
		}
		Out.Add(Pts.Last());
		Pts = MoveTemp(Out);
	}
}

void AHqHud::DrawBallTrail(float U)
{
	if (!World || World->TrailFade <= 0.005f) return;
	const float Fade = FMath::Clamp(World->TrailFade, 0.f, 1.f);

	// the recorded path plus the live ball, so the tip is always exactly at the ball and never steps forward in jumps
	TArray<FVector> Path = World->Trail;
	if (World->bTrailTip)
	{
		if (Path.Num() == 0 || FVector::DistSquared(Path.Last(), World->TrailTip) > FMath::Square(1.0))
		{
			Path.Add(World->TrailTip);
		}
	}
	if (Path.Num() < 2) return;

	// project; points behind the camera split the line into separate runs instead of drawing wild lines across the picture
	TArray<FHqTrailRun> Runs;
	FHqTrailRun* Run = nullptr;
	const float DedupPx = 2.5f * U;
	for (const FVector& W : Path)
	{
		const FVector S = Project(W, false);
		const bool bOk = S.Z > 0.f && FMath::IsFinite(S.X) && FMath::IsFinite(S.Y) && FMath::Abs(S.X) < 1e6f && FMath::Abs(S.Y) < 1e6f;
		if (!bOk)
		{
			Run = nullptr;
			continue;
		}
		if (!Run)
		{
			Run = &Runs.AddDefaulted_GetRef();
		}
		const FVector2D P(S.X, S.Y);
		// drop tiny screen-space steps (and small fold-backs) that would make the line shiver
		if (Run->Pts.Num() > 0 && FVector2D::Distance(Run->Pts.Last(), P) < DedupPx)
		{
			continue;
		}
		Run->Pts.Add(P);
	}
	// keep the very tip on the ball even if it was dropped as a tiny step
	if (Runs.Num() > 0 && World->bTrailTip)
	{
		const FVector S = Project(World->TrailTip, false);
		if (S.Z > 0.f && FMath::IsFinite(S.X) && FMath::IsFinite(S.Y))
		{
			FHqTrailRun& Last = Runs.Last();
			const FVector2D Tip(S.X, S.Y);
			if (Last.Pts.Num() > 0 && FVector2D::Distance(Last.Pts.Last(), Tip) > 0.3f && FVector2D::Distance(Last.Pts.Last(), Tip) < DedupPx * 2.f)
			{
				if (Last.Pts.Num() > 1) Last.Pts.Last() = Tip; else Last.Pts.Add(Tip);
			}
		}
	}

	for (FHqTrailRun& R : Runs)
	{
		if (R.Pts.Num() < 2) continue;
		HqChaikin(R.Pts);
		HqChaikin(R.Pts);

		// arc length along the smoothed line, for the taper from the tee (thin, faint) to the ball (full, bright)
		TArray<float> Along;
		Along.SetNum(R.Pts.Num());
		Along[0] = 0.f;
		for (int32 I = 1; I < R.Pts.Num(); I++) Along[I] = Along[I - 1] + (float)FVector2D::Distance(R.Pts[I - 1], R.Pts[I]);
		const float Total = Along.Last();
		if (Total < 1.f) continue;

		for (int32 Pass = 0; Pass < 2; Pass++)
		{
			for (int32 I = 1; I < R.Pts.Num(); I++)
			{
				const float T = (Along[I - 1] + Along[I]) * 0.5f / Total;
				const float Ease = T * T * (3.f - 2.f * T);
				float Width, Alpha;
				FLinearColor Color;
				if (Pass == 0)
				{
					// soft warm-gold halo
					Width = FMath::Lerp(2.5f, 7.5f, Ease) * U;
					Alpha = 0.24f * FMath::Lerp(0.35f, 1.f, Ease) * Fade;
					Color = FLinearColor(1.f, 0.70f, 0.20f, Alpha);
				}
				else
				{
					// crisp golden-white core
					Width = FMath::Lerp(1.0f, 3.2f, Ease) * U;
					Alpha = FMath::Lerp(0.15f, 0.95f, Ease) * Fade;
					Color = FLinearColor(1.f, 0.95f, 0.74f, Alpha);
				}
				DrawLine(R.Pts[I - 1].X, R.Pts[I - 1].Y, R.Pts[I].X, R.Pts[I].Y, Color, Width);
			}
		}
	}
}


void AHqHud::FillTriangle(float X0, float Y0, float X1, float Y1, float X2, float Y2, const FLinearColor& Col)
{
	if (!Canvas) return;
	FCanvasTriangleItem Tri(FVector2D(X0, Y0), FVector2D(X1, Y1), FVector2D(X2, Y2), GWhiteTexture);
	Tri.SetColor(Col);
	Tri.BlendMode = SE_BLEND_Translucent;
	Canvas->DrawItem(Tri);
}

void AHqHud::FillDisc(float Cx, float Cy, float R, const FLinearColor& Col, int32 Segs)
{
	for (int32 I = 0; I < Segs; I++)
	{
		const float A0 = UE_TWO_PI * (float)I / (float)Segs;
		const float A1 = UE_TWO_PI * (float)(I + 1) / (float)Segs;
		FillTriangle(Cx, Cy, Cx + FMath::Cos(A0) * R, Cy + FMath::Sin(A0) * R, Cx + FMath::Cos(A1) * R, Cy + FMath::Sin(A1) * R, Col);
	}
}

void AHqHud::FillRoundedRect(float X, float Y, float W, float H, float R, const FLinearColor& Col)
{
	if (!Canvas || W <= 0.f || H <= 0.f) return;
	R = FMath::Clamp(R, 0.f, FMath::Min(W, H) * 0.5f);
	if (R < 0.5f)
	{
		DrawRect(Col, X, Y, W, H);
		return;
	}
	// middle band full width, top and bottom bands between the corner discs
	DrawRect(Col, X, Y + R, W, H - 2.f * R);
	DrawRect(Col, X + R, Y, W - 2.f * R, R);
	DrawRect(Col, X + R, Y + H - R, W - 2.f * R, R);
	FillDisc(X + R, Y + R, R, Col, 24);
	FillDisc(X + W - R, Y + R, R, Col, 24);
	FillDisc(X + R, Y + H - R, R, Col, 24);
	FillDisc(X + W - R, Y + H - R, R, Col, 24);
}

void AHqHud::DrawPremiumPill(float X, float Y, float W, float H, float R, float Border, float Alpha)
{
	// soft drop shadow, crisp warm-ivory/champagne 1px rounded border, deep obsidian-slate glass fill
	FillRoundedRect(X - 1.f, Y + 1.5f, W + 2.f, H + 2.f, R + 1.f, FLinearColor(0.f, 0.f, 0.f, 0.22f * Alpha));
	FillRoundedRect(X - Border, Y - Border, W + 2.f * Border, H + 2.f * Border, R + Border, FLinearColor(0.945f, 0.905f, 0.800f, 0.55f * Alpha));
	FillRoundedRect(X, Y, W, H, R, FLinearColor(0.04f, 0.07f, 0.11f, 0.88f * Alpha));
}

void AHqHud::DrawWorldMarkers(float W, float H, float U)
{
	if (!World || !Canvas) return;
	// CSS pixels of the web UI are points; the canvas is in backing pixels.
	const float S = U;

	// ---- click-to-aim landing point (premium golf: warm-white dot, thin champagne ring, soft ripple) ----
	if (World->bAimMark)
	{
		constexpr float PopS = 0.12f, HoldS = 0.75f, FadeS = 0.45f;
		const float Age = (float)(World->AimMarkAge + (FPlatformTime::Seconds() - World->AimMarkRecvAt));
		if (Age >= 0.f && Age < PopS + HoldS + FadeS)
		{
			float Alpha = 1.f, Scale = 1.f;
			if (Age < PopS)
			{
				const float K = Age / PopS;
				const float E = 1.f - FMath::Pow(1.f - K, 3.f);
				Alpha = E;
				Scale = 0.8f + 0.2f * E;
			}
			if (Age > PopS + HoldS)
			{
				const float K = (Age - PopS - HoldS) / FadeS;
				Alpha = 1.f - K * K * (3.f - 2.f * K);
				Scale = 1.f + 0.05f * K;
			}
			const float Rk = FMath::Min(1.f, Age / 1.1f);
			const float Re = 1.f - FMath::Pow(1.f - Rk, 3.f);
			const float Ripple = 1.f + 1.25f * Re;
			const float RippleAlpha = Rk >= 1.f ? 0.f : 0.6f * (1.f - Re);

			const FVector P = Project(World->AimMarkAt, false);
			if (P.Z > 0.f && P.X > -80.f * S && P.X < W + 80.f * S && P.Y > -80.f * S && P.Y < H + 80.f * S)
			{
				const float Cx = P.X, Cy = P.Y;
				const float RingR = 11.f * S * Scale;
				if (RippleAlpha > 0.01f)
				{
					DrawCircleOutline(Cx, Cy, 11.f * S * Ripple, 40, FLinearColor(0.973f, 0.965f, 0.941f, 0.9f * RippleAlpha * Alpha), 1.f * S);
				}
				// thin dark keyline outside and inside the champagne ring, then the ring itself
				DrawCircleOutline(Cx, Cy, RingR + 0.9f * S, 40, FLinearColor(0.04f, 0.055f, 0.047f, 0.42f * Alpha), 0.75f * S);
				DrawCircleOutline(Cx, Cy, RingR, 40, FLinearColor(0.902f, 0.827f, 0.639f, 0.95f * Alpha), 1.4f * S);
				FillDisc(Cx, Cy, 3.4f * S, FLinearColor(0.04f, 0.055f, 0.047f, 0.6f * Alpha));
				FillDisc(Cx, Cy, 2.75f * S, FLinearColor(0.980f, 0.973f, 0.949f, Alpha));

				// frosted-glass distance badge above (below when near the top edge)
				const bool bBelow = Cy < 120.f * S;
				const float PillAlpha = FMath::Min(1.f, Alpha * 1.15f);
				const float DistH = 13.5f * S, ElevH = 11.f * S;
				UFont* Font = GEngine ? GEngine->GetLargeFont() : nullptr;
				float Dw = 0.f, Dh = 1.f, Ew = 0.f, Eh = 1.f;
				GetTextSize(World->AimMarkDist, Dw, Dh, Font, 1.f);
				const float DistW = Dh > 0.f ? Dw * DistH / Dh : 40.f * S;
				const bool bElev = !World->AimMarkElev.IsEmpty() && World->AimMarkElevDir != 0;
				FString ElevNum = World->AimMarkElev;
				// the HTML label starts with an arrow glyph; draw the arrow ourselves
				ElevNum.ReplaceInline(TEXT("\u25b2 "), TEXT(""));
				ElevNum.ReplaceInline(TEXT("\u25bc "), TEXT(""));
				float ElevW = 0.f;
				if (bElev)
				{
					GetTextSize(ElevNum, Ew, Eh, Font, 1.f);
					ElevW = (Eh > 0.f ? Ew * ElevH / Eh : 20.f * S) + 9.f * S;
				}
				// remaining distance from the clicked point to the flag, a smaller champagne line beneath
				const bool bRemain = !World->AimMarkRemain.IsEmpty();
				const float RemainH = 11.f * S;
				float Rw = 0.f, Rh = 1.f, RemainW = 0.f;
				if (bRemain)
				{
					GetTextSize(World->AimMarkRemain, Rw, Rh, Font, 1.f);
					RemainW = Rh > 0.f ? Rw * RemainH / Rh : 30.f * S;
				}
				const float PillW = FMath::Max(FMath::Max(DistW, ElevW), RemainW) + 20.f * S;
				const float PillH = (3.f + 16.2f + (bElev ? 13.2f : 0.f) + (bRemain ? 14.2f : 0.f) + 3.f) * S;
				const float PillTop = bBelow ? Cy + 21.f * S : Cy - 21.f * S - PillH;
				const float PillLeft = Cx - PillW * 0.5f;
				// stem from the ring to the badge
				if (bBelow) DrawRect(FLinearColor(0.973f, 0.965f, 0.941f, 0.75f * PillAlpha), Cx - 0.5f * S, Cy + 12.f * S, 1.f * S, 9.f * S);
				else DrawRect(FLinearColor(0.973f, 0.965f, 0.941f, 0.75f * PillAlpha), Cx - 0.5f * S, Cy - 21.f * S, 1.f * S, 9.f * S);
				DrawPremiumPill(PillLeft, PillTop, PillW, PillH, FMath::Min(9.f * S, PillH * 0.5f), FMath::Max(1.f, 1.f * S), PillAlpha);
				Letter(World->AimMarkDist, Cx, PillTop + 3.f * S, DistH, FLinearColor(0.980f, 0.973f, 0.949f, PillAlpha), true);
				if (bElev)
				{
					const FLinearColor Ec = World->AimMarkElevDir > 0 ? FLinearColor(0.925f, 0.863f, 0.706f, 0.95f * PillAlpha) : FLinearColor(0.839f, 0.871f, 0.839f, 0.92f * PillAlpha);
					const float Ey = PillTop + (3.f + 16.2f) * S;
					const float TextW = ElevW - 9.f * S;
					const float Left = Cx - ElevW * 0.5f;
					const float Ax = Left + 3.5f * S, Ay = Ey + ElevH * 0.55f, Ar = 3.6f * S;
					if (World->AimMarkElevDir > 0) FillTriangle(Ax - Ar, Ay + Ar * 0.7f, Ax + Ar, Ay + Ar * 0.7f, Ax, Ay - Ar * 0.8f, Ec);
					else FillTriangle(Ax - Ar, Ay - Ar * 0.7f, Ax + Ar, Ay - Ar * 0.7f, Ax, Ay + Ar * 0.8f, Ec);
					Letter(ElevNum, Left + 9.f * S, Ey, ElevH, Ec, false);
					(void)TextW;
				}
				if (bRemain)
				{
					const float Ry = PillTop + (3.f + 16.2f + (bElev ? 13.2f : 0.f) + 1.f) * S;
					Letter(World->AimMarkRemain, Cx, Ry, RemainH, FLinearColor(0.925f, 0.863f, 0.706f, 0.90f * PillAlpha), true);
				}
			}
		}
	}

	// ---- pin distance card over the flagstick ----
	if (World->bPinMark)
	{
		const FVector Top = Project(World->PinMarkAt, false);
		if (Top.Z > 0.f)
		{
			const float Px = Top.X;
			float Py = Top.Y;
			if (Px >= -60.f * S && Px <= W + 60.f * S)
			{
				bool bPointerUp = false;
				const float MinTopY = FMath::Max(132.f * S, H * 0.16f);
				bool bShow = true;
				if (Py < MinTopY)
				{
					const FVector Base = Project(World->PinMarkBase, false);
					if (Base.Z > 0.f && Base.Y < MinTopY)
					{
						bPointerUp = true;
						Py = FMath::Max(66.f * S, Base.Y + 6.f * S);
					}
					else
					{
						Py = MinTopY;
					}
				}
				(void)bShow;
				const bool bElev = !World->PinMarkElev.IsEmpty();
				UFont* Font = GEngine ? GEngine->GetLargeFont() : nullptr;
				float Dw = 0.f, Dh = 1.f, Ew = 0.f, Eh = 1.f;
				GetTextSize(World->PinMarkDist, Dw, Dh, Font, 1.f);
				const float DistH = 21.f * S, ElevH = 12.5f * S;
				const float DistW = Dh > 0.f ? Dw * DistH / Dh : 50.f * S;
				float ElevW = 0.f;
				if (bElev)
				{
					GetTextSize(World->PinMarkElev, Ew, Eh, Font, 1.f);
					ElevW = (Eh > 0.f ? Ew * ElevH / Eh : 24.f * S) + (World->PinMarkElevDir != 0 ? 12.f * S : 0.f);
				}
				const float CardW = FMath::Max(74.f * S, FMath::Max(DistW, ElevW) + 22.f * S);
				const float CardH = (6.f + 22.7f + (bElev ? 15.4f : 0.f) + 5.f) * S;
				const float PtrH = 10.f * S, PtrW = 7.f * S;
				// anchor (Px, Py): tip of the pointer. Pointer up: card hangs below the tip.
				const float CardTop = bPointerUp ? Py + PtrH : Py - PtrH - CardH;
				const float CardLeft = Px - CardW * 0.5f;
				// sleek premium golf pill: rounded corners, obsidian-slate glass, thin champagne border
				DrawPremiumPill(CardLeft, CardTop, CardW, CardH, FMath::Min(11.f * S, CardH * 0.32f), FMath::Max(1.f, 1.f * S), 1.f);
				Letter(World->PinMarkDist, Px, CardTop + 6.f * S, DistH, FLinearColor::White, true);
				if (bElev)
				{
					// uphill: soft emerald-gold; downhill: refined warm coral-amber; level: warm ivory
					const FLinearColor Ec = World->PinMarkElevDir > 0 ? FLinearColor(0.62f, 0.86f, 0.58f, 1.f)
						: World->PinMarkElevDir < 0 ? FLinearColor(0.96f, 0.64f, 0.42f, 1.f) : FLinearColor(0.86f, 0.83f, 0.76f, 1.f);
					const float Ey = CardTop + (6.f + 23.7f) * S;
					const float Left = Px - ElevW * 0.5f;
					if (World->PinMarkElevDir != 0)
					{
						const float Ax = Left + 4.f * S, Ay = Ey + ElevH * 0.55f, Ar = 4.f * S;
						if (World->PinMarkElevDir > 0) FillTriangle(Ax - Ar, Ay + Ar * 0.7f, Ax + Ar, Ay + Ar * 0.7f, Ax, Ay - Ar * 0.8f, Ec);
						else FillTriangle(Ax - Ar, Ay - Ar * 0.7f, Ax + Ar, Ay - Ar * 0.7f, Ax, Ay + Ar * 0.8f, Ec);
						Letter(World->PinMarkElev, Left + 12.f * S, Ey, ElevH, Ec, false);
					}
					else
					{
						Letter(World->PinMarkElev, Px, Ey, ElevH, Ec, true);
					}
				}
				// delicate compact pointer tip: champagne rim with the same obsidian-slate glass as the pill
				{
					const float TipW = 5.f * S, TipH = PtrH, Rim = FMath::Max(1.f, 1.f * S);
					const FLinearColor TipRim(0.945f, 0.905f, 0.800f, 0.55f);
					const FLinearColor TipFill(0.04f, 0.07f, 0.11f, 0.92f);
					if (bPointerUp)
					{
						const float BaseY = Py + TipH;
						FillTriangle(Px - TipW - Rim, BaseY + Rim, Px + TipW + Rim, BaseY + Rim, Px, Py - Rim, TipRim);
						FillTriangle(Px - TipW, BaseY + Rim, Px + TipW, BaseY + Rim, Px, Py, TipFill);
					}
					else
					{
						const float BaseY = Py - TipH;
						FillTriangle(Px - TipW - Rim, BaseY - Rim, Px + TipW + Rim, BaseY - Rim, Px, Py + Rim, TipRim);
						FillTriangle(Px - TipW, BaseY - Rim, Px + TipW, BaseY - Rim, Px, Py, TipFill);
					}
					(void)PtrW; (void)PtrH;
				}
			}
		}
	}
}

void AHqHud::DrawHUD()
{
	Super::DrawHUD();
	if (!Canvas || FParse::Param(FCommandLine::Get(), TEXT("HqClean"))) return;
	if (!World)
	{
		TActorIterator<AHqWorld> It(GetWorld());
		if (It) World = *It;
		if (!World) return;
	}
	const float W = Canvas->ClipX;
	const float H = Canvas->ClipY;
	const float U = H / 1080.f;

	if (!World->IsWebUiActive() && !World->Status.IsEmpty())
	{
		Letter(World->Status, W * 0.5f, H * 0.46f, 40.f * U, FLinearColor::White, true);
	}
	if (!World->bShown) return;

	// 1. 3D overlays: Putt grid and Ball flight trail
	// (the embedded web UI draws the Retina grid with animated slope beads and its own putt bar;
	//  keep the canvas grid and putting banner for -HqNoWeb)
	if (!World->IsWebUiActive()) DrawPuttGrid(W, H, U);

	// (the embedded web UI draws the anti-aliased Retina tracer itself; keep the canvas line for -HqNoWeb)
	if (!World->IsWebUiActive()) DrawBallTrail(U);

	// World-locked markers are drawn here, on the frame Unreal renders, even with the web UI active:
	// the embedded browser composites its HTML overlay asynchronously, so HTML copies slid over the
	// 3D flagstick and turf while the camera turned.
	if (World->IsWebUiActive())
	{
		DrawWorldMarkers(W, H, U);
		return;
	}

	const FVector Pin = Project(World->PinTop, false);
	if (Pin.Z > 0.f && World->ToPin > 12.f)
	{
		const FString DistLbl = FString::Printf(TEXT("%d m"), FMath::RoundToInt(World->ToPin));
		const float Pw = 72.f * U, Ph = 28.f * U;
		DrawRect(FLinearColor(0.04f, 0.08f, 0.14f, 0.72f), Pin.X - Pw * 0.5f, Pin.Y - 40.f * U, Pw, Ph);
		Letter(DistLbl, Pin.X, Pin.Y - 36.f * U, 20.f * U, FLinearColor::White, true);
	}

	// 2. Main HUD panels (fallback -HqNoWeb mode only)
	DrawHeader(W, H, U);
	DrawMinimap(W, H, U);
	DrawWind(W, H, U);
	DrawBottomBar(W, H, U);
	DrawTelemetry(W, H, U);

	// 3. Center callout (BIRDIE!, PAR, etc.)
	if (!World->Callout.IsEmpty())
	{
		Letter(World->Callout, W * 0.5f, H * 0.18f, 54.f * U, FLinearColor(1.f, 0.90f, 0.40f, 1.f), true);
	}

	// 4. Scorecard modal overlay (on top of everything when toggled with Tab / S)
	DrawScorecard(W, H, U);
}

