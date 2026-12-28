#pragma once

#include "CoreMinimal.h"

class AHqWorld;
struct FHqHole;
class UActorComponent;

/**
 * Commercial-grade Unreal HQ 3D arenas for Swingworld's flagship mini-games:
 * Driving Range, Målskott (Goal Shots), Bowling, Dart, Bullseye, Mini-Golf & Boss Battle.
 */
namespace HqMiniGames
{
	bool IsMiniGame(const FString& Course);
	void Build(AHqWorld* World, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& OutParts);
}
