#pragma once

#include "CoreMinimal.h"
#include "HqHole.h"

class AActor;
class UActorComponent;

struct FHqOldHeathViews
{
	bool bValid = false;
	FVector OverviewCam = FVector::ZeroVector;
	FVector OverviewLook = FVector::ZeroVector;
	FVector RuinsCam = FVector::ZeroVector;
	FVector RuinsLook = FVector::ZeroVector;
};

namespace HqOldHeath
{
	/**
	 * Builds the commercial-grade realistic Old Heath (old-heath) world in Unreal HQ
	 * (Gleneagles / Sunningdale / Scottish Highlands quality) with full 4-style support (Sommar, Höst, Block, Tecknat):
	 * - Dramatic historic Scottish stone castle ruins complex perched on a Megascans granite highland crag
	 * - Ancient Caledonian standing stones (weathered granite monolith circle)
	 * - Authentic weathered dry-stone Scottish heathland walls (real StoneWall + LandscapePackOne boulders, zero boxy cubes)
	 * - Rich rolling fields of purple-violet Scottish heather, golden-amber bracken/fescue, gorse & windswept Baltic/Scots pines
	 * - Misty Scottish Highland mountain ridges & granite outcrops (zero bare hills, zero legacy Sakura props)
	 * - Classic low-profile links granite & timber tee markers
	 */
	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqOldHeathViews& OutViews);
}
