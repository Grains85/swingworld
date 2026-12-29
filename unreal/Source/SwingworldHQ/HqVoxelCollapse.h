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
	// l01p roof slabs: rigid group until it hits the rubble, then the cube splits off and falls on its own.
	int32 Slab = -1;
	FVector Local = FVector::ZeroVector;   // offset from slab pivot at start (game m)
	FVector SplitPos = FVector::ZeroVector;
	FVector SplitVel = FVector::ZeroVector;
	float SplitTime = -1.f;
	// closed-form explosion timeline
	int32 Mode = 0;          // 0 drop, 1 launch, 2 roof cluster
	FVector V0 = FVector::ZeroVector;   // launch velocity, game m/s
	FVector P0 = FVector::ZeroVector;   // position at launch
	float T0 = 0.f;          // launch time
	float Flight = 1.f;      // time from launch to landing
	float Side = 0.f;        // doorway sideways push (m)
	FVector ClusterOff = FVector::ZeroVector; // roof cluster separation direction
	bool bTimeline = false;
	int32 Fate = 0; // 0 retained, 1 interior removed in fire, 2 escaped, 3 shrinks in smoke
	bool bBeam = false;
	bool bLoose = false;
	FVector RestSize = FVector::OneVector;
	FVector Bulge = FVector::ZeroVector;
	float LaunchTime = 0.f;
	float RemoveTime = -1.f;
	float ShrinkStart = 0.f;
	// l01r1 connected structural chunks
	int32 ChunkId = -1;
	FVector ChunkLocal = FVector::ZeroVector; // game-space offset from chunk pivot at start
	FQuat ChunkRestQ = FQuat::Identity;       // chunk rotation at rest (survive) or identity
	float BreakTime = -1.f;                   // chunk breaks into its cubes on impact
};

struct FHqBlastChunk
{
	FVector Pivot0 = FVector::ZeroVector;
	FVector Vel = FVector::ZeroVector;     // game m/s at release
	FVector Axis = FVector(1, 0, 0);       // game-space rotation axis
	float AngVel = 40.f;                   // deg/s
	float Release = 0.2f;
	float LandTime = 1.f;
	FVector LandPivot = FVector::ZeroVector;
	FQuat LandQ = FQuat::Identity;
	bool bRoof = false;
	bool bSurvive = false;
	TArray<int32> Members;
};

struct FHqRoofSlab
{
	FVector Pivot = FVector::ZeroVector;
	FVector Vel = FVector::ZeroVector;
	float Release = 0.f;
	float AngVel = 60.f;   // deg/s, pitch about game X
	float SplitTime = -1.f;
	int32 Group = 0;
	TArray<int32> Members;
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
	FVector SizeAt(const FHqCollapseCube& C, float T) const;
	void Reset() { Cubes.Reset(); bBuilt = false; }
	bool IsBuilt() const { return bBuilt; }

	TArray<FHqCollapseCube> Cubes;
	double VolumeBefore = 0.0;
	double VolumeAfter = 0.0;
	float Cell = 0.9f;
	float PeakHeight = 0.f;
	TArray<FHqRoofSlab> Slabs;
	TArray<FHqBlastChunk> Chunks;
	void ChunkPose(const FHqBlastChunk& K, float T, FVector& OutPivot, FQuat& OutQ) const;
	static FRotator GameToUnrealRot(const FQuat& Q);
	void SlabPose(const FHqRoofSlab& S, float T, FVector& OutPivot, float& OutAng) const;
	static FVector RotX(const FVector& V, float Deg);

	FVector BlastCamera = FVector(-2.6f, 3.9f, -30.6f);
	FVector BlastForward = FVector(0.09694389f, 0.15771596f, -0.98281049f);
	FVector BlastRight = FVector(0.99517034f, 0.f, 0.09816306f);
	FVector BlastUp = FVector(-0.01542298f, 0.98758016f, 0.15635715f);
	void SetCamera(const FVector& Pos, const FVector& Look)
	{
		BlastCamera = Pos;
		BlastForward = (Look - Pos).GetSafeNormal();
		BlastRight = FVector(-BlastForward.Z, 0.f, BlastForward.X).GetSafeNormal();
		BlastUp = FVector::CrossProduct(BlastRight, BlastForward).GetSafeNormal();
	}
private:
	bool bBuilt = false;
};
