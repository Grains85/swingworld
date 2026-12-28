#pragma once

#include "CoreMinimal.h"
#include "HqHole.h"

class AActor;
class UActorComponent;

namespace HqThemedWorlds
{
	/** True for the 8 themed Swingworld courses handled by this dedicated Unreal HQ module. */
	bool IsThemedCourse(const FString& Course);

	/**
	 * Builds commercial-grade Unreal HQ landmarks, cliffs, foliage, lighting accents,
	 * and full 4-style support (Sommar, Höst, Block, Tecknat) for all 8 themed courses
	 * across all 18 holes.
	 */
	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& Parts);
}
