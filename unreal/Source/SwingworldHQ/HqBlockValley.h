#pragma once

#include "CoreMinimal.h"
#include "HqHole.h"

class AActor;
class UActorComponent;

struct FHqBlockValleyViews
{
	bool bValid = false;
	FVector CanyonCam = FVector::ZeroVector;
	FVector CanyonLook = FVector::ZeroVector;
	FVector WaterfallCam = FVector::ZeroVector;
	FVector WaterfallLook = FVector::ZeroVector;
	FVector OverviewCam = FVector::ZeroVector;
	FVector OverviewLook = FVector::ZeroVector;
};

namespace HqBlockValley
{
	/** Builds the Pass 3 commercial-grade fine-scale PBR voxel Block Valley canyon & alpine wilderness world. */
	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqBlockValleyViews& OutViews);
}

