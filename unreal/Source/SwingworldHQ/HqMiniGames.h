#pragma once

#include "CoreMinimal.h"

class AHqWorld;
struct FHqHole;
class UActorComponent;
class FJsonValue;

/**
 * Commercial-grade Unreal HQ 3D arenas for Swingworld's flagship mini-games:
 * Driving Range, Målskott (Goal Shots), Bowling, Dart, Bullseye, Mini-Golf & Boss Battle.
 * Supports live per-frame mgProps transform sync and crisp dynamic UTexture2D signage.
 */
namespace HqMiniGames
{
	bool IsMiniGame(const FString& Course);
	void Build(AHqWorld* World, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& OutParts);
	void Clear();
	void ApplyProps(AHqWorld* World, const TArray<TSharedPtr<FJsonValue>>& Props);
}
