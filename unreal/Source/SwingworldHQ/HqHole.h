#pragma once

#include "CoreMinimal.h"
#include "HqWorldFrame.h"

struct FHqBridge
{
	bool bValid = false;
	float Ax = 0.f, Az = 0.f, Ay = 0.f;
	float Bx = 0.f, Bz = 0.f, By = 0.f;
	bool bJetty = false;
};

struct FHqStrategicTree
{
	float X = 0.f, Y = 0.f, Z = 0.f;
	float Height = 16.f;
	FString Kind = TEXT("oak");
};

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
	bool bSummerStudy = false;

	struct FSeasonDesign
	{
		bool Active = false;
		float Elevation = 45.f, Bearing = 1.f, Kelvin = 5500.f, Deciduous = .6f, Wind = 0.f;
		FLinearColor Rough = FLinearColor::White, Sand = FLinearColor::White;
	} Season;

	// Coordinate-specific planting and shorelines stay on the original hole.
	bool IsReferenceStand() const
	{
		return Number == 1 && (bAutumn || bSummerStudy) && !bCartoon && !bBlock && Course == TEXT("autumn-ridge");
	}
	bool bBlock = false;
	/** Packet heights already include the terrain sculpt (TS groundSculpt.ts); do not sculpt again. */
	bool bHeightsSculpted = false;
	bool bMeasuredApron = false;
	bool bCartoon = false;
	bool IsStylizedGolf() const
	{
		return (bBlock || bCartoon) && Number >= 1 && Number <= 18 && Course == GetHqWorldFrame(Course).CourseSlug;
	}
	FHqArch Arch;
	FVector3f Sun = FVector3f(0.4f, 0.6f, 0.4f);
	float MinX = 0.f, MinZ = 0.f, Width = 1.f, Depth = 1.f;
	int32 Nx = 0, Nz = 0;
	int32 SurfaceRes = 0;
	float FringeNorm = 0.2f;
	int32 ApronAround = 0, ApronRings = 0;
	float WaterLevel = -100.f;
	float TeeHeading = 0.f;
	// Distinct player starts, independent of the full set of terrain benches.
	TArray<FHqTeeMarker> PlayerTees;
	FVector3f SkyRoutes[2] = {};
	FVector3f Tee = FVector3f::ZeroVector;
	FVector3f Pin = FVector3f::ZeroVector;
	TArray<FHqTeeMarker> Tees;
	FHqBridge Bridge;
	TArray<FHqStrategicTree> StrategicTrees;
	TArray<FVector3f> SetPieces;
	TArray<FString> PlantNames;
	int32 PlantFloats = 12;

	TArray<float> Heights;
	TArray<uint8> SurfaceA, SurfaceB, Woodland;
	TArray<float> Apron;
	TArray<float> Plants;
	TArray<float> CollisionRadii;

	/** False, with the reason in Error, if the packet is not one this program understands. */
	bool Read(const TArray<uint8>& Bytes, FString& Error);

	/** Height of the ground (m) at a spot on the hole. */
	float HeightAt(float X, float Z) const;

	struct FSurfaceSample { float Fairway = 12.f, Green = 2.f, Bunker = 2.f, Tee = 12.f, Water = 2.f; };
	mutable TArray<FVector3f> LandmarkExclusions; // (X, Z, RadiusM)
	bool SampleSurface(float X, float Z, FSurfaceSample& Out) const;
	bool IsClearOfPlayable(float X, float Z, float MarginM = 14.f) const;
	/** Footprint-aware corridor check: clears all tees, fairway/doglegs, green, and behind-green apron by FootprintRadiusM + ExtraClearanceM. */
	bool IsFootprintClearOfCorridor(float X, float Z, float FootprintRadiusM, float ExtraClearanceM = 18.f) const { return IsClearOfPlayable(X, Z, FootprintRadiusM + ExtraClearanceM); }
	bool FindClearLandmarkSpot(const FVector2D& DesiredXZ, const FVector2D& PushDir, float MarginM, FVector2D& OutXZ, float MaxPushM = 180.f) const;
	void AddLandmarkExclusion(float X, float Z, float RadiusM) const { LandmarkExclusions.Emplace(X, Z, RadiusM); }
	bool IsInsideLandmarkExclusion(float X, float Z, float PadM = 0.f) const;
};

namespace Hq
{
	/** The game's x right, y up, z back in metres -> Unreal's x ahead, y right, z up in centimetres. */
	inline FVector ToUnreal(double X, double Y, double Z) { return FVector(-Z * 100.0, X * 100.0, Y * 100.0); }
	inline FVector ToUnreal(const FVector3f& P) { return ToUnreal(P.X, P.Y, P.Z); }
	/** The same for a direction. */
	inline FVector Direction(const FVector3f& D) { return FVector(-D.Z, D.X, D.Y).GetSafeNormal(); }
}
