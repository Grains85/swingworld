#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "HqHole.h"
#include "HqStyleBudget.h"
#include "HqVoxel.h"
#include "HqBlockKingdom.h"
#include "HqBlockValley.h"
#include "HqCliffCoast.h"
#include "HqMagicGolf.h"
#include "HqAutumnRidge.h"
#include "HqOldHeath.h"
#include "HqThemedWorlds.h"
#include "HqWorld.generated.h"

class ACameraActor;
class IWebSocket;
class UDirectionalLightComponent;
class UExponentialHeightFogComponent;
class UHierarchicalInstancedStaticMeshComponent;
class UInstancedSkinnedMeshComponent;
class USkeletalMesh;
class UMaterialInstanceDynamic;
class UMaterialInterface;
class UPostProcessComponent;
class UProceduralMeshComponent;
struct FHqTreeVolume;
struct FHqTreePrep;
class USkyAtmosphereComponent;
class USkyLightComponent;
class UVolumetricCloudComponent;
class UStaticMesh;
class UStaticMeshComponent;
class UTexture2D;
class SWebBrowser;
class SWidget;
class STextBlock;
class SProgressBar;
struct FSlateBrush;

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
	float Fade = 0.f;
};

/** Launch-monitor / shot telemetry shown during flight and after landing. */
struct FHqTelemetry
{
	bool bValid = false;
	float Carry = 0.f;
	float Total = 0.f;
	float BallSpd = 0.f;
	float Launch = 0.f;
	int32 Spin = 0;
	float Peak = 0.f;
	float Offline = 0.f;
};

/** Active player's round scorecard. */
struct FHqScorecard
{
	TArray<int32> Pars;
	TArray<int32> Scores;
	int32 HoleIdx = 0;
	int32 TotalStrokes = 0;
	int32 ToPar = 0;
};

/** The course: listens to the game, builds the hole it is sent, and shows the ball and the view it is told. */
UCLASS()
class AHqWorld : public AActor
{
	GENERATED_BODY()

public:
	AHqWorld();
	virtual void Tick(float DeltaSeconds) override;
	virtual void CalcCamera(float DeltaTime, struct FMinimalViewInfo& OutResult) override;

	/** For the picture's HUD (HqGame.cpp). */
	FString Title, Info, Shot, Callout, Status;
	float ToPin = 0.f;
	float FlyoverFade = 0.f;
	bool bShown = false;
	bool bShowSkyRoutes = false;
	TArray<FVector> SkyLandingEdges[2];
	TArray<FVector> Trail;
	/** Where the ball is drawn now: the trail's tip always reaches it, so the line never jumps from point to point. */
	FVector TrailTip = FVector::ZeroVector;
	bool bTrailTip = false;
	FVector BlockBallCentre = FVector::ZeroVector;
	double BlockMarkerRadius = 0.;
	bool bBlockInFlight = false;
	FVector TreeHitPosition = FVector::ZeroVector;
	double TreeHitTime = -1.;
	double NextTweakPoll = 0.;
	/** 1 while the ball flies and rolls, held a moment after it stops, then eased out to 0. */
	float TrailFade = 0.f;
	FVector PinTop = FVector::ZeroVector;

	// Extended HUD data
	bool bEnglish = false;
	FString CourseName, PlayerName, SeasonName, LieName, ClubName;
	int32 HoleNum = 1, HolePar = 4, StrokeNum = 1, ToPar = 0;
	float PlaysLike = 0.f, ElevM = 0.f;
	float WindDirRad = 0.f, WindSpeedMs = 0.f;
	float AimHeading = 0.f, AimOffsetDeg = 0.f;
	bool bPutting = false, bGreenGrid = true, bHasPuttAim = false;
	float PuttAimOffsetM = 0.f;
	bool bShowScorecard = false;
	FVector2D BallWorldXZ = FVector2D::ZeroVector;
	FHqTelemetry Telemetry;
	FHqScorecard Scorecard;

	/**
	 * World-locked markers drawn by the HUD on the frame Unreal renders (HqGame.cpp): the pin
	 * distance card and the click-to-aim landing point. The HTML copies in the embedded browser are
	 * composited asynchronously and slid over the 3D picture while the camera turned.
	 */
	/** HUD panels of the embedded web UI, normalised 0..1 (left, top, right, bottom). */
	TArray<FVector4> HudPanels;
	bool bHasHudPanels = false;
	bool bPinMark = false;
	FVector PinMarkAt = FVector::ZeroVector;
	FVector PinMarkBase = FVector::ZeroVector;
	FString PinMarkDist, PinMarkElev;
	int32 PinMarkElevDir = 0;
	bool bAimMark = false;
	FVector AimMarkAt = FVector::ZeroVector;
	FString AimMarkDist, AimMarkElev;
	/** Remaining distance from the clicked point to the pin ("118 m kvar"), empty when clicked on the flag. */
	FString AimMarkRemain;
	int32 AimMarkElevDir = 0;
	/** Game-clock age (s) of the landing point when its message arrived, and our clock then. */
	double AimMarkAge = 0.0;
	double AimMarkRecvAt = 0.0;

