#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "HqHole.h"
#include "HqWorld.generated.h"

class ACameraActor;
class IWebSocket;
class UDirectionalLightComponent;
class UExponentialHeightFogComponent;
class UHierarchicalInstancedStaticMeshComponent;
class UMaterialInstanceDynamic;
class UPostProcessComponent;
class UProceduralMeshComponent;
class USkyLightComponent;
class UStaticMesh;
class UStaticMeshComponent;
class UTexture2D;

/** One picture of the round as the game describes it, in Unreal's axes. */
struct FHqFrame
{
	double At = 0.0;
	FVector Ball = FVector::ZeroVector;
	double BallR = 2.1;
	bool bFlying = false;
	FVector Cam = FVector::ZeroVector;
	FVector Look = FVector::ForwardVector;
	float Fov = 50.f;
};

/** The course: listens to the game, builds the hole it is sent, and shows the ball and the view it is told. */
UCLASS()
class AHqWorld : public AActor
{
	GENERATED_BODY()

public:
	AHqWorld();
	virtual void Tick(float DeltaSeconds) override;

	/** For the picture's lettering (HqHud.cpp). */
	FString Title, Info, Shot, Callout, Status;
	float ToPin = 0.f;
	bool bShown = false;
	TArray<FVector> Trail;
	FVector PinTop = FVector::ZeroVector;

protected:
	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
	void Connect();
	void Send(const FString& Text);
	void Hear(const FString& Text);
	void FetchHole(const FString& Key);
	void BuildHole();
	void BuildGround();
	void BuildPlants();
	void BuildMarkers();
	void BuildCourseProps();
	void PlaceGrass(const FVector& Round);
	void ShowFrame(float DeltaSeconds);
	void ForwardKeys();

	UStaticMeshComponent* AddShape(const TCHAR* Mesh, const TCHAR* Material, const FVector& At, const FVector& Scale, const FRotator& Rot = FRotator::ZeroRotator);
	UHierarchicalInstancedStaticMeshComponent* AddPlants(UStaticMesh* Mesh, float CullStartM, float CullEndM);
	UTexture2D* SurfaceTexture(const TArray<uint8>& Rgba, int32 Res);

	UPROPERTY() TObjectPtr<ACameraActor> Camera;
	UPROPERTY() TObjectPtr<UProceduralMeshComponent> Ground;
	UPROPERTY() TObjectPtr<UDirectionalLightComponent> SunLight;
	UPROPERTY() TObjectPtr<USkyLightComponent> SkyLight;
	UPROPERTY() TObjectPtr<UPostProcessComponent> PostProcess;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> Ball;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> TeePeg;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> Water;
	UPROPERTY() TObjectPtr<UHierarchicalInstancedStaticMeshComponent> Grass;
	UPROPERTY() TArray<TObjectPtr<UActorComponent>> HoleParts;
	UPROPERTY() TObjectPtr<UTexture2D> SurfaceA;
	UPROPERTY() TObjectPtr<UTexture2D> SurfaceB;

	TSharedPtr<IWebSocket> Socket;
	FHqHole Hole;
	TArray<FHqFrame> Frames;
	/** The game's clock less ours, so that frames that arrive unevenly are shown evenly. */
	double ClockOffset = 0.0;
	bool bClockSet = false;
	FString WantedKey;
	int32 Port = 8787;
	double RetryAt = 0.0;
	double ShownAt = 0.0;
	FString ShotFile;
	FString ViewMode;
	double ShotDue = 0.0;
	int32 ShotFrames = 0;
	double SkyRecaptureAt = 0.0;
	double FpsStart = 0.0;
	double FpsTime = 0.0;
	int32 FpsFrames = 0;
	double AloneSince = 0.0;
	FVector GrassAt = FVector(1e9, 1e9, 1e9);
};
