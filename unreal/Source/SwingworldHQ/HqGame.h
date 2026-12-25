#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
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

/** The lettering over the picture: hole, player, distance, call-outs, and the line of the ball in the air. */
UCLASS()
class AHqHud : public AHUD
{
	GENERATED_BODY()

public:
	virtual void DrawHUD() override;

private:
	void Letter(const FString& Text, float X, float Y, float Height, const FLinearColor& Colour, bool bCentre);

	UPROPERTY() TObjectPtr<AHqWorld> World;
};
