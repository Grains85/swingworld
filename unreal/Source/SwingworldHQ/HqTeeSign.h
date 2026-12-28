#pragma once

#include "CoreMinimal.h"

struct FHqHole;
class UTexture2D;

/** Builds a crisp 1024x640 championship golf-club tee sign texture for the given hole. */
UTexture2D* HqBuildTeeSignTexture(const FHqHole& Hole, UObject* Outer);

/** Builds a crisp 512x320 championship flag cloth texture with the hole number (1-18) on it. */
UTexture2D* HqCreateFlagTexture(int32 HoleNumber, bool bKidsOrAlt = false);

/** Builds a crisp dynamic UTexture2D championship sign plaque with anti-aliased vector text. */
UTexture2D* HqBuildSignPlaqueTexture(
	const FString& MainText,
	const FString& SubText,
	const FColor& BgTop,
	const FColor& BgBot,
	const FColor& BorderCol,
	const FColor& TextCol,
	const FColor& SubCol,
	int32 W = 512,
	int32 H = 256);

/** Builds a crisp 512x768 pub chalkboard scoreboard texture for the Dart Arena wings. */
UTexture2D* HqBuildDartChalkboardTexture(const FString& PlayerTitle, int32 StartScore);
