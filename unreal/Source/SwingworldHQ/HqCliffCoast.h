#pragma once

#include "CoreMinimal.h"
#include "HqHole.h"

class AActor;
class UActorComponent;

struct FHqCliffCoastViews
{
	bool bValid = false;
	FVector CliffsCam = FVector::ZeroVector;
	FVector CliffsLook = FVector::ZeroVector;
	FVector LighthouseCam = FVector::ZeroVector;
	FVector LighthouseLook = FVector::ZeroVector;
	FVector GrassCam = FVector::ZeroVector;
	FVector GrassLook = FVector::ZeroVector;
	FVector OverviewCam = FVector::ZeroVector;
	FVector OverviewLook = FVector::ZeroVector;
};

namespace HqCliffCoast
{
	/**
	 * Builds the commercial-grade realistic Clifftop Coast (cliff-coast) world in Unreal HQ:
	 * - Stratified Quixel Megascans coastal cliffs, rocky headlands, offshore sea stacks & horizon islands (zero primitive rocks)
	 * - LandscapePackOne sculpted coastal boulders along cliff rims, coves & bunker lips
	 * - Architectural 32-segment headland lighthouse (gallery, railings, glowing Fresnel lantern, ribbed dome) + pitched-gable keeper's cottage
	 * - Multi-layered animated ocean surf foam hugging cliff bases & sea stacks
	 * - Wind-sculpted coastal pine/cypress clusters, heather/beach-rose shrubs & swaying fescue grass tufts
	 * - Weathered coastal stone & driftwood links tee markers and unobtrusive right-flank signpost
	 */
	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FHqCliffCoastViews& OutViews);
}
