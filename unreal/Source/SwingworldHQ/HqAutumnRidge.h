#pragma once

#include "CoreMinimal.h"
#include "HqHole.h"

class AActor;
class UActorComponent;

struct FHqAutumnRidgeViews
{
	bool bValid = false;
	FVector OverviewCam = FVector::ZeroVector;
	FVector OverviewLook = FVector::ZeroVector;
	FVector WaterfallCam = FVector::ZeroVector;
	FVector WaterfallLook = FVector::ZeroVector;
};

namespace HqAutumnRidge
{
	/**
	 * Builds the commercial-grade realistic Autumn Ridge (autumn-ridge) world in Unreal HQ
	 * (Banff Springs / Augusta Autumn quality) with full 4-style support (Sommar, Höst, Block, Tecknat):
	 * - Coherent multi-peak alpine mountain range (LandscapePackOne snowy peaks + Quixel Megascans granite cliffs)
	 * - Multi-channel rocky mountain waterfall gorge feeding the mirror valley lake (zero primitive cones/cubes)
	 * - Hand-crafted arched granite stone footbridge spanning the valley water
	 * - Photo-scanned Megascans & LandscapePackOne shoreline/hillside boulders (zero primitive AddCraggyRock)
	 * - Mature Nanite Megaplant autumn Maple/Birch/Aspen/Spruce forest framing bare hillsides & emerald fairways
	 * - Weathered mountain-lodge timber & granite tee markers
	 */
	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqAutumnRidgeViews& OutViews);
}
