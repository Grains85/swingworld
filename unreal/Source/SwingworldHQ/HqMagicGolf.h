#pragma once

#include "CoreMinimal.h"
#include "HqHole.h"

class AActor;
class UActorComponent;

/** Benchmark camera viewpoints for Magic Golf vertical slice (HqView=tree|ruins|grass|overview). */
struct FHqMagicGolfViews
{
	bool bValid = false;
	FVector TreeCam = FVector::ZeroVector;
	FVector TreeLook = FVector::ZeroVector;
	FVector RuinsCam = FVector::ZeroVector;
	FVector RuinsLook = FVector::ZeroVector;
	FVector GrassCam = FVector::ZeroVector;
	FVector GrassLook = FVector::ZeroVector;
	FVector OverviewCam = FVector::ZeroVector;
	FVector OverviewLook = FVector::ZeroVector;
};

namespace HqMagicGolf
{
	/**
	 * Builds the commercial-grade Magic Golf environment across all 4 visual styles:
	 *  - Tecknat (bCartoon): Animated fantasy adventure (glowing cyan rune tree, hanging amber lanterns,
	 *    spotted toadstools, turquoise river & waterlilies, stone arch bridge, waterfall cliff,
	 *    fairy-tale spire castle, glowing crystal ruins, floating islands, volumetric sunbeams & fireflies)
	 *  - Sommar (!bCartoon && !bBlock && !bAutumn): Lush sun-dappled photorealistic magical botanical course
	 *  - Höst   (!bCartoon && !bBlock && bAutumn): Golden-crimson autumn fantasy canopy, crisp green fairway
	 *  - Block  (bBlock): Fine-scale PBR voxel Magic Golf with cherry blossoms, voxel toadstools & floating islands
	 */
	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqMagicGolfViews& OutViews);
}
