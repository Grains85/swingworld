// Swingworld - procedural course architecture (cart paths, bunker lips, shorelines, undergrowth, terrain sculpting).
#pragma once

#include "CoreMinimal.h"

class AActor;
class UActorComponent;
struct FHqHole;

namespace HqCourseArch
{
	/** True for realistic, themed and cartoon golf courses. False for block courses, mini-games and holes without surface data. */
	bool IsEnabledFor(const FHqHole& Hole);

	/** Visual and terrain sculpt for the main heightfield (game meters). Returns RawY untouched on fairway, green and tee. */
	float SculptGroundHeight(const FHqHole& Hole, float X, float Z, float RawY);

	/**
	 * Height of the DRAWN terrain mesh at (X, Z), game metres: the sculpted vertex heights
	 * (SculptGroundHeight + bunker lip/bowl offset) interpolated across the same triangles BuildGround emits.
	 * Use this for anything placed on the ground visually (grass, sedge, shrubs, stones, shoreline).
	 * Ball / physics keep using FHqHole::HeightAt.
	 */
	float DrawnGroundHeight(const FHqHole& Hole, float X, float Z);
	// Render-only refinement of the terrain triangles bordering sand.
	constexpr int32 BankSteps = 8;
	bool RefineBank(const FHqHole& Hole, int32 I, int32 J);


	/** Lifts outer apron rings (RingIdx >= 1) into distant rolling ridges. */
	float SculptApronHeight(const FHqHole& Hole, float X, float Z, float RawY, int32 RingIdx);

	/** Spawns all procedural architecture components on Owner and appends them to HoleParts. */
	struct FPathAudit
	{
		bool bEmitted = false;
		float LengthM = 0.f;
		float MaxDegPer10m = 0.f;
		int32 Points = 0;
		TArray<FVector2f> Centreline;
		FString OmitReason;
	};

	void Build(AActor* Owner, const FHqHole& Hole, TArray<TObjectPtr<UActorComponent>>& HoleParts, FPathAudit* OutPathAudit = nullptr);
}
