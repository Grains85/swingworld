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
	// sRGB grove colours and a small rough-only offset. Never tint the putting surface.
	uint32 Grove[6];
	FIntVector RoughOffset;
};

inline const FHqWorldFrame& GetHqWorldFrame(const FString& Course)
{
	static const FHqWorldFrame Table[] = {
		{ TEXT("autumn-ridge"),  EHqSkylineKind::AlpineRocky,            0.0f, true,  false, 180.f, 280.f, FLinearColor(0.55f, 0.72f, 0.90f) , {0x3C974E, 0x8BC03C, 0x41A44D, 0xFFB02B, 0xF86473, 0xF46F2A}, FIntVector(0,0,0) },
		{ TEXT("horse-golf"),    EHqSkylineKind::RollingPastureWoodland, 3.5f, false, true,   95.f, 140.f, FLinearColor(0.68f, 0.80f, 0.92f) , {0x528748, 0x98BE52, 0x78AD55, 0xF2CE62, 0xE99962, 0xEBC98F}, FIntVector(10,3,-4) },
		{ TEXT("magic-golf"),    EHqSkylineKind::EnchantedForestHills,   3.0f, false, true,  145.f, 215.f, FLinearColor(0.54f, 0.76f, 0.92f) , {0x238574, 0x74B867, 0x429E7F, 0xB58AF4, 0xF290AB, 0x86DBCB}, FIntVector(-6,-3,14) },
		{ TEXT("space-hop"),     EHqSkylineKind::CrateredAlienMesas,     4.0f, false, true,  120.f, 190.f, FLinearColor(0.46f, 0.56f, 0.86f) , {0x346AA7, 0x58ACBF, 0x577EB5, 0xB193FC, 0xF88AC9, 0x7BE6E6}, FIntVector(-8,-10,28) },
		{ TEXT("zombie-garden"), EHqSkylineKind::SpookyMossyHills,       2.0f, false, true,  110.f, 175.f, FLinearColor(0.56f, 0.68f, 0.78f) , {0x427848, 0x92AC4E, 0x548765, 0xE5973D, 0x9D72AB, 0xE17746}, FIntVector(5,-11,6) },
		{ TEXT("robot-golf"),    EHqSkylineKind::SolarPunkSpires,        4.0f, false, true,  115.f, 185.f, FLinearColor(0.52f, 0.76f, 0.96f) , {0x288881, 0x7ABF8A, 0x319D99, 0x70E0E7, 0xF99C41, 0x6EA5ED}, FIntVector(-9,1,18) },
		{ TEXT("cliff-coast"),   EHqSkylineKind::CoastalOceanCliffs,     1.0f, false, false, 150.f, 240.f, FLinearColor(0.56f, 0.74f, 0.92f) , {0x397966, 0x85AC6C, 0x5A9570, 0xDEB267, 0xC3CC99, 0xE09273}, FIntVector(5,-3,9) },
		{ TEXT("candy-land"),    EHqSkylineKind::PastelFrostedHills,     3.5f, false, true,  120.f, 190.f, FLinearColor(0.76f, 0.82f, 0.96f) , {0x66BDA2, 0xACDA84, 0x67BEBC, 0xFF9EC9, 0xF5B4E2, 0xFFC776}, FIntVector(12,6,16) },
		{ TEXT("old-heath"),     EHqSkylineKind::HeatherMoors,           2.0f, false, false, 150.f, 240.f, FLinearColor(0.58f, 0.70f, 0.84f) , {0x617A42, 0x97A749, 0x77924A, 0xB07AA6, 0xCB92BB, 0xD3A455}, FIntVector(14,-6,2) },
		{ TEXT("pirate-island"), EHqSkylineKind::CoastalOceanCliffs,     1.0f, false, true,  110.f, 180.f, FLinearColor(0.48f, 0.78f, 0.96f) , {0x197D58, 0x9DC944, 0x47A65C, 0xFACA51, 0xFF8B52, 0x42BBA1}, FIntVector(-3,6,6) },
		{ TEXT("giant-garden"),  EHqSkylineKind::GiantHedgeWall,         3.0f, false, true,  100.f, 165.f, FLinearColor(0.60f, 0.80f, 0.92f) , {0x328F3F, 0x87CD31, 0x47AC39, 0xF5DA38, 0xF26B60, 0xFE9829}, FIntVector(5,9,-7) },
		{ TEXT("dino-safari"),   EHqSkylineKind::VolcanicJungleCaldera,  3.0f, false, true,  130.f, 210.f, FLinearColor(0.62f, 0.78f, 0.86f) , {0x176947, 0x659F39, 0x32824A, 0xDA8C35, 0xB0BB48, 0xE26A3E}, FIntVector(-6,-8,0) },
		{ TEXT("block-kingdom"), EHqSkylineKind::VoxelAlpineSpires,      0.0f, false, true,  130.f, 220.f, FLinearColor(0.54f, 0.76f, 0.96f) , {0x2A8052, 0x78BD3F, 0x48A147, 0xFFC441, 0xE56049, 0x6DB8D3}, FIntVector(-6,5,-4) },
		{ TEXT("block-valley"),  EHqSkylineKind::VoxelAlpineSpires,      0.0f, false, true,  130.f, 220.f, FLinearColor(0.54f, 0.76f, 0.96f) , {0x28796C, 0x7BB74F, 0x42A07C, 0xEDAC54, 0xCF886C, 0x80CBC0}, FIntVector(-8,0,9) },
	};
	for (const FHqWorldFrame& F : Table)
	{
		if (Course == F.CourseSlug) return F;
	}
	return Table[0];
}
