#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
class UTexture2D;

#include "HqGame.generated.h"

class AHqWorld;

/** Starts the course in an otherwise empty level. */
UCLASS()
class AHqGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	AHqGameMode();
	virtual void StartPlay() override;
};

/** Full in-game golf simulator HUD: menu button, hole header, wind compass, minimap, lie/club bar, telemetry, putt grid, and scorecard. */
UCLASS()
class AHqHud : public AHUD
{
	GENERATED_BODY()

public:
	virtual void DrawHUD() override;

private:
	void Letter(const FString& Text, float X, float Y, float Height, const FLinearColor& Colour, bool bCentre = false, bool bRight = false);
	void Panel(float X, float Y, float W, float H, const FLinearColor& Bg, const FLinearColor& Border, float AccentH = 0.f, const FLinearColor& Accent = FLinearColor(0.95f, 0.78f, 0.28f, 1.f));
	void DrawCircleOutline(float Cx, float Cy, float Radius, int32 Segs, const FLinearColor& Col, float Thick);
	void DrawDot(float Cx, float Cy, float R, const FLinearColor& Col);
	void DrawHeader(float W, float H, float U);
	void DrawMinimap(float W, float H, float U);
	void DrawWind(float W, float H, float U);
	void DrawBottomBar(float W, float H, float U);
	void DrawTelemetry(float W, float H, float U);
	void DrawPuttGrid(float W, float H, float U);
	void DrawBallTrail(float U);
	void DrawScorecard(float W, float H, float U);
	/** Pin distance card + click-to-aim landing point, projected from the camera of this very frame. */
	void DrawWorldMarkers(float W, float H, float U);
	void FillTriangle(float X0, float Y0, float X1, float Y1, float X2, float Y2, const FLinearColor& Col);
	void FillDisc(float Cx, float Cy, float R, const FLinearColor& Col, int32 Segs = 28);
	void FillRoundedRect(float X, float Y, float W, float H, float R, const FLinearColor& Col);
	/** Rounded premium golf pill: soft shadow, 1px champagne border, obsidian-slate glass fill. */
	void DrawPremiumPill(float X, float Y, float W, float H, float R, float Border, float Alpha);

	/** GSPro-grade marker card: opaque obsidian fill, crisp anti-aliased white frame, soft shadow, tapered white needle (SDF texture built at the card's own pixel size). */
	float EnsurePinCard(int32 CardW, int32 CardH, float Radius, float Border, float PtrH, float PtrHalfW, float Pad, bool bPointer);
	void DrawPinCard(float CardLeft, float CardTop, float CardW, float CardH, float S, bool bPointer, bool bPointerUp, float Alpha, float DrawScale = 1.f);
	void EnsurePinTriangles();
	void DrawPinTriangle(float Cx, float Cy, float Size, bool bUp, const FLinearColor& Colour);

	UPROPERTY() TObjectPtr<AHqWorld> World;
	UPROPERTY(Transient) TObjectPtr<UTexture2D> PinCardTex;
	UPROPERTY(Transient) TObjectPtr<UTexture2D> AimCardTex;
	UPROPERTY(Transient) TObjectPtr<UTexture2D> PinTriUpTex;
	UPROPERTY(Transient) TObjectPtr<UTexture2D> PinTriDownTex;
	int32 PinCardW = 0, PinCardH = 0, PinCardKey = 0;
	int32 AimCardW = 0, AimCardH = 0, AimCardKey = 0;
};

