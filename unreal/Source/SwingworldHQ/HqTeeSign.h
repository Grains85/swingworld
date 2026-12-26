#pragma once

#include "CoreMinimal.h"

struct FHqHole;
class UTexture2D;

/** Builds a crisp 1024x640 championship golf-club tee sign texture for the given hole. */
UTexture2D* HqBuildTeeSignTexture(const FHqHole& Hole, UObject* Outer);

/** Builds a crisp 512x320 championship flag cloth texture with the hole number (1-18) on it. */
UTexture2D* HqCreateFlagTexture(int32 HoleNumber, bool bKidsOrAlt = false);
