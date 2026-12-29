#pragma once

#include "CoreMinimal.h"

// One destructible block in game coordinates (metres, Y up).
struct FHqCollapseBlock
{
	FVector C = FVector::ZeroVector;
	FVector S = FVector::OneVector;
	int32 Mat = 0;
};

// Axis-aligned "keep standing" box in game coordinates.
struct FHqCollapseKeepBox
{
	FVector Min = FVector::ZeroVector;
	FVector Max = FVector::ZeroVector;
	bool bRaggedTop = false; // stepped ragged top (turret stub)
};

struct FHqCollapseCube
{
	FVector Start = FVector::ZeroVector;   // centre, game m
	FVector Size = FVector::OneVector;
	int32 Mat = 0;
	bool bKeep = false;
	bool bBurst = false;
	float Release = 0.f;
	FVector Vel = FVector::ZeroVector;     // game m/s at release
	FVector Spin = FVector::ZeroVector;    // deg/s (pitch, yaw, roll)
	float LandTime = 0.f;
	FVector LandPos = FVector::ZeroVector;
	float RestTime = 0.f;
	FVector RestPos = FVector::ZeroVector;
	FRotator RestRot = FRotator::ZeroRotator;
};

/**
 * Column-fall collapse: every destructible block is split into ~0.9 m cubes that release
 * cube by cube (blast distance + storey delay), fall under gravity and settle on a 2D
 * height grid. Nothing is deleted, nothing is invented, nothing moves after rest.
 * Fully precomputed at blast time from a fixed seed, evaluated by blast clock.
 */
class FHqVoxelCollapse
{
public:
	void Build(const TArray<FHqCollapseBlock>& Blocks, const FVector& BlastPoint, const TArray<FHqCollapseKeepBox>& Keep,
		float PlinthTop, const FBox& PlinthFootprint, float GroundY, int32 Seed);
	// Centre position + rotation (game-space axes mapped by caller) at time T.
	void Evaluate(const FHqCollapseCube& C, float T, FVector& OutPos, FRotator& OutRot) const;
	void Reset() { Cubes.Reset(); bBuilt = false; }
	bool IsBuilt() const { return bBuilt; }

	TArray<FHqCollapseCube> Cubes;
	double VolumeBefore = 0.0;
	double VolumeAfter = 0.0;
	float Cell = 0.9f;
	float PeakHeight = 0.f;

private:
	bool bBuilt = false;
};