	UPROPERTY() TObjectPtr<UTexture2D> MinimapTex;
	UPROPERTY() TArray<TObjectPtr<UTexture2D>> DynamicSignTextures;

	/** Maps a game-space (X, Z) metre coordinate to [0..1, 0..1] UV on MinimapTex (V=0 top/pin, V=1 bottom/tee). */
	FVector2D WorldToMinimapUV(float X, float Z) const;
	const FHqHole& GetHole() const { return Hole; }
	void RequestMenu();
	bool ArcadeActive() const { return VoxelEngine.IsActive(); }
	bool ArcadeReady() const { return VoxelEngine.HasObjective(); }
	FVector ArcadeBall() const;
	double ArcadeRadius() const;
	bool IsWebUiActive() const { return bWebUiActive; }
	bool IsFlyoverActive() const { return bFlyoverActive; }

protected:
	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
	FDelegateHandle TraceGcStart, TraceGcEnd;
	double TraceGcAt = 0.0;
	double TraceGcMs = 0.0;
	void Connect();
	void Send(const FString& Text);
	void Hear(const FString& Text);
	void FetchHole(const FString& Key);
	void ShowSplash();
	void UpdateSplash(double Now);
	void DismissSplash();
	void MountWebBrowser();
	void ApplyWebInputMode(bool bActivateWindow);
	void ClearHole(bool bKeepArcadeBudget = false);
	void BuildHole();
	struct FVoxelLoad;
	TSharedPtr<FVoxelLoad> PendingVoxel;
	TSharedPtr<FStreamableHandle> ArcadeLandmarks;
	uint64 VoxelRequest = 0;
	void StepVoxelScene();
	void CancelVoxelScene();
	void BuildVoxelScene(FVoxelLoad& Load);
	void BuildMinimap();
	void BuildGround();
	void BakeCourseCover();
	void BuildPlants();
	void BuildMarkers();
	void BuildCourseProps();
	void PlaceGrass(const FVector& Round);
	void UpdateRoughBlades();
	void ForgetRoughBlades();
	void ShowFrame(float DeltaSeconds);
	void ForwardKeys();

	UStaticMeshComponent* AddShape(const TCHAR* Mesh, const TCHAR* Material, const FVector& At, const FVector& Scale, const FRotator& Rot = FRotator::ZeroRotator);
	UHierarchicalInstancedStaticMeshComponent* AddPlants(UStaticMesh* Mesh, float CullStartM, float CullEndM);
	UInstancedSkinnedMeshComponent* AddSkinnedPlants(USkeletalMesh* Mesh, float CullStartM, float CullEndM);
	UTexture2D* SurfaceTexture(const TArray<uint8>& Rgba, int32 Res);

