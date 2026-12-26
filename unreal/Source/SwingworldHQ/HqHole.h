#pragma once

#include "CoreMinimal.h"

struct FHqTeeMarker
{
	FString Id;
	FVector3f Pos = FVector3f::ZeroVector;
	float Heading = 0.f;
	float Ahead = 0.f;
};

struct FHqArch
{
	FString Zone = TEXT("resort-parkland");
	FString ElevationStory = TEXT("rolling-crest");
	float Openness = 0.5f;
	float RockOutcropDensity = 0.25f;
	float FescueProminence = 0.65f;
	FString BunkerStyle = TEXT("sculpted-white");
	FString WaterShoreline = TEXT("reed-stakes");
	TArray<FString> SignatureFeatures;
	FString ClubhouseSide;
	float MountainBackdrop = 0.7f;
	float AutumnAccent = 0.8f;

	bool HasFeature(const TCHAR* Name) const { return SignatureFeatures.Contains(FString(Name)); }
};
/** A hole as Swingworld sends it (src/modes/fantasy/course/hq/hqHole.ts). Metres, in the game's axes. */
struct FHqHole
{
	FString Key;
	FString Course;
	int32 Number = 1;
	int32 Par = 4;
	bool bAutumn = false;
	FHqArch Arch;
	FVector3f Sun = FVector3f(0.4f, 0.6f, 0.4f);
	float MinX = 0.f, MinZ = 0.f, Width = 1.f, Depth = 1.f;
	int32 Nx = 0, Nz = 0;
	int32 SurfaceRes = 0;
	float FringeNorm = 0.2f;
	int32 ApronAround = 0, ApronRings = 0;
	float WaterLevel = -100.f;
	float TeeHeading = 0.f;
	FVector3f Tee = FVector3f::ZeroVector;
	FVector3f Pin = FVector3f::ZeroVector;
	TArray<FHqTeeMarker> Tees;
	TArray<FString> PlantNames;
	int32 PlantFloats = 12;

	TArray<float> Heights;
	TArray<uint8> SurfaceA, SurfaceB;
	TArray<float> Apron;
	TArray<float> Plants;

	/** False, with the reason in Error, if the packet is not one this program understands. */
	bool Read(const TArray<uint8>& Bytes, FString& Error);

	/** Height of the ground (m) at a spot on the hole. */
	float HeightAt(float X, float Z) const;
};

namespace Hq
{
	/** The game's x right, y up, z back in metres -> Unreal's x ahead, y right, z up in centimetres. */
	inline FVector ToUnreal(double X, double Y, double Z) { return FVector(-Z * 100.0, X * 100.0, Y * 100.0); }
	inline FVector ToUnreal(const FVector3f& P) { return ToUnreal(P.X, P.Y, P.Z); }
	/** The same for a direction. */
	inline FVector Direction(const FVector3f& D) { return FVector(-D.Z, D.X, D.Y).GetSafeNormal(); }
}
