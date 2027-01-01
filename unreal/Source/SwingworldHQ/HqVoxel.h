#pragma once
#include "Components/PointLightComponent.h"

#include "CoreMinimal.h"
#include "HqHole.h"
#include "HqVoxelCollapse.h"
#include <coroutine>

class AHqWorld;
struct FStreamableHandle;
class UInstancedStaticMeshComponent;
class UMaterialInterface;
class UStaticMesh;
class FJsonObject;

struct FHqVoxelPal
{
	FLinearColor Color = FLinearColor::White;
	float Roughness = 0.78f;
	float Metallic = 0.f;
	float Emissive = 0.f;
};

struct FHqVoxelItem
{
	float X = 0.f, Y = 0.f, Z = 0.f;
	float Sx = 1.f, Sy = 1.f, Sz = 1.f;
	uint16 Mat = 0;
	uint16 Flags = 0;
};

struct FHqVoxelMobInit
{
	uint32 Id = 0;
	float X = 0.f, Y = 0.f, Z = 0.f;
	float Yaw = 0.f;
	float Scale = 1.f;
	uint32 Kind = 0;
};

struct FHqVoxelQuad
{
	float X = 0.f, Y = 0.f, Z = 0.f;
	float Su = 1.f, Sv = 1.f;
	uint8 R = 255, G = 255, B = 255, DirFlags = 2;
	uint8 Ao0 = 255, Ao1 = 255, Ao2 = 255, Ao3 = 255;
};

struct FHqVoxelChunk
{
	TArray<FHqVoxelQuad> Quads;
};
struct FHqVoxelPacket
{
	FString Key;
	FString Mode;
	FString StageId;
	FString Title;
	FString Mechanic;
	FVector3f Sun = FVector3f(0.35f, 0.85f, 0.39f);
	FLinearColor SkyTop = FLinearColor(0.09f, 0.47f, 0.90f, 1.f);
	FLinearColor SkyHorizon = FLinearColor(0.65f, 0.88f, 1.0f, 1.f);
	FLinearColor Fog = FLinearColor(0.61f, 0.85f, 1.0f, 1.f);
	FVector3f Tee = FVector3f(0.f, 0.25f, 0.f);
	FVector3f Target = FVector3f(0.f, 8.f, -72.f);
	TArray<FHqVoxelPal> Palette;
	TArray<FHqVoxelItem> Voxels;
	TArray<FHqVoxelMobInit> Mobs;
	TArray<FHqVoxelChunk> Chunks;

	static bool IsVoxelPacket(const TArray<uint8>& Bytes);
	bool Read(const TArray<uint8>& Bytes, FString& Error);
};

struct FHqVoxelDebris
{
	FVector Pos = FVector::ZeroVector;
	FVector Vel = FVector::ZeroVector;
	FRotator Rot = FRotator::ZeroRotator;
	FRotator Spin = FRotator::ZeroRotator;
	float Scale = 0.6f;
	float Life = 0.f;
	float MaxLife = 1.8f;
	int32 MatId = -1;
	FVector Scale3 = FVector(0.6f);
	float Grav = 2200.f;
	bool bSettled = false;
	int32 Bounces = 0;
	bool bBarrel = false;
	int32 TrackId = -1;   // stable id for logging one fixed piece
	int32 Region = 0;     // 0 front/low, 1 roof, 2 turret/chimney
	float Birth = 0.f;    // blast clock when launched
	int32 ClusterId = -1; // rigid cluster this piece moves with, -1 = free
	FVector LocalOff = FVector::ZeroVector;
	bool bHeap = false;
	float FinalZ = 0.f;
};

struct FHqCluster
{
	TArray<int32> Voxels;
	float Release = 0.f;
	int32 Group = 0;      // 0 front panels, 1 balcony/beams, 2 roof slabs, 3 turret, 4 chimney, 5 rest
	FVector Pivot = FVector::ZeroVector;
	FQuat Rot = FQuat::Identity;
	FVector Axis = FVector::RightVector;
	float AngSpeed = 0.f; // deg/s
	FVector Vel = FVector::ZeroVector;
	bool bReleased = false;
	bool bBroken = false;
	float Age = 0.f;
};

struct FHqVoxelShockwave
{
	FVector Pos = FVector::ZeroVector;
	float MaxRadiusCm = 600.f;
	float Life = 0.f;
	float MaxLife = 0.45f;
};

struct FHqVoxelFirework
{
	FVector Pos = FVector::ZeroVector;
	FVector Vel = FVector::ZeroVector;
	float Scale = 0.45f;
	float Life = 0.f;
	float MaxLife = 1.4f;
	uint8 ColorIdx = 0;
};