	UPROPERTY() TObjectPtr<ACameraActor> Camera;
	UPROPERTY() TObjectPtr<UProceduralMeshComponent> Ground;
	struct FArrivalTile
	{
		TWeakObjectPtr<UProceduralMeshComponent> Mesh;
		double Delay;
		double Height;
	};
	TArray<FArrivalTile> ArrivalTiles;
	TArray<int32> ArrivalSections;
	bool bArrivalPlayed = false;
	double ArrivalStarted = 0;
	struct FChipCloud
	{
		TWeakObjectPtr<UInstancedStaticMeshComponent> Mesh;
		FVector Origin;
		double Start = -1.;
		double Power = 1.;
		double Floor = 0.;
		FVector Fan = FVector::ZeroVector;
	};
	struct FBreakableTree
	{
		TWeakObjectPtr<UStaticMeshComponent> Forest;
		int32 Index;
		FBox Bounds;
		FTransform Original;
		TWeakObjectPtr<UProceduralMeshComponent> Cut;
		TSharedPtr<FHqTreeVolume> Volume = nullptr;
	};
	TArray<FBreakableTree> BreakableTrees;
	TSharedPtr<FHqTreePrep> TreePrep;
	void TrackTrees(UHierarchicalInstancedStaticMeshComponent* Forest, const TArray<FTransform>& Instances);
	void ProbeTree() const;
	void CutTrees(const FVector& From, const FVector& To, bool Motion);
	int32 TreeBursts = 0;
	UPROPERTY(Transient) TObjectPtr<UMaterialInterface> CutWoodMaterial;
	FChipCloud Chips[4];
	TWeakObjectPtr<UStaticMeshComponent> BallEdge;
	TWeakObjectPtr<UStaticMeshComponent> Streak[7];
	int32 LastBurst = 0;
	void InitBallEdge();
	void InitChips();
	void Burst(int32 Id, const FVector& At, const FString& Kind, float Speed, FVector Flight = FVector::ZeroVector);
	void UpdateChips(double Now);
	void BeginArrival(const FHqFrame& First);
	void EndArrival();
	void UpdateArrival(double Now);
	UPROPERTY(Transient) TObjectPtr<UProceduralMeshComponent> PilotFlag;
	FLinearColor LastBallContact = FLinearColor::Transparent;
	UPROPERTY() TObjectPtr<UMaterialInstanceDynamic> GroundTurf;
	UPROPERTY() TObjectPtr<UDirectionalLightComponent> SunLight;
	UPROPERTY() TObjectPtr<USkyAtmosphereComponent> SkyAtmo;
	UPROPERTY() TObjectPtr<UVolumetricCloudComponent> CloudComp;
	UPROPERTY() TObjectPtr<USkyLightComponent> SkyLight;
	UPROPERTY() TObjectPtr<UExponentialHeightFogComponent> HeightFog;
	UPROPERTY() TObjectPtr<UPostProcessComponent> PostProcess;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> Ball;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> BombBallBacking;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> TeePeg;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> Water;
	UPROPERTY() TObjectPtr<UMaterialInstanceDynamic> WaterMat;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> SkyDome;
	UPROPERTY() TObjectPtr<UMaterialInstanceDynamic> SkyDomeMat;
	UPROPERTY() TObjectPtr<UHierarchicalInstancedStaticMeshComponent> Grass;
	UPROPERTY() TObjectPtr<UHierarchicalInstancedStaticMeshComponent> Grass2;
	UPROPERTY() TObjectPtr<UHierarchicalInstancedStaticMeshComponent> Grass3;
	UPROPERTY() TObjectPtr<UHierarchicalInstancedStaticMeshComponent> GrassFar;
	UPROPERTY() TArray<TObjectPtr<UHierarchicalInstancedStaticMeshComponent>> LieGrass;
	UPROPERTY(Transient) TObjectPtr<UMaterialInstanceDynamic> LieMat;
	/** Short 3D blades in the rough near the player, a mesh for each square tile of ground (drawing only). */
	UPROPERTY() TArray<TObjectPtr<UProceduralMeshComponent>> RoughBlades;
	UPROPERTY() TObjectPtr<UMaterialInterface> RoughBladeMat;
	UPROPERTY() TArray<TObjectPtr<UActorComponent>> HoleParts;
	UPROPERTY() TObjectPtr<UTexture2D> SurfaceA;
	UPROPERTY() TObjectPtr<UTexture2D> SurfaceB;
	UPROPERTY(Transient) TObjectPtr<UTexture2D> TeeSignTex;
	UPROPERTY(Transient) TObjectPtr<UMaterialInstanceDynamic> TeeSignMat;
	UPROPERTY(Transient) TObjectPtr<UTexture2D> FlagTex;
	UPROPERTY(Transient) TObjectPtr<UTexture2D> BlockGroundTex;
	UPROPERTY(Transient) TObjectPtr<UTexture2D> BlockApronTex;
	UPROPERTY(Transient) TObjectPtr<UMaterialInstanceDynamic> FlagMat;

