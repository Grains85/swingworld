#pragma once
#include "CoreMinimal.h"

enum class EHqSkylineKind : uint8
{
	AlpineRocky,           // autumn-ridge ONLY
	RollingPastureWoodland,// horse-golf (rolling green Swedish pastures + birch/oak woodland)
	EnchantedForestHills,  // magic-golf (lush forested hills + castle skyline opening)
	CrateredAlienMesas,    // space-hop (alien indigo/violet mesas + ringed planet)
	SpookyMossyHills,      // zombie-garden (playful spooky mossy hills + manor ridge)
	SolarPunkSpires,       // robot-golf (bright solar-punk skyline)
	CoastalOceanCliffs,    // cliff-coast & pirate-island (open ocean horizon + cliffs/islets)
	PastelFrostedHills,    // candy-land (frosted pastel storybook hills + palace)
	HeatherMoors,          // old-heath (purple heather Scottish moors)
	VolcanicJungleCaldera, // dino-safari (misty volcanic jungle caldera)
	GiantHedgeWall,        // giant-garden (giant-scale garden hedge & conservatory)
	VoxelAlpineSpires      // block-kingdom & block-valley
};

struct FHqWorldFrame
{
	const TCHAR* CourseSlug;
	EHqSkylineKind Skyline;
	float GroundBiomeId;     // Passed to M_Ground CourseBiome
	bool bUseAlpineRing;     // ONLY true for courses that genuinely want rocky alpine peaks
	bool bLushOuterGround;   // True = zero bare tan ground outside rough
	float HeroDistMinM;      // S2: target tee-to-hero distance range (15-25% frame width)
	float HeroDistMaxM;
	FLinearColor SkyFogTint;
};

inline FHqWorldFrame GetHqWorldFrame(const FString& Course)
{
	static const FHqWorldFrame Table[] = {
		{ TEXT("autumn-ridge"),  EHqSkylineKind::AlpineRocky,            0.0f, true,  false, 180.f, 280.f, FLinearColor(0.55f, 0.72f, 0.90f) },
		{ TEXT("horse-golf"),    EHqSkylineKind::RollingPastureWoodland, 3.5f, false, true,   95.f, 140.f, FLinearColor(0.68f, 0.80f, 0.92f) },
		{ TEXT("magic-golf"),    EHqSkylineKind::EnchantedForestHills,   3.0f, false, true,  145.f, 215.f, FLinearColor(0.54f, 0.76f, 0.92f) },
		{ TEXT("space-hop"),     EHqSkylineKind::CrateredAlienMesas,     4.0f, false, true,  120.f, 190.f, FLinearColor(0.46f, 0.56f, 0.86f) },
		{ TEXT("zombie-garden"), EHqSkylineKind::SpookyMossyHills,       2.0f, false, true,  110.f, 175.f, FLinearColor(0.56f, 0.68f, 0.78f) },
		{ TEXT("robot-golf"),    EHqSkylineKind::SolarPunkSpires,        4.0f, false, true,  115.f, 185.f, FLinearColor(0.52f, 0.76f, 0.96f) },
		{ TEXT("cliff-coast"),   EHqSkylineKind::CoastalOceanCliffs,     1.0f, false, false, 150.f, 240.f, FLinearColor(0.56f, 0.74f, 0.92f) },
		{ TEXT("candy-land"),    EHqSkylineKind::PastelFrostedHills,     3.5f, false, true,  120.f, 190.f, FLinearColor(0.76f, 0.82f, 0.96f) },
		{ TEXT("old-heath"),     EHqSkylineKind::HeatherMoors,           2.0f, false, false, 150.f, 240.f, FLinearColor(0.58f, 0.70f, 0.84f) },
		{ TEXT("pirate-island"), EHqSkylineKind::CoastalOceanCliffs,     1.0f, false, true,  110.f, 180.f, FLinearColor(0.48f, 0.78f, 0.96f) },
		{ TEXT("giant-garden"),  EHqSkylineKind::GiantHedgeWall,         3.0f, false, true,  100.f, 165.f, FLinearColor(0.60f, 0.80f, 0.92f) },
		{ TEXT("dino-safari"),   EHqSkylineKind::VolcanicJungleCaldera,  3.0f, false, true,  130.f, 210.f, FLinearColor(0.62f, 0.78f, 0.86f) },
		{ TEXT("block-kingdom"), EHqSkylineKind::VoxelAlpineSpires,      0.0f, false, true,  130.f, 220.f, FLinearColor(0.54f, 0.76f, 0.96f) },
		{ TEXT("block-valley"),  EHqSkylineKind::VoxelAlpineSpires,      0.0f, false, true,  130.f, 220.f, FLinearColor(0.54f, 0.76f, 0.96f) },
	};
	for (const FHqWorldFrame& F : Table)
	{
		if (Course == F.CourseSlug) return F;
	}
	return Table[0];
}