struct FHqVoxelMobRuntime
{
	uint32 Id = 0;
	uint32 Kind = 0;
	FVector Pos = FVector::ZeroVector; // Unreal cm
	FVector Vel = FVector::ZeroVector; // Unreal cm/s
	float YawDeg = 0.f;
	float PitchDeg = 0.f;
	float RollDeg = 0.f;
	float Scale = 1.f;
	bool bAlive = true;
	bool bBlasted = false;
};

// Game-thread-only build. Locals (including partially filled geometry)
// survive until the next frame, or are released if a newer request wins.
struct FHqVoxelSteps
{
	struct promise_type
	{
		FHqVoxelSteps get_return_object() { return FHqVoxelSteps(std::coroutine_handle<promise_type>::from_promise(*this)); }
		std::suspend_always initial_suspend() noexcept { return {}; }
		std::suspend_always final_suspend() noexcept { return {}; }
		void return_void() {}
		void unhandled_exception() { UE_LOG(LogTemp, Fatal, TEXT("Voxel build failed")); }
	};
	std::coroutine_handle<> Handle;
	explicit FHqVoxelSteps(std::coroutine_handle<> In) : Handle(In) {}
	FHqVoxelSteps(const FHqVoxelSteps&) = delete;
	~FHqVoxelSteps() { Handle.destroy(); }
	bool Advance() { Handle.resume(); return Handle.done(); }
};

/**
 * Open-source Instanced PBR Voxel Engine for Blockkaos Trilogy in Unreal HQ.
 * Combines UInstancedStaticMeshComponent destructible voxel batches with real imported
 * Unreal HQ voxel biome landmarks (VoxelMeadow, VoxelWinter, VoxelHalloween, Windmill,
 * Enchanted Crystal, Animated Cube Pets & Animated Blocky Zombies) and native fireworks bursts.
 */