	TSharedPtr<IWebSocket> Socket;
	TSharedPtr<SWebBrowser> WebBrowser;
	UPROPERTY() TObjectPtr<UTexture2D> SplashTex;
	TSharedPtr<FSlateBrush> SplashBrush;
	TSharedPtr<SWidget> SplashOverlay;
	TSharedPtr<STextBlock> SplashStatusText;
	TSharedPtr<SProgressBar> SplashProgressBar;
	TSharedPtr<SWidget> WebOverlay;
	FString MountedWebUrl;
	bool bWebUiActive = false;
	bool bWebLoaded = false;
	bool bSplashActive = false;
	bool bShotSplash = false;
	bool bShotMenu = false;
	bool bMacWebTransparent = false;
	FIntPoint LastWebViewportSize = FIntPoint::ZeroValue;
	double SplashStartAt = 0.0;
	double SplashFadeStartAt = 0.0;
	double WebRetryAt = 0.0;
	FHqHole Hole;
	FHqVoxelEngine VoxelEngine;
	FHqBlockKingdomViews BlockKingdomViews;
	FHqBlockValleyViews BlockValleyViews;
	FHqCliffCoastViews CliffCoastViews;
	FHqMagicGolfViews MagicGolfViews;
	FHqAutumnRidgeViews AutumnRidgeViews;
	FHqOldHeathViews OldHeathViews;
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
	/** Settling of a newly built hole before "shown" is sent. */
	bool bSkyRecaptured = false;
	bool bShownSent = false;
	bool bWarmReveal = false;
	int32 SettleFrames = 0;
	int32 SkySettledFrame = 0;
	double BuiltAt = 0.0;
	double FpsStart = 0.0;
	double LastFrameWallTime = 0.0;
	FHqStyleBudget StyleBudget;
	double FpsTime = 0.0;
	int32 FpsFrames = 0;
	double AloneSince = 0.0;
	FVector GrassAt = FVector(1e9, 1e9, 1e9);
	/** The resting ball the rough is thinned round (drawing only), and the wait that tells it is at rest. */
	FVector GrassBall = FVector(1e9, 1e9, 1e9);
	FVector SandContactAt = FVector::ZeroVector;
	double SandContactRadius = -1;
	double SandContactHeight = 0;
	FVector GrassBallSeen = FVector(1e9, 1e9, 1e9);
	double GrassBallSince = 0.0;
	/** The tile each of RoughBlades holds, the tiles still to be laid, and the clump cells under the gravel path. */
	TArray<FIntVector> RoughBladeTiles;
	TArray<FIntVector> RoughBladeQueue;
	TSet<FIntPoint> RoughBladePath;
	bool bRoughPathRead = false;
	/** What the blades are laid round, and how long the camera has stood still. */
	FVector RoughBladeAt = FVector(1e9, 1e9, 1e9);
	FVector RoughBladeBall = FVector(1e9, 1e9, 1e9);
	float RoughBladeBallR = 2.1f;
	FVector RoughCamSeen = FVector(1e9, 1e9, 1e9);
	double RoughCamSince = 0.0;
	/** Of the latest laying, for the log. */
	int32 RoughBladeCount = 0;
	double RoughBladeMs = 0.0;
	double RoughBladeWorstMs = 0.0;
	/** Ball-trail bookkeeping (ShowFrame). */
	void ResetTrail();
	void UpdateTrail(const FHqFrame& A, const FHqFrame& B, const FVector& BallAt, float DeltaSeconds);

	/** Flyover view fade: hide instances that block the flight, restore them afterwards. */
	struct FHqFlyFadeRec
	{
		TWeakObjectPtr<class UInstancedStaticMeshComponent> Ism;
		TWeakObjectPtr<class UInstancedSkinnedMeshComponent> Skm;
		int32 Index = 0;
		FTransform Orig = FTransform::Identity;
		FVector Center = FVector::ZeroVector;
		float Radius = 0.f;
		float HalfH = 0.f;
		float GameX = 0.f;
		float GameZ = 0.f;
		bool bSetPiece = false;
		bool bKeep = false;
		float F = 1.f;
		float Applied = 1.f;
	};
	TArray<FHqFlyFadeRec> FlyFade;
	bool bFlyoverActive = false;
	bool bFlyFadeCollected = false;
	bool bFlyFadeOff = false;
	float FlyFadeLongestMs = 0.f;
	TArray<float> FlyFrameMs;
	TArray<double> FlyFrameAt;
	double FlyStatAt = 0.0;
	bool bFlyProfiled = false;
	bool bFlyDumped = false;
	int32 FlyDirtyLast = 0;
	int32 FlyScaledLast = 0;
	bool bFlyPerfOn = false;
	TArray<TPair<FString, FString>> FlyCVarSaved, CourseCVarSaved;
	void SetCourseBudget(bool Active);
	TArray<TPair<TWeakObjectPtr<UInstancedStaticMeshComponent>, int32>> FlyWpoSaved;
	void SetFlyoverPerf(bool bOn);
	int32 FlyFadeFrames = 0;
	void ApplyFlyFade(FHqFlyFadeRec& R, float F);
	bool IsFlySetPiece(float X, float Z) const;
	void CollectFlyoverViewFade();
	void RestoreFlyoverViewFade();
	void UpdateFlyoverViewFade(float DeltaSeconds);
	bool bTrailShot = false;
	bool bTrailSettled = false;
	FVector TrailPrevBall = FVector::ZeroVector;
	float TrailSpeed = 0.f;
	double TrailSettledAt = 0.0;

	// Minimap coordinate transform (rotated so Tee is at bottom, Pin at top)
	float MapOriginX = 0.f, MapOriginZ = 0.f;
	float MapSin = 0.f, MapCos = 1.f;
	float MapMinR = -40.f, MapMaxR = 40.f;
	float MapMinF = -20.f, MapMaxF = 200.f;
};

