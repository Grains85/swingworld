#pragma once
#include "CoreMinimal.h"
#include "Kismet/BlueprintFunctionLibrary.h"
#include "RidgeCrownTools.generated.h"

UCLASS()
class URidgeCrownTools : public UBlueprintFunctionLibrary
{
	GENERATED_BODY()
public:
	UFUNCTION(BlueprintCallable, Category="Ridge")
	static int32 BuildLocalCrown(USkeletalMesh* Mesh, int32 Design);
};