class FHqVoxelEngine
{
public:
	void Reset();
	static TSharedPtr<FStreamableHandle> WarmLandmarks();
	void Prepare(const FHqVoxelPacket& Packet);
	FHqVoxelSteps Build(AHqWorld* World, const FHqVoxelPacket& Packet, TArray<TObjectPtr<UActorComponent>>& OutParts, const double& Deadline);
	void ApplyFrameDelta(const TSharedPtr<FJsonObject>& VoxelObj);
	void Tick(float DeltaSeconds);
	bool IsActive() const { return bActive; }
	bool HasObjective() const { return bAimVisible; }
	bool UsesGolfBall() const { return StageId.StartsWith(TEXT("bomb-")); }
	float GetCameraKick() const
	{
		if (!bActive || !bColumnFall || Column.Cubes.Num() == 0 || StageId != TEXT("bomb-01-cabin")) return 0.f;
		const float T = BlastClock;
		if (T <= 0.f || T >= 0.4f) return 0.f;
		const float Attack = FMath::Clamp(T / 0.025f, 0.f, 1.f);
		const float Decay = 1.f - T / 0.4f;
		return (bKidsBlast ? 0.3f : 0.8f) * Attack * Decay * Decay;
	}
	void SetBlastCamera(const FVector& PosU, const FVector& LookU)
	{
		UpdateAim(PosU, LookU);
		// Unreal cm -> game metres
		Column.SetCamera(FVector(PosU.Y / 100.f, PosU.Z / 100.f, -PosU.X / 100.f),
			FVector(LookU.Y / 100.f, LookU.Z / 100.f, -LookU.X / 100.f));
	}
	FVector GetDefaultCamPos() const { return DefaultCamPos; }
	FVector GetDefaultCamLook() const { return DefaultCamLook; }

private:
	void RemoveVoxelIndices(const TArray<int32>& Indices, const FVector* Impact);
	void MoveVoxels(const TArray<TSharedPtr<FJsonValue>>& Arr);
	void SpawnExplosion(const FVector& PosU, float RadiusM, float Power, const FString& Kind);
	void SyncMobsISM();
	void SyncDebrisAndShockwavesISM();
	void LaunchBlock(int32 VIdx, const FVector& CenterU, bool bCollapse);
	void ClassifyLodge();
	void CollapseUnsupported();
	void DropWave(TArray<int32>& Wave, int32 Budget);
	void ReleaseCluster(int32 Ci);
	void UpdateClusters(float Dt);
	TArray<FHqCluster> Clusters;
	TArray<FHqVoxelDebris> Heap;
	bool bHeapBuilt = false;
	void BuildAuthoredHeap();
	FHqVoxelCollapse Column;
	bool bColumnFall = false;
	FString StageId;
	FString MechanicName;
	void UpdateAim(const FVector& Eye, const FVector& Look);
	FVector AimPoint = FVector::ZeroVector;
	bool bAimVisible = false;
	bool bRangeSight = false;
	UInstancedStaticMeshComponent* AimRim = nullptr;
	UInstancedStaticMeshComponent* AimGold = nullptr;
	void PrepareColumnFall();
	void StartColumnFall();
	void TickAssembly(float Dt);
	FVector BlastCentre = FVector::ZeroVector;
	float AssemblyTime = -1.f;
	TWeakObjectPtr<AActor> FlashOwner;
	TWeakObjectPtr<UPointLightComponent> ObjectiveLight;
	TWeakObjectPtr<UPointLightComponent> FlashLight;
	FVector FlashPosU = FVector::ZeroVector;
	int32 BuildingCluster = -1;
	TArray<int32> PendingLodge;
	FVector BuildingPivot = FVector::ZeroVector;
	bool IsLodgeVoxel(int32 I) const;
	TArray<int32> Wave1;
	TArray<int32> Wave2;
	TArray<int32> Wave3;
	float BlastClock = -1.f;
	int32 WaveBudget = 220;
	int32 WaveLaunched = 0;
	TArray<uint8> LodgeMask;
	float PlinthTopY = 1.2f;
	int32 BarrelDebrisSpawned = 0;
	int32 LodgeDebrisSpawned = 0;
	TArray<FHqVoxelItem> BuiltVoxels;
	TMap<int32, UInstancedStaticMeshComponent*> DebrisMatISMs;
	TObjectPtr<UStaticMesh> DebrisCubeMesh = nullptr;
	AHqWorld* OwnerWorld = nullptr;
	int32 LaunchedBlocks = 0;
	FVector3f BlastTarget = FVector3f(0.f, 3.2f, -46.2f);
	bool bCollapseDone = false;
	bool bBreached = false;
	int32 NextTrackId = 0;
	int32 TrackIds[3] = { -1, -1, -1 };
	FVector LodgeCenterU = FVector::ZeroVector;
	bool bLodgeFxSpawned = false;
	// Lodge blast effects: flash, fireball, sparks, smoke, dust, crater (voxel cubes)
	UInstancedStaticMeshComponent* FxISM[6] = { nullptr, nullptr, nullptr, nullptr, nullptr, nullptr };
	UInstancedStaticMeshComponent* FlameISM[4] = { nullptr, nullptr, nullptr, nullptr };
	UInstancedStaticMeshComponent* SoftISM[7] = { nullptr, nullptr, nullptr, nullptr, nullptr, nullptr, nullptr };
	bool bKidsBlast = false;
	TArray<FHqVoxelDebris> Fx; // Region: 0 flash, 1 fire, 2 spark, 3 smoke, 4 dust, 5 crater

	bool bActive = false;
	FVector DefaultCamPos = FVector(-1250.0, 0.0, 620.0);
	FVector DefaultCamLook = FVector(6500.0, 0.0, 650.0);

	// Per-material instanced static meshes for the voxel world
	TMap<int32, UInstancedStaticMeshComponent*> MatISMs;
	TArray<int32> VoxelMatByIndex;
	TArray<int32> VoxelInstByIndex;
	TArray<bool> VoxelAlive;
	TArray<FVector> VoxelScale;

	// Instanced voxel mobs (4 draw calls total even for 500 mobs!)
	UInstancedStaticMeshComponent* MobHeadISM = nullptr;
	UInstancedStaticMeshComponent* MobTorsoISM = nullptr;
	UInstancedStaticMeshComponent* MobLegsISM = nullptr;
	UInstancedStaticMeshComponent* MobArmsISM = nullptr;
	TArray<FHqVoxelMobRuntime> Mobs;
	TMap<uint32, int32> MobIndexById;

	// Pooled tumbling voxel debris, glowing shockwave rings, and native emissive fireworks sparks
	UInstancedStaticMeshComponent* DebrisISM = nullptr;
	UInstancedStaticMeshComponent* MobInkISM = nullptr;
	UInstancedStaticMeshComponent* MobTrimISM = nullptr;
	UInstancedStaticMeshComponent* ShockwaveISM = nullptr;
	UInstancedStaticMeshComponent* FireworkISM[3] = { nullptr, nullptr, nullptr };
	TArray<FHqVoxelDebris> Debris;
	TArray<FHqVoxelShockwave> Shockwaves;
	TArray<FHqVoxelFirework> Fireworks;
};
