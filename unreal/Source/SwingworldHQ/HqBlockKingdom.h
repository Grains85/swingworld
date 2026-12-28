#pragma once

#include "CoreMinimal.h"
#include "HqHole.h"

class AActor;
class UActorComponent;

struct FHqBlockKingdomViews
{
	bool bValid = false;
	FVector CastleCam = FVector::ZeroVector;
	FVector CastleLook = FVector::ZeroVector;
	FVector ForestCam = FVector::ZeroVector;
	FVector ForestLook = FVector::ZeroVector;
	FVector RiverCam = FVector::ZeroVector;
	FVector RiverLook = FVector::ZeroVector;
	FVector OverviewCam = FVector::ZeroVector;
	FVector OverviewLook = FVector::ZeroVector;
	FVector FairwayCam = FVector::ZeroVector;
	FVector FairwayLook = FVector::ZeroVector;
	FVector GrassCam = FVector::ZeroVector;
	FVector GrassLook = FVector::ZeroVector;
	FVector WaterfallCam = FVector::ZeroVector;
	FVector WaterfallLook = FVector::ZeroVector;
	FVector GreenCam = FVector::ZeroVector;
	FVector GreenLook = FVector::ZeroVector;
};

namespace HqBlockKingdom
{
	/** Builds the full commercial-grade fine-scale voxel Block Kingdom world (mountains, cliffs, castle, village, river, waterfall, slope forests, medieval furniture). */
	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqBlockKingdomViews& OutViews);
}
