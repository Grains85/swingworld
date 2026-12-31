#pragma once
#include "Components/InstancedStaticMeshComponent.h"
#include "Materials/MaterialInterface.h"

// A scanned material can work on a standalone mesh but fail on an ISM.
// Use only the local, usage-enabled copies produced by build_instanced_stone.py.
inline void ApplyScannedMaterials(UStaticMeshComponent* Component)
{
	for (int32 Slot = 0; Slot < Component->GetNumMaterials(); ++Slot)
	{
		UMaterialInterface* Source = Component->GetMaterial(Slot);
		if (!Source) continue;
		const FString Path = Source->GetPathName();
		if (!Path.StartsWith(TEXT("/Game/VoxelHalloween/Materials/")) &&
			!Path.StartsWith(TEXT("/Game/Megascans/Cliffs/")) &&
			!Path.StartsWith(TEXT("/Game/Fab/Mountains/Snow_Mountain_Peak/")) &&
			!Path.StartsWith(TEXT("/Game/LandscapePackOne/Environments/Rocks/Rocks/"))) continue;
		const FString Name = Source->GetName();
		const FString Copy = FString::Printf(TEXT("/Game/SW/StoneISM/%s.%s"), *Name, *Name);
		if (auto* Variant = LoadObject<UMaterialInterface>(nullptr, *Copy, nullptr, LOAD_NoWarn | LOAD_Quiet))
			Component->SetMaterial(Slot, Variant);
	}
}
