#include "HqWorld.h"
#include "HqCourseLandmark.h"
#include "HqStoneMaterials.h"
#include "HqSkyShelves.h"
#include "HqWindGate.h"
#include "Async/ParallelFor.h"
#include "Async/Async.h"
#include "Components/SceneCaptureComponentCube.h"
#include "Engine/TextureRenderTargetCube.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "HqWorldFrame.h"
#include "ContentStreaming.h"
#include "PipelineStateCache.h"
#include "ShaderPipelineCache.h"
#include "UObject/UObjectGlobals.h"
#include <atomic>
static float GHqFrameMsEma = 16.6f;
static float GHqFrameRing[30] = { 16.6f };
static int32 GHqFrameRingIdx = 0;
static int32 GHqFrameRingCount = 0;
static float GetHqMedianFrameMs()
{
	if (GHqFrameRingCount <= 0) return GHqFrameMsEma;
	TArray<float> Tmp;
	Tmp.Reserve(GHqFrameRingCount);
	for (int32 i = 0; i < GHqFrameRingCount; ++i) Tmp.Add(GHqFrameRing[i]);
	Tmp.Sort();
	return 0.5f * (Tmp[(Tmp.Num() - 1) / 2] + Tmp[Tmp.Num() / 2]);
}
#include "Kismet/GameplayStatics.h"
#include "EngineUtils.h"
#include "HqMiniGames.h"
#include "HqTeeSign.h"
#include "HqCourseArch.h"
#include "HqBallContact.h"
#include "AssetRegistry/AssetRegistryModule.h"

#include "Camera/CameraActor.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "Components/InstancedSkinnedMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "Components/PostProcessComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/VolumetricCloudComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/StaticMesh.h"
#include "Engine/Texture2D.h"
#include "ImageUtils.h"
#include "Engine/World.h"
#include "RHI.h"
#include "Misc/App.h"
#include "GameFramework/PlayerController.h"
#include "HttpModule.h"
#include "IWebSocket.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "Kismet/KismetSystemLibrary.h"
#include "Kismet/KismetMaterialLibrary.h"
#include "Materials/MaterialParameterCollection.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Materials/MaterialInterface.h"
#include "Misc/CommandLine.h"
#include "HAL/IConsoleManager.h"
#include "UnrealClient.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "Modules/ModuleManager.h"
#include "ProceduralMeshComponent.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "TextureResource.h"
#include "WebSocketsModule.h"
#include "Framework/Application/SlateApplication.h"
#include "SWebBrowser.h"
#include "Styling/CoreStyle.h"
#include "Styling/SlateBrush.h"
#include "Widgets/Images/SImage.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Notifications/SProgressBar.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/SOverlay.h"
#include "Widgets/Text/STextBlock.h"

DEFINE_LOG_CATEGORY_STATIC(LogHq, Log, All);
extern bool HqConfigureMacWebView(double* OutWidthPts, double* OutZoom);
extern bool HqToggleMacFullscreen();
extern void HqSetMacUpperOverlayVisibility(bool bVisible, float Alpha);
extern void HqLogMacViewHierarchy(const char* Tag);
extern void HqFocusMacWebView(bool bActivateApp);
extern void HqApplyMacBranding(const char* IconPathUtf8, const char* WindowTitleUtf8);

namespace
{
	/** Frames are shown this much later than they were made (s): the next one is then usually here to move towards. */
	constexpr double ShowLateS = 0.035;
	/** With no game to be heard from for this long (s) the program closes. */
	constexpr double AloneLimitS = 45.0;
	constexpr int32 TileQuads = 64;

	template <typename T>
	T* Asset(const FString& Path)
	{
		T* Found = LoadObject<T>(nullptr, *Path);
		if (!Found) UE_LOG(LogHq, Warning, TEXT("Missing: %s (run npm run hq:setup)"), *Path);
		return Found;
	}

	FVector ReadVector(const TSharedPtr<FJsonObject>& O, const TCHAR* Name)
	{
		const TArray<TSharedPtr<FJsonValue>>* A = nullptr;
		if (!O->TryGetArrayField(Name, A) || A->Num() < 3) return FVector::ZeroVector;
		return Hq::ToUnreal((*A)[0]->AsNumber(), (*A)[1]->AsNumber(), (*A)[2]->AsNumber());
	}

	/** The normal of the ground (Unreal's axes) from the slope along the game's x and z. */
	FVector SlopeNormal(float DyDx, float DyDz)
	{
		return FVector(DyDz, -DyDx, 1.0).GetSafeNormal();
	}
}

AHqWorld::AHqWorld()
{
	PrimaryActorTick.bCanEverTick = true;
	RootComponent = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	RootComponent->SetMobility(EComponentMobility::Static);
}

void AHqWorld::BeginPlay()
{
	Super::BeginPlay();
	// Diagnostic only. Do not force, defer or mask collection in benchmarks.
	if (FParse::Param(FCommandLine::Get(), TEXT("HqFrameTimings")))
	{
		TraceGcStart = FCoreUObjectDelegates::GetPreGarbageCollectDelegate().AddLambda([this]()
		{
			TraceGcAt = FPlatformTime::Seconds();
		});
		TraceGcEnd = FCoreUObjectDelegates::GetPostGarbageCollect().AddLambda([this]()
		{
			if (TraceGcAt > 0.0)
				TraceGcMs += (FPlatformTime::Seconds() - TraceGcAt) * 1000.;
			TraceGcAt = 0.0;
		});
	}
	HqApplyMacBranding(TCHAR_TO_UTF8(*(FPaths::ProjectDir() / TEXT("Resources/SwingworldIcon.png"))), "Swingworld");
	GAreScreenMessagesEnabled = false;
	FParse::Value(FCommandLine::Get(), TEXT("HqPort="), Port);
	AloneSince = FPlatformTime::Seconds();

	auto Add = [this]<typename T>(T*& Out)
	{
		Out = NewObject<T>(this);
		Out->SetupAttachment(RootComponent);
	};

	UDirectionalLightComponent* Sun = nullptr;
	Add(Sun);
	Sun->SetMobility(EComponentMobility::Movable);
	Sun->SetIntensity(12.2f);
	Sun->bUseTemperature = true;
	Sun->Temperature = 5450.f;
	Sun->bAtmosphereSunLight = true;
	Sun->LightSourceAngle = 0.75f;
	Sun->IndirectLightingIntensity = 1.25f;
	Sun->DynamicShadowCascades = 3;
	Sun->CascadeDistributionExponent = 2.4f;
	Sun->DynamicShadowDistanceMovableLight = 32000.f;
	Sun->ContactShadowLength = 0.14f; Sun->LightSourceAngle = 2.8f;
	Sun->RegisterComponent();
	SunLight = Sun;

	USkyAtmosphereComponent* Air = nullptr;
	Add(Air);
	Air->RayleighScattering = FLinearColor(0.105f, 0.335f, 0.960f, 1.f);
	Air->RayleighScatteringScale = 0.046f;
	Air->MieScatteringScale = 0.0016f;
	Air->MieAnisotropy = 0.78f;
	Air->MultiScatteringFactor = 1.18f;
	Air->AerialPespectiveViewDistanceScale = 0.38f;
	Air->RegisterComponent();
	SkyAtmo = Air;

	// Real UE 5.9 Volumetric Clouds + SkyAtmosphere (crisp sunlit clouds & golden-hour horizon, zero blurry skybox!)
	UVolumetricCloudComponent* Clouds = nullptr;
	Add(Clouds);
	Clouds->SetLayerBottomAltitude(2.6f);
	Clouds->SetLayerHeight(5.4f);
	Clouds->SetTracingStartMaxDistance(350.f);
	Clouds->SetTracingMaxDistance(60.f);
	Clouds->bUsePerSampleAtmosphericLightTransmittance = true;
	if (UMaterialInterface* CloudMat = LoadObject<UMaterialInterface>(
		nullptr, TEXT("/Engine/EngineSky/VolumetricClouds/m_SimpleVolumetricCloud_Inst.m_SimpleVolumetricCloud_Inst"), nullptr, LOAD_NoWarn | LOAD_Quiet))
	{
		Clouds->SetMaterial(CloudMat);
	}
	Clouds->RegisterComponent();
	CloudComp = Clouds;

	// Fallback SkyDome kept hidden while real SkyAtmosphere + VolumetricCloud renders the sky
	SkyDome = AddShape(TEXT("Sphere"), TEXT("M_SkyDome"), FVector(0, 0, 0), FVector(12000.0));
	SkyDome->SetMobility(EComponentMobility::Movable);
	SkyDome->SetCastShadow(false);
	SkyDome->bReceivesDecals = false;
	SkyDome->SetVisibility(false);
	SkyDome->SetHiddenInGame(true);

	USkyLightComponent* Sky = nullptr;
	Add(Sky);
	Sky->SetMobility(EComponentMobility::Movable);
	Sky->bRealTimeCapture = false;
	Sky->SetIntensity(1.02f);
	Sky->IndirectLightingIntensity = 0.88f;
	Sky->bLowerHemisphereIsBlack = false;
	Sky->LowerHemisphereColor = FLinearColor(0.14f, 0.16f, 0.11f, 1.f);
	Sky->RegisterComponent();
	SkyLight = Sky;

	UExponentialHeightFogComponent* Fog = nullptr;
	Add(Fog);
	Fog->FogDensity = 0.00036f;
	Fog->FogHeightFalloff = 0.16f;
	Fog->StartDistance = 18000.f;
	Fog->FogMaxOpacity = 0.18f;
	Fog->FogInscatteringLuminance = FLinearColor(0.48f, 0.72f, 0.98f, 1.f);
	Fog->DirectionalInscatteringExponent = 4.0f;
	Fog->DirectionalInscatteringStartDistance = 18000.f;
	Fog->DirectionalInscatteringLuminance = FLinearColor(0.95f, 0.70f, 0.42f, 1.f);
	Fog->RegisterComponent();
	HeightFog = Fog;

	UPostProcessComponent* Look = nullptr;
	Add(Look);
	Look->bUnbound = true;
	Look->Settings.bOverride_AutoExposureMethod = true;
	Look->Settings.AutoExposureMethod = EAutoExposureMethod::AEM_Histogram;
	Look->Settings.bOverride_AutoExposureBias = true;
	Look->Settings.AutoExposureBias = 0.16f;
	Look->Settings.bOverride_AutoExposureMinBrightness = true;
	Look->Settings.AutoExposureMinBrightness = 0.28f;
	Look->Settings.bOverride_AutoExposureMaxBrightness = true;
	Look->Settings.AutoExposureMaxBrightness = 2.4f;
	Look->Settings.bOverride_AutoExposureSpeedUp = true;
	Look->Settings.AutoExposureSpeedUp = 2.0f;
	Look->Settings.bOverride_AutoExposureSpeedDown = true;
	Look->Settings.AutoExposureSpeedDown = 2.0f;
	Look->Settings.bOverride_ColorSaturation = true;
	Look->Settings.ColorSaturation = FVector4(1.18f, 1.18f, 1.18f, 1.f);
	Look->Settings.bOverride_ColorContrast = true;
	Look->Settings.ColorContrast = FVector4(1.09f, 1.09f, 1.09f, 1.f);
	Look->Settings.bOverride_ColorGain = true;
	Look->Settings.ColorGain = FVector4(1.02f, 1.00f, 0.96f, 1.f);
	Look->Settings.bOverride_FilmSlope = true;
	Look->Settings.FilmSlope = 0.90f;
	Look->Settings.bOverride_FilmToe = true;
	Look->Settings.FilmToe = 0.36f;
	Look->Settings.bOverride_FilmShoulder = true;
	Look->Settings.FilmShoulder = 0.24f;
	Look->Settings.bOverride_BloomIntensity = true;
	Look->Settings.BloomIntensity = 0.06f;
	Look->Settings.bOverride_BloomThreshold = true;
	Look->Settings.BloomThreshold = 2.4f;
	Look->Settings.bOverride_ScreenSpaceReflectionIntensity = true;
	Look->Settings.ScreenSpaceReflectionIntensity = 100.f;
	Look->Settings.bOverride_ScreenSpaceReflectionQuality = true;
	Look->Settings.ScreenSpaceReflectionQuality = 100.f;
	Look->Settings.bOverride_ScreenSpaceReflectionMaxRoughness = true;
	Look->Settings.ScreenSpaceReflectionMaxRoughness = 0.35f;
	Look->Settings.bOverride_AmbientOcclusionIntensity = true;
	Look->Settings.AmbientOcclusionIntensity = 0.90f;
	Look->Settings.bOverride_AmbientOcclusionRadius = true;
	Look->Settings.AmbientOcclusionRadius = 125.f;
	Look->Settings.bOverride_MotionBlurAmount = true;
	Look->Settings.MotionBlurAmount = 0.06f;
	Look->Settings.bOverride_VignetteIntensity = true;
	Look->Settings.VignetteIntensity = 0.06f;
	Look->RegisterComponent();
	PostProcess = Look;

	Ball = AddShape(TEXT("Sphere"), TEXT("M_GolfBall"), FVector(0, 0, -100000), FVector(0.048));
	Ball->SetMobility(EComponentMobility::Movable);
	BombBallBacking = AddShape(TEXT("Sphere"), TEXT("M_DarkTimber"), FVector(0, 0, -100000), FVector(0.01));
	BombBallBacking->SetMobility(EComponentMobility::Movable);
	BombBallBacking->SetCastShadow(false);
	BombBallBacking->SetVisibility(false);
	TeePeg = AddShape(TEXT("Cylinder"), TEXT("M_Timber"), FVector(0, 0, -100000), FVector(0.011, 0.011, 0.068));
	TeePeg->SetMobility(EComponentMobility::Movable);
	FParse::Value(FCommandLine::Get(), TEXT("HqView="), ViewMode);
	Water = AddShape(TEXT("Plane"), TEXT("M_Water"), FVector(0, 0, -100000), FVector(6000, 6000, 1));
	Water->SetMobility(EComponentMobility::Movable);
	Water->SetCastShadow(false);
	if (UMaterialInterface* WaterBase = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Water.M_Water")))
	{
		WaterMat = UMaterialInstanceDynamic::Create(WaterBase, this);
		Water->SetMaterial(0, WaterMat);
	}

	Camera = GetWorld()->SpawnActor<ACameraActor>();
	Camera->GetCameraComponent()->SetConstraintAspectRatio(false);
	// FieldOfView is a horizontal angle. UE5 defaults to MaintainYFOV, which rebuilds the
	// vertical angle from the camera's AspectRatio (16:9) instead of the real viewport.
	// Keep the horizontal angle as the horizontal angle at every window shape.
	Camera->GetCameraComponent()->bOverrideAspectRatioAxisConstraint = true;
	Camera->GetCameraComponent()->SetAspectRatioAxisConstraint(AspectRatio_MaintainXFOV);
	if (APlayerController* Player = GetWorld()->GetFirstPlayerController()) { Player->SetViewTarget(this); Player->bShowMouseCursor = true; }

	Status = TEXT("Swingworld");
	if (FParse::Param(FCommandLine::Get(), TEXT("HqShotSplash")) && FParse::Value(FCommandLine::Get(), TEXT("HqShot="), ShotFile))
	{
		bShotSplash = true;
		ShotDue = FPlatformTime::Seconds() + 2.0;
		ShotFrames = 0;
	}
	ShowSplash();
	if (!FParse::Param(FCommandLine::Get(), TEXT("HqNoWeb"))) MountWebBrowser();
	if (!bShotSplash && FParse::Param(FCommandLine::Get(), TEXT("HqShotMenu")) && FParse::Value(FCommandLine::Get(), TEXT("HqShot="), ShotFile))
	{
		bShotMenu = true;
		ShotDue = FPlatformTime::Seconds() + 7.5;
		ShotFrames = 0;
	}
	Connect();
}

void AHqWorld::EndPlay(const EEndPlayReason::Type Reason)
{
	CancelVoxelScene();
	if (TraceGcStart.IsValid()) FCoreUObjectDelegates::GetPreGarbageCollectDelegate().Remove(TraceGcStart);
	if (TraceGcEnd.IsValid()) FCoreUObjectDelegates::GetPostGarbageCollect().Remove(TraceGcEnd);
	if (WebOverlay.IsValid() && GEngine && GEngine->GameViewport)
	{
		GEngine->GameViewport->RemoveViewportWidgetContent(WebOverlay.ToSharedRef());
	}
	DismissSplash();
	WebOverlay.Reset();
	WebBrowser.Reset();
	bWebUiActive = false;
	if (Socket.IsValid())
	{
		Socket->OnConnected().Clear();
		Socket->OnConnectionError().Clear();
		Socket->OnClosed().Clear();
		Socket->OnMessage().Clear();
		Socket->Close();
		Socket.Reset();
	}
	Super::EndPlay(Reason);
}

// ---------------------------------------------------------------------------
// The line to the game
// ---------------------------------------------------------------------------

void AHqWorld::Connect()
{
	const FString Url = FString::Printf(TEXT("ws://127.0.0.1:%d/hq/link?role=view"), Port);
	Socket = FModuleManager::LoadModuleChecked<FWebSocketsModule>(TEXT("WebSockets")).CreateWebSocket(Url, TEXT("ws"));
	TWeakObjectPtr<AHqWorld> Me(this);
	Socket->OnConnected().AddLambda([Me]()
	{
		if (Me.IsValid()) UE_LOG(LogHq, Display, TEXT("Connected to Swingworld"));
	});
	Socket->OnConnectionError().AddLambda([Me](const FString& Why)
	{
		UE_LOG(LogHq, Warning, TEXT("No connection: %s"), *Why);
		if (Me.IsValid()) Me->RetryAt = FPlatformTime::Seconds() + 1.0;
	});
	Socket->OnClosed().AddLambda([Me](int32, const FString&, bool)
	{
		if (Me.IsValid()) Me->RetryAt = FPlatformTime::Seconds() + 1.0;
	});
	Socket->OnMessage().AddLambda([Me](const FString& Text)
	{
		if (Me.IsValid()) Me->Hear(Text);
	});
	Socket->Connect();
}

void AHqWorld::Send(const FString& Text)
{
	if (Socket.IsValid() && Socket->IsConnected()) Socket->Send(Text);
}

void AHqWorld::Hear(const FString& Text)
{
	TSharedPtr<FJsonObject> O;
	const TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Text);
	if (!FJsonSerializer::Deserialize(Reader, O) || !O.IsValid()) return;
	const double Now = FPlatformTime::Seconds();
	if (bWebUiActive && !bMacWebTransparent)
	{
		double WidthPts = 0.0, Zoom = 1.0;
		bMacWebTransparent = HqConfigureMacWebView(&WidthPts, &Zoom);
		if (bMacWebTransparent) UE_LOG(LogHq, Display, TEXT("Configured macOS WKWebView (widthPts=%.0f, pageZoom=%.3f)"), WidthPts, Zoom);
	}
	AloneSince = Now;
	const FString Type = O->GetStringField(TEXT("type"));
	if (Type == TEXT("quit"))
	{
		UKismetSystemLibrary::QuitGame(this, nullptr, EQuitPreference::Quit, false);
	}
	else if (Type == TEXT("fullscreen"))
	{
#if PLATFORM_MAC
		if (HqToggleMacFullscreen())
		{
			LastWebViewportSize = FIntPoint::ZeroValue;
			HqSetMacUpperOverlayVisibility(bSplashActive, bSplashActive ? 1.0f : 0.0f);
			UE_LOG(LogHq, Display, TEXT("Toggled macOS native fullscreen"));
		}
#else
		if (GEngine && GEngine->GameViewport && GEngine->GameViewport->GetWindow().IsValid())
		{
			TSharedPtr<SWindow> Win = GEngine->GameViewport->GetWindow();
			const EWindowMode::Type NextMode = Win->GetWindowMode() == EWindowMode::Windowed ? EWindowMode::WindowedFullscreen : EWindowMode::Windowed;
			Win->SetWindowMode(NextMode);
		}
#endif
	}
	else if (Type == TEXT("clear"))
	{
		CancelVoxelScene();
		ArcadeLandmarks.Reset();
		ClearHole();
		FlyoverFade = 0.f;
		bPinMark = false;
		bAimMark = false;
	}
	else if (FParse::Param(FCommandLine::Get(), TEXT("HqClean")) && Type == TEXT("perf"))
	{
		// Capture tooling: {"type":"perf","cmd":"..."} runs a console command; cmd "stats" logs draw cost.
		const FString Cmd = O->GetStringField(TEXT("cmd"));
		if (Cmd.StartsWith(TEXT("shadowgroup ")))
		{
			// "shadowgroup <pmc|ism|static|skel|other> <0|1>": toggle shadow casting for one component group (lawn-mark diagnosis).
			TArray<FString> Parts; Cmd.ParseIntoArray(Parts, TEXT(" "), true);
			const FString Group = Parts.IsValidIndex(1) ? Parts[1] : TEXT("");
			const bool bOn = Parts.IsValidIndex(2) && Parts[2] == TEXT("1");
			int32 Changed = 0;
			for (TObjectIterator<UPrimitiveComponent> It; It; ++It)
			{
				UPrimitiveComponent* C = *It;
				if (!C || C->GetWorld() != GetWorld() || !C->IsRegistered()) continue;
				FString G = TEXT("other");
				if (C->IsA<UProceduralMeshComponent>()) G = TEXT("pmc");
				else if (C->IsA<UInstancedStaticMeshComponent>()) G = TEXT("ism");
				else if (C->IsA<USkeletalMeshComponent>()) G = TEXT("skel");
				else if (C->IsA<UStaticMeshComponent>()) G = TEXT("static");
				if (G != Group) continue;
				C->SetCastShadow(bOn);
				Changed++;
			}
			UE_LOG(LogHq, Display, TEXT("PERF_SHADOWGROUP %s on=%d changed=%d"), *Group, bOn ? 1 : 0, Changed);
		}
		else if (Cmd == TEXT("stats"))
		{
			int32 Prim = 0, Visible = 0, ShadowCasters = 0, Sections = 0, Tris = 0, Instances = 0, Isms = 0;
			for (TObjectIterator<UPrimitiveComponent> It; It; ++It)
			{
				UPrimitiveComponent* C = *It;
				if (!C || C->GetWorld() != GetWorld() || !C->IsRegistered()) continue;
				Prim++;
				if (!C->IsVisible()) continue;
				Visible++;
				if (C->CastShadow) ShadowCasters++;
				if (UProceduralMeshComponent* PM = Cast<UProceduralMeshComponent>(C))
				{
					for (int32 S = 0; S < PM->GetNumSections(); S++)
					{
						FProcMeshSection* Sec = PM->GetProcMeshSection(S);
						if (!Sec || !Sec->bSectionVisible) continue;
						Sections++;
						Tris += Sec->ProcIndexBuffer.Num() / 3;
					}
				}
				if (UInstancedStaticMeshComponent* ISM = Cast<UInstancedStaticMeshComponent>(C))
				{
					Isms++;
					Instances += ISM->GetInstanceCount();
				}
			}
			UE_LOG(LogHq, Display, TEXT("PERF_STATS prims=%d visible=%d shadowCasters=%d sections=%d chunkTris=%d ism=%d instances=%d holeParts=%d Game=%.2fms Render=%.2fms GPU=%.2fms"),
				Prim, Visible, ShadowCasters, Sections, Tris, Isms, Instances, HoleParts.Num(),
				FPlatformTime::ToMilliseconds(GGameThreadTime), FPlatformTime::ToMilliseconds(GRenderThreadTime), FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()));
		}
		else if (!Cmd.IsEmpty() && GEngine)
		{
			GEngine->Exec(GetWorld(), *Cmd);
			UE_LOG(LogHq, Display, TEXT("PERF_CMD %s"), *Cmd);
		}
	}
	else if (Type == TEXT("capture"))
	{
		// Capture tooling: {"type":"capture","file":"/abs/path.png"} saves the current frame (no UI when -HqClean).
		const FString File = O->GetStringField(TEXT("file"));
		if (!File.IsEmpty())
		{
			FScreenshotRequest::RequestScreenshot(File, !FParse::Param(FCommandLine::Get(), TEXT("HqClean")), false);
			UE_LOG(LogHq, Display, TEXT("Capture requested: %s"), *File);
			// Capture tooling: real fps since the previous capture (frame cap should be off).
			const double CapFps = FpsTime > 0.0 ? (double)FpsFrames / FpsTime : 0.0;
			static IConsoleVariable* MaxFpsCVar = IConsoleManager::Get().FindConsoleVariable(TEXT("t.MaxFPS"));
			static IConsoleVariable* VSyncCVar = IConsoleManager::Get().FindConsoleVariable(TEXT("r.VSync"));
			UE_LOG(LogHq, Display, TEXT("CAPTURE_FPS: %.1f over %d frames file=%s tMaxFPS=%.0f vsync=%d Game=%.2fms Render=%.2fms GPU=%.2fms"), CapFps, FpsFrames, *File,
				MaxFpsCVar ? MaxFpsCVar->GetFloat() : -1.f, VSyncCVar ? VSyncCVar->GetInt() : -1,
				FPlatformTime::ToMilliseconds(GGameThreadTime), FPlatformTime::ToMilliseconds(GRenderThreadTime), FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()));
			FpsTime = 0.0;
			FpsFrames = 0;
		}
	}
	else if (Type == TEXT("timescale"))
	{
		// Film tooling: {"type":"timescale","scale":0|1} freezes/resumes game time so captures never eat blast time.
		double Scale = 1.0;
		O->TryGetNumberField(TEXT("scale"), Scale);
		UGameplayStatics::SetGlobalTimeDilation(GetWorld(), FMath::Clamp((float)Scale, 0.0f, 1.0f));
		UE_LOG(LogHq, Display, TEXT("Timescale %.2f"), Scale);
	}
	else if (Type == TEXT("hole"))
	{
		FetchHole(O->GetStringField(TEXT("key")));
	}
	else if (Type == TEXT("screenshot"))
	{
		const FString File = O->GetStringField(TEXT("file"));
		if (!File.IsEmpty())
		{
			const float MedMs = GetHqMedianFrameMs(); UE_LOG(LogTemp, Display, TEXT("[HQ_FPS] hole=%s fps=%.1f frameMs=%.2f emaFps=%.1f"), *Hole.Key, 1000.f / FMath::Max(0.1f, MedMs), MedMs, 1000.f / FMath::Max(0.1f, GHqFrameMsEma));
		FScreenshotRequest::RequestScreenshot(File, false, false);
			UE_LOG(LogHq, Display, TEXT("WS Screenshot requested: %s"), *File);
		}
	}
	else if (Type == TEXT("frame"))
	{
		FHqFrame F;
		F.At = O->GetNumberField(TEXT("t"));
		F.Ball = ReadVector(O, TEXT("ball"));
		F.BallR = O->GetNumberField(TEXT("ballR")) * 100.0;
		F.bFlying = O->GetBoolField(TEXT("flying"));
		F.Cam = ReadVector(O, TEXT("cam"));
		F.Look = ReadVector(O, TEXT("look"));
		F.Fov = (float)O->GetNumberField(TEXT("fov"));
		double FadeValue = 0.0;
		if (O->TryGetNumberField(TEXT("fade"), FadeValue) && FMath::IsFinite(FadeValue))
			F.Fade = (float)FMath::Clamp(FadeValue, 0.0, 1.0);
		{
			bool bFly = false;
			if (O->TryGetBoolField(TEXT("flyover"), bFly)) bFlyoverActive = bFly;
			else bFlyoverActive = false;
		}
		Title = O->GetStringField(TEXT("title"));
		Info = O->GetStringField(TEXT("info"));
		Shot = O->GetStringField(TEXT("shot"));
		Callout = O->GetStringField(TEXT("callout"));
		ToPin = (float)O->GetNumberField(TEXT("toPin"));
		const TArray<TSharedPtr<FJsonValue>>* BallArr = nullptr;
		if (O->TryGetArrayField(TEXT("ball"), BallArr) && BallArr->Num() >= 3)
		{
			BallWorldXZ = FVector2D((float)(*BallArr)[0]->AsNumber(), (float)(*BallArr)[2]->AsNumber());
		}
		const TArray<TSharedPtr<FJsonValue>>* WindArr = nullptr;
		if (O->TryGetArrayField(TEXT("wind"), WindArr) && WindArr->Num() >= 2)
		{
			WindDirRad = (float)(*WindArr)[0]->AsNumber();
			WindSpeedMs = (float)(*WindArr)[1]->AsNumber();
		}
		FString LangStr;
		if (O->TryGetStringField(TEXT("lang"), LangStr)) bEnglish = LangStr.Equals(TEXT("en"), ESearchCase::IgnoreCase);
		O->TryGetStringField(TEXT("course"), CourseName);
		O->TryGetStringField(TEXT("player"), PlayerName);
		O->TryGetStringField(TEXT("season"), SeasonName);
		O->TryGetStringField(TEXT("lie"), LieName);
		O->TryGetStringField(TEXT("club"), ClubName);
		double NumTmp = 0.0;
		if (O->TryGetNumberField(TEXT("holeNum"), NumTmp)) HoleNum = (int32)NumTmp;
		if (O->TryGetNumberField(TEXT("par"), NumTmp)) HolePar = (int32)NumTmp;
		if (O->TryGetNumberField(TEXT("stroke"), NumTmp)) StrokeNum = (int32)NumTmp;
		if (O->TryGetNumberField(TEXT("toPar"), NumTmp)) ToPar = (int32)NumTmp;
		if (O->TryGetNumberField(TEXT("playsLike"), NumTmp)) PlaysLike = (float)NumTmp;
		if (O->TryGetNumberField(TEXT("elevM"), NumTmp)) ElevM = (float)NumTmp;
		if (O->TryGetNumberField(TEXT("aimHeading"), NumTmp)) AimHeading = (float)NumTmp;
		if (O->TryGetNumberField(TEXT("aimOffsetDeg"), NumTmp)) AimOffsetDeg = (float)NumTmp;
		bool BoolTmp = false;
		if (O->TryGetBoolField(TEXT("putting"), BoolTmp)) bPutting = BoolTmp;
		if (O->TryGetBoolField(TEXT("greenGrid"), BoolTmp)) bGreenGrid = BoolTmp;
		if (O->TryGetNumberField(TEXT("puttAimOffsetM"), NumTmp)) { bHasPuttAim = true; PuttAimOffsetM = (float)NumTmp; }
		else bHasPuttAim = false;

		const TSharedPtr<FJsonObject>* TelObj = nullptr;
		if (O->TryGetObjectField(TEXT("tel"), TelObj) && TelObj && TelObj->IsValid())
		{
			Telemetry.bValid = true;
			Telemetry.Carry = (float)(*TelObj)->GetNumberField(TEXT("carry"));
			Telemetry.Total = (float)(*TelObj)->GetNumberField(TEXT("total"));
			Telemetry.BallSpd = (float)(*TelObj)->GetNumberField(TEXT("ballSpd"));
			Telemetry.Launch = (float)(*TelObj)->GetNumberField(TEXT("launch"));
			Telemetry.Spin = (int32)(*TelObj)->GetNumberField(TEXT("spin"));
			Telemetry.Peak = (float)(*TelObj)->GetNumberField(TEXT("peak"));
			Telemetry.Offline = (float)(*TelObj)->GetNumberField(TEXT("offline"));
		}
		else
		{
			Telemetry.bValid = false;
		}

		const TArray<TSharedPtr<FJsonValue>>* HudArr = nullptr;
		HudPanels.Reset();
		bHasHudPanels = O->TryGetArrayField(TEXT("hudPanels"), HudArr) && HudArr != nullptr;
		if (bHasHudPanels)
		{
			for (const TSharedPtr<FJsonValue>& V : *HudArr)
			{
				const TArray<TSharedPtr<FJsonValue>>* R = nullptr;
				if (V.IsValid() && V->TryGetArray(R) && R && R->Num() == 4)
				{
					HudPanels.Add(FVector4((*R)[0]->AsNumber(), (*R)[1]->AsNumber(), (*R)[2]->AsNumber(), (*R)[3]->AsNumber()));
				}
			}
		}

		// world-locked markers (pin card, click-to-aim landing point), drawn by the HUD
		bPinMark = false;
		bAimMark = false;
		const TSharedPtr<FJsonObject>* MarksObj = nullptr;
		if (O->TryGetObjectField(TEXT("markers"), MarksObj) && MarksObj && MarksObj->IsValid())
		{
			auto ReadMark = [](const TSharedPtr<FJsonObject>& M, FVector& At) -> bool
			{
				double X = 0.0, Y = 0.0, Z = 0.0;
				if (!M->TryGetNumberField(TEXT("x"), X) || !M->TryGetNumberField(TEXT("y"), Y) || !M->TryGetNumberField(TEXT("z"), Z)) return false;
				At = Hq::ToUnreal(X, Y, Z);
				return true;
			};
			const TSharedPtr<FJsonObject>* PinObj = nullptr;
			if ((*MarksObj)->TryGetObjectField(TEXT("pin"), PinObj) && PinObj && PinObj->IsValid() && ReadMark(*PinObj, PinMarkAt))
			{
				double BaseY = 0.0;
				(*PinObj)->TryGetNumberField(TEXT("baseY"), BaseY);
				double GX = 0.0, GZ = 0.0;
				(*PinObj)->TryGetNumberField(TEXT("x"), GX);
				(*PinObj)->TryGetNumberField(TEXT("z"), GZ);
				PinMarkBase = Hq::ToUnreal(GX, BaseY, GZ);
				(*PinObj)->TryGetStringField(TEXT("distText"), PinMarkDist);
				(*PinObj)->TryGetStringField(TEXT("elevText"), PinMarkElev);
				double Dir = 0.0;
				(*PinObj)->TryGetNumberField(TEXT("elevDir"), Dir);
				PinMarkElevDir = (int32)Dir;
				bPinMark = true;
			}
			const TSharedPtr<FJsonObject>* AimObj = nullptr;
			if ((*MarksObj)->TryGetObjectField(TEXT("aim"), AimObj) && AimObj && AimObj->IsValid() && ReadMark(*AimObj, AimMarkAt))
			{
				(*AimObj)->TryGetStringField(TEXT("distText"), AimMarkDist);
				(*AimObj)->TryGetStringField(TEXT("elevText"), AimMarkElev);
				AimMarkRemain.Empty();
				(*AimObj)->TryGetStringField(TEXT("remainText"), AimMarkRemain);
				double Dir = 0.0, Age = 0.0;
				(*AimObj)->TryGetNumberField(TEXT("elevDir"), Dir);
				(*AimObj)->TryGetNumberField(TEXT("age"), Age);
				AimMarkElevDir = (int32)Dir;
				AimMarkAge = Age;
				AimMarkRecvAt = FPlatformTime::Seconds();
				bAimMark = true;
			}
		}

		const TSharedPtr<FJsonObject>* CardObj = nullptr;
		if (O->TryGetObjectField(TEXT("card"), CardObj) && CardObj && CardObj->IsValid())
		{
			Scorecard.Pars.Reset();
			Scorecard.Scores.Reset();
			const TArray<TSharedPtr<FJsonValue>>* ParsArr = nullptr;
			if ((*CardObj)->TryGetArrayField(TEXT("pars"), ParsArr))
			{
				for (const auto& V : *ParsArr) Scorecard.Pars.Add((int32)V->AsNumber());
			}
			const TArray<TSharedPtr<FJsonValue>>* ScoresArr = nullptr;
			if ((*CardObj)->TryGetArrayField(TEXT("scores"), ScoresArr))
			{
				for (const auto& V : *ScoresArr) Scorecard.Scores.Add((int32)V->AsNumber());
			}
			Scorecard.HoleIdx = (int32)(*CardObj)->GetNumberField(TEXT("holeIdx"));
			Scorecard.TotalStrokes = (int32)(*CardObj)->GetNumberField(TEXT("totalStrokes"));
			Scorecard.ToPar = (int32)(*CardObj)->GetNumberField(TEXT("toPar"));
		}
		// The two clocks: the offset follows slowly, and jumps when they have come far apart (a pause)
		const double Offset = F.At - Now;
		if (!bClockSet || FMath::Abs(Offset - ClockOffset) > 0.25)
		{
			ClockOffset = Offset;
			bClockSet = true;
			Frames.Reset();
		}
		else ClockOffset += (Offset - ClockOffset) * 0.04;
		if (F.bFlying || bFlyoverActive)
		{
			if (F.bFlying && Hole.bBlock && Hole.IsStylizedGolf()) bArrivalPlayed = true;
			if (!ArrivalTiles.IsEmpty()) EndArrival();
		}
		else if (!bArrivalPlayed && Hole.bBlock && Hole.IsStylizedGolf())
		{
			bool bEnter = false;
			if (O->TryGetBoolField(TEXT("blockArrival"),bEnter) && bEnter) BeginArrival(F);
		}
		if (F.bFlying && !bFlyoverActive && !BreakableTrees.IsEmpty() && !Frames.IsEmpty())
		{
			bool Motion=true;
			O->TryGetBoolField(TEXT("blockMotion"),Motion);
			CutTrees(Frames.Last().Ball,F.Ball,Motion);
		}
		const TSharedPtr<FJsonObject>* Impact = nullptr;
		if (Hole.bBlock && Hole.IsStylizedGolf() && O->TryGetObjectField(TEXT("blockBurst"),Impact))
			Burst((*Impact)->GetIntegerField(TEXT("id")),ReadVector(*Impact,TEXT("at")),
				(*Impact)->GetStringField(TEXT("kind")),(*Impact)->GetNumberField(TEXT("speed")));
		if (Frames.Num() == 0 || F.At > Frames.Last().At) Frames.Add(F);
		if (Frames.Num() > 30) Frames.RemoveAt(0, Frames.Num() - 30);
		const TSharedPtr<FJsonObject>* VoxelObj = nullptr;
		if (O->TryGetObjectField(TEXT("voxel"), VoxelObj) && VoxelObj && (*VoxelObj).IsValid())
		{
			VoxelEngine.ApplyFrameDelta(*VoxelObj);
		}
		const TArray<TSharedPtr<FJsonValue>>* MgPropsArr = nullptr;
		if (O->TryGetArrayField(TEXT("mgProps"), MgPropsArr) && MgPropsArr)
		{
			HqMiniGames::ApplyProps(this, *MgPropsArr);
		}
	}
}

// Keep the previous scene live. Register the incoming components in small
// batches, hidden only from the player, then switch the view atomically.
struct AHqWorld::FVoxelLoad
{
	FHqVoxelPacket Packet;
	FHqVoxelEngine Engine;
	TArray<TObjectPtr<UActorComponent>> Parts;
	TSet<TWeakObjectPtr<UPrimitiveComponent>> Hidden;
	double Deadline = 0;
	FHqVoxelSteps Steps;
	bool bReady = false;
	explicit FVoxelLoad(AHqWorld* World) : Steps(Engine.Build(World, Packet, Parts, Deadline)) {}
};

void AHqWorld::CancelVoxelScene()
{
	++VoxelRequest;
	if (!PendingVoxel) return;
	if (APlayerController* PC = GetWorld()->GetFirstPlayerController())
		PC->HiddenPrimitiveComponents.RemoveAll([&](const auto& C){ return PendingVoxel->Hidden.Contains(C); });
	// Prewarmed debris components are owned by the staged engine, not Parts.
	if (!PendingVoxel->Parts.IsEmpty()) PendingVoxel->Engine.Reset();
	for (UActorComponent* Part : PendingVoxel->Parts)
		if (IsValid(Part)) Part->DestroyComponent();
	PendingVoxel.Reset();
}

void AHqWorld::StepVoxelScene()
{
	if (!PendingVoxel) return;
	FVoxelLoad& Load = *PendingVoxel;
	if (Load.bReady)
	{
		const double T0 = FPlatformTime::Seconds();
		if (Load.Engine.IsActive()) BuildVoxelScene(Load);
		CancelVoxelScene();
		UE_LOG(LogHq, Display, TEXT("VOXEL_COMMIT ms=%.2f"), (FPlatformTime::Seconds()-T0)*1000.);
		return;
	}
	const int32 First = Load.Parts.Num();
	const double Start = FPlatformTime::Seconds();
	// Leave room for the previous world while the new instance buffers upload.
	Load.Deadline = Start + (bShownSent ? .0022 : .0035);
	const bool Done = Load.Steps.Advance();
	if (APlayerController* PC = GetWorld()->GetFirstPlayerController())
	{
		for (int32 I = First; I < Load.Parts.Num(); ++I)
			if (auto* C = Cast<UPrimitiveComponent>(Load.Parts[I]))
			{
				Load.Hidden.Add(C);
				PC->HiddenPrimitiveComponents.Add(C);
			}
	}
	Load.bReady = Done;
	const double Ms = (FPlatformTime::Seconds() - Start) * 1000.;
	if (Ms > 6. || Done) UE_LOG(LogHq, Display, TEXT("VOXEL_SLICE ms=%.2f final=%d"), Ms, int32(Done));
}

void AHqWorld::FetchHole(const FString& Key)
{
	CancelVoxelScene();
	const uint64 Serial = VoxelRequest;
	WantedKey = Key;
	const TSharedRef<IHttpRequest, ESPMode::ThreadSafe> Request = FHttpModule::Get().CreateRequest();
	Request->SetURL(FString::Printf(TEXT("http://127.0.0.1:%d/hq/hole"), Port));
	Request->SetVerb(TEXT("GET"));
	TWeakObjectPtr<AHqWorld> Me(this);
	Request->OnProcessRequestComplete().BindLambda([Me, Key, Serial](FHttpRequestPtr, FHttpResponsePtr Response, bool bOk)
	{
		if (!Me.IsValid() || Me->WantedKey != Key || Me->VoxelRequest != Serial) return;
		FString Error = TEXT("no answer");
		if (bOk && Response.IsValid() && Response->GetResponseCode() == 200 && FHqVoxelPacket::IsVoxelPacket(Response->GetContent()))
		{
			if (!Me->ArcadeLandmarks) Me->ArcadeLandmarks = FHqVoxelEngine::WarmLandmarks();
			auto Load = MakeShared<FVoxelLoad>(Me.Get());
			Async(EAsyncExecution::ThreadPool, [Load, Response, Me, Key, Serial]()
			{
				FString Reason;
				const bool Valid = Load->Packet.Read(Response->GetContent(), Reason) && Load->Packet.Key == Key;
				if (Valid) Load->Engine.Prepare(Load->Packet);
				AsyncTask(ENamedThreads::GameThread, [Load, Me, Serial, Valid, Reason]()
				{
					if (!Me.IsValid() || Me->VoxelRequest != Serial) return;
					if (Valid) Me->PendingVoxel = Load;
					else UE_LOG(LogHq, Error, TEXT("Voxel scene could not be read: %s"), *Reason);
				});
			});
			return;
		}
		FHqHole Next;
		if (bOk && Response.IsValid() && Response->GetResponseCode() == 200 && Next.Read(Response->GetContent(), Error))
		{
			if (Next.Key != Key) return; // (a newer hole has been put there: its own message is on the way)
			Me->Hole = MoveTemp(Next);
			Me->BuildHole();
		}
		else
		{
			UE_LOG(LogHq, Error, TEXT("The hole could not be read: %s"), *Error);
			Me->Status = TEXT("Hålet gick inte att läsa / The hole could not be read");
		}
	});
	Request->ProcessRequest();
}

// ---------------------------------------------------------------------------
// The hole
// ---------------------------------------------------------------------------

UStaticMeshComponent* AHqWorld::AddShape(const TCHAR* Mesh, const TCHAR* Material, const FVector& At, const FVector& Scale, const FRotator& Rot)
{
	UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(this);
	C->SetupAttachment(RootComponent);
	C->SetMobility(EComponentMobility::Static);
	C->SetStaticMesh(Asset<UStaticMesh>(FString::Printf(TEXT("/Engine/BasicShapes/%s.%s"), Mesh, Mesh)));
	if (UMaterialInterface* M = Asset<UMaterialInterface>(FString::Printf(TEXT("/Game/SW/%s.%s"), Material, Material))) C->SetMaterial(0, M);
	C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	C->SetWorldLocationAndRotation(At, Rot);
	C->SetWorldScale3D(Scale);
	C->RegisterComponent();
	return C;
}

UTexture2D* AHqWorld::SurfaceTexture(const TArray<uint8>& Rgba, int32 Res, bool bSkyTurf)
{
	UTexture2D* T = UTexture2D::CreateTransient(Res, Res, PF_B8G8R8A8);
	T->SRGB = false;
	T->Filter = TF_Bilinear;
	T->AddressX = TA_Clamp;
	T->AddressY = TA_Clamp;
	T->CompressionSettings = TC_VectorDisplacementmap;
	T->NeverStream = true;
	FTexture2DMipMap& Mip = T->GetPlatformData()->Mips[0];
	uint8* Out = static_cast<uint8*>(Mip.BulkData.Lock(LOCK_READ_WRITE));
    // Sky tees share the same mown shelf. Keep the actual tee masks for
    // gameplay and foliage, but render continuous grass between markers.
	for (int32 I = 0; I < Rgba.Num(); I += 4)
	{
		Out[I] = Rgba[I + 2];
		Out[I + 1] = Rgba[I + 1];
		Out[I + 2] = bSkyTurf ? FMath::Min(Rgba[I],Rgba[I + 3]) : Rgba[I];
        Out[I + 3] = bSkyTurf ? 255 : Rgba[I + 3];
	}
	Mip.BulkData.Unlock();
	T->UpdateResource();
	return T;
}

void AHqWorld::ShowSplash()
{
	if (!GEngine || !GEngine->GameViewport || bSplashActive) return;
	const FString DiskSplash = FPaths::ConvertRelativePathToFull(FPaths::ProjectDir() / TEXT("../public/assets/loading/hq-splash.jpg"));
	if (FPaths::FileExists(DiskSplash))
	{
		SplashTex = FImageUtils::ImportFileAsTexture2D(DiskSplash);
	}
	if (!SplashTex)
	{
		SplashTex = LoadObject<UTexture2D>(nullptr, TEXT("/Game/SW/Textures/T_Splash.T_Splash"));
	}
	SplashBrush = MakeShared<FSlateBrush>();
	if (SplashTex)
	{
		SplashBrush->SetResourceObject(SplashTex);
		SplashBrush->ImageSize = FVector2D(1920.f, 1080.f);
		SplashBrush->DrawAs = ESlateBrushDrawType::Image;
	}
	else
	{
		SplashBrush->DrawAs = ESlateBrushDrawType::Box;
		SplashBrush->TintColor = FSlateColor(FLinearColor(0.04f, 0.10f, 0.07f, 1.f));
	}

	const FSlateBrush* WhiteBrush = FCoreStyle::Get().GetBrush("WhiteBrush");
	const FLinearColor GoldAccent(0.96f, 0.79f, 0.30f, 1.f);
	const FLinearColor GlassBar(0.03f, 0.07f, 0.06f, 0.86f);

	SplashOverlay = SNew(SOverlay)
		+ SOverlay::Slot()
		.HAlign(HAlign_Fill)
		.VAlign(VAlign_Fill)
		[
			SNew(SImage)
			.Image(SplashBrush.Get())
		]
		+ SOverlay::Slot()
		.HAlign(HAlign_Fill)
		.VAlign(VAlign_Bottom)
		[
			SNew(SVerticalBox)
			+ SVerticalBox::Slot()
			.AutoHeight()
			[
				SNew(SBox)
				.HeightOverride(3.f)
				[
					SNew(SBorder)
					.BorderImage(WhiteBrush)
					.BorderBackgroundColor(GoldAccent)
				]
			]
			+ SVerticalBox::Slot()
			.AutoHeight()
			[
				SNew(SBorder)
				.BorderImage(WhiteBrush)
				.BorderBackgroundColor(GlassBar)
				.Padding(FMargin(56.f, 22.f, 56.f, 26.f))
				[
					SNew(SVerticalBox)
					+ SVerticalBox::Slot()
					.AutoHeight()
					.Padding(FMargin(0.f, 0.f, 0.f, 14.f))
					[
						SNew(SHorizontalBox)
						+ SHorizontalBox::Slot()
						.AutoWidth()
						.VAlign(VAlign_Center)
						[
							SNew(STextBlock)
							.Text(FText::FromString(TEXT("SWINGWORLD")))
							.Font(FCoreStyle::GetDefaultFontStyle("Bold", 36))
							.ColorAndOpacity(FLinearColor(0.99f, 0.98f, 0.95f, 1.f))
						]
						+ SHorizontalBox::Slot()
						.FillWidth(1.f)
						.VAlign(VAlign_Center)
						.Padding(FMargin(18.f, 0.f, 0.f, 0.f))
						[
							SNew(STextBlock)
							.Text(FText::FromString(TEXT("Golf Simulator")))
							.Font(FCoreStyle::GetDefaultFontStyle("Regular", 16))
							.ColorAndOpacity(FLinearColor(0.76f, 0.84f, 0.78f, 0.85f))
						]
						+ SHorizontalBox::Slot()
						.AutoWidth()
						.VAlign(VAlign_Center)
						[
							SAssignNew(SplashStatusText, STextBlock)
							.Text(FText::FromString(TEXT("Startar Swingworld...")))
							.Font(FCoreStyle::GetDefaultFontStyle("Regular", 17))
							.ColorAndOpacity(FLinearColor(0.95f, 0.96f, 0.94f, 0.94f))
						]
					]
					+ SVerticalBox::Slot()
					.AutoHeight()
					.HAlign(HAlign_Fill)
					[
						SNew(SBox)
						.HeightOverride(6.f)
						[
							SAssignNew(SplashProgressBar, SProgressBar)
							.Percent(0.24f)
							.FillColorAndOpacity(GoldAccent)
						]
					]
				]
			]
		];

	GEngine->GameViewport->AddViewportWidgetContent(SplashOverlay.ToSharedRef(), 200);
	bSplashActive = true;
	HqSetMacUpperOverlayVisibility(true, 1.0f);
	SplashStartAt = FPlatformTime::Seconds();
	SplashFadeStartAt = 0.0;
	UE_LOG(LogHq, Display, TEXT("Showing Swingworld HQ splash screen (texture=%s)"), SplashTex ? TEXT("hq-splash.jpg") : TEXT("fallback"));
}

void AHqWorld::ApplyWebInputMode(bool bActivateWindow)
{
	if (!bWebUiActive || !WebBrowser.IsValid()) return;
	if (GEngine && GEngine->GameViewport)
	{
		GEngine->GameViewport->SetMouseCaptureMode(EMouseCaptureMode::NoCapture);
		GEngine->GameViewport->SetMouseLockMode(EMouseLockMode::DoNotLock);
		GEngine->GameViewport->SetHideCursorDuringCapture(false);
	}
	if (APlayerController* Player = GetWorld() ? GetWorld()->GetFirstPlayerController() : nullptr)
	{
		FInputModeUIOnly InputMode;
		InputMode.SetWidgetToFocus(WebBrowser);
		InputMode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
		Player->SetInputMode(InputMode);
		Player->bShowMouseCursor = true;
	}
	if (FSlateApplication::IsInitialized())
	{
		FSlateApplication::Get().ReleaseAllPointerCapture();
		FSlateApplication::Get().SetKeyboardFocus(WebBrowser);
	}
	HqFocusMacWebView(bActivateWindow);
}

void AHqWorld::DismissSplash()
{
	const bool bWasSplash = bSplashActive;
	if (SplashOverlay.IsValid() && GEngine && GEngine->GameViewport)
	{
		GEngine->GameViewport->RemoveViewportWidgetContent(SplashOverlay.ToSharedRef());
	}
	SplashOverlay.Reset();
	SplashStatusText.Reset();
	SplashProgressBar.Reset();
	SplashBrush.Reset();
	bSplashActive = false;
	HqSetMacUpperOverlayVisibility(false, 0.0f);
	if (bWasSplash && bWebUiActive)
	{
		HqLogMacViewHierarchy("AfterDismissSplash");
		ApplyWebInputMode(true);
	}
}

void AHqWorld::UpdateSplash(double Now)
{
	if (WebRetryAt > 0.0 && Now >= WebRetryAt && WebBrowser.IsValid() && !MountedWebUrl.IsEmpty())
	{
		WebRetryAt = 0.0;
		UE_LOG(LogHq, Display, TEXT("Retrying embedded Swingworld Web UI: %s"), *MountedWebUrl);
		WebBrowser->LoadURL(MountedWebUrl);
	}
	if (!bSplashActive) return;
	const double Elapsed = FMath::Max(0.0, Now - SplashStartAt);
	if (!bShotSplash && SplashFadeStartAt <= 0.0)
	{
		if ((bWebUiActive && (bWebLoaded || (WebBrowser.IsValid() && WebBrowser->IsLoaded())))
			|| (!bWebUiActive && bShown)
			|| (bWebUiActive && WebRetryAt <= 0.0 && Elapsed > 10.0))
		{
			SplashFadeStartAt = Now + (bWebUiActive ? 0.45 : 0.0);
		}
	}
	if (SplashProgressBar.IsValid())
	{
		const float Pct = (SplashFadeStartAt > 0.0) ? 1.0f : (0.18f + 0.72f * (1.f - FMath::Exp(-(float)Elapsed * 0.45f)));
		SplashProgressBar->SetPercent(Pct);
	}
	if (SplashStatusText.IsValid() && WebRetryAt <= 0.0 && SplashFadeStartAt <= 0.0)
	{
		const int32 Dots = ((int32)(Elapsed * 2.0)) % 3 + 1;
		const FString Suffix = Dots == 1 ? TEXT(".") : (Dots == 2 ? TEXT("..") : TEXT("..."));
		SplashStatusText->SetText(FText::FromString(TEXT("Startar Swingworld") + Suffix));
	}
	if (SplashFadeStartAt > 0.0 && Now >= SplashFadeStartAt)
	{
		constexpr double FadeDuration = 0.35;
		const float Alpha = FMath::Clamp(1.f - (float)((Now - SplashFadeStartAt) / FadeDuration), 0.f, 1.f);
		if (SplashOverlay.IsValid()) SplashOverlay->SetRenderOpacity(Alpha);
		HqSetMacUpperOverlayVisibility(true, Alpha);
		if (Now - SplashFadeStartAt >= FadeDuration)
		{
			DismissSplash();
			UE_LOG(LogHq, Display, TEXT("Dismissed Swingworld HQ splash screen"));
		}
	}
}

void AHqWorld::MountWebBrowser()
{
	if (!GEngine || !GEngine->GameViewport) return;
	FString WebUrl = TEXT("http://127.0.0.1:5173/?hqHost=1");
	FParse::Value(FCommandLine::Get(), TEXT("HqWebUrl="), WebUrl);
	if (WebUrl.IsEmpty()) return;
	MountedWebUrl = WebUrl;

	TWeakObjectPtr<AHqWorld> Me(this);
	SAssignNew(WebBrowser, SWebBrowser)
		.InitialURL(WebUrl)
		.ShowControls(false)
		.ShowAddressBar(false)
		.ShowErrorMessage(true)
		.ShowInitialThrobber(false)
		.SupportsTransparency(true)
		.BackgroundColor(FColor(0, 0, 0, 0))
		.BrowserFrameRate(60)
		.OnLoadCompleted_Lambda([Me]()
		{
			if (!Me.IsValid()) return;
			Me->bWebLoaded = true;
			Me->WebRetryAt = 0.0;
			Me->LastWebViewportSize = FIntPoint::ZeroValue;
			UE_LOG(LogHq, Display, TEXT("Embedded Swingworld Web UI loaded"));
			if (!Me->bShotSplash && Me->bSplashActive && Me->SplashFadeStartAt <= 0.0)
			{
				Me->SplashFadeStartAt = FPlatformTime::Seconds() + 0.45;
			}
		})
		.OnLoadError_Lambda([Me]()
		{
			if (!Me.IsValid()) return;
			UE_LOG(LogHq, Warning, TEXT("Embedded Swingworld Web UI failed to load %s - retrying"), *Me->MountedWebUrl);
			if (Me->SplashStatusText.IsValid())
			{
				Me->SplashStatusText->SetText(FText::FromString(TEXT("Ansluter till Swingworld-servern...")));
			}
			Me->WebRetryAt = FPlatformTime::Seconds() + 1.5;
		});

	WebOverlay = SNew(SBox)
		.HAlign(HAlign_Fill)
		.VAlign(VAlign_Fill)
		[
			WebBrowser.ToSharedRef()
		];

	GEngine->GameViewport->AddViewportWidgetContent(WebOverlay.ToSharedRef(), 100);
	bWebUiActive = true;

	ApplyWebInputMode(false);
	UE_LOG(LogHq, Display, TEXT("Mounted embedded Swingworld Web UI: %s"), *WebUrl);
}

void AHqWorld::ClearHole(bool bKeepArcadeBudget)
{
	bShowSkyRoutes = false;
	TreeHitTime = -1.;
	TreePrep.Reset();
	BreakableTrees.Reset();
	for (auto& Cloud : Chips) Cloud = FChipCloud{};
	EndArrival();
	bArrivalPlayed = false;
	PilotFlag = nullptr;
	if (Water && WaterMat) Water->SetMaterial(0, WaterMat);
	RestoreFlyoverViewFade();
	SetFlyoverPerf(false);
	if (!bKeepArcadeBudget) SetCourseBudget(false);
	bFlyoverActive = false;
	VoxelEngine.Reset();
	HqMiniGames::Clear();
	DynamicSignTextures.Reset();
	BlockKingdomViews = FHqBlockKingdomViews{};
	BlockValleyViews = FHqBlockValleyViews{};
	CliffCoastViews = FHqCliffCoastViews{};
	MagicGolfViews = FHqMagicGolfViews{};
	AutumnRidgeViews = FHqAutumnRidgeViews{};
	OldHeathViews = FHqOldHeathViews{};
	for (UActorComponent* Part : HoleParts)
	{
		if (Part) Part->DestroyComponent();
	}
	HoleParts.Reset();
	Ground = nullptr;
	GroundTurf = nullptr;
	LastBallContact = FLinearColor::Transparent;
	Grass = nullptr;
	Grass2 = nullptr;
	Grass3 = nullptr;
	GrassFar = nullptr;
	LieGrass.Reset();
	LieMat = nullptr;
	ForgetRoughBlades();
	TeeSignTex = nullptr;
	TeeSignMat = nullptr;
	FlagTex = nullptr;
	FlagMat = nullptr;
	BlockGroundTex = nullptr;
	BlockApronTex = nullptr;
	ResetTrail();
	Frames.Reset();
	bClockSet = false;
	bShown = false;
	ShownAt = 0.0;
	SkyRecaptureAt = 0.0;
	bSkyRecaptured = false;
	SettleFrames = 0;
	bShownSent = false;
	bWarmReveal = false;
	SandContactRadius = -1;
	GrassAt = GrassBall = GrassBallSeen = FVector(1e9, 1e9, 1e9);
	if (BombBallBacking) BombBallBacking->SetVisibility(false);
	if (Ball) Ball->SetWorldLocation(FVector(0, 0, -100000));
	if (TeePeg) TeePeg->SetWorldLocation(FVector(0, 0, -100000));
	if (Water) Water->SetWorldLocation(FVector(0, 0, -100000));
	UE_LOG(LogHq, Display, TEXT("Cleared HQ hole (returning to menu)"));
}

void AHqWorld::BuildVoxelScene(FVoxelLoad& Load)
{
	const FHqVoxelPacket& Packet = Load.Packet;
	// The sky, sun and exposure are shared across the arcade. Reusing the
	// settled capture avoids two render-thread stalls on every level change.
	const bool bWarmSky = VoxelEngine.IsActive() && bShownSent && bSkyRecaptured;
	ClearHole(bWarmSky);
	Hole = FHqHole();
	Hole.Key = Packet.Key;
	Hole.Course = TEXT("blockkaos");
	Hole.Tee = Packet.Tee;
	Hole.Pin = Packet.Target;

	if (!bWarmSky) SetCourseBudget(true);
	// A neutral shared grade keeps sunlit voxels and warm blast highlights distinct.
	if (Water) { Water->SetVisibility(false); Water->SetHiddenInGame(true); }
	if (SunLight && !bWarmSky)
	{
		SunLight->SetWorldRotation(FRotator(-31.f, 42.f, 0.f));
		SunLight->SetIntensity(9.0f);
		SunLight->bUseTemperature = true;
		SunLight->Temperature = 4650.f;
		SunLight->SetLightColor(FLinearColor(1.f, 1.f, 1.f));
		SunLight->LightSourceAngle = 2.4f;
		SunLight->DynamicShadowCascades = 2;
		SunLight->DynamicShadowDistanceMovableLight = 12000.f;
		SunLight->ContactShadowLength = 0.105f;
	}
	if (SkyDome)
	{
		if (UMaterialInterface* VoxelSkyMat = Asset<UMaterialInterface>(TEXT("/Game/SW/M_VoxelSky.M_VoxelSky")))
		{
			SkyDome->SetMaterial(0, VoxelSkyMat);
		}
		SkyDome->SetWorldLocation(Hq::ToUnreal(Packet.Tee.X, Packet.Tee.Y, Packet.Tee.Z));
		SkyDome->SetVisibility(true);
		SkyDome->SetHiddenInGame(false);
	}
	if (SkyAtmo && !bWarmSky)
	{
		SkyAtmo->RayleighScattering = FLinearColor(0.16f, 0.46f, 1.0f, 1.f);
		SkyAtmo->RayleighScatteringScale = 0.028f;
		SkyAtmo->MieScatteringScale = 0.0035f;
		SkyAtmo->SkyLuminanceFactor = FLinearColor(1.05f, 1.45f, 2.15f, 1.f);
		SkyAtmo->AerialPespectiveViewDistanceScale = 0.0f; // ZERO cyan-gray veil over lodge & pines!
		SkyAtmo->MarkRenderStateDirty();
	}
	if (SkyLight && !bWarmSky)
	{
		SkyLight->bLowerHemisphereIsBlack = true;
		SkyLight->SetIntensity(1.08f); // Rich warm-sun vs cool-shadow contrast without washing out!
		SkyLight->IndirectLightingIntensity = 0.92f;
		SkyLight->SetLightColor(FLinearColor(0.62f, 0.80f, 1.0f));
		SkyLight->LowerHemisphereColor = FLinearColor(0.14f, 0.14f, 0.10f, 1.f);
		// Capture once after the first rendered frame has settled, below.
	}
	if (HeightFog && !bWarmSky)
	{
		HeightFog->FogDensity = 0.00003f;
		HeightFog->FogHeightFalloff = 0.16f;
		HeightFog->StartDistance = 16000.f; // 150m: ONLY distant alpine peaks, lodge & pines stay razor sharp!
		HeightFog->FogMaxOpacity = 0.14f;
		HeightFog->FogInscatteringLuminance = FLinearColor(0.68f, 0.86f, 1.0f, 1.f);
		HeightFog->MarkRenderStateDirty();
	}
	if (PostProcess)
	{
		PostProcess->Settings.bOverride_AutoExposureBias = true;
		PostProcess->Settings.AutoExposureBias = Packet.Key.Contains(TEXT("act2-")) ? -1.10f : Packet.Mode == TEXT("story") ? -.88f : -.58f;
		PostProcess->Settings.bOverride_ColorSaturation = true;
		PostProcess->Settings.ColorSaturation = FVector4(1.06f, 1.06f, 1.06f, 1.f);
		PostProcess->Settings.bOverride_ColorContrast = true;
		PostProcess->Settings.ColorContrast = FVector4(1.19f, 1.19f, 1.19f, 1.f);
		PostProcess->Settings.bOverride_ColorGain = true;
		PostProcess->Settings.ColorGain = FVector4(1.f, 1.f, 1.f, 1.f);
		PostProcess->Settings.bOverride_BloomIntensity = true;
		PostProcess->Settings.BloomIntensity = Packet.Mode == TEXT("range") ? .15f : .32f;
		PostProcess->Settings.bOverride_AmbientOcclusionIntensity = true;
		PostProcess->Settings.AmbientOcclusionIntensity = 0.95f;
		PostProcess->Settings.bOverride_AmbientOcclusionRadius = true;
		PostProcess->Settings.AmbientOcclusionRadius = 135.f;
	}
	if (CloudComp)
	{
		CloudComp->SetVisibility(false);
		CloudComp->SetHiddenInGame(true);
	}
	Status.Reset();
	VoxelEngine = MoveTemp(Load.Engine);
	HoleParts = MoveTemp(Load.Parts);

	// Place ball on tee
	if (Ball) Ball->SetWorldLocation(Hq::ToUnreal(Packet.Tee));
	if (Camera)
	{
		const FVector CamFrom = VoxelEngine.GetDefaultCamPos();
		const FVector CamTo = VoxelEngine.GetDefaultCamLook();
		Camera->SetActorLocationAndRotation(CamFrom, (CamTo - CamFrom).Rotation());
	}

	const double Now = FPlatformTime::Seconds();
	bShown = true;
	ShownAt = Now;
	BuiltAt = Now;
	FpsStart = Now + 1.0;
	FpsTime = 0.0;
	FpsFrames = 0;
	GHqFrameRingCount = GHqFrameRingIdx = 0;
	// Preserve the boundary sample across a live arcade transition. Resetting
	// here silently hid the slowest game-thread frame from HQ_TIMING.
	if (!bWarmSky) LastFrameWallTime = 0;
	SkyRecaptureAt = bWarmSky ? 0.0 : -1.0;
	bSkyRecaptured = bWarmSky;
	bWarmReveal = bWarmSky;
	SkySettledFrame = 0;
	SettleFrames = 0;
	bShownSent = false;
	if (FParse::Value(FCommandLine::Get(), TEXT("HqShot="), ShotFile)) { ShotDue = Now + 3.5; ShotFrames = 0; }
	UE_LOG(LogHq, Display, TEXT("Built Blockkaos HQ Voxel scene: %s (%d voxels, %d mobs)"), *Packet.Key, Packet.Voxels.Num(), Packet.Mobs.Num());
}
// Scope the GPU budget to the loaded course. Restore after flyover overrides
// so a style switch cannot leak settings into training or other golf holes.
void AHqWorld::SetCourseBudget(bool Active)
{
	for (const auto& Entry : CourseCVarSaved)
		if (IConsoleVariable* Var = IConsoleManager::Get().FindConsoleVariable(*Entry.Key))
			Var->SetWithCurrentPriority(*Entry.Value);
	CourseCVarSaved.Reset();
	StyleBudget.Reset(0);
	if (!Active || FParse::Param(FCommandLine::Get(),TEXT("HqNativeBudget"))) return;
	const bool bChaos = Hole.Course == TEXT("blockkaos");
	if (!bChaos && !Hole.IsStylizedGolf() && !Hole.Season.Active) return;
	auto Set = [this](const TCHAR* Name, float Value)
	{
		if (IConsoleVariable* Var = IConsoleManager::Get().FindConsoleVariable(Name))
		{
			CourseCVarSaved.Emplace(FString(Name), Var->GetString());
			Var->SetWithCurrentPriority(Value);
		}
	};
	if (bChaos) StyleBudget.Reset(80);
	else if (Hole.IsStylizedGolf()) StyleBudget.Reset(Hole.bBlock ? 85 : 78);
	Set(TEXT("r.ScreenPercentage"), StyleBudget.Ceiling ? float(StyleBudget.Percentage) : (Hole.IsReferenceStand() ? 55.f : 60.f));
	Set(TEXT("r.TSR.History.ScreenPercentage"), 100.f);
	Set(TEXT("r.Shadow.Virtual.ResolutionLodBiasDirectional"), (Hole.IsReferenceStand() || Hole.IsStylizedGolf()) ? 1.5f : 1.f);
	Set(TEXT("r.SSR.Quality"), 0.f);
	if (bChaos || Hole.IsStylizedGolf())
	{
		Set(TEXT("r.VolumetricCloud"), 0.f);
		// Avoid saturating the render queue on light views. Preserve headroom
		// for traversal and the HUD without changing simulation time.
		Set(TEXT("t.MaxFPS"), (bChaos || Hole.bBlock) ? 80.f : 72.f);
		if (!Hole.bBlock && !bChaos)
		{
			Set(TEXT("r.TSR.RejectionAntiAliasingQuality"), 1.f);
			Set(TEXT("r.AmbientOcclusionLevels"), 1.f);
			Set(TEXT("gc.TimeBetweenPurgingPendingKillObjects"), 5.f);
		}
		Set(TEXT("r.Shadow.Virtual.SMRT.RayCountDirectional"), 2.f);
		Set(TEXT("r.Shadow.Virtual.SMRT.SamplesPerRayDirectional"), 2.f);
	}
	else
	{
		Set(TEXT("r.VolumetricCloud"), 0.f);
		Set(TEXT("r.TSR.ShadingRejection.Flickering"), 0.f);
		if (Hole.IsReferenceStand())
		{
			Set(TEXT("r.Nanite.MaxPixelsPerEdge"), 2.5f);
		}
		Set(TEXT("r.TSR.RejectionAntiAliasingQuality"), 1.f);
		Set(TEXT("r.AmbientOcclusionLevels"), 1.f);
		Set(TEXT("r.Shadow.Virtual.SMRT.RayCountDirectional"), 0.f);
	}
}

void AHqWorld::BuildHole()
{
	ArcadeLandmarks.Reset();
	LastBurst=0;
	TreeHitTime = -1.;
	TreePrep.Reset();
	BreakableTrees.Reset();
	for (auto& Cloud : Chips) Cloud = FChipCloud{};
	// An in-round hole switch replaces Ground without calling ClearHole.
	// Retire any falling sections first. Only a new round replays the intro.
	EndArrival();
	LastBallContact = FLinearColor::Transparent;
	SetCourseBudget(true);
	VoxelEngine.Reset();
	BlockKingdomViews = FHqBlockKingdomViews{};
	BlockValleyViews = FHqBlockValleyViews{};
	CliffCoastViews = FHqCliffCoastViews{};
	MagicGolfViews = FHqMagicGolfViews{};
	AutumnRidgeViews = FHqAutumnRidgeViews{};
	OldHeathViews = FHqOldHeathViews{};
	for (UActorComponent* Part : HoleParts)
	{
		if (Part) Part->DestroyComponent();
	}
	HoleParts.Reset();
	Ground = nullptr;
	Grass = nullptr;
	Grass2 = nullptr;
	Grass3 = nullptr;
	GrassFar = nullptr;
	LieGrass.Reset();
	LieMat = nullptr;
	ForgetRoughBlades();
	TeeSignTex = nullptr;
	TeeSignMat = nullptr;
	FlagTex = nullptr;
	FlagMat = nullptr;
	BlockGroundTex = nullptr;
	BlockApronTex = nullptr;
	ResetTrail();
	Frames.Reset();
	bClockSet = false;
	SandContactRadius = -1;
	GrassAt = GrassBall = GrassBallSeen = FVector(1e9, 1e9, 1e9);

	const bool bDino = (Hole.Course == TEXT("dino-safari"));
	const bool bPirate = (Hole.Course == TEXT("pirate-island"));
	const bool bMagic = (Hole.Course == TEXT("magic-golf"));
	const bool bBlockKingdom = (Hole.Course == TEXT("block-kingdom"));
	const bool bBlockValley = (Hole.Course == TEXT("block-valley"));
	const bool bBlockCourse = bBlockKingdom || bBlockValley || Hole.bBlock;
	// Restore the golf rig after a voxel session. Otherwise the bright voxel
	// dome, blue fill and short shadow range survive the mode change.
	if (SkyDome) { SkyDome->SetVisibility(false); SkyDome->SetHiddenInGame(true); }
	if (SkyAtmo)
	{
		SkyAtmo->RayleighScattering = FLinearColor(.105f, .335f, .960f, 1.f);
		SkyAtmo->SkyLuminanceFactor = FLinearColor::White;
		SkyAtmo->AerialPespectiveViewDistanceScale = Hole.bBlock ? .33f : .38f;
		SkyAtmo->MarkRenderStateDirty();
	}
	if (SunLight)
	{
		SunLight->DynamicShadowCascades = 3;
		SunLight->DynamicShadowDistanceMovableLight = 32000.f;
		SunLight->ContactShadowLength = .14f;
	}
	if (SkyLight)
	{
		SkyLight->bLowerHemisphereIsBlack = false;
		SkyLight->SetLightColor(FLinearColor::White);
	}
	if (PostProcess)
	{
		PostProcess->Settings.BloomIntensity = .06f;
		PostProcess->Settings.AmbientOcclusionIntensity = .90f;
		PostProcess->Settings.AmbientOcclusionRadius = 125.f;
	}
	const bool bCandy = (Hole.Course == TEXT("candy-land"));
	const bool bGiantGarden = (Hole.Course == TEXT("giant-garden"));
	const bool bHorse = (Hole.Course == TEXT("horse-golf"));
	const bool bRobot = (Hole.Course == TEXT("robot-golf"));
	const bool bSpace = (Hole.Course == TEXT("space-hop"));
	const bool bZombie = (Hole.Course == TEXT("zombie-garden"));
	const bool bCoastal = (Hole.Course == TEXT("cliff-coast")) || bPirate;
	const bool bHeath = (Hole.Course == TEXT("old-heath"));
	const bool bSoftDay = Hole.Key.Contains(TEXT("/soft/"));
	const bool bAfternoon = Hole.Key.Contains(TEXT("/afternoon/"));
	const bool bRidgeStudy = Hole.IsReferenceStand() && Hole.bSummerStudy &&
		FParse::Param(FCommandLine::Get(),TEXT("RidgeDepth"));
	// Rake light across the visible faces of the right-hand crowns.
	// Keep the tee packet, sun vector and rendered shadows in the same frame.
	const bool bRidgeKey = Hole.IsReferenceStand() && Hole.bSummerStudy &&
		FParse::Param(FCommandLine::Get(),TEXT("RidgeKey"));
	const bool bRidgeSide = bRidgeStudy && FParse::Param(FCommandLine::Get(),TEXT("RidgeSide"));
	const bool bRidgeLayers = bRidgeStudy && !FParse::Param(FCommandLine::Get(),TEXT("RidgeLightOnly"));
	FVector SunDirUnreal = Hq::Direction(Hole.Sun).GetSafeNormal();
	{
		// Bright midday sun (high 54-58 deg elevation) by default on EVERY course — zero dark full-shadow tee boxes or fairways on projector!
		const float CrossSide = (Hole.Number % 2 == 0) ? -0.58f : 0.58f;
		const float Az = Hole.TeeHeading + CrossSide;
		const float BaseMiddayDeg = bPirate ? 56.0f : (bDino ? 54.0f : (bMagic ? 58.0f : (bHeath ? 48.0f : (bCoastal ? 47.0f : 50.0f))));
		const float ElevDeg = bAfternoon ? 45.0f : (bSoftDay ? 52.0f : BaseMiddayDeg);
		const float ElevRad = FMath::DegreesToRadians(ElevDeg);
		const float CosE = FMath::Cos(ElevRad);
		const FVector3f MiddaySun(FMath::Sin(Az) * CosE, FMath::Sin(ElevRad), -FMath::Cos(Az) * CosE);
		SunDirUnreal = Hq::Direction(MiddaySun).GetSafeNormal();
	}
	if (bMagic && !bBlockCourse)
	{
		// Pass 6 R2: Sun from behind-and-lateral (26 deg off corridor, 58 deg elev) so Magic Golf H1/H4/H7 tees are 100% sunlit!
		const float ElevRadMG = FMath::DegreesToRadians(58.0f);
		const float AzMG = Hole.TeeHeading + 0.45f;
		SunDirUnreal = Hq::Direction(FVector3f(FMath::Sin(AzMG) * FMath::Cos(ElevRadMG), FMath::Sin(ElevRadMG), -FMath::Cos(AzMG) * FMath::Cos(ElevRadMG))).GetSafeNormal();
	}
	if (bBlockKingdom && !Hole.bAutumn)
	{
		// Cinematic warm cross-lighting for Block Kingdom Summer (43 deg elevation: dimensional voxel block shadows, bright sunlit tee & valley!)
		const float ElevRadBK = FMath::DegreesToRadians(43.0f);
		const float AzBK = Hole.TeeHeading + 0.88f;
		SunDirUnreal = Hq::Direction(FVector3f(FMath::Sin(AzBK) * FMath::Cos(ElevRadBK), FMath::Sin(ElevRadBK), -FMath::Cos(AzBK) * FMath::Cos(ElevRadBK))).GetSafeNormal();
	}
	{
		// Bright high midday sun (60 deg realistic / 55 deg block) across ALL courses & styles so shadows stay short and never darken tees or fairways!
		const float ElevRadMid = FMath::DegreesToRadians(bRidgeKey ? 32.f : bRidgeSide ? 23.f : bBlockCourse ? 55.0f : Hole.bSummerStudy ? 39.f : 60.0f);
		// Keep the midday elevation, but light the playing side of the tree belt.
		const float AzMid = Hole.TeeHeading + (bRidgeKey ? -1.94f : Hole.bSummerStudy ? 1.03f : Hole.IsReferenceStand() ? 2.18f : ((Hole.Number % 2 == 0) ? -0.52f : 0.52f));
		SunDirUnreal = Hq::Direction(FVector3f(FMath::Sin(AzMid) * FMath::Cos(ElevRadMid), FMath::Sin(ElevRadMid), -FMath::Cos(AzMid) * FMath::Cos(ElevRadMid))).GetSafeNormal();
	}
	const auto& Season = Hole.Season;
	const bool SeasonalDay = Season.Active && !bAfternoon && !bSoftDay && !bRidgeKey && !bRidgeSide;
	if (SeasonalDay)
	{
		const float Alt = FMath::DegreesToRadians(Season.Elevation);
		const float Az = Hole.TeeHeading + Season.Bearing;
		SunDirUnreal = Hq::Direction(FVector3f(FMath::Sin(Az)*FMath::Cos(Alt), FMath::Sin(Alt), -FMath::Cos(Az)*FMath::Cos(Alt))).GetSafeNormal();
	}
	const bool bSkyRoute = Hole.Key.StartsWith(TEXT("wind-gate/"));
	if (bSkyRoute) SunDirUnreal = FVector(-.31, -.72, .62).GetSafeNormal();
	SunLight->SetWorldRotation((-SunDirUnreal).Rotation());
	// Pass 6: Keep Hole.Sun synced with actual midday SunDirUnreal so tee-box sun-ray shadow exclusions match real sun!
	Hole.Sun = FVector3f((float)SunDirUnreal.Y, (float)SunDirUnreal.Z, (float)(-SunDirUnreal.X));
	const bool bAutumnRidge = (Hole.Course == TEXT("autumn-ridge") || Hole.Course == TEXT("parkland"));
	const bool bCliffCoast = (Hole.Course == TEXT("cliff-coast"));
	if (CloudComp)
	{
		const bool bHideVolClouds = bBlockCourse;
		CloudComp->SetVisibility(!bHideVolClouds);
		CloudComp->SetHiddenInGame(bHideVolClouds);
		if (!bHideVolClouds)
		{
			// Distinct cloud layer altitude & thickness per realistic world & season
			if (bCliffCoast)
			{
				CloudComp->SetLayerBottomAltitude(Hole.bAutumn ? 2.1f : 3.2f);
				CloudComp->SetLayerHeight(Hole.bAutumn ? 6.2f : 4.2f);
			}
			else if (bHeath)
			{
				CloudComp->SetLayerBottomAltitude(Hole.bAutumn ? 1.9f : 2.3f);
				CloudComp->SetLayerHeight(Hole.bAutumn ? 6.8f : 5.8f);
			}
			else if (bAutumnRidge)
			{
				CloudComp->SetLayerBottomAltitude(Hole.bAutumn ? 2.8f : 3.6f);
				CloudComp->SetLayerHeight(Hole.bAutumn ? 5.0f : 3.8f);
			}
			else
			{
				CloudComp->SetLayerBottomAltitude(2.6f);
				CloudComp->SetLayerHeight(5.4f);
			}
			CloudComp->MarkRenderStateDirty();
		}
	}
	if (SkyAtmo)
	{
		if (bCliffCoast)
		{
			// Legendary Coast: vivid crisp marine-blue summer sky vs dramatic golden-slate Atlantic autumn sky
			SkyAtmo->RayleighScatteringScale = Hole.bAutumn ? 0.036f : 0.044f;
			SkyAtmo->MieScatteringScale = Hole.bAutumn ? 0.0086f : 0.0038f;
			SkyAtmo->MieAnisotropy = Hole.bAutumn ? 0.88f : 0.84f;
		}
		else if (bHeath)
		{
			// Ancient Scottish Highlands: cool dramatic highland blue vs moody copper-amber autumn sky
			SkyAtmo->RayleighScatteringScale = Hole.bAutumn ? 0.028f : 0.030f;
			SkyAtmo->MieScatteringScale = Hole.bAutumn ? 0.0094f : 0.0064f;
			SkyAtmo->MieAnisotropy = Hole.bAutumn ? 0.84f : 0.78f;
		}
		else if (bAutumnRidge)
		{
			// Golden Alpine Valley: crystal-clear alpine sapphire (Summer) vs radiant Vermont golden autumn sky
			SkyAtmo->RayleighScatteringScale = Hole.bAutumn ? 0.035f : 0.040f;
			SkyAtmo->MieScatteringScale = Hole.bAutumn ? 0.0076f : 0.0030f;
			SkyAtmo->MieAnisotropy = Hole.bAutumn ? 0.86f : 0.76f;
		}
		else
		{
			SkyAtmo->RayleighScatteringScale = bCoastal ? 0.036f : 0.033f;
			SkyAtmo->MieScatteringScale = bCoastal ? 0.0058f : 0.0042f;
			SkyAtmo->MieAnisotropy = bCoastal ? 0.85f : 0.80f;
		}
		SkyAtmo->MarkRenderStateDirty();
	}
	if (HeightFog)
	{
		if (bSkyRoute)
		{
			// Keep both landing zones crisp. Layer the arch, foothills and
			// distant ridge with increasing aerial perspective beyond them.
			const bool bNatural=!Hole.bBlock && !Hole.bCartoon;
            // Hide the distant water intersection in valley mist while
            // leaving tee and landing shelves above the dense layer.
            HeightFog->FogDensity = bNatural ? .019f : .0028f;
            HeightFog->FogHeightFalloff = bNatural ? .29f : .018f;
            HeightFog->StartDistance = bNatural ? 8500.f : 21800.f;
            HeightFog->FogMaxOpacity = bNatural ? 1.f : .68f;
			HeightFog->FogInscatteringLuminance = bNatural ? FLinearColor(.56f,.71f,.88f) : FLinearColor(.35f,.63f,.96f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.f,.74f,.46f);
		}
		else if (bPirate)
		{
			// Pirate Island: crystal-clear vivid course (0-380m) + soft blue atmospheric aerial perspective on distant mountains (1.1-1.7km)
			HeightFog->FogDensity = 0.00060f;
			HeightFog->FogHeightFalloff = 0.07f;
			HeightFog->StartDistance = 38000.f;
			HeightFog->FogMaxOpacity = 0.64f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.46f, 0.68f, 0.90f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.06f, 0.88f, 0.56f, 1.f);
		}
		else if (bDino)
		{
			// Dino Safari: vivid sunlit jungle foreground (0-360m) + soft blue-grey atmospheric distance on alpine horizon
			HeightFog->FogDensity = 0.00088f;
			HeightFog->FogHeightFalloff = 0.055f;
			HeightFog->StartDistance = 18000.f;
			HeightFog->FogMaxOpacity = 0.74f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.48f, 0.66f, 0.84f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.08f, 0.84f, 0.50f, 1.f);
		}
		else if (bMagic)
		{
			// Magic Golf: crisp fairytale foreground (0-380m) + serene alpine blue aerial perspective on distant peaks
			HeightFog->FogDensity = 0.00058f;
			HeightFog->FogHeightFalloff = 0.07f;
			HeightFog->StartDistance = 38000.f;
			HeightFog->FogMaxOpacity = 0.64f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.48f, 0.64f, 0.90f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.06f, 0.82f, 0.56f, 1.f);
		}
		else if (bSpace)
		{
			// Space Hop: crisp sunlit lunar foreground + seamless bright cyan-indigo horizon blend
			HeightFog->FogDensity = 0.00056f;
			HeightFog->FogHeightFalloff = 0.065f;
			HeightFog->StartDistance = 30000.f;
			HeightFog->FogMaxOpacity = 0.72f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.46f, 0.66f, 0.94f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(0.84f, 0.94f, 1.15f, 1.f);
		}
		else if (bCandy)
		{
			// Candy Land: bright sunlit cotton-candy sky & seamless pastel horizon blend
			HeightFog->FogDensity = 0.00060f;
			HeightFog->FogHeightFalloff = 0.065f;
			HeightFog->StartDistance = 28000.f;
			HeightFog->FogMaxOpacity = 0.72f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.76f, 0.68f, 0.88f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.12f, 0.90f, 0.80f, 1.f);
		}
		else if (bRobot)
		{
			// Robot Golf: crisp bright solar-punk cyan-blue daylight horizon blend
			HeightFog->FogDensity = 0.00058f;
			HeightFog->FogHeightFalloff = 0.065f;
			HeightFog->StartDistance = 30000.f;
			HeightFog->FogMaxOpacity = 0.70f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.50f, 0.74f, 0.96f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.06f, 0.92f, 0.68f, 1.f);
		}
		else if (bGiantGarden || bHorse)
		{
			// Giant Garden & Horse Golf: bright sunlit meadow sky with seamless pastel-blue horizon blend
			HeightFog->FogDensity = 0.00058f;
			HeightFog->FogHeightFalloff = 0.065f;
			HeightFog->StartDistance = 30000.f;
			HeightFog->FogMaxOpacity = 0.70f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.54f, 0.74f, 0.94f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.08f, 0.92f, 0.66f, 1.f);
		}
		else if (bZombie)
		{
			// Zombie Garden: crisp bright sunlit autumn-garden sky with warm-lilac atmospheric horizon
			HeightFog->FogDensity = 0.00056f;
			HeightFog->FogHeightFalloff = 0.07f;
			HeightFog->StartDistance = 30000.f;
			HeightFog->FogMaxOpacity = 0.68f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.54f, 0.68f, 0.88f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.06f, 0.86f, 0.62f, 1.f);
		}
		else if (bBlockKingdom)
		{
			// Block Kingdom: crisp foreground + soft alpine valley mist layering the fine-scale voxel peaks (Ref 1!)
			HeightFog->FogDensity = Hole.bAutumn ? 0.00148f : 0.00065f; HeightFog->StartDistance = 6500.f;
			HeightFog->FogHeightFalloff = 0.095f;
			HeightFog->StartDistance = 16000.f;
			HeightFog->FogMaxOpacity = Hole.bAutumn ? 0.58f : 0.54f;
			HeightFog->FogInscatteringLuminance = Hole.bAutumn ? FLinearColor(0.74f, 0.62f, 0.48f, 1.f) : FLinearColor(0.56f, 0.74f, 0.94f, 1.f);
			HeightFog->DirectionalInscatteringLuminance = Hole.bAutumn ? FLinearColor(1.22f, 0.80f, 0.40f, 1.f) : FLinearColor(1.14f, 0.94f, 0.62f, 1.f);
		}
		else if (bBlockCourse)
		{
			if (Hole.bAutumn)
			{
				HeightFog->FogDensity = 0.00062f;
				HeightFog->FogHeightFalloff = 0.08f;
				HeightFog->StartDistance = 28000.f;
				HeightFog->FogMaxOpacity = 0.58f;
				HeightFog->FogInscatteringLuminance = FLinearColor(0.68f, 0.56f, 0.50f, 1.f);
				HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.16f, 0.78f, 0.42f, 1.f);
			}
			else
			{
				HeightFog->FogDensity = 0.00046f;
				HeightFog->FogHeightFalloff = 0.08f;
				HeightFog->StartDistance = 36000.f;
				HeightFog->FogMaxOpacity = 0.54f;
				HeightFog->FogInscatteringLuminance = FLinearColor(0.44f, 0.68f, 0.96f, 1.f);
				HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.08f, 0.92f, 0.62f, 1.f);
			}
		}
		else if (bCoastal)
		{
			// Cliff Coast: crisp sunlit foreground + rich marine aerial perspective over distant Atlantic islands
			if (Hole.bAutumn)
			{
				HeightFog->FogDensity = 0.00040f;
				HeightFog->FogHeightFalloff = 0.095f;
				HeightFog->StartDistance = 26000.f;
				HeightFog->FogMaxOpacity = 0.44f;
				HeightFog->FogInscatteringLuminance = FLinearColor(0.56f, 0.54f, 0.58f, 1.f);
				HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.20f, 0.78f, 0.38f, 1.f);
			}
			else
			{
				HeightFog->FogDensity = 0.00044f;
				HeightFog->FogHeightFalloff = 0.085f;
				HeightFog->StartDistance = 24000.f;
				HeightFog->FogMaxOpacity = 0.54f;
				HeightFog->FogInscatteringLuminance = FLinearColor(0.46f, 0.62f, 0.84f, 1.f);
				HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.04f, 0.86f, 0.56f, 1.f);
			}
		}
		else if (bHeath)
		{
			// Old Heath (Ancient Scottish Highlands): atmospheric highland purple-slate haze vs golden-copper autumn mist
			if (Hole.bAutumn)
			{
				HeightFog->FogDensity = 0.00054f;
				HeightFog->FogHeightFalloff = 0.095f;
				HeightFog->StartDistance = 20000.f;
				HeightFog->FogMaxOpacity = 0.46f;
				HeightFog->FogInscatteringLuminance = FLinearColor(0.60f, 0.48f, 0.42f, 1.f);
				HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.20f, 0.72f, 0.34f, 1.f);
			}
			else
			{
				HeightFog->FogDensity = 0.00046f;
				HeightFog->FogHeightFalloff = 0.10f;
				HeightFog->StartDistance = 22000.f;
				HeightFog->FogMaxOpacity = 0.42f;
				HeightFog->FogInscatteringLuminance = FLinearColor(0.42f, 0.48f, 0.72f, 1.f);
				HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.04f, 0.84f, 0.62f, 1.f);
			}
		}
		else
		{
			// Autumn Ridge (The Golden Valley): crisp alpine sapphire mist (Summer) vs luminous golden-blue autumn valley mist (Autumn)
			if (Hole.bAutumn)
			{
				HeightFog->FogDensity = 0.00058f;
				HeightFog->FogHeightFalloff = 0.095f;
				HeightFog->StartDistance = 19000.f;
				HeightFog->FogMaxOpacity = 0.48f;
				HeightFog->FogInscatteringLuminance = FLinearColor(0.54f, 0.50f, 0.62f, 1.f);
				HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.26f, 0.80f, 0.34f, 1.f);
			}
			else
			{
				HeightFog->FogDensity = 0.00042f;
				HeightFog->FogHeightFalloff = 0.11f;
				HeightFog->StartDistance = 24000.f;
				HeightFog->FogMaxOpacity = 0.36f;
				HeightFog->FogInscatteringLuminance = FLinearColor(0.36f, 0.54f, 0.84f, 1.f);
				HeightFog->DirectionalInscatteringLuminance = FLinearColor(1.04f, 0.86f, 0.58f, 1.f);
			}
		}
		if (Hole.IsReferenceStand())
		{
			HeightFog->StartDistance = (bRidgeLayers || Hole.bSummerStudy) ? 10600.f : 13500.f;
			HeightFog->FogDensity = (bRidgeLayers || Hole.bSummerStudy) ? .007f : 0.0026f;
			HeightFog->FogHeightFalloff = 0.046f;
			HeightFog->FogMaxOpacity = 0.62f;
			HeightFog->FogInscatteringLuminance = FLinearColor(0.46f,0.57f,0.70f,1.f);
		}
		HeightFog->MarkRenderStateDirty();
	}
	if (UMaterialParameterCollection* FoliageMpc = LoadObject<UMaterialParameterCollection>(
		nullptr, TEXT("/ProceduralVegetationEditor/SampleAssets/Materials/MaterialFunctions/MPC_GlobalFoliageActor.MPC_GlobalFoliageActor"), nullptr, LOAD_NoWarn | LOAD_Quiet))
	{
		if (Hole.bAutumn)
		{
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Season Strength"), Season.Active ? Season.Deciduous : Hole.IsReferenceStand() ? 0.68f : 0.90f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Season Brightness"), 0.96f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Season Saturation"), (Season.Active || Hole.IsReferenceStand()) ? 0.78f : 1.15f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Health"), 0.72f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Overall Color Variation"), 0.68f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Random Color Variation"), 0.78f);
		}
		else
		{
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Season Strength"), 0.0f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Season Brightness"), (Season.Active || Hole.bSummerStudy) ? 0.94f : 1.26f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Season Saturation"), (Season.Active || Hole.bSummerStudy) ? 0.81f : 1.32f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Health"), 1.0f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Overall Color Variation"), 0.48f);
			UKismetMaterialLibrary::SetScalarParameterValue(GetWorld(), FoliageMpc, TEXT("Random Color Variation"), 0.55f);
		}
		UKismetMaterialLibrary::SetVectorParameterValue(GetWorld(), FoliageMpc, TEXT("Directional Light"), FLinearColor(SunDirUnreal.X, SunDirUnreal.Y, SunDirUnreal.Z, 1.f));
	}
	// Bright, crisp midday projector lighting calibrated per world & season
	const bool bRealBenchmark = bCliffCoast || bHeath || bAutumnRidge;
	float SunBaseTemp = bAfternoon ? 5250.f : (bSoftDay ? 6000.f : (Hole.bAutumn ? 5150.f : 5800.f));
	if (!bAfternoon && !bSoftDay && bRealBenchmark)
	{
		if (bCliffCoast)       SunBaseTemp = Hole.bAutumn ? 5100.f : 5850.f;
		else if (bHeath)       SunBaseTemp = Hole.bAutumn ? 5000.f : 5600.f;
		else if (bAutumnRidge) SunBaseTemp = Hole.bAutumn ? 4900.f : 5900.f;
	}
	const float SunBaseInt = bSoftDay ? 9.8f : Hole.bSummerStudy ? 19.2f : 11.4f;
	// Preserve bright open turf but give the canopy a shaded interior.
	const float SkyBaseInt = bSoftDay ? 2.15f : (Hole.bSummerStudy ? (Hole.IsReferenceStand() ? 0.91f : 0.78f) : Hole.IsReferenceStand() ? 0.89f : 1.95f);
	SunLight->Temperature = bSkyRoute ? (Hole.bAutumn ? 4700.f : 5600.f) : SeasonalDay ? Season.Kelvin : Hole.bSummerStudy && Hole.IsReferenceStand() ? 5300.f : FMath::Max(SunBaseTemp, 5650.f);
	SunLight->SetIntensity(bRidgeKey ? 22.8f : bRidgeSide ? 18.f : SeasonalDay ? 12.08f / FMath::Sin(FMath::DegreesToRadians(Season.Elevation)) : SunBaseInt);
	// The separate summer capture profile can enable volumetric shadow maps.
	// Keep the ordinary project cvar off. Restore component defaults on hole changes.
	const bool bBrokenSky = Hole.IsReferenceStand() && Hole.bSummerStudy;
	const UDirectionalLightComponent* Defaults = GetDefault<UDirectionalLightComponent>();
	SunLight->bCastCloudShadows = bBrokenSky || Defaults->bCastCloudShadows;
	SunLight->CloudShadowExtent = bBrokenSky ? 3.0f : Defaults->CloudShadowExtent;
	SunLight->CloudShadowMapResolutionScale = bBrokenSky ? 0.5f : Defaults->CloudShadowMapResolutionScale;
	SunLight->CloudShadowRaySampleCountScale = bBrokenSky ? 0.6f : Defaults->CloudShadowRaySampleCountScale;
	SunLight->CloudShadowOnSurfaceStrength = bBrokenSky ? 0.54f : Defaults->CloudShadowOnSurfaceStrength;
	SunLight->CloudShadowOnAtmosphereStrength = bBrokenSky ? 0.24f : Defaults->CloudShadowOnAtmosphereStrength;
	SunLight->LightSourceAngle = bSkyRoute ? 3.2f : (Season.Active || Hole.bSummerStudy) ? 1.05f : bRidgeStudy ? 1.2f : bBrokenSky ? 0.83f : Hole.IsReferenceStand() ? 1.1f : 1.6f;
	SunLight->MarkRenderStateDirty();
	if (SkyLight)
	{
		SkyLight->SetIntensity(bSkyRoute ? 1.34f : SeasonalDay ? .91f : SkyBaseInt * (Hole.IsStylizedGolf() && Hole.bCartoon ? 1.30f : (Hole.IsStylizedGolf() ? 1.05f : 1.f)));
		SkyLight->IndirectLightingIntensity = Hole.IsReferenceStand() ? 0.96f : 1.28f;
		SkyLight->LowerHemisphereColor = Hole.bAutumn
			? FLinearColor(0.18f, 0.15f, 0.10f, 1.f)
			: (bCoastal ? FLinearColor(0.11f, 0.18f, 0.22f, 1.f) : FLinearColor(0.14f, 0.19f, 0.13f, 1.f));
	}
	if (PostProcess)
	{
		const float Sat = Hole.IsReferenceStand() ? 1.f : (bRealBenchmark ? 1.12f : 1.18f);
		PostProcess->Settings.AutoExposureBias = bSoftDay ? 0.16f : 0.08f;
		PostProcess->Settings.ColorSaturation = FVector4(Sat, Sat, Sat, 1.f);
		PostProcess->Settings.ColorContrast = FVector4(bRealBenchmark ? 1.08f : 1.10f, bRealBenchmark ? 1.08f : 1.10f, bRealBenchmark ? 1.08f : 1.10f, 1.f);
		PostProcess->Settings.ColorGain = (bAfternoon || (Hole.bAutumn && bRealBenchmark))
			? FVector4(1.04f, 1.00f, 0.94f, 1.f)
			: FVector4(1.01f, 1.01f, 1.00f, 1.f);
		PostProcess->Settings.FilmToe = 0.34f;
		PostProcess->Settings.FilmSlope = 0.90f;
	}
	// Default teed ball + wooden tee peg centered between tee markers until live frames take over
	{
		const FVector3f StartPos = Hole.PlayerTees.IsEmpty() ? Hole.Tee : Hole.PlayerTees[0].Pos;
		const float Bx = StartPos.X + (Hole.PlayerTees.IsEmpty() ? FMath::Sin(Hole.TeeHeading)*3.55f : 0.f);
		const float Bz = StartPos.Z - (Hole.PlayerTees.IsEmpty() ? FMath::Cos(Hole.TeeHeading)*3.55f : 0.f);
		const float By = Hole.HeightAt(Bx, Bz);
		if (TeePeg) TeePeg->SetWorldLocation(Hq::ToUnreal(Bx, By + 0.024, Bz));
		if (Ball)
		{
			Ball->SetWorldLocation(Hq::ToUnreal(Bx, By + 0.068, Bz));
			Ball->SetWorldScale3D(FVector(0.052));
		}
	}
	const float HoleMidX = Hole.MinX + Hole.Width * 0.5f;
	const float HoleMidZ = Hole.MinZ + Hole.Depth * 0.5f;
	// Render the valley far below the hazard plane. The ball still
    // recovers at its original height and waterfalls dissolve into mist.
    const bool bSkyValley=bSkyRoute && !Hole.bBlock && !Hole.bCartoon;
    Water->SetWorldLocation(Hq::ToUnreal(HoleMidX, Hole.WaterLevel-(bSkyValley ? 195.f : 0.f), HoleMidZ));
	if (Hole.IsStylizedGolf() && Hole.bCartoon)
	{
		if (auto* StoryPond = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_RidgeStoryPond.M_RidgeStoryPond"), nullptr, LOAD_NoWarn))
			Water->SetMaterial(0, StoryPond);
	}
	Water->SetWorldScale3D((bCoastal || bSkyValley) ? FVector(28000.0, 28000.0, 1.0) : FVector(6000.0, 6000.0, 1.0));
	if (WaterMat)
	{
		WaterMat->SetScalarParameterValue(TEXT("PondWind"), Season.Active ? Season.Wind : Hole.bSummerStudy ? 1.f : 0.f);
		WaterMat->SetScalarParameterValue(TEXT("Coastal"), Hole.bBlock ? 3.f : (Hole.bCartoon ? 4.f : (bCoastal ? 1.f : 0.f)));
		WaterMat->SetScalarParameterValue(TEXT("Autumn"), Hole.bAutumn ? 1.f : 0.f);
	}
	// Sensible HUD defaults from the hole packet until live frames arrive
	HoleNum = Hole.Number;
	HolePar = Hole.Par;
	if (CourseName.IsEmpty())
	{
		if (Hole.Key.Contains(TEXT("cliff-coast"))) CourseName = TEXT("Klippkusten");
		else if (Hole.Key.Contains(TEXT("old-heath"))) CourseName = bEnglish ? TEXT("Old Heath") : TEXT("Gamla Heden");
		else if (Hole.Key.Contains(TEXT("dino-safari"))) CourseName = TEXT("Dino Safari");
		else if (Hole.Key.Contains(TEXT("pirate-island"))) CourseName = bEnglish ? TEXT("Pirate Island") : TEXT("Piratön");
		else if (Hole.Key.Contains(TEXT("magic-golf"))) CourseName = bEnglish ? TEXT("Magic Golf") : TEXT("Magisk Golf");
		else CourseName = bEnglish ? TEXT("Autumn Ridge") : TEXT("Höstparken");
	}
	if (SeasonName.IsEmpty()) SeasonName = Hole.bAutumn ? TEXT("autumn") : TEXT("summer");
	if (PlayerName.IsEmpty()) PlayerName = bEnglish ? TEXT("Player 1") : TEXT("Spelare 1");
	if (LieName.IsEmpty()) LieName = TEXT("tee");
	BallWorldXZ = FVector2D(Hole.Tee.X, Hole.Tee.Z);
	ToPin = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
	PlaysLike = ToPin;
	ElevM = Hole.Pin.Y - Hole.Tee.Y;
	PinMarkBase = Hq::ToUnreal(Hole.Pin);
	PinMarkAt = PinMarkBase + FVector(0.f, 0.f, 420.f);
	PinMarkDist = FString::Printf(TEXT("%dm"), FMath::RoundToInt(ToPin));
	PinMarkElev = FString::Printf(TEXT("%+dm"), FMath::RoundToInt(ElevM));
	PinMarkElevDir = (ElevM > 0.5f) ? 1 : (ElevM < -0.5f ? -1 : 0);
	bPinMark = true;
	AimHeading = Hole.TeeHeading;
	if (ClubName.IsEmpty()) ClubName = ToPin > 210.f ? TEXT("Driver") : (ToPin > 155.f ? TEXT("5-iron") : TEXT("7-iron"));
	if (FParse::Param(FCommandLine::Get(), TEXT("HqScorecard"))) bShowScorecard = true;
	BuildMinimap();
	// The pilot bakes sky visibility from the final planted positions.
	if (Hole.IsReferenceStand()) BuildPlants();
	BuildGround();
	if (!Hole.IsReferenceStand()) BuildPlants();
	BuildMarkers();
	BuildCourseProps();
	if (Hole.IsReferenceStand() || Season.Active) BakeCourseCover();
	PlaceGrass(Hq::ToUnreal(Hole.Tee));
	if (Hole.bCartoon && !Hole.bBlock && !HqMiniGames::IsMiniGame(Hole.Course))
	{
		// Cartoon style: props keep only short contact shadows, never long dynamic shadows across the fairway.
		TInlineComponentArray<UPrimitiveComponent*> Prims(this);
		int32 Changed = 0, PreviouslyCasting = 0;
		for (UPrimitiveComponent* Prim : Prims)
		{
			if (!Prim || Prim == Ground || Prim == Water) continue;
			if (Prim->ComponentHasTag(TEXT("RidgeCanopy")) || Prim->ComponentHasTag(TEXT("HqCartoonMountain"))) continue;
			if (Prim->CastShadow) ++PreviouslyCasting;
			const bool bSmall = Prim == Grass;
			Prim->bCastDynamicShadow = false;
			Prim->bCastStaticShadow = false;
			Prim->bCastFarShadow = false;
			Prim->bCastContactShadow = !bSmall && Prim->CastShadow;
			Prim->bAffectDistanceFieldLighting = false;
			Prim->MarkRenderStateDirty();
			++Changed;
		}
		UE_LOG(LogHq, Display, TEXT("[HQ_CARTOON] contact-only shadows components=%d previouslyCasting=%d hole=%s"), Changed, PreviouslyCasting, *Hole.Key);
	}
	if (SunLight)
	{
		// Screen-space contact shadows were 8% of the screen: long enough to look like full tree shadows.
		const bool bSoftCartoon = Hole.bCartoon && !Hole.bBlock && !HqMiniGames::IsMiniGame(Hole.Course);
		SunLight->ContactShadowLength = bSoftCartoon ? 120.f : 0.08f;
		SunLight->ContactShadowLengthInWS = bSoftCartoon;
		SunLight->ContactShadowCastingIntensity = bSoftCartoon ? 0.35f : 1.f;
		SunLight->ContactShadowNonCastingIntensity = 0.f;
		SunLight->SetShadowAmount(bSoftCartoon ? (Hole.IsStylizedGolf() ? 0.48f : 0.35f) : 1.f);
		SunLight->MarkRenderStateDirty();
	}
	// Reclaim the previous course during the covered transition. Otherwise
	// periodic collection of its thousands of objects can stall a live shot.
	if (GEngine && Hole.IsStylizedGolf()) GEngine->ForceGarbageCollection(false);
	bShown = true;
	// The sky is captured again on the next tick, once the new SkyDome and hole are registered and drawn.
	SkyRecaptureAt = -1.0;
	bSkyRecaptured = false;
	SettleFrames = 0;
	BuiltAt = FPlatformTime::Seconds();
	bShownSent = false;
	FpsStart = FPlatformTime::Seconds() + 1.5;
	FpsTime = 0.0;
	FpsFrames = 0;
	GHqFrameRingCount = GHqFrameRingIdx = 0;
	LastFrameWallTime = 0;
	if (FParse::Value(FCommandLine::Get(), TEXT("HqShot="), ShotFile)) { ShotDue = FPlatformTime::Seconds() + 5.0; ShotFrames = 0; }
	Status.Reset();
	ShownAt = 0.0; // (sent from Tick once the sky, shadows and temporal effects have settled)
	UE_LOG(LogHq, Display, TEXT("Hole %s is built"), *Hole.Key);
}

FVector2D AHqWorld::WorldToMinimapUV(float X, float Z) const
{
	const float Dx = X - MapOriginX;
	const float Dz = Z - MapOriginZ;
	const float Right = Dx * MapCos + Dz * MapSin;
	const float Fwd = Dx * MapSin - Dz * MapCos;
	const float U = (Right - MapMinR) / FMath::Max(1.f, MapMaxR - MapMinR);
	const float V = 1.f - (Fwd - MapMinF) / FMath::Max(1.f, MapMaxF - MapMinF);
	return FVector2D(U, V);
}

void AHqWorld::RequestMenu()
{
	Send(TEXT("{\"type\":\"key\",\"key\":\"Escape\"}"));
}

void AHqWorld::BuildMinimap()
{
	if (Hole.SurfaceRes <= 0 || Hole.SurfaceA.Num() < Hole.SurfaceRes * Hole.SurfaceRes * 4) return;
	MapOriginX = Hole.Tee.X;
	MapOriginZ = Hole.Tee.Z;
	MapSin = FMath::Sin(Hole.TeeHeading);
	MapCos = FMath::Cos(Hole.TeeHeading);

	auto ToRF = [this](float X, float Z, float& OutR, float& OutF)
	{
		const float Dx = X - MapOriginX;
		const float Dz = Z - MapOriginZ;
		OutR = Dx * MapCos + Dz * MapSin;
		OutF = Dx * MapSin - Dz * MapCos;
	};

	float MinR = 1e9f, MaxR = -1e9f, MinF = 1e9f, MaxF = -1e9f;
	auto Include = [&](float X, float Z)
	{
		float R, F;
		ToRF(X, Z, R, F);
		MinR = FMath::Min(MinR, R); MaxR = FMath::Max(MaxR, R);
		MinF = FMath::Min(MinF, F); MaxF = FMath::Max(MaxF, F);
	};
	Include(Hole.Tee.X, Hole.Tee.Z);
	Include(Hole.Pin.X, Hole.Pin.Z);

	const int32 Res = Hole.SurfaceRes;
	const int32 Step = FMath::Max(1, Res / 96);
	for (int32 J = 0; J < Res; J += Step)
	{
		for (int32 I = 0; I < Res; I += Step)
		{
			const int32 Idx = (J * Res + I) * 4;
			const bool bPlay = Hole.SurfaceA[Idx] < 130 || Hole.SurfaceA[Idx + 1] < 130 || Hole.SurfaceA[Idx + 2] < 126 || Hole.SurfaceA[Idx + 3] < 130;
			if (!bPlay) continue;
			const float X = Hole.MinX + ((float)I / (float)(Res - 1)) * Hole.Width;
			const float Z = Hole.MinZ + ((float)J / (float)(Res - 1)) * Hole.Depth;
			Include(X, Z);
		}
	}
	const float PadR = 26.f;
	const float PadF = 24.f;
	MinR -= PadR; MaxR += PadR;
	MinF -= PadF; MaxF += PadF;

	constexpr int32 TexW = 160;
	constexpr int32 TexH = 224;
	const float Aspect = (float)TexW / (float)TexH;
	float SpanR = MaxR - MinR;
	float SpanF = MaxF - MinF;
	if (SpanR / SpanF < Aspect)
	{
		const float Need = SpanF * Aspect - SpanR;
		MinR -= Need * 0.5f; MaxR += Need * 0.5f;
	}
	else
	{
		const float Need = SpanR / Aspect - SpanF;
		MinF -= Need * 0.5f; MaxF += Need * 0.5f;
	}
	MapMinR = MinR; MapMaxR = MaxR;
	MapMinF = MinF; MapMaxF = MaxF;

	MinimapTex = UTexture2D::CreateTransient(TexW, TexH, PF_B8G8R8A8);
	MinimapTex->SRGB = true;
	MinimapTex->Filter = TF_Bilinear;
	MinimapTex->AddressX = TA_Clamp;
	MinimapTex->AddressY = TA_Clamp;
	MinimapTex->NeverStream = true;
	FTexture2DMipMap& Mip = MinimapTex->GetPlatformData()->Mips[0];
	uint8* Out = static_cast<uint8*>(Mip.BulkData.Lock(LOCK_READ_WRITE));

	for (int32 Py = 0; Py < TexH; Py++)
	{
		const float V = (float)Py / (float)(TexH - 1);
		const float Fwd = MapMaxF - V * (MapMaxF - MapMinF);
		for (int32 Px = 0; Px < TexW; Px++)
		{
			const float U = (float)Px / (float)(TexW - 1);
			const float Right = MapMinR + U * (MapMaxR - MapMinR);
			const float X = MapOriginX + Right * MapCos + Fwd * MapSin;
			const float Z = MapOriginZ + Right * MapSin - Fwd * MapCos;
			const float Su = (X - Hole.MinX) / Hole.Width;
			const float Sv = (Z - Hole.MinZ) / Hole.Depth;

			uint8 R = Hole.bAutumn ? 34 : 22;
			uint8 G = Hole.bAutumn ? 46 : 52;
			uint8 B = Hole.bAutumn ? 26 : 32;

			if (Su >= 0.f && Su <= 1.f && Sv >= 0.f && Sv <= 1.f)
			{
				const int32 Si = FMath::Clamp(FMath::FloorToInt(Su * (Res - 1)), 0, Res - 1);
				const int32 Sj = FMath::Clamp(FMath::FloorToInt(Sv * (Res - 1)), 0, Res - 1);
				const int32 Idx = (Sj * Res + Si) * 4;
				const uint8 Fw = Hole.SurfaceA[Idx];
				const uint8 Gr = Hole.SurfaceA[Idx + 1];
				const uint8 Bk = Hole.SurfaceA[Idx + 2];
				const uint8 Te = Hole.SurfaceA[Idx + 3];
				const uint8 Wa = Hole.SurfaceB[Idx + 1];
				const float H = Hole.HeightAt(X, Z);

				if (Hole.bAutumn) { R = 64; G = 68; B = 34; }
				else { R = 36; G = 78; B = 42; }

				if (Fw < 130)
				{
					const bool bStripe = ((FMath::FloorToInt(Fwd / 8.f)) & 1) == 0;
					R = bStripe ? 74 : 62; G = bStripe ? 164 : 146; B = bStripe ? 70 : 60;
				}
				if (Te < 130) { R = 88; G = 182; B = 84; }
				if (Gr < 132) { R = 82; G = 192; B = 88; }
				if (Gr < 120) { R = 104; G = 216; B = 106; }
				if (Bk < 122) { R = 228; G = 204; B = 148; }
				if (H < Hole.WaterLevel + 0.08f || Wa < 112) { R = 38; G = 132; B = 214; }
			}
			const int32 O = (Py * TexW + Px) * 4;
			Out[O + 0] = B;
			Out[O + 1] = G;
			Out[O + 2] = R;
			Out[O + 3] = 240;
		}
	}
	Mip.BulkData.Unlock();
	MinimapTex->UpdateResource();
}

namespace
{
	// Broad dry patches are a property of the location. Use one field
	// at all three distances: terrain, clumps and individual stems.
	float DryFraction(float X, float Z)
	{
		const float Ridge = FMath::PerlinNoise2D(FVector2D((0.8f * X + 0.6f * Z) / 8.5f, (0.8f * Z - 0.6f * X) / 19.f));
		const float Patch = FMath::PerlinNoise2D(FVector2D(X / 3.8f + 2.7f, Z / 3.8f + 4.1f));
		return FMath::SmoothStep(-0.45f, 0.45f, 0.72f * Ridge + 0.28f * Patch);
	}

	FVector3f MeadowColour(float Dry, float Fairway)
	{
		return FMath::Lerp(FVector3f(0.037f, 0.068f, 0.017f), FVector3f(0.071f, 0.065f, 0.020f),
			Dry * FMath::SmoothStep(2.f, 8.f, Fairway));
	}
}

// Accumulate sky occlusion from the actual instances after placement,
// including volunteer saplings and grass outside the source tree plan.
// SurfaceB.r already represents shade. Keep the gameplay map immutable.
static void BakeStandCover(const FHqHole& Hole, const TArray<TObjectPtr<UActorComponent>>& Parts, TArray<uint8>& Visual, bool bSkyDisc=false)
{
	const int32 N = Hole.SurfaceRes;
	if (N < 2 || Visual.Num() != N*N*4 || Hole.Width <= 0.f || Hole.Depth <= 0.f) return;
	const float Dx = Hole.Width/N, Dz = Hole.Depth/N;
	int32 Roots = 0;
	auto Deposit = [&](const FTransform& Transform, float Radius, float Density)
	{
		const FVector Pos = Transform.GetLocation();
		const double X = Pos.Y*0.01-Hole.MinX, Z = -Pos.X*0.01-Hole.MinZ;
		if (X < -Radius || X > Hole.Width+Radius || Z < -Radius || Z > Hole.Depth+Radius) return;
		++Roots;
		const int32 X0 = FMath::Max(0,FMath::FloorToInt((X-Radius)/Dx));
		const int32 X1 = FMath::Min(N-1,FMath::FloorToInt((X+Radius)/Dx));
		const int32 Z0 = FMath::Max(0,FMath::FloorToInt((Z-Radius)/Dz));
		const int32 Z1 = FMath::Min(N-1,FMath::FloorToInt((Z+Radius)/Dz));
		for (int32 J=Z0; J<=Z1; ++J)
		for (int32 I=X0; I<=X1; ++I)
		{
			const double D2 = FMath::Square((I+0.5)*Dx-X)+FMath::Square((J+0.5)*Dz-Z);
			const float Weight = FMath::Max(0.f,1.f-float(D2)/(Radius*Radius));
			uint8& Occlusion = Visual[4*(J*N+I)];
			Occlusion += uint8(FMath::RoundToInt((255-Occlusion)*Density*Weight*Weight));
		}
	};
	for (const auto& Part : Parts)
	{
		if (const auto* Stand = Cast<UInstancedSkinnedMeshComponent>(Part.Get()))
		{
			const USkinnedAsset* Mesh = Stand->GetSkinnedAsset();
			if (!Mesh) continue;
			const FVector Extent = Mesh->GetBounds().BoxExtent;
			for (int32 I=0; I<Stand->GetInstanceCount(); ++I)
			{
				FTransform T;
				if (!Stand->GetInstanceTransform(FPrimitiveInstanceId{I}, T, true)) continue;
				const FVector Size = Extent*T.GetScale3D().GetAbs();
				const float R = FMath::Clamp(float(FMath::Min(Size.X,Size.Y)*0.012),0.66f,10.f);
				Deposit(T,R,Size.Z>250. ? 0.62f : 0.38f);
				// Diffuse sky lost to each crown, approximated by a porous
				// horizontal disc. Two cosine terms: emitter and receiver.
				if (!bSkyDisc || Size.Z<240.) continue;
				const FVector Crown = T.TransformPosition(Mesh->GetBounds().Origin);
				const float H = FMath::Max(2.f,float((Crown.Z-T.GetLocation().Z)*.01 + Size.Z*.002));
				const float X = Crown.Y*.01-Hole.MinX;
				const float Z = -Crown.X*.01-Hole.MinZ;
				const float Reach = FMath::Min(34.f,H*2.f+R);
				const float Area = R*R*.65f;
				const int32 LastRow=FMath::Min(N-1,FMath::FloorToInt((Z+Reach)/Dz));
				const int32 LastCol=FMath::Min(N-1,FMath::FloorToInt((X+Reach)/Dx));
				for(int32 Row=FMath::Max(0,FMath::FloorToInt((Z-Reach)/Dz));Row<=LastRow;++Row)
				for(int32 Col=FMath::Max(0,FMath::FloorToInt((X-Reach)/Dx));Col<=LastCol;++Col)
				{
					const float D2=FMath::Square((Row+.5f)*Dz-Z)+FMath::Square((Col+.5f)*Dx-X);
					if (D2>=Reach*Reach) continue;
					const int32 Idx=4*(Row*N+Col);
					const float Fair=(int32(Hole.SurfaceA[Idx])-128)*.1f;
					if (Fair<1.f) continue;
					const float VF = Area*H*H/FMath::Square(H*H+D2+Area);
					const float W=VF*FMath::SmoothStep(1.f,4.f,Fair)*(1.f-FMath::SmoothStep(.55f,1.f,D2/(Reach*Reach)));
					uint8& Occlusion=Visual[Idx];
					Occlusion+=uint8(FMath::RoundToInt((255-Occlusion)*W));
				}
			}
		}
		else if (const auto* Patch = Cast<UInstancedStaticMeshComponent>(Part.Get()))
		{
			if (!Patch->GetStaticMesh() || Patch->GetStaticMesh()->GetFName()!=TEXT("SM_SedgeDrift")) continue;
			for (int32 I=0; I<Patch->GetInstanceCount(); ++I)
			{
				FTransform T;
				if (Patch->GetInstanceTransform(I,T,true))
					Deposit(T,float(FMath::Abs(T.GetScale3D().X))*1.16f,0.44f);
			}
		}
	}
	UE_LOG(LogHq,Display,TEXT("[HQ_STAND] cover roots=%d"),Roots);
}

// Alternate shadow geometry for the pilot. Keep the scanned foliage visible,
// but avoid projecting the coarse voxel cells of remote Nanite clusters.
static void MakeCrownShadows(AActor* Owner, TArray<TObjectPtr<UActorComponent>>& Parts)
{
	// Shadow page invalidation should visit nearby groves only.
	struct FShadowTile
	{
		TArray<FVector> Positions;
		TArray<int32> Indices;
		void Blade(const FVector& A,const FVector& B,const FVector& C)
		{
			const int32 Start = Positions.Num();
			Positions.Append({A,B,C});
			Indices.Append({Start,Start+1,Start+2});
		}
	};
	TMap<FIntPoint,FShadowTile> Tiles;
	int32 Count = 0;
	for (const auto& Part : Parts)
	{
		auto* Stand = Cast<UInstancedSkinnedMeshComponent>(Part.Get());
		if (!Stand || !Stand->ComponentHasTag(TEXT("StandNear")) || !Stand->GetSkinnedAsset()) continue;
		const auto Bounds = Stand->GetSkinnedAsset()->GetBounds();
		const bool Conifer = Stand->GetSkinnedAsset()->GetName().Contains(TEXT("Spruce"));
		const int32 Before = Count;
		for (int32 I=0; I<Stand->GetInstanceCount(); ++I)
		{
			FTransform T;
			if (!Stand->GetInstanceTransform(FPrimitiveInstanceId{I},T,true)) continue;
			const FVector Size = Bounds.BoxExtent*T.GetScale3D().GetAbs();
			const double H = Size.Z*2.;
			const double R = FMath::Min(Size.X,Size.Y)*0.90;
			if (R<10. || H<150.) continue;
			const FVector Foot = T.TransformPosition(Bounds.Origin) - FVector(0,0,Size.Z);
			const FIntPoint Key(FMath::FloorToInt(Foot.X/4800.),FMath::FloorToInt(Foot.Y/4800.));
			FShadowTile& Tile = Tiles.FindOrAdd(Key);
			FRandomStream Dice(int32(GetTypeHash(T.GetLocation())));
			const FVector Fork = Foot+FVector(0,0,H*0.70);
			for (int32 K=0; K<2; ++K)
			{
				const FVector Axis = (K==0 ? FVector::ForwardVector : FVector::RightVector)*H*0.016;
				Tile.Blade(Foot-Axis,Foot+Axis,Fork);
			}
			const double Phase = Dice.FRand()*UE_TWO_PI;
			for (int32 Limb=0; Limb<19; ++Limb)
			{
				const double U = (Limb+0.5)/19.;
				const double Theta = Phase+Limb*2.39996;
				const FVector Radial(FMath::Cos(Theta),FMath::Sin(Theta),0);
				const FVector Cross(-Radial.Y,Radial.X,0);
				const double Radius = R*(Conifer ? 1.-U : FMath::Sqrt(4.*U*(1.-U)));
				const FVector Point = Foot + FVector(0,0,H*(0.30+0.63*U)) + Radial*Radius*Dice.FRandRange(0.25f,0.87f);
				const FVector Joint = Foot+FVector(0,0,H*(0.22+0.55*U));
				Tile.Blade(Joint-Cross*H*0.007,Joint+Cross*H*0.007,Point);
				const int32 Leaves = FMath::Clamp(int32(R*R/44000.),5,24);
				for (int32 L=0; L<Leaves; ++L)
				{
					const FVector Centre = Point + Dice.VRand()*Radius*Dice.FRandRange(0.05f,0.45f);
					const double Width = FMath::Min(Radius*0.26,double(Dice.FRandRange(35.f,70.f)));
					const FVector Along = Radial*Width;
					const FVector Across = Cross*Width*0.79+FVector(0,0,Width*Dice.FRandRange(-0.4f,0.4f));
					Tile.Blade(Centre-Along, Centre+Along+Across, Centre+Along-Across);
				}
			}
			++Count;
		}
		if (Count>Before) Stand->SetCastShadow(false);
	}
	if (!Count) return;
	int32 Triangles = 0;
	for (const auto& Pair : Tiles)
	{
		Triangles += Pair.Value.Indices.Num()/3;
		auto* Proxy = NewObject<UProceduralMeshComponent>(Owner);
		Proxy->SetupAttachment(Owner->GetRootComponent());
		Proxy->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Proxy->SetCanEverAffectNavigation(false);
		Proxy->SetMobility(EComponentMobility::Static);
		Proxy->SetHiddenInGame(true);
		Proxy->SetCastShadow(true);
		Proxy->SetCastHiddenShadow(true);
		// The proxy never moves or deforms for the lifetime of the hole.
		Proxy->bCastShadowAsTwoSided = true;
		Proxy->ShadowCacheInvalidationBehavior = EShadowCacheInvalidationBehavior::Static;
		Proxy->SetWorldTransform(FTransform::Identity);
		Proxy->CreateMeshSection(0,Pair.Value.Positions,Pair.Value.Indices,TArray<FVector>(),TArray<FVector2D>(),TArray<FColor>(),TArray<FProcMeshTangent>(),false);
		Proxy->RegisterComponent();
		Parts.Add(Proxy);
	}
	UE_LOG(LogHq,Display,TEXT("[HQ_STAND] shadow crowns=%d triangles=%d tiles=%d"),Count,Triangles,Tiles.Num());
}

void AHqWorld::BakeCourseCover()
{
	if (!GroundTurf) return;
	const int32 N = Hole.SurfaceRes;
	TArray<uint8> Visual = Hole.SurfaceB;
	if (N < 2 || Visual.Num() != N*N*4) return;
	// Each worker owns complete rows. Only the game thread visits components.
	ParallelFor(N, [&](int32 J)
	{
		const float Z = Hole.MinZ + (J + .5f) * Hole.Depth / N;
		for (int32 I=0; I<N; ++I)
		{
			const float X = Hole.MinX + (I + .5f) * Hole.Width / N;
			Visual[(J*N+I)*4+3]=uint8(FMath::RoundToInt(255.f*DryFraction(X,Z)));
		}
	});
	const bool SkyDisc = Hole.bSummerStudy && (Hole.Season.Active || FParse::Param(FCommandLine::Get(),TEXT("HqBankBeds")));
	BakeStandCover(Hole,HoleParts,Visual,SkyDisc);
	SurfaceB = SurfaceTexture(Visual,N);
	GroundTurf->SetTextureParameterValue(TEXT("SurfaceB"),SurfaceB);
}

void AHqWorld::BuildGround()
{
	// Procedural mesh sections share a primitive bounds test. Give
	// each terrain chunk its own bounds without resampling any vertices.
	auto NewTerrainPart = [this]()
	{
		auto* Part = NewObject<UProceduralMeshComponent>(this);
		Part->SetupAttachment(RootComponent);
		Part->SetMobility(EComponentMobility::Static);
		Part->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Part->SetCastShadow(Hole.Season.Active || (Hole.IsReferenceStand() && Hole.bSummerStudy));
		Part->bUseAsyncCooking = true;
		Part->RegisterComponent();
		HoleParts.Add(Part);
		return Part;
	};
	const bool bIndependent = Hole.Season.Active || (Hole.IsReferenceStand() && Hole.bSummerStudy &&
		FParse::Param(FCommandLine::Get(),TEXT("HqTerrainChunks")));
	Ground = NewTerrainPart();
	SurfaceA = SurfaceTexture(Hole.SurfaceA, Hole.SurfaceRes, Hole.Key.StartsWith(TEXT("wind-gate/")));
	if (Hole.IsReferenceStand() || Hole.Season.Active)
	{
		// The final cover map is produced once, after bank plants are present.
		SurfaceB = nullptr;
		// Both StandNear creation sites already enable native shadows.
		// Avoid building the hidden proxies that disable those casters.
		if (Hole.IsReferenceStand() && Hole.bSummerStudy && !FParse::Param(FCommandLine::Get(),TEXT("RidgeDepth")))
			MakeCrownShadows(this,HoleParts);
		else if (Hole.bSummerStudy)
		{
			int32 Casters=0;
			for (const auto& Part : HoleParts)
				if (const auto* Stand=Cast<UInstancedSkinnedMeshComponent>(Part.Get()))
					if (Stand->ComponentHasTag(TEXT("StandNear")) && Stand->CastShadow) ++Casters;
			UE_LOG(LogHq,Display,TEXT("[HQ_STAND] native=%d ground=%d"),Casters,int32(Ground->CastShadow));
		}

	}
	else
	{
		SurfaceB = SurfaceTexture(Hole.SurfaceB, Hole.SurfaceRes);
	}
	const bool bBlockGround = Hole.bBlock || (!Hole.bCartoon && !Hole.Season.Active && (Hole.Course == TEXT("block-kingdom") || Hole.Course == TEXT("block-valley")));
	const bool bBlockValleyGround = (Hole.Course == TEXT("block-valley"));
	UMaterialInstanceDynamic* Turf = nullptr;
	UMaterialInstanceDynamic* ApronTurf = nullptr;
	if (bBlockGround && Hole.SurfaceRes > 0 && Hole.SurfaceA.Num() >= Hole.SurfaceRes * Hole.SurfaceRes * 4)
	{
		// Crisp TF_Nearest pixel-tiled voxel turf (smooth golf physics preserved, zero photographic noise or neon green!)
		constexpr int32 VoxTexRes = 1024;
		// Keep the full-size turf checks, but resolve the sand lip in ~20 cm steps.
		const int32 SubX = Hole.IsStylizedGolf() ? FMath::Clamp(FMath::RoundToInt(Hole.Width / (VoxTexRes*.20f)),1,4) : 1;
		const int32 SubZ = Hole.IsStylizedGolf() ? FMath::Clamp(FMath::RoundToInt(Hole.Depth / (VoxTexRes*.20f)),1,4) : 1;
		BlockGroundTex = UTexture2D::CreateTransient(VoxTexRes*SubX, VoxTexRes*SubZ, PF_B8G8R8A8);
		if (BlockGroundTex)
		{
			BlockGroundTex->SRGB = true;
			BlockGroundTex->Filter = TF_Nearest;
			BlockGroundTex->AddressX = TA_Clamp;
			BlockGroundTex->AddressY = TA_Clamp;
			BlockGroundTex->CompressionSettings = TC_VectorDisplacementmap;
			const int32 SRes = Hole.SurfaceRes;
			// hqHole.surfaceMaps stores normalized radii at 100, but fairway
			// and tee use signed distances centered on 128. Use the same encoding on every course.
			const bool bGolfMask = Hole.IsStylizedGolf();
			const FIntVector Tint = bGolfMask ? GetHqWorldFrame(Hole.Course).RoughOffset : FIntVector::ZeroValue;
			const int32 RadiusEdge = bGolfMask ? 100 : 128;
			const float CosH = FMath::Cos(Hole.TeeHeading);
			const float SinH = FMath::Sin(Hole.TeeHeading);
			FTexture2DMipMap& Mip = BlockGroundTex->GetPlatformData()->Mips[0];
			uint8* Px = (uint8*)Mip.BulkData.Lock(LOCK_READ_WRITE);
			for (int32 V = 0; V < VoxTexRes; V++)
			{
				const float Vn = ((float)V + 0.5f) / (float)VoxTexRes;
				const int32 Sj = FMath::Clamp(FMath::FloorToInt(Vn * SRes), 0, SRes - 1);
				const float Wz = Hole.MinZ + Vn * Hole.Depth;
				for (int32 U = 0; U < VoxTexRes; U++)
				{
					const float Un = ((float)U + 0.5f) / (float)VoxTexRes;
					const int32 Si = FMath::Clamp(FMath::FloorToInt(Un * SRes), 0, SRes - 1);
					const float Wx = Hole.MinX + Un * Hole.Width;
					const int32 SIdx = (Sj * SRes + Si) * 4;
					const float Fw = (Hole.SurfaceA[SIdx] - 128) / 10.f;
					const float Gr = (Hole.SurfaceA[SIdx + 1] - RadiusEdge) / 10.f;
					const float Bk = (Hole.SurfaceA[SIdx + 2] - RadiusEdge) / 10.f;
					const float Te = (Hole.SurfaceA[SIdx + 3] - 128) / 10.f;
					const float Path = bGolfMask ? 0.4f - Hole.SurfaceB[SIdx + 2] / 255.f : (Hole.SurfaceB[SIdx + 1] - 128) / 10.f;
					const float WaterD = bGolfMask ? (104 - Hole.SurfaceB[SIdx + 1]) / 10.f : (Hole.SurfaceB[SIdx + 2] - 128) / 10.f;

					// Deterministic multi-scale per-block hash for handcrafted pixel-cluster variation
					const uint32 Hh = (uint32)(U * 73856093u ^ V * 19349663u ^ (Hole.Number * 83492791u));
					const uint32 Hc = (uint32)((U / 2) * 2654435761u ^ (V / 2) * 2246822519u ^ 49157u);
					const int32 Var = (int32)((Hh & 15u)) - 8; // -8..+7
					const int32 Clust = (int32)((Hc & 7u)) - 4; // -4..+3 subtle 2x2 pixel clusters
					const float StripeCoord = (Wx * CosH + Wz * SinH) * 0.22f;
					const bool bStripe = (FMath::FloorToInt(StripeCoord) & 1) == 0;
					const bool bChecker = ((U ^ V) & 1) == 0;

					// Slope check for stepped voxel soil/cliff embankments
					const float H0 = Hole.HeightAt(Wx, Wz);
					const float Hx = Hole.HeightAt(Wx + 1.5f, Wz);
					const float Hz = Hole.HeightAt(Wx, Wz + 1.5f);
					const float Slope = FMath::Sqrt(FMath::Square(Hx - H0) + FMath::Square(Hz - H0)) / 1.5f;

					// Organic macro variation for natural moss/olive/sage/earth modulation (ZERO fluorescent lime!)
					const float PatchA = 0.5f + 0.5f * FMath::Sin(Wx * 0.055f + FMath::Cos(Wz * 0.052f) * 1.4f);
					const float PatchB = 0.5f + 0.5f * FMath::Cos(Wx * 0.13f - Wz * 0.11f + FMath::Sin(Wx * 0.04f) * 1.2f);
					const bool bSpeck = ((Hh >> 8) & 15u) == 0u;
					const bool bSoilFleck = ((Hh >> 12) & 31u) == 0u;

					int32 R = 74, G = 104, B = 52;
					if (WaterD > 0.2f || H0 < Hole.WaterLevel + 0.18f)
					{
						// Pebbled warm voxel riverbank / wet earth shore
						R = 132 + Var + Clust; G = 122 + Var + Clust; B = 94 + Var / 2;
					}
					else if (Bk < 0.0f)
					{
						// Warm creamy-ochre voxel bunker sand with darker stepped outer rim
						const bool bBunkerRim = (Bk > -0.75f);
						if (bBunkerRim)
						{
							R = 166 + Var; G = 148 + Var; B = 104 + Var;
						}
						else
						{
							R = (bChecker ? 216 : 206) + Var / 2;
							G = (bChecker ? 198 : 188) + Var / 2;
							B = (bChecker ? 148 : 138) + Var / 2;
						}
					}
					else if (Gr < 0.0f)
					{
						// Refined velvety jade-emerald putting green (controlled saturation, crisp subtle pixel check)
						R = (bChecker ? 86 : 80) + Var / 3;
						G = (bChecker ? 128 : 120) + Var / 3;
						B = (bChecker ? 64 : 58) + Var / 3;
					}
					else if (Gr < (bGolfMask ? 0.7f : 2.1f))
					{
						// Distinct crisp green fringe collar
						R = 68 + Clust + Var / 3; G = 106 + Clust + Var / 3; B = 52 + Var / 3;
					}
					else if (Te < 0.0f)
					{
						// Defined manicured voxel tee box with crisp brighter cut
						R = (bChecker ? 96 : 88) + Var / 3;
						G = (bGolfMask ? (bChecker ? 132 : 126) : (bChecker ? 148 : 138)) + Var / 3;
						B = (bChecker ? 64 : 58) + Var / 3;
					}
					else if (Te < 0.95f)
					{
						// TeeCollar: crisp 1-voxel darker cut border framing the tee box
						R = 54 + Var / 3; G = 92 + Var / 3; B = 42 + Var / 3;
					}
					else if (Fw < 0.0f)
					{
						// Controlled natural moss/emerald fairway with multi-scale pixel variation & gentle contour shading (ZERO neon!)
						const int32 MacroShift = FMath::RoundToInt((PatchA - 0.5f) * 10.f + (PatchB - 0.5f) * 6.f);
						const int32 ElevTint = FMath::Clamp(FMath::RoundToInt((H0 - Hole.Pin.Y) * 0.45f), -6, 8);
						const int32 TuftPix = bSpeck ? 6 : 0;
						if (Hole.bAutumn)
						{
							// Healthy rich sage-emerald autumn fairway (crisp contrast against golden/amber rough & trees)
							R = (bStripe ? 78 : 71) + MacroShift + ElevTint + Clust + Var / 3 + TuftPix / 2;
							G = (bStripe ? 112 : 103) + MacroShift + ElevTint + Clust + Var / 3 + TuftPix;
							B = (bStripe ? 54 : 48) + ElevTint / 2 + Var / 3;
						}
						else
						{
							R = (bStripe ? 82 : 70) + MacroShift + ElevTint + Clust + Var / 2 + TuftPix / 2;
							G = (bStripe ? 120 : 104) + MacroShift + ElevTint + Clust + Var / 2 + TuftPix;
							B = (bStripe ? 56 : 47) + ElevTint / 2 + Var / 3;
						}
						// A lighter landing lane with quieter texture on the projector.
						if (bGolfMask)
						{
							R = (bStripe ? 96 : 82) + MacroShift/2 + ElevTint + Var/3;
							G = (bStripe ? 135 : 117) + MacroShift/2 + ElevTint + Var/3;
							B = (bStripe ? 62 : 52) + ElevTint/2 + Var/4;
						}
					}
					else if (Fw < 2.6f)
					{
						// First-cut transition collar framing the fairway cleanly
						R = 66 + Clust + Var / 3;
						G = 98 + Clust + Var / 3;
						B = 48 + Var / 3;
					}
					else if (Path < 0.0f)
					{
						// Handcrafted voxel cobblestone path
						R = (bChecker ? 156 : 138) + Var;
						G = (bChecker ? 148 : 132) + Var;
						B = (bChecker ? 134 : 118) + Var;
					}
					else if (Slope > 0.54f)
					{
						// Stepped voxel mossy stone embankment walls only on true steep cliffs (healthy green grass on gentle rough slopes!)
						if (Slope < 0.72f)
						{
							// Lush mossy hillside turf
							R = (bChecker ? 68 : 60) + Var / 2;
							G = (bChecker ? 106 : 96) + Var / 2;
							B = (bChecker ? 50 : 44) + Var / 2;
						}
						else if (bBlockValleyGround && Hole.bAutumn)
						{
							R = (bChecker ? 162 : 144) + Var;
							G = (bChecker ? 102 : 88) + Var;
							B = (bChecker ? 68 : 56) + Var;
						}
						else
						{
							// Mossy slate cliff rock
							R = (bChecker ? 82 : 72) + Var / 2;
							G = (bChecker ? 92 : 84) + Var / 2;
							B = (bChecker ? 78 : 72) + Var / 2;
						}
					}
					else
					{
						// Layered rough, deep rough & forest floor with moss/olive/sage/earth pixel clusters
						const bool bDeepRough = (Fw > 11.5f);
						if (Hole.bAutumn)
						{
							// Healthy vibrant sage-emerald voxel rough (zero brown mud patches!)
							R = FMath::RoundToInt(FMath::Lerp(bDeepRough ? 56.f : 54.f, bDeepRough ? 74.f : 70.f, PatchA)) + Clust + Var / 3;
							G = FMath::RoundToInt(FMath::Lerp(bDeepRough ? 102.f : 108.f, bDeepRough ? 122.f : 128.f, PatchB)) + Clust + Var / 3;
							B = FMath::RoundToInt(FMath::Lerp(42.f, 52.f, PatchA)) + Var / 3;
							if (bDeepRough && bSpeck) { R += 22; G += 14; B -= 4; }
						}
						else
						{
							// Vibrant healthy emerald-meadow voxel rough (zero brown loam!)
							R = FMath::RoundToInt(FMath::Lerp(bDeepRough ? 44.f : 48.f, bDeepRough ? 60.f : 66.f, PatchA)) + Clust + Var / 3;
							G = FMath::RoundToInt(FMath::Lerp(bDeepRough ? 104.f : 114.f, bDeepRough ? 126.f : 136.f, PatchB)) + Clust + Var / 3;
							B = FMath::RoundToInt(FMath::Lerp(40.f, 54.f, PatchA)) + Var / 3;
							if (bSpeck) { R += 10; G += 14; B += 4; }
							R += Tint.X; G += Tint.Y - (bGolfMask ? 19 : 0); B += Tint.Z;
						}
						if (bGolfMask)
						{
							R = R*9/10;
							G = G*9/10;
						}
					}

					for (int32 Dz=0; Dz<SubZ; ++Dz)
					for (int32 Dx=0; Dx<SubX; ++Dx)
					{
						const int32 O = ((V*SubZ+Dz)*VoxTexRes*SubX + U*SubX+Dx)*4;
						FColor Pixel(FMath::Clamp(R,0,255), FMath::Clamp(G,0,255), FMath::Clamp(B,0,255));
						if (bGolfMask && FMath::Abs(Bk)<4.f)
						{
							const float GridX = (U+(Dx+.5f)/SubX)*SRes/VoxTexRes-.5f;
							const float GridZ = (V+(Dz+.5f)/SubZ)*SRes/VoxTexRes-.5f;
							const int32 IX=FMath::FloorToInt(GridX), IZ=FMath::FloorToInt(GridZ);
							auto SampleSand = [&](int32 X, int32 Z)
							{
								return float(Hole.SurfaceA[(FMath::Clamp(Z,0,SRes-1)*SRes+FMath::Clamp(X,0,SRes-1))*4+2]);
							};
							const float Radius = FMath::BiLerp(SampleSand(IX,IZ),SampleSand(IX+1,IZ),
								SampleSand(IX,IZ+1),SampleSand(IX+1,IZ+1),GridX-IX,GridZ-IZ);
							if (Radius<95.f) Pixel=FColor(211+Var,193+Var,143+Var);
							else if (Radius<100.f) Pixel=FColor(180+Var,153+Var,104+Var);
							else if (Radius<104.f) Pixel=FColor(80+Clust,91+Clust,55+Clust);
							else if (Radius<132.f || Bk<0.f)
							{
								const float Mix = FMath::SmoothStep(110.f,132.f,Radius);
								Pixel = FColor(FMath::Lerp(71.f+Clust,float(Pixel.R),Mix),
									FMath::Lerp(99.f+Clust,float(Pixel.G),Mix),FMath::Lerp(58.f+Clust,float(Pixel.B),Mix));
							}
						}
						Px[O]=Pixel.B; Px[O+1]=Pixel.G; Px[O+2]=Pixel.R; Px[O+3]=255;
					}
				}
			}
			Mip.BulkData.Unlock();
			BlockGroundTex->UpdateResource();
		}

		// Matching 64x64 TF_Nearest voxel apron texture
		constexpr int32 ApRes = 64;
		BlockApronTex = UTexture2D::CreateTransient(ApRes, ApRes, PF_B8G8R8A8);
		if (BlockApronTex)
		{
			BlockApronTex->SRGB = true;
			BlockApronTex->Filter = TF_Nearest;
			BlockApronTex->AddressX = TA_Wrap;
			BlockApronTex->AddressY = TA_Wrap;
			BlockApronTex->CompressionSettings = TC_VectorDisplacementmap;
			FTexture2DMipMap& Mip = BlockApronTex->GetPlatformData()->Mips[0];
			uint8* Px = (uint8*)Mip.BulkData.Lock(LOCK_READ_WRITE);
			for (int32 V = 0; V < ApRes; V++)
			for (int32 U = 0; U < ApRes; U++)
			{
				const uint32 Hh = (uint32)(U * 73856093u ^ V * 19349663u ^ 9187u);
				const int32 Var = (int32)(Hh & 15u) - 8;
				int32 R = 64 + Var / 2, G = 92 + Var / 2, B = 46 + Var / 2;
				if (Hole.bAutumn)
				{
					R = 78 + Var / 2; G = 92 + Var / 2; B = 46 + Var / 2;
				}
				const int32 O = (V * ApRes + U) * 4;
				Px[O + 0] = (uint8)FMath::Clamp(B, 0, 255);
				Px[O + 1] = (uint8)FMath::Clamp(G, 0, 255);
				Px[O + 2] = (uint8)FMath::Clamp(R, 0, 255);
				Px[O + 3] = 255;
			}
			Mip.BulkData.Unlock();
			BlockApronTex->UpdateResource();
		}

		UMaterialInterface* BasePlaque = Asset<UMaterialInterface>(TEXT("/Game/SW/M_BlockGround.M_BlockGround"));
		if (!BasePlaque) BasePlaque = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Plaque.M_Plaque"));
		if (BasePlaque)
		{
			if (BlockGroundTex)
			{
				Turf = UMaterialInstanceDynamic::Create(BasePlaque, this);
				Turf->SetTextureParameterValue(TEXT("SignTex"), BlockGroundTex);
			}
			if (BlockApronTex)
			{
				ApronTurf = UMaterialInstanceDynamic::Create(BasePlaque, this);
				ApronTurf->SetTextureParameterValue(TEXT("SignTex"), BlockApronTex);
			}
		}
	}
	else if (UMaterialInterface* M = Asset<UMaterialInterface>(Hole.bSummerStudy && Hole.IsReferenceStand() && FParse::Param(FCommandLine::Get(),TEXT("HqBank"))
        ? TEXT("/Game/Megascans/Hostsjon_R2/M_Woodland02.M_Woodland02") : Hole.bSummerStudy ? TEXT("/Game/SW/M_SummerLinks.M_SummerLinks") : Hole.IsReferenceStand()
		? TEXT("/Game/SW/M_Parkland.M_Parkland") : TEXT("/Game/SW/M_Ground.M_Ground")))
	{
		if (Hole.IsStylizedGolf() && Hole.bCartoon)
		{
			if (auto* StoryTurf = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_RidgeStoryTurf.M_RidgeStoryTurf"), nullptr, LOAD_NoWarn))
				M = StoryTurf;
		}
		if (Hole.bSummerStudy && Hole.IsReferenceStand() && FParse::Param(FCommandLine::Get(), TEXT("HqStudio")))
		{
			const bool Selective = FParse::Param(FCommandLine::Get(), TEXT("RidgeSelective"));
			if (auto* Studio = Asset<UMaterialInterface>(Selective
				? TEXT("/Game/RidgeNight/M_Studio03.M_Studio03") : TEXT("/Game/RidgeNight/M_Studio02.M_Studio02")))
				M = Studio;
		}
		if (Hole.Season.Active)
		{
			// Scans stay local. Keep ordinary ground when the optional package is absent.
			if (auto* LocalTurf = LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/SW/M_SeasonalTurf01.M_SeasonalTurf01"),nullptr,LOAD_NoWarn | LOAD_Quiet))
				M = LocalTurf;
		}
		Turf = UMaterialInstanceDynamic::Create(M, this);
		if (Hole.Season.Active)
		{
			Turf->SetVectorParameterValue(TEXT("RoughTone"), Hole.Season.Rough);
			Turf->SetVectorParameterValue(TEXT("SandTone"), Hole.Season.Sand);
			UE_LOG(LogHq,Display,TEXT("[SEASON] %s %d autumn=%d elevation=%.0f turf=%s"),*Hole.Course,Hole.Number,Hole.bAutumn,Hole.Season.Elevation,*M->GetName());
		}
		Turf->SetTextureParameterValue(TEXT("SurfaceA"), SurfaceA);
		if (SurfaceB) Turf->SetTextureParameterValue(TEXT("SurfaceB"), SurfaceB);
		if (Hole.IsReferenceStand() || Hole.Season.Active)
		{
			Turf->SetScalarParameterValue(TEXT("BankMinX"), Hole.MinX);
			Turf->SetScalarParameterValue(TEXT("BankMinZ"), Hole.MinZ);
			Turf->SetScalarParameterValue(TEXT("BankInvWidth"), 1.f / Hole.Width);
			Turf->SetScalarParameterValue(TEXT("BankInvDepth"), 1.f / Hole.Depth);
		}
		Turf->SetScalarParameterValue(TEXT("Autumn"), Hole.bAutumn ? 1.f : 0.f);
		Turf->SetScalarParameterValue(TEXT("Fringe"), Hole.FringeNorm);
		Turf->SetScalarParameterValue(TEXT("Heading"), Hole.TeeHeading);
		if (Hole.IsStylizedGolf() && Hole.bCartoon)
		{
			Turf->SetScalarParameterValue(TEXT("PinX"), Hole.Pin.X);
			Turf->SetScalarParameterValue(TEXT("PinZ"), Hole.Pin.Z);
		}
		UE_LOG(LogHq, Display, TEXT("[HQ_TURF] %s"), *M->GetName());
		Turf->SetScalarParameterValue(TEXT("FescueAmt"), Hole.Arch.FescueProminence);
		const float BiomeVal = Hole.bCartoon ? 5.0f : GetHqWorldFrame(Hole.Course).GroundBiomeId;
		Turf->SetScalarParameterValue(TEXT("CourseBiome"), BiomeVal);
	}
	GroundTurf = Turf;

	const float StepX = Hole.Width / (Hole.Nx - 1);
	const float StepZ = Hole.Depth / (Hole.Nz - 1);
	const bool bArchSculpt = HqCourseArch::IsEnabledFor(Hole);
	auto Height = [this, StepX, StepZ, bArchSculpt](int32 I, int32 J)
	{
		const int32 CI = FMath::Clamp(I, 0, Hole.Nx - 1);
		const int32 CJ = FMath::Clamp(J, 0, Hole.Nz - 1);
		float Y = HqCourseArch::DrawnGroundHeight(Hole, Hole.MinX + CI * StepX, Hole.MinZ + CJ * StepZ);
		return Y;
	};
	const TArray<FVector2D> None;
	const TArray<FLinearColor> NoColour;
	const TArray<FProcMeshTangent> NoTangent;
	int32 Section = 0;
	int32 RefinedCells = 0;
	const bool bSkyShelves = Hole.Key.StartsWith(TEXT("wind-gate/"));
	FHqSkyShelves Shelves;
	if (bSkyShelves)
	{
		Shelves.Init(Hole.Nx-1,Hole.Nz-1,Height,!Hole.bBlock);
	}
	// The hole itself, in tiles so that what is out of the picture is not drawn.
	// UV0 = metres (x, z); UV1 = the surface maps, x < -0.5 on the land beyond the edge
	for (int32 J0 = 0; J0 < Hole.Nz - 1; J0 += TileQuads)
	{
		for (int32 I0 = 0; I0 < Hole.Nx - 1; I0 += TileQuads)
		{
			const int32 W = FMath::Min(TileQuads, Hole.Nx - 1 - I0);
			const int32 D = FMath::Min(TileQuads, Hole.Nz - 1 - J0);
			const int32 VertCap = (W + 1) * (D + 1);
			TArray<FVector> P, N;
			P.Reserve(VertCap);
			N.Reserve(VertCap);
			TArray<FVector2D> Uv, Map;
			Uv.Reserve(VertCap);
			Map.Reserve(VertCap);
			TArray<int32> Tri;
			Tri.Reserve(W * D * 6);
			for (int32 J = J0; J <= J0 + D; J++)
			{
				for (int32 I = I0; I <= I0 + W; I++)
				{
					const float X = Hole.MinX + I * StepX;
					const float Z = Hole.MinZ + J * StepZ;
					const float Y=Height(I,J);
					const bool bRound=bSkyShelves && !Hole.bBlock && !Hole.bCartoon && Y>=48.f;
					const FVector Vertex=Hq::ToUnreal(X,Y,Z);
					P.Add(bRound ? Shelves.RoundRim(Vertex,I,J,StepX,StepZ) : Vertex);
					// The void outside a shelf must not tilt the turf normal.
					auto Adjacent=[&](int32 U,int32 V) {
						const float H=Height(U,V);
						return bRound && H<48.f ? Y : H;
					};
					N.Add(SlopeNormal((Adjacent(I+1,J)-Adjacent(I-1,J))/(2*StepX), (Adjacent(I,J+1)-Adjacent(I,J-1))/(2*StepZ)));
					const FVector2D MapUv((double)I / (Hole.Nx - 1), (double)J / (Hole.Nz - 1));
					Uv.Add(bBlockGround ? MapUv : FVector2D(X, Z));
					Map.Add(MapUv);
				}
			}
			for (int32 J = 0; J < D; J++)
			{
				for (int32 I = 0; I < W; I++)
				{
					if (bSkyShelves)
					{
						if (!Shelves.Land(I0+I,J0+J)) continue;
						const int32 V=J*(W+1)+I;
						Shelves.Cell(I0+I,J0+J,P[V],P[V+1],P[V+W+1],P[V+W+2]);
					}
					else if (HqCourseArch::RefineBank(Hole, I0 + I, J0 + J))
					{
						// Replace this quad, never overlay another strip. Neighbouring
						// coarse edges have zero relief across their entire length.
						++RefinedCells;
						constexpr int32 Steps = HqCourseArch::BankSteps;
						const int32 Start = P.Num();
						const float Dx = StepX / Steps, Dz = StepZ / Steps;
						auto Y = [this](float X, float Z) { return HqCourseArch::DrawnGroundHeight(Hole, X, Z); };
						for (int32 V = 0; V <= Steps; ++V)
						for (int32 U = 0; U <= Steps; ++U)
						{
							const float X = Hole.MinX + (I0 + I + U / float(Steps)) * StepX;
							const float Z = Hole.MinZ + (J0 + J + V / float(Steps)) * StepZ;
							P.Add(Hq::ToUnreal(X, Y(X, Z), Z));
							// The 1 m base is piecewise planar. Differencing it at
							// 12 cm exposed the same diagonal on every bank cell.
							// Blend broad area normals with local detail on the cut.
							constexpr float Span = 0.62f;
							auto Derivative = [&](float Ax, float Az, float D)
							{
								const float Wide = (Y(X + Ax*Span, Z + Az*Span) - Y(X - Ax*Span, Z - Az*Span)) / (2.f*Span);
								const float Local = (Y(X + Ax*D, Z + Az*D) - Y(X - Ax*D, Z - Az*D)) / (2.f*D);
								return FMath::Lerp(Wide,Local,0.22f);
							};
							N.Add(SlopeNormal(Derivative(1.f,0.f,2.f*Dx),Derivative(0.f,1.f,2.f*Dz)));
							Uv.Add(FVector2D(X, Z));
							Map.Add(FVector2D((X - Hole.MinX) / Hole.Width, (Z - Hole.MinZ) / Hole.Depth));
							if (U == Steps || V == Steps) continue;
							const int32 NW = Start + V * (Steps + 1) + U;
							const int32 SW = NW + Steps + 1;
							Tri.Append({NW, SW, NW + 1, NW + 1, SW, SW + 1});
						}
						continue;
					}
					const int32 A = J * (W + 1) + I;
					const int32 C = A + W + 1;
					Tri.Append({ A, C, A + 1, A + 1, C, C + 1 });
				}
			}
			if (Tri.IsEmpty()) continue;
			UProceduralMeshComponent* Piece = bIndependent ? NewTerrainPart() : Ground.Get();
			const int32 Index = bIndependent ? 0 : Section;
			Piece->CreateMeshSection_LinearColor(Index, P, Tri, N, Uv, Map, None, None, NoColour, NoTangent, false);
			if (Turf) Piece->SetMaterial(Index, Turf);
			Section++;
		}
	}
	if (Hole.IsReferenceStand())
		UE_LOG(LogHq, Display, TEXT("[HQ_STAND] refined sand cells=%d chunks=%d independent=%d"),RefinedCells,Section,int32(bIndependent));
	if (bIndependent) Section=0;
	if (!Shelves.Tri.IsEmpty())
	{
		Shelves.Finish();
        UMaterialInterface* Cliff=nullptr;
        if (!Hole.bBlock && !Hole.bCartoon)
        {
            Cliff=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/SW/M_SkyCliff.M_SkyCliff"),nullptr,LOAD_NoWarn|LOAD_Quiet);
            if (Cliff) Shelves.ShadeCliff(Hole.bAutumn);
        }
		auto* Rock = NewTerrainPart();
		Rock->CreateMeshSection_LinearColor(0,Shelves.P,Shelves.Tri,Shelves.N,Shelves.UV,None,None,None,NoColour,NoTangent,false);
		if (Cliff) Rock->SetMaterial(0,Cliff);
        else if (auto* Mat = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Rock.M_Rock"))) Rock->SetMaterial(0,Mat);
        if (!Shelves.Turf.IsEmpty())
        {
            Rock->CreateMeshSection_LinearColor(1,Shelves.P,Shelves.Turf,Shelves.N,Shelves.UV,None,None,None,NoColour,NoTangent,false);
            if (auto* BaseMat=Asset<UMaterialInterface>(TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial")))
            {
                auto* Sod=UMaterialInstanceDynamic::Create(BaseMat,this);
                Sod->SetVectorParameterValue(TEXT("Color"),Hole.bAutumn ? FLinearColor(.19f,.14f,.035f) : FLinearColor(.065f,.18f,.024f));
                Rock->SetMaterial(1,Sod);
            }
        }
        if (!Hole.bBlock && !Hole.bCartoon)
        {
            FHqSkyFalls Falls;
            Falls.Build(Hole,Shelves);
            UE_LOG(LogHq,Display,TEXT("[HQ_CLIFF] waterfall triangles=%d"),Falls.Tri.Num()/3);
            if (!Falls.Tri.IsEmpty())
            {
                if (auto* CascadeMaterial=Asset<UMaterialInterface>(TEXT("/Game/SW/M_Waterfall.M_Waterfall")))
                {
                    auto* Ribbon=NewTerrainPart();
                    Ribbon->SetCastShadow(false);
                    Ribbon->CreateMeshSection_LinearColor(0,Falls.P,Falls.Tri,Falls.N,Falls.UV,None,None,None,NoColour,NoTangent,false);
                    Ribbon->SetMaterial(0,CascadeMaterial);
                }
            }
        }
        // Recess scanned outcrops into the continuous shell. Size from
        // actual mesh bounds, keeping every top below the putting surface.
        if (!Hole.bBlock && !Hole.bCartoon && !Shelves.CliffAnchors.IsEmpty())
        {
            auto* Scan=LoadObject<UStaticMesh>(nullptr,TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"),nullptr,LOAD_NoWarn|LOAD_Quiet);
            if (Scan)
            {
                const FBox Bounds=Scan->GetBoundingBox();
                const FVector Size=Bounds.GetSize();
                if (Size.GetMin()>1.)
                {
                    auto* Faces=AddPlants(Scan,0.f,0.f);
                    ApplyScannedMaterials(Faces);
                    TArray<FTransform> Instances;
                    FRandomStream Shape(740);
                    int32 Lowered=0;
                    for (int32 I : Shelves.CliffAnchors)
                    {
                        const FVector Out=Shelves.N[I+1].GetSafeNormal2D();
                        if (Out.IsNearlyZero()) continue;
                        // Follow the local shelf depth. Broad overlapping faces taper
                        // into the rock instead of hanging like equal length posts.
                        const FVector Lip=Shelves.P[I+2];
                        const double Drop=Lip.Z-Shelves.P[I+1].Z;
                        if (Drop<240.) continue;
                        const double H=FMath::Min(1480.,Drop*Shape.FRandRange(.56f,.98f));
                        const double Span=Shape.FRandRange(1340.f,2280.f);
                        const double Thick=Shape.FRandRange(510.f,820.f);
                        const FVector Scale=Size.X>Size.Y ? FVector(Span/Size.X,Thick/Size.Y,H/Size.Z) : FVector(Thick/Size.X,Span/Size.Y,H/Size.Z);
                        const FQuat Rotation=FRotator(0.,Out.Rotation().Yaw+(Size.X>Size.Y ? 90. : 0.)+Shape.FRandRange(-12.f,12.f),0.).Quaternion();
                        const FVector Mid=Lip-Out*(Thick*.31)-FVector(0,0,H*.5);
                        FTransform Placement(Rotation,Mid-Rotation.RotateVector(Bounds.GetCenter()*Scale),Scale);
                        const FBox Box=Bounds.TransformBy(Placement);
                        const double Ceiling=Shelves.LowestSurface(Box,Hole.MinX,Hole.MinZ,StepX,StepZ)-25.;
                        if (Box.Max.Z>Ceiling)
                        {
                            Placement.AddToTranslation(FVector(0,0,Ceiling-Box.Max.Z));
                            ++Lowered;
                        }
                        checkSlow(Bounds.TransformBy(Placement).Max.Z<=Ceiling+.01);
                        Instances.Add(Placement);
                    }
                    UE_LOG(LogHq,Display,TEXT("[HQ_CLIFF] stone=%d lowered=%d moss=%d"),Instances.Num(),Lowered,Cliff!=nullptr);
                    Faces->AddInstances(Instances,false,true,false);
                    // Classify planar warnings only after checking the actual
                    // instance transforms against the rendered terrain cells.
                    int32 Unsafe=0;
                    for (int32 Id=0; Id<Faces->GetInstanceCount(); ++Id)
                    {
                        FTransform Actual;
                        if (!Faces->GetInstanceTransform(Id,Actual,true)) { ++Unsafe; continue; }
                        const FBox WorldBox=Bounds.TransformBy(Actual);
                        const double Low=Shelves.LowestSurface(WorldBox,Hole.MinX,Hole.MinZ,StepX,StepZ);
                        if (WorldBox.Max.Z>Low-24.9) ++Unsafe;
                    }
                    if (!Unsafe) Faces->ComponentTags.Add(TEXT("BelowSkyTurf"));
                    UE_LOG(LogHq,Display,TEXT("[HQ_CLIFF] unsafe=%d"),Unsafe);
                }
            }
        }
		Rock->SetCastShadow(true);
	}
	// The floating course has open ocean beyond the last shelf.
	if (!bSkyShelves)
	{
		TArray<FVector> P, N;
		TArray<FVector2D> Uv, Map;
		TArray<int32> Tri;
		const int32 Round = Hole.ApronAround;
		for (int32 K = 0; K < Round * Hole.ApronRings; K++)
		{
			const float* A = Hole.Apron.GetData() + K * 3;
			const int32 RingIdx = (Round > 0) ? (K / Round) : 0;
			const float AY = bArchSculpt && !(Hole.IsReferenceStand() && Hole.bMeasuredApron) ? HqCourseArch::SculptApronHeight(Hole, A[0], A[2], A[1], RingIdx) : A[1];
			P.Add(Hq::ToUnreal(A[0], AY, A[2]));
			N.Add(FVector::ZeroVector);
			Uv.Add(bBlockGround ? FVector2D(A[0] / 32.0, A[2] / 32.0) : FVector2D(A[0], A[2]));
			Map.Add(FVector2D(-1, -1));
		}
		for (int32 R = 0; R < Hole.ApronRings - 1; R++)
		{
			for (int32 I = 0; I < Round; I++)
			{
				const int32 A = R * Round + I;
				const int32 B = R * Round + (I + 1) % Round;
				Tri.Append({ A, A + Round, B, B, A + Round, B + Round });
			}
		}
		// (whichever way a triangle runs, its side towards the sky is its front)
		for (int32 K = 0; K < Tri.Num(); K += 3)
		{
			FVector Face = FVector::CrossProduct(P[Tri[K + 2]] - P[Tri[K]], P[Tri[K + 1]] - P[Tri[K]]);
			if (Face.Z < 0)
			{
				Tri.Swap(K + 1, K + 2);
				Face = -Face;
			}
			for (int32 V = 0; V < 3; V++) N[Tri[K + V]] += Face;
		}
		for (FVector& V : N) V = V.GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
		Ground->CreateMeshSection_LinearColor(Section, P, Tri, N, Uv, Map, None, None, NoColour, NoTangent, false);
		if (ApronTurf) Ground->SetMaterial(Section, ApronTurf);
		else if (Turf) Ground->SetMaterial(Section, Turf);
	}
}

UHierarchicalInstancedStaticMeshComponent* AHqWorld::AddPlants(UStaticMesh* Mesh, float CullStartM, float CullEndM)
{
	UHierarchicalInstancedStaticMeshComponent* C = NewObject<UHierarchicalInstancedStaticMeshComponent>(this);
	C->SetupAttachment(RootComponent);
	C->SetMobility(EComponentMobility::Static);
	C->SetStaticMesh(Mesh);
	if (Hole.Season.Active || Hole.IsStylizedGolf()) ApplyScannedMaterials(C);
	C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	C->NumCustomDataFloats = 4;
	C->WorldPositionOffsetDisableDistance = 3000;
	C->bAffectDistanceFieldLighting = false;
	C->bReceivesDecals = false;
	C->SetCanEverAffectNavigation(false);
	if (CullEndM > 0) C->SetCullDistances((int32)(CullStartM * 100), (int32)(CullEndM * 100));
	C->RegisterComponent();
	HoleParts.Add(C);
	return C;
}

UInstancedSkinnedMeshComponent* AHqWorld::AddSkinnedPlants(USkeletalMesh* Mesh, float CullStartM, float CullEndM)
{
	UInstancedSkinnedMeshComponent* C = NewObject<UInstancedSkinnedMeshComponent>(this);
	C->SetupAttachment(RootComponent);
	C->SetMobility(EComponentMobility::Static);
	C->SetSkinnedAssetAndUpdate(Mesh);
	if (Hole.bSummerStudy && Hole.IsReferenceStand() && FParse::Param(FCommandLine::Get(),TEXT("RidgeCanopyCache")))
		C->ShadowCacheInvalidationBehavior = EShadowCacheInvalidationBehavior::Rigid;
	C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	C->bEnableUpdateRateOptimizations = true;
	// Bias LOD screen-size slightly so mid-distance trees keep crisp leaf clusters instead of dropping early to giant flat leaf-card LODs
	C->SetBoundsScale(1.85f);
	if (CullEndM > 0) C->SetCullDistances((int32)(CullStartM * 100), (int32)(CullEndM * 100));
	C->RegisterComponent();
	HoleParts.Add(C);
	return C;
}


namespace
{
	/**
	 * Optional local Megascans / Fab foliage auto-discovery (gitignored under /Game/Megascans and /Game/Fab).
	 * If the user has installed Megascans/Fab StaticMeshes locally on their machine, automatically prefer
	 * matching species meshes; otherwise seamlessly fall back to Swingworld's bundled CC0 /Game/SW/Meshes/SM_*.
	 */
	TArray<UStaticMesh*> FindLocalMegascansMeshes(const FString& Species)
	{
		static TMap<FString, TArray<TWeakObjectPtr<UStaticMesh>>> Cache;
		if (const TArray<TWeakObjectPtr<UStaticMesh>>* Found = Cache.Find(Species))
		{
			TArray<UStaticMesh*> Out;
			for (const TWeakObjectPtr<UStaticMesh>& Ptr : *Found)
			{
				if (UStaticMesh* M = Ptr.Get()) Out.Add(M);
			}
			// A previous hole may have released some or all of these meshes.
			// Reload the original variant set instead of returning a partial cache hit.
			if (Out.Num() == Found->Num()) return Out;
		}

		TArray<FString> Keywords;
		if (Species == TEXT("birch"))       Keywords = { TEXT("birch") };
		else if (Species == TEXT("oak") || Species == TEXT("sapling"))    Keywords = { TEXT("oak"), TEXT("beech"), TEXT("hornbeam") };
		else if (Species == TEXT("maple"))  Keywords = { TEXT("maple"), TEXT("alder"), TEXT("aspen") };
		else if (Species == TEXT("spruce")) Keywords = { TEXT("spruce"), TEXT("pine"), TEXT("fir") };
		else if (Species == TEXT("shrub"))  Keywords = { TEXT("shrub"), TEXT("fern"), TEXT("bramble") };
		else if (Species == TEXT("bush"))   Keywords = { TEXT("bush"), TEXT("hedge"), TEXT("heather"), TEXT("juniper") };
		else if (Species == TEXT("grass"))  Keywords = { TEXT("grass"), TEXT("fescue"), TEXT("meadow") };
		else if (Species == TEXT("lantern")) Keywords = { TEXT("lantern"), TEXT("toro"), TEXT("stone_lantern") };
		else if (Species == TEXT("torii"))   Keywords = { TEXT("torii"), TEXT("shrine_gate") };

		TArray<UStaticMesh*> Results;
		if (Keywords.Num() > 0 && FModuleManager::Get().IsModuleLoaded(TEXT("AssetRegistry")))
		{
			IAssetRegistry& Registry = FModuleManager::LoadModuleChecked<FAssetRegistryModule>(TEXT("AssetRegistry")).Get();
			TArray<FAssetData> Assets;
			for (const FName RootPath : { FName(TEXT("/Game/Megascans")), FName(TEXT("/Game/Fab")) })
			{
				TArray<FAssetData> Sub;
				Registry.GetAssetsByPath(RootPath, Sub, /*bRecursive=*/true);
				Assets.Append(Sub);
			}
			for (const FAssetData& Data : Assets)
			{
				if (Data.AssetClassPath.GetAssetName() != TEXT("StaticMesh")) continue;
				const FString Lower = (Data.PackagePath.ToString() + TEXT("/") + Data.AssetName.ToString()).ToLower();
				if (Lower.Contains(TEXT("billboard")) || Lower.Contains(TEXT("impostor")) ||
					Lower.Contains(TEXT("collision")) || Lower.Contains(TEXT("proxy")) ||
					Lower.Contains(TEXT("pivot")) || Lower.Contains(TEXT("_lod")))
				{
					continue;
				}
				bool bMatch = false;
				for (const FString& Kw : Keywords)
				{
					if (Lower.Contains(Kw)) { bMatch = true; break; }
				}
				if (!bMatch) continue;
				if (UStaticMesh* Mesh = Cast<UStaticMesh>(Data.GetAsset()))
				{
					// SWI-151: whole-scene Fab imports (e.g. French Chateau "Circle_001_Grass_0", a 21x34 m ground
					// patch) must never be mistaken for a grass clump / shrub and scattered thousands of times.
					const FVector Ext = Mesh->GetBoundingBox().GetSize();
					const double MaxDim = FMath::Max3(Ext.X, Ext.Y, Ext.Z);
					const double Limit = (Species == TEXT("grass")) ? 250.0 : 3000.0;
					if (MaxDim > Limit) continue;
					if (Lower.Contains(TEXT("/clubhouses/")) || Lower.Contains(TEXT("/coast/positano")) || Lower.Contains(TEXT("/voxel/")) || Lower.Contains(TEXT("grassmushrooms")) || Lower.Contains(TEXT("mushroom"))) continue;
					Results.AddUnique(Mesh);
					if (Results.Num() >= 4) break;
				}
			}
		}

		TArray<TWeakObjectPtr<UStaticMesh>> WeakList;
		for (UStaticMesh* M : Results) WeakList.Add(M);
		Cache.Add(Species, MoveTemp(WeakList));
		if (Results.Num() > 0)
		{
			UE_LOG(LogHq, Display, TEXT("Megascans/Fab auto-detected %d local mesh(es) for '%s'"), Results.Num(), *Species);
		}
		return Results;
	}
	/**
	 * Optional local Quixel Megaplant Library Nanite Foliage Assembly auto-discovery
	 * (gitignored under /Game/Megaplant_Library). Maps each logical Swingworld species slot
	 * to real UE 5.9 USkeletalMesh Nanite Assemblies (e.g. Tree_English_Oak_Forest_01_A..D),
	 * falling back cleanly to bundled CC0 StaticMeshes when not installed locally.
	 */
	TArray<USkeletalMesh*> FindLocalMegaplantAssemblies(const FString& Species)
	{
		static TMap<FString, TArray<TWeakObjectPtr<USkeletalMesh>>> Cache;
		if (const TArray<TWeakObjectPtr<USkeletalMesh>>* Found = Cache.Find(Species))
		{
			TArray<USkeletalMesh*> Out;
			for (const TWeakObjectPtr<USkeletalMesh>& Ptr : *Found)
			{
				if (USkeletalMesh* M = Ptr.Get()) Out.Add(M);
			}
			// A previous hole may have released some or all of these meshes.
			// Reload the original variant set instead of returning a partial cache hit.
			if (Out.Num() == Found->Num()) return Out;
		}

		// Curated multi-variant Nanite Foliage Assemblies (strictly selected species -> ~6-7 GB RAM on 24 GB Mac, zero clone repetition!)
		TArray<const TCHAR*> Paths;
		if (Species == TEXT("oak"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_English_Oak/Tree_English_Oak_Forest_01/Tree_English_Oak_Forest_01_A.Tree_English_Oak_Forest_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Hornbeam/Tree_Hornbeam_01/Tree_Hornbeam_01_A.Tree_Hornbeam_01_A"));
		}
		else if (Species == TEXT("maple"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Norway_Maple/Tree_Norway_Maple_Forest_01/Tree_Norway_Maple_Forest_01_A.Tree_Norway_Maple_Forest_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Rowan/Tree_Rowan_01/Tree_Rowan_01_A.Tree_Rowan_01_A"));
		}
		else if (Species == TEXT("birch"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Silver_Birch/Tree_Silver_Birch_01/Tree_Silver_Birch_01_A.Tree_Silver_Birch_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Ginkgo/Tree_Ginkgo_01/Tree_Ginkgo_01_A.Tree_Ginkgo_01_A"));
		}
		else if (Species == TEXT("spruce"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Norway_Spruce/Tree_Norway_Spruce_01/Tree_Norway_Spruce_01_A.Tree_Norway_Spruce_01_A"));
		}
		else if (Species == TEXT("pine"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_A.Tree_Baltic_Pine_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_B.Tree_Baltic_Pine_01_B"));
		}
		else if (Species == TEXT("sapling"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Norway_Maple/Tree_Norway_Maple_Saplings_01/Tree_Norway_Maple_Sapling_01_A.Tree_Norway_Maple_Sapling_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Common_Hazel/Tree_Common_Hazel_01/Tree_Common_Hazel_01_A.Tree_Common_Hazel_01_A"));
		}
		else if (Species == TEXT("understory"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Bracken_Fern/Plant_Bracken_Fern_01/Plant_Bracken_Fern_01_A.Plant_Bracken_Fern_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Bilberry/Plant_Bilberry_01/Plant_Bilberry_01_A.Plant_Bilberry_01_A"));
		}
		else if (Species == TEXT("ginkgo"))  Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Ginkgo/Tree_Ginkgo_01/Tree_Ginkgo_01_A.Tree_Ginkgo_01_A"));
		else if (Species == TEXT("rowan"))   Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Rowan/Tree_Rowan_01/Tree_Rowan_01_A.Tree_Rowan_01_A"));
		else if (Species == TEXT("shrub"))   Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Bracken_Fern/Plant_Bracken_Fern_01/Plant_Bracken_Fern_01_A.Plant_Bracken_Fern_01_A"));
		else if (Species == TEXT("bush"))    Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Heather/Shrub_Heather_01/Shrub_Heather_01_A.Shrub_Heather_01_A"));
		else if (Species == TEXT("bulrush")) Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Bulrush/Plant_Bulrush_01/Plant_Common_Bulrush_01_A.Plant_Common_Bulrush_01_A"));
		else if (Species == TEXT("dry_reed"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Dry_Common_Reeds/Plant_Dry_Common_Reeds_01/Plant_Dry_Common_Reed_A.Plant_Dry_Common_Reed_A"));
		}
		else if (Species == TEXT("spindle"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_European_Spindle/Shrub_European_Spindle_01/Shrub_European_Spindle_01_A.Shrub_European_Spindle_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_European_Spindle/Shrub_European_Spindle_01/Shrub_European_Spindle_01_B.Shrub_European_Spindle_01_B"));
		}
		else if (Species == TEXT("oak_shrub"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Huckleberry_Oak/Shrub_Huckleberry_Oak_01/Shrub_Huckleberry_Oak_01_A.Shrub_Huckleberry_Oak_01_A"));
		}
		else if (Species == TEXT("willow_shrub"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Arroyo_Willow/Shrub_Arroyo_Willow_01/Shrub_Arroyo_Willow_01_A.Shrub_Arroyo_Willow_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Arroyo_Willow/Shrub_Arroyo_Willow_01/Shrub_Arroyo_Willow_01_B.Shrub_Arroyo_Willow_01_B"));
		}
		else if (Species == TEXT("beech"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_European_Beech/Tree_European_Beech_01/Tree_European_Beech_01_A.Tree_European_Beech_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_European_Beech/Tree_European_Beech_01/Tree_European_Beech_01_B.Tree_European_Beech_01_B"));
		}
		else if (Species == TEXT("fern"))    Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Bracken_Fern/Plant_Bracken_Fern_01/Plant_Bracken_Fern_01_A.Plant_Bracken_Fern_01_A"));
		else if (Species == TEXT("aleppo"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Aleppo_Pine/Tree_Aleppo_Pine_01/Tree_Aleppo_Pine_01_A.Tree_Aleppo_Pine_01_A"));
		}
		else if (Species == TEXT("cedar"))
		{
			// Fast, wind-sculpted coastal pine & cypress canopy mix (avoids Himalayan Cedar DDC stall)
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Aleppo_Pine/Tree_Aleppo_Pine_01/Tree_Aleppo_Pine_01_A.Tree_Aleppo_Pine_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Baltic_Pine/Tree_Baltic_Pine_01/Tree_Baltic_Pine_01_A.Tree_Baltic_Pine_01_A"));
		}
		else if (Species == TEXT("cypress"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Japanese_Cypress/Tree_Japanese_Cypress_01/Tree_Japanese_Cypress_01_A.Tree_Japanese_Cypress_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Japanese_Cypress/Tree_Japanese_Cypress_01/Tree_Japanese_Cypress_01_B.Tree_Japanese_Cypress_01_B"));
		}
		else if (Species == TEXT("yoshino_cherry"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Yoshino_Cherry/Tree_Yoshino_Cherry_01/Tree_Yoshino_Cherry_01_A.Tree_Yoshino_Cherry_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Yoshino_Cherry/Tree_Yoshino_Cherry_01/Tree_Yoshino_Cherry_01_B.Tree_Yoshino_Cherry_01_B"));
		}
		else if (Species == TEXT("bamboo"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Giant_Bamboo/Tree_Giant_Bamboo_01/Tree_Giant_Bamboo_01_A.Tree_Giant_Bamboo_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Giant_Bamboo/Tree_Giant_Bamboo_01/Tree_Giant_Bamboo_01_B.Tree_Giant_Bamboo_01_B"));
		}
		else if (Species == TEXT("lavender"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Lavender/Plant_Lavender_01/Plant_Lavender_01_A.Plant_Lavender_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Lavender/Plant_Lavender_01/Plant_Lavender_01_B.Plant_Lavender_01_B"));
		}
		else if (Species == TEXT("juniper")) Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Utah_Juniper/Tree_Utah_Juniper_01/Tree_Utah_Juniper_01_A.Tree_Utah_Juniper_01_A"));
		else if (Species == TEXT("coastal_sapling"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Utah_Juniper/Tree_Utah_Juniper_01/Tree_Utah_Juniper_01_A.Tree_Utah_Juniper_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Beach_Rose/Shrub_Beach_Rose_01/Shrub_Beach_Rose_01_A.Shrub_Beach_Rose_01_A"));
		}
		else if (Species == TEXT("coastal_understory"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Beach_Rose/Shrub_Beach_Rose_01/Shrub_Beach_Rose_01_A.Shrub_Beach_Rose_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Heather/Shrub_Heather_01/Shrub_Heather_01_A.Shrub_Heather_01_A"));
		}
		else if (Species == TEXT("heath_sapling"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Giant_Bamboo/Tree_Giant_Bamboo_01/Tree_Giant_Bamboo_01_A.Tree_Giant_Bamboo_01_A"));
			Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Lavender/Plant_Lavender_01/Plant_Lavender_01_A.Plant_Lavender_01_A"));
		}
		else if (Species == TEXT("beach_rose")) Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Beach_Rose/Shrub_Beach_Rose_01/Shrub_Beach_Rose_01_A.Shrub_Beach_Rose_01_A"));
		else if (Species == TEXT("sand_verbena")) Paths.Add(TEXT("/Game/Megaplant_Library/Plant_Sand_Verbena/Plant_Sand_Verbena_01/Plant_Sand_Verbena_01_A.Plant_Sand_Verbena_01_A"));
		else if (Species == TEXT("heather")) Paths.Add(TEXT("/Game/Megaplant_Library/Shrub_Heather/Shrub_Heather_01/Shrub_Heather_01_A.Shrub_Heather_01_A"));
		else if (Species == TEXT("cottonwood"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Cottonwood/Tree_Cottonwood_01/Tree_Cottonwood_01_A.Tree_Cottonwood_01_A"));
		}
		else if (Species == TEXT("medlar"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Japanese_Medlar/Tree_Japanese_Medlar_01/Tree_Japanese_Medlar_01_A.Tree_Japanese_Medlar_01_A"));
		}
		else if (Species == TEXT("spruce"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Nordmann_Fir/Tree_Nordmann_Fir_01/Tree_Nordmann_Fir_01_A.Tree_Nordmann_Fir_01_A"));
		}
		else if (Species == TEXT("birch"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_European_Ash/Tree_European_Ash_01/Tree_European_Ash_01_A.Tree_European_Ash_01_A"));
		}
		else if (Species == TEXT("willow"))
		{
			Paths.Add(TEXT("/Game/Megaplant_Library/Tree_Goat_Willow/Tree_Goat_Willow_01/Tree_Goat_Willow_01_A.Tree_Goat_Willow_01_A"));
		}

		TArray<USkeletalMesh*> Results;
		for (const TCHAR* AssetPath : Paths)
		{
			if (USkeletalMesh* Mesh = LoadObject<USkeletalMesh>(nullptr, AssetPath, nullptr, LOAD_NoWarn | LOAD_Quiet))
			{
				Results.Add(Mesh);
			}
		}

		TArray<TWeakObjectPtr<USkeletalMesh>> WeakList;
		for (USkeletalMesh* M : Results) WeakList.Add(M);
		Cache.Add(Species, MoveTemp(WeakList));
		if (Results.Num() > 0)
		{
			UE_LOG(LogHq, Display, TEXT("Megaplant Library loaded %d curated Nanite Assemblies for '%s'"), Results.Num(), *Species);
		}
		return Results;
	}

	/** Apply physically-based botanical seasonal colors, backlit Subsurface Scattering, AO depth & leaf roughness to Megaplant MA_Foliage_Trees materials. */
	void ApplyMegaplantSeasonTint(UInstancedSkinnedMeshComponent* Comp, USkeletalMesh* Mesh, const FString& Species, int32 VariantIdx, bool bAutumn, bool bMixedStand = false, bool bSummerCrown = false, FVector TowardSun = FVector::UpVector, bool bSeasonal = false)
	{
		if (!Comp || !Mesh) return;

		const bool bConifer = (Species == TEXT("spruce") || Species == TEXT("pine")
			|| Species == TEXT("aleppo") || Species == TEXT("cypress")
			|| Species == TEXT("cedar") || Species == TEXT("juniper")
			|| Species == TEXT("spruce") || Species == TEXT("medlar")
			|| Species == TEXT("coastal_sapling"));
		FLinearColor BaseTint(0.88f, 0.88f, 0.88f, 1.f);
		FLinearColor SeasonCol1(0.62f, 0.28f, 0.03f, 1.f);
		FLinearColor SeasonCol2(0.42f, 0.10f, 0.02f, 1.f);
		FLinearColor TransTint(0.95f, 0.56f, 0.12f, 1.f);
		float SeasonStr = bAutumn ? 0.90f : 0.0f;
		float TintBaseWeight = 0.0f;
		float AoStrength = 1.38f;
		float RoughStrength = 0.84f;

		if (bConifer)
		{
			// Override Season Color 1/2 with deep Nordic evergreen pine/spruce tones so global MPC Season Strength never browns conifers!
			static const FLinearColor ConiferS1[4] = {
				FLinearColor(0.016f, 0.135f, 0.052f, 1.f),
				FLinearColor(0.012f, 0.108f, 0.046f, 1.f),
				FLinearColor(0.022f, 0.155f, 0.058f, 1.f),
				FLinearColor(0.015f, 0.120f, 0.050f, 1.f),
			};
			static const FLinearColor ConiferS2[4] = {
				FLinearColor(0.008f, 0.072f, 0.030f, 1.f),
				FLinearColor(0.006f, 0.058f, 0.026f, 1.f),
				FLinearColor(0.011f, 0.084f, 0.034f, 1.f),
				FLinearColor(0.008f, 0.066f, 0.028f, 1.f),
			};
			SeasonCol1 = ConiferS1[VariantIdx % 4];
			SeasonCol2 = ConiferS2[VariantIdx % 4];
			const bool bCoastEvergreen = (Species == TEXT("aleppo") || Species == TEXT("cypress") || Species == TEXT("cedar") || Species == TEXT("juniper") || Species == TEXT("coastal_sapling"));
			if (bCoastEvergreen)
			{
				// Deep dark Monterey-cypress / coastal pine emerald in Unreal linear space (rich shadow depth, zero neon!)
				static const FLinearColor CoastBase[4] = {
					FLinearColor(0.032f, 0.168f, 0.068f, 1.f),
					FLinearColor(0.040f, 0.188f, 0.074f, 1.f),
					FLinearColor(0.026f, 0.148f, 0.062f, 1.f),
					FLinearColor(0.046f, 0.195f, 0.066f, 1.f),
				};
				BaseTint = CoastBase[VariantIdx % 4];
				TransTint = FLinearColor(0.028f, 0.155f, 0.050f, 1.f);
				TintBaseWeight = 0.70f;
				AoStrength = 1.68f;
				RoughStrength = 0.90f;
			}
			else
			{
				BaseTint = FLinearColor(0.075f, 0.24f, 0.11f, 1.f);
				TransTint = FLinearColor(0.045f, 0.18f, 0.075f, 1.f);
				TintBaseWeight = 0.76f;
				AoStrength = 1.65f;
				RoughStrength = 0.88f;
			}
			SeasonStr = 0.0f;
		}
		else if (Species == TEXT("yoshino_cherry"))
		{
			// Luminous sunlit pink-white Japanese Yoshino Sakura blossoms (never muddy brown or green!)
			static const FLinearColor SakuraBase[4] = {
				FLinearColor(0.96f, 0.44f, 0.58f, 1.f),
				FLinearColor(1.02f, 0.56f, 0.68f, 1.f),
				FLinearColor(0.88f, 0.36f, 0.50f, 1.f),
				FLinearColor(1.00f, 0.50f, 0.64f, 1.f),
			};
			BaseTint = SakuraBase[VariantIdx % 4];
			SeasonCol1 = BaseTint;
			SeasonCol2 = BaseTint * 0.80f;
			TransTint = FLinearColor(1.12f, 0.58f, 0.72f, 1.f);
			TintBaseWeight = 0.76f;
			SeasonStr = 0.0f;
			AoStrength = 1.28f;
			RoughStrength = 0.78f;
		}
		else if (Species == TEXT("lavender"))
		{
			// Rich cool violet-purple spring lavender banks (stays vibrant purple under warm golden sun!)
			static const FLinearColor LavBase[4] = {
				FLinearColor(0.22f, 0.08f, 0.72f, 1.f),
				FLinearColor(0.28f, 0.12f, 0.82f, 1.f),
				FLinearColor(0.18f, 0.07f, 0.64f, 1.f),
				FLinearColor(0.25f, 0.10f, 0.76f, 1.f),
			};
			BaseTint = LavBase[VariantIdx % 4];
			SeasonCol1 = BaseTint;
			SeasonCol2 = BaseTint * 0.72f;
			TransTint = FLinearColor(0.34f, 0.15f, 0.88f, 1.f);
			TintBaseWeight = 0.76f;
			SeasonStr = 0.0f;
			AoStrength = 1.38f;
			RoughStrength = 0.84f;
		}
		else if (Species == TEXT("beach_rose"))
		{
			// Vibrant sunlit rose-magenta & blossom-pink wildflower shrub banks
			static const FLinearColor RoseBase[4] = {
				FLinearColor(0.84f, 0.16f, 0.44f, 1.f),
				FLinearColor(0.96f, 0.34f, 0.58f, 1.f),
				FLinearColor(0.74f, 0.12f, 0.38f, 1.f),
				FLinearColor(0.92f, 0.44f, 0.66f, 1.f),
			};
			BaseTint = RoseBase[VariantIdx % 4];
			SeasonCol1 = BaseTint;
			SeasonCol2 = BaseTint * 0.78f;
			TransTint = FLinearColor(1.04f, 0.36f, 0.62f, 1.f);
			TintBaseWeight = 0.74f;
			SeasonStr = 0.0f;
			AoStrength = 1.32f;
			RoughStrength = 0.80f;
		}
		else if (Species == TEXT("bamboo"))
		{
			// Lush fresh emerald Japanese Giant Bamboo
			static const FLinearColor BamBase[4] = {
				FLinearColor(0.048f, 0.22f, 0.062f, 1.f),
				FLinearColor(0.062f, 0.26f, 0.072f, 1.f),
				FLinearColor(0.040f, 0.19f, 0.054f, 1.f),
				FLinearColor(0.058f, 0.24f, 0.066f, 1.f),
			};
			BaseTint = BamBase[VariantIdx % 4];
			SeasonCol1 = BaseTint;
			SeasonCol2 = BaseTint * 0.70f;
			TransTint = FLinearColor(0.088f, 0.34f, 0.072f, 1.f);
			TintBaseWeight = 0.64f;
			SeasonStr = 0.0f;
			AoStrength = 1.50f;
			RoughStrength = 0.84f;
		}
		else if (!bAutumn)
		{
			// Natural deep Nordic summer & heathland foliage in linear space (ZERO radioactive lime!)
			const bool bHeatherLike = (Species == TEXT("heather") || Species == TEXT("beach_rose") || Species == TEXT("coastal_understory") || Species == TEXT("bush"));
			if (bHeatherLike)
			{
				BaseTint = FLinearColor(0.22f, 0.42f, 0.12f, 1.f);
				TransTint = FLinearColor(0.24f, 0.46f, 0.10f, 1.f);
				TintBaseWeight = 0.64f;
				AoStrength = 0.82f;
			}
			else
			{
				static const FLinearColor SumBase[4] = {
					FLinearColor(0.32f, 0.68f, 0.14f, 1.f), // lush sunlit birch emerald
					FLinearColor(0.46f, 0.76f, 0.16f, 1.f), // warm spring lime maple
					FLinearColor(0.24f, 0.58f, 0.12f, 1.f), // deep vibrant Nordic oak
					FLinearColor(0.40f, 0.66f, 0.15f, 1.f), // sunlit golden-green canopy
				};
				BaseTint = SumBase[VariantIdx % 4];
				TransTint = FLinearColor(0.32f, 0.62f, 0.12f, 1.f);
				TintBaseWeight = 0.74f;
				AoStrength = 0.62f;
			}
			SeasonStr = 0.0f;
			RoughStrength = 0.88f;
		}
		else if (Species == TEXT("oak"))
		{
			static const FLinearColor S1[4] = {
				FLinearColor(0.74f, 0.44f, 0.04f, 1.f), // warm golden-ochre oak/hornbeam
				FLinearColor(0.38f, 0.34f, 0.05f, 1.f), // late-autumn Nordic olive-bronze
				FLinearColor(0.62f, 0.24f, 0.03f, 1.f), // rich russet copper oak
				FLinearColor(0.78f, 0.52f, 0.06f, 1.f), // sunlit honey-amber hornbeam
			};
			static const FLinearColor S2[4] = {
				FLinearColor(0.42f, 0.20f, 0.02f, 1.f),
				FLinearColor(0.18f, 0.20f, 0.03f, 1.f),
				FLinearColor(0.34f, 0.10f, 0.02f, 1.f),
				FLinearColor(0.46f, 0.26f, 0.03f, 1.f),
			};
			SeasonCol1 = S1[VariantIdx % 4];
			SeasonCol2 = S2[VariantIdx % 4];
			BaseTint = FLinearColor(0.92f, 0.62f, 0.24f, 1.f);
			TransTint = FLinearColor(1.05f, 0.52f, 0.08f, 1.f);
			TintBaseWeight = 0.42f;
		}
		else if (Species == TEXT("maple") || Species == TEXT("rowan"))
		{
			static const FLinearColor S1[4] = {
				FLinearColor(0.66f, 0.09f, 0.02f, 1.f),
				FLinearColor(0.76f, 0.22f, 0.02f, 1.f),
				FLinearColor(0.78f, 0.44f, 0.03f, 1.f),
				FLinearColor(0.56f, 0.11f, 0.02f, 1.f),
			};
			static const FLinearColor S2[4] = {
				FLinearColor(0.38f, 0.04f, 0.01f, 1.f),
				FLinearColor(0.50f, 0.10f, 0.01f, 1.f),
				FLinearColor(0.52f, 0.18f, 0.02f, 1.f),
				FLinearColor(0.34f, 0.05f, 0.01f, 1.f),
			};
			SeasonCol1 = S1[VariantIdx % 4];
			SeasonCol2 = S2[VariantIdx % 4];
			BaseTint = FLinearColor(0.95f, 0.42f, 0.16f, 1.f);
			TransTint = FLinearColor(1.18f, 0.34f, 0.05f, 1.f);
			TintBaseWeight = 0.48f;
		}
		else if (Species == TEXT("birch") || Species == TEXT("ginkgo"))
		{
			static const FLinearColor S1[4] = {
				FLinearColor(0.88f, 0.62f, 0.04f, 1.f), // radiant Nordic autumn gold
				FLinearColor(0.82f, 0.54f, 0.04f, 1.f), // rich honey-gold birch/ginkgo
				FLinearColor(0.92f, 0.70f, 0.07f, 1.f), // bright sunlit yellow ginkgo
				FLinearColor(0.76f, 0.46f, 0.04f, 1.f), // warm amber birch
			};
			static const FLinearColor S2[4] = {
				FLinearColor(0.52f, 0.28f, 0.03f, 1.f),
				FLinearColor(0.46f, 0.22f, 0.02f, 1.f),
				FLinearColor(0.56f, 0.34f, 0.04f, 1.f),
				FLinearColor(0.42f, 0.20f, 0.02f, 1.f),
			};
			SeasonCol1 = S1[VariantIdx % 4];
			SeasonCol2 = S2[VariantIdx % 4];
			BaseTint = FLinearColor(0.95f, 0.72f, 0.18f, 1.f);
			TransTint = FLinearColor(1.15f, 0.76f, 0.12f, 1.f);
			TintBaseWeight = 0.40f;
		}
		else if (Species == TEXT("shrub") || Species == TEXT("fern") || Species == TEXT("understory"))
		{
			static const FLinearColor S1[4] = {
				FLinearColor(0.56f, 0.26f, 0.04f, 1.f),
				FLinearColor(0.44f, 0.18f, 0.03f, 1.f),
				FLinearColor(0.48f, 0.30f, 0.06f, 1.f),
				FLinearColor(0.58f, 0.16f, 0.03f, 1.f),
			};
			SeasonCol1 = S1[VariantIdx % 4];
			SeasonCol2 = S1[(VariantIdx + 1) % 4] * 0.65f;
			BaseTint = FLinearColor(0.86f, 0.54f, 0.20f, 1.f);
			TransTint = FLinearColor(0.92f, 0.46f, 0.10f, 1.f);
			TintBaseWeight = 0.45f;
		}
		else if (Species == TEXT("bush"))
		{
			static const FLinearColor S1[4] = {
				FLinearColor(0.52f, 0.26f, 0.44f, 1.f),
				FLinearColor(0.58f, 0.30f, 0.38f, 1.f),
				FLinearColor(0.54f, 0.28f, 0.12f, 1.f),
				FLinearColor(0.46f, 0.26f, 0.10f, 1.f),
			};
			SeasonCol1 = S1[VariantIdx % 4];
			SeasonCol2 = S1[(VariantIdx + 2) % 4] * 0.72f;
			BaseTint = FLinearColor(0.82f, 0.68f, 0.76f, 1.f);
			TransTint = FLinearColor(0.75f, 0.42f, 0.55f, 1.f);
			TintBaseWeight = 0.35f;
		}
		else
		{
			return;
		}

		// Keep some summer pigment in late-turning crowns. Avoid an even
		// orange wash across the canopy when lit from behind.
		if (bAutumn && SeasonStr > 0.f)
		{
			constexpr float Progress[] = {0.94f, 0.79f, 0.99f, 0.67f};
			constexpr float Mixed[] = {0.33f, 0.77f, 0.96f, 0.48f, 0.66f};
			if (bMixedStand)
			{
				// Less light from shaded leaves than translucent ones at the crown.
				SeasonCol1 *= 0.77f;
				SeasonCol2 *= 0.58f;
				TransTint *= 0.75f;
			}
			SeasonStr *= bMixedStand ? Mixed[VariantIdx % 5] : Progress[VariantIdx % 4];
			TransTint.R *= 0.82f;
			TransTint.B += 0.035f;
		}

		// In the pilot override seasonal pigment separately from transmission.
		// Retain the scan's surface detail, especially on woody material slots.
		if (bSummerCrown && !bConifer)
		{
			static const FLinearColor Leaf[] = {
				{0.122f,0.217f,0.041f}, {0.219f,0.316f,0.065f},
				{0.084f,0.188f,0.053f}, {0.167f,0.241f,0.046f}
			};
			BaseTint = Leaf[VariantIdx % 4];
			SeasonCol1 = BaseTint;
			SeasonCol2 = BaseTint*0.68f;
			SeasonStr = 0.f;
			TintBaseWeight = 0.48f;
			TransTint = BaseTint*1.15f;
			AoStrength = 1.15f;
		}

		const TArray<FSkeletalMaterial>& Mats = Mesh->GetMaterials();
		for (int32 MIdx = 0; MIdx < Mats.Num(); MIdx++)
		{
			const FString MatName = Mats[MIdx].MaterialInterface ? Mats[MIdx].MaterialInterface->GetName() : FString();
			const FString SlotName = Mats[MIdx].MaterialSlotName.ToString();
			const FString Combined = (MatName + TEXT(" ") + SlotName).ToLower();
			if (bSummerCrown && Mats[MIdx].MaterialInterface &&
				FParse::Param(FCommandLine::Get(),TEXT("HqTraceLeaves")))
			{
				UMaterialInterface* Material = Mats[MIdx].MaterialInterface;
				UE_LOG(LogHq,Display,TEXT("[HQ_LEAF] %s %s slot=%s material=%s"),
					*Species,*Mesh->GetName(),*SlotName,*MatName);
				TArray<FMaterialParameterInfo> Params;
				TArray<FGuid> Ids;
				Material->GetAllScalarParameterInfo(Params,Ids);
				for (const auto& Info : Params)
				{
					float Value = 0.f;
					if (Material->GetScalarParameterValue(Info,Value))
						UE_LOG(LogHq,Display,TEXT("[HQ_LEAF] %s=%.4f"),*Info.Name.ToString(),Value);
				}
				Params.Reset();
				Ids.Reset();
				Material->GetAllVectorParameterInfo(Params,Ids);
				for (const auto& Info : Params)
				{
					FLinearColor Value;
					if (Material->GetVectorParameterValue(Info,Value))
						UE_LOG(LogHq,Display,TEXT("[HQ_LEAF] %s=%s"),*Info.Name.ToString(),*Value.ToString());
				}
#if WITH_EDITOR
				Params.Reset();
				Ids.Reset();
				Material->GetAllStaticSwitchParameterInfo(Params,Ids);
				for (const auto& Info : Params)
				{
					bool Value = false;
					FGuid Id;
					if (Material->GetStaticSwitchParameterValue(Info,Value,Id))
						UE_LOG(LogHq,Display,TEXT("[HQ_LEAF] switch %s=%d"),*Info.Name.ToString(),int32(Value));
				}
#endif
				Params.Reset();
				Ids.Reset();
				Material->GetAllTextureParameterInfo(Params,Ids);
				for (const auto& Info : Params)
				{
					UTexture* Value = nullptr;
					if (Material->GetTextureParameterValue(Info,Value) && Value)
						UE_LOG(LogHq,Display,TEXT("[HQ_LEAF] %s=%s"),*Info.Name.ToString(),*Value->GetName());
				}
			}
			if (Combined.Contains(TEXT("bark")) || Combined.Contains(TEXT("trunk")) || Combined.Contains(TEXT("stem"))) continue;
			if (bSummerCrown && (Combined.Contains(TEXT("wood")) || Combined.Contains(TEXT("branch")))) continue;
			if (bSummerCrown && Species==TEXT("spruce") && Combined.Contains(TEXT("foliage")) && Mats[MIdx].MaterialInterface
				&& (FParse::Param(FCommandLine::Get(),TEXT("HqNeedleKey")) || FParse::Param(FCommandLine::Get(),TEXT("HqNeedleGrey"))))
			{
				UTexture* Atlas = nullptr;
				auto* Diagnostic = LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/SW/M_NeedleDiagnostics.M_NeedleDiagnostics"));
				if (Diagnostic && Mats[MIdx].MaterialInterface->GetTextureParameterValue(FMaterialParameterInfo(TEXT("Base Color")),Atlas) && Atlas)
				{
					const bool Key = FParse::Param(FCommandLine::Get(),TEXT("HqNeedleKey"));
					auto* Instance = UMaterialInstanceDynamic::Create(Diagnostic,Comp);
					Instance->SetTextureParameterValue(TEXT("Scan"),Atlas);
					if (Key) Instance->SetVectorParameterValue(TEXT("KeyColour"),FLinearColor(1.0f,0.f,1.0f));
					else Instance->SetVectorParameterValue(TEXT("Diffuse"),FLinearColor(.18f,.18f,.18f));
					Comp->SetMaterial(MIdx,Instance);
					UE_LOG(LogHq,Display,TEXT("[HQ_NEEDLE] key=%d atlas=%s"),int32(Key),*Atlas->GetName());
					continue;
				}
			}
			if (bSummerCrown && !bConifer && Combined.Contains(TEXT("foliage")) && Mats[MIdx].MaterialInterface
				&& (bSeasonal || FParse::Param(FCommandLine::Get(),TEXT("HqCrownLight"))))
			{
				UTexture* Scan = nullptr;
				UMaterialInterface* Probe = LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/SW/M_SummerCrownProbe.M_SummerCrownProbe"));
				if (Probe && Mats[MIdx].MaterialInterface->GetTextureParameterValue(FMaterialParameterInfo(TEXT("Base Color")),Scan) && Scan)
				{
					const FBox Bounds = Mesh->GetImportedBounds().GetBox();
					const FVector Size = Bounds.GetSize();
					UMaterialInstanceDynamic* Study = UMaterialInstanceDynamic::Create(Probe,Comp);
					Study->SetTextureParameterValue(TEXT("Scan"),Scan);
					Study->SetVectorParameterValue(TEXT("SunDir"),TowardSun);
					const FLinearColor Tone = Species == TEXT("birch") ? FLinearColor(0.062f,0.125f,0.02f)
						: Species == TEXT("maple") ? FLinearColor(0.048f,0.112f,0.017f) : FLinearColor(0.042f,0.1f,0.017f);
					Study->SetVectorParameterValue(TEXT("LeafTone"),Tone);
					Study->SetVectorParameterValue(TEXT("CrownCentre"),FVector(Bounds.GetCenter().X,Bounds.GetCenter().Y,Bounds.Min.Z+0.615*Size.Z));
					Study->SetVectorParameterValue(TEXT("CrownRadii"),FVector(0.475*Size.X,0.475*Size.Y,0.36*Size.Z));
					Comp->SetMaterial(MIdx,Study);
					UE_LOG(LogHq,Display,TEXT("[HQ_STUDY] crown=%s scan=%s"),*Mesh->GetName(),*Scan->GetName());
					continue;
				}
			}
			if (UMaterialInstanceDynamic* Mid = Comp->CreateAndSetMaterialInstanceDynamic(MIdx))
			{
				Mid->SetScalarParameterValue(TEXT("Season Strength"), SeasonStr);
				Mid->SetVectorParameterValue(TEXT("Season Color 1"), SeasonCol1);
				Mid->SetVectorParameterValue(TEXT("Season Color 2"), SeasonCol2);
				Mid->SetScalarParameterValue(TEXT("Tint BaseColor"), TintBaseWeight);
				Mid->SetVectorParameterValue(TEXT("BaseColor Tint"), BaseTint);
				Mid->SetVectorParameterValue(TEXT("BaseColor Tint Leaves"), BaseTint);
				Mid->SetScalarParameterValue(TEXT("Tint Translucency"), 0.32f);
				Mid->SetVectorParameterValue(TEXT("Translucency Tint"), TransTint);
				Mid->SetVectorParameterValue(TEXT("Translucency Tint Leaves"), TransTint);
				Mid->SetScalarParameterValue(TEXT("AO Strength"), AoStrength);
				Mid->SetScalarParameterValue(TEXT("AO Min"), 0.14f);
				Mid->SetScalarParameterValue(TEXT("Roughness Leaves Strength"), FMath::Max(RoughStrength, 0.93f));
				Mid->SetScalarParameterValue(TEXT("Specular Leaves"), 0.15f);
			}
		}
	}
}

void AHqWorld::BuildPlants()
{
	Hole.LandmarkExclusions.Reset();
	// Pass 6: Register tee-box & active midday sun-ray shadow guard BEFORE dedicated course builders too!
	{
		Hole.AddLandmarkExclusion(Hole.Tee.X, Hole.Tee.Z, 21.0f);
		const FVector2D SunXZ(Hole.Sun.X, Hole.Sun.Z);
		const float SunLen = SunXZ.Size();
		if (SunLen > 0.05f)
		{
			const FVector2D ToSun = SunXZ / SunLen;
			Hole.AddLandmarkExclusion(Hole.Tee.X + ToSun.X * 14.f, Hole.Tee.Z + ToSun.Y * 14.f, 17.f);
			Hole.AddLandmarkExclusion(Hole.Tee.X + ToSun.X * 27.f, Hole.Tee.Z + ToSun.Y * 27.f, 16.f);
			Hole.AddLandmarkExclusion(Hole.Tee.X + ToSun.X * 40.f, Hole.Tee.Z + ToSun.Y * 40.f, 15.f);
			Hole.AddLandmarkExclusion(Hole.Tee.X + ToSun.X * 52.f, Hole.Tee.Z + ToSun.Y * 52.f, 13.f);
			// Pass 6 R3: Also clear 12m behind tee along sun ray so zero vertical trunk shadow bars cross the tee!
			const FVector2D FwdTee(FMath::Sin(Hole.TeeHeading), -FMath::Cos(Hole.TeeHeading));
			Hole.AddLandmarkExclusion(Hole.Tee.X - FwdTee.X * 10.f + ToSun.X * 8.f, Hole.Tee.Z - FwdTee.Y * 10.f + ToSun.Y * 8.f, 18.f);
		}
	}
	// Run dedicated course/mini-game world builders first so Hole.LandmarkExclusions prevents trees clipping into cliffs/castles/ruins
	if (Hole.Course == TEXT("cliff-coast") && Hole.SurfaceRes > 0)
	{
		HqCliffCoast::Build(this, Hole, HoleParts, CliffCoastViews);
	}
	if (Hole.Course == TEXT("magic-golf") && !Hole.Key.StartsWith(TEXT("wind-gate/")))
	{
		HqMagicGolf::Build(this, Hole, HoleParts, MagicGolfViews);
	}
	if (Hole.Course == TEXT("autumn-ridge") && Hole.SurfaceRes > 0)
	{
		HqAutumnRidge::Build(this, Hole, HoleParts, AutumnRidgeViews);
	}
	if (Hole.Course == TEXT("old-heath") && Hole.SurfaceRes > 0)
	{
		HqOldHeath::Build(this, Hole, HoleParts, OldHeathViews);
	}
	if (HqThemedWorlds::IsThemedCourse(Hole.Course) && Hole.SurfaceRes > 0)
	{
		HqThemedWorlds::Build(this, Hole, HoleParts);
	}
	if (HqMiniGames::IsMiniGame(Hole.Course) && Hole.SurfaceRes > 0)
	{
		HqMiniGames::Build(this, Hole, HoleParts);
	}

	const float Pad = 95.f;
	const float NearMinX = Hole.MinX - Pad, NearMaxX = Hole.MinX + Hole.Width + Pad;
	const float NearMinZ = Hole.MinZ - Pad, NearMaxZ = Hole.MinZ + Hole.Depth + Pad;

	if (Hole.Course == TEXT("space-hop")) return;
	// Pass 4: Universal tee-box & sun-ray shadow exclusion zone so zero tree canopies cast dark shadows over the tee/ball
	{
		Hole.AddLandmarkExclusion(Hole.Tee.X, Hole.Tee.Z, 16.5f);
		const FVector2D SunXZ(Hole.Sun.X, Hole.Sun.Z);
		const float SunLen = SunXZ.Size();
		if (SunLen > 0.05f)
		{
			const FVector2D ToSun = SunXZ / SunLen;
			Hole.AddLandmarkExclusion(Hole.Tee.X + ToSun.X * 14.f, Hole.Tee.Z + ToSun.Y * 14.f, 14.f);
			Hole.AddLandmarkExclusion(Hole.Tee.X + ToSun.X * 26.f, Hole.Tee.Z + ToSun.Y * 26.f, 12.f);
		}
	}
	const bool bVoxelFoliage = Hole.bBlock || (!Hole.bCartoon && (Hole.Course == TEXT("block-kingdom") || Hole.Course == TEXT("block-valley")));
		if (Hole.bCartoon && !bVoxelFoliage)
		{
			// Vibrant Kids-card stylised cartoon trees (lush multi-puff crowns + warm cinnamon trunks + colourful flowers — ZERO dark realistic conifers!)
			UStaticMesh* SphM = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"), nullptr, LOAD_NoWarn | LOAD_Quiet);
			UStaticMesh* CylM = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder"), nullptr, LOAD_NoWarn | LOAD_Quiet);
			UMaterialInterface* BaseM = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
			auto MakeCartMat = [&](const FColor& Col) -> UMaterialInterface*
			{
				if (!BaseM) return nullptr;
				UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(BaseM, this);
				M->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(Col));
				return M;
			};
			if (SphM && CylM && BaseM)
			{
				const FColor CrownCols[6] = {
					FColor(56, 178, 62),   // lush emerald
					FColor(102, 206, 58),  // sunlit spring lime
					FColor(44, 154, 78),   // vibrant meadow green
					FColor(248, 198, 52),  // sunny golden blossom
					FColor(246, 128, 174), // cheerful cherry pink
					FColor(248, 132, 54),  // warm apricot orange
				};
				const FColor FlwCols[3] = {
					FColor(255, 118, 176),
					FColor(255, 220, 68),
					FColor(124, 186, 255),
				};
				UMaterialInterface* TrunkMat = MakeCartMat(FColor(148, 92, 52));
				TArray<UInstancedStaticMeshComponent*> CrownISMs;
				TArray<TArray<FTransform>> CrownXfs;
				for (int32 ci = 0; ci < 6; ++ci)
				{
					UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(this);
					C->SetupAttachment(RootComponent);
					C->SetMobility(EComponentMobility::Static);
					C->SetStaticMesh(SphM);
					const uint32 RGB = GetHqWorldFrame(Hole.Course).Grove[ci];
					const FColor GroveColour((RGB >> 16) & 255, (RGB >> 8) & 255, RGB & 255);
					C->SetMaterial(0, MakeCartMat(Hole.IsStylizedGolf() ? GroveColour : CrownCols[ci]));
					if (Hole.IsStylizedGolf()) C->ComponentTags.Add(TEXT("RidgeCanopy"));
					C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
					C->SetCastShadow(Hole.IsStylizedGolf());
					C->RegisterComponent();
					HoleParts.Add(C);
					CrownISMs.Add(C);
					CrownXfs.AddDefaulted();
				}
				UInstancedStaticMeshComponent* TrunkISM = NewObject<UInstancedStaticMeshComponent>(this);
				TrunkISM->SetupAttachment(RootComponent);
				TrunkISM->SetMobility(EComponentMobility::Static);
				TrunkISM->SetStaticMesh(CylM);
				TrunkISM->SetMaterial(0, TrunkMat);
				TrunkISM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				TrunkISM->SetCastShadow(false);
				TrunkISM->RegisterComponent();
				HoleParts.Add(TrunkISM);
				TArray<FTransform> TrunkXfs;
				TArray<UInstancedStaticMeshComponent*> FlwISMs;
				TArray<TArray<FTransform>> FlwXfs;
				for (int32 fi = 0; fi < 3; ++fi)
				{
					UInstancedStaticMeshComponent* FC = NewObject<UInstancedStaticMeshComponent>(this);
					FC->SetupAttachment(RootComponent);
					FC->SetMobility(EComponentMobility::Static);
					FC->SetStaticMesh(SphM);
					FC->SetMaterial(0, MakeCartMat(FlwCols[fi]));
					FC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
					FC->SetCastShadow(false);
					FC->RegisterComponent();
					HoleParts.Add(FC);
					FlwISMs.Add(FC);
					FlwXfs.AddDefaulted();
				}

				for (int32 K = 0; K + Hole.PlantFloats <= Hole.Plants.Num(); K += Hole.PlantFloats)
				{
					const float* T = Hole.Plants.GetData() + K;
					const int32 PKind = (int32)T[0];
					const bool bPLow = (PKind >= 0 && PKind < Hole.PlantNames.Num()) && (Hole.PlantNames[PKind] == TEXT("shrub") || Hole.PlantNames[PKind] == TEXT("bush"));
					if (Hole.IsInsideLandmarkExclusion(T[1], T[3], 3.5f)) continue;
					const float GroundY = (T[1] >= Hole.MinX && T[1] <= Hole.MinX + Hole.Width && T[3] >= Hole.MinZ && T[3] <= Hole.MinZ + Hole.Depth)
						? HqCourseArch::DrawnGroundHeight(Hole, T[1], T[3]) : T[2];
					const int32 Hsh = FMath::Abs(FMath::RoundToInt(T[1] * 37.f + T[3] * 19.f));
					// Group fruit trees spatially. Keep the centre of every playable trunk.
					const bool bStyledGrove = Hole.IsStylizedGolf();
					if (bStyledGrove && bPLow && Hsh % 4 != 0) continue;
					if (bPLow)
					{
						if (!Hole.IsClearOfPlayable(T[1], T[3], 5.0f)) continue;
						const float R = FMath::Clamp(T[4] * 0.48f, 0.55f, 1.45f);
						const int32 Ci = Hsh % 3;
						CrownXfs[Ci].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(T[1], GroundY + R * 0.42f, T[3]), FVector(R * 1.15f, R * 1.15f, R * 0.85f)));
						FlwXfs[Hsh % 3].Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(T[1] + 0.35f, GroundY + R * 0.82f, T[3] - 0.25f), FVector(0.42f, 0.42f, 0.32f)));
					}
					else
					{
						const float TH = FMath::Clamp(T[4] * 0.96f, 9.5f, 21.5f);
						const float TrunkH = TH * 0.32f;
						const float TrunkR = FMath::Clamp(TH * 0.082f, 0.65f, 1.55f);
						TrunkXfs.Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(T[1], GroundY + TrunkH * 0.5f - 0.35f, T[3]), FVector(TrunkR, TrunkR, TrunkH)));
						// Dense overlapping 5-lobe Pixar/Kids-card stylised canopy (80% lush greens, 20% cheerful blossom/gold!)
						const int32 Grove = FMath::Abs(FMath::FloorToInt(T[1]/29.f)*17 + FMath::FloorToInt(T[3]/22.f)*31);
						const int32 PalIdx = bStyledGrove && Hole.Course == TEXT("autumn-ridge") && Grove%3 != 0 ? 3+Hsh%3 : bStyledGrove ? (Grove % 5 == 0 ? 3 + Grove % 3 : (Grove + Hsh % 2) % 3) : (Hsh % 10 < 8) ? (Hsh % 3) : (3 + (Hsh % 3));
						const float CR = TH * 0.48f;
						const bool bSpire = bStyledGrove && (Hole.Course==TEXT("magic-golf") || Hole.Course==TEXT("block-kingdom") || Hole.Course==TEXT("old-heath"));
						const bool bUmbrella = bStyledGrove && (Hole.Course==TEXT("dino-safari") || Hole.Course==TEXT("horse-golf") || Hole.Course==TEXT("cliff-coast"));
						const FVector CBase = Hq::ToUnreal(T[1], GroundY + TrunkH + CR * 0.36f, T[3]);
						CrownXfs[PalIdx].Add(FTransform(FRotator::ZeroRotator, CBase, bSpire ? FVector(CR*.85,CR*.85,CR*(1.55+.18*(Hsh%4))) : bUmbrella ? FVector(CR*1.52,CR*1.52,CR*(.68+.12*(Hsh%3))) : bStyledGrove ? FVector(CR * (1.04f + .16f * (Hsh % 4)), CR * (1.08f + .15f * (Grove % 4)), CR * (0.94f + .21f * (Hsh % 5))) : FVector(CR * 1.25f, CR * 1.25f, CR * 0.98f)));
						const float Ang1 = (Hsh % 360) * 0.017453f;
						// Distinct layered, forked and spreading crowns within each grove.
						if (bStyledGrove && Hsh%5 == 1)
							CrownXfs[PalIdx].Add(FTransform(FRotator::ZeroRotator, CBase + FVector(0,0,CR*59.), FVector(CR*.90,CR*.90,CR*.92)));
						for (int32 lobe = 0; lobe < (bStyledGrove ? (Hsh%5 == 0 ? 3 : Hsh%5 == 2 ? 2 : 0) : 4); ++lobe)
						{
							const float LA = Ang1 + lobe * (bStyledGrove ? (Hsh%5 == 0 ? 2.0944f : UE_PI) : 1.5708f);
							const float ZOff = (lobe % 2 == 0) ? (-CR * 16.f) : (CR * 22.f);
							const float LR = CR * ((lobe % 2 == 0) ? 0.92f : 0.80f);
							const FVector LobeAt = CBase + FVector(FMath::Cos(LA) * CR * 54.f, FMath::Sin(LA) * CR * 54.f, ZOff);
							if (bStyledGrove && !Hole.IsClearOfPlayable(LobeAt.Y*0.01,-LobeAt.X*0.01, LR*0.5f+6.f)) continue;
							CrownXfs[PalIdx].Add(FTransform(FRotator::ZeroRotator, LobeAt, FVector(LR, LR, LR * 0.86f)));
						}
					}
				}
				if (TrunkXfs.Num() > 0) { TrunkISM->AddInstances(TrunkXfs, false, true, false); TrunkISM->MarkRenderStateDirty(); }
				for (int32 ci = 0; ci < 6; ++ci)
					if (CrownXfs[ci].Num() > 0) { CrownISMs[ci]->AddInstances(CrownXfs[ci], false, true, false); CrownISMs[ci]->MarkRenderStateDirty(); }
				for (int32 fi = 0; fi < 3; ++fi)
					if (FlwXfs[fi].Num() > 0) { FlwISMs[fi]->AddInstances(FlwXfs[fi], false, true, false); FlwISMs[fi]->MarkRenderStateDirty(); }
			}
		}
	for (int32 Kind = 0; !Hole.bCartoon && Kind < Hole.PlantNames.Num(); Kind++)
	{
		const FString& Name = Hole.PlantNames[Kind];
		const bool bLow = Name == TEXT("shrub") || Name == TEXT("bush");
		// p4: the bright magenta bush on Autumn Ridge tee view goes
		if (Hole.Course == TEXT("autumn-ridge") && !Hole.bCartoon && !Hole.bBlock && Name == TEXT("bush")) continue;

		// Priority 0: True Unreal HQ PBR Voxel Foliage for Block style & Block courses!
		if (bVoxelFoliage)
		{
			TArray<UStaticMesh*> VoxelMeshes;
			auto TryAddVox = [&](const TCHAR* Path)
			{
				if (UStaticMesh* M = LoadObject<UStaticMesh>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet))
					VoxelMeshes.Add(M);
			};
			if (bLow)
			{
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Bush_Wild.SM_Bush_Wild"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Bush_Lilac.SM_Bush_Lilac"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Lavender.SM_Flowers_Lavender"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Daisy.SM_Flowers_Daisy"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Blue.SM_Flowers_Blue"));
			}
			else if (Hole.bAutumn || Hole.Course == TEXT("autumn-ridge") || Hole.Course == TEXT("zombie-garden"))
			{
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_A.SM_Oak_A"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_B.SM_Oak_B"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_A.SM_Birch_A"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_B.SM_Birch_B"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_AppleTree.SM_AppleTree"));
				TryAddVox(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_S_B.SM_Pine_S_B"));
			}
			else if (Name == TEXT("spruce"))
			{
				TryAddVox(TEXT("/Game/VoxelWinter/Meshes/SM_Pine_S_B.SM_Pine_S_B"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_B.SM_Oak_B"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_B.SM_Birch_B"));
			}
			else if (Name == TEXT("birch"))
			{
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_A.SM_Birch_A"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_B.SM_Birch_B"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_AppleTree.SM_AppleTree"));
			}
			else
			{
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_A.SM_Oak_A"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_B.SM_Oak_B"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_AppleTree.SM_AppleTree"));
				TryAddVox(TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_A.SM_Birch_A"));
			}

			if (VoxelMeshes.Num() > 0)
			{
				TArray<UHierarchicalInstancedStaticMeshComponent*> VNear, VFar;
				TArray<TArray<FTransform>> XNear, XFar;
				TArray<FBox> VBoxes;
				for (UStaticMesh* VM : VoxelMeshes)
				{
					VBoxes.Add(VM->GetBoundingBox());
					UHierarchicalInstancedStaticMeshComponent* HN = AddPlants(VM, 0.f, 0.f);
					HN->SetCastShadow(!bLow);
					VNear.Add(HN);
					UHierarchicalInstancedStaticMeshComponent* HF = AddPlants(VM, 0.f, 1200.f);
					HF->SetCastShadow(false);
					VFar.Add(HF);
					XNear.AddDefaulted();
					XFar.AddDefaulted();
				}
				for (int32 K = 0; K + Hole.PlantFloats <= Hole.Plants.Num(); K += Hole.PlantFloats)
				{
					const float* T = Hole.Plants.GetData() + K; if (Hole.IsInsideLandmarkExclusion(T[1], T[3], 3.5f)) continue;
					if ((int32)T[0] != Kind) continue;
					if (bLow && !Hole.IsClearOfPlayable(T[1], T[3], 5.0f)) continue;
					const int32 V = FMath::Abs(FMath::RoundToInt(T[1] * 31.f + T[3] * 17.f)) % VoxelMeshes.Num();
					const FBox& B = VBoxes[V];
					const double BoxH = FMath::Max(30.0, B.Max.Z - B.Min.Z);
					const double TargetH = bLow ? FMath::Clamp((double)T[4] * 0.72, 1.1, 3.2) : FMath::Clamp((double)T[4] * 0.88, 6.5, 16.5);
					const double Scale = (TargetH * 100.0) / BoxH;
					const float GroundY = (T[1] >= Hole.MinX && T[1] <= Hole.MinX + Hole.Width && T[3] >= Hole.MinZ && T[3] <= Hole.MinZ + Hole.Depth)
						? HqCourseArch::DrawnGroundHeight(Hole, T[1], T[3]) : T[2];
					const float RootSink = bLow ? 0.12f : 0.45f;
					FVector At = Hq::ToUnreal(T[1], GroundY - RootSink, T[3]);
					At.Z += -B.Min.Z * Scale;
					const FRotator Turn(0.f, FMath::RadiansToDegrees(T[6]), 0.f);
					const float DistSqTee = FMath::Square(T[1] - Hole.Tee.X) + FMath::Square(T[3] - Hole.Tee.Z);
				const bool bNoTeeShadow = (Hole.Course == TEXT("magic-golf") && DistSqTee < 68.f * 68.f);
				const bool bNear = !bNoTeeShadow && (T[1] >= NearMinX && T[1] <= NearMaxX && T[3] >= NearMinZ && T[3] <= NearMaxZ);
					(bNear ? XNear[V] : XFar[V]).Add(FTransform(Turn, At, FVector(Scale, Scale, Scale)));
				}
				for (int32 V = 0; V < VoxelMeshes.Num(); V++)
				{
					if (XNear[V].Num() > 0) { VNear[V]->AddInstances(XNear[V], false, true, false); VNear[V]->MarkRenderStateDirty(); }
					if (XFar[V].Num() > 0) { VFar[V]->AddInstances(XFar[V], false, true, false); VFar[V]->MarkRenderStateDirty(); }
					if (!bLow && Hole.bBlock && Hole.IsStylizedGolf())
					{
						TrackTrees(VNear[V],XNear[V]);
						TrackTrees(VFar[V],XFar[V]);
					}
				}
				continue;
			}
		}
		const bool bClearClubhouse = Hole.Arch.HasFeature(TEXT("clubhouse-lodge"));
		float ClubX = 0.f, ClubZ = 0.f;
		if (bClearClubhouse)
		{
			const FVector2D FwdC = (FVector2D(Hole.Pin.X, Hole.Pin.Z) - FVector2D(Hole.Tee.X, Hole.Tee.Z)).GetSafeNormal();
			const FVector2D RightC(-FwdC.Y, FwdC.X);
			float BackOff = 38.f, SideOff = -36.f;
			if (Hole.Arch.ClubhouseSide == TEXT("right")) { BackOff = 38.f; SideOff = 38.f; }
			else if (Hole.Arch.ClubhouseSide == TEXT("behind-green")) { BackOff = 50.f; SideOff = 10.f; }
			ClubX = Hole.Pin.X + FwdC.X * BackOff + RightC.X * SideOff;
			ClubZ = Hole.Pin.Z + FwdC.Y * BackOff + RightC.Y * SideOff;
		}

		// Priority 0: Real Imported Fab Palms (Alexandra, Tropical & Chinese Fan Palms under /Game/Fab/Palms/)
		if (Name == TEXT("palm"))
		{
			static const TCHAR* PalmPaths[] = {
				TEXT("/Game/Fab/Palms/Alexandra_Palm/ukgkcilia_tier_1/StaticMeshes/SM_ukgkcilia_VarA.SM_ukgkcilia_VarA"),
				TEXT("/Game/Fab/Palms/Alexandra_Palm/ukgkcilia_tier_1/StaticMeshes/SM_ukgkcilia_VarB.SM_ukgkcilia_VarB"),
				TEXT("/Game/Fab/Palms/Alexandra_Palm/ukgkcilia_tier_1/StaticMeshes/SM_ukgkcilia_VarC.SM_ukgkcilia_VarC"),
				TEXT("/Game/Fab/Palms/Tropical_Palm/rkqjj_tier_1/StaticMeshes/SM_rkqjj_VarA.SM_rkqjj_VarA"),
				TEXT("/Game/Fab/Palms/Tropical_Palm/rkqjj_tier_1/StaticMeshes/SM_rkqjj_VarC.SM_rkqjj_VarC"),
				TEXT("/Game/Fab/Palms/Chinese_Fan_Palm/ud4geejja_tier_1/StaticMeshes/SM_ud4geejja_VarA.SM_ud4geejja_VarA"),
			};
			TArray<UStaticMesh*> PalmMeshes;
			for (const TCHAR* PP : PalmPaths)
			{
				if (UStaticMesh* PM = LoadObject<UStaticMesh>(nullptr, PP, nullptr, LOAD_NoWarn | LOAD_Quiet)) PalmMeshes.Add(PM);
			}
			if (PalmMeshes.Num() > 0)
			{
				TArray<UHierarchicalInstancedStaticMeshComponent*> PNear, PFar;
				TArray<FBox> PBoxes;
				TArray<TArray<FTransform>> XNear, XFar;
				for (UStaticMesh* PM : PalmMeshes)
				{
					PBoxes.Add(PM->GetBoundingBox());
					UHierarchicalInstancedStaticMeshComponent* HN = AddPlants(PM, 0.f, 0.f);
					HN->SetCastShadow(true);
					PNear.Add(HN);
					UHierarchicalInstancedStaticMeshComponent* HF = AddPlants(PM, 0.f, 1100.f);
					HF->SetCastShadow(false);
					PFar.Add(HF);
					XNear.AddDefaulted();
					XFar.AddDefaulted();
				}
				for (int32 K = 0; K + Hole.PlantFloats <= Hole.Plants.Num(); K += Hole.PlantFloats)
				{
					const float* T = Hole.Plants.GetData() + K; if (Hole.IsInsideLandmarkExclusion(T[1], T[3], 3.5f)) continue;
					if ((int32)T[0] != Kind) continue;
					const int32 V = FMath::Abs(FMath::RoundToInt(T[1] * 31.f + T[3] * 17.f)) % PalmMeshes.Num();
					const FBox& B = PBoxes[V];
					const double BoxH = FMath::Max(50.0, B.Max.Z - B.Min.Z);
					const bool bFanPalm = (V == PalmMeshes.Num() - 1 && PalmMeshes.Num() >= 6);
					const double TargetH = bFanPalm ? FMath::Clamp((double)T[4] * 0.45, 3.8, 7.2) : FMath::Clamp((double)T[4] * 0.92, 8.0, 17.5);
					const double Scale = (TargetH * 100.0) / BoxH;
					const float GroundY = (T[1] >= Hole.MinX && T[1] <= Hole.MinX + Hole.Width && T[3] >= Hole.MinZ && T[3] <= Hole.MinZ + Hole.Depth)
						? HqCourseArch::DrawnGroundHeight(Hole, T[1], T[3]) : T[2];
					// Slope-aware root sinking so zero palms ever float on coastal cliffs or canyon slopes
					float Slope = 0.f;
					if (T[1] >= Hole.MinX + 2.f && T[1] <= Hole.MinX + Hole.Width - 2.f && T[3] >= Hole.MinZ + 2.f && T[3] <= Hole.MinZ + Hole.Depth - 2.f)
					{
						const float Sx = FMath::Abs(Hole.HeightAt(T[1] + 1.5f, T[3]) - Hole.HeightAt(T[1] - 1.5f, T[3])) / 3.f;
						const float Sz = FMath::Abs(Hole.HeightAt(T[1], T[3] + 1.5f) - Hole.HeightAt(T[1], T[3] - 1.5f)) / 3.f;
						Slope = FMath::Max(Sx, Sz);
					}
					const float RootSink = 0.30f + Slope * 1.15f;
					FVector At = Hq::ToUnreal(T[1], GroundY - RootSink, T[3]);
					At.Z += -B.Min.Z * Scale;
					const float LeanDeg = FMath::Clamp(T[7] * 38.f, -14.f, 14.f);
					const FRotator Turn(LeanDeg * 0.7f, FMath::RadiansToDegrees(T[6]), LeanDeg * 0.45f);
					const bool bNear = (T[1] >= NearMinX && T[1] <= NearMaxX && T[3] >= NearMinZ && T[3] <= NearMaxZ);
					(bNear ? XNear[V] : XFar[V]).Add(FTransform(Turn, At, FVector(Scale * T[5], Scale * T[5], Scale)));
				}
				for (int32 V = 0; V < PalmMeshes.Num(); V++)
				{
					if (XNear[V].Num() > 0) { PNear[V]->AddInstances(XNear[V], false, true, false); PNear[V]->MarkRenderStateDirty(); }
					if (XFar[V].Num() > 0) { PFar[V]->AddInstances(XFar[V], false, true, false); PFar[V]->MarkRenderStateDirty(); }
				}
				continue;
			}
		}

		// Priority 1: Local Quixel Megaplant Library Nanite Foliage Assemblies (gitignored /Game/Megaplant_Library)
		FString BiomeSpecies = Name;
		if (Hole.Course == TEXT("cliff-coast"))
		{
			if (Name == TEXT("spruce")) BiomeSpecies = TEXT("aleppo");
			else if (Name == TEXT("birch")) BiomeSpecies = Hole.bAutumn ? TEXT("birch") : TEXT("aleppo");
			else if (Name == TEXT("oak")) BiomeSpecies = Hole.bAutumn ? TEXT("oak") : TEXT("cedar");
			else if (Name == TEXT("maple")) BiomeSpecies = TEXT("cypress");
			else if (Name == TEXT("shrub")) BiomeSpecies = TEXT("beach_rose");
			else if (Name == TEXT("bush")) BiomeSpecies = TEXT("heather");
		}
		else if (Hole.Course == TEXT("old-heath"))
		{
			// Authentic Scottish Highlands: hardy Scots pine, highland spruce, golden birch, windswept oak, bracken fern & purple heather!
			if (Name == TEXT("maple")) BiomeSpecies = TEXT("oak");
			else if (Name == TEXT("spruce")) BiomeSpecies = TEXT("pine");
			else if (Name == TEXT("birch")) BiomeSpecies = TEXT("birch");
			else if (Name == TEXT("oak")) BiomeSpecies = TEXT("oak");
			else if (Name == TEXT("shrub")) BiomeSpecies = TEXT("fern");
			else if (Name == TEXT("bush")) BiomeSpecies = TEXT("heather");
		}
		else if (Hole.Course == TEXT("dino-safari"))
		{
			// Lush prehistoric broad-canopy jungle: Massive Cottonwood giants, glossy broad Medlar, Giant Bamboo groves & deep Cypress + Ferns
			if (Name == TEXT("oak")) BiomeSpecies = TEXT("cottonwood");
			else if (Name == TEXT("maple")) BiomeSpecies = TEXT("medlar");
			else if (Name == TEXT("birch")) BiomeSpecies = TEXT("bamboo");
			else if (Name == TEXT("spruce")) BiomeSpecies = TEXT("cypress");
			else if (Name == TEXT("shrub")) BiomeSpecies = TEXT("fern");
			else if (Name == TEXT("bush")) BiomeSpecies = TEXT("fern");
		}
		else if (Hole.Course == TEXT("pirate-island"))
		{
			// Breezy tropical island groves: Broad glossy Medlar evergreens, sculptural umbrella Aleppo Pines, Giant Bamboo & Goat Willow
			if (Name == TEXT("oak")) BiomeSpecies = TEXT("medlar");
			else if (Name == TEXT("maple")) BiomeSpecies = TEXT("aleppo");
			else if (Name == TEXT("birch")) BiomeSpecies = TEXT("bamboo");
			else if (Name == TEXT("spruce")) BiomeSpecies = TEXT("willow");
			else if (Name == TEXT("shrub")) BiomeSpecies = TEXT("fern");
			else if (Name == TEXT("bush")) BiomeSpecies = TEXT("beach_rose");
		}
		else if (Hole.Course == TEXT("magic-golf"))
		{
			// Majestic cathedral alpine forest: Towering Norway Spruce, dense Japanese Cypress, lush evergreen Medlar, sculptural Aleppo Pine & Lavender
			if (Name == TEXT("spruce")) BiomeSpecies = TEXT("spruce");
			else if (Name == TEXT("maple")) BiomeSpecies = TEXT("cypress");
			else if (Name == TEXT("oak")) BiomeSpecies = TEXT("medlar");
			else if (Name == TEXT("birch")) BiomeSpecies = TEXT("aleppo");
			else if (Name == TEXT("shrub")) BiomeSpecies = TEXT("fern");
			else if (Name == TEXT("bush")) BiomeSpecies = TEXT("lavender");
		}
		else if (Hole.Course == TEXT("candy-land"))
		{
			// Cotton-candy blossom trees & pastel meadow blooms
			if (Name == TEXT("oak") || Name == TEXT("maple") || Name == TEXT("birch") || Name == TEXT("spruce")) BiomeSpecies = TEXT("yoshino_cherry");
			else if (Name == TEXT("shrub")) BiomeSpecies = TEXT("beach_rose");
			else if (Name == TEXT("bush")) BiomeSpecies = TEXT("lavender");
		}
		else if (Hole.Course == TEXT("__disabled_legacy_horse-golf__"))
		{
			// Sunlit Swedish midsummer pasture: birch, oak, willow & meadow wildflowers
			if (Name == TEXT("birch")) BiomeSpecies = TEXT("birch");
			else if (Name == TEXT("oak")) BiomeSpecies = TEXT("oak");
			else if (Name == TEXT("maple")) BiomeSpecies = TEXT("willow");
			else if (Name == TEXT("spruce")) BiomeSpecies = TEXT("spruce");
			else if (Name == TEXT("shrub")) BiomeSpecies = TEXT("lavender");
			else if (Name == TEXT("bush")) BiomeSpecies = TEXT("fern");
		}
		else if (Hole.Course == TEXT("giant-garden"))
		{
			// Towering ancient botanical redwood/oak/bamboo & giant fern valley (true ant-scale!)
			if (Name == TEXT("oak")) BiomeSpecies = TEXT("oak");
			else if (Name == TEXT("maple")) BiomeSpecies = TEXT("maple");
			else if (Name == TEXT("birch")) BiomeSpecies = TEXT("bamboo");
			else if (Name == TEXT("spruce")) BiomeSpecies = TEXT("spruce");
			else if (Name == TEXT("shrub") || Name == TEXT("bush")) BiomeSpecies = TEXT("fern");
		}
		else if (Hole.Course == TEXT("__disabled_legacy_zombie-garden__"))
		{
			// Suburban backyard oak/willow/cypress framing our bright whimsical garden
			if (Name == TEXT("oak")) BiomeSpecies = TEXT("oak");
			else if (Name == TEXT("maple")) BiomeSpecies = TEXT("willow");
			else if (Name == TEXT("birch")) BiomeSpecies = TEXT("birch");
			else if (Name == TEXT("spruce")) BiomeSpecies = TEXT("cypress");
			else if (Name == TEXT("shrub")) BiomeSpecies = TEXT("fern");
			else if (Name == TEXT("bush")) BiomeSpecies = TEXT("lavender");
		}
		else if (Hole.Course == TEXT("__disabled_legacy_robot-golf__"))
		{
			// Clean sculpted solar-punk park cypress & ginkgo
			if (Name == TEXT("spruce") || Name == TEXT("oak")) BiomeSpecies = TEXT("cypress");
			else if (Name == TEXT("maple") || Name == TEXT("birch")) BiomeSpecies = TEXT("ginkgo");
			else if (Name == TEXT("shrub") || Name == TEXT("bush")) BiomeSpecies = TEXT("lavender");
		}
		const TArray<USkeletalMesh*> LocalMegaplants = FindLocalMegaplantAssemblies(BiomeSpecies);
		if (LocalMegaplants.Num() > 0)
		{
			// Multi-variant meshes x 2 tint buckets each -> rich species diversity & zero silhouette clones!
			const int32 NumMeshes = LocalMegaplants.Num();
			const int32 TintsPerMesh = !bLow ? 2 : 1;
			const int32 Buckets = NumMeshes * TintsPerMesh;
			TArray<UInstancedSkinnedMeshComponent*> SkNear, SkFar;
			TArray<FBox> SkBoxes;
			for (int32 V = 0; V < Buckets; V++)
			{
				USkeletalMesh* SM = LocalMegaplants[V % NumMeshes];
				SkBoxes.Add(SM->GetImportedBounds().GetBox());
				const bool bSprays = SM->GetName()==TEXT("Tree_Norway_Spruce_01_A") &&
					FParse::Param(FCommandLine::Get(),TEXT("RidgeSprays"));
				if (!bLow && Hole.bSummerStudy && Hole.IsReferenceStand() &&
					(bSprays || FParse::Param(FCommandLine::Get(),TEXT("RidgeCrowns"))))
				{
					const FString Path = FString::Printf(TEXT("/Game/RidgeCrowns/V%d/%s.%s"),bSprays ? 2 : 1,*SM->GetName(),*SM->GetName());
					if (auto* Local = LoadObject<USkeletalMesh>(nullptr,*Path,nullptr,LOAD_NoWarn | LOAD_Quiet))
					{
						SM = Local;
						if (V < NumMeshes) UE_LOG(LogHq,Display,TEXT("[RidgeCrown] %s"),*Path);
					}
				}
				if (V < NumMeshes && !bLow && Hole.bSummerStudy && FParse::Param(FCommandLine::Get(),TEXT("HqTraceStems")))
				{
					const FVector Size = SkBoxes.Last().GetSize();
					UE_LOG(LogHq,Display,TEXT("[HQ_STAND] native=%s,%.5f,%.5f,%.5f"),*SM->GetName(),Size.X,Size.Y,Size.Z);
				}
#if WITH_EDITOR
				if (V < NumMeshes && !bLow && Hole.bSummerStudy && Hole.IsReferenceStand() &&
					FParse::Param(FCommandLine::Get(),TEXT("HqTraceLeaves")))
				{
					const auto& Assembly = SM->GetNaniteSettings().NaniteAssemblyData;
					TArray<int32> Counts;
					Counts.Init(0,Assembly.Parts.Num());
					int32 Relative = 0;
					FBox3f Points(ForceInit);
					for (const auto& Node : Assembly.Nodes)
					{
						if (Counts.IsValidIndex(Node.PartIndex)) Counts[Node.PartIndex]++;
						if (Node.TransformSpace == ENaniteAssemblyNodeTransformSpace::BoneRelative) ++Relative;
						else Points += Node.Transform.GetTranslation();
					}
					UE_LOG(LogHq,Display,TEXT("[HQ_LEAF] assembly %s parts=%d nodes=%d relative=%d points=%s"),
						*SM->GetName(),Counts.Num(),Assembly.Nodes.Num(),Relative,*Points.ToString());
					for (int32 Part=0; Part<Counts.Num(); ++Part)
						UE_LOG(LogHq,Display,TEXT("[HQ_LEAF] part %d x%d %s"),Part,Counts[Part],
							*Assembly.Parts[Part].MeshObjectPath.ToString());
				}
#endif
				UInstancedSkinnedMeshComponent* WNear = AddSkinnedPlants(SM, bLow ? 160.f : 0.f, bLow ? 220.f : 0.f);
				WNear->SetCastShadow(!bLow);
				const bool bCourseAutumn = Hole.bAutumn || (Hole.Course == TEXT("zombie-garden"));
				ApplyMegaplantSeasonTint(WNear, SM, BiomeSpecies, V, bCourseAutumn, Hole.IsReferenceStand(),
					!bLow && ((Hole.Season.Active && !Hole.bAutumn) || Hole.bSummerStudy), Hq::Direction(Hole.Sun).GetSafeNormal(), Hole.Season.Active);
				SkNear.Add(WNear);

				UInstancedSkinnedMeshComponent* WFar = AddSkinnedPlants(SM, bLow ? 180.f : 0.f, bLow ? 240.f : 1100.f);
				WFar->SetCastShadow(false);
				if (Hole.IsReferenceStand() && Hole.bSummerStudy)
				{
					for (int32 Slot=0; Slot<WNear->GetNumMaterials(); ++Slot)
						WFar->SetMaterial(Slot,WNear->GetMaterial(Slot));
				}
				else
				{
					ApplyMegaplantSeasonTint(WFar, SM, BiomeSpecies, V, bCourseAutumn, Hole.IsReferenceStand(),
					!bLow && ((Hole.Season.Active && !Hole.bAutumn) || Hole.bSummerStudy), Hq::Direction(Hole.Sun).GetSafeNormal(), Hole.Season.Active);
				}
				if (!bLow && Hole.IsReferenceStand())
				{
					WNear->ComponentTags.Add(TEXT("StandNear"));
					WFar->ComponentTags.Add(TEXT("StandFar"));
				}
				SkFar.Add(WFar);
			}
			TArray<TArray<FTransform>> WhereNear, WhereFar;
			WhereNear.SetNum(Buckets);
			WhereFar.SetNum(Buckets);
			for (int32 K = 0; K + Hole.PlantFloats <= Hole.Plants.Num(); K += Hole.PlantFloats)
			{
				const float* T = Hole.Plants.GetData() + K; if (Hole.IsInsideLandmarkExclusion(T[1], T[3], 3.5f)) continue;
				if ((int32)T[0] != Kind) continue;
				if (!bLow && (Hole.Course == TEXT("dino-safari") || Hole.Course == TEXT("pirate-island") || Hole.Course == TEXT("magic-golf")))
				{
					const float TeeClr = (Hole.Course == TEXT("magic-golf")) ? 30.0f : 18.0f; if (FMath::Square(T[1] - Hole.Tee.X) + FMath::Square(T[3] - Hole.Tee.Z) < TeeClr * TeeClr) continue;
				}
				if (bLow)
				{
					if (!Hole.IsClearOfPlayable(T[1], T[3], 5.0f)) continue;
					if (FMath::Square(T[1] - Hole.Tee.X) + FMath::Square(T[3] - Hole.Tee.Z) < 16.5f * 16.5f ||
						FMath::Square(T[1] - Hole.Pin.X) + FMath::Square(T[3] - Hole.Pin.Z) < 14.5f * 14.5f) continue;
					if (Hole.SurfaceRes > 0)
					{
						const float Su = (T[1] - Hole.MinX) / Hole.Width;
						const float Sv = (T[3] - Hole.MinZ) / Hole.Depth;
						if (Su > 0.f && Su < 1.f && Sv > 0.f && Sv < 1.f)
						{
							const int32 SIdx = (FMath::FloorToInt(Sv * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(Su * Hole.SurfaceRes)) * 4;
							const float TeD = (Hole.SurfaceA[SIdx + 3] - 128) / 10.f;
							const float FwD = (Hole.SurfaceA[SIdx] - 128) / 10.f;
							if (TeD < 2.5f || FwD < 1.2f) continue;
						}
					}
				}
				if (bClearClubhouse && !bLow && FMath::Square(T[1] - ClubX) + FMath::Square(T[3] - ClubZ) < 42.f * 42.f) continue;
				const int32 Hash = FMath::Abs(FMath::RoundToInt(T[1] * 13.7f + T[3] * 29.3f)) + (K / Hole.PlantFloats);
				int32 V = Hash % Buckets;
				// A narrow scan stretched over a broad collision crown exposes
				// the leaf cards edge-on. Prefer a closer native aspect ratio,
				// retaining the original variant when both scans fit.
				const int32 TreeIndex = K / Hole.PlantFloats;
				if (!bLow && Hole.bSummerStudy && Hole.IsReferenceStand() && NumMeshes > 1 &&
					Hole.CollisionRadii.IsValidIndex(TreeIndex) && Hole.CollisionRadii[TreeIndex] > 0.f && T[4] > 0.f)
				{
					const double Target = 2.0 * Hole.CollisionRadii[TreeIndex] / T[4];
					auto Stretch = [&](int32 Id)
					{
						const FVector Span = SkBoxes[Id].GetSize();
						const double Aspect = FMath::Max(1., FMath::Max(Span.X, Span.Y)) / FMath::Max(1., Span.Z);
						return FMath::Max(Aspect / Target, Target / Aspect);
					};
					const double Original = Stretch(V);
					if (Original > 1.24)
					{
						const int32 Start = V - V % NumMeshes;
						for (int32 Id=Start; Id<Start+NumMeshes; ++Id)
							if (Stretch(Id)*1.08 < Stretch(V)) V = Id;
					}
					if (FParse::Param(FCommandLine::Get(),TEXT("HqTraceStems")))
						UE_LOG(LogHq,Display,TEXT("[HQ_FIT] tree=%d before=%.3f after=%.3f"),TreeIndex,Original,Stretch(V));
				}
				const FBox& SkBox = SkBoxes[V];
				const double MeshH = FMath::Max(1.0, SkBox.Max.Z - SkBox.Min.Z);
				const bool bHeroScaleCourse = (Hole.Course == TEXT("dino-safari") || Hole.Course == TEXT("pirate-island") || Hole.Course == TEXT("magic-golf"));
				if (!bLow && (Hole.Course == TEXT("giant-garden") || Hole.Course == TEXT("candy-land")) && FMath::Square(T[1] - Hole.Tee.X) + FMath::Square(T[3] - Hole.Tee.Z) < 25.f * 25.f) continue;
				if (!bLow && bHeroScaleCourse && FMath::Square(T[1] - Hole.Tee.X) + FMath::Square(T[3] - Hole.Tee.Z) < 25.f * 25.f) continue;
				const double HeightMult = bLow
					? ((Hole.Course == TEXT("giant-garden")) ? 1.55 : ((Hole.Course == TEXT("candy-land")) ? 1.30 : 1.0))
					: (bHeroScaleCourse
						? ((Hole.Course == TEXT("magic-golf")) ? 1.28 : ((Hole.Course == TEXT("dino-safari")) ? 1.12 : 1.20))
						: ((Hole.Course == TEXT("giant-garden")) ? 1.26 : ((Hole.Course == TEXT("candy-land")) ? 1.18 : ((Hole.Course == TEXT("zombie-garden")) ? 1.12 : 1.0))));
				const double Scale = (T[4] * HeightMult) * 100.0 / MeshH;
				const double GroundZOffCm = -SkBox.Min.Z * Scale;
				const FRotator Turn(FMath::RadiansToDegrees(T[7]), -FMath::RadiansToDegrees(T[6]), 0.0);
				const bool bInPlayGrid = (T[1] >= Hole.MinX && T[1] <= Hole.MinX + Hole.Width && T[3] >= Hole.MinZ && T[3] <= Hole.MinZ + Hole.Depth);
				float GroundY = T[2];
				float RootSink = bLow ? 0.16f : FMath::Clamp(0.55f + 0.04f * T[4], 0.55f, 2.0f);
				if (bInPlayGrid)
				{
					GroundY = HqCourseArch::DrawnGroundHeight(Hole, T[1], T[3]);
					const float DhDx = (Hole.HeightAt(T[1] + 1.5f, T[3]) - Hole.HeightAt(T[1] - 1.5f, T[3])) / 3.0f;
					const float DhDz = (Hole.HeightAt(T[1], T[3] + 1.5f) - Hole.HeightAt(T[1], T[3] - 1.5f)) / 3.0f;
					const float LocalSlope = FMath::Sqrt(DhDx * DhDx + DhDz * DhDz);
					RootSink = bLow ? (0.12f + LocalSlope * 0.35f) : FMath::Clamp(0.45f + 0.035f * T[4] + LocalSlope * 1.25f, 0.45f, 2.4f);
				}
				FVector At = Hq::ToUnreal(T[1], GroundY - RootSink, T[3]);
				At.Z += GroundZOffCm;
				const bool bNear = (T[1] >= NearMinX && T[1] <= NearMaxX && T[3] >= NearMinZ && T[3] <= NearMaxZ);
				const double CrownBoost = bLow
					? ((Hole.Course == TEXT("giant-garden")) ? 1.45 : ((Hole.Course == TEXT("candy-land")) ? 1.25 : 1.0))
					: (bHeroScaleCourse
						? ((Hole.Course == TEXT("dino-safari")) ? 1.32 : ((Hole.Course == TEXT("pirate-island")) ? 1.40 : 1.32))
						: ((Hole.Course == TEXT("candy-land")) ? 1.38 : ((Hole.Course == TEXT("giant-garden")) ? 1.36 : ((Name == TEXT("spruce") || Name == TEXT("pine")) ? 1.14 : 1.24))));
				double EffXY = Scale * T[5] * CrownBoost;
				// Group the distant crowns into a continuous canopy without widening near-play trees.
				if (!bLow && !bNear && Hole.IsReferenceStand())
				{
					EffXY *= 1.05 + (Hash % 17) * 0.012;
				}
				const double RawRadM = FMath::Max(SkBox.Max.X - SkBox.Min.X, SkBox.Max.Y - SkBox.Min.Y) * 0.5 * EffXY / 100.0;
				// The course already sizes collision crowns against the shot lines.
				// Keep their radius independent of artistic crown boosts and caps.
				const int32 PlantIndex = K / Hole.PlantFloats;
				if (!bLow && Hole.IsReferenceStand() && Hole.CollisionRadii.IsValidIndex(PlantIndex)
					&& Hole.CollisionRadii[PlantIndex] > 0.f && RawRadM > 0.01)
				{
					// Summer study collisions are fitted to the imported tree.
					const double DiameterScale = Hole.bSummerStudy ? Scale : EffXY * Hole.CollisionRadii[PlantIndex] / RawRadM;
					(bNear ? WhereNear[V] : WhereFar[V]).Emplace(FRotator(0,Turn.Yaw,0),At,FVector(DiameterScale,DiameterScale,Scale));
					continue;
				}
				if (!bLow && RawRadM > 11.5)
				{
					EffXY *= (11.5 / RawRadM);
				}
				const float ActualRadM = (float)(FMath::Max(SkBox.Max.X - SkBox.Min.X, SkBox.Max.Y - SkBox.Min.Y) * 0.5 * EffXY / 100.0);
				bool bClearCrown = bLow || Hole.IsClearOfPlayable(T[1], T[3], ActualRadM + 3.0f);
				if (!bLow && Hole.IsReferenceStand() && bClearCrown)
				{
					const FBox Bounds = LocalMegaplants[V % NumMeshes]->GetBounds().GetBox();
					const float Radius = float(FMath::Max(Bounds.Max.X - Bounds.Min.X, Bounds.Max.Y - Bounds.Min.Y) * EffXY / 200.0);
					bClearCrown = Hole.IsClearOfPlayable(T[1], T[3], Radius + 6.f);
				}
				if (!bClearCrown)
				{
					// The course plan owns collision trunks. Additional decorative
					// crowns must never decide whether the player can see a trunk.
					// Keep the authored root and fit an upright single crown within
					// the available rough. Never move an obstacle or add a coppice.
					FHqHole::FSurfaceSample RootSurface;
					if (!Hole.IsReferenceStand() || !bInPlayGrid || !Hole.SampleSurface(T[1],T[3],RootSurface) ||
						RootSurface.Fairway <= 0.f || RootSurface.Tee <= 0.f || RootSurface.Green <= 1.f ||
						RootSurface.Bunker <= 1.f || RootSurface.Water <= 1.f) continue;
					const float Room = FMath::Min(RootSurface.Fairway,RootSurface.Tee);
					const double Width = FMath::Min(EffXY, EffXY * 0.80 * Room / FMath::Max(0.01f,ActualRadM));
					WhereNear[V].Emplace(FRotator(0,Turn.Yaw,0),At,FVector(Width,Width,Scale));
					continue;
				}
				(bNear ? WhereNear[V] : WhereFar[V]).Add(FTransform(Turn, At, FVector(EffXY, EffXY, Scale)));
				// Coppiced stands: a second, smaller stem with a different
				// rotation and branch silhouette within the cleared crown.
				if (!bLow && Hole.IsReferenceStand() && bInPlayGrid && T[4] > 8.f && Hash % 5 < 2)
				{
					const double Ratio = 0.54 + 0.035 * (Hash % 8);
					const FRotator Secondary(0.0, Turn.Yaw + 137.5, 0.0);
					const double Offset = FMath::Min(120.0, ActualRadM * 15.0);
					FVector Stem = At + Secondary.Vector() * Offset;
					const float Sx = Stem.Y / 100.f;
					const float Sz = -Stem.X / 100.f;
					Stem.Z = 100.0 * (HqCourseArch::DrawnGroundHeight(Hole, Sx, Sz) - RootSink) + GroundZOffCm * Ratio;
					WhereFar[V].Add(FTransform(Secondary, Stem, FVector(EffXY * 0.77, EffXY * 0.68, Scale * Ratio)));
				}
			}
			for (int32 V = 0; V < Buckets; V++)
			{
				// Separate foreground canopies from the stand shadow
				// proxies. Their shadows can cross a tee and need full leaf geometry.
				if (!bLow && Hole.IsReferenceStand() && Hole.bSummerStudy)
				{
					TArray<FTransform> Foreground;
					for (int32 I=WhereNear[V].Num()-1; I>=0; --I)
					{
						const FVector Root=WhereNear[V][I].GetLocation();
						if (!Hole.Tees.ContainsByPredicate([&](const FHqTeeMarker& Marker)
							{ return FVector::DistSquared2D(Root,Hq::ToUnreal(Marker.Pos)) < 3500.*3500.; })) continue;
						Foreground.Add(WhereNear[V][I]);
						WhereNear[V].RemoveAtSwap(I);
					}
					if (Foreground.Num())
					{
						auto* Mesh=Cast<USkeletalMesh>(SkNear[V]->GetSkinnedAsset());
						auto* Canopy=AddSkinnedPlants(Mesh,0.f,0.f);
						Canopy->SetCastShadow(true);
						for (int32 Slot = 0; Slot < SkNear[V]->GetNumMaterials(); ++Slot)
							Canopy->SetMaterial(Slot, SkNear[V]->GetMaterial(Slot));
						TArray<int32> Indices;
						Indices.Init(0,Foreground.Num());
						Canopy->AddInstances(Foreground,Indices,false,false);
						Canopy->MarkRenderStateDirty();
						UE_LOG(LogHq,Display,TEXT("[HQ_STAND] foreground trees=%d"),Foreground.Num());
					}
				}
				if (WhereNear[V].Num() > 0)
				{
					TArray<int32> Anims; Anims.Init(0, WhereNear[V].Num());
					SkNear[V]->AddInstances(WhereNear[V], Anims, false, false);
					SkNear[V]->MarkRenderStateDirty();
				}
				if (WhereFar[V].Num() > 0)
				{
					TArray<int32> Anims; Anims.Init(0, WhereFar[V].Num());
					SkFar[V]->AddInstances(WhereFar[V], Anims, false, false);
					SkFar[V]->MarkRenderStateDirty();
				}
			}
			continue;
		}

		TArray<UStaticMesh*> Meshes;
		TArray<UHierarchicalInstancedStaticMeshComponent*> WoodsNear;
		TArray<UHierarchicalInstancedStaticMeshComponent*> WoodsFar;
		const TArray<UStaticMesh*> LocalMs = FindLocalMegascansMeshes(Name);
		const int32 VariantCount = LocalMs.Num() > 0 ? LocalMs.Num() : 8;
		for (int32 V = 0; V < VariantCount; V++)
		{
			// Priority: optional local Megascans/Fab pack -> /Game/SW/Own -> bundled high-res CC0 /Game/SW/Meshes
			UStaticMesh* M = LocalMs.Num() > 0 ? LocalMs[V] : nullptr;
			if (!M)
			{
				const FString Own = FString::Printf(TEXT("/Game/SW/Own/SM_%s_%d.SM_%s_%d"), *Name, V, *Name, V);
				const FString Ours = FString::Printf(TEXT("/Game/SW/Meshes/SM_%s_%d.SM_%s_%d"), *Name, V, *Name, V);
				M = LoadObject<UStaticMesh>(nullptr, *Own, nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!M) M = LoadObject<UStaticMesh>(nullptr, *Ours, nullptr, LOAD_NoWarn | LOAD_Quiet);
			}
			if (!M) break;
			Meshes.Add(M);
			UHierarchicalInstancedStaticMeshComponent* WNear = AddPlants(M, bLow ? 160.f : 0.f, bLow ? 220.f : 0.f);
			WNear->SetCastShadow(!bLow);
			WNear->bEvaluateWorldPositionOffset = true;
			WoodsNear.Add(WNear);

			UHierarchicalInstancedStaticMeshComponent* WFar = AddPlants(M, bLow ? 180.f : 0.f, bLow ? 240.f : 0.f);
			WFar->SetCastShadow(false);
			WFar->bEvaluateWorldPositionOffset = false;
			WoodsFar.Add(WFar);
		}
		if (Meshes.Num() == 0)
		{
			UE_LOG(LogHq, Warning, TEXT("No mesh for %s (run npm run hq:setup)"), *Name);
			continue;
		}
		TArray<TArray<FTransform>> WhereNear, WhereFar;
		TArray<TArray<float>> TintsNear, TintsFar;
		WhereNear.SetNum(Meshes.Num()); TintsNear.SetNum(Meshes.Num());
		WhereFar.SetNum(Meshes.Num());  TintsFar.SetNum(Meshes.Num());

		for (int32 K = 0; K + Hole.PlantFloats <= Hole.Plants.Num(); K += Hole.PlantFloats)
		{
			const float* T = Hole.Plants.GetData() + K; if (Hole.IsInsideLandmarkExclusion(T[1], T[3], 3.5f)) continue;
			if ((int32)T[0] != Kind) continue;
			if (bLow)
				{
					if (FMath::Square(T[1] - Hole.Tee.X) + FMath::Square(T[3] - Hole.Tee.Z) < 16.5f * 16.5f ||
						FMath::Square(T[1] - Hole.Pin.X) + FMath::Square(T[3] - Hole.Pin.Z) < 14.5f * 14.5f) continue;
					if (Hole.SurfaceRes > 0)
					{
						const float Su = (T[1] - Hole.MinX) / Hole.Width;
						const float Sv = (T[3] - Hole.MinZ) / Hole.Depth;
						if (Su > 0.f && Su < 1.f && Sv > 0.f && Sv < 1.f)
						{
							const int32 SIdx = (FMath::FloorToInt(Sv * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(Su * Hole.SurfaceRes)) * 4;
							const float TeD = (Hole.SurfaceA[SIdx + 3] - 128) / 10.f;
							const float FwD = (Hole.SurfaceA[SIdx] - 128) / 10.f;
							if (TeD < 2.5f || FwD < 1.2f) continue;
						}
					}
				}
				if (bClearClubhouse && !bLow && FMath::Square(T[1] - ClubX) + FMath::Square(T[3] - ClubZ) < 42.f * 42.f) continue;
			int32 V = (K / Hole.PlantFloats) % Meshes.Num();
			if (!bLow)
			{
				const float DistTee = FMath::Sqrt(FMath::Square(T[1] - Hole.Tee.X) + FMath::Square(T[3] - Hole.Tee.Z));
				if (Name == TEXT("spruce") && Meshes.Num() >= 4 && DistTee < 70.f)
				{
					V = 2 + ((K / Hole.PlantFloats) % 2);
				}
				else if ((Name == TEXT("oak") || Name == TEXT("maple") || Name == TEXT("birch")) && Meshes.Num() >= 2 && DistTee < 65.f)
				{
					V = 1;
				}
			}
			const FBox Box = Meshes[V]->GetBoundingBox();
			const double Scale = T[4] * 100.0 / FMath::Max(1.0, Box.Max.Z);
			const FRotator Turn(FMath::RadiansToDegrees(T[7]), -FMath::RadiansToDegrees(T[6]), 0.0);
			const bool bInPlayGrid = (T[1] >= Hole.MinX && T[1] <= Hole.MinX + Hole.Width && T[3] >= Hole.MinZ && T[3] <= Hole.MinZ + Hole.Depth);
			float GroundY = T[2];
			float RootSink = bLow ? 0.14f : FMath::Clamp(0.50f + 0.035f * T[4], 0.50f, 1.8f);
			if (bInPlayGrid)
			{
				GroundY = HqCourseArch::DrawnGroundHeight(Hole, T[1], T[3]);
				const float DhDx = (Hole.HeightAt(T[1] + 1.5f, T[3]) - Hole.HeightAt(T[1] - 1.5f, T[3])) / 3.0f;
				const float DhDz = (Hole.HeightAt(T[1], T[3] + 1.5f) - Hole.HeightAt(T[1], T[3] - 1.5f)) / 3.0f;
				const float LocalSlope = FMath::Sqrt(DhDx * DhDx + DhDz * DhDz);
				RootSink = bLow ? (0.12f + LocalSlope * 0.35f) : FMath::Clamp(0.42f + 0.032f * T[4] + LocalSlope * 1.2f, 0.42f, 2.2f);
			}
			const FVector At = Hq::ToUnreal(T[1], GroundY - RootSink, T[3]);
			const bool bNear = (T[1] >= NearMinX && T[1] <= NearMaxX && T[3] >= NearMinZ && T[3] <= NearMaxZ);
			auto& WArr = bNear ? WhereNear[V] : WhereFar[V];
			auto& TArr = bNear ? TintsNear[V] : TintsFar[V];
			WArr.Add(FTransform(Turn, At, FVector(Scale * T[5], Scale * T[5], Scale)));
			TArr.Append({ T[8], T[9], T[10], T[11] });
		}
		for (int32 V = 0; V < Meshes.Num(); V++)
		{
			if (WhereNear[V].Num() > 0)
			{
				const TArray<int32> Ids = WoodsNear[V]->AddInstances(WhereNear[V], true, true, false);
				for (int32 I = 0; I < Ids.Num(); I++) WoodsNear[V]->SetCustomData(Ids[I], MakeArrayView(TintsNear[V].GetData() + I * 4, 4), false);
				WoodsNear[V]->MarkRenderStateDirty();
			}
			if (WhereFar[V].Num() > 0)
			{
				const TArray<int32> Ids = WoodsFar[V]->AddInstances(WhereFar[V], true, true, false);
				for (int32 I = 0; I < Ids.Num(); I++) WoodsFar[V]->SetCustomData(Ids[I], MakeArrayView(TintsFar[V].GetData() + I * 4, 4), false);
				WoodsFar[V]->MarkRenderStateDirty();
			}
		}
	}

	// Tier-2 Mid-Story Saplings (Maple Sapling, Common Hazel, European Beech Sapling) & Tier-3 Forest-Floor Undergrowth (Bracken Fern, Bilberry)
	// Anchors tall canopy tree bases into lush, multi-layered Nordic parkland forest edges (strictly outside fairway/green/tee/bunker/water/sightlines)!
	if (!Hole.bBlock && !Hole.bCartoon)
	{
		const bool bCoastBiome = (Hole.Course == TEXT("cliff-coast") || Hole.Course == TEXT("pirate-island"));
		const bool bHeathBiome = (Hole.Course == TEXT("old-heath") || Hole.Course == TEXT("dino-safari"));
		const FString SapKey = bCoastBiome ? TEXT("coastal_sapling") : (bHeathBiome ? TEXT("heath_sapling") : TEXT("sapling"));
		const FString UndKey = bCoastBiome ? TEXT("coastal_understory") : TEXT("understory");
		const TArray<USkeletalMesh*> Saplings = FindLocalMegaplantAssemblies(SapKey);
		const TArray<USkeletalMesh*> Understory = FindLocalMegaplantAssemblies(UndKey);
		if (Saplings.Num() > 0 || Understory.Num() > 0)
		{
			TArray<UInstancedSkinnedMeshComponent*> SapComps, UndComps;
			TArray<FBox> SapBoxes, UndBoxes;
			TArray<TArray<FTransform>> SapXforms, UndXforms;
			for (int32 I = 0; I < Saplings.Num(); I++)
			{
				UInstancedSkinnedMeshComponent* C = AddSkinnedPlants(Saplings[I], 220.f, 340.f);
				C->SetCastShadow(Hole.bSummerStudy);
				const FString SapTint = bCoastBiome ? TEXT("coastal_sapling") : (bHeathBiome ? TEXT("sapling") : ((I == 0) ? TEXT("maple") : TEXT("sapling")));
				ApplyMegaplantSeasonTint(C, Saplings[I], SapTint, I, Hole.bAutumn);
				SapComps.Add(C);
				SapBoxes.Add(Saplings[I]->GetImportedBounds().GetBox());
				SapXforms.AddDefaulted();
			}
			for (int32 I = 0; I < Understory.Num(); I++)
			{
				UInstancedSkinnedMeshComponent* C = AddSkinnedPlants(Understory[I], 140.f, 210.f);
				C->SetCastShadow(false);
				ApplyMegaplantSeasonTint(C, Understory[I], bCoastBiome ? TEXT("coastal_understory") : TEXT("understory"), I + 1, Hole.bAutumn);
				UndComps.Add(C);
				UndBoxes.Add(Understory[I]->GetImportedBounds().GetBox());
				UndXforms.AddDefaulted();
			}
			FRandomStream EdgeRng(Hole.Number * 7919 + 313);
			const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
			const FVector2D Fwd2D(FMath::Sin(Hole.TeeHeading), -FMath::Cos(Hole.TeeHeading));
			auto IsSafeWoodlandFloor = [&](float Wx, float Wz) -> bool
			{
				if (!Hole.IsClearOfPlayable(Wx, Wz, 6.0f)) return false;
				const float SapTeeClr = (Hole.Course == TEXT("magic-golf")) ? 36.f : 18.f;
				if (FMath::Square(Wx - Hole.Tee.X) + FMath::Square(Wz - Hole.Tee.Z) < SapTeeClr * SapTeeClr) return false;
				if (FMath::Square(Wx - Hole.Pin.X) + FMath::Square(Wz - Hole.Pin.Z) < 16.f * 16.f) return false;
				const FVector2D Rel(Wx - Tee2D.X, Wz - Tee2D.Y);
				const float Ahead = FVector2D::DotProduct(Rel, Fwd2D);
				const float Aside = FMath::Abs(Rel.X * (-Fwd2D.Y) + Rel.Y * Fwd2D.X);
				if (Ahead > -3.f && Ahead < 55.f && Aside < 11.f) return false;
				const float Y = Hole.HeightAt(Wx, Wz);
				if (Y < Hole.WaterLevel + 0.35f) return false;
				if (Hole.SurfaceRes > 0)
				{
					const float Su = (Wx - Hole.MinX) / Hole.Width;
					const float Sv = (Wz - Hole.MinZ) / Hole.Depth;
					if (Su > 0.f && Su < 1.f && Sv > 0.f && Sv < 1.f)
					{
						const int32 SIdx = (FMath::FloorToInt(Sv * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(Su * Hole.SurfaceRes)) * 4;
						const float FwD = (Hole.SurfaceA[SIdx] - 128) / 10.f;
						const float GrD = (Hole.SurfaceA[SIdx + 1] - 128) / 10.f;
						const float BkD = (Hole.SurfaceA[SIdx + 2] - 128) / 10.f;
						const float TeD = (Hole.SurfaceA[SIdx + 3] - 128) / 10.f;
						// The packet tests green >= 4.5 and bunker >= 2.8 on
						// original samples. Neither value fits in the material bytes.
						const int32 Cell = SIdx / 4;
						if (Hole.bSummerStudy && Hole.Woodland.IsValidIndex(Cell / 8))
						{
							if (!(Hole.Woodland[Cell / 8] & (1 << (Cell % 8)))) return false;
						}
						else if (FwD < 3.5f || GrD < 4.5f || BkD < 2.8f || TeD < 4.0f) return false;
					}
				}
				return true;
			};
			int32 SapCount = 0, UndCount = 0;
			for (int32 K = 0; K + Hole.PlantFloats <= Hole.Plants.Num(); K += Hole.PlantFloats)
			{
				const float* T = Hole.Plants.GetData() + K; if (Hole.IsInsideLandmarkExclusion(T[1], T[3], 3.5f)) continue;
				const int32 KindIdx = (int32)T[0];
				if (KindIdx < 0 || KindIdx >= Hole.PlantNames.Num()) continue;
				const FString& PName = Hole.PlantNames[KindIdx];
				if (PName == TEXT("shrub") || PName == TEXT("bush")) continue;
				if (T[1] < NearMinX || T[1] > NearMaxX || T[3] < NearMinZ || T[3] > NearMaxZ) continue;
				// Place 1 mid-story sapling/hazel on ~48% of near/midground trees
				if (Saplings.Num() > 0 && SapCount < 280 && EdgeRng.FRand() < (Hole.IsReferenceStand() ? 0.84f : 0.48f))
				{
					const float Ang = EdgeRng.FRandRange(0.f, 2.f * PI);
					const float R = EdgeRng.FRandRange(2.4f, 5.2f);
					const float Sx = T[1] + FMath::Cos(Ang) * R;
					const float Sz = T[3] + FMath::Sin(Ang) * R;
					if (IsSafeWoodlandFloor(Sx, Sz))
					{
						const int32 SI = EdgeRng.RandRange(0, Saplings.Num() - 1);
						const double MH = FMath::Max(1.0, SapBoxes[SI].Max.Z - SapBoxes[SI].Min.Z);
						const double TargetH = Hole.IsReferenceStand() ? EdgeRng.FRandRange(1.7f, 5.2f) : EdgeRng.FRandRange(3.2f, 5.8f);
						const double Sc = TargetH * 100.0 / MH;
						FVector At = Hq::ToUnreal(Sx, HqCourseArch::DrawnGroundHeight(Hole, Sx, Sz) - 0.08f, Sz);
						At.Z += -SapBoxes[SI].Min.Z * Sc;
						SapXforms[SI].Add(FTransform(FRotator(0.f, EdgeRng.FRandRange(0.f, 360.f), 0.f), At, FVector(Sc * 1.25, Sc * 1.25, Sc)));
						SapCount++;
					}
				}
				// Place 1-2 forest-floor fern/bilberry tufts around tree bases
				if (Understory.Num() > 0 && UndCount < 420 && EdgeRng.FRand() < 0.65f)
				{
					const int32 Tufts = EdgeRng.RandRange(1, 2);
					for (int32 U = 0; U < Tufts; U++)
					{
						const float Ang = EdgeRng.FRandRange(0.f, 2.f * PI);
						const float R = EdgeRng.FRandRange(1.2f, 3.8f);
						const float Ux = T[1] + FMath::Cos(Ang) * R;
						const float Uz = T[3] + FMath::Sin(Ang) * R;
						if (!IsSafeWoodlandFloor(Ux, Uz)) continue;
						const int32 UI = EdgeRng.RandRange(0, Understory.Num() - 1);
						const double MH = FMath::Max(1.0, UndBoxes[UI].Max.Z - UndBoxes[UI].Min.Z);
						const double TargetH = EdgeRng.FRandRange(0.75f, 1.35f);
						const double Sc = TargetH * 100.0 / MH;
						FVector At = Hq::ToUnreal(Ux, HqCourseArch::DrawnGroundHeight(Hole, Ux, Uz) - 0.04f, Uz);
						At.Z += -UndBoxes[UI].Min.Z * Sc;
						UndXforms[UI].Add(FTransform(FRotator(0.f, EdgeRng.FRandRange(0.f, 360.f), 0.f), At, FVector(Sc * 1.35, Sc * 1.35, Sc)));
						UndCount++;
					}
				}
			}
			if (Hole.bSummerStudy)
				UE_LOG(LogHq, Display, TEXT("[HQ_STAND] woodland bytes=%d saplings=%d understory=%d"), Hole.Woodland.Num(), SapCount, UndCount);
			for (int32 I = 0; I < SapComps.Num(); I++)
			{
				if (SapXforms[I].Num() > 0)
				{
					TArray<int32> Anims; Anims.Init(0, SapXforms[I].Num());
					SapComps[I]->AddInstances(SapXforms[I], Anims, false, false);
					SapComps[I]->MarkRenderStateDirty();
				}
			}
			for (int32 I = 0; I < UndComps.Num(); I++)
			{
				if (UndXforms[I].Num() > 0)
				{
					TArray<int32> Anims; Anims.Init(0, UndXforms[I].Num());
					UndComps[I]->AddInstances(UndXforms[I], Anims, false, false);
					UndComps[I]->MarkRenderStateDirty();
				}
			}
		}
	}
}

void AHqWorld::BuildMarkers()
{
	const FVector Pin = Hq::ToUnreal(Hole.Pin);
	// The sky route is viewed from 39 m above the cup. Leave clearance for
	// the scaled cloth even at its maximum drop (5 x 88 cm).
	const bool bReadableFlag = Hole.IsStylizedGolf() || Hole.Key.StartsWith(TEXT("wind-gate/"));
	const float Mast = Hole.Key.StartsWith(TEXT("wind-gate/")) ? 600.f : 280.f;
	// High-readability segmented white/black championship flagstick + gold finial (visible from 150m+ on projector)
	HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_White"), Pin + FVector(0, 0, Mast*.5f), bReadableFlag ? FVector(0.088,0.088,Mast*.01f) : FVector(0.048, 0.048, Mast*.01f)));
	for (int32 Seg = 0; Seg < (Mast>280 ? 7 : 3); ++Seg)
	{
		HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_DarkTimber"), Pin + FVector(0, 0, 52.f + Seg * 86.f), bReadableFlag ? FVector(0.092,0.092,0.42) : FVector(0.052, 0.052, 0.42)));
	}
	HoleParts.Add(AddShape(TEXT("Sphere"), TEXT("M_TeeMarker"), Pin + FVector(0, 0, Mast+2), FVector(0.072)));
	// Numbered championship flag: two back-to-back cloth faces with clean UVs, so the hole number
	// reads right-side-up and un-mirrored from both sides. UV0 = pole(0) -> fly end(1) for the flutter,
	// UV1 = the flag texture (flipped on the back face).
	{
		FlagTex = HqCreateFlagTexture(Hole.Number);
		FlagMat = nullptr;
		if (UMaterialInterface* BaseFlag = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Flag.M_Flag")))
		{
			FlagMat = UMaterialInstanceDynamic::Create(BaseFlag, this);
			if (FlagMat && FlagTex) FlagMat->SetTextureParameterValue(TEXT("FlagTex"), FlagTex);
		}
		UProceduralMeshComponent* Flag = NewObject<UProceduralMeshComponent>(this);
		Flag->SetupAttachment(RootComponent);
		Flag->SetMobility(bReadableFlag ? EComponentMobility::Movable : EComponentMobility::Static);
		if (bReadableFlag)
		{
			PilotFlag = Flag;
			Flag->SetCastShadow(true);
			Flag->SetRelativeLocation(Pin + FVector(0,0,Mast-2));
		}
		Flag->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Flag->bUseAsyncCooking = true;
		Flag->RegisterComponent();
		HoleParts.Add(Flag);

		const float PoleY = 1.6f;   // cloth starts just beside the stick (+38% larger for projector readability)
		const float FlyY = bReadableFlag ? 136.f : 82.f;
		const float TopZ = Mast-2;
		const float BotZ = TopZ - (bReadableFlag ? 88.f : 54.f);
		const float Sep = 0.25f;
		TArray<FVector> Verts, Norms;
		TArray<FVector2D> Uv0, Uv1;
		TArray<int32> Tris;
		auto AddFace = [&](float X, bool bFront)
		{
			const int32 B = Verts.Num();
			// corners: pole-top, fly-top, fly-bottom, pole-bottom
			Verts.Append({ Pin + FVector(X, PoleY, TopZ), Pin + FVector(X, FlyY, TopZ), Pin + FVector(X, FlyY, BotZ), Pin + FVector(X, PoleY, BotZ) });
			const FVector N = bFront ? FVector(1, 0, 0) : FVector(-1, 0, 0);
			Norms.Append({ N, N, N, N });
			Uv0.Append({ FVector2D(0, 0), FVector2D(1, 0), FVector2D(1, 1), FVector2D(0, 1) });
			if (bFront)
			{
				// seen from +X the fly end is on the viewer's left: texture left = fly end
				Uv1.Append({ FVector2D(1, 0), FVector2D(0, 0), FVector2D(0, 1), FVector2D(1, 1) });
				// outward +X winding
				Tris.Append({ B + 0, B + 1, B + 2, B + 0, B + 2, B + 3 });
			}
			else
			{
				// seen from -X the pole is on the viewer's left: texture left = pole
				Uv1.Append({ FVector2D(0, 0), FVector2D(1, 0), FVector2D(1, 1), FVector2D(0, 1) });
				// outward -X winding (as the tee sign face)
				Tris.Append({ B + 0, B + 2, B + 1, B + 0, B + 3, B + 2 });
			}
		};
		AddFace(Sep, true);
		AddFace(-Sep, false);
		const TArray<FVector2D> EmptyUv;
		const TArray<FLinearColor> EmptyCol;
		const TArray<FProcMeshTangent> EmptyTan;
		if (PilotFlag) for (FVector& Corner : Verts) Corner -= Pin + FVector(0,0,Mast-2);
		Flag->CreateMeshSection_LinearColor(0, Verts, Tris, Norms, Uv0, Uv1, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
		if (FlagMat) Flag->SetMaterial(0, FlagMat);
		else if (UMaterialInterface* BaseFlag = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Flag.M_Flag"))) Flag->SetMaterial(0, BaseFlag);
	}
	HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_White"), Pin + FVector(0, 0, 0.3), Hole.IsStylizedGolf() ? FVector(.17,.17,.004) : FVector(0.122, 0.122, 0.004)));
	HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_Cup"), Pin + FVector(0, 0, 0.5), Hole.IsStylizedGolf() ? FVector(.143,.143,.005) : FVector(0.106, 0.106, 0.005)));
	PinTop = Pin + FVector(0, 0, 298);
	if (Hole.IsReferenceStand() && Hole.bSummerStudy)
	{
		// A clipped canopy on the forward tee. Generate once in course space,
		// keeping the nearest few centimetres around the strike point clear.
		for (const FHqTeeMarker& Tee : Hole.Tees)
		{
			if (!Tee.Id.Equals(TEXT("yellow"), ESearchCase::IgnoreCase)) continue;
			const float BaseY = Hole.HeightAt(Tee.Pos.X,Tee.Pos.Z);
			if (auto* Turf = Asset<UMaterialInterface>(TEXT("/Game/SW/M_MeadowBlade.M_MeadowBlade")))
			{
				const FVector Centre = Hq::ToUnreal(Tee.Pos.X,BaseY,Tee.Pos.Z);
				FRandomStream Rng(71291);
				TArray<FVector> P, N;
				TArray<FColor> Ink;
				TArray<int32> Faces;
				constexpr int32 Attempts = 46000;
				P.Reserve(Attempts*9);
				N.Reserve(Attempts*9);
				Ink.Reserve(Attempts*9);
				Faces.Reserve(Attempts*18);
				for (int32 I=0; I<Attempts; ++I)
				{
					const float Dx = Rng.FRandRange(-6.f,6.f);
					const float Dz = Rng.FRandRange(-5.f,6.f);
					const float D = FMath::Sqrt(Dx*Dx+Dz*Dz);
					if (D<0.08f || Rng.FRand()<FMath::SmoothStep(3.2f,6.f,D)) continue;
					const float X = Tee.Pos.X+Dx;
					const float Z = Tee.Pos.Z+Dz;
					FHqHole::FSurfaceSample LieSample;
					if (!Hole.SampleSurface(X,Z,LieSample) || (LieSample.Tee>1.f && LieSample.Fairway>0.f) || LieSample.Water<1.04f) continue;
					const float Y = HqCourseArch::DrawnGroundHeight(Hole,X,Z);
					const FVector Root = Hq::ToUnreal(X,Y,Z)-Centre-FVector(0,0,0.28);
					const float Tone = Rng.FRandRange(0.65f,1.35f);
					const float H = Rng.FRandRange(1.05f,1.84f);
					const float Axis = Rng.FRand()*UE_TWO_PI;
					for (int32 Leaf=0; Leaf<3; ++Leaf)
					{
						const float A = Axis+Leaf*2.0944f;
						const FVector Out(FMath::Cos(A),FMath::Sin(A),0);
						const FVector Side(-Out.Y*0.25,Out.X*0.25,0);
						const FVector Start = Root+Out*0.42;
						const FVector Tip = Start+Out*0.74+FVector(0.34,0,H);
						const FVector Normal = (Out*0.5+FVector::UpVector).GetSafeNormal();
						const int32 Base = P.Num();
						P.Append({Start-Side,Start+Side,Tip});
						N.Append({Normal,Normal,Normal});
						const FColor Foot(5,9,2);
						Ink.Append({Foot,Foot,FColor(uint8(35*Tone),uint8(52*Tone),uint8(9*Tone))});
						Faces.Append({Base,Base+1,Base+2,Base+2,Base+1,Base});
					}
				}
				auto* Mown = NewObject<UProceduralMeshComponent>(this);
				Mown->SetupAttachment(RootComponent);
				Mown->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Mown->SetCanEverAffectNavigation(false);
				Mown->SetCastShadow(false);
				Mown->SetCullDistance(2600.f);
				Mown->SetWorldLocation(Centre);
				Mown->SetMaterial(0,Turf);
				Mown->CreateMeshSection(0,P,Faces,N,TArray<FVector2D>(),Ink,TArray<FProcMeshTangent>(),false);
				Mown->RegisterComponent();
				HoleParts.Add(Mown);
				UE_LOG(LogHq,Display,TEXT("[HQ_STAND] clipped leaves=%d"),P.Num()/3);
			}
		}
	}

	// Coastal and castle scenery owns the back markers only. Keep the
	// forward pairs at the actual tee selected by the player.
	const bool bBackMarkersOnly = Hole.Season.Active &&
		(Hole.Course == TEXT("block-kingdom") || Hole.Course == TEXT("cliff-coast"));
	const bool bPlayerPairs = !Hole.PlayerTees.IsEmpty();
	if (!bPlayerPairs && !bBackMarkersOnly && (Hole.Course == TEXT("block-kingdom") || Hole.Course == TEXT("cliff-coast") ||
		Hole.Course == TEXT("autumn-ridge") || Hole.Course == TEXT("old-heath") || HqMiniGames::IsMiniGame(Hole.Course))) return;

	// Handcrafted rustic Nordic timber & granite tee markers (weathered timber block + colored tournament cap)
	const float C = FMath::Cos(Hole.TeeHeading);
	const float S = FMath::Sin(Hole.TeeHeading);
	auto PlaceRusticTeeBlock = [&](float X, float Y, float Z, float HeadingRad, const TCHAR* BandMat)
	{
		const float YawDeg = -FMath::RadiansToDegrees(HeadingRad);
		const FRotator Rot(0.f, YawDeg, 0.f);
		// Solid dark granite plinth resting flush in the tee turf
		if (UStaticMeshComponent* Base = AddShape(TEXT("Cube"), TEXT("M_Rock"), Hq::ToUnreal(X, Y + 0.022, Z), FVector(0.145, 0.255, 0.055)))
		{
			Base->SetWorldRotation(Rot);
			HoleParts.Add(Base);
		}
		// Weathered Nordic oak timber block
		if (UStaticMeshComponent* Timber = AddShape(TEXT("Cube"), TEXT("M_Timber"), Hq::ToUnreal(X, Y + 0.075, Z), FVector(0.120, 0.225, 0.075)))
		{
			Timber->SetWorldRotation(Rot);
			HoleParts.Add(Timber);
		}
		// Crisp painted tournament color cap + brass center stud
		if (UStaticMeshComponent* Band = AddShape(TEXT("Cube"), BandMat, Hq::ToUnreal(X, Y + 0.118, Z), FVector(0.102, 0.195, 0.022)))
		{
			Band->SetWorldRotation(Rot);
			HoleParts.Add(Band);
		}
		if (UStaticMeshComponent* Stud = AddShape(TEXT("Cylinder"), TEXT("M_TeeMarker"), Hq::ToUnreal(X, Y + 0.132, Z), FVector(0.036, 0.036, 0.012)))
		{
			HoleParts.Add(Stud);
		}
	};
	if (!bPlayerPairs && !bBackMarkersOnly)
	for (const float Side : { -2.10f, 2.10f })
	{
		const float X = Hole.Tee.X + C * Side + S * 3.55f;
		const float Z = Hole.Tee.Z + S * Side - C * 3.55f;
		PlaceRusticTeeBlock(X, Hole.HeightAt(X, Z), Z, Hole.TeeHeading, TEXT("M_White"));
	}

	// Forward & active player tee markers (Yellow, Blue, Red, Orange junior tee on fairway)
	for (const FHqTeeMarker& Tee : (bPlayerPairs ? Hole.PlayerTees : Hole.Tees))
	{
		const float TC = FMath::Cos(Tee.Heading);
		const float TS = FMath::Sin(Tee.Heading);
		const float Cx = Tee.Pos.X + TS * Tee.Ahead;
		const float Cz = Tee.Pos.Z - TC * Tee.Ahead;
		const float BaseY = Hole.HeightAt(Tee.Pos.X, Tee.Pos.Z);
		const TCHAR* CapMat = TEXT("M_TeeMarker");
		if (Tee.Id.Equals(TEXT("white"), ESearchCase::IgnoreCase)) CapMat = TEXT("M_White");
		else if (Tee.Id.Equals(TEXT("yellow"), ESearchCase::IgnoreCase)) CapMat = TEXT("M_YellowPaint");
		else if (Tee.Id.Equals(TEXT("red"), ESearchCase::IgnoreCase)) CapMat = TEXT("M_RedPaint");
		else if (Tee.Id.Equals(TEXT("blue"), ESearchCase::IgnoreCase)) CapMat = TEXT("M_SlateRoof");
		if (!bPlayerPairs)
		{
			for (const float Side : { -2.15f, 2.15f })
			{
				const float X = Cx + TC * Side;
				const float Z = Cz + TS * Side;
				const float Y = Hole.HeightAt(X, Z);
				if (Y <= Hole.WaterLevel || FMath::Abs(Y - BaseY) > 0.9f) continue;
				PlaceRusticTeeBlock(X, Y, Z, Tee.Heading, CapMat);
			}
			continue;
		}
		// Choose one symmetric width for both sides on narrow or raised tee decks.
		for (const float Half : {2.15f, 1.85f, 1.55f, 1.25f})
		{
			const float L = Hole.HeightAt(Cx - TC * Half, Cz - TS * Half);
			const float R = Hole.HeightAt(Cx + TC * Half, Cz + TS * Half);
			constexpr float Limit = .24f;
			if (FMath::Min(L,R) <= Hole.WaterLevel || FMath::Max(FMath::Abs(L-BaseY),FMath::Abs(R-BaseY)) > Limit) continue;
			PlaceRusticTeeBlock(Cx - TC * Half, L, Cz - TS * Half, Tee.Heading, CapMat);
			PlaceRusticTeeBlock(Cx + TC * Half, R, Cz + TS * Half, Tee.Heading, CapMat);
			break;
		}
	}

	if (Hole.Key.StartsWith(TEXT("wind-gate/")) || bBackMarkersOnly || (bPlayerPairs && (Hole.Course == TEXT("block-kingdom") || Hole.Course == TEXT("cliff-coast") ||
		Hole.Course == TEXT("autumn-ridge") || Hole.Course == TEXT("old-heath")))) return;

	// Craggy, multi-faceted Nordic granite rock formations (flat fracture planes + sharp ridges + faceted normals)
	UProceduralMeshComponent* Rocks = NewObject<UProceduralMeshComponent>(this);
	Rocks->SetupAttachment(RootComponent);
	Rocks->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Rocks->bUseAsyncCooking = true;
	Rocks->SetMobility(EComponentMobility::Static);
	Rocks->RegisterComponent();
	HoleParts.Add(Rocks);

	TArray<FVector> RVerts, RNorms;
	TArray<FVector2D> RUvs;
	TArray<int32> RTris;
	auto AddCraggyRock = [&](const FVector& Center, float Rx, float Ry, float Rz, int32 Seed)
	{
		FRandomStream Rnd(Seed * 7919 + 131);
		constexpr int32 Rings = 9;
		constexpr int32 Segs = 12;
		const float PhaseA = Rnd.FRandRange(0.f, 100.f);
		const float PhaseB = Rnd.FRandRange(0.f, 100.f);
		const float Yaw = Rnd.FRandRange(0.f, UE_TWO_PI);
		const float Cy = FMath::Cos(Yaw);
		const float Sy = FMath::Sin(Yaw);

		// 6 random fracture cleavage planes that slice angular facets into the granite
		FVector Planes[6];
		float PlaneD[6];
		for (int32 P = 0; P < 6; P++)
		{
			const float Th = Rnd.FRandRange(0.f, UE_TWO_PI);
			const float El = Rnd.FRandRange(-0.15f, 0.88f);
			Planes[P] = FVector(FMath::Cos(Th) * FMath::Cos(El), FMath::Sin(Th) * FMath::Cos(El), FMath::Sin(El)).GetSafeNormal();
			PlaneD[P] = Rnd.FRandRange(0.58f, 0.86f);
		}

		TArray<FVector> Grid;
		TArray<FVector2D> GridUv;
		Grid.Reserve((Rings + 1) * (Segs + 1));
		GridUv.Reserve((Rings + 1) * (Segs + 1));
		for (int32 R = 0; R <= Rings; R++)
		{
			const float Phi = UE_PI * (float)R / (float)Rings;
			const float Sp = FMath::Sin(Phi);
			const float Cp = FMath::Cos(Phi);
			for (int32 Sg = 0; Sg <= Segs; Sg++)
			{
				const float Th = UE_TWO_PI * (float)Sg / (float)Segs;
				FVector D(Sp * FMath::Cos(Th), Sp * FMath::Sin(Th), Cp);
				// sharp ridged granite crags (1 - |sin|)
				const float Ridge1 = 1.0f - FMath::Abs(FMath::Sin(D.X * 2.9f + D.Y * 2.1f + PhaseA));
				const float Ridge2 = 1.0f - FMath::Abs(FMath::Cos(D.Z * 3.7f - D.X * 2.4f + PhaseB));
				float Rad = 0.78f + 0.28f * Ridge1 + 0.16f * Ridge2;
				FVector Unit = D * Rad;
				// slice flat fracture planes so rock has genuine angular granite faces
				for (int32 P = 0; P < 6; P++)
				{
					const float Over = FVector::DotProduct(Unit, Planes[P]) - PlaneD[P];
					if (Over > 0.f) Unit -= Planes[P] * (Over * 0.92f);
				}
				// flatten underside slightly so it anchors naturally into the slope
				if (Unit.Z < -0.25f) Unit.Z = -0.25f + (Unit.Z + 0.25f) * 0.45f;
				FVector Scaled(Unit.X * Rx, Unit.Y * Ry, Unit.Z * Rz);
				FVector Rotated(Scaled.X * Cy - Scaled.Y * Sy, Scaled.X * Sy + Scaled.Y * Cy, Scaled.Z);
				Grid.Add(Center + Rotated);
				GridUv.Add(FVector2D((float)Sg / Segs, (float)R / Rings));
			}
		}

		// Emit per-triangle vertices with crisp faceted granite normals
		auto EmitTri = [&](int32 I0, int32 I1, int32 I2)
		{
			const FVector& A = Grid[I0];
			const FVector& B = Grid[I1];
			const FVector& Vc = Grid[I2];
			FVector Face = FVector::CrossProduct(Vc - A, B - A);
			const FVector Centroid = (A + B + Vc) * (1.0 / 3.0) - Center;
			int32 J1 = I1, J2 = I2;
			if (FVector::DotProduct(Face, Centroid) < 0.0)
			{
				Swap(J1, J2);
				Face = -Face;
			}
			const FVector N = Face.GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
			const int32 VBase = RVerts.Num();
			RVerts.Add(Grid[I0]); RVerts.Add(Grid[J1]); RVerts.Add(Grid[J2]);
			RNorms.Add(N);        RNorms.Add(N);        RNorms.Add(N);
			RUvs.Add(GridUv[I0]); RUvs.Add(GridUv[J1]); RUvs.Add(GridUv[J2]);
			RTris.Append({ VBase, VBase + 1, VBase + 2 });
		};

		for (int32 R = 0; R < Rings; R++)
		{
			for (int32 Sg = 0; Sg < Segs; Sg++)
			{
				const int32 A = R * (Segs + 1) + Sg;
				const int32 B = A + Segs + 1;
				if (R > 0) EmitTri(A, A + 1, B);
				if (R < Rings - 1) EmitTri(A + 1, B + 1, B);
			}
		}
	};

	FRandomStream RockDice(Hole.Number * 431 + 19);
	// 1) Craggy granite outcrops along water shorelines
	if (Hole.SurfaceRes > 0)
	{
		int32 ShoreCount = 0;
		for (int32 Attempt = 0; Attempt < 1400 && ShoreCount < 28; Attempt++)
		{
			const float U = RockDice.FRandRange(0.05f, 0.95f);
			const float V = RockDice.FRandRange(0.05f, 0.95f);
			const int32 I = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
			const float WaterD = Hole.SurfaceB[I + 1] / 100.f;
			const float Fairway = (Hole.SurfaceA[I] - 128) / 10.f;
			const float Tee = (Hole.SurfaceA[I + 3] - 128) / 10.f;
			if (WaterD < 0.96f || WaterD > 1.16f || Fairway < 2.5f || Tee < 3.0f) continue;
			const float X = Hole.MinX + U * Hole.Width;
			const float Z = Hole.MinZ + V * Hole.Depth;
			const float Y = HqCourseArch::DrawnGroundHeight(Hole, X, Z);
			const float Rx = RockDice.FRandRange(65.f, 155.f);
			const float Ry = RockDice.FRandRange(55.f, 135.f);
			const float Rz = RockDice.FRandRange(42.f, 95.f);
			AddCraggyRock(Hq::ToUnreal(X, Y - 0.14, Z), Rx, Ry, Rz, Attempt + 1);
			if (RockDice.FRand() < 0.65f)
			{
				const float Ang = RockDice.FRand() * UE_TWO_PI;
				const float Ox = X + FMath::Cos(Ang) * 1.15f;
				const float Oz = Z + FMath::Sin(Ang) * 1.15f;
				AddCraggyRock(Hq::ToUnreal(Ox, HqCourseArch::DrawnGroundHeight(Hole, Ox, Oz) - 0.10, Oz), Rx * 0.58f, Ry * 0.62f, Rz * 0.55f, Attempt + 99);
			}
			ShoreCount++;
		}
	}
	// 2) Multi-rock Nordic granite outcrop clusters framing the tee rough flanks (well off the line of play)
	for (const float Side : { -6.8f, 7.2f })
	{
		const float Fwd = Side < 0 ? 9.8f : 11.4f;
		const float X = Hole.Tee.X + C * Side + S * Fwd;
		const float Z = Hole.Tee.Z + S * Side - C * Fwd;
		const float Y = HqCourseArch::DrawnGroundHeight(Hole, X, Z);
		const int32 BaseSeed = Side < 0 ? 17 : 41;
		// main angular granite boulder
		AddCraggyRock(Hq::ToUnreal(X, Y - 0.08, Z), 95.f, 78.f, 56.f, BaseSeed);
		// companion leaning slab
		const float X2 = X + C * (Side > 0 ? 0.95f : -0.95f) + S * 0.45f;
		const float Z2 = Z + S * (Side > 0 ? 0.95f : -0.95f) - C * 0.45f;
		AddCraggyRock(Hq::ToUnreal(X2, Hole.HeightAt(X2, Z2) - 0.09, Z2), 62.f, 52.f, 38.f, BaseSeed + 13);
		// two smaller satellite stones
		const float X3 = X - C * (Side > 0 ? 0.75f : -0.75f) - S * 0.55f;
		const float Z3 = Z - S * (Side > 0 ? 0.75f : -0.75f) + C * 0.55f;
		AddCraggyRock(Hq::ToUnreal(X3, Hole.HeightAt(X3, Z3) - 0.05, Z3), 38.f, 32.f, 24.f, BaseSeed + 29);
		const float X4 = X + C * (Side > 0 ? 0.35f : -0.35f) + S * 1.10f;
		const float Z4 = Z + S * (Side > 0 ? 0.35f : -0.35f) - C * 1.10f;
		AddCraggyRock(Hq::ToUnreal(X4, Hole.HeightAt(X4, Z4) - 0.04, Z4), 30.f, 26.f, 18.f, BaseSeed + 47);
	}
	// 3) Organic Nordic granite boulder accents tucked behind bunker lips & rough slopes (off play line)
	if (Hole.SurfaceRes > 0)
	{
		int32 SlopeRocks = 0;
		for (int32 Attempt = 0; Attempt < 180 && SlopeRocks < 14; Attempt++)
		{
			const float U = RockDice.FRandRange(0.08f, 0.92f);
			const float V = RockDice.FRandRange(0.08f, 0.92f);
			const int32 I = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
			const float Fairway = (Hole.SurfaceA[I] - 128) / 10.f;
			const float Green = Hole.SurfaceA[I + 1] / 100.f;
			const float Bunker = Hole.SurfaceA[I + 2] / 100.f;
			const float Tee = (Hole.SurfaceA[I + 3] - 128) / 10.f;
			const float WaterB = Hole.SurfaceB[I + 1] / 100.f;
			const bool bNearBunkerLip = false; // Keep bunker edges clean & manicured
			const bool bRoughSlope = (Fairway > 5.5f && Fairway < 26.f && RockDice.FRand() < 0.35f);
			if ((!bNearBunkerLip && !bRoughSlope) || Green < 1.32f || Tee < 5.0f || WaterB < 1.12f) continue;
			const float X = Hole.MinX + U * Hole.Width;
			const float Z = Hole.MinZ + V * Hole.Depth;
			const float Y = HqCourseArch::DrawnGroundHeight(Hole, X, Z);
			if (Y < Hole.WaterLevel + 0.35f) continue;
			const float Rx = RockDice.FRandRange(65.f, 125.f);
			const float Ry = RockDice.FRandRange(55.f, 105.f);
			const float Rz = RockDice.FRandRange(38.f, 72.f);
			AddCraggyRock(Hq::ToUnreal(X, Y - 0.14, Z), Rx, Ry, Rz, Attempt + 211);
			// 1-2 smaller companion stones nestled beside the main boulder
			const int32 Companions = 1 + (Attempt % 2);
			for (int32 Cp = 0; Cp < Companions; Cp++)
			{
				const float Ang = RockDice.FRand() * UE_TWO_PI;
				const float Dist = RockDice.FRandRange(0.75f, 1.45f);
				const float Ox = X + FMath::Cos(Ang) * Dist;
				const float Oz = Z + FMath::Sin(Ang) * Dist;
				AddCraggyRock(Hq::ToUnreal(Ox, HqCourseArch::DrawnGroundHeight(Hole, Ox, Oz) - 0.08, Oz), Rx * 0.48f, Ry * 0.50f, Rz * 0.46f, Attempt + 307 + Cp * 19);
			}
			SlopeRocks++;
		}
	}
	// 4) Authentic Nordic mossy dry-stone wall (stengärdesgård) bordering the tee rough flank
	if (Hole.SurfaceRes > 0 && Hole.Arch.HasFeature(TEXT("stone-wall-tee")))
	{
		// Place opposite the cart path side so wall & path frame the tee corridor harmoniously
		const float WallSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
		const float BaseLat = WallSide * 13.5f;
		for (int32 WIdx = 0; WIdx < 42; WIdx++)
		{
			const float Fwd = 7.5f + WIdx * 0.92f;
			const float Weave = FMath::Sin(Fwd * 0.14f + Hole.Number) * 1.1f;
			const float Lat = BaseLat + Weave;
			const float X = Hole.Tee.X + C * Lat + S * Fwd;
			const float Z = Hole.Tee.Z + S * Lat - C * Fwd;
			const float U = (X - Hole.MinX) / Hole.Width;
			const float V = (Z - Hole.MinZ) / Hole.Depth;
			if (U <= 0.02f || V <= 0.02f || U >= 0.98f || V >= 0.98f) continue;
			const int32 I = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
			const float Fairway = (Hole.SurfaceA[I] - 128) / 10.f;
			const float Bunker = Hole.SurfaceA[I + 2] / 100.f;
			const float WaterB = Hole.SurfaceB[I + 1] / 100.f;
			if (Fairway < 2.2f || Bunker < 1.18f || WaterB < 1.15f) continue;
			const float Y = HqCourseArch::DrawnGroundHeight(Hole, X, Z);
			if (Y < Hole.WaterLevel + 0.45f) continue;
			// Two courses of stacked irregular granite fieldstones
			const float Rx1 = RockDice.FRandRange(44.f, 62.f);
			const float Ry1 = RockDice.FRandRange(38.f, 52.f);
			const float Rz1 = RockDice.FRandRange(30.f, 44.f);
			AddCraggyRock(Hq::ToUnreal(X, Y + 0.14, Z), Rx1, Ry1, Rz1, WIdx * 13 + Hole.Number * 7);
			if (WIdx % 5 != 0)
			{
				const float Ox = X + S * RockDice.FRandRange(-0.18f, 0.18f) + C * RockDice.FRandRange(-0.12f, 0.12f);
				const float Oz = Z - C * RockDice.FRandRange(-0.18f, 0.18f) + S * RockDice.FRandRange(-0.12f, 0.12f);
				AddCraggyRock(Hq::ToUnreal(Ox, Y + 0.56, Oz), Rx1 * 0.78f, Ry1 * 0.74f, Rz1 * 0.74f, WIdx * 29 + 503);
			}
		}
	}
	if (RVerts.Num() > 0)
	{
		const TArray<FVector2D> EmptyUv;
		const TArray<FLinearColor> EmptyCol;
		const TArray<FProcMeshTangent> EmptyTan;
		Rocks->CreateMeshSection_LinearColor(0, RVerts, RTris, RNorms, RUvs, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
		if (UMaterialInterface* RM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Rock.M_Rock"))) Rocks->SetMaterial(0, RM);
	}
}

void AHqWorld::BuildCourseProps()
{
	const float C = FMath::Cos(Hole.TeeHeading);
	const float S = FMath::Sin(Hole.TeeHeading);
	const float TeeYawDeg = FMath::RadiansToDegrees(Hole.TeeHeading);

	// Helper to place a rotated box in game-local frame around an origin (game metres -> Unreal cm)
	auto PlaceLocalBox = [&](const FVector& OriginU, float BaseYawDeg, const FVector& LocalOffsetCm, const FVector& SizeCm, const TCHAR* Mat, float ExtraPitch = 0.f, float ExtraRoll = 0.f)
	{
		const FRotator FrameRot(0.f, BaseYawDeg, 0.f);
		const FVector WorldPos = OriginU + FrameRot.RotateVector(LocalOffsetCm);
		const FRotator WorldRot = (FQuat(FrameRot) * FQuat(FRotator(ExtraPitch, 0.f, ExtraRoll))).Rotator();
		UStaticMeshComponent* BoxC = AddShape(TEXT("Cube"), Mat, WorldPos, SizeCm / 100.0, WorldRot);
		if (BoxC && Hole.Course == TEXT("magic-golf")) BoxC->SetCastShadow(false);
		HoleParts.Add(BoxC);
	};

	auto SampleSurface = [&](float X, float Z, float& OutFairway, float& OutGreen, float& OutBunker, float& OutTee, float& OutWater) -> bool
	{
		if (Hole.SurfaceRes <= 0) return false;
		const float U = (X - Hole.MinX) / Hole.Width;
		const float V = (Z - Hole.MinZ) / Hole.Depth;
		if (U <= 0.01f || V <= 0.01f || U >= 0.99f || V >= 0.99f) return false;
		const int32 I = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
		OutFairway = (Hole.SurfaceA[I] - 128) / 10.f;
		OutGreen = Hole.SurfaceA[I + 1] / 100.f;
		OutBunker = Hole.SurfaceA[I + 2] / 100.f;
		OutTee = (Hole.SurfaceA[I + 3] - 128) / 10.f;
		OutWater = Hole.SurfaceB[I + 1] / 100.f;
		return true;
	};

	// =========================================================================
	// 1. TEE BOX FURNITURE (Iteration 6): Hole-info sign, Nordic slatted bench, sleeper edging
	// =========================================================================
	if (Hole.Course != TEXT("block-kingdom") && Hole.Course != TEXT("block-valley") && Hole.Course != TEXT("cliff-coast") && Hole.Course != TEXT("autumn-ridge") && Hole.Course != TEXT("old-heath") && !HqThemedWorlds::IsThemedCourse(Hole.Course) && !HqMiniGames::IsMiniGame(Hole.Course))
	{
	// 1a) Championship golf-club tee sign (left flank of tee, angled toward player, dynamic 1024x640 plaque)
	{
		const float X = Hole.Tee.X + C * (-3.75f) + S * 6.45f;
		const float Z = Hole.Tee.Z + S * (-3.75f) - C * 6.45f;
		const float Y = Hole.HeightAt(X, Z);
		const FVector BaseU = Hq::ToUnreal(X, Y, Z);
		// Negative yaw rotates local -X (front face) toward the right (+Y), directly facing the player on the tee
		const float SignYaw = TeeYawDeg - 18.f;
		const FRotator FrameRot(0.f, SignYaw, 0.f);

		// granite footing plinth
		PlaceLocalBox(BaseU, SignYaw, FVector(0, 0, 5), FVector(30, 132, 14), TEXT("M_Rock"));
		// two sturdy dark-timber upright posts + pyramid bronze caps
		for (const float Py : { -56.f, 56.f })
		{
			PlaceLocalBox(BaseU, SignYaw, FVector(0, Py, 72), FVector(11, 11, 142), TEXT("M_DarkTimber"));
			PlaceLocalBox(BaseU, SignYaw, FVector(0, Py, 145), FVector(14.5f, 14.5f, 6.5f), TEXT("M_Bronze"));
		}
		// top crossbeam & bottom rail
		PlaceLocalBox(BaseU, SignYaw, FVector(0, 0, 135), FVector(13, 128, 8.5f), TEXT("M_DarkTimber"));
		PlaceLocalBox(BaseU, SignYaw, FVector(0, 0, 65), FVector(11, 116, 7.5f), TEXT("M_DarkTimber"));
		// bronze backing frame & beveled trim
		PlaceLocalBox(BaseU, SignYaw, FVector(0.5f, 0, 100), FVector(6.5f, 104, 68), TEXT("M_Bronze"));

		// Dynamic 1024x640 championship plaque texture on an explicit front-facing UV-mapped quad (96 x 60 cm = 1.6:1)
		TeeSignTex = HqBuildTeeSignTexture(Hole, this);
		if (UMaterialInterface* BasePlaque = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Plaque.M_Plaque")))
		{
			TeeSignMat = UMaterialInstanceDynamic::Create(BasePlaque, this);
			if (TeeSignMat && TeeSignTex)
			{
				TeeSignMat->SetTextureParameterValue(TEXT("SignTex"), TeeSignTex);
			}
		}

		UProceduralMeshComponent* SignFace = NewObject<UProceduralMeshComponent>(this);
		SignFace->SetupAttachment(RootComponent);
		SignFace->SetMobility(EComponentMobility::Static);
		SignFace->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		SignFace->SetCastShadow(false);
		SignFace->bUseAsyncCooking = true;
		SignFace->RegisterComponent();
		HoleParts.Add(SignFace);

		const float HalfW = 48.0f;
		const float HalfH = 30.0f;
		const float CenterZ = 100.0f;
		const float FaceX = -3.35f; // sits 0.6 cm proud of the bronze backing board on the player-facing (-X) side
		const FVector TL = BaseU + FrameRot.RotateVector(FVector(FaceX, -HalfW, CenterZ + HalfH));
		const FVector TR = BaseU + FrameRot.RotateVector(FVector(FaceX, +HalfW, CenterZ + HalfH));
		const FVector BR = BaseU + FrameRot.RotateVector(FVector(FaceX, +HalfW, CenterZ - HalfH));
		const FVector BL = BaseU + FrameRot.RotateVector(FVector(FaceX, -HalfW, CenterZ - HalfH));
		const FVector FrontN = FrameRot.RotateVector(FVector(-1.f, 0.f, 0.f)).GetSafeNormal();

		TArray<FVector> Verts = { TL, TR, BR, BL };
		TArray<FVector> Norms = { FrontN, FrontN, FrontN, FrontN };
		TArray<FVector2D> Uvs = { FVector2D(0.0, 0.0), FVector2D(1.0, 0.0), FVector2D(1.0, 1.0), FVector2D(0.0, 1.0) };
		// Outward -X normal winding in UE left-handed coordinates
		TArray<int32> Tris = { 0, 2, 1, 0, 3, 2 };
		const TArray<FVector2D> EmptyUv;
		const TArray<FLinearColor> EmptyCol;
		const TArray<FProcMeshTangent> EmptyTan;
		SignFace->CreateMeshSection_LinearColor(0, Verts, Tris, Norms, Uvs, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
		if (TeeSignMat) SignFace->SetMaterial(0, TeeSignMat);
	}

	// 1b) Nordic slatted timber golf bench (right flank of tee, angled slightly inward)
	{
		const float X = Hole.Tee.X + C * 4.15f + S * 6.25f;
		const float Z = Hole.Tee.Z + S * 4.15f - C * 6.25f;
		const float Y = Hole.HeightAt(X, Z);
		const FVector BaseU = Hq::ToUnreal(X, Y, Z);
		const float BenchYaw = TeeYawDeg - 30.f;
		// 4 dark-timber legs + side stretchers
		for (const float Ly : { -66.f, 66.f })
		{
			PlaceLocalBox(BaseU, BenchYaw, FVector(-18, Ly, 22), FVector(8, 8, 46), TEXT("M_DarkTimber"));
			PlaceLocalBox(BaseU, BenchYaw, FVector(18, Ly, 22), FVector(8, 8, 46), TEXT("M_DarkTimber"));
			PlaceLocalBox(BaseU, BenchYaw, FVector(0, Ly, 42), FVector(46, 8, 7), TEXT("M_DarkTimber"));
			PlaceLocalBox(BaseU, BenchYaw, FVector(0, Ly, 14), FVector(40, 6, 6), TEXT("M_DarkTimber"));
			// angled backrest upright
			PlaceLocalBox(BaseU, BenchYaw, FVector(22, Ly, 64), FVector(7, 8, 46), TEXT("M_DarkTimber"), -12.f, 0.f);
		}
		// 3 warm Nordic timber seat slats
		for (const float Sx : { -14.f, 0.f, 14.f })
		{
			PlaceLocalBox(BaseU, BenchYaw, FVector(Sx, 0, 46.5f), FVector(11.5f, 158, 4.2f), TEXT("M_Timber"));
		}
		// 2 warm timber backrest slats
		PlaceLocalBox(BaseU, BenchYaw, FVector(21, 0, 66), FVector(4.f, 158, 12.f), TEXT("M_Timber"), -12.f, 0.f);
		PlaceLocalBox(BaseU, BenchYaw, FVector(24, 0, 81), FVector(4.f, 158, 12.f), TEXT("M_Timber"), -12.f, 0.f);
	}

	}
	// (tee sign plinth & bench rest directly on turf without protruding border planks)

	// =========================================================================
	// 1B. LOCAL FAB MULTI-PART ASSET & BRIDGE HELPERS (gitignored /Game/Fab/)
	// =========================================================================
	struct FFabGroup
	{
		TArray<FSoftObjectPath> Paths;
		FBox UnionBox = FBox(ForceInit);
	};
	auto LoadFabGroup = [&](const TCHAR* FolderPath) -> const FFabGroup&
	{
		static TMap<FString, FFabGroup> FabCache;
		FString Key(FolderPath);
		if (const FFabGroup* Found = FabCache.Find(Key)) return *Found;
		FFabGroup Group;
		FAssetRegistryModule& ARM = FModuleManager::LoadModuleChecked<FAssetRegistryModule>("AssetRegistry");
		TArray<FAssetData> Assets;
		ARM.Get().GetAssetsByPath(FName(FolderPath), Assets, true);
		for (const FAssetData& AD : Assets)
		{
			if (AD.AssetClassPath == UStaticMesh::StaticClass()->GetClassPathName())
			{
				if (UStaticMesh* SM = Cast<UStaticMesh>(AD.GetAsset()))
				{
					if (IsValid(SM))
					{
						const FBox BB = SM->GetBoundingBox();
						if (BB.IsValid)
						{
							Group.Paths.Add(AD.GetSoftObjectPath());
							Group.UnionBox += BB;
						}
					}
				}
			}
		}
		return FabCache.Add(Key, MoveTemp(Group));
	};

	auto SpawnFabGroup = [&](const TCHAR* FolderPath, const FVector& WorldLoc, const FRotator& Rot, const FVector& Scale,
		bool bCenterXY = true, bool bSitOnMinZ = true, float SinkCm = 0.f, bool bShadow = true) -> bool
	{
		const FFabGroup& G = LoadFabGroup(FolderPath);
		if (G.Paths.Num() == 0 || !G.UnionBox.IsValid) return false;
		const FVector Ctr = G.UnionBox.GetCenter();
		const FVector LocalShift(
			bCenterXY ? -Ctr.X : 0.0,
			bCenterXY ? -Ctr.Y : 0.0,
			bSitOnMinZ ? -G.UnionBox.Min.Z : 0.0
		);
		const FVector WorldOffset = Rot.RotateVector(LocalShift * Scale) - FVector(0.0, 0.0, (double)SinkCm);
		const FVector FinalLoc = WorldLoc + WorldOffset;
		int32 Spawned = 0;
		for (const FSoftObjectPath& SoftPath : G.Paths)
		{
			UStaticMesh* SM = Cast<UStaticMesh>(SoftPath.TryLoad());
			if (!IsValid(SM)) continue;
			UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(this);
			if (!IsValid(Comp)) continue;
			Comp->SetupAttachment(RootComponent);
			Comp->SetMobility(EComponentMobility::Static);
			Comp->SetStaticMesh(SM);
			Comp->SetWorldLocationAndRotation(FinalLoc, Rot);
			Comp->SetWorldScale3D(Scale);
			Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Comp->SetCastShadow(bShadow);
			Comp->RegisterComponent();
			HoleParts.Add(Comp);
			Spawned++;
		}
		return Spawned > 0;
	};

	auto SpawnFabAtHeight = [&](const TCHAR* FolderPath, const FVector& WorldLoc, const FRotator& Rot, float TargetHeightM,
		float SinkM = 0.25f, bool bShadow = true) -> bool
	{
		const FFabGroup& G = LoadFabGroup(FolderPath);
		if (G.Paths.Num() == 0 || !G.UnionBox.IsValid) return false;
		const FVector Sz = G.UnionBox.GetSize();
		const double H = FMath::Max(10.0, Sz.Z);
		const double Sc = (TargetHeightM * 100.0) / H;
		return SpawnFabGroup(FolderPath, WorldLoc, Rot, FVector(Sc), true, true, SinkM * 100.f, bShadow);
	};

	// SWI-151 filtered Fab placement helpers
	auto SpawnFabPick = [&](const TCHAR* FolderPath, const FVector& WorldLoc, const FRotator& Rot,
		float TargetHeightM, float SinkM, const TCHAR* MustContain, const TCHAR* ExcludeA, const TCHAR* ExcludeB = TEXT(""), bool bShadow = true) -> bool
	{
		FAssetRegistryModule& ARM = FModuleManager::LoadModuleChecked<FAssetRegistryModule>("AssetRegistry");
		TArray<FAssetData> Assets;
		ARM.Get().GetAssetsByPath(FName(FolderPath), Assets, true);
		TArray<UStaticMesh*> Meshes;
		TArray<USkeletalMesh*> Skels;
		FBox Union(ForceInit);
		TSet<FString> Seen;
		const FString Must(MustContain), ExA(ExcludeA), ExB(ExcludeB);
		for (const FAssetData& AD : Assets)
		{
			const FString Name = AD.AssetName.ToString();
			if (Name.Contains(TEXT("LOD1")) || Name.Contains(TEXT("LOD2")) || Name.Contains(TEXT("LOD3")) || Name.Contains(TEXT("Billboard"))) continue;
			if (!Must.IsEmpty() && !Name.Contains(Must)) continue;
			if (!ExA.IsEmpty() && Name.Contains(ExA)) continue;
			if (!ExB.IsEmpty() && Name.Contains(ExB)) continue;
			const FString Obj = AD.GetSoftObjectPath().ToString();
			if (Seen.Contains(Obj)) continue;
			Seen.Add(Obj);
			if (AD.AssetClassPath == UStaticMesh::StaticClass()->GetClassPathName())
			{
				if (UStaticMesh* SM = Cast<UStaticMesh>(AD.GetAsset()))
				{
					if (!IsValid(SM)) continue;
					Meshes.Add(SM);
					Union += SM->GetBoundingBox();
				}
			}
			else if (AD.AssetClassPath == USkeletalMesh::StaticClass()->GetClassPathName())
			{
				if (USkeletalMesh* SK = Cast<USkeletalMesh>(AD.GetAsset()))
				{
					if (!IsValid(SK)) continue;
					Skels.Add(SK);
					Union += SK->GetBounds().GetBox();
				}
			}
		}
		if (Meshes.Num() + Skels.Num() == 0 || !Union.IsValid) return false;
		const double H = FMath::Max(1.0, (double)Union.GetSize().Z);
		const double Sc = (TargetHeightM * 100.0) / H;
		const FVector Ctr = Union.GetCenter();
		const FVector LocalShift(-Ctr.X, -Ctr.Y, -Union.Min.Z);
		const FVector FinalLoc = WorldLoc + Rot.RotateVector(LocalShift * Sc) - FVector(0.0, 0.0, (double)SinkM * 100.0);
		int32 Spawned = 0;
		for (UStaticMesh* SM : Meshes)
		{
			UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(this);
			Comp->SetupAttachment(RootComponent);
			Comp->SetMobility(EComponentMobility::Static);
			Comp->SetStaticMesh(SM);
			Comp->SetWorldLocationAndRotation(FinalLoc, Rot);
			Comp->SetWorldScale3D(FVector(Sc));
			Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Comp->SetCastShadow(bShadow);
			Comp->RegisterComponent();
			HoleParts.Add(Comp);
			Spawned++;
		}
		for (USkeletalMesh* SK : Skels)
		{
			USkeletalMeshComponent* Comp = NewObject<USkeletalMeshComponent>(this);
			Comp->SetupAttachment(RootComponent);
			Comp->SetMobility(EComponentMobility::Movable);
			Comp->SetSkeletalMesh(SK);
			Comp->SetWorldLocationAndRotation(FinalLoc, Rot);
			Comp->SetWorldScale3D(FVector(Sc));
			Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Comp->SetCastShadow(bShadow);
			Comp->RegisterComponent();
			HoleParts.Add(Comp);
			Spawned++;
		}
		return Spawned > 0;
	};

	auto SpawnMeshAtHeight = [&](const TCHAR* MeshPath, const FVector& WorldLoc, const FRotator& Rot, float TargetHeightM, float SinkM, bool bShadow = true) -> bool
	{
		UObject* Obj = LoadObject<UObject>(nullptr, MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (!Obj) return false;
		FBox Box(ForceInit);
		UStaticMesh* SM = Cast<UStaticMesh>(Obj);
		USkeletalMesh* SK = Cast<USkeletalMesh>(Obj);
		if (SM) Box = SM->GetBoundingBox();
		else if (SK) Box = SK->GetBounds().GetBox();
		else return false;
		if (!Box.IsValid) return false;
		const double H = FMath::Max(1.0, (double)Box.GetSize().Z);
		const double Sc = (TargetHeightM * 100.0) / H;
		const FVector Ctr = Box.GetCenter();
		const FVector LocalShift(-Ctr.X, -Ctr.Y, -Box.Min.Z);
		const FVector FinalLoc = WorldLoc + Rot.RotateVector(LocalShift * Sc) - FVector(0.0, 0.0, (double)SinkM * 100.0);
		USceneComponent* Added = nullptr;
		if (SM)
		{
			UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(this);
			Comp->SetupAttachment(RootComponent);
			Comp->SetMobility(EComponentMobility::Static);
			Comp->SetStaticMesh(SM);
			Added = Comp;
		}
		else
		{
			USkeletalMeshComponent* Comp = NewObject<USkeletalMeshComponent>(this);
			Comp->SetupAttachment(RootComponent);
			Comp->SetMobility(EComponentMobility::Movable);
			Comp->SetSkeletalMesh(SK);
			Added = Comp;
		}
		Added->SetWorldLocationAndRotation(FinalLoc, Rot);
		Added->SetWorldScale3D(FVector(Sc));
		if (UPrimitiveComponent* Prim = Cast<UPrimitiveComponent>(Added))
		{
			Prim->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Prim->SetCastShadow(bShadow);
		}
		Added->RegisterComponent();
		HoleParts.Add(Added);
		return true;
	};


	auto SpawnFabBridge = [&](const FVector& CenterU, float BridgeYawDeg, float SpanM, float WidthM, bool bGrandStone) -> bool
	{
		const bool bSakura = (Hole.Course == TEXT("old-heath"));
		const bool bMagicB = (Hole.Course == TEXT("magic-golf"));
		const bool bDinoOrPirate = (Hole.Course == TEXT("dino-safari") || Hole.Course == TEXT("pirate-island"));
		const TCHAR* Primary = TEXT("/Game/Fab/Bridges/Japanese_Stone_Bridge");
		const TCHAR* Fallback = TEXT("/Game/Fab/Bridges/Japanese_Arched_Wooden_Bridge");
		bool bIsDyavolski = false;

		if (bMagicB)
		{
			Primary = TEXT("/Game/Fab/Bridges/Japanese_Stone_Bridge");
			Fallback = TEXT("/Game/Fab/Bridges/Japanese_Arched_Wooden_Bridge");
		}
		else if (bSakura)
		{
			Primary = (Hole.Number % 2 == 0)
				? TEXT("/Game/Fab/Bridges/Japanese_Arched_Wooden_Bridge")
				: TEXT("/Game/Fab/Bridges/Japanese_Stone_Bridge");
			Fallback = (Hole.Number % 2 == 0)
				? TEXT("/Game/Fab/Bridges/Japanese_Stone_Bridge")
				: TEXT("/Game/Fab/Bridges/Japanese_Arched_Wooden_Bridge");
		}
		else if (bDinoOrPirate)
		{
			Primary = TEXT("/Game/Fab/Bridges/Japanese_Arched_Wooden_Bridge");
			Fallback = TEXT("/Game/Fab/Bridges/Japanese_Stone_Bridge");
		}
		else
		{
			// autumn-ridge & cliff-coast: weathered Quixel stone & arched timber bridges
			Primary = (bGrandStone || Hole.Number % 2 == 1)
				? TEXT("/Game/Fab/Bridges/Japanese_Stone_Bridge")
				: TEXT("/Game/Fab/Bridges/Japanese_Arched_Wooden_Bridge");
			Fallback = TEXT("/Game/Fab/Bridges/Japanese_Arched_Wooden_Bridge");
		}

		const FFabGroup* G = &LoadFabGroup(Primary);
		const TCHAR* Chosen = Primary;
		if (G->Paths.Num() == 0)
		{
			G = &LoadFabGroup(Fallback);
			Chosen = Fallback;
			bIsDyavolski = false;
		}
		if (G->Paths.Num() == 0 || !G->UnionBox.IsValid) return false;

		const FVector Sz = G->UnionBox.GetSize();
		const double MeshLenX = FMath::Max(50.0, Sz.X);
		const double MeshWidY = FMath::Max(50.0, Sz.Y);
		const double TargetLenCm = FMath::Clamp((double)SpanM * 100.0, 520.0, 2600.0);
		const double TargetWidCm = FMath::Clamp((double)WidthM * 100.0, 220.0, 540.0);
		const double ScaleX = TargetLenCm / MeshLenX;
		double ScaleY = FMath::Clamp(TargetWidCm / MeshWidY, ScaleX * 0.65, ScaleX * 1.35);
		double ScaleZ = FMath::Clamp(ScaleX * (bIsDyavolski ? 0.52 : 0.72), 0.75, 2.6);
		if (bIsDyavolski)
		{
			// Photogrammetry bridge includes tall stone piers; sink piers below bank level so the stone arch crowns cleanly
			ScaleY = FMath::Clamp(ScaleX * 0.85, 0.70, 1.85);
			const float SinkCm = (float)(Sz.Z * ScaleZ * 0.42);
			return SpawnFabGroup(Chosen, CenterU, FRotator(0.f, BridgeYawDeg, 0.f), FVector(ScaleX, ScaleY, ScaleZ), true, true, SinkCm, true);
		}
		const float SinkCm = 24.f;
		return SpawnFabGroup(Chosen, CenterU, FRotator(0.f, BridgeYawDeg, 0.f), FVector(ScaleX, ScaleY, ScaleZ), true, true, SinkCm, true);
	};

	// =========================================================================
	// 2. WOODEN ARCHED FOOTBRIDGE NEAR POND (Iteration 7)
	// =========================================================================
	if (Hole.SurfaceRes > 0)
	{
		const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Fwd2D(S, -C);
		const FVector2D Right2D(C, S);
		float BestScore = -1e9f;
		float BestX = 0.f, BestZ = 0.f, BestDirX = 1.f, BestDirZ = 0.f;

		for (float FwdM = 35.f; FwdM <= 145.f; FwdM += 3.0f)
		for (float SideM = -44.f; SideM <= 44.f; SideM += 3.0f)
		{
			const float X = Hole.Tee.X + Right2D.X * SideM + Fwd2D.X * FwdM;
			const float Z = Hole.Tee.Z + Right2D.Y * SideM + Fwd2D.Y * FwdM;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
			if (Wa < 0.96f || Wa > 1.07f || Fw < 2.2f || Te < 4.0f || Gr < 1.3f) continue;

			// Compute shoreline gradient (pointing away from water)
			float FwP, GrP, BkP, TeP, WaPx, WaMx, WaPz, WaMz;
			if (!SampleSurface(X + 1.5f, Z, FwP, GrP, BkP, TeP, WaPx)) continue;
			if (!SampleSurface(X - 1.5f, Z, FwP, GrP, BkP, TeP, WaMx)) continue;
			if (!SampleSurface(X, Z + 1.5f, FwP, GrP, BkP, TeP, WaPz)) continue;
			if (!SampleSurface(X, Z - 1.5f, FwP, GrP, BkP, TeP, WaMz)) continue;
			FVector2D Grad(WaPx - WaMx, WaPz - WaMz);
			if (Grad.SizeSquared() < 1e-5f) continue;
			Grad.Normalize();
			// Bridge runs roughly tangential along the bank/inlet so its arch & rails are clearly visible from tee
			FVector2D Tang(-Grad.Y, Grad.X);
			const float Score = 120.f - FMath::Abs(FwdM - 62.f) - FMath::Abs(SideM - 18.f) * 0.6f;
			if (Score > BestScore)
			{
				BestScore = Score;
				BestX = X - Grad.X * 1.1f; // tuck slightly over the water edge
				BestZ = Z - Grad.Y * 1.1f;
				BestDirX = Tang.X;
				BestDirZ = Tang.Y;
			}
		}

		if (BestScore > -1e8f)
		{
			const float BridgeLenM = 8.4f;
			const float BridgeW = 210.f; // cm
			const float ArchH = 68.f;    // cm
			const float BankY = FMath::Max(Hole.WaterLevel + 0.25f, Hole.HeightAt(BestX, BestZ));
			const FVector CenterU = Hq::ToUnreal(BestX, BankY, BestZ);
			// Bridge forward in Unreal: (-BestDirZ, BestDirX, 0)
			const float BridgeYaw = FMath::RadiansToDegrees(FMath::Atan2(BestDirX, -BestDirZ));

			if (!SpawnFabBridge(CenterU, BridgeYaw, BridgeLenM, BridgeW / 100.f, false))
			{
			// Stone abutment footings at both ends
			PlaceLocalBox(CenterU, BridgeYaw, FVector(-BridgeLenM * 50.f, 0, -14), FVector(95, BridgeW + 36, 56), TEXT("M_Rock"));
			PlaceLocalBox(CenterU, BridgeYaw, FVector(BridgeLenM * 50.f, 0, -14), FVector(95, BridgeW + 36, 56), TEXT("M_Rock"));

			// Arched wooden deck planks + curved side stringers
			constexpr int32 Planks = 22;
			for (int32 K = 0; K < Planks; K++)
			{
				const float T = ((float)K + 0.5f) / (float)Planks * 2.f - 1.f; // -1..+1
				const float Xcm = T * (BridgeLenM * 50.f);
				const float Zcm = ArchH * (1.f - T * T);
				const float SlopeRad = FMath::Atan(-2.f * T * ArchH / (BridgeLenM * 50.f));
				const float PitchDeg = FMath::RadiansToDegrees(SlopeRad);
				PlaceLocalBox(CenterU, BridgeYaw, FVector(Xcm, 0, Zcm), FVector(33.f, BridgeW, 7.5f), TEXT("M_Timber"), PitchDeg, 0.f);
			}
			// Side stringer beams + vertical posts + arched handrails
			constexpr int32 Segs = 6;
			for (const float SideY : { -BridgeW * 0.5f + 6.f, BridgeW * 0.5f - 6.f })
			{
				for (int32 P = 0; P <= Segs; P++)
				{
					const float T = (float)P / (float)Segs * 2.f - 1.f;
					const float Xcm = T * (BridgeLenM * 50.f);
					const float Zcm = ArchH * (1.f - T * T);
					// sturdy vertical rail post + bronze post cap
					PlaceLocalBox(CenterU, BridgeYaw, FVector(Xcm, SideY, Zcm + 48.f), FVector(11.f, 11.f, 108.f), TEXT("M_DarkTimber"));
					PlaceLocalBox(CenterU, BridgeYaw, FVector(Xcm, SideY, Zcm + 104.f), FVector(13.5f, 13.5f, 4.f), TEXT("M_Bronze"));
				}
				for (int32 P = 0; P < Segs; P++)
				{
					const float T0 = (float)P / (float)Segs * 2.f - 1.f;
					const float T1 = (float)(P + 1) / (float)Segs * 2.f - 1.f;
					const float Tm = 0.5f * (T0 + T1);
					const float X0 = T0 * BridgeLenM * 50.f, Z0 = ArchH * (1.f - T0 * T0);
					const float X1 = T1 * BridgeLenM * 50.f, Z1 = ArchH * (1.f - T1 * T1);
					const float SegLen = FMath::Sqrt((X1 - X0) * (X1 - X0) + (Z1 - Z0) * (Z1 - Z0)) + 4.f;
					const float PitchDeg = FMath::RadiansToDegrees(FMath::Atan2(Z1 - Z0, X1 - X0));
					const float Xm = 0.5f * (X0 + X1), Zm = 0.5f * (Z0 + Z1);
					// side deck stringer, mid rail, and top handrail
					PlaceLocalBox(CenterU, BridgeYaw, FVector(Xm, SideY, Zm - 8.f), FVector(SegLen, 14.f, 18.f), TEXT("M_DarkTimber"), PitchDeg, 0.f);
					PlaceLocalBox(CenterU, BridgeYaw, FVector(Xm, SideY, Zm + 52.f), FVector(SegLen, 7.f, 7.f), TEXT("M_DarkTimber"), PitchDeg, 0.f);
					PlaceLocalBox(CenterU, BridgeYaw, FVector(Xm, SideY, Zm + 96.f), FVector(SegLen, 10.f, 8.f), TEXT("M_DarkTimber"), PitchDeg, 0.f);
				}
			}
			}
		}
	}

	// =========================================================================
	// 3. FAIRWAY DISTANCE MARKERS: 150m (yellow-banded) & 100m (red-banded) stakes
	// =========================================================================
	if (Hole.SurfaceRes > 0)
	{
		const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
		const FVector2D ToTee = (Tee2D - Pin2D);
		const float HoleLen = ToTee.Size();
		if (HoleLen > 125.f)
		{
			const FVector2D Dir = ToTee / HoleLen;
			const FVector2D Perp(-Dir.Y, Dir.X);
			for (const float DistM : { 150.f, 100.f })
			{
				if (DistM > HoleLen - 35.f) continue;
				const FVector2D Mid = Pin2D + Dir * DistM;
				const TCHAR* BandMat = DistM > 120.f ? TEXT("M_YellowPaint") : TEXT("M_RedPaint");
				// Scan left and right from centerline to find fairway edge
				for (const float Sign : { -1.f, 1.f })
				{
					bool bSawFairway = false;
					for (float Off = 0.f; Off <= 45.f; Off += 1.2f)
					{
						const float X = Mid.X + Perp.X * Sign * Off;
						const float Z = Mid.Y + Perp.Y * Sign * Off;
						float Fw, Gr, Bk, Te, Wa;
						if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) break;
						if (Fw < 0.2f) bSawFairway = true;
						if (bSawFairway && Fw >= 1.1f && Fw <= 3.2f && Wa > 1.15f && Bk > 1.15f)
						{
							const float Y = Hole.HeightAt(X, Z);
							const FVector P = Hq::ToUnreal(X, Y, Z);
							// crisp striped yardage pole (1.35m tall)
							HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_Pole"), P + FVector(0, 0, 67), FVector(0.048, 0.048, 1.35)));
							HoleParts.Add(AddShape(TEXT("Cylinder"), BandMat, P + FVector(0, 0, 106), FVector(0.052, 0.052, 0.28)));
							HoleParts.Add(AddShape(TEXT("Sphere"), BandMat, P + FVector(0, 0, 136), FVector(0.056)));
							break;
						}
					}
				}
			}
		}
	}

	// =========================================================================
	// 4. WATER HAZARD STAKES (angled crisp red stakes around pond perimeter)
	// =========================================================================
	if (Hole.SurfaceRes > 0)
	{
		TArray<FVector2D> Stakes;
		FRandomStream Dice(Hole.Number * 613 + 7);
		for (int32 Attempt = 0; Attempt < 3200 && Stakes.Num() < 28; Attempt++)
		{
			const float U = Dice.FRandRange(0.05f, 0.95f);
			const float V = Dice.FRandRange(0.05f, 0.95f);
			const float X = Hole.MinX + U * Hole.Width;
			const float Z = Hole.MinZ + V * Hole.Depth;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
			if (Wa < 1.03f || Wa > 1.13f || Fw < 0.9f || Te < 3.5f || Gr < 1.20f) continue;
			bool bClose = false;
			for (const FVector2D& Prev : Stakes)
			{
				if (FVector2D::DistSquared(Prev, FVector2D(X, Z)) < 10.5f * 10.5f) { bClose = true; break; }
			}
			if (bClose) continue;
			Stakes.Add(FVector2D(X, Z));
			const float Y = Hole.HeightAt(X, Z);
			if (Y < Hole.WaterLevel + 0.15f) continue;
			const FVector P = Hq::ToUnreal(X, Y, Z);
			const float Yaw = Dice.FRandRange(0.f, 360.f);
			HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_RedPaint"), P + FVector(0, 0, 36), FVector(0.036, 0.036, 0.76), FRotator(9.f, Yaw, 0.f)));
		}
	}

	// =========================================================================
	// 5. BUNKER RAKES (resting naturally on the grass lip beside each bunker)
	// =========================================================================
	if (Hole.SurfaceRes > 0)
	{
		TArray<FVector2D> Rakes;
		FRandomStream Dice(Hole.Number * 829 + 11);
		for (int32 Attempt = 0; Attempt < 2200 && Rakes.Num() < 8; Attempt++)
		{
			const float U = Dice.FRandRange(0.05f, 0.95f);
			const float V = Dice.FRandRange(0.05f, 0.95f);
			const float X = Hole.MinX + U * Hole.Width;
			const float Z = Hole.MinZ + V * Hole.Depth;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
			if (Bk < 1.04f || Bk > 1.15f || Wa < 1.2f) continue;
			bool bClose = false;
			for (const FVector2D& Prev : Rakes)
			{
				if (FVector2D::DistSquared(Prev, FVector2D(X, Z)) < 14.f * 14.f) { bClose = true; break; }
			}
			if (bClose) continue;
			Rakes.Add(FVector2D(X, Z));
			const float Y = Hole.HeightAt(X, Z);
			const FVector BaseU = Hq::ToUnreal(X, Y, Z);
			const float RakeYaw = Dice.FRandRange(0.f, 360.f);
			// wooden handle resting on lip + bronze T-head + 7 teeth
			PlaceLocalBox(BaseU, RakeYaw, FVector(0, 0, 7.f), FVector(138.f, 3.0f, 3.0f), TEXT("M_Timber"), 2.f, 0.f);
			PlaceLocalBox(BaseU, RakeYaw, FVector(68.f, 0, 6.f), FVector(4.5f, 36.f, 4.5f), TEXT("M_Bronze"));
			for (int32 T = -3; T <= 3; T++)
			{
				PlaceLocalBox(BaseU, RakeYaw, FVector(68.f, T * 5.2f, 2.5f), FVector(2.2f, 1.8f, 7.5f), TEXT("M_Bronze"));
			}
		}
	}

	// =========================================================================
	// 6. NORDIC SPLIT-RAIL TIMBER FENCE (selective parkland landmark)
	// =========================================================================
	if (Hole.SurfaceRes > 0 && (Hole.Arch.HasFeature(TEXT("split-rail-fence")) || (Hole.Arch.Zone == TEXT("resort-parkland") && (Hole.Number % 3 == 1))))
	{
		TArray<FVector> Posts;
		for (int32 K = 0; K < 14; K++)
		{
			const float FwdM = 6.f + K * 3.8f;
			// scan left rough for a clean woodland edge spot (~14m..20m outside fairway)
			const float FenceSign = (Hole.Number % 2 == 1) ? -1.f : 1.f;
			for (float Lat = 10.5f; Lat <= 30.f; Lat += 1.4f)
			{
				const float SideM = FenceSign * Lat;
				const float X = Hole.Tee.X + C * SideM + S * FwdM;
				const float Z = Hole.Tee.Z + S * SideM - C * FwdM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
				if (Fw >= 3.0f && Fw <= 18.f && Wa > 1.22f && Bk > 1.20f)
				{
					const float Y = Hole.HeightAt(X, Z);
					Posts.Add(Hq::ToUnreal(X, Y, Z));
					break;
				}
			}
		}
		for (int32 K = 0; K < Posts.Num(); K++)
		{
			const FVector& P = Posts[K];
			HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_DarkTimber"), P + FVector(0, 0, 52), FVector(0.12, 0.12, 1.12)));
			if (K + 1 < Posts.Num())
			{
				const FVector Delta = Posts[K + 1] - P;
				const float Len = Delta.Size();
				if (Len > 80.f && Len < 750.f)
				{
					const FVector Mid = (P + Posts[K + 1]) * 0.5f;
					const FRotator RailRot = Delta.Rotation();
					HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Timber"), Mid + FVector(0, 0, 88), FVector(Len / 100.0, 0.06, 0.09), RailRot));
					HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Timber"), Mid + FVector(0, 0, 48), FVector(Len / 100.0, 0.06, 0.09), RailRot));
				}
			}
		}
	}

	// =========================================================================
	// 7. WOODEN GOLF HALFWAY SHELTER / PAVILION (selective non-clubhouse landmark)
	// =========================================================================
	if (Hole.SurfaceRes > 0 && !Hole.Arch.HasFeature(TEXT("clubhouse-lodge")) && (Hole.Number % 4 == 0))
	{
		bool bPlaced = false;
		for (float FwdM = 78.f; FwdM <= 132.f && !bPlaced; FwdM += 9.f)
		{
			for (const float SideM : { -22.f, -26.f, 24.f, 28.f })
			{
				const float X = Hole.Tee.X + C * SideM + S * FwdM;
				const float Z = Hole.Tee.Z + S * SideM - C * FwdM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
				if (Fw < 8.f || Fw > 24.f || Wa < 1.35f || Bk < 1.3f || Gr < 1.4f) continue;
				const float Y = Hole.HeightAt(X, Z);
				const FVector BaseU = Hq::ToUnreal(X, Y, Z);
				const float ShelterYaw = TeeYawDeg + (SideM < 0 ? 75.f : -75.f);
				// timber deck floor
				PlaceLocalBox(BaseU, ShelterYaw, FVector(0, 0, 8), FVector(260, 380, 18), TEXT("M_Timber"));
				// 4 heavy dark-timber corner posts
				for (const float Px : { -115.f, 115.f })
				{
					for (const float Py : { -172.f, 172.f })
					{
						PlaceLocalBox(BaseU, ShelterYaw, FVector(Px, Py, 134), FVector(16, 16, 255), TEXT("M_DarkTimber"));
					}
				}
				// header beams
				PlaceLocalBox(BaseU, ShelterYaw, FVector(-115, 0, 254), FVector(16, 368, 16), TEXT("M_DarkTimber"));
				PlaceLocalBox(BaseU, ShelterYaw, FVector(115, 0, 254), FVector(16, 368, 16), TEXT("M_DarkTimber"));
				// pitched Nordic slate gable roof (left & right slopes)
				PlaceLocalBox(BaseU, ShelterYaw, FVector(-76, 0, 294), FVector(186, 420, 12), TEXT("M_SlateRoof"), 24.f, 0.f);
				PlaceLocalBox(BaseU, ShelterYaw, FVector(76, 0, 294), FVector(186, 420, 12), TEXT("M_SlateRoof"), -24.f, 0.f);
				PlaceLocalBox(BaseU, ShelterYaw, FVector(0, 0, 333), FVector(20, 424, 16), TEXT("M_DarkTimber"));
				// slatted rear windbreak wall + interior bench
				PlaceLocalBox(BaseU, ShelterYaw, FVector(-115, 0, 130), FVector(6, 332, 220), TEXT("M_Timber"));
				PlaceLocalBox(BaseU, ShelterYaw, FVector(-86, 0, 56), FVector(46, 310, 8), TEXT("M_Timber"));
				bPlaced = true;
				break;
			}
		}
	}

	// =========================================================================
	// 8. POND SHORELINE REEDS & CATTAILS (open-source fallback only when Megaplant reeds absent)
	// =========================================================================
	const bool bHasRealReeds = (Hole.Course == TEXT("autumn-ridge")) && (LoadObject<USkeletalMesh>(nullptr, TEXT("/Game/Megaplant_Library/Plant_Dry_Common_Reeds/Plant_Dry_Common_Reeds_01/Plant_Dry_Common_Reed_A.Plant_Dry_Common_Reed_A"), nullptr, LOAD_NoWarn | LOAD_Quiet) != nullptr);
	if (Hole.SurfaceRes > 0 && !Hole.bBlock && !Hole.bCartoon && !bHasRealReeds)
	{
		UProceduralMeshComponent* Reeds = NewObject<UProceduralMeshComponent>(this);
		Reeds->SetupAttachment(RootComponent);
		Reeds->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Reeds->SetCastShadow(false);
		Reeds->bUseAsyncCooking = true;
		Reeds->SetMobility(EComponentMobility::Static);
		Reeds->SetCastShadow(false);
		Reeds->RegisterComponent();
		HoleParts.Add(Reeds);

		TArray<FVector> RV, RN;
		TArray<FVector2D> RUv;
		TArray<int32> RT;
		FRandomStream ReedDice(Hole.Number * 733 + 29);
		int32 Clumps = 0;
		for (float Gz = Hole.MinZ + 4.f; Gz <= Hole.MinZ + Hole.Depth - 4.f && Clumps < 650; Gz += 2.6f)
		for (float Gx = Hole.MinX + 4.f; Gx <= Hole.MinX + Hole.Width - 4.f && Clumps < 650; Gx += 2.6f)
		{
			const float X = Gx + ReedDice.FRandRange(-0.9f, 0.9f);
			const float Z = Gz + ReedDice.FRandRange(-0.9f, 0.9f);
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
			const float ShoreH = HqCourseArch::DrawnGroundHeight(Hole, X, Z); if (Wa < 0.955f || Wa > 1.14f || ShoreH < Hole.WaterLevel - 0.08f || Fw < 1.1f || Te < 4.0f || Gr < 1.15f) continue; if (FMath::Sin(X * 0.22f + Z * 0.17f) < -0.38f) continue;
			const float Y = FMath::Max(Hole.WaterLevel - 0.12f, HqCourseArch::DrawnGroundHeight(Hole, X, Z));
			const FVector CenterU = Hq::ToUnreal(X, Y, Z);
			// 12 slender curved reed blades per clump
			for (int32 B = 0; B < 16; B++)
			{
				const float Ang = ReedDice.FRandRange(0.f, UE_TWO_PI);
				const float Rad = ReedDice.FRandRange(0.f, 85.f);
				const float H = ReedDice.FRandRange(95.f, 175.f);
				const float Lean = ReedDice.FRandRange(12.f, 38.f);
				const float W = ReedDice.FRandRange(5.0f, 8.2f);
				const FVector Base = CenterU + FVector(FMath::Cos(Ang) * Rad, FMath::Sin(Ang) * Rad, -4.f);
				const FVector Mid = Base + FVector(FMath::Cos(Ang) * Lean * 0.45f, FMath::Sin(Ang) * Lean * 0.45f, H * 0.55f);
				const FVector Tip = Base + FVector(FMath::Cos(Ang) * Lean, FMath::Sin(Ang) * Lean, H);
				const FVector Side(-FMath::Sin(Ang) * W, FMath::Cos(Ang) * W, 0.f);
				const FVector N(FMath::Cos(Ang), FMath::Sin(Ang), 0.35f);
				const int32 V0 = RV.Num();
				RV.Append({ Base - Side, Base + Side, Mid - Side * 0.65f, Mid + Side * 0.65f, Tip });
				for (int32 q = 0; q < 5; q++) RN.Add(N.GetSafeNormal());
				RUv.Append({ FVector2D(0, 0), FVector2D(1, 0), FVector2D(0, 0.55f), FVector2D(1, 0.55f), FVector2D(0.5f, 1.f) });
				RT.Append({ V0, V0 + 1, V0 + 2, V0 + 1, V0 + 3, V0 + 2, V0 + 2, V0 + 3, V0 + 4 });
				// Occasional velvety dark-brown cattail head on tall stalks
				if (B < 3 && Clumps % 2 == 0)
				{
					HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_Cattail"), Tip - FVector(0, 0, 14.f), FVector(0.036, 0.036, 0.24)));
				}
			}
			Clumps++;
		}
		if (RV.Num() > 0)
		{
			const TArray<FVector2D> EmptyUv;
			const TArray<FLinearColor> EmptyCol;
			const TArray<FProcMeshTangent> EmptyTan;
			Reeds->CreateMeshSection_LinearColor(0, RV, RT, RN, RUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
			if (UMaterialInterface* RM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Reed.M_Reed"))) Reeds->SetMaterial(0, RM);
		}
	}
	else if (Hole.SurfaceRes > 0 && Hole.bBlock)
	{
		// Orthogonal stepped 1.4m voxel curbing along pond shoreline & bunker rims (eliminates diagonal terrain wedges!)
		UStaticMesh* CurbCube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		UMaterialInterface* BasicMatV = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (CurbCube && BasicMatV)
		{
			auto MakeCurbISM = [&](const FColor& C) -> UInstancedStaticMeshComponent* {
				UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(BasicMatV, this);
				M->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(C));
				UInstancedStaticMeshComponent* I = NewObject<UInstancedStaticMeshComponent>(this);
				I->SetupAttachment(RootComponent);
				I->SetMobility(EComponentMobility::Static);
				I->SetStaticMesh(CurbCube);
				I->SetMaterial(0, M);
				I->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				I->SetCastShadow(false);
				I->RegisterComponent();
				HoleParts.Add(I);
				return I;
			};
			UInstancedStaticMeshComponent* ShoreStone = MakeCurbISM(FColor(148, 144, 126));
			UInstancedStaticMeshComponent* ShoreMoss  = MakeCurbISM(FColor(66, 128, 56));
			UInstancedStaticMeshComponent* BunkRim    = MakeCurbISM(FColor(74, 124, 54));
			TArray<FTransform> TStone, TMoss, TBunk;
			const float Step = 1.4f;
			for (float Gz = Hole.MinZ + 4.f; Gz <= Hole.MinZ + Hole.Depth - 4.f; Gz += Step)
			for (float Gx = Hole.MinX + 4.f; Gx <= Hole.MinX + Hole.Width - 4.f; Gx += Step)
			{
				const float X = FMath::FloorToFloat(Gx / Step) * Step + Step * 0.5f;
				const float Z = FMath::FloorToFloat(Gz / Step) * Step + Step * 0.5f;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
				const float Y = HqCourseArch::DrawnGroundHeight(Hole, X, Z);
				if (Wa >= 0.98f && Wa <= 1.08f && Fw > 1.2f && Te > 3.5f && Gr > 1.5f)
				{
					const float TopY = Hole.WaterLevel + 0.12f;
					const bool bMoss = (((int32)FMath::FloorToInt(X + Z)) & 1) == 0;
					(bMoss ? TMoss : TStone).Add(FTransform(FRotator::ZeroRotator, Hq::ToUnreal(X, TopY - 0.35f, Z), FVector(Step * 1.15f, Step * 1.15f, 0.65f)));
				}
			}
			if (TStone.Num() > 0) ShoreStone->AddInstances(TStone, false, true, false);
			if (TMoss.Num() > 0)  ShoreMoss->AddInstances(TMoss, false, true, false);
			if (TBunk.Num() > 0)  BunkRim->AddInstances(TBunk, false, true, false);
		}
	}

	// =========================================================================
	// 9. DRIFTING SUNLIT AUTUMN LEAVES (Iteration 8)
	// =========================================================================
	if (Hole.bAutumn)
	{
		UProceduralMeshComponent* Leaves = NewObject<UProceduralMeshComponent>(this);
		Leaves->SetupAttachment(RootComponent);
		Leaves->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Leaves->SetCastShadow(false);
		Leaves->bUseAsyncCooking = true;
		Leaves->SetMobility(EComponentMobility::Static);
		Leaves->SetCastShadow(false);
		Leaves->RegisterComponent();
		HoleParts.Add(Leaves);

		TArray<FVector> LV, LN;
		TArray<FVector2D> LUv;
		TArray<int32> LT;
		FRandomStream LeafDice(Hole.Number * 521 + 17);
		for (int32 K = 0; K < 110; K++)
		{
			const float FwdM = LeafDice.FRandRange(8.f, 88.f);
			const float SideM = LeafDice.FRandRange(-28.f, 28.f);
			const float X = Hole.Tee.X + C * SideM + S * FwdM;
			const float Z = Hole.Tee.Z + S * SideM - C * FwdM;
			const float Y = Hole.HeightAt(X, Z) + LeafDice.FRandRange(1.4f, 11.5f);
			const FVector CenterU = Hq::ToUnreal(X, Y, Z);
			const float Sz = LeafDice.FRandRange(7.f, 13.f);
			const FRotator R(LeafDice.FRandRange(-55.f, 55.f), LeafDice.FRandRange(0.f, 360.f), LeafDice.FRandRange(-55.f, 55.f));
			const FVector Ax = R.RotateVector(FVector(Sz, 0, 0));
			const FVector Ay = R.RotateVector(FVector(0, Sz * 0.72f, 0));
			const FVector N = R.RotateVector(FVector(0, 0, 1));
			const int32 V0 = LV.Num();
			LV.Append({ CenterU - Ax, CenterU + Ay, CenterU + Ax, CenterU - Ay });
			for (int32 q = 0; q < 4; q++) LN.Add(N);
			LUv.Append({ FVector2D(0, 0.5f), FVector2D(0.5f, 1), FVector2D(1, 0.5f), FVector2D(0.5f, 0) });
			LT.Append({ V0, V0 + 1, V0 + 2, V0, V0 + 2, V0 + 3 });
		}
		const TArray<FVector2D> EmptyUv;
		const TArray<FLinearColor> EmptyCol;
		const TArray<FProcMeshTangent> EmptyTan;
		Leaves->CreateMeshSection_LinearColor(0, LV, LT, LN, LUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
		if (UMaterialInterface* LM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_FallingLeaf.M_FallingLeaf"))) Leaves->SetMaterial(0, LM);
	}
	// =========================================================================
	// 9. DISTANT LAYERED MISTY BLUE-GREY MOUNTAIN SILHOUETTES (100-Course Rulebook)
	// =========================================================================
	// The measured reference perimeter already has a scanned alpine range.
	// A second ring of opaque silhouette cards cuts through its snow line.
	if (!Hole.IsReferenceStand() && Hole.Arch.MountainBackdrop > 0.15f && (Hole.Course == TEXT("autumn-ridge") || Hole.Course == TEXT("old-heath")))
	{
		UProceduralMeshComponent* Mtns = NewObject<UProceduralMeshComponent>(this);
		Mtns->SetupAttachment(RootComponent);
		Mtns->SetMobility(EComponentMobility::Static);
		Mtns->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Mtns->SetCastShadow(false);
		Mtns->bUseAsyncCooking = true;
		Mtns->RegisterComponent();
		HoleParts.Add(Mtns);

		const float CenterX = Hole.MinX + Hole.Width * 0.5f;
		const float CenterZ = Hole.MinZ + Hole.Depth * 0.5f;
		const float BaseY = FMath::Max(Hole.WaterLevel - 8.f, -14.f);
		const float MScale = (Hole.Course == TEXT("old-heath")) ? 0.62f : Hole.Arch.MountainBackdrop;
		const float HSeed = Hole.Number * 2.13f + 0.9f;
		TArray<FVector> MV, MN;
		TArray<FVector2D> MUv;
		TArray<int32> MT;
		for (int32 Layer = 0; Layer < 2; Layer++)
		{
			const float RadiusM = (Layer == 0) ? 1420.f : 2080.f;
			const float PeakBase = (Layer == 0) ? 118.f : 192.f;
			const float PeakAmp = (Layer == 0) ? 68.f : 112.f;
			constexpr int32 Segs = 128;
			const int32 VStart = MV.Num();
			for (int32 I = 0; I <= Segs; I++)
			{
				const float Ang = ((float)I / (float)Segs) * UE_TWO_PI;
				const float Wx = CenterX + FMath::Cos(Ang) * RadiusM;
				const float Wz = CenterZ + FMath::Sin(Ang) * RadiusM;
				const float Wave = 0.50f + 0.30f * FMath::Sin(Ang * 3.f + HSeed + Layer * 1.4f)
					+ 0.22f * FMath::Sin(Ang * 7.f - HSeed * 1.3f + Layer * 2.1f)
					+ 0.14f * FMath::Cos(Ang * 13.f + HSeed * 0.7f);
				const float TopY = BaseY + (PeakBase + PeakAmp * FMath::Max(0.15f, Wave)) * MScale;
				const FVector BotU = Hq::ToUnreal(Wx, BaseY - 25.f, Wz);
				const FVector TopU = Hq::ToUnreal(Wx, TopY, Wz);
				const FVector InN = (Hq::ToUnreal(CenterX, TopY * 0.4f, CenterZ) - TopU).GetSafeNormal();
				MV.Add(BotU); MV.Add(TopU);
				MN.Add(InN); MN.Add(InN);
				MUv.Add(FVector2D((float)I / (float)Segs, 0.f));
				MUv.Add(FVector2D((float)I / (float)Segs, Layer == 0 ? 0.72f : 1.0f));
			}
			for (int32 I = 0; I < Segs; I++)
			{
				const int32 A = VStart + I * 2;
				const int32 B = A + 1;
				const int32 C2 = A + 2;
				const int32 D2 = A + 3;
				MT.Append({ A, B, C2, C2, B, D2 });
				MT.Append({ A, C2, B, C2, D2, B });
			}
		}
		const TArray<FVector2D> EmptyUv; const TArray<FLinearColor> EmptyCol; const TArray<FProcMeshTangent> EmptyTan;
		Mtns->CreateMeshSection_LinearColor(0, MV, MT, MN, MUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
		if (UMaterialInterface* MM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_DistantMountain.M_DistantMountain")))
		{
			UMaterialInstanceDynamic* MtnMid = UMaterialInstanceDynamic::Create(MM, this);
			if (Hole.Course == TEXT("old-heath"))
			{
				MtnMid->SetVectorParameterValue(TEXT("HazeTint"), Hole.bAutumn ? FLinearColor(0.32f, 0.24f, 0.22f, 1.f) : FLinearColor(0.20f, 0.22f, 0.34f, 1.f));
				MtnMid->SetVectorParameterValue(TEXT("PeakTint"), Hole.bAutumn ? FLinearColor(0.14f, 0.10f, 0.09f, 1.f) : FLinearColor(0.08f, 0.09f, 0.16f, 1.f));
			}
			else
			{
				MtnMid->SetVectorParameterValue(TEXT("HazeTint"), Hole.bAutumn ? FLinearColor(0.30f, 0.25f, 0.28f, 1.f) : FLinearColor(0.18f, 0.27f, 0.42f, 1.f));
				MtnMid->SetVectorParameterValue(TEXT("PeakTint"), Hole.bAutumn ? FLinearColor(0.12f, 0.10f, 0.14f, 1.f) : FLinearColor(0.06f, 0.11f, 0.20f, 1.f));
			}
			Mtns->SetMaterial(0, MtnMid);
		}
	}

	// =========================================================================
	// 10. MASSIVE SCULPTED GRANITE ROCK OUTCROPS (10-24 m craggy ledges)
	// =========================================================================
	if (Hole.SurfaceRes > 0 && Hole.Course != TEXT("cliff-coast") && Hole.Course != TEXT("autumn-ridge") && Hole.Course != TEXT("old-heath") && (Hole.Arch.RockOutcropDensity >= 0.45f || Hole.Arch.HasFeature(TEXT("granite-outcrops"))))
	{
		UProceduralMeshComponent* Outcrops = NewObject<UProceduralMeshComponent>(this);
		Outcrops->SetupAttachment(RootComponent);
		Outcrops->SetMobility(EComponentMobility::Static);
		Outcrops->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Outcrops->SetCastShadow(true);
		Outcrops->bUseAsyncCooking = true;
		Outcrops->RegisterComponent();
		HoleParts.Add(Outcrops);

		TArray<FVector> RV, RN;
		TArray<FVector2D> RUv;
		TArray<int32> RT;
		FRandomStream RockDice(Hole.Number * 1307 + 41);

		// Helper: emit an angular, flat-faceted Nordic granite rock shelf sunk into the slope (crisp geological strata, zero Play-Doh!)
		auto EmitCrag = [&](float X, float Z, float RxM, float RzM, float HeightM, float YawRad)
		{
			const float Cy = FMath::Cos(YawRad), Sy = FMath::Sin(YawRad);
			constexpr int32 Rings = 7;
			constexpr int32 Secs = 12;
			const float CragSeed = RockDice.FRandRange(0.f, 60.f);
			TArray<FVector> Grid;
			Grid.SetNum((Rings + 1) * (Secs + 1));
			for (int32 R = 0; R <= Rings; R++)
			{
				const float Frac = (float)R / (float)Rings;
				// Terraced angular granite shelf: steep fractured cliff side + flat-ish weathered table top
				const float RadProf = (R == Rings) ? 0.14f : FMath::Pow(1.f - Frac * 0.84f, 0.42f);
				const float StepH = FMath::Min(1.f, FMath::Pow(Frac, 0.52f) + 0.08f * FMath::Sin(Frac * UE_PI * 3.f));
				for (int32 S2 = 0; S2 <= Secs; S2++)
				{
					const float Ang = ((float)(S2 % Secs) / (float)Secs) * UE_TWO_PI;
					// Angular broken-rock ridge silhouette
					const float Crag = 0.74f + 0.28f * FMath::Sin(Ang * 3.f + CragSeed)
						+ 0.18f * FMath::Cos(Ang * 5.f - CragSeed * 0.9f + (float)R * 0.9f)
						+ 0.10f * FMath::Sin(Ang * 7.f + CragSeed * 1.7f);
					const float Lx = FMath::Cos(Ang) * RxM * RadProf * Crag;
					const float Lz = FMath::Sin(Ang) * RzM * RadProf * Crag;
					const float Wx = X + Lx * Cy - Lz * Sy;
					const float Wz = Z + Lx * Sy + Lz * Cy;
					const float LocalGround = Hole.HeightAt(Wx, Wz);
					const float Wy = LocalGround - 1.8f + (HeightM + 1.8f) * StepH * (0.82f + 0.22f * Crag);
					Grid[R * (Secs + 1) + S2] = Hq::ToUnreal(Wx, Wy, Wz);
				}
			}
			const int32 Stride = Secs + 1;
			const FVector CenterU = Hq::ToUnreal(X, Hole.HeightAt(X, Z) - 2.2f, Z);
			// Emit flat-shaded angular granite facets oriented strictly outward from crag center (solid, closed, zero inverted faces!)
			auto EmitFacet = [&](const FVector& P0, const FVector& P1, const FVector& P2, const FVector2D& U0, const FVector2D& U1, const FVector2D& U2)
			{
				FVector A = P0, B = P1, C3 = P2;
				FVector Face = FVector::CrossProduct(C3 - A, B - A);
				const FVector TriMid = (A + B + C3) * (1.f / 3.f);
				if (FVector::DotProduct(Face, TriMid - CenterU) < 0.f) { Swap(B, C3); Face = -Face; }
				const FVector N = Face.GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
				const int32 V0 = RV.Num();
				RV.Add(A); RV.Add(B); RV.Add(C3);
				RN.Add(N); RN.Add(N); RN.Add(N);
				RUv.Add(U0); RUv.Add(U1); RUv.Add(U2);
				RT.Append({ V0, V0 + 1, V0 + 2 });
			};
			for (int32 R = 0; R < Rings; R++)
			for (int32 S2 = 0; S2 < Secs; S2++)
			{
				const FVector& P00 = Grid[R * Stride + S2];
				const FVector& P10 = Grid[(R + 1) * Stride + S2];
				const FVector& P01 = Grid[R * Stride + S2 + 1];
				const FVector& P11 = Grid[(R + 1) * Stride + S2 + 1];
				const FVector2D U00((float)S2 / Secs, (float)R / Rings);
				const FVector2D U10((float)S2 / Secs, (float)(R + 1) / Rings);
				const FVector2D U01((float)(S2 + 1) / Secs, (float)R / Rings);
				const FVector2D U11((float)(S2 + 1) / Secs, (float)(R + 1) / Rings);
				EmitFacet(P00, P01, P10, U00, U01, U10);
				EmitFacet(P01, P11, P10, U01, U11, U10);
			}
			// Close the weathered granite table-top cap cleanly
			const FVector ApexU = Hq::ToUnreal(X, Hole.HeightAt(X, Z) + HeightM * 0.96f, Z);
			for (int32 S2 = 0; S2 < Secs; S2++)
			{
				EmitFacet(Grid[Rings * Stride + S2], Grid[Rings * Stride + S2 + 1], ApexU, FVector2D(0.5f, 0.9f), FVector2D(0.6f, 0.9f), FVector2D(0.5f, 1.0f));
			}
		};

		// Place dramatic multi-lobe granite outcrops flanking fairway, tee & green
		const float HoleDist = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
		const int32 OutcropTarget = FMath::Clamp(FMath::RoundToInt(3.f + Hole.Arch.RockOutcropDensity * 5.f), 3, 8);
		TArray<FVector2D> Placed;
		// Anchor 1: dramatic foreground/midground right-flank cliff outcrop (visible right from tee, like Ridge Course H6!)
		const float HeroSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
		for (int32 Slot = 0; Slot < OutcropTarget; Slot++)
		{
			const float FwdM = (Slot == 0) ? 58.f : (Slot == 1 ? 105.f : (Slot == 2 ? FMath::Max(125.f, HoleDist - 22.f) : FMath::Clamp(HoleDist * RockDice.FRandRange(0.28f, 0.96f), 48.f, HoleDist + 22.f)));
			const float SideSign = (Slot == 0) ? HeroSide : ((Slot % 2 == 0) ? HeroSide : -HeroSide);
			for (float LatM = 20.5f; LatM <= 42.f; LatM += 2.2f)
			{
				const float X = Hole.Tee.X + C * (SideSign * LatM) + S * FwdM;
				const float Z = Hole.Tee.Z + S * (SideSign * LatM) - C * FwdM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
				if (Fw < 6.5f || Gr < 1.38f || Bk < 1.25f || Wa < 1.22f || Te < 18.0f) continue;
				bool bNear = false;
				for (const FVector2D& Prev : Placed) if (FVector2D::DistSquared(Prev, FVector2D(X, Z)) < 26.f * 26.f) { bNear = true; break; }
				if (bNear) continue;
				Placed.Add(FVector2D(X, Z));
				// Build a 3-lobe compound angular granite ledge (9..14 m long, 2.2..4.2 m tall, framing flanks cleanly)
				const float MainRx = RockDice.FRandRange(7.5f, 12.5f);
				const float MainRz = RockDice.FRandRange(5.0f, 8.8f);
				const float MainH = RockDice.FRandRange(2.1f, 3.8f) * (0.78f + 0.28f * Hole.Arch.RockOutcropDensity);
				const float Yaw = Hole.TeeHeading + RockDice.FRandRange(-0.55f, 0.55f);
				EmitCrag(X, Z, MainRx, MainRz, MainH, Yaw);
				EmitCrag(X + FMath::Cos(Yaw) * MainRx * 0.65f, Z + FMath::Sin(Yaw) * MainRx * 0.65f, MainRx * 0.68f, MainRz * 0.72f, MainH * 0.72f, Yaw + 0.4f);
				EmitCrag(X - FMath::Cos(Yaw) * MainRx * 0.60f, Z - FMath::Sin(Yaw) * MainRx * 0.60f, MainRx * 0.58f, MainRz * 0.65f, MainH * 0.58f, Yaw - 0.35f);
				break;
			}
		}
		if (RV.Num() > 0)
		{
			const TArray<FVector2D> EmptyUv; const TArray<FLinearColor> EmptyCol; const TArray<FProcMeshTangent> EmptyTan;
			Outcrops->CreateMeshSection_LinearColor(0, RV, RT, RN, RUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
			if (UMaterialInterface* RM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Rock.M_Rock"))) Outcrops->SetMaterial(0, RM);
		}
	}

	// (Dedicated world builders now run at top of BuildPlants so LandmarkExclusions prune overlapping trees)

	// Legacy 10C Sakura Valley block disabled — replaced by authentic Scottish Highlands HqOldHeath::Build
	if (Hole.Course == TEXT("__disabled_legacy_sakura__") && Hole.SurfaceRes > 0)
	{
		const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
		const FVector2D FwdS = (Pin2D - Tee2D).GetSafeNormal();
		const FVector2D RightS(-FwdS.Y, FwdS.X);
		const float HoleLen = FVector2D::Distance(Tee2D, Pin2D);
		const float SakuraYawDeg = -FMath::RadiansToDegrees(Hole.TeeHeading);

		// A) Local Quixel Megascans Granite Cliffs / Garden Boulders along valley flanks & water banks (CC0 M_Rock fallback)
		TArray<UStaticMesh*> SakuraRocks;
		for (const TCHAR* RockPath : {
			TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"),
			TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"),
			TEXT("/Game/Megascans/Cliffs/Nordic_Beach_Rock_Formation/nordic_beach_rock_formation_vflrejtfa_high/StaticMeshes/nordic_beach_rock_formation_vflrejtfa_high.nordic_beach_rock_formation_vflrejtfa_high"),
		})
		{
			if (UStaticMesh* RM = LoadObject<UStaticMesh>(nullptr, RockPath, nullptr, LOAD_NoWarn | LOAD_Quiet)) SakuraRocks.Add(RM);
		}
		if (SakuraRocks.Num() > 0)
		{
			TArray<UHierarchicalInstancedStaticMeshComponent*> RockComps;
			TArray<TArray<FTransform>> RockXforms;
			for (UStaticMesh* RM : SakuraRocks)
			{
				UHierarchicalInstancedStaticMeshComponent* RC = AddPlants(RM, 0.f, 750.f);
				RC->SetCastShadow(true);
				RockComps.Add(RC);
				RockXforms.AddDefaulted();
			}
			FRandomStream RDice(Hole.Number * 7919 + 41);
			for (int32 K = 0; K < 26; K++)
			{
				const float Along = RDice.FRandRange(18.f, FMath::Max(60.f, HoleLen * 0.96f));
				const float SideSign = (K % 2 == 0) ? -1.f : 1.f;
				const float Lat = SideSign * RDice.FRandRange(22.f, 56.f);
				const FVector2D P = Tee2D + FwdS * Along + RightS * Lat;
				const float Y = Hole.HeightAt(P.X, P.Y);
				if (Y < Hole.WaterLevel - 1.2f) continue;
				const int32 MIdx = K % SakuraRocks.Num();
				const FBox Box = SakuraRocks[MIdx]->GetBoundingBox();
				const double MeshH = FMath::Max(50.0, Box.Max.Z - Box.Min.Z);
				const float TargetH = RDice.FRandRange(2.4f, 6.2f);
				const double Sc = (TargetH * 100.0) / MeshH;
				FVector At = Hq::ToUnreal(P.X, Y - TargetH * 0.28f, P.Y);
				At.Z += -Box.Min.Z * Sc;
				const FRotator Rot(RDice.FRandRange(-4.f, 4.f), RDice.FRandRange(0.f, 360.f), RDice.FRandRange(-4.f, 4.f));
				RockXforms[MIdx].Add(FTransform(Rot, At, FVector(Sc * RDice.FRandRange(0.9f, 1.35f), Sc * RDice.FRandRange(0.9f, 1.35f), Sc)));
			}
			for (int32 MIdx = 0; MIdx < RockComps.Num(); MIdx++)
			{
				if (RockXforms[MIdx].Num() > 0) { RockComps[MIdx]->AddInstances(RockXforms[MIdx], false); RockComps[MIdx]->MarkRenderStateDirty(); }
			}
		}

		// B) Carved Granite Stone Lanterns (Toro) — auto-uses local Fab lantern if installed, else crisp procedural Japanese Toro
		const TArray<UStaticMesh*> LocalLanterns = FindLocalMegascansMeshes(TEXT("lantern"));
		// B) Ancient Scottish Highland Standing Stones (weathered granite monoliths framing the heath)
		{
			FRandomStream StoneDice(Hole.Number * 6131 + 29);
			const float RingSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
			const FVector2D CircleCenter = Tee2D + FwdS * 74.f + RightS * (RingSide * 34.f);
			for (int32 Si = 0; Si < 7; Si++)
			{
				const float Ang = ((float)Si / 7.f) * UE_TWO_PI + 0.35f;
				const float Rad = 7.5f + StoneDice.FRandRange(-1.2f, 1.4f);
				const FVector2D SP = CircleCenter + FVector2D(FMath::Cos(Ang) * Rad, FMath::Sin(Ang) * Rad);
				const float SY = Hole.HeightAt(SP.X, SP.Y);
				if (SY < Hole.WaterLevel + 0.4f) continue;
				const float MonH = StoneDice.FRandRange(3.2f, 5.4f);
				const float MonW = StoneDice.FRandRange(0.95f, 1.45f);
				const float MonD = StoneDice.FRandRange(0.55f, 0.85f);
				const FRotator MonRot(StoneDice.FRandRange(-7.f, 7.f), SakuraYawDeg + Si * 51.f, StoneDice.FRandRange(-6.f, 6.f));
				HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Rock"), Hq::ToUnreal(SP.X, SY + MonH * 0.44f, SP.Y), FVector(MonW, MonD, MonH), MonRot));
			}
			// Pair of weathered flanking trail marker cairns near tee approach
			for (const float SideSign : { -1.f, 1.f })
			{
				const FVector2D CP = Tee2D + FwdS * 14.5f + RightS * (SideSign * 10.5f);
				const float CY = Hole.HeightAt(CP.X, CP.Y);
				if (CY > Hole.WaterLevel + 0.3f)
				{
					HoleParts.Add(AddShape(TEXT("Sphere"), TEXT("M_Rock"), Hq::ToUnreal(CP.X, CY + 0.35f, CP.Y), FVector(1.05f, 0.95f, 0.72f), FRotator(0.f, SideSign * 22.f, 0.f)));
					HoleParts.Add(AddShape(TEXT("Sphere"), TEXT("M_Rock"), Hq::ToUnreal(CP.X + 0.08f, CY + 0.82f, CP.Y - 0.05f), FVector(0.68f, 0.62f, 0.52f), FRotator(0.f, SideSign * 47.f, 0.f)));
				}
			}
		}

		// Helper: check if (X,Z) is cleanly in the rough (never on mown fairway or tee!)
		auto IsCleanRough = [&](float X, float Z, float MinFairwaySd) -> bool
		{
			if (!Hole.IsClearOfPlayable(X, Z, 6.0f)) return false;
			const float U = (X - Hole.MinX) / Hole.Width;
			const float V = (Z - Hole.MinZ) / Hole.Depth;
			if (U <= 0.02f || V <= 0.02f || U >= 0.98f || V >= 0.98f) return false;
			const int32 Idx = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
			const float FwSd = (Hole.SurfaceA[Idx] - 128) / 10.f;
			const float TeeSd = (Hole.SurfaceA[Idx + 3] - 128) / 10.f;
			return FwSd >= MinFairwaySd && TeeSd >= 4.0f;
		};

		// C2) Vibrant purple Lavender flower beds around tee lanterns, flagstones & granite boulders + Bamboo & Cypress foreground framing
		{
			const TArray<USkeletalMesh*> LavMeshes = FindLocalMegaplantAssemblies(TEXT("lavender"));
			const TArray<USkeletalMesh*> BamMeshes = FindLocalMegaplantAssemblies(TEXT("heather"));
			const TArray<USkeletalMesh*> CypMeshes = FindLocalMegaplantAssemblies(TEXT("cypress"));
			FRandomStream GDice(Hole.Number * 3571 + 17);
			if (LavMeshes.Num() > 0)
			{
				UInstancedSkinnedMeshComponent* LavC = AddSkinnedPlants(LavMeshes[0], 0.f, 220.f);
				LavC->SetCastShadow(false);
				ApplyMegaplantSeasonTint(LavC, LavMeshes[0], TEXT("lavender"), 1, false);
				const FBox LBox = LavMeshes[0]->GetImportedBounds().GetBox();
				const double LMeshH = FMath::Max(1.0, LBox.Max.Z - LBox.Min.Z);
				TArray<FTransform> LXf;
				// Dense lavender banks right beside both tee lanterns & along the foreground rough flanks
				const FVector2D Anchors[2] = { Tee2D + FwdS * 14.5f - RightS * 10.5f, Tee2D + FwdS * 14.5f + RightS * 10.5f };
				for (int32 A = 0; A < 2; A++)
				{
					for (int32 J = 0; J < 14; J++)
					{
						const float Ang = GDice.FRandRange(0.f, UE_TWO_PI);
						const float Rad = GDice.FRandRange(0.9f, 5.8f);
						const FVector2D P = Anchors[A] + FVector2D(FMath::Cos(Ang) * Rad, FMath::Sin(Ang) * Rad);
						if (!IsCleanRough(P.X, P.Y, 1.5f)) continue;
						const float Y = Hole.HeightAt(P.X, P.Y);
						if (Y < Hole.WaterLevel + 0.15f) continue;
						const double Sc = (GDice.FRandRange(0.46f, 0.80f) * 100.0) / LMeshH;
						FVector At = Hq::ToUnreal(P.X, Y - 0.05f, P.Y);
						At.Z += -LBox.Min.Z * Sc;
						LXf.Add(FTransform(FRotator(0.f, GDice.FRandRange(0.f, 360.f), 0.f), At, FVector(Sc * 1.25f, Sc * 1.25f, Sc)));
					}
				}
				if (LXf.Num() > 0) { TArray<int32> Anims; Anims.Init(0, LXf.Num()); LavC->AddInstances(LXf, Anims, false, false); LavC->MarkRenderStateDirty(); }
			}
			if (BamMeshes.Num() > 0)
			{
				UInstancedSkinnedMeshComponent* BamC = AddSkinnedPlants(BamMeshes[0], 0.f, 320.f);
				BamC->SetCastShadow(false);
				ApplyMegaplantSeasonTint(BamC, BamMeshes[0], TEXT("heather"), 0, Hole.bAutumn);
				const FBox BBox = BamMeshes[0]->GetImportedBounds().GetBox();
				const double BMeshH = FMath::Max(1.0, BBox.Max.Z - BBox.Min.Z);
				TArray<FTransform> BXf;
				for (int32 J = 0; J < 48; J++)
				{
					const float SideSign = (J % 2 == 0) ? -1.f : 1.f;
					const float F = GDice.FRandRange(14.f, 120.f);
					const float Lat = SideSign * GDice.FRandRange(12.f, 44.f);
					const FVector2D P = Tee2D + FwdS * F + RightS * Lat;
					if (!IsCleanRough(P.X, P.Y, 2.5f)) continue;
					const float Y = Hole.HeightAt(P.X, P.Y);
					if (Y < Hole.WaterLevel + 0.1f) continue;
					const double Sc = (GDice.FRandRange(0.75f, 1.45f) * 100.0) / BMeshH;
					FVector At = Hq::ToUnreal(P.X, Y - 0.08f, P.Y);
					At.Z += -BBox.Min.Z * Sc;
					BXf.Add(FTransform(FRotator(0.f, GDice.FRandRange(0.f, 360.f), 0.f), At, FVector(Sc * 1.35f, Sc * 1.35f, Sc)));
				}
				if (BXf.Num() > 0) { TArray<int32> Anims; Anims.Init(0, BXf.Num()); BamC->AddInstances(BXf, Anims, false, false); BamC->MarkRenderStateDirty(); }
			}
			if (CypMeshes.Num() > 0)
			{
				UInstancedSkinnedMeshComponent* CypC = AddSkinnedPlants(CypMeshes[0], 0.f, 550.f);
				CypC->SetCastShadow(true);
				ApplyMegaplantSeasonTint(CypC, CypMeshes[0], TEXT("cypress"), 0, false);
				const FBox CBox = CypMeshes[0]->GetImportedBounds().GetBox();
				const double CMeshH = FMath::Max(1.0, CBox.Max.Z - CBox.Min.Z);
				TArray<FTransform> CXf;
				for (int32 J = 0; J < 10; J++)
				{
					const float SideSign = (J % 2 == 0) ? -1.f : 1.f;
					const float F = GDice.FRandRange(24.f, 75.f);
					const float Lat = SideSign * GDice.FRandRange(28.f, 48.f);
					const FVector2D P = Tee2D + FwdS * F + RightS * Lat;
					if (!IsCleanRough(P.X, P.Y, 8.0f)) continue;
					const float Y = Hole.HeightAt(P.X, P.Y);
					if (Y < Hole.WaterLevel + 0.1f) continue;
					const double Sc = (GDice.FRandRange(13.f, 20.f) * 100.0) / CMeshH;
					FVector At = Hq::ToUnreal(P.X, Y - 0.25f, P.Y);
					At.Z += -CBox.Min.Z * Sc;
					CXf.Add(FTransform(FRotator(0.f, GDice.FRandRange(0.f, 360.f), 0.f), At, FVector(Sc * 1.10f, Sc * 1.10f, Sc)));
				}
				if (CXf.Num() > 0) { TArray<int32> Anims; Anims.Init(0, CXf.Num()); CypC->AddInstances(CXf, Anims, false, false); CypC->MarkRenderStateDirty(); }
			}
		}

		// D) Disabled vermilion Japanese footbridge on Ancient Scottish Highlands (old-heath)
		if ((false) && !Hole.Bridge.bValid)
		{
			const float BridgeAlong = FMath::Clamp(HoleLen * 0.24f, 28.f, 68.f);
			const float BridgeLat = ((Hole.Number % 2 == 1) ? -1.f : 1.f) * 24.f;
			const FVector2D BC = Tee2D + FwdS * BridgeAlong + RightS * BridgeLat;
			const float BY = Hole.HeightAt(BC.X, BC.Y);
			if (IsCleanRough(BC.X, BC.Y, 7.5f) && BY > Hole.WaterLevel - 0.4f) {

			const float Span = 11.5f;
			const float ArchH = 1.45f;
			const int32 Segs = 11;
			const float SegL = Span / (float)Segs;
			// Angle bridge across the side path so its iconic red arch is visible in 3/4 profile from the tee
			const float BYaw = SakuraYawDeg + ((Hole.Number % 2 == 1) ? 32.f : -32.f);
			if (!SpawnFabBridge(Hq::ToUnreal(BC.X, BY + 0.15f, BC.Y), BYaw, Span, 2.8f, false))
			{
			const float BRad = FMath::DegreesToRadians(BYaw);
			const FVector2D BDir(FMath::Sin(BRad), -FMath::Cos(BRad));
			const FVector2D BPerp(-BDir.Y, BDir.X);
			for (int32 I = 0; I < Segs; I++)
			{
				const float T = ((float)I + 0.5f) / (float)Segs;
				const float Off = (T - 0.5f) * Span;
				const FVector2D P = BC + BDir * Off;
				const float AY = ArchH * FMath::Sin(T * PI);
				const float Pitch = FMath::RadiansToDegrees(FMath::Atan((ArchH * PI * FMath::Cos(T * PI)) / Span));
				HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Timber"), Hq::ToUnreal(P.X, BY + AY + 0.25f, P.Y), FVector(SegL * 1.08f, 2.3f, 0.18f), FRotator(Pitch, BYaw, 0.f)));
				for (const float Side : { -1.12f, 1.12f })
				{
					const FVector2D RP = P + BPerp * Side;
					HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_RedPaint"), Hq::ToUnreal(RP.X, BY + AY + 1.12f, RP.Y), FVector(SegL * 1.10f, 0.14f, 0.14f), FRotator(Pitch, BYaw, 0.f)));
					HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_RedPaint"), Hq::ToUnreal(RP.X, BY + AY + 0.68f, RP.Y), FVector(SegL * 1.08f, 0.09f, 0.09f), FRotator(Pitch, BYaw, 0.f)));
					if (I % 2 == 0 || I == Segs - 1)
					{
						HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_RedPaint"), Hq::ToUnreal(RP.X, BY + AY + 0.68f, RP.Y), FVector(0.15f, 0.15f, 1.02f), FRotator(0.f, BYaw, 0.f)));
						if (I == 0 || I == Segs - 1 || I == Segs / 2)
							HoleParts.Add(AddShape(TEXT("Sphere"), TEXT("M_Bronze"), Hq::ToUnreal(RP.X, BY + AY + 1.30f, RP.Y), FVector(0.20f, 0.20f, 0.22f), FRotator::ZeroRotator));
					}
				}
			}
			}
			}
		}
	}


	// =========================================================================
	// 10D. TOWERING CLIFFS, ANIMATED WATERFALLS & COURSE LANDMARKS
	//      (Dino Safari, Pirate Island & Magic Golf)
	// =========================================================================
	if (Hole.Course == TEXT("dino-safari") || Hole.Course == TEXT("pirate-island"))
	{
		const bool bDinoC = (Hole.Course == TEXT("dino-safari"));
		const bool bPirateC = (Hole.Course == TEXT("pirate-island"));
		const bool bMagicC = (Hole.Course == TEXT("magic-golf"));

		const FVector2D TeeW(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D PinW(Hole.Pin.X, Hole.Pin.Z);
		const float HoleDistW = FVector2D::Distance(TeeW, PinW);
		const FVector2D FwdW = (PinW - TeeW).GetSafeNormal();
		const FVector2D RightW(-FwdW.Y, FwdW.X);
		const float CourseYawDeg = -FMath::RadiansToDegrees(Hole.TeeHeading);

		// Load course-curated local Quixel Megascans 3D Cliffs (gitignored; automatic CC0 M_Rock fallback)
		TArray<const TCHAR*> CliffPaths;
		if (bDinoC)
		{
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Volcanic_Dolerite_Cliff/volcanic_dolerite_cliff_qegwv_high/StaticMeshes/volcanic_dolerite_cliff_qegwv_high.volcanic_dolerite_cliff_qegwv_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Huge_Nordic_Coastal_Cliff/huge_nordic_coastal_cliff_venrdcgga_high/StaticMeshes/huge_nordic_coastal_cliff_venrdcgga_high.huge_nordic_coastal_cliff_venrdcgga_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"));
		}
		else if (bPirateC)
		{
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Huge_Nordic_Coastal_Cliff/huge_nordic_coastal_cliff_venrdcgga_high/StaticMeshes/huge_nordic_coastal_cliff_venrdcgga_high.huge_nordic_coastal_cliff_venrdcgga_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Massive_Nordic_Coastal_Cliff/massive_nordic_coastal_cliff_vdssailfa_high/StaticMeshes/massive_nordic_coastal_cliff_vdssailfa_high.massive_nordic_coastal_cliff_vdssailfa_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Nordic_Beach_Rock_Formation/nordic_beach_rock_formation_vflrejtfa_high/StaticMeshes/nordic_beach_rock_formation_vflrejtfa_high.nordic_beach_rock_formation_vflrejtfa_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Volcanic_Dolerite_Cliff/volcanic_dolerite_cliff_qegwv_high/StaticMeshes/volcanic_dolerite_cliff_qegwv_high.volcanic_dolerite_cliff_qegwv_high"));
		}
		else
		{
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Massive_Nordic_Coastal_Cliff/massive_nordic_coastal_cliff_vdssailfa_high/StaticMeshes/massive_nordic_coastal_cliff_vdssailfa_high.massive_nordic_coastal_cliff_vdssailfa_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"));
			CliffPaths.Add(TEXT("/Game/Megascans/Cliffs/Huge_Nordic_Coastal_Cliff/huge_nordic_coastal_cliff_venrdcgga_high/StaticMeshes/huge_nordic_coastal_cliff_venrdcgga_high.huge_nordic_coastal_cliff_venrdcgga_high"));
		}
		TArray<UStaticMesh*> EpicCliffs;
		TArray<UHierarchicalInstancedStaticMeshComponent*> EpicCliffHisms;
		TArray<FBox> EpicCliffBoxes;
		TArray<TArray<FTransform>> EpicCliffXforms;
		for (const TCHAR* CP : CliffPaths)
		{
			if (UStaticMesh* CM = LoadObject<UStaticMesh>(nullptr, CP, nullptr, LOAD_NoWarn | LOAD_Quiet))
			{
				EpicCliffs.Add(CM);
				UHierarchicalInstancedStaticMeshComponent* H = AddPlants(CM, 0.f, 0.f);
				H->SetCastShadow(true);
				EpicCliffHisms.Add(H);
				EpicCliffBoxes.Add(CM->GetBoundingBox());
				EpicCliffXforms.AddDefaulted();
			}
		}

		// Strictly verify a world XZ point is safely clear of fairway, green, tee & bunkers (even on sharp doglegs!)
		auto IsClearOfPlay = [&](float X, float Z, float MarginM) -> bool
		{
			if (FVector2D::DistSquared(FVector2D(X, Z), TeeW) < FMath::Square(32.f + MarginM)) return false;
			if (FVector2D::DistSquared(FVector2D(X, Z), PinW) < FMath::Square(28.f + MarginM)) return false;
			float Fw, Gr, Bk, Te, Wa;
			if (SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa))
			{
				if (Fw < MarginM || Te < MarginM || Gr < 1.35f || Bk < 1.25f) return false;
			}
			return true;
		};
		auto PushClearOfPlay = [&](const FVector2D& StartXZ, const FVector2D& PushDir, float MarginM, FVector2D& OutXZ) -> bool
		{
			const FVector2D D = PushDir.GetSafeNormal();
			for (float Step = 0.f; Step <= 130.f; Step += 8.f)
			{
				const FVector2D Cand = StartXZ + D * Step;
				if (IsClearOfPlay(Cand.X, Cand.Y, MarginM))
				{
					OutXZ = Cand;
					return true;
				}
			}
			return false;
		};

		auto AddCliffBlock = [&](int32 Idx, float CX, float BaseY, float CZ, float TargetH, float TargetW, float YawDeg)
		{
			const float SafeW = FMath::Max(TargetW, TargetH * 1.35f);
			if (Hole.IsStylizedGolf() && !Hole.IsClearOfPlayable(CX, CZ, SafeW * 0.5f + 6.f)) return;
			if (EpicCliffs.Num() > 0)
			{
				const int32 Ci = FMath::Abs(Idx) % EpicCliffs.Num();
				const FBox& B = EpicCliffBoxes[Ci];
				const double Bz = FMath::Max(10.0, B.Max.Z - B.Min.Z);
				const double Bxy = FMath::Max(10.0, FMath::Max(B.Max.X - B.Min.X, B.Max.Y - B.Min.Y));
				const double Sz = (TargetH * 100.0) / Bz;
				const double Sxy = (SafeW * 100.0) / Bxy;
				FVector At = Hq::ToUnreal(CX, BaseY - TargetH * 0.24f, CZ);
				At.Z += -B.Min.Z * Sz;
				EpicCliffXforms[Ci].Add(FTransform(FRotator(0.f, YawDeg, 0.f), At, FVector(Sxy, Sxy, Sz)));
			}
			else
			{
				HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Rock"), Hq::ToUnreal(CX, BaseY + TargetH * 0.30f, CZ), FVector(SafeW * 0.75f, SafeW * 0.60f, TargetH * 0.88f), FRotator(0.f, YawDeg, 0.f)));
			}
		};

		// Shared dynamic waterfall material tuned per biome
		UMaterialInstanceDynamic* WfMat = nullptr;
		if (UMaterialInterface* WfBase = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Waterfall.M_Waterfall")))
		{
			WfMat = UMaterialInstanceDynamic::Create(WfBase, this);
			if (bDinoC)
			{
				WfMat->SetVectorParameterValue(TEXT("Tint"), FLinearColor(0.04f, 0.42f, 0.40f, 1.f));
				WfMat->SetScalarParameterValue(TEXT("Glow"), 0.04f);
			}
			else if (bPirateC)
			{
				WfMat->SetVectorParameterValue(TEXT("Tint"), FLinearColor(0.05f, 0.52f, 0.64f, 1.f));
				WfMat->SetScalarParameterValue(TEXT("Glow"), 0.05f);
			}
			else
			{
				WfMat->SetVectorParameterValue(TEXT("Tint"), FLinearColor(0.10f, 0.58f, 0.78f, 1.f));
				WfMat->SetScalarParameterValue(TEXT("Glow"), 0.12f);
			}
		}

		UMaterialInterface* FoamMatW = Asset<UMaterialInterface>(TEXT("/Game/SW/M_OceanFoam.M_OceanFoam"));

		// Reusable helper: spawns a massive cliff backdrop + curved animated waterfall ribbon + frothy splash pool!
		auto SpawnWaterfall = [&](int32 WfSeed, const FVector2D& BaseXZ, float BaseY, float FallH, float FallW, const FVector2D& OutDir)
		{
			const FVector2D Dir = OutDir.GetSafeNormal();
			const FVector2D Perp(-Dir.Y, Dir.X);
			const float CliffYaw = -FMath::RadiansToDegrees(FMath::Atan2(Dir.X, -Dir.Y));

			// 1) Wide recessed 3-cliff Quixel rocky gorge framing the waterfall behind & on both shoulders!
			const FVector2D BackCenter = BaseXZ - Dir * (FallW * 0.52f);
			const float CappedCliffH = FMath::Min(FallH * 1.02f, 15.5f);
			AddCliffBlock(WfSeed, BackCenter.X, BaseY - 2.5f, BackCenter.Y, CappedCliffH, FMath::Min(FallW * 2.4f, 18.f), CliffYaw);
			const FVector2D FlankL = BackCenter - Perp * (FallW * 1.05f) + Dir * (FallW * 0.25f);
			const FVector2D FlankR = BackCenter + Perp * (FallW * 1.05f) + Dir * (FallW * 0.25f);
			AddCliffBlock(WfSeed + 1, FlankL.X, BaseY - 2.2f, FlankL.Y, CappedCliffH * 0.86f, FMath::Min(FallW * 1.8f, 14.f), CliffYaw + 28.f);
			AddCliffBlock(WfSeed + 2, FlankR.X, BaseY - 2.2f, FlankR.Y, CappedCliffH * 0.82f, FMath::Min(FallW * 1.7f, 14.f), CliffYaw - 32.f);

			// 2) Curved parabolic waterfall ribbon (12x24 grid) pouring out from cliff lip down into splash pool
			UProceduralMeshComponent* WfMesh = NewObject<UProceduralMeshComponent>(this);
			WfMesh->SetupAttachment(RootComponent);
			WfMesh->SetMobility(EComponentMobility::Static);
			WfMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			WfMesh->SetCastShadow(false);
			WfMesh->bUseAsyncCooking = true;
			WfMesh->RegisterComponent();
			HoleParts.Add(WfMesh);

			constexpr int32 WfU = 12;
			constexpr int32 WfV = 24;
			TArray<FVector> WV, WN;
			TArray<FVector2D> WUv;
			TArray<int32> WT;
			const float ArcOut = FMath::Clamp(FallW * 0.42f, 2.2f, 7.5f);
			for (int32 Iv = 0; Iv <= WfV; Iv++)
			{
				const float V = (float)Iv / (float)WfV; // 0 = top crest, 1 = bottom splash
				const float Y = BaseY + FallH * (1.f - V) - 0.6f;
				const float Out = ArcOut * FMath::Sqrt(FMath::Max(0.02f, V)) + 0.35f * FMath::Sin(V * PI * 3.f);
				const float Spread = FallW * (0.44f + 0.16f * V);
				for (int32 Iu = 0; Iu <= WfU; Iu++)
				{
					const float U = (float)Iu / (float)WfU;
					const float Across = (U - 0.5f) * 2.f * Spread;
					const float Billow = 0.55f * FMath::Sin(U * PI) * (0.5f + 0.5f * V);
					const FVector2D P2 = BaseXZ + Dir * (Out + Billow) + Perp * Across;
					WV.Add(Hq::ToUnreal(P2.X, Y, P2.Y));
					WN.Add(Hq::Direction(FVector3f(Dir.X, 0.22f, Dir.Y)).GetSafeNormal());
					WUv.Add(FVector2D(U, V));
				}
			}
			for (int32 Iv = 0; Iv < WfV; Iv++)
			for (int32 Iu = 0; Iu < WfU; Iu++)
			{
				const int32 A = Iv * (WfU + 1) + Iu;
				const int32 B = A + 1;
				const int32 C2 = A + (WfU + 1);
				const int32 D2 = C2 + 1;
				WT.Append({ A, C2, B, B, C2, D2 });
			}
			const TArray<FVector2D> E2; const TArray<FLinearColor> EC; const TArray<FProcMeshTangent> ET;
			WfMesh->CreateMeshSection_LinearColor(0, WV, WT, WN, WUv, E2, E2, E2, EC, ET, false);
			if (WfMat) WfMesh->SetMaterial(0, WfMat);
			else if (FoamMatW) WfMesh->SetMaterial(0, FoamMatW);

			// 3) Turbulent splash foam disc at the waterfall base (+ plunge pool disc if elevated above waterLevel)
			const FVector2D SplashXZ = BaseXZ + Dir * (ArcOut * 0.96f);
			if (FoamMatW)
			{
				UProceduralMeshComponent* Splash = NewObject<UProceduralMeshComponent>(this);
				Splash->SetupAttachment(RootComponent);
				Splash->SetMobility(EComponentMobility::Static);
				Splash->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Splash->SetCastShadow(false);
				Splash->bUseAsyncCooking = true;
				Splash->RegisterComponent();
				HoleParts.Add(Splash);

				constexpr int32 Segs = 20;
				const float PoolR = FallW * 0.92f;
				TArray<FVector> SV, SN;
				TArray<FVector2D> SUv;
				TArray<int32> ST;
				SV.Add(Hq::ToUnreal(SplashXZ.X, BaseY + 0.35f, SplashXZ.Y));
				SN.Add(FVector::UpVector);
				SUv.Add(FVector2D(0.5f, 0.5f));
				for (int32 S = 0; S <= Segs; S++)
				{
					const float Ang = ((float)S / (float)Segs) * 2.f * PI;
					const float Rx = FMath::Cos(Ang) * PoolR * 1.15f;
					const float Ry = FMath::Sin(Ang) * PoolR * 0.85f;
					const FVector2D P2 = SplashXZ + Perp * Rx + Dir * Ry;
					SV.Add(Hq::ToUnreal(P2.X, BaseY + 0.18f, P2.Y));
					SN.Add(FVector::UpVector);
					SUv.Add(FVector2D(0.5f + 0.5f * FMath::Cos(Ang), 0.5f + 0.5f * FMath::Sin(Ang)));
				}
				for (int32 S = 0; S < Segs; S++) ST.Append({ 0, S + 1, S + 2 });
				Splash->CreateMeshSection_LinearColor(0, SV, ST, SN, SUv, E2, E2, E2, EC, ET, false);
				Splash->SetMaterial(0, FoamMatW);
			}
		};

		// Place 3 dramatic waterfalls per hole in clear sightlines from the tee (zero fairway/green obstruction!)
		const float HeroSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
		// Waterfall 1: Mid-hole Hero Cliffside Waterfall on the canyon/coastal/alpine flank facing the tee (strictly off fairway!)
		{
			const float Along = FMath::Clamp(HoleDistW * 0.48f, 110.f, 225.f);
			const float Lat = HeroSide * FMath::Clamp(74.f + (Hole.Number % 3) * 14.f, 72.f, 108.f);
			FVector2D WPos;
			if (PushClearOfPlay(TeeW + FwdW * Along + RightW * Lat, RightW * HeroSide, 16.f, WPos))
			{
				const float BaseY = bPirateC ? Hole.WaterLevel : FMath::Max(Hole.WaterLevel + 0.4f, Hole.HeightAt(WPos.X, WPos.Y) - 1.5f);
				const FVector2D FaceDir = (-RightW * HeroSide * 0.80f - FwdW * 0.60f).GetSafeNormal();
				const float FallH = bMagicC ? 36.f : (bDinoC ? 32.f : 26.f);
				const float FallW = bMagicC ? 10.5f : (bDinoC ? 9.5f : 8.2f);
				SpawnWaterfall(Hole.Number * 17 + 1, WPos, BaseY, FallH, FallW, FaceDir);
			}
		}
		// Waterfall 2: Monumental Rear Vista Waterfall plunging down the towering mountain/cliff behind the green!
		{
			const float Along = HoleDistW + FMath::Clamp(155.f + (Hole.Number % 3) * 24.f, 150.f, 215.f);
			const float Lat = -HeroSide * (42.f + (Hole.Number % 4) * 16.f);
			FVector2D WPos;
			if (PushClearOfPlay(TeeW + FwdW * Along + RightW * Lat, FwdW, 20.f, WPos))
			{
				const float BaseY = bPirateC ? Hole.WaterLevel : FMath::Max(Hole.WaterLevel + 2.f, Hole.Pin.Y + 8.f);
				const FVector2D FaceDir = (-FwdW * 0.92f + RightW * HeroSide * 0.38f).GetSafeNormal();
				const float FallH = bMagicC ? 82.f : (bDinoC ? 72.f : 54.f);
				const float FallW = bMagicC ? 18.f : (bDinoC ? 16.5f : 13.5f);
				SpawnWaterfall(Hole.Number * 17 + 5, WPos, BaseY, FallH, FallW, FaceDir);
			}
		}
		// Waterfall 3: Opposite-flank cascade for panoramic multi-waterfall drama (strictly off fairway!)
		{
			const float Along = FMath::Clamp(HoleDistW * 0.78f, 165.f, 310.f);
			const float Lat = -HeroSide * (86.f + (Hole.Number % 3) * 16.f);
			FVector2D WPos;
			if (PushClearOfPlay(TeeW + FwdW * Along + RightW * Lat, -RightW * HeroSide, 16.f, WPos))
			{
				const float BaseY = bPirateC ? Hole.WaterLevel : FMath::Max(Hole.WaterLevel + 0.4f, Hole.HeightAt(WPos.X, WPos.Y) - 1.5f);
				const FVector2D FaceDir = (RightW * HeroSide * 0.78f - FwdW * 0.62f).GetSafeNormal();
				const float FallH = bMagicC ? 30.f : (bDinoC ? 26.f : 23.f);
				const float FallW = bMagicC ? 8.2f : (bDinoC ? 7.5f : 6.8f);
				SpawnWaterfall(Hole.Number * 17 + 9, WPos, BaseY, FallH, FallW, FaceDir);
			}
		}

		// Natural Flanking Rock Outcrops (<= 12.5m tall so distant alpine mountains stay 100% unobstructed!)
		FRandomStream CliffDice(Hole.Number * 5237 + (bDinoC ? 11 : (bPirateC ? 29 : 47)));
		for (int32 Ci = 0; Ci < 6; Ci++)
		{
			const float T = 0.18f + (float)Ci * 0.13f;
			const float SideS = (Ci % 2 == 0) ? HeroSide : -HeroSide;
			const float Along = HoleDistW * T + CliffDice.FRandRange(-12.f, 12.f);
			const float Lat = SideS * CliffDice.FRandRange(68.f, 125.f);
			FVector2D P;
			if (!PushClearOfPlay(TeeW + FwdW * Along + RightW * Lat, RightW * SideS, 16.f, P)) continue;
			const float BaseY = bPirateC ? FMath::Min(Hole.HeightAt(P.X, P.Y), Hole.WaterLevel + 0.8f) : (Hole.HeightAt(P.X, P.Y) - 1.5f);
			const float CH = CliffDice.FRandRange(6.0f, 12.5f);
			const float CW = CliffDice.FRandRange(10.f, 19.f);
			AddCliffBlock(Ci + Hole.Number, P.X, BaseY, P.Y, CH, CW, CourseYawDeg + CliffDice.FRandRange(-55.f, 55.f));
		}

		// Pirate Island: Dramatic ocean sea-stacks with breaking M_OceanFoam surf rings off the flanks!
		if (bPirateC)
		{
			for (int32 Si = 0; Si < 5; Si++)
			{
				const float SideS = (Si % 2 == 0) ? -HeroSide : HeroSide;
				const float Along = HoleDistW * (0.28f + Si * 0.22f);
				const float Lat = SideS * (135.f + (Si % 3) * 42.f);
				const FVector2D SP = TeeW + FwdW * Along + RightW * Lat;
				const float StackH = 26.f + (Si % 3) * 14.f;
				const float StackW = 24.f + (Si % 2) * 12.f;
				AddCliffBlock(Si + 3, SP.X, Hole.WaterLevel - 3.f, SP.Y, StackH, StackW, CourseYawDeg + Si * 67.f);
				if (FoamMatW)
				{
					UProceduralMeshComponent* Surf = NewObject<UProceduralMeshComponent>(this);
					Surf->SetupAttachment(RootComponent);
					Surf->SetMobility(EComponentMobility::Static);
					Surf->SetCollisionEnabled(ECollisionEnabled::NoCollision);
					Surf->SetCastShadow(false);
					Surf->bUseAsyncCooking = true;
					Surf->RegisterComponent();
					HoleParts.Add(Surf);
					constexpr int32 Segs = 18;
					const float RIn = StackW * 0.38f;
					const float ROut = StackW * 0.72f;
					TArray<FVector> FV, FN; TArray<FVector2D> FUv; TArray<int32> FT;
					for (int32 K = 0; K <= Segs; K++)
					{
						const float Ang = ((float)K / (float)Segs) * 2.f * PI;
						const float Ca = FMath::Cos(Ang), Sa = FMath::Sin(Ang);
						FV.Add(Hq::ToUnreal(SP.X + Ca * RIn, Hole.WaterLevel + 0.16f, SP.Y + Sa * RIn));
						FN.Add(FVector::UpVector); FUv.Add(FVector2D((float)K / Segs * 3.f, 0.f));
						FV.Add(Hq::ToUnreal(SP.X + Ca * ROut, Hole.WaterLevel + 0.12f, SP.Y + Sa * ROut));
						FN.Add(FVector::UpVector); FUv.Add(FVector2D((float)K / Segs * 3.f, 1.f));
					}
					for (int32 K = 0; K < Segs; K++)
					{
						const int32 I0 = K * 2;
						FT.Append({ I0, I0 + 1, I0 + 2, I0 + 2, I0 + 1, I0 + 3 });
					}
					const TArray<FVector2D> E2; const TArray<FLinearColor> EC; const TArray<FProcMeshTangent> ET;
					Surf->CreateMeshSection_LinearColor(0, FV, FT, FN, FUv, E2, E2, E2, EC, ET, false);
					Surf->SetMaterial(0, FoamMatW);
				}
			}
		}

		// Pirate Island: Real Smuggler's Cove Galleons, Coastal Fort, Wooden Pier, Cannons, Boats & Treasure Chests!
		if (bPirateC)
		{
			auto SpawnStaticAsset = [&](const TCHAR* MeshPath, const FVector& WorldLoc, const FRotator& Rot, const FVector& Scale, bool bShadow = true) -> UStaticMeshComponent*
			{
				UStaticMesh* SM = LoadObject<UStaticMesh>(nullptr, MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!SM) return nullptr;
				UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(this);
				Comp->SetupAttachment(RootComponent);
				Comp->SetMobility(EComponentMobility::Static);
				Comp->SetStaticMesh(SM);
				Comp->SetWorldLocationAndRotation(WorldLoc, Rot);
				Comp->SetWorldScale3D(Scale);
				Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Comp->SetCastShadow(bShadow);
				Comp->RegisterComponent();
				HoleParts.Add(Comp);
				return Comp;
			};

			// 1) Two full-rigged Age-of-Sail Pirate Galleons anchored in the turquoise coves (visible from tee & approach!)
			struct ShipSpec { const TCHAR* Hull; const TCHAR* Sails; float Scale; };
			static const ShipSpec Ships[] = {
				{ TEXT("/Game/Smugglers_cove/meshes/ships/SM_dutch_ship_large_01_hull.SM_dutch_ship_large_01_hull"), TEXT("/Game/Smugglers_cove/meshes/ships/SM_dutch_ship_large_01_sails.SM_dutch_ship_large_01_sails"), 1.05f },
				{ TEXT("/Game/Smugglers_cove/meshes/ships/SM_ship_pinnace.SM_ship_pinnace"), TEXT("/Game/Smugglers_cove/meshes/ships/SM_ship_pinnace_sails.SM_ship_pinnace_sails"), 0.95f },
				{ TEXT("/Game/Smugglers_cove/meshes/ships/SM_dutch_ship_medium_hull.SM_dutch_ship_medium_hull"), TEXT("/Game/Smugglers_cove/meshes/ships/SM_dutch_ship_medium_sails.SM_dutch_ship_medium_sails"), 1.12f },
			};
			for (int32 Gi = 0; Gi < 2; Gi++)
			{
				const float ShipSide = (Gi == 0) ? -HeroSide : HeroSide;
				const float Along = (Gi == 0) ? FMath::Clamp(HoleDistW * 0.62f, 130.f, 270.f) : (HoleDistW + 95.f);
				const float Lat = ShipSide * (Gi == 0 ? 118.f : 88.f);
				FVector2D ShipXZ = TeeW + FwdW * Along + RightW * Lat;
				if (!IsClearOfPlay(ShipXZ.X, ShipXZ.Y, 26.f))
				{
					if (!PushClearOfPlay(ShipXZ, RightW * ShipSide, 28.f, ShipXZ)) continue;
				}
				// Only float ships in open water or push outward to open ocean
				if (Hole.HeightAt(ShipXZ.X, ShipXZ.Y) > Hole.WaterLevel + 0.6f)
				{
					ShipXZ += RightW * ShipSide * 65.f;
				}
				const ShipSpec& Sp = Ships[(Hole.Number + Gi) % 3];
				const FVector Loc = Hq::ToUnreal(ShipXZ.X, Hole.WaterLevel - 0.35f, ShipXZ.Y);
				const FRotator SRot((Gi == 0 ? 1.8f : -1.5f), CourseYawDeg + (Gi == 0 ? 52.f : -118.f) + (Hole.Number % 5) * 14.f, 2.2f);
				SpawnStaticAsset(Sp.Hull, Loc, SRot, FVector(Sp.Scale), true);
				SpawnStaticAsset(Sp.Sails, Loc, SRot, FVector(Sp.Scale), true);
			}

			// 2) Smuggler's Cove Coastal Stone Fort Tower + Cannon Battery perched on dry flank bluff!
			{
				const float FortAlong = FMath::Clamp(HoleDistW * 0.56f, 115.f, 230.f);
				const float FortLat = HeroSide * 64.f;
				FVector2D FortXZ;
				if (PushClearOfPlay(TeeW + FwdW * FortAlong + RightW * FortLat, RightW * HeroSide, 20.f, FortXZ))
				{
					const float FortY = Hole.HeightAt(FortXZ.X, FortXZ.Y);
					if (FortY > Hole.WaterLevel + 0.8f)
					{
						const FRotator FRot(0.f, CourseYawDeg + (HeroSide > 0 ? -90.f : 90.f), 0.f);
						SpawnStaticAsset(TEXT("/Game/Smugglers_cove/meshes/structures/SM_fort_01_tower_round.SM_fort_01_tower_round"),
							Hq::ToUnreal(FortXZ.X, FortY - 1.6f, FortXZ.Y), FRot, FVector(0.95f), true);
						// Flanking cannons aiming toward the cove
						const FVector2D CanPos = FortXZ - RightW * HeroSide * 9.5f;
						if (IsClearOfPlay(CanPos.X, CanPos.Y, 10.f))
						{
							const float CanY = Hole.HeightAt(CanPos.X, CanPos.Y);
							SpawnStaticAsset(TEXT("/Game/Smugglers_cove/meshes/props/SM_cannon_01.SM_cannon_01"),
								Hq::ToUnreal(CanPos.X, CanY - 0.12f, CanPos.Y), FRot, FVector(1.35f), true);
						}
					}
				}
			}

			// 3) Foreground Pirate Treasure Chest, Barrels & Wooden Harbour Boat beside tee overlook (strictly clear of play!)
			{
				const FVector2D RawProp = TeeW + FwdW * 24.f - RightW * HeroSide * 18.f;
				FVector2D PropXZ;
				if (PushClearOfPlay(RawProp, -RightW * HeroSide, 8.f, PropXZ))
				{
					const float PY = Hole.HeightAt(PropXZ.X, PropXZ.Y);
					if (PY > Hole.WaterLevel + 0.3f)
					{
						const FRotator PRot(0.f, CourseYawDeg + 35.f, 0.f);
						SpawnStaticAsset(TEXT("/Game/Smugglers_cove/meshes/props/SM_treasure_chest.SM_treasure_chest"),
							Hq::ToUnreal(PropXZ.X, PY - 0.08f, PropXZ.Y), PRot, FVector(1.45f), true);
						const FVector2D BarXZ = PropXZ + FwdW * 2.2f - RightW * HeroSide * 1.4f;
						SpawnStaticAsset(TEXT("/Game/Smugglers_cove/meshes/props/SM_wooden_barrels_01_a.SM_wooden_barrels_01_a"),
							Hq::ToUnreal(BarXZ.X, Hole.HeightAt(BarXZ.X, BarXZ.Y) - 0.08f, BarXZ.Y), FRotator(0.f, CourseYawDeg - 20.f, 0.f), FVector(1.25f), true);
						const FVector2D BoatXZ = PropXZ + FwdW * 7.5f - RightW * HeroSide * 5.0f;
						if (IsClearOfPlay(BoatXZ.X, BoatXZ.Y, 7.f))
						{
							SpawnStaticAsset(TEXT("/Game/Fab/Pirate/Harbour_Boat/historic_medieval_harbour_boat_wood_old_xiviffv_high/StaticMeshes/historic_medieval_harbour_boat_wood_old_xiviffv_high.historic_medieval_harbour_boat_wood_old_xiviffv_high"),
								Hq::ToUnreal(BoatXZ.X, Hole.HeightAt(BoatXZ.X, BoatXZ.Y) - 0.16f, BoatXZ.Y), FRotator(0.f, CourseYawDeg + 65.f, 5.f), FVector(1.15f), true);
						}
					}
				}
			}

			// 4) Wooden Smuggler's Pier jutting into the cove with a small sailboat moored beside it!
			{
				const FVector2D RawPier = TeeW + FwdW * FMath::Clamp(HoleDistW * 0.34f, 65.f, 145.f) - RightW * HeroSide * 52.f;
				FVector2D PierXZ;
				if (PushClearOfPlay(RawPier, -RightW * HeroSide, 14.f, PierXZ))
				{
					const float PierBedY = Hole.HeightAt(PierXZ.X, PierXZ.Y);
					if (PierBedY > Hole.WaterLevel - 2.2f && PierBedY < Hole.WaterLevel + 2.0f)
					{
					const FRotator PierRot(0.f, CourseYawDeg + (HeroSide > 0 ? 180.f : 0.f), 0.f);
					SpawnStaticAsset(TEXT("/Game/Smugglers_cove/meshes/structures/SM_wooden_pier_section_01.SM_wooden_pier_section_01"),
						Hq::ToUnreal(PierXZ.X, Hole.WaterLevel + 0.25f, PierXZ.Y), PierRot, FVector(1.1f), true);
					const FVector2D SbXZ = PierXZ - RightW * HeroSide * 10.f + FwdW * 6.f;
					SpawnStaticAsset(TEXT("/Game/Smugglers_cove/meshes/ships/SM_boat_dutch_small_01.SM_boat_dutch_small_01"),
						Hq::ToUnreal(SbXZ.X, Hole.WaterLevel - 0.15f, SbXZ.Y), FRotator(1.f, CourseYawDeg + 25.f, -2.f), FVector(1.05f), true);
					}
				}
			}
		}

		// Curated Foreground Hero Palm Groves on Pirate Island & Dino Safari (Framing tee & approach sightlines!)
		if (bPirateC || bDinoC)
		{
			static const TCHAR* HeroPalmPaths[] = {
				TEXT("/Game/Fab/Palms/Alexandra_Palm/ukgkcilia_tier_1/StaticMeshes/SM_ukgkcilia_VarA.SM_ukgkcilia_VarA"),
				TEXT("/Game/Fab/Palms/Alexandra_Palm/ukgkcilia_tier_1/StaticMeshes/SM_ukgkcilia_VarB.SM_ukgkcilia_VarB"),
				TEXT("/Game/Fab/Palms/Tropical_Palm/rkqjj_tier_1/StaticMeshes/SM_rkqjj_VarA.SM_rkqjj_VarA"),
				TEXT("/Game/Fab/Palms/Tropical_Palm/rkqjj_tier_1/StaticMeshes/SM_rkqjj_VarC.SM_rkqjj_VarC"),
				TEXT("/Game/Fab/Palms/Chinese_Fan_Palm/ud4geejja_tier_1/StaticMeshes/SM_ud4geejja_VarA.SM_ud4geejja_VarA"),
			};
			TArray<UStaticMesh*> HPM;
			for (const TCHAR* PP : HeroPalmPaths)
			{
				if (UStaticMesh* PM = LoadObject<UStaticMesh>(nullptr, PP, nullptr, LOAD_NoWarn | LOAD_Quiet)) HPM.Add(PM);
			}
			if (HPM.Num() > 0)
			{
				TArray<UHierarchicalInstancedStaticMeshComponent*> HHisms;
				TArray<FBox> HBoxes;
				TArray<TArray<FTransform>> HX;
				for (UStaticMesh* PM : HPM)
				{
					UHierarchicalInstancedStaticMeshComponent* H = AddPlants(PM, 0.f, 0.f);
					H->SetCastShadow(true);
					HHisms.Add(H); HBoxes.Add(PM->GetBoundingBox()); HX.AddDefaulted();
				}
				FRandomStream PalmDice(Hole.Number * 4219 + (bPirateC ? 17 : 83));
				const int32 NumGroves = bPirateC ? 18 : 14;
				for (int32 Gi = 0; Gi < NumGroves; Gi++)
				{
					const float SideS = (Gi % 2 == 0) ? 1.f : -1.f;
					const float Along = 18.f + ((float)Gi / (float)NumGroves) * (HoleDistW + 30.f);
					const float Lat = SideS * PalmDice.FRandRange(22.f, 52.f);
					FVector2D BaseXZ;
					if (!PushClearOfPlay(TeeW + FwdW * Along + RightW * Lat, RightW * SideS, 8.5f, BaseXZ)) continue;
					const int32 ClusterN = bPirateC ? 3 : 2;
					for (int32 Ci = 0; Ci < ClusterN; Ci++)
					{
						const FVector2D PX = BaseXZ + FVector2D(PalmDice.FRandRange(-4.5f, 4.5f), PalmDice.FRandRange(-4.5f, 4.5f));
						if (!IsClearOfPlay(PX.X, PX.Y, 6.5f)) continue;
						const float PY = Hole.HeightAt(PX.X, PX.Y);
						if (PY < Hole.WaterLevel + 0.35f) continue;
						const int32 V = (Gi + Ci) % HPM.Num();
						const FBox& B = HBoxes[V];
						const double BoxH = FMath::Max(50.0, B.Max.Z - B.Min.Z);
						const bool bFan = (V == HPM.Num() - 1 && HPM.Num() >= 5);
						const double TargetH = bFan ? PalmDice.FRandRange(4.0, 6.8) : PalmDice.FRandRange(9.5, 16.5);
						const double Sc = (TargetH * 100.0) / BoxH;
						const float Sx = FMath::Abs(Hole.HeightAt(PX.X + 1.5f, PX.Y) - Hole.HeightAt(PX.X - 1.5f, PX.Y)) / 3.f;
						const float Sz = FMath::Abs(Hole.HeightAt(PX.X, PX.Y + 1.5f) - Hole.HeightAt(PX.X, PX.Y - 1.5f)) / 3.f;
						const float RootSink = 0.32f + FMath::Max(Sx, Sz) * 1.15f;
						FVector At = Hq::ToUnreal(PX.X, PY - RootSink, PX.Y);
						At.Z += -B.Min.Z * Sc;
						const FRotator Rot(PalmDice.FRandRange(-8.f, 8.f), PalmDice.FRandRange(0.f, 360.f), PalmDice.FRandRange(-6.f, 6.f));
						// Account for the final palm canopy after random scaling. Consume
						// the rotation first so one rejection cannot move the next grove.
						const float CrownM = float(FMath::Max(B.GetSize().X, B.GetSize().Y) * Sc / 200.);
						if ((Hole.Season.Active || Hole.IsStylizedGolf()) && !Hole.IsClearOfPlayable(PX.X, PX.Y, CrownM + 6.f)) continue;
						HX[V].Add(FTransform(Rot, At, FVector(Sc, Sc, Sc)));
					}
				}
				for (int32 V = 0; V < HPM.Num(); V++)
				{
					if (HX[V].Num() > 0) { HHisms[V]->AddInstances(HX[V], false, true, false); HHisms[V]->MarkRenderStateDirty(); }
				}
			}
		}

		// Dino Safari: Natural, Multi-Point Grounded 3D Fab Dinosaurs & Fossils (SWI-143 Pass 2)
		if (bDinoC)
		{
			FRandomStream DinoDice(Hole.Number * 7331 + 29);
			TArray<FVector2D> PlacedDinos;

			auto IsFarFromOtherDinos = [&](const FVector2D& P, float MinDistM) -> bool
			{
				for (const FVector2D& Q : PlacedDinos)
				{
					if (FVector2D::Distance(P, Q) < MinDistM) return false;
				}
				return true;
			};

			auto PlaceLandDino = [&](const TCHAR* FolderPath, float AlongM, float LatM, float SideSign, float TargetH, float ExtraYawDeg, float ClearM, float FootprintR, float MinSpacingM = 30.f) -> bool
			{
				// Never crowd dinosaurs right in front of the tee sign/bench
				if (AlongM < 54.f) return false;
				FVector2D Pos;
				if (!PushClearOfPlay(TeeW + FwdW * AlongM + RightW * (SideSign * LatM), RightW * SideSign, ClearM, Pos)) return false;
				if (FVector2D::Distance(Pos, TeeW) < 52.f) return false;
				if (!IsFarFromOtherDinos(Pos, MinSpacingM)) return false;

				// Multi-point terrain grounding (center + 4 perimeter corners)
				const float Hc = Hole.HeightAt(Pos.X, Pos.Y);
				float MinH = Hc, MaxH = Hc;
				const FVector2D Offs[4] = {
					FVector2D(FootprintR, 0.f), FVector2D(-FootprintR, 0.f),
					FVector2D(0.f, FootprintR), FVector2D(0.f, -FootprintR)
				};
				for (int32 K = 0; K < 4; K++)
				{
					const float Hk = Hole.HeightAt(Pos.X + Offs[K].X, Pos.Y + Offs[K].Y);
					MinH = FMath::Min(MinH, Hk);
					MaxH = FMath::Max(MaxH, Hk);
				}
				// Stay dry on solid ground and avoid sheer cliffs
				if (MinH < Hole.WaterLevel + 0.55f) return false;
				if ((MaxH - MinH) > 4.8f) return false;

				const float SinkM = 0.24f + (MaxH - MinH) * 0.20f;
				const float FacingYaw = CourseYawDeg + (SideSign > 0.f ? -105.f : 105.f) + ExtraYawDeg;
				if (SpawnFabAtHeight(FolderPath, Hq::ToUnreal(Pos.X, MinH, Pos.Y), FRotator(0.f, FacingYaw, 0.f), TargetH, SinkM, true))
				{
					PlacedDinos.Add(Pos);
					return true;
				}
				return false;
			};

			// 1) Towering Argentinosaurus rising cleanly above/behind the mid-to-far jungle treeline (never in foreground rough!)
			if ((Hole.Number % 2 == 1 || Hole.Number == 18) && HoleDistW >= 140.f)
			{
				const float ArgAlong = FMath::Clamp(HoleDistW * 0.50f, 105.f, 175.f);
				const float ArgLat = DinoDice.FRandRange(24.f, 30.f);
				PlaceLandDino(TEXT("/Game/Fab/Dinosaurs/Argentinosaurus"),
					ArgAlong, ArgLat, HeroSide,
					DinoDice.FRandRange(28.0f, 33.0f), DinoDice.FRandRange(-18.f, 18.f), 13.f, 4.5f, 34.f);
			}

			// 2) Natural per-hole carnivore/herbivore variety visible along jungle clearing edges (no copy-pasted 4-dino spam!)
			const bool bHasTRex = (Hole.Number % 3 != 0) && (Hole.Number != 15);
			const bool bHasSpino = (Hole.Number % 3 != 1) && (Hole.Number != 15);
			const bool bHasJurassic = (Hole.Number % 2 == 0) && (Hole.Number != 6) && (Hole.Number != 15);

			if (bHasTRex)
			{
				PlaceLandDino(TEXT("/Game/Fab/Dinosaurs/TRex"),
					FMath::Clamp(HoleDistW * 0.36f, 64.f, 130.f), DinoDice.FRandRange(21.f, 27.f), -HeroSide,
					DinoDice.FRandRange(6.8f, 8.2f), DinoDice.FRandRange(-20.f, 20.f), 12.f, 2.8f, 32.f);
			}
			if (bHasSpino)
			{
				PlaceLandDino(TEXT("/Game/Fab/Dinosaurs/Spinosaurus"),
					FMath::Clamp(HoleDistW * 0.48f, 76.f, 165.f), DinoDice.FRandRange(22.f, 28.f), HeroSide,
					DinoDice.FRandRange(7.0f, 8.4f), DinoDice.FRandRange(-20.f, 20.f), 12.f, 3.0f, 32.f);
			}
			if (bHasJurassic)
			{
				PlaceLandDino(TEXT("/Game/Fab/Dinosaurs/Jurassic_Scan"),
					FMath::Clamp(HoleDistW * 0.32f, 58.f, 118.f), DinoDice.FRandRange(20.f, 26.f), -HeroSide,
					DinoDice.FRandRange(5.0f, 6.2f), DinoDice.FRandRange(-25.f, 25.f), 11.5f, 2.4f, 30.f);
			}

			// 3) Prehistoric Mammoth Skeleton centerpiece on Hole 15 (Fossil Bowl) + fossil ridges on Holes 4 & 9
			if (Hole.Number == 15)
			{
				PlaceLandDino(TEXT("/Game/Fab/Dinosaurs/Mammoth_Skeleton"), FMath::Clamp(HoleDistW * 0.38f, 60.f, 105.f), 20.f, -HeroSide, 6.8f, 22.f, 11.f, 2.6f, 34.f);
				PlaceLandDino(TEXT("/Game/Fab/Dinosaurs/Mammoth_Skeleton"), FMath::Clamp(HoleDistW * 0.66f, 98.f, 175.f), 22.f, HeroSide, 7.4f, -20.f, 12.f, 2.6f, 34.f);
			}
			else if (Hole.Number == 4 || Hole.Number == 9)
			{
				PlaceLandDino(TEXT("/Game/Fab/Dinosaurs/Mammoth_Skeleton"), FMath::Clamp(HoleDistW * 0.48f, 70.f, 145.f), 24.f, -HeroSide, 6.2f, 15.f, 12.f, 2.6f, 32.f);
			}

			// 4) Aquatic Plesiosaurus & Mosasaurus gracefully emerging from center/far side of lakes (never jammed against tee!)
			{
				int32 WaterPlaced = 0;
				const float MinWaterAlong = FMath::Max(55.f, HoleDistW * 0.40f);
				for (float AlongFrac : { 0.58f, 0.74f, 0.46f, 0.86f })
				{
					if (WaterPlaced >= 2) break;
					const float AlongM = FMath::Clamp(HoleDistW * AlongFrac, MinWaterAlong, HoleDistW + 30.f);
					for (float LatM : { 22.f, -22.f, 38.f, -38.f, 54.f, -54.f, 10.f, -10.f })
					{
						const FVector2D WP = TeeW + FwdW * AlongM + RightW * LatM;
						if (FVector2D::Distance(WP, TeeW) < 52.f) continue;
						if (!IsFarFromOtherDinos(WP, 34.f)) continue;
						const bool bOpenWater =
							Hole.HeightAt(WP.X, WP.Y) < Hole.WaterLevel - 0.55f &&
							Hole.HeightAt(WP.X + 4.f, WP.Y) < Hole.WaterLevel - 0.15f &&
							Hole.HeightAt(WP.X - 4.f, WP.Y) < Hole.WaterLevel - 0.15f &&
							Hole.HeightAt(WP.X, WP.Y + 4.f) < Hole.WaterLevel - 0.15f &&
							Hole.HeightAt(WP.X, WP.Y - 4.f) < Hole.WaterLevel - 0.15f;
						if (bOpenWater && IsClearOfPlay(WP.X, WP.Y, 12.f))
						{
							const TCHAR* SeaDino = ((Hole.Number + WaterPlaced) % 2 == 0)
								? TEXT("/Game/Fab/Dinosaurs/Plesiosaurus")
								: TEXT("/Game/Fab/Dinosaurs/Mosasaurus");
							const float TargetH = (WaterPlaced == 0) ? 4.2f : 4.8f;
							const float Yaw = CourseYawDeg + (LatM >= 0.f ? -115.f : 115.f) + DinoDice.FRandRange(-20.f, 20.f);
							SpawnFabAtHeight(SeaDino, Hq::ToUnreal(WP.X, Hole.WaterLevel, WP.Y), FRotator(4.f, Yaw, 0.f), TargetH, 1.05f, true);
							PlacedDinos.Add(WP);
							WaterPlaced++;
							break;
						}
					}
				}
			}
		}

		// Magic Golf: Grounded Fairytale Castle (Schwerin), Medieval Stone Watchtowers & Clean Megascans Stone Bridges (SWI-143 Pass 2)
		if (bMagicC)
		{
			auto SpawnMagicStatic = [&](const TCHAR* MeshPath, const FVector& WorldLoc, const FRotator& Rot, const FVector& Scale, bool bShadow = true) -> UStaticMeshComponent*
			{
				UStaticMesh* SM = LoadObject<UStaticMesh>(nullptr, MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!SM) return nullptr;
				UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(this);
				Comp->SetupAttachment(RootComponent);
				Comp->SetMobility(EComponentMobility::Static);
				Comp->SetStaticMesh(SM);
				Comp->SetWorldLocationAndRotation(WorldLoc, Rot);
				Comp->SetWorldScale3D(Scale);
				Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Comp->SetCastShadow(bShadow);
				Comp->RegisterComponent();
				HoleParts.Add(Comp);
				return Comp;
			};

			// 1) Fairytale Hero Castle (verified upright Schwerin_Castle) deeply grounded with 9-point terrain sampling (NO floating RidgeY, NO primitive cylinder!)
			{
				const bool bFinale = (Hole.Number == 18);
				const TCHAR* CastlePath = TEXT("/Game/Fab/Castles/Schwerin_Castle");
				const float CastleAlong = HoleDistW + (bFinale ? 88.f : (102.f + (Hole.Number % 3) * 16.f));
				const float SideBias = (Hole.Number % 2 == 1) ? HeroSide : -HeroSide;
				const float CastleLat = bFinale ? (HeroSide * 28.f) : (SideBias * (36.f + (Hole.Number % 3) * 10.f));
				const FVector2D CastleXZ = TeeW + FwdW * CastleAlong + RightW * CastleLat;
				const float CastleH = FMath::Clamp(CastleAlong * 0.29f, 80.f, 126.f);
				const float FootR = CastleH * 0.38f;

				// 9-point terrain sample (center + 8 perimeter points) so ZERO corners can ever float!
				float MinGroundY = Hole.HeightAt(CastleXZ.X, CastleXZ.Y);
				for (int32 Pi = 0; Pi < 8; Pi++)
				{
					const float Ang = (float)Pi * (PI * 0.25f);
					const float Py = Hole.HeightAt(CastleXZ.X + FMath::Cos(Ang) * FootR, CastleXZ.Y + FMath::Sin(Ang) * FootR);
					MinGroundY = FMath::Min(MinGroundY, Py);
				}
				const float BaseY = FMath::Max(Hole.WaterLevel + 1.0f, MinGroundY);
				// Sunk 8-12m below MinGroundY so base sits solidly behind the forest canopy while the golden spires crown the sky!
				const float SinkM = FMath::Clamp(CastleH * 0.10f, 7.f, 12.f);
				// Keep grand palace spire facade facing the golfer with gentle per-hole angle variety
				const float CastleYaw = CourseYawDeg + 132.f + ((Hole.Number % 3) - 1) * 14.f;
				SpawnFabAtHeight(CastlePath, Hq::ToUnreal(CastleXZ.X, BaseY, CastleXZ.Y), FRotator(0.f, CastleYaw, 0.f), CastleH, SinkM, true);
			}

			// 2) Clean Medieval Stone Watchtower overlooking mid-hole ridges (deeply grounded, clear of play)
			if (Hole.Number % 2 == 0 || Hole.Number == 1 || Hole.Number == 11)
			{
				const float TowerAlong = FMath::Clamp(HoleDistW * 0.48f, 72.f, 160.f);
				const float TowerSide = (Hole.Number % 2 == 0) ? HeroSide : -HeroSide;
				FVector2D TowXZ;
				if (PushClearOfPlay(TeeW + FwdW * TowerAlong + RightW * TowerSide * 30.f, RightW * TowerSide, 15.f, TowXZ))
				{
					float MinTY = Hole.HeightAt(TowXZ.X, TowXZ.Y);
					for (int32 K = 0; K < 4; K++)
					{
						const float A = K * (PI * 0.5f);
						MinTY = FMath::Min(MinTY, Hole.HeightAt(TowXZ.X + FMath::Cos(A) * 5.f, TowXZ.Y + FMath::Sin(A) * 5.f));
					}
					if (MinTY > Hole.WaterLevel + 0.8f)
					{
						SpawnMagicStatic(TEXT("/Game/Smugglers_cove/meshes/structures/SM_fort_01_tower_round.SM_fort_01_tower_round"),
							Hq::ToUnreal(TowXZ.X, MinTY - 1.8f, TowXZ.Y),
							FRotator(0.f, CourseYawDeg + TowerSide * 35.f, 0.f), FVector(1.35f, 1.35f, 1.55f), true);
					}
				}
			}

			// 3) Scenic Quixel Megascans Japanese Stone Bridge on Hole 11 (Elven Bridge) & valley crossings (when hole has no auto-bridge)
			if ((Hole.Number == 11 || Hole.Number == 3 || Hole.Number == 14) && !Hole.Bridge.bValid)
			{
				FVector2D BrXZ;
				if (PushClearOfPlay(TeeW + FwdW * FMath::Clamp(HoleDistW * 0.38f, 58.f, 120.f) + RightW * HeroSide * 30.f, RightW * HeroSide, 14.f, BrXZ))
				{
					const float BrY = FMath::Max(Hole.WaterLevel + 0.45f, Hole.HeightAt(BrXZ.X, BrXZ.Y));
					SpawnFabBridge(Hq::ToUnreal(BrXZ.X, BrY, BrXZ.Y), CourseYawDeg + (HeroSide > 0.f ? -38.f : 38.f), 13.5f, 3.8f, true);
				}
			}
		}

		// Magic Golf: Glowing enchanted crystal clusters beside tee overlooks & flanking crags!
		if (bMagicC)
		{
			if (UMaterialInterface* CrysBase = Asset<UMaterialInterface>(TEXT("/Game/SW/M_MagicCrystal.M_MagicCrystal")))
			{
				UMaterialInstanceDynamic* CyanCrys = UMaterialInstanceDynamic::Create(CrysBase, this);
				CyanCrys->SetVectorParameterValue(TEXT("Tint"), FLinearColor(0.12f, 0.84f, 1.00f, 1.f));
				UMaterialInstanceDynamic* VioletCrys = UMaterialInstanceDynamic::Create(CrysBase, this);
				VioletCrys->SetVectorParameterValue(TEXT("Tint"), FLinearColor(0.70f, 0.24f, 1.00f, 1.f));

				auto PlaceCrystalCluster = [&](const FVector2D& RawCP, float Scale, bool bViolet)
				{
					FVector2D CP = RawCP;
					if (!IsClearOfPlay(CP.X, CP.Y, 9.f))
					{
						const FVector2D Out = (RawCP - TeeW).GetSafeNormal();
						if (!PushClearOfPlay(RawCP, RightW * (FVector2D::DotProduct(Out, RightW) >= 0.f ? 1.f : -1.f), 10.f, CP)) return;
					}
					const float CY = Hole.HeightAt(CP.X, CP.Y);
					if (CY < Hole.WaterLevel + 0.2f) return;
					UMaterialInstanceDynamic* CM = bViolet ? VioletCrys : CyanCrys;
					for (int32 Sp = 0; Sp < 3; Sp++)
					{
						const float Ang = Sp * 2.1f + Hole.Number;
						const float Rad = (Sp == 0) ? 0.f : 0.72f * Scale;
						const float H = (Sp == 0 ? 3.2f : (Sp == 1 ? 2.2f : 1.6f)) * Scale;
						const float W = (Sp == 0 ? 0.58f : 0.42f) * Scale;
						UStaticMeshComponent* Spire = AddShape(TEXT("Cone"), TEXT("M_MagicCrystal"),
							Hq::ToUnreal(CP.X + FMath::Cos(Ang) * Rad, CY + H * 0.42f, CP.Y + FMath::Sin(Ang) * Rad),
							FVector(W, W, H),
							FRotator(Sp == 0 ? 4.f : 16.f, FMath::RadiansToDegrees(Ang), Sp == 2 ? -14.f : 10.f));
						if (Spire) { Spire->SetMaterial(0, CM); HoleParts.Add(Spire); }
					}
				};
				// Flanking tee sentinel crystal clusters (safely outside tee box) & mid-hole overlooks
				PlaceCrystalCluster(TeeW + FwdW * 15.f + RightW * 16.f, 1.05f, false);
				PlaceCrystalCluster(TeeW + FwdW * 20.f - RightW * 17.f, 0.95f, true);
				PlaceCrystalCluster(TeeW + FwdW * (HoleDistW * 0.42f) + RightW * (HeroSide * 52.f), 1.85f, false);
				PlaceCrystalCluster(TeeW + FwdW * (HoleDistW * 0.68f) - RightW * (HeroSide * 54.f), 1.95f, true);
			}
		}

		// Commit all instanced Quixel 3D cliff transforms
		for (int32 Ci = 0; Ci < EpicCliffHisms.Num(); Ci++)
		{
			if (EpicCliffXforms[Ci].Num() > 0)
			{
				EpicCliffHisms[Ci]->AddInstances(EpicCliffXforms[Ci], false, true, false);
				EpicCliffHisms[Ci]->MarkRenderStateDirty();
			}
		}
	}

	// 11. NORDIC TIMBER-AND-GLASS CLUBHOUSE LODGE (overlooking turn/finish holes)
	// =========================================================================
	if (Hole.Arch.HasFeature(TEXT("clubhouse-lodge")))
	{
		auto BuildLodgeWing = [&](const FVector& OriginU, float YawDeg, float WidthCm, float DepthCm, float Floors)
		{
			const float FloorH = 330.f;
			const float WallH = Floors * FloorH;
			// Deep granite stone plinth sunk into hillside so the lodge never floats
			PlaceLocalBox(OriginU, YawDeg, FVector(0, 0, -240.f), FVector(DepthCm + 80.f, WidthCm + 80.f, 540.f), TEXT("M_Rock"));
			// Dark reflective glass curtain core with warm subtle interior glow
			PlaceLocalBox(OriginU, YawDeg, FVector(0, 0, WallH * 0.5f + 20.f), FVector(DepthCm - 36.f, WidthCm - 36.f, WallH), TEXT("M_Glass"));
			// Warm cedar horizontal balcony slabs & dark timber fascia across every story
			for (int32 F = 0; F <= (int32)Floors; F++)
			{
				const float Zf = 30.f + F * FloorH;
				PlaceLocalBox(OriginU, YawDeg, FVector(0, 0, Zf), FVector(DepthCm + 50.f, WidthCm + 50.f, 32.f), TEXT("M_Timber"));
				if (F > 0 && F < (int32)Floors)
				{
					// Balcony guardrail bar
					PlaceLocalBox(OriginU, YawDeg, FVector(-(DepthCm * 0.5f + 20.f), 0, Zf + 98.f), FVector(10.f, WidthCm + 42.f, 12.f), TEXT("M_DarkTimber"));
				}
			}
			// Vertical warm cedar structural timber columns (creating crisp Nordic resort bays)
			constexpr int32 Bays = 4;
			for (int32 B = 0; B <= Bays; B++)
			{
				const float By = -WidthCm * 0.5f + (WidthCm * (float)B / (float)Bays);
				PlaceLocalBox(OriginU, YawDeg, FVector(-(DepthCm * 0.5f + 12.f), By, WallH * 0.5f + 25.f), FVector(28.f, 28.f, WallH + 30.f), TEXT("M_Timber"));
				PlaceLocalBox(OriginU, YawDeg, FVector(+(DepthCm * 0.5f + 12.f), By, WallH * 0.5f + 25.f), FVector(28.f, 28.f, WallH + 30.f), TEXT("M_Timber"));
			}
			// Signature triple-gabled dark charcoal-slate roof peaks (Predator Course lodge silhouette!)
			const float RoofBaseZ = WallH + 46.f;
			const float GableW = (WidthCm + 80.f) / 3.f;
			for (int32 G = -1; G <= 1; G++)
			{
				const float Gy = G * GableW;
				PlaceLocalBox(OriginU, YawDeg, FVector(0, Gy - GableW * 0.24f, RoofBaseZ + 125.f), FVector(DepthCm + 140.f, GableW * 0.58f, 24.f), TEXT("M_SlateRoof"), 0.f, 28.f);
				PlaceLocalBox(OriginU, YawDeg, FVector(0, Gy + GableW * 0.24f, RoofBaseZ + 125.f), FVector(DepthCm + 140.f, GableW * 0.58f, 24.f), TEXT("M_SlateRoof"), 0.f, -28.f);
				PlaceLocalBox(OriginU, YawDeg, FVector(0, Gy, RoofBaseZ + 225.f), FVector(DepthCm + 150.f, 26.f, 24.f), TEXT("M_DarkTimber"));
			}
		};

		// Position cleanly on the hillside overlooking the green (left on H9, behind-green crest on H18)
		const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
		const FVector2D FwdDir = (Pin2D - Tee2D).GetSafeNormal();
		const FVector2D RightDir(-FwdDir.Y, FwdDir.X);
		float BackOff = 24.f, SideOff = -28.f;
		if (Hole.Arch.ClubhouseSide == TEXT("right")) { BackOff = 24.f; SideOff = 28.f; }
		else if (Hole.Arch.ClubhouseSide == TEXT("behind-green")) { BackOff = 28.f; SideOff = 12.f; }
		const float LX = Pin2D.X + FwdDir.X * BackOff + RightDir.X * SideOff;
		const float LZ = Pin2D.Y + FwdDir.Y * BackOff + RightDir.Y * SideOff;
		const float LY = Hole.HeightAt(LX, LZ) + 2.2f;
		const FVector LodgeU = Hq::ToUnreal(LX, LY, LZ);
		const float LodgeYaw = FMath::RadiansToDegrees(FMath::Atan2(FwdDir.X, -FwdDir.Y)) + (SideOff < 0.f ? 22.f : -22.f);
		BuildLodgeWing(LodgeU, LodgeYaw, 2100.f, 1150.f, 3.f);
		// Sister chalet wing stepped back & angled for authentic golf-resort depth
		const float SX = LX + RightDir.X * (SideOff < 0.f ? -26.f : 26.f) + FwdDir.X * 14.f;
		const float SZ = LZ + RightDir.Y * (SideOff < 0.f ? -26.f : 26.f) + FwdDir.Y * 14.f;
		const FVector SisterU = Hq::ToUnreal(SX, Hole.HeightAt(SX, SZ) + 0.4f, SZ);
		BuildLodgeWing(SisterU, LodgeYaw + (SideOff < 0.f ? 14.f : -14.f), 1650.f, 1020.f, 3.f);
	}


	// =========================================================================
	// 10E. BESPOKE 3D BIOMES & SIGNATURE LANDMARKS FOR ALL 8 REMAINING COURSES
	//      (block-kingdom, block-valley, candy-land, giant-garden,
	//       horse-golf, robot-golf, space-hop, zombie-garden)
	// =========================================================================
	if (Hole.IsStylizedGolf() || Hole.bBlock || Hole.Course == TEXT("block-kingdom") || Hole.Course == TEXT("block-valley") ||
	    Hole.Course == TEXT("candy-land") || Hole.Course == TEXT("giant-garden") ||
	    Hole.Course == TEXT("autumn-ridge") || Hole.Course == TEXT("horse-golf") || Hole.Course == TEXT("magic-golf") || Hole.Course == TEXT("robot-golf") ||
	    Hole.Course == TEXT("space-hop") || Hole.Course == TEXT("zombie-garden"))
	{
		const FVector2D Tee2(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Pin2(Hole.Pin.X, Hole.Pin.Z);
		const float HoleDistM = FMath::Max(80.f, FVector2D::Distance(Tee2, Pin2));
		const FVector2D Fwd2 = (Pin2 - Tee2).GetSafeNormal();
		const FVector2D Right2(-Fwd2.Y, Fwd2.X);
		const float CourseYaw = -FMath::RadiansToDegrees(Hole.TeeHeading);

		UMaterialInterface* BasicShapeBase = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		UMaterialInterface* CrystalBase = Asset<UMaterialInterface>(TEXT("/Game/SW/M_MagicCrystal.M_MagicCrystal"));

		TMap<uint64, UMaterialInstanceDynamic*> ColorMatCache;
		auto MakeColorMat = [&](const FLinearColor& Col, bool bGlow = false) -> UMaterialInstanceDynamic*
		{
			const FColor Q = Col.ToFColor(true);
			const uint64 Key = ((uint64)Q.R) | ((uint64)Q.G << 8) | ((uint64)Q.B << 16) | ((uint64)Q.A << 24) | ((uint64)(bGlow ? 1 : 0) << 32);
			if (UMaterialInstanceDynamic** Found = ColorMatCache.Find(Key)) return *Found;
			UMaterialInstanceDynamic* Created = nullptr;
			if (BasicShapeBase)
			{
				Created = UMaterialInstanceDynamic::Create(BasicShapeBase, this);
				Created->SetVectorParameterValue(TEXT("Color"), bGlow ? (Col * 2.2f) : Col);
			}
			if (Created) ColorMatCache.Add(Key, Created);
			return Created;
		};

		struct FShapeBatch
		{
			FString ShapeName;
			UMaterialInterface* Mat = nullptr;
			bool bShadow = true;
			TArray<FTransform> Transforms;
		};
		TMap<FString, FShapeBatch> ShapeBatches;
		auto AddMatShape = [&](const TCHAR* Shape, UMaterialInterface* Mat, const FVector& PosU, const FVector& ScaleU, const FRotator& Rot = FRotator::ZeroRotator, bool bShadow = true) -> void
		{
			const FString BatchKey = FString::Printf(TEXT("%s_%p_%d"), Shape, Mat, bShadow ? 1 : 0);
			FShapeBatch& B = ShapeBatches.FindOrAdd(BatchKey);
			if (B.ShapeName.IsEmpty())
			{
				B.ShapeName = Shape;
				B.Mat = Mat;
				B.bShadow = bShadow;
			}
			B.Transforms.Add(FTransform(Rot, PosU, ScaleU));
		};

		if (Hole.Key.StartsWith(TEXT("wind-gate/")))
        {
            bool bPeaks=false;
            if (!Hole.bBlock && !Hole.bCartoon)
            {
                auto* Peak=LoadObject<UStaticMesh>(nullptr,TEXT("/Game/Fab/Mountains/Snow_Mountain_Peak/Snow_Mountain_Peak.Snow_Mountain_Peak"),nullptr,LOAD_NoWarn|LOAD_Quiet);
                if (Peak && Peak->GetBoundingBox().GetSize().GetMin()>1.)
                {
                    auto* Range=AddPlants(Peak,0.f,0.f);
                    ApplyScannedMaterials(Range);
                    Range->SetCastShadow(false);
                    TArray<FTransform> Peaks;
                    const FBox Bounds=Peak->GetBoundingBox();
                    const FVector Size=Bounds.GetSize();
                    FRandomStream Dice(815+Hole.Number);
                    // Two receding ridges frame an open saddle behind the arch.
                    for (int32 K=-4; K<=4; ++K)
                    {
                        if (K==0) continue;
                        const bool bFar=FMath::Abs(K)%2==1;
                        const double Summit=Dice.FRandRange(155,260)*(FMath::Abs(K)==1 ? .67 : 1.);
                        const double BaseY=Hole.WaterLevel-295.;
                        const double H=Summit-BaseY;
                        const double W=Dice.FRandRange(630,840);
                        const FVector Scale(W*100./Size.X,W*100./Size.Y,H*100./Size.Z);
                        const FQuat Turn=FRotator(0,Dice.FRandRange(-180,180),0).Quaternion();
                        const FVector Anchor=Hq::ToUnreal(K*238.,BaseY,Hole.Pin.Z-(bFar?980:735));
                        const FVector Base(Bounds.GetCenter().X,Bounds.GetCenter().Y,Bounds.Min.Z);
                        Peaks.Emplace(Turn,Anchor-Turn.RotateVector(Base*Scale),Scale);
                    }
                    Range->AddInstances(Peaks,false,true,false);
                    bPeaks=true;
                }
            }
            BuildWindGate(Hole, MakeColorMat, AddMatShape,bPeaks);
        }
		auto IsSafeSpot = [&](float X, float Z, float MarginM) -> bool
		{
			if (FVector2D::Distance(FVector2D(X, Z), Tee2) < 16.f + MarginM) return false;
			if (FVector2D::Distance(FVector2D(X, Z), Pin2) < 15.f + MarginM) return false;
			float Fw = 99.f, Gr = 99.f, Bk = 99.f, Te = 99.f, Wa = 99.f;
			if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) return true; // beyond surface map = safe outer land
			if (Fw < MarginM || Te < MarginM || Gr < 1.35f || Bk < 1.35f || Wa < 1.35f) return false;
			return true;
		};

		auto FindSafeSpot = [&](const FVector2D& Raw, float SideSign, float MarginM, FVector2D& Out, bool bTall = false) -> bool
		{
			auto Suitable = [&](const FVector2D& P)
			{
				return IsSafeSpot(P.X, P.Y, MarginM) && (!bTall || !(Hole.Season.Active || Hole.IsStylizedGolf()) || Hole.IsClearOfPlayable(P.X, P.Y, 12.f));
			};
			if (Suitable(Raw)) { Out = Raw; return true; }
			const FVector2D PushDir = Right2 * (SideSign >= 0.f ? 1.f : -1.f);
			for (float Step = 6.f; Step <= 66.f; Step += 6.f)
			{
				const FVector2D Cand = Raw + PushDir * Step;
				if (Suitable(Cand)) { Out = Cand; return true; }
			}
			return false;
		};

		auto PlaceStaticMesh = [&](UStaticMesh* Mesh, const FVector& PosU, const FVector& ScaleU, const FRotator& Rot, bool bShadow = true)
		{
			if (!Mesh) return;
			UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(this);
			C->SetupAttachment(RootComponent);
			C->SetMobility(EComponentMobility::Static);
			C->SetStaticMesh(Mesh);
			C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			C->SetCastShadow(bShadow); C->SetComponentTickEnabled(false);
			C->SetWorldLocationAndRotation(PosU, Rot);
			C->SetWorldScale3D(ScaleU);
			C->RegisterComponent();
			HoleParts.Add(C);
		};

		const int32 Seed = Hole.Number * 73 + Hole.Course.Len() * 19;

		// =====================================================================
		// ---------------------------------------------------------------------
		// A. DREAMWORLD TRUE 100% VOXEL WORLDS (Block Kingdom, Block Valley & Block Style)
		//    - Zero smooth terrain hills, zero realistic grass, zero smooth mountains
		//    - GPU-instanced 3D stepped voxel rough terraces & riverbanks
		//    - Floating sunlit white 3D voxel clouds across the sky
		//    - Block Kingdom: Monumental multi-tower medieval voxel castle + living village
		//    - Block Valley:  Towering stepped canyon cliffs + monumental stone arch + crystal cave + cascading voxel waterfalls
		// ---------------------------------------------------------------------
		if (Hole.Course == TEXT("block-kingdom") && !Hole.bCartoon)
		{
			HqBlockKingdom::Build(this, Hole, HoleParts, BlockKingdomViews);
		}
		else if (Hole.Course == TEXT("block-valley") && !Hole.bCartoon)
		{
			HqBlockValley::Build(this, Hole, HoleParts, BlockValleyViews);
		}
		else if (Hole.bBlock)
		{
			const bool bValley = (Hole.Course == TEXT("block-valley"));
			const bool bKingdom = (Hole.Course == TEXT("block-kingdom"));
			const bool bAutumnVox = Hole.bAutumn || (Hole.IsStylizedGolf() && Hole.Course == TEXT("autumn-ridge"));

			// Curated PBR voxel block materials (zero neon green, zero cheap flat plastic!)
			UMaterialInterface* GrassVox  = bAutumnVox
				? MakeColorMat(FLinearColor::FromSRGBColor(FColor(156, 122, 48)))   // golden harvest meadow
				: MakeColorMat(FLinearColor::FromSRGBColor(FColor(54, 132, 48)));   // rich sunlit emerald
			UMaterialInterface* GrassAltVox = bAutumnVox
				? MakeColorMat(FLinearColor::FromSRGBColor(FColor(178, 96, 42)))    // warm autumn amber
				: MakeColorMat(FLinearColor::FromSRGBColor(FColor(44, 114, 42)));   // deep forest emerald
			UMaterialInterface* DirtVox   = MakeColorMat(FLinearColor::FromSRGBColor(FColor(126, 86, 54)));
			UMaterialInterface* StoneVox  = (bValley && bAutumnVox)
				? MakeColorMat(FLinearColor::FromSRGBColor(FColor(172, 106, 68)))   // warm terracotta canyon
				: MakeColorMat(FLinearColor::FromSRGBColor(FColor(126, 132, 140))); // crisp castle/canyon stone
			UMaterialInterface* StoneDark = (bValley && bAutumnVox)
				? MakeColorMat(FLinearColor::FromSRGBColor(FColor(138, 82, 52)))    // deep canyon ochre
				: MakeColorMat(FLinearColor::FromSRGBColor(FColor(92, 98, 108)));   // shadowed slate stone
			UMaterialInterface* SlateRoof = MakeColorMat(FLinearColor::FromSRGBColor(FColor(54, 68, 96)));
			UMaterialInterface* WoodVox   = MakeColorMat(FLinearColor::FromSRGBColor(FColor(118, 76, 44)));
			UMaterialInterface* DarkWood  = MakeColorMat(FLinearColor::FromSRGBColor(FColor(74, 48, 28)));
			UMaterialInterface* GoldVox   = MakeColorMat(FLinearColor::FromSRGBColor(FColor(238, 192, 48)));
			UMaterialInterface* BannerRed = MakeColorMat(FLinearColor::FromSRGBColor(FColor(196, 42, 46)));
			UMaterialInterface* BannerBlu = MakeColorMat(FLinearColor::FromSRGBColor(FColor(42, 104, 198)));
			UMaterialInterface* WaterVox  = MakeColorMat(FLinearColor::FromSRGBColor(FColor(42, 186, 214)));
			UMaterialInterface* FoamVox   = MakeColorMat(FLinearColor::FromSRGBColor(FColor(236, 248, 255)));
			UMaterialInterface* CloudTop  = MakeColorMat(FLinearColor::FromSRGBColor(FColor(250, 252, 255)));
			UMaterialInterface* CloudBot  = MakeColorMat(FLinearColor::FromSRGBColor(FColor(214, 228, 246)));
			UMaterialInterface* CaveDark  = MakeColorMat(FLinearColor::FromSRGBColor(FColor(20, 24, 34)));
			UMaterialInterface* GlowLantern = MakeColorMat(FLinearColor::FromSRGBColor(FColor(255, 206, 92)), true);
			UMaterialInterface* GlowCyan  = MakeColorMat(FLinearColor::FromSRGBColor(FColor(64, 232, 255)), true);
			UMaterialInterface* GlowViol  = MakeColorMat(FLinearColor::FromSRGBColor(FColor(178, 96, 255)), true);

			UStaticMesh* VoxCube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"), nullptr, LOAD_NoWarn | LOAD_Quiet);
			auto MakeVoxISM = [&](UMaterialInterface* Mat, bool bShadow) -> UInstancedStaticMeshComponent*
			{
				UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(this);
				C->SetupAttachment(RootComponent);
				C->SetMobility(EComponentMobility::Static);
				C->SetStaticMesh(VoxCube);
				if (Mat) C->SetMaterial(0, Mat);
				C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				C->SetCastShadow(bShadow);
				C->bAffectDistanceFieldLighting = false;
				C->bReceivesDecals = false;
				C->SetCanEverAffectNavigation(false);
				C->RegisterComponent();
				HoleParts.Add(C);
				return C;
			};

			auto SpawnVoxMesh = [&](const TCHAR* MeshPath, const FVector2D& WPos, float TargetH, float YawDeg, float SinkM = 0.2f, bool bShadow = true, bool bTree = false)
			{
				UStaticMesh* SM = LoadObject<UStaticMesh>(nullptr, MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!SM) return;
				const FBox B = SM->GetBoundingBox();
				const double BoxH = FMath::Max(20.0, B.Max.Z - B.Min.Z);
				const double Sc = (TargetH * 100.0) / BoxH;
				const float GY = Hole.HeightAt(WPos.X, WPos.Y);
				FVector Loc = Hq::ToUnreal(WPos.X, GY - SinkM, WPos.Y);
				Loc.Z += -B.Min.Z * Sc;
				UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(this);
				Comp->SetupAttachment(RootComponent);
				Comp->SetMobility(EComponentMobility::Static);
				Comp->SetStaticMesh(SM);
				ApplyScannedMaterials(Comp);
				Comp->SetWorldLocationAndRotation(Loc, FRotator(0.f, YawDeg, 0.f));
				Comp->SetWorldScale3D(FVector(Sc));
				Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Comp->SetCastShadow(bShadow);
				Comp->bAffectDistanceFieldLighting = false;
				Comp->bReceivesDecals = false;
				Comp->SetCanEverAffectNavigation(false);
				Comp->RegisterComponent();
				HoleParts.Add(Comp);
				if (bTree && Hole.IsStylizedGolf())
					BreakableTrees.Add({Comp,INDEX_NONE,Comp->Bounds.GetBox(),Comp->GetComponentTransform(),{}});
			};

			auto SpawnVoxSkel = [&](const TCHAR* MeshPath, const TCHAR* AnimPath, const FVector2D& WPos, float TargetH, float YawDeg, float SinkM = 0.04f)
			{
				USkeletalMesh* SK = LoadObject<USkeletalMesh>(nullptr, MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
				if (!SK) return;
				const FBox B = SK->GetImportedBounds().GetBox();
				const double BoxH = FMath::Max(20.0, B.Max.Z - B.Min.Z);
				const double Sc = (TargetH * 100.0) / BoxH;
				const float GY = Hole.HeightAt(WPos.X, WPos.Y);
				FVector Loc = Hq::ToUnreal(WPos.X, GY - SinkM, WPos.Y);
				Loc.Z += -B.Min.Z * Sc;
				USkeletalMeshComponent* Comp = NewObject<USkeletalMeshComponent>(this);
				Comp->SetupAttachment(RootComponent);
				Comp->SetMobility(EComponentMobility::Movable);
				Comp->SetSkeletalMesh(SK);
				Comp->SetWorldLocationAndRotation(Loc, FRotator(0.f, YawDeg, 0.f));
				Comp->SetWorldScale3D(FVector(Sc));
				Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Comp->SetCastShadow(true);
				Comp->RegisterComponent();
				if (AnimPath && AnimPath[0] != 0)
				{
					if (UAnimationAsset* Anim = LoadObject<UAnimationAsset>(nullptr, AnimPath, nullptr, LOAD_NoWarn | LOAD_Quiet))
						Comp->PlayAnimation(Anim, true);
				}
				HoleParts.Add(Comp);
			};

			// =================================================================
			// 1) FLOATING SUNLIT WHITE 3D VOXEL CLOUDS (ALL BLOCK WORLDS!)
			// =================================================================
			if (VoxCube)
			{
				UInstancedStaticMeshComponent* CloudTopISM = MakeVoxISM(CloudTop, false);
				UInstancedStaticMeshComponent* CloudBotISM = MakeVoxISM(CloudBot, false);
				TArray<FTransform> TopX, BotX;
				FRandomStream CloudDice(Hole.Number * 491 + (bValley ? 77 : 19));
				for (int32 Ci = 0; Ci < (Hole.IsStylizedGolf() ? 17 : 26); Ci++)
				{
					const float FwdM = CloudDice.FRandRange(40.f, HoleDistM + 480.f);
					const float LatM = CloudDice.FRandRange(-380.f, 380.f);
					const float AltM = FMath::Max(Hole.Tee.Y, Hole.Pin.Y) + CloudDice.FRandRange(92.f, 158.f);
					// Keep the low pixel clouds over the distant hills.
					const float CloudAlong = Hole.IsStylizedGolf() ? FMath::Max(HoleDistM + 175.f, FwdM) : FwdM;
					const FVector2D CP = Tee2 + Fwd2 * CloudAlong + Right2 * LatM;
					const float CW = CloudDice.FRandRange(22.f, 44.f);
					const float CD = CloudDice.FRandRange(14.f, 28.f);
					const float CH = CloudDice.FRandRange(4.0f, 7.0f);
					const FRotator CRot(0.f, CourseYaw, 0.f);
					// Main bright white upper slab + soft sky-blue underside slab + stepped upper puff
					TopX.Add(FTransform(CRot, Hq::ToUnreal(CP.X, AltM + CH * 0.4f, CP.Y), FVector(CD, CW, CH)));
					BotX.Add(FTransform(CRot, Hq::ToUnreal(CP.X, AltM - CH * 0.25f, CP.Y), FVector(CD * 0.92f, CW * 0.92f, CH * 0.45f)));
					const float PuffOff = CloudDice.FRandRange(-CW * 0.22f, CW * 0.22f);
					const FVector2D PP = CP + Right2 * PuffOff;
					TopX.Add(FTransform(CRot, Hq::ToUnreal(PP.X, AltM + CH * 1.15f, PP.Y), FVector(CD * 0.62f, CW * 0.54f, CH * 0.72f)));
				}
				CloudTopISM->AddInstances(TopX, false, true, false);
				CloudBotISM->AddInstances(BotX, false, true, false);
			}

			// =================================================================
			// 2) GPU-INSTANCED 3D STEPPED VOXEL TERRAIN TERRACES (ZERO Z-FIGHTING!)
			//    Only on outer flanks & riverbanks (cleanly lifted above smooth mesh)
			// =================================================================
			if (VoxCube && Hole.SurfaceRes > 0)
			{
				UInstancedStaticMeshComponent* TerrGrassISM = MakeVoxISM(GrassVox, true);
				UInstancedStaticMeshComponent* TerrAltISM   = MakeVoxISM(GrassAltVox, true);
				UInstancedStaticMeshComponent* TerrDirtISM  = MakeVoxISM(DirtVox, true);
				UInstancedStaticMeshComponent* TerrStoneISM = MakeVoxISM(StoneVox, true);
				TArray<FTransform> TG, TA, TD, TS;
				const float GridStep = 7.0f;
				const FRotator GridRot(0.f, CourseYaw, 0.f);
				for (float FwdM = 15.f; FwdM <= HoleDistM + 145.f; FwdM += GridStep)
				{
					for (float LatM = -140.f; LatM <= 140.f; LatM += GridStep)
					{
						if (FMath::Abs(LatM) < 44.f) continue; // keep mid-ground crisp & z-fight-free
						const FVector2D WP = Tee2 + Fwd2 * FwdM + Right2 * LatM;
						float Fw, Gr, Bk, Te, Wa;
						const bool bInSurf = SampleSurface(WP.X, WP.Y, Fw, Gr, Bk, Te, Wa);
						if (bInSurf && (Fw < 8.0f || Gr < 8.0f || Bk < 6.0f || Te < 8.0f)) continue;
						const float GY = Hole.HeightAt(WP.X, WP.Y);
						if (GY < Hole.WaterLevel - 0.5f) continue;
						const float Hx = Hole.HeightAt(WP.X + 3.0f, WP.Y);
						const float Hz = Hole.HeightAt(WP.X, WP.Y + 3.0f);
						const float Slope = FMath::Sqrt(FMath::Square(Hx - GY) + FMath::Square(Hz - GY)) / 3.0f;
						const bool bOuterRidge = (FMath::Abs(LatM) > 64.f) || (Slope > 0.28f);
						if (!bOuterRidge || !Hole.IsClearOfPlayable(WP.X, WP.Y, 12.f)) continue;

						// Sample 4 corners of this 7m voxel cell so the terrace top ALWAYS clears steep slopes with ZERO diagonal clipping!
						const float HalfCell = GridStep * 0.52f;
						float MaxGY = GY;
						for (const float Sx : { -HalfCell, HalfCell })
						for (const float Sz : { -HalfCell, HalfCell })
						{
							const FVector2D CP = WP + Fwd2 * Sx + Right2 * Sz;
							MaxGY = FMath::Max(MaxGY, Hole.HeightAt(CP.X, CP.Y));
						}
						const float Lift = bValley ? 3.0f : 1.4f;
						const float StepY = FMath::CeilToFloat((MaxGY + Lift) / 3.0f) * 3.0f + 0.5f;
						const float ColH = 11.0f;
						const uint32 CellH = (uint32)(FMath::RoundToInt(FwdM) * 37 ^ FMath::RoundToInt(LatM) * 91);
						const FVector TopPos = Hq::ToUnreal(WP.X, StepY, WP.Y);
						const FVector SidePos = Hq::ToUnreal(WP.X, StepY - ColH * 0.5f - 0.55f, WP.Y);
						if ((CellH & 3u) == 0u) TA.Add(FTransform(GridRot, TopPos, FVector(GridStep + 0.1f, GridStep + 0.1f, 1.15f)));
						else TG.Add(FTransform(GridRot, TopPos, FVector(GridStep + 0.1f, GridStep + 0.1f, 1.15f)));
						if (Slope > 0.30f || bValley)
							TS.Add(FTransform(GridRot, SidePos, FVector(GridStep + 0.05f, GridStep + 0.05f, ColH)));
						else
							TD.Add(FTransform(GridRot, SidePos, FVector(GridStep + 0.05f, GridStep + 0.05f, ColH)));
					}
				}
				if (TG.Num() > 0) TerrGrassISM->AddInstances(TG, false, true, false);
				if (TA.Num() > 0) TerrAltISM->AddInstances(TA, false, true, false);
				if (TD.Num() > 0) TerrDirtISM->AddInstances(TD, false, true, false);
				if (TS.Num() > 0) TerrStoneISM->AddInstances(TS, false, true, false);
			}

			// =================================================================
			// 3) VOXEL ROUGH GROUND COVER (Tufts, Wildflowers, Autumn Leaf Piles)
			// =================================================================
			{
				const TCHAR* GroundPropsSummer[] = {
					TEXT("/Game/VoxelMeadow/Meshes/SM_Grass_Tuft_A.SM_Grass_Tuft_A"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Grass_Tuft_B.SM_Grass_Tuft_B"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Lavender.SM_Flowers_Lavender"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Daisy.SM_Flowers_Daisy"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Flowers_Blue.SM_Flowers_Blue"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Mushrooms_Red.SM_Mushrooms_Red"),
				};
				const TCHAR* GroundPropsAutumn[] = {
					TEXT("/Game/VoxelHalloween/Meshes/SM_Leaf_Pile.SM_Leaf_Pile"),
					TEXT("/Game/VoxelHalloween/Meshes/SM_Leaf_Pile_Small.SM_Leaf_Pile_Small"),
					TEXT("/Game/VoxelHalloween/Meshes/SM_Bush_Autumn.SM_Bush_Autumn"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Mushrooms_Red.SM_Mushrooms_Red"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Grass_Tuft_A.SM_Grass_Tuft_A"),
					TEXT("/Game/VoxelHalloween/Meshes/SM_Pumpkin_Small.SM_Pumpkin_Small"),
				};
				FRandomStream GDice(Hole.Number * 733 + 11);
				for (int32 gi = 0; gi < 42; gi++)
				{
					const float Side = (gi % 2 == 0) ? -1.f : 1.f;
					const float FwdM = GDice.FRandRange(10.f, FMath::Min(HoleDistM + 20.f, 210.f));
					const float LatM = GDice.FRandRange(14.f, 44.f);
					FVector2D GP;
					if (!FindSafeSpot(Tee2 + Fwd2 * FwdM + Right2 * (Side * LatM), Side, 3.f, GP)) continue;
					const float GY = Hole.HeightAt(GP.X, GP.Y);
					if (GY < Hole.WaterLevel + 0.3f) continue;
					const TCHAR* MPath = bAutumnVox ? GroundPropsAutumn[gi % 6] : GroundPropsSummer[gi % 6];
					SpawnVoxMesh(MPath, GP, GDice.FRandRange(0.95f, 1.75f), CourseYaw + gi * 37.f, 0.06f, false);
				}
			}

			// =================================================================
			// 3B) LUSH FRAMING VOXEL FORESTS ALONG TEE & FAIRWAY FLANKS!
			// =================================================================
			{
				const TCHAR* SummerTreesK[] = {
					TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_A.SM_Oak_A"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_AppleTree.SM_AppleTree"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_A.SM_Birch_A"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_B.SM_Oak_B"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_B.SM_Birch_B"),
				};
				const TCHAR* SummerTreesV[] = {
					TEXT("/Game/VoxelWinter/Meshes/SM_Pine_L.SM_Pine_L"),
					TEXT("/Game/VoxelWinter/Meshes/SM_Pine_M.SM_Pine_M"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Oak_A.SM_Oak_A"),
					TEXT("/Game/VoxelWinter/Meshes/SM_Pine_L_B.SM_Pine_L_B"),
					TEXT("/Game/VoxelMeadow/Meshes/SM_Birch_A.SM_Birch_A"),
				};
				const TCHAR* AutumnTrees[] = {
					TEXT("/Game/VoxelHalloween/Meshes/SM_Tree_Autumn_Orange.SM_Tree_Autumn_Orange"),
					TEXT("/Game/VoxelHalloween/Meshes/SM_Tree_Autumn_Red.SM_Tree_Autumn_Red"),
					TEXT("/Game/VoxelHalloween/Meshes/SM_Tree_Autumn_Yellow.SM_Tree_Autumn_Yellow"),
					TEXT("/Game/VoxelWinter/Meshes/SM_Pine_L.SM_Pine_L"),
					TEXT("/Game/VoxelHalloween/Meshes/SM_Tree_Autumn_Orange.SM_Tree_Autumn_Orange"),
				};
				FRandomStream TDice(Hole.Number * 1093 + (bValley ? 41 : 7));
				for (int32 ti = 0; ti < 34; ti++)
				{
					const float Side = (ti % 2 == 0) ? -1.f : 1.f;
					const float FwdM = TDice.FRandRange(16.f, FMath::Min(HoleDistM + 65.f, 240.f));
					const float LatM = TDice.FRandRange(22.f, 64.f);
					FVector2D TP;
					if (!FindSafeSpot(Tee2 + Fwd2 * FwdM + Right2 * (Side * LatM), Side, 6.f, TP)) continue;
					const float GY = Hole.HeightAt(TP.X, TP.Y);
					if (GY < Hole.WaterLevel + 0.3f) continue;
					const TCHAR* TPath = bAutumnVox ? AutumnTrees[ti % 5] : (bValley ? SummerTreesV[ti % 5] : SummerTreesK[ti % 5]);
					SpawnVoxMesh(TPath, TP, TDice.FRandRange(10.5f, 16.5f), CourseYaw + ti * 53.f, 0.4f, true, true);
				}
			}

			// =================================================================
			// 4A) BLOCK KINGDOM — LIVING MEDIEVAL VOXEL CIVILIZATION
			// =================================================================
			if (bKingdom)
			{
				// 1) HERO LANDMARK: Monumental Multi-Tower Medieval Voxel Castle framed prominently from Tee 1!
				const float CastSide = (Hole.Number % 2 == 0) ? -1.f : 1.f;
				FVector2D CastP = Tee2 + Fwd2 * (HoleDistM * 0.66f + 42.f) + Right2 * (CastSide * 44.f);
				FVector2D SafeCast;
				if (FindSafeSpot(CastP, CastSide, 22.f, SafeCast)) CastP = SafeCast;
				const float CY = FMath::Max(Hole.HeightAt(CastP.X, CastP.Y), FMath::Max(Hole.Tee.Y, Hole.Pin.Y) + 4.f);
				const FRotator CastRot(0.f, CourseYaw + (CastSide > 0 ? -18.f : 18.f), 0.f);
				const FVector CastOriginU = Hq::ToUnreal(CastP.X, CY, CastP.Y);
				constexpr float CastScale = 1.38f;
				auto PlaceCastleBlock = [&](UMaterialInterface* Mat, const FVector& LocalM, const FVector& SizeM, bool bShadow = true)
				{
					const FVector WorldOff = CastRot.RotateVector(FVector(LocalM.X * 100.f * CastScale, LocalM.Y * 100.f * CastScale, LocalM.Z * 100.f * CastScale));
					AddMatShape(TEXT("Cube"), Mat, CastOriginU + WorldOff, SizeM * CastScale, CastRot, bShadow);
				};

				// Stepped voxel hill promontory under the castle (grounded deeply!)
				PlaceCastleBlock(StoneDark, FVector(0, 0, -9.f),  FVector(46.f, 54.f, 16.f));
				PlaceCastleBlock(GrassVox,  FVector(0, 0, -0.5f), FVector(48.f, 56.f, 2.0f));
				// Outer curtain wall + battlements (merlons)
				PlaceCastleBlock(StoneVox,  FVector(0, 0, 5.5f),  FVector(36.f, 44.f, 11.f));
				PlaceCastleBlock(StoneDark, FVector(0, 0, 11.5f), FVector(37.5f, 45.5f, 1.8f));
				for (int32 m = -18; m <= 18; m += 6)
				{
					PlaceCastleBlock(StoneVox, FVector(-18.2f, (float)m, 13.5f), FVector(2.0f, 2.6f, 2.4f));
					PlaceCastleBlock(StoneVox, FVector( 18.2f, (float)m, 13.5f), FVector(2.0f, 2.6f, 2.4f));
				}
				// Grand Gatehouse facing the tee (-X in local space) with dark oak portcullis & warm lanterns
				PlaceCastleBlock(StoneDark,   FVector(-19.5f, 0, 7.5f),   FVector(6.f, 14.f, 15.f));
				PlaceCastleBlock(DarkWood,    FVector(-22.2f, 0, 4.5f),   FVector(1.2f, 7.5f, 9.0f));
				PlaceCastleBlock(GoldVox,     FVector(-22.4f, 0, 9.8f),   FVector(1.4f, 8.6f, 1.4f));
				PlaceCastleBlock(GlowLantern, FVector(-22.6f, -5.2f, 7.5f), FVector(1.2f, 1.2f, 1.6f), false);
				PlaceCastleBlock(GlowLantern, FVector(-22.6f,  5.2f, 7.5f), FVector(1.2f, 1.2f, 1.6f), false);
				// Towering Central Royal Keep + stepped slate roof + glowing royal windows
				PlaceCastleBlock(StoneVox,    FVector(3.f, 0, 19.f),      FVector(20.f, 24.f, 22.f));
				PlaceCastleBlock(SlateRoof,   FVector(3.f, 0, 32.f),      FVector(22.f, 26.f, 4.5f));
				PlaceCastleBlock(SlateRoof,   FVector(3.f, 0, 36.f),      FVector(16.f, 20.f, 4.0f));
				PlaceCastleBlock(SlateRoof,   FVector(3.f, 0, 39.5f),     FVector(10.f, 13.f, 3.5f));
				PlaceCastleBlock(GoldVox,     FVector(3.f, 0, 42.5f),     FVector(3.f, 3.f, 4.0f));
				PlaceCastleBlock(BannerRed,   FVector(3.f, 2.5f, 43.2f),  FVector(0.8f, 4.5f, 2.2f));
				for (const float Wy : { -6.f, 0.f, 6.f })
					PlaceCastleBlock(GlowLantern, FVector(-7.2f, Wy, 21.f), FVector(0.8f, 2.2f, 4.0f), false);
				// 4 Corner Battlement Towers with pointed voxel roofs & crimson/azure banners!
				const float Tx[2] = { -17.5f, 17.5f };
				const float Ty[2] = { -21.5f, 21.5f };
				for (int32 ti = 0; ti < 2; ti++)
				for (int32 tj = 0; tj < 2; tj++)
				{
					const float Xc = Tx[ti], Yc = Ty[tj];
					PlaceCastleBlock(StoneVox,  FVector(Xc, Yc, 15.f),  FVector(8.5f, 8.5f, 30.f));
					PlaceCastleBlock(StoneDark, FVector(Xc, Yc, 30.5f), FVector(9.8f, 9.8f, 2.2f));
					PlaceCastleBlock(SlateRoof, FVector(Xc, Yc, 33.5f), FVector(8.8f, 8.8f, 4.0f));
					PlaceCastleBlock(SlateRoof, FVector(Xc, Yc, 37.0f), FVector(5.5f, 5.5f, 3.5f));
					PlaceCastleBlock(GoldVox,   FVector(Xc, Yc, 39.8f), FVector(2.2f, 2.2f, 2.8f));
					UMaterialInterface* BanM = ((ti + tj) % 2 == 0) ? BannerRed : BannerBlu;
					PlaceCastleBlock(BanM, FVector(Xc - 4.5f, Yc, 22.f), FVector(0.6f, 2.6f, 7.5f));
					PlaceCastleBlock(GlowLantern, FVector(Xc - 4.4f, Yc, 27.5f), FVector(0.7f, 1.8f, 2.2f), false);
				}

				// 2) Living Voxel Village framing both flanks (cabins, windmill, watchtower, market, well, fences, pets!)
				FVector2D V0, V1, V2, V3, V4;
				if (FindSafeSpot(Tee2 + Fwd2 * 52.f + Right2 * (-CastSide * 30.f), -CastSide, 12.f, V0))
				{
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Cabin_A.SM_Cabin_A"), V0, 10.5f, CourseYaw + (CastSide > 0 ? 45.f : -135.f), 0.35f, true);
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Well.SM_Well"), V0 + Right2 * (CastSide * 7.5f), 3.6f, CourseYaw, 0.15f, true);
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_LanternPost.SM_LanternPost"), V0 + Fwd2 * -6.5f + Right2 * (CastSide * 5.f), 4.2f, CourseYaw, 0.1f, true);
				}
				if (FindSafeSpot(Tee2 + Fwd2 * 64.f + Right2 * (-CastSide * 26.f), -CastSide, 10.f, V1))
				{
					SpawnVoxMesh(TEXT("/Game/Fab/Voxel/Windmill/low_poly_windmill/StaticMeshes/low_poly_windmill.low_poly_windmill"), V1, 18.5f, CourseYaw + (CastSide > 0 ? -125.f : 55.f), 0.45f, true);
					SpawnVoxMesh(TEXT("/Game/VoxelMeadow/Meshes/SM_HayBale_Round.SM_HayBale_Round"), V1 - Right2 * (CastSide * 7.f), 2.1f, CourseYaw + 20.f, 0.1f, true);
				}
				if (FindSafeSpot(Tee2 + Fwd2 * 108.f + Right2 * (-CastSide * 36.f), -CastSide, 12.f, V2))
				{
					SpawnVoxMesh(TEXT("/Game/VoxelHalloween/Meshes/SM_Farmhouse.SM_Farmhouse"), V2, 11.5f, CourseYaw + (CastSide > 0 ? 60.f : -120.f), 0.35f, true);
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_MarketStall.SM_MarketStall"), V2 + Fwd2 * -9.f + Right2 * (CastSide * 4.f), 4.2f, CourseYaw + 90.f, 0.12f, true);
				}
				if (FindSafeSpot(Tee2 + Fwd2 * 138.f + Right2 * (CastSide * 38.f), CastSide, 10.f, V3))
				{
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Watchtower.SM_Watchtower"), V3, 16.0f, CourseYaw + 30.f, 0.4f, true);
				}
				if (FindSafeSpot(Tee2 + Fwd2 * 36.f + Right2 * (CastSide * 24.f), CastSide, 6.f, V4))
				{
					SpawnVoxMesh(TEXT("/Game/VoxelMeadow/Meshes/SM_Picnic.SM_Picnic"), V4, 1.9f, CourseYaw - 15.f, 0.08f, true);
					SpawnVoxMesh(TEXT("/Game/VoxelMeadow/Meshes/SM_Wheelbarrow.SM_Wheelbarrow"), V4 + Fwd2 * 3.5f, 1.4f, CourseYaw + 35.f, 0.06f, true);
					SpawnVoxSkel(
						TEXT("/Game/Fab/Voxel/Pets/Bunny/Bunny/SkeletalMeshes/Bunny.Bunny"),
						TEXT("/Game/Fab/Voxel/Pets/Bunny/Bunny/SkeletalMeshes/BunnyJump.BunnyJump"),
						V4 - Right2 * (CastSide * 3.5f), 1.4f, CourseYaw + 50.f);
					SpawnVoxSkel(
						TEXT("/Game/Fab/Voxel/Pets/Chick/Chick/SkeletalMeshes/Chick.Chick"),
						TEXT("/Game/Fab/Voxel/Pets/Chick/Chick/SkeletalMeshes/ChickJump.ChickJump"),
						V4 - Right2 * (CastSide * 5.2f) + Fwd2 * 2.f, 1.15f, CourseYaw - 40.f);
				}
				// Wooden village fences along tee flanks
				for (int32 f = 0; f < 8; f++)
				{
					const float Side = (f < 4) ? -1.f : 1.f;
					FVector2D FP;
					if (FindSafeSpot(Tee2 + Fwd2 * (18.f + (f % 4) * 8.5f) + Right2 * (Side * 19.f), Side, 3.f, FP))
						SpawnVoxMesh(TEXT("/Game/VoxelMeadow/Meshes/SM_Mod_Fence_Wood.SM_Mod_Fence_Wood"), FP, 1.85f, CourseYaw + 90.f, 0.10f, true);
				}
				// Autumn Harvest Kingdom accents (pumpkins, lanterns, hay wagon, corn shocks!)
				if (bAutumnVox)
				{
					const TCHAR* HarvestProps[] = {
						TEXT("/Game/VoxelHalloween/Meshes/SM_Jack_O_Lantern_Giant.SM_Jack_O_Lantern_Giant"),
						TEXT("/Game/VoxelHalloween/Meshes/SM_Pumpkin_Cart.SM_Pumpkin_Cart"),
						TEXT("/Game/VoxelHalloween/Meshes/SM_Pumpkin_Stack.SM_Pumpkin_Stack"),
						TEXT("/Game/VoxelHalloween/Meshes/SM_Corn_Shock.SM_Corn_Shock"),
						TEXT("/Game/VoxelHalloween/Meshes/SM_Hay_Wagon.SM_Hay_Wagon"),
						TEXT("/Game/VoxelHalloween/Meshes/SM_Lantern_Hook_Post.SM_Lantern_Hook_Post"),
					};
					for (int32 hi = 0; hi < 12; hi++)
					{
						const float Side = (hi % 2 == 0) ? -1.f : 1.f;
						FVector2D HP;
						if (FindSafeSpot(Tee2 + Fwd2 * (20.f + hi * 11.f) + Right2 * (Side * (18.f + (hi % 3) * 5.f)), Side, 4.f, HP))
							SpawnVoxMesh(HarvestProps[hi % 6], HP, (hi % 6 == 5) ? 4.4f : 2.6f, CourseYaw + hi * 35.f, 0.08f, true);
					}
				}
			}
			// =================================================================
			// 4B) BLOCK VALLEY — VAST UNEXPLORED VOXEL WILDERNESS
			//     ZERO castles, ZERO villages! Towering stepped canyon cliffs,
			//     monumental natural stone arch, glowing crystal cave, cascading
			//     multi-tier voxel waterfalls, and rustic explorer camp!
			// =================================================================
			else if (bValley)
			{
				// 1) Multi-Stepped Voxel Canyon Cliff Strata framing BOTH left and right flanks!
				const TCHAR* CanyonCliffs[] = {
					bAutumnVox ? TEXT("/Game/VoxelHalloween/Meshes/SM_Cliff_Spooky_A.SM_Cliff_Spooky_A") : TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_A_Snow.SM_Cliff_A_Snow"),
					bAutumnVox ? TEXT("/Game/VoxelHalloween/Meshes/SM_Cliff_Spooky_B.SM_Cliff_Spooky_B") : TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_B_Snow.SM_Cliff_B_Snow"),
					TEXT("/Game/VoxelHalloween/Meshes/SM_Boulder_Mossy.SM_Boulder_Mossy"),
					TEXT("/Game/VoxelWinter/Meshes/SM_Rock_L.SM_Rock_L"),
				};
				if (VoxCube)
				{
					UInstancedStaticMeshComponent* CanStoneISM = MakeVoxISM(StoneVox, true);
					UInstancedStaticMeshComponent* CanDarkISM  = MakeVoxISM(StoneDark, true);
					UInstancedStaticMeshComponent* CanTopISM   = MakeVoxISM(GrassVox, true);
					TArray<FTransform> CS, CD, CT;
					const FRotator CanRot(0.f, CourseYaw, 0.f);
					for (int32 ci = 0; ci < 14; ci++)
					{
						const float Side = (ci % 2 == 0) ? -1.f : 1.f;
						const float FwdM = 44.f + (ci / 2) * 32.f;
						const float LatM = 52.f + (ci % 3) * 14.f;
						FVector2D CP;
						if (!FindSafeSpot(Tee2 + Fwd2 * FwdM + Right2 * (Side * LatM), Side, 16.f, CP)) continue;
						const float GY = Hole.HeightAt(CP.X, CP.Y);
						const float BaseH = 20.f + (ci % 4) * 8.f;
						// 5 crisp horizontal stepped canyon strata (tapered, natural geological terraces!)
						CD.Add(FTransform(CanRot, Hq::ToUnreal(CP.X, GY + BaseH * 0.14f - 3.f, CP.Y), FVector(28.f, 22.f, BaseH * 0.34f + 6.f)));
						CS.Add(FTransform(CanRot, Hq::ToUnreal(CP.X + Right2.X * (Side * 3.5f), GY + BaseH * 0.40f, CP.Y + Right2.Y * (Side * 3.5f)), FVector(22.f, 18.f, BaseH * 0.24f)));
						CD.Add(FTransform(CanRot, Hq::ToUnreal(CP.X + Right2.X * (Side * 6.5f), GY + BaseH * 0.62f, CP.Y + Right2.Y * (Side * 6.5f)), FVector(17.f, 14.f, BaseH * 0.22f)));
						CS.Add(FTransform(CanRot, Hq::ToUnreal(CP.X + Right2.X * (Side * 9.0f), GY + BaseH * 0.82f, CP.Y + Right2.Y * (Side * 9.0f)), FVector(13.f, 11.f, BaseH * 0.20f)));
						CT.Add(FTransform(CanRot, Hq::ToUnreal(CP.X + Right2.X * (Side * 9.0f), GY + BaseH * 0.94f, CP.Y + Right2.Y * (Side * 9.0f)), FVector(13.5f, 11.5f, 2.0f)));
						CT.Add(FTransform(CanRot, Hq::ToUnreal(CP.X + Right2.X * (Side * 1.0f), GY + BaseH * 0.31f, CP.Y + Right2.Y * (Side * 1.0f)), FVector(26.f, 6.f, 1.6f)));
						SpawnVoxMesh(CanyonCliffs[ci % 4], CP - Right2 * (Side * 9.f), 7.5f + (ci % 3) * 2.5f, CourseYaw + ci * 45.f, 0.5f, true);
					}
					CanStoneISM->AddInstances(CS, false, true, false);
					CanDarkISM->AddInstances(CD, false, true, false);
					CanTopISM->AddInstances(CT, false, true, false);
				}

				// 2) HERO LANDMARK: Monumental Natural Stepped Voxel Stone Arch spanning high over the valley vista!
				{
					const FVector2D ArchCenter = Tee2 + Fwd2 * (HoleDistM * 0.62f + 38.f);
					const float AY = FMath::Max(Hole.Tee.Y, Hole.Pin.Y);
					const FRotator ArchRot(0.f, CourseYaw, 0.f);
					const float HalfSpan = 34.f; // 68m clear span — completely clear of fairway!
					const float ArchH = 36.f;
					for (const float Sgn : { -1.f, 1.f })
					{
						const FVector2D PillarP = ArchCenter + Right2 * (Sgn * HalfSpan);
						const float PY = Hole.HeightAt(PillarP.X, PillarP.Y);
						AddMatShape(TEXT("Cube"), StoneDark, Hq::ToUnreal(PillarP.X, PY + ArchH * 0.35f - 6.f, PillarP.Y), FVector(14.f, 16.f, ArchH * 0.75f + 12.f), ArchRot);
						AddMatShape(TEXT("Cube"), StoneVox,  Hq::ToUnreal(PillarP.X - Right2.X * (Sgn * 4.f), AY + ArchH * 0.76f, PillarP.Y - Right2.Y * (Sgn * 4.f)), FVector(12.f, 14.f, 10.f), ArchRot);
						AddMatShape(TEXT("Cube"), StoneVox,  Hq::ToUnreal(PillarP.X - Right2.X * (Sgn * 12.f), AY + ArchH * 0.90f, PillarP.Y - Right2.Y * (Sgn * 12.f)), FVector(11.f, 14.f, 8.f), ArchRot);
					}
					// Stepped keystone span + lush mossy voxel grass cap high overhead
					AddMatShape(TEXT("Cube"), StoneVox,  Hq::ToUnreal(ArchCenter.X, AY + ArchH, ArchCenter.Y), FVector(11.f, 38.f, 7.5f), ArchRot);
					AddMatShape(TEXT("Cube"), GrassVox,  Hq::ToUnreal(ArchCenter.X, AY + ArchH + 4.2f, ArchCenter.Y), FVector(11.5f, 40.f, 2.0f), ArchRot);
					AddMatShape(TEXT("Cube"), GrassAltVox, Hq::ToUnreal(ArchCenter.X + Right2.X * 14.f, AY + ArchH + 2.5f, ArchCenter.Y + Right2.Y * 14.f), FVector(11.5f, 16.f, 2.0f), ArchRot);
					AddMatShape(TEXT("Cube"), GrassAltVox, Hq::ToUnreal(ArchCenter.X - Right2.X * 14.f, AY + ArchH + 2.5f, ArchCenter.Y - Right2.Y * 14.f), FVector(11.5f, 16.f, 2.0f), ArchRot);
				}

				// 3) HERO LANDMARK: Glowing Crystal Cave Entrance carved into the canyon wall!
				{
					const float CaveSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
					FVector2D CaveP;
					if (FindSafeSpot(Tee2 + Fwd2 * 58.f + Right2 * (CaveSide * 26.f), CaveSide, 10.f, CaveP))
					{
						const float GY = Hole.HeightAt(CaveP.X, CaveP.Y);
						const FRotator CaveRot(0.f, CourseYaw + (CaveSide > 0 ? -70.f : 70.f), 0.f);
						// Stepped stone cave arch + deep dark cave mouth
						AddMatShape(TEXT("Cube"), StoneDark, Hq::ToUnreal(CaveP.X, GY + 6.5f, CaveP.Y), FVector(12.f, 16.f, 15.f), CaveRot);
						AddMatShape(TEXT("Cube"), GrassVox,  Hq::ToUnreal(CaveP.X, GY + 14.5f, CaveP.Y), FVector(12.5f, 16.5f, 2.0f), CaveRot);
						AddMatShape(TEXT("Cube"), CaveDark,  Hq::ToUnreal(CaveP.X - Right2.X * (CaveSide * 4.2f), GY + 4.0f, CaveP.Y - Right2.Y * (CaveSide * 4.2f)), FVector(5.f, 8.f, 8.5f), CaveRot, false);
						// Glowing voxel crystal formations framing the cave!
						SpawnVoxMesh(TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal"), CaveP - Right2 * (CaveSide * 6.5f) + Fwd2 * -4.f, 6.8f, CourseYaw + 20.f, 0.2f, false);
						SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_IceCrystal_Cyan.SM_IceCrystal_Cyan"), CaveP - Right2 * (CaveSide * 7.5f) + Fwd2 * 4.5f, 6.2f, CourseYaw - 15.f, 0.2f, false);
						SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_IceCrystal_Violet.SM_IceCrystal_Violet"), CaveP - Right2 * (CaveSide * 6.f) + Fwd2 * 7.f, 5.4f, CourseYaw + 45.f, 0.2f, false);
						SpawnVoxMesh(TEXT("/Game/VoxelHalloween/Meshes/SM_Mushroom_Glow_Cluster.SM_Mushroom_Glow_Cluster"), CaveP - Right2 * (CaveSide * 8.5f), 2.4f, CourseYaw, 0.1f, false);
						// Emissive voxel crystal pillars glowing from inside the cave mouth
						AddMatShape(TEXT("Cube"), GlowCyan, Hq::ToUnreal(CaveP.X - Right2.X * (CaveSide * 3.5f), GY + 3.2f, CaveP.Y - Right2.Y * (CaveSide * 3.5f)), FVector(1.2f, 1.2f, 4.5f), CaveRot, false);
						AddMatShape(TEXT("Cube"), GlowViol, Hq::ToUnreal(CaveP.X - Right2.X * (CaveSide * 3.5f) + Fwd2.X * 2.2f, GY + 2.4f, CaveP.Y - Right2.Y * (CaveSide * 3.5f) + Fwd2.Y * 2.2f), FVector(1.0f, 1.0f, 3.4f), CaveRot, false);
					}
				}

				// 4) HERO LANDMARK: Multi-Tier Cascading 3D Voxel Waterfalls + Turquoise Pool!
				for (int32 wf = 0; wf < 2; wf++)
				{
					const float WfSide = (wf == 0) ? ((Hole.Number % 2 == 0) ? -1.f : 1.f) : ((Hole.Number % 2 == 0) ? 1.f : -1.f);
					FVector2D WfP;
					if (!FindSafeSpot(Tee2 + Fwd2 * (76.f + wf * 48.f) + Right2 * (WfSide * 28.f), WfSide, 12.f, WfP)) continue;
					const float GY = Hole.HeightAt(WfP.X, WfP.Y);
					const FRotator WfRot(0.f, CourseYaw, 0.f);
					// Natural 3-tier stepped rock cliff pyramid backing the cascading voxel waterfall!
					AddMatShape(TEXT("Cube"), StoneDark, Hq::ToUnreal(WfP.X + Right2.X * (WfSide * 6.f), GY + 5.5f,  WfP.Y + Right2.Y * (WfSide * 6.f)), FVector(24.f, 16.f, 13.f), WfRot);
					AddMatShape(TEXT("Cube"), StoneVox,  Hq::ToUnreal(WfP.X + Right2.X * (WfSide * 7.f), GY + 15.5f, WfP.Y + Right2.Y * (WfSide * 7.f)), FVector(18.f, 13.f, 10.f), WfRot);
					AddMatShape(TEXT("Cube"), StoneDark, Hq::ToUnreal(WfP.X + Right2.X * (WfSide * 8.f), GY + 23.5f, WfP.Y + Right2.Y * (WfSide * 8.f)), FVector(13.f, 10.f, 8.f),  WfRot);
					AddMatShape(TEXT("Cube"), GrassVox,  Hq::ToUnreal(WfP.X + Right2.X * (WfSide * 8.f), GY + 28.0f, WfP.Y + Right2.Y * (WfSide * 8.f)), FVector(13.5f, 10.5f, 1.8f), WfRot);
					AddMatShape(TEXT("Cube"), GrassAltVox, Hq::ToUnreal(WfP.X + Right2.X * (WfSide * 5.f) + Fwd2.X * 9.f, GY + 12.5f, WfP.Y + Right2.Y * (WfSide * 5.f) + Fwd2.Y * 9.f), FVector(7.f, 12.f, 1.6f), WfRot);
					// 3 cascading turquoise voxel water tiers + white cubic foam splash blocks!
					AddMatShape(TEXT("Cube"), WaterVox, Hq::ToUnreal(WfP.X - Right2.X * (WfSide * 1.2f), GY + 21.f, WfP.Y - Right2.Y * (WfSide * 1.2f)), FVector(5.5f, 2.2f, 13.f), WfRot, false);
					AddMatShape(TEXT("Cube"), FoamVox,  Hq::ToUnreal(WfP.X - Right2.X * (WfSide * 2.2f), GY + 14.2f, WfP.Y - Right2.Y * (WfSide * 2.2f)), FVector(6.5f, 2.8f, 2.0f), WfRot, false);
					AddMatShape(TEXT("Cube"), WaterVox, Hq::ToUnreal(WfP.X - Right2.X * (WfSide * 3.0f), GY + 7.5f,  WfP.Y - Right2.Y * (WfSide * 3.0f)), FVector(7.0f, 2.4f, 14.f), WfRot, false);
					// Turquoise voxel splash pool + foam blocks at the base
					AddMatShape(TEXT("Cube"), WaterVox, Hq::ToUnreal(WfP.X - Right2.X * (WfSide * 6.5f), GY + 0.5f,  WfP.Y - Right2.Y * (WfSide * 6.5f)), FVector(14.f, 11.f, 1.4f), WfRot, false);
					AddMatShape(TEXT("Cube"), FoamVox,  Hq::ToUnreal(WfP.X - Right2.X * (WfSide * 4.2f), GY + 1.3f,  WfP.Y - Right2.Y * (WfSide * 4.2f)), FVector(8.5f, 3.2f, 1.8f), WfRot, false);
				}

				// 5) Rustic Voxel Explorer Camp & Hanging Bridge accent
				FVector2D CampP;
				if (FindSafeSpot(Tee2 + Fwd2 * 40.f + Right2 * (-24.f), -1.f, 8.f, CampP))
				{
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Tent_Green.SM_Tent_Green"), CampP, 4.2f, CourseYaw + 40.f, 0.12f, true);
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Campfire.SM_Campfire"), CampP + Right2 * 4.5f, 1.2f, CourseYaw, 0.05f, false);
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Campfire_Flames.SM_Campfire_Flames"), CampP + Right2 * 4.5f, 1.6f, CourseYaw, 0.05f, false);
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_CrateStack.SM_CrateStack"), CampP - Fwd2 * 4.f, 2.4f, CourseYaw - 20.f, 0.08f, true);
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Mod_Bridge.SM_Mod_Bridge"), CampP + Fwd2 * 14.f + Right2 * 2.f, 3.4f, CourseYaw + 90.f, 0.15f, true);
				}
			}
			// =================================================================
			// 4C) ALL OTHER COURSES PLAYED IN BLOCK STYLE (Hole.bBlock)
			// =================================================================
			else if (!Hole.IsStylizedGolf())
			{
				FVector2D BP0, BP1;
				if (FindSafeSpot(Tee2 + Fwd2 * 64.f + Right2 * -32.f, -1.f, 10.f, BP0))
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Cabin_A.SM_Cabin_A"), BP0, 10.0f, CourseYaw + 45.f, 0.3f, true);
				if (FindSafeSpot(Tee2 + Fwd2 * 112.f + Right2 * 34.f, 1.f, 10.f, BP1))
					SpawnVoxMesh(TEXT("/Game/VoxelWinter/Meshes/SM_Watchtower.SM_Watchtower"), BP1, 15.5f, CourseYaw - 35.f, 0.35f, true);
			}
		}
		// =====================================================================
		// SHARED HELPERS FOR REALISTIC MAGICAL THEMED WORLDS (SWI-147)
		// =====================================================================
		auto MinGround9 = [&](float X, float Z, float RadiusM) -> float
		{
			float MinY = Hole.HeightAt(X, Z);
			for (int32 Pi = 0; Pi < 8; Pi++)
			{
				const float Ang = (float)Pi * (PI * 0.25f);
				MinY = FMath::Min(MinY, Hole.HeightAt(X + FMath::Cos(Ang) * RadiusM, Z + FMath::Sin(Ang) * RadiusM));
			}
			return MinY;
		};

		auto SpawnStaticAsset = [&](const TCHAR* MeshPath, const FVector& WorldLoc, const FRotator& Rot, const FVector& Scale, bool bShadow = true) -> UStaticMeshComponent*
		{
			UStaticMesh* SM = LoadObject<UStaticMesh>(nullptr, MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
			if (!SM) return nullptr;
			UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(this);
			Comp->SetupAttachment(RootComponent);
			Comp->SetMobility(EComponentMobility::Static);
			Comp->SetStaticMesh(SM);
			Comp->SetWorldLocationAndRotation(WorldLoc, Rot);
			Comp->SetWorldScale3D(Scale);
			Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Comp->SetCastShadow(bShadow);
			Comp->bAffectDistanceFieldLighting = false;
			Comp->bReceivesDecals = false;
			Comp->SetCanEverAffectNavigation(false);
			Comp->RegisterComponent();
			HoleParts.Add(Comp);
			return Comp;
		};

		auto SpawnSkinnedGrove = [&](const FString& Species, const TArray<FTransform>& Transforms, bool bUseAutumn, bool bShadow) -> void
		{
			if (Transforms.Num() == 0) return;
			const TArray<USkeletalMesh*> Meshes = FindLocalMegaplantAssemblies(Species);
			if (Meshes.Num() == 0) return;
			const int32 Buckets = (Species == TEXT("maple") || Species == TEXT("sapling")) ? 10 : FMath::Min(Meshes.Num() * 2, 4);
			TArray<TArray<FTransform>> BucketXforms;
			BucketXforms.SetNum(Buckets);
			for (int32 i = 0; i < Transforms.Num(); i++)
			{
				const int32 B = i % Buckets;
				USkeletalMesh* SM = Meshes[B % Meshes.Num()];
				const FBox Box = SM->GetImportedBounds().GetBox();
				const double MeshH = FMath::Max(1.0, (double)(Box.Max.Z - Box.Min.Z));
				const double TargetH = Transforms[i].GetScale3D().Z;
				const double WideMult = Transforms[i].GetScale3D().X;
				const double Sc = TargetH * 100.0 / MeshH;
				FVector Loc = Transforms[i].GetLocation();
				Loc.Z += -Box.Min.Z * Sc;
				const FVector FinalScale(Sc * WideMult, Sc * WideMult, Sc);
				// Imported size and live bounds can differ substantially on wind-enabled plants.
				const FVector Extent = SM->GetBounds().BoxExtent * FinalScale.GetAbs();
				if (((Hole.Season.Active || Hole.IsStylizedGolf()) && Extent.Z >= 125.) || (Hole.IsReferenceStand() && (Species == TEXT("maple") || Species == TEXT("sapling") ||
					Species == TEXT("rowan") || Species == TEXT("birch") || Species == TEXT("oak"))))
				{
					// The grove anchor is safe, but an offset sapling or a wide
					// mature crown can still encroach on the green's apron.
					const float Margin = FMath::Max(10.f, float(FMath::Max(Extent.X, Extent.Y) / 100.0) + 6.f);
					if (!Hole.IsClearOfPlayable(Loc.Y / 100.0, -Loc.X / 100.0, Margin)) continue;
				}
				BucketXforms[B].Add(FTransform(Transforms[i].GetRotation(), Loc, FinalScale));
			}
			for (int32 B = 0; B < Buckets; B++)
			{
				if (BucketXforms[B].Num() == 0) continue;
				USkeletalMesh* SM = Meshes[B % Meshes.Num()];
				UInstancedSkinnedMeshComponent* C = AddSkinnedPlants(SM, 0.f, 950.f);
				C->SetCastShadow(bShadow);
				ApplyMegaplantSeasonTint(C, SM, Species, B, bUseAutumn, Hole.IsReferenceStand());
				TArray<int32> Anims;
				Anims.Init(0, BucketXforms[B].Num());
				C->AddInstances(BucketXforms[B], Anims, false, false);
				C->MarkRenderStateDirty();
			}
		};

		// =====================================================================
		// B. CANDY LAND — Blommande Körsbärs- & Pastellträdgård (ZERO plastic primitives!)
		// =====================================================================
		if (Hole.Course == TEXT("candy-land"))
		{
			TArray<FTransform> SakuraGroves, RoseMeadows, LavenderDrifts;

			// 1) Lush foreground & flank Yoshino Cherry blossom groves + rose/lavender meadows
			for (int32 i = 0; i < 24; i++)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const float FwdFrac = 0.06f + (i / 24.f) * 0.96f;
				const float LatM = 21.f + ((i * 11 + Seed) % 24);
				FVector2D P;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * FwdFrac) + Right2 * (Side * LatM), Side, 18.0f, P)) continue;
				const float GY = Hole.HeightAt(P.X, P.Y);
				if (GY < Hole.WaterLevel + 0.3f) continue;
				const float TreeH = 16.f + ((i * 7 + Hole.Number) % 12);
				SakuraGroves.Add(FTransform(FRotator(0.f, (float)((i * 53 + Seed) % 360), 0.f), Hq::ToUnreal(P.X, GY - 0.8f, P.Y), FVector(1.32, 1.32, TreeH)));

				for (int32 f = 0; f < 5; f++)
				{
					const float Ang = f * 1.256f + i * 0.7f;
					const float Dist = 2.8f + (f % 3) * 2.4f;
					const float FX = P.X + FMath::Cos(Ang) * Dist;
					const float FZ = P.Y + FMath::Sin(Ang) * Dist;
					if (!IsSafeSpot(FX, FZ, 2.5f)) continue;
					const float FY = Hole.HeightAt(FX, FZ);
					if (FY < Hole.WaterLevel + 0.15f) continue;
					const float FH = 1.6f + (f % 3) * 0.55f;
					FTransform XF(FRotator(0.f, (float)((i * 37 + f * 71) % 360), 0.f), Hq::ToUnreal(FX, FY - 0.12f, FZ), FVector(1.35, 1.35, FH));
					if ((i + f) % 2 == 0) RoseMeadows.Add(XF);
					else LavenderDrifts.Add(XF);
				}
			}

			// 2) Vibrant wildflower ribbons flanking the tee view & green approach
			for (int32 r = 0; r < 22; r++)
			{
				const float Side = (r % 2 == 0) ? -1.f : 1.f;
				const float FwdM = 18.f + (r / 22.f) * (HoleDistM * 0.88f);
				FVector2D RP;
				if (!FindSafeSpot(Tee2 + Fwd2 * FwdM + Right2 * (Side * (14.f + (r % 4) * 3.5f)), Side, 3.0f, RP)) continue;
				const float GY = Hole.HeightAt(RP.X, RP.Y);
				if (GY < Hole.WaterLevel + 0.15f) continue;
				FTransform XF(FRotator(0.f, (float)((r * 61 + Seed) % 360), 0.f), Hq::ToUnreal(RP.X, GY - 0.10f, RP.Y), FVector(1.45, 1.45, 1.5f + (r % 3) * 0.45f));
				if (r % 3 == 0) LavenderDrifts.Add(XF);
				else RoseMeadows.Add(XF);
			}

			SpawnSkinnedGrove(TEXT("yoshino_cherry"), SakuraGroves, false, false);
			SpawnSkinnedGrove(TEXT("beach_rose"), RoseMeadows, false, false);
			SpawnSkinnedGrove(TEXT("lavender"), LavenderDrifts, false, false);

			// 3) Graceful Quixel Japanese Arched Wooden & Stone Bridges framing scenic crossings
			if (!Hole.Bridge.bValid)
			{
				const float BrSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
				FVector2D BrXZ;
				if (FindSafeSpot(Tee2 + Fwd2 * FMath::Clamp(HoleDistM * 0.42f, 55.f, 130.f) + Right2 * (BrSide * 26.f), BrSide, 10.f, BrXZ))
				{
					const float BrY = FMath::Max(Hole.WaterLevel + 0.40f, Hole.HeightAt(BrXZ.X, BrXZ.Y));
					SpawnFabBridge(Hq::ToUnreal(BrXZ.X, BrY, BrXZ.Y), CourseYaw + (BrSide > 0.f ? -35.f : 35.f), 13.f, 3.6f, false);
				}
			}

			// 4) Mossy Granite Garden Boulders tucked along outer banks
			const TCHAR* GardenRocks[2] = {
				TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"),
				TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"),
			};
			for (int32 rk = 0; rk < 5; rk++)
			{
				const float Side = (rk % 2 == 0) ? -1.f : 1.f;
				FVector2D RP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * (0.20f + rk * 0.17f)) + Right2 * (Side * 30.f), Side, 9.f, RP)) continue;
				const float MinY = MinGround9(RP.X, RP.Y, 5.f);
				if (MinY < Hole.WaterLevel - 0.5f) continue;
				const float Sc = 1.6f + (rk % 3) * 0.45f;
				// Removed grey boulder half-hiding Candy Land castle
			}

			// 5) Distant Grounded Fairytale Palace crowning the sakura valley horizon (9-point grounded, ZERO floating!)
			{
				const float CastleAlong = HoleDistM + 115.f + (Hole.Number % 3) * 18.f;
				const float CastleSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
				const FVector2D CastleXZ = Tee2 + Fwd2 * CastleAlong + Right2 * (CastleSide * 44.f);
				// Bright sunlit fairytale palace turrets (replaces dark-tree photogrammetry Schwerin_Castle behind green!)
				const float BaseY = FMath::Max(Hole.WaterLevel + 1.2f, MinGround9(CastleXZ.X, CastleXZ.Y, 18.f)) - 2.0f;
				UMaterialInterface* BasicMatC = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
				auto MakePalMat = [&](const FColor& Col) -> UMaterialInterface* {
					if (!BasicMatC) return nullptr;
					UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(BasicMatC, this);
					M->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(Col));
					return M;
				};
				UMaterialInterface* WallM = MakePalMat(FColor(246, 236, 222));
				UMaterialInterface* RoofM = MakePalMat(FColor(238, 128, 172));
				UMaterialInterface* GoldM = MakePalMat(FColor(248, 206, 88));
				const float Offs[5][4] = {
					{  0.f,   0.f, 18.f, 44.f },
					{-16.f,  -4.f, 11.f, 32.f },
					{ 16.f,  -4.f, 11.f, 32.f },
					{ -8.f,   8.f, 10.f, 36.f },
					{  8.f,   8.f, 10.f, 36.f },
				};
				const TCHAR* TowerMesh = TEXT("/Game/Fab/Castles/Medieval_Tower/SM_F16_Tower_Round_r400/StaticMeshes/SM_F16_Tower_Round_r400.SM_F16_Tower_Round_r400");
				const TCHAR* RoofMesh  = TEXT("/Game/Fab/Castles/Medieval_Tower_Roof/SM_F16_Roof_Cone_Slate_r470/StaticMeshes/SM_F16_Roof_Cone_Slate_r470.SM_F16_Roof_Cone_Slate_r470");
				const TCHAR* WallMesh  = TEXT("/Game/Fab/Castles/Medieval_Wall_10m/SM_F16_Curtain_Wall_10m/StaticMeshes/SM_F16_Curtain_Wall_10m.SM_F16_Curtain_Wall_10m");
				for (int32 ti = 0; ti < 5; ++ti)
				{
					const FVector2D TP = CastleXZ + Right2 * Offs[ti][0] + Fwd2 * Offs[ti][1];
					const float Sc = Offs[ti][3] / 18.f;
					SpawnStaticAsset(TowerMesh, Hq::ToUnreal(TP.X, BaseY, TP.Y), FRotator(0.f, CourseYaw + ti * 35.f, 0.f), FVector(Sc, Sc, Sc), false);
					SpawnStaticAsset(RoofMesh,  Hq::ToUnreal(TP.X, BaseY + Offs[ti][3] * 0.78f, TP.Y), FRotator(0.f, CourseYaw + ti * 35.f, 0.f), FVector(Sc * 1.05f, Sc * 1.05f, Sc * 1.05f), false);
				}
				SpawnStaticAsset(WallMesh, Hq::ToUnreal(CastleXZ.X, BaseY, CastleXZ.Y), FRotator(0.f, CourseYaw + 90.f, 0.f), FVector(3.2f, 2.2f, 2.2f), false);
				(void)WallM; (void)RoofM; (void)GoldM;
				// Soft pastel storybook rolling hills crowning Candy Land's horizon (replaces dark alpine peaks!)
				const FColor CandyHillCols[4] = { FColor(168, 224, 178), FColor(246, 188, 212), FColor(196, 184, 242), FColor(250, 218, 174) };
				for (int32 hi = 0; hi < 10; ++hi)
				{
					const float Ang = ((float)hi / 9.f * 2.f - 1.f) * 1.45f;
					const float Dist = HoleDistM + 145.f + (hi % 3) * 72.f;
					const FVector2D Dir = Fwd2 * FMath::Cos(Ang) + Right2 * FMath::Sin(Ang);
					const FVector2D HP = Tee2 + Dir * Dist;
					const float HY = Hole.HeightAt(HP.X, HP.Y);
					const float Rxy = 140.f + (hi % 3) * 52.f;
					const float Rz  = 92.f + (hi % 3) * 34.f;
					if (auto* HD = AddShape(TEXT("Sphere"), TEXT("M_White"), Hq::ToUnreal(HP.X, HY - Rz * 0.22f, HP.Y), FVector(Rxy * 2.f, Rxy * 2.f, Rz * 2.f)))
					{
						if (UMaterialInterface* HM = MakePalMat(CandyHillCols[hi % 4])) HD->SetMaterial(0, HM);
						HD->SetCastShadow(false);
						HoleParts.Add(HD);
					}
				}
			}
		}

		// =====================================================================
		// C. GIANT GARDEN — Botanisk Jätte-Urskogsdal (ZERO cartoon toadstools/pots/fences!)
		// =====================================================================
		else if (Hole.Course == TEXT("giant-garden"))
		{
			// 1) Colossal Giant Tropical Ferns & Broadleaf Botanical Plants (6-14m tall!) framing both flanks
			const TCHAR* GiantBotany[8] = {
				TEXT("/Game/Smugglers_cove/meshes/foliage/SM_fern_02_fern_02_a.SM_fern_02_fern_02_a"),
				TEXT("/Game/Smugglers_cove/meshes/foliage/SM_fern_02_fern_02_b.SM_fern_02_fern_02_b"),
				TEXT("/Game/Smugglers_cove/meshes/foliage/SM_calathea_orbifolia_01_a.SM_calathea_orbifolia_01_a"),
				TEXT("/Game/Smugglers_cove/meshes/foliage/SM_calathea_orbifolia_01_c.SM_calathea_orbifolia_01_c"),
				TEXT("/Game/Smugglers_cove/meshes/foliage/SM_anthurium_botany_01_a.SM_anthurium_botany_01_a"),
				TEXT("/Game/Smugglers_cove/meshes/foliage/SM_anthurium_botany_01_d.SM_anthurium_botany_01_d"),
				TEXT("/Game/Smugglers_cove/meshes/foliage/SM_pachira_aquatica_01_a.SM_pachira_aquatica_01_a"),
				TEXT("/Game/Smugglers_cove/meshes/foliage/SM_pachira_aquatica_01_c.SM_pachira_aquatica_01_c"),
			};
			for (int32 i = 0; i < 38; i++)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const float FwdFrac = 0.05f + (i / 38.f) * 0.98f;
				const float LatM = 28.f + ((i * 13 + Seed) % 24);
				FVector2D P;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * FwdFrac) + Right2 * (Side * LatM), Side, 18.0f, P)) continue;
				const float GY = Hole.HeightAt(P.X, P.Y);
				if (GY < Hole.WaterLevel + 0.2f) continue;
				const float Sc = 4.6f + ((i * 7 + Hole.Number) % 5) * 0.95f;
				SpawnStaticAsset(GiantBotany[i % 8], Hq::ToUnreal(P.X, GY - 0.85f, P.Y), FRotator(0.f, (float)((i * 67 + Seed) % 360), 0.f), FVector(Sc, Sc, Sc * 1.08f), true);
			}

			// 2) Dense Giant Bracken Fern & Blooming Rose Understory Glades
			TArray<FTransform> GiantFerns, GiantBlooms;
			for (int32 f = 0; f < 36; f++)
			{
				const float Side = (f % 2 == 0) ? 1.f : -1.f;
				const float FwdFrac = 0.06f + (f / 36.f) * 0.94f;
				FVector2D FP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * FwdFrac) + Right2 * (Side * (14.f + (f % 5) * 4.5f)), Side, 3.5f, FP)) continue;
				const float GY = Hole.HeightAt(FP.X, FP.Y);
				if (GY < Hole.WaterLevel + 0.15f) continue;
				const float FH = 3.2f + (f % 4) * 0.9f;
				FTransform XF(FRotator(0.f, (float)((f * 49 + Seed) % 360), 0.f), Hq::ToUnreal(FP.X, GY - 0.25f, FP.Y), FVector(1.55, 1.55, FH));
				if (f % 4 == 0) GiantBlooms.Add(XF);
				else GiantFerns.Add(XF);
			}
			SpawnSkinnedGrove(TEXT("fern"), GiantFerns, false, false);
			SpawnSkinnedGrove(TEXT("beach_rose"), GiantBlooms, false, false);

			// 3) Mossy Megalith Boulders & Ancient Forest Cliffs flanking the valley
			const TCHAR* Megaliths[2] = {
				TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"),
				TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"),
			};
			for (int32 m = 0; m < 8; m++)
			{
				const float Side = (m % 2 == 0) ? -1.f : 1.f;
				FVector2D MP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * (0.14f + m * 0.11f)) + Right2 * (Side * 46.f), Side, 22.f, MP)) continue;
				const float MinY = MinGround9(MP.X, MP.Y, 7.f);
				if (MinY < Hole.WaterLevel - 1.f) continue;
				const float Sc = 2.6f + (m % 3) * 0.7f;
				SpawnStaticAsset(Megaliths[m % 2], Hq::ToUnreal(MP.X, MinY - 3.5f, MP.Y), FRotator(0.f, CourseYaw + m * 57.f, 0.f), FVector(Sc, Sc, Sc * 0.92f), true);
			}
		}

		// =====================================================================
		// 0. AUTUMN RIDGE — GSPro/OPCD Vertical-Slice Naturalization (Golden Fescue Belt, Dense Pond Reeds, 3-Tier Forest Wall!)
		// =====================================================================
		else if (Hole.Course == TEXT("autumn-ridge") && !Hole.bCartoon && !Hole.bBlock)
		{
			TArray<FTransform> FescueXF, ReedXF, FernXF, HeatherXF, OakShrubXF, SpindleXF, BeechXF, SaplingXF;
			const float WLevel = Hole.WaterLevel;
			// Lowest drawn ground under a plant's foot. Taken where the plant really stands (after any jitter
			// or offset), so that nothing hangs in the air on a slope.
			auto RootY = [&](const FVector2D& At, float FootM) -> float
			{
				float Y = HqCourseArch::DrawnGroundHeight(Hole, At.X, At.Y);
				Y = FMath::Min(Y, HqCourseArch::DrawnGroundHeight(Hole, At.X + FootM, At.Y));
				Y = FMath::Min(Y, HqCourseArch::DrawnGroundHeight(Hole, At.X - FootM, At.Y));
				Y = FMath::Min(Y, HqCourseArch::DrawnGroundHeight(Hole, At.X, At.Y + FootM));
				return FMath::Min(Y, HqCourseArch::DrawnGroundHeight(Hole, At.X, At.Y - FootM));
			};
			// Undergrowth belongs to the woods: alone on an open slope it reads as misplaced.
			auto InWoods = [&](const FVector2D& At) -> bool
			{
				const int32 Res = Hole.SurfaceRes;
				const float U = (At.X - Hole.MinX) / Hole.Width, V = (At.Y - Hole.MinZ) / Hole.Depth;
				if (Res <= 0 || U <= 0.f || V <= 0.f || U >= 1.f || V >= 1.f) return true;
				return Hole.SurfaceB[(FMath::FloorToInt(V * Res) * Res + FMath::FloorToInt(U * Res)) * 4] > 17; // forest cover 0.1
			};

			// (A) POND SHORELINE: Continuous 1.5-3.5m belt of dense golden dry_reed + bulrush + golden fescue (ZERO bare lawn touching water!)
			for (float along = 14.f; along < HoleDistM + 30.f; along += 3.8f)
			{
				for (float lat = -70.f; lat <= 70.f; lat += 3.8f)
				{
					const FVector2D P = Tee2 + Fwd2 * along + Right2 * lat;
					const float GY = Hole.HeightAt(P.X, P.Y);
					const float AboveW = GY - WLevel;
					if (AboveW < -0.04f || AboveW > 1.65f) continue;
					if (!Hole.IsClearOfPlayable(P.X, P.Y, 1.8f)) continue;
					const uint32 H = HashCombine(GetTypeHash((int32)(P.X * 10)), GetTypeHash((int32)(P.Y * 10)));
					const float Jx = ((H & 255) / 255.f - 0.5f) * 1.8f;
					const float Jz = (((H >> 8) & 255) / 255.f - 0.5f) * 1.8f;
					const float Yaw = (float)(H % 360);
					const float Sc = 0.72f + ((H >> 16) & 63) / 63.f * 0.58f;
					const FVector Pos = Hq::ToUnreal(P.X + Jx, RootY(FVector2D(P.X + Jx, P.Y + Jz), 0.25f) - 0.08f, P.Y + Jz);
					if (Hole.IsReferenceStand() && !Hole.IsClearOfPlayable(P.X + Jx, P.Y + Jz, 10.f)) continue;
					if (AboveW < 0.48f)
					{
						if ((H & 3) == 0) ReedXF.Add(FTransform(FRotator(0.f, Yaw, 0.f), Pos, FVector(Sc * 1.15f, Sc * 1.15f, Sc * 1.35f)));
						else FescueXF.Add(FTransform(FRotator(0.f, Yaw, 0.f), Pos, FVector(Sc * 1.25f, Sc * 1.25f, Sc * 1.05f)));
					}
					else
					{
						FescueXF.Add(FTransform(FRotator(0.f, Yaw, 0.f), Pos, FVector(Sc * 1.35f, Sc * 1.35f, Sc * 0.58f)));
						if ((H & 3) == 1) HeatherXF.Add(FTransform(FRotator(0.f, Yaw + 45.f, 0.f), Pos, FVector(Sc * 1.15f, Sc * 1.15f, Sc * 0.85f)));
					}
				}
			}

			// (B) FAIRWAY OUTER-EDGE GOLDEN FESCUE & LEFT/RIGHT EMBANKMENT NATURALIZATION (65-75% coverage on outer rough slopes!)
			for (float along = 20.f; along < HoleDistM + 55.f; along += 6.2f)
			{
				for (const float Side : { -1.f, 1.f })
				{
					for (float latMag = 18.f; latMag <= 58.f; latMag += 5.5f)
					{
						const FVector2D P = Tee2 + Fwd2 * along + Right2 * (Side * latMag);
						if (!Hole.IsClearOfPlayable(P.X, P.Y, 4.5f)) continue;
						const float GY = Hole.HeightAt(P.X, P.Y);
						if (GY < WLevel + 0.55f) continue;
						const float Drift = FMath::Sin(P.X * 0.085f + P.Y * 0.062f) * FMath::Cos(P.X * 0.051f - P.Y * 0.077f);
						if (Drift < -0.24f) continue;
						const uint32 H = HashCombine(GetTypeHash((int32)(P.X * 7)), GetTypeHash((int32)(P.Y * 7)));
						const float Jx = ((H & 255) / 255.f - 0.5f) * 2.4f;
						const float Jz = (((H >> 8) & 255) / 255.f - 0.5f) * 2.4f;
						const float Yaw = (float)(H % 360);
						const float Sc = 0.78f + ((H >> 16) & 63) / 63.f * 0.62f;
						const FVector2D At(P.X + Jx, P.Y + Jz);
						if (!InWoods(At)) continue;
						const FVector Pos = Hq::ToUnreal(At.X, RootY(At, 0.3f) - 0.08f, At.Y);
						FescueXF.Add(FTransform(FRotator(0.f, Yaw, 0.f), Pos, FVector(Sc * 1.40f, Sc * 1.40f, Sc * 0.52f)));
						if ((H % 3) == 0) FernXF.Add(FTransform(FRotator(0.f, Yaw + 30.f, 0.f), Pos, FVector(Sc * 1.10f, Sc * 1.10f, Sc * 1.05f)));
						else if ((H % 5) == 0) HeatherXF.Add(FTransform(FRotator(0.f, Yaw + 70.f, 0.f), Pos, FVector(Sc * 1.25f, Sc * 1.25f, Sc * 0.90f)));
					}
				}
			}

			// (C) 3-TIER LAYERED AUTUMN FOREST WALL: Close the bald hill behind H1 Green AND bare left hillside!
			for (int32 gi = 0; gi < 68; ++gi)
			{
				const float Ang = ((float)gi / 67.f * 2.f - 1.f) * 1.18f;
				const float Dist = 24.f + (gi % 5) * 10.5f;
				const FVector2D Dir = Fwd2 * FMath::Cos(Ang) + Right2 * FMath::Sin(Ang);
				const FVector2D P = Pin2 + Dir * Dist;
				if (!Hole.IsClearOfPlayable(P.X, P.Y, 12.f)) continue;
				const float GY = Hole.HeightAt(P.X, P.Y);
				if (GY < WLevel + 0.4f) continue;
				const float Yaw = (float)((gi * 73 + Seed) % 360);
				const float Sc = 0.85f + (gi % 4) * 0.18f;
				const FVector2D SpP = P + Right2 * 2.2f, SaP = P - Fwd2 * 2.5f;
				OakShrubXF.Add(FTransform(FRotator(0.f, Yaw, 0.f), Hq::ToUnreal(P.X, RootY(P, 0.6f) - 0.25f, P.Y), FVector(Sc * 1.45f, Sc * 1.45f, 3.2f + (gi % 3) * 1.2f)));
				if (gi % 2 == 0) SpindleXF.Add(FTransform(FRotator(0.f, Yaw + 40.f, 0.f), Hq::ToUnreal(SpP.X, RootY(SpP, 0.4f) - 0.15f, SpP.Y), FVector(Sc * 1.45f, Sc * 1.45f, Sc * 1.35f)));
				if (gi % 2 == 1) SaplingXF.Add(FTransform(FRotator(0.f, Yaw + 90.f, 0.f), Hq::ToUnreal(SaP.X, RootY(SaP, 0.6f) - 0.25f, SaP.Y), FVector(Sc * 1.15f, Sc * 1.15f, 5.5f + (gi % 3) * 2.2f)));
				if (Dist >= 32.f && (gi % 2 == 0))
				{
					BeechXF.Add(FTransform(FRotator(0.f, Yaw, 0.f), Hq::ToUnreal(P.X, RootY(P, 0.8f) - 0.6f, P.Y), FVector(1.22f, 1.22f, 16.f + (gi % 4) * 3.5f)));
				}
			}
			for (int32 si = 0; si < 90; ++si)
			{
				const float Side = (si % 3 == 0) ? 1.f : -1.f;
				const float Along = 36.f + (float)si * ((HoleDistM - 20.f) / 90.f);
				const float LatMag = (Side < 0.f) ? (38.f + (si % 4) * 9.f) : (34.f + (si % 4) * 8.f);
				const FVector2D P = Tee2 + Fwd2 * Along + Right2 * (Side * LatMag);
				if (!Hole.IsClearOfPlayable(P.X, P.Y, 16.f)) continue;
				const float GY = Hole.HeightAt(P.X, P.Y);
				if (GY < WLevel + 0.5f) continue;
				const bool bBeech = Side < 0.f && LatMag >= 46.f && (si % 2 == 0);
				if (!bBeech && !InWoods(P)) continue; // (at the foot of its own beech, or in the woods)
				const float Yaw = (float)((si * 89 + Seed) % 360);
				const float Sc = 0.85f + (si % 4) * 0.16f;
				const FVector2D SpP = P + Fwd2 * 2.5f;
				OakShrubXF.Add(FTransform(FRotator(0.f, Yaw, 0.f), Hq::ToUnreal(P.X, RootY(P, 0.6f) - 0.25f, P.Y), FVector(Sc * 1.40f, Sc * 1.40f, 3.0f + (si % 3) * 1.1f)));
				if (si % 2 == 0) SpindleXF.Add(FTransform(FRotator(0.f, Yaw + 55.f, 0.f), Hq::ToUnreal(SpP.X, RootY(SpP, 0.4f) - 0.15f, SpP.Y), FVector(Sc * 1.35f, Sc * 1.35f, Sc * 1.25f)));
				if (si % 3 == 0) SaplingXF.Add(FTransform(FRotator(0.f, Yaw + 110.f, 0.f), Hq::ToUnreal(P.X, RootY(P, 0.6f) - 0.25f, P.Y), FVector(1.1f, 1.1f, 6.f + (si % 3) * 2.f)));
				if (bBeech)
				{
					BeechXF.Add(FTransform(FRotator(0.f, Yaw, 0.f), Hq::ToUnreal(P.X, RootY(P, 0.8f) - 0.6f, P.Y), FVector(1.18f, 1.18f, 15.f + (si % 4) * 3.5f)));
				}
			}

			// 3D golden fescue handled by single-draw-call M_Grass Fescue mesh below!
			SpawnSkinnedGrove(TEXT("bulrush"),   ReedXF,     Hole.bAutumn, false);
			SpawnSkinnedGrove(TEXT("fern"),      FernXF,     Hole.bAutumn, false);
			// Omit pink heather on Autumn Ridge Host
			SpawnSkinnedGrove(TEXT("sapling"),   OakShrubXF, Hole.bAutumn, false);
			SpawnSkinnedGrove(TEXT("fern"),      SpindleXF,  Hole.bAutumn, false);
			SpawnSkinnedGrove(TEXT("sapling"),   SaplingXF,  Hole.bAutumn, false);
			SpawnSkinnedGrove(TEXT("maple"),     BeechXF,    Hole.bAutumn, false);
		}
		// =====================================================================
		// D. HORSE GOLF — Swedish Golden Equestrian Estate (S1-S4 v3, ZERO spheres, ZERO chateau!)
		// =====================================================================
		else if (Hole.Course == TEXT("horse-golf"))
		{
			UMaterialInterface* FalunRed   = MakeColorMat(FLinearColor(0.46f, 0.068f, 0.048f));
			UMaterialInterface* WhiteTrim  = MakeColorMat(FLinearColor(0.95f, 0.93f, 0.87f));
			UMaterialInterface* SlateRoof  = MakeColorMat(FLinearColor(0.11f, 0.12f, 0.15f));
			UMaterialInterface* StoneMat   = MakeColorMat(FLinearColor(0.38f, 0.39f, 0.40f));
			UMaterialInterface* WinGlow    = MakeColorMat(FLinearColor(1.00f, 0.84f, 0.48f));
			UMaterialInterface* HayGold    = MakeColorMat(FLinearColor(0.84f, 0.68f, 0.24f));
			const TCHAR* HorseBlk = TEXT("/Game/Fab/Horses/Black_Spotted/a_black_spotted_horse/StaticMeshes/a_black_spotted_horse.a_black_spotted_horse");
			const TCHAR* HorseWht = TEXT("/Game/Fab/Horses/White_Spotted/a_white_spotted_horse/StaticMeshes/a_white_spotted_horse.a_white_spotted_horse");
			const TCHAR* WagonM   = TEXT("/Game/Fab/Horses/Farm_Wagon/historic_medieval_farm_wagon_wood_02_xi5mddl_raw/StaticMeshes/xi5mddl_LOD0_TIER0_000_MatID_1_0.xi5mddl_LOD0_TIER0_000_MatID_1_0");
			const TCHAR* Jump1M   = TEXT("/Game/Fab/Horses/Obstacle_Set/horse_riding_obstacles_box_1_to_10_wooden_fence/StaticMeshes/Fence_1_Stands_Mat_0.Fence_1_Stands_Mat_0");
			const TCHAR* Jump2M   = TEXT("/Game/Fab/Horses/Obstacle_Set/horse_riding_obstacles_box_1_to_10_wooden_fence/StaticMeshes/Fence_2_Stands_Mat_0.Fence_2_Stands_Mat_0");
			const TCHAR* PhloxM   = TEXT("/Game/Fab/Flowers/Phlox_Candystrip/phlox_candystrip_cluster_glb/StaticMeshes/Phlox_Candy_Stripe.Phlox_Candy_Stripe");

			// S1 HORIZON: Layered sunlit Swedish birch/oak/maple woodland strictly BEHIND the green (ZERO spheres, ZERO alpine peaks!)
			TArray<FTransform> RidgeBirch, RidgeOak;
			for (int32 rf = 0; rf < 55; ++rf)
			{
				const float Side = (rf % 2 == 0) ? -1.f : 1.f;
				const float FwdM = 125.f + (rf / 2) * 14.f;
				const FVector2D TP = Tee2 + Fwd2 * FwdM + Right2 * (Side * (58.f + (rf % 4) * 14.f));
				if (!Hole.IsClearOfPlayable(TP.X, TP.Y, 32.f)) continue;
				const float TY = Hole.HeightAt(TP.X, TP.Y);
				if (TY < Hole.WaterLevel + 0.3f) continue;
				FTransform XF(FRotator(0.f, (float)((rf * 83 + Seed) % 360), 0.f), Hq::ToUnreal(TP.X, TY - 0.8f, TP.Y), FVector(1.2f, 1.2f, 16.f + (rf % 4) * 3.5f));
				if (rf % 3 == 0) RidgeBirch.Add(XF); else RidgeOak.Add(XF);
			}
			for (int32 ti = 0; ti < 115; ++ti)
			{
				const float Ang = ((float)ti / 114.f * 2.f - 1.f) * 1.15f;
				const float Dist = HoleDistM + 65.f + (ti % 6) * 28.f;
				const FVector2D Dir = Fwd2 * FMath::Cos(Ang) + Right2 * FMath::Sin(Ang);
				const FVector2D TP = Tee2 + Dir * Dist;
				if (!Hole.IsClearOfPlayable(TP.X, TP.Y, 28.f)) continue;
				const float TY = Hole.HeightAt(TP.X, TP.Y);
				if (TY < Hole.WaterLevel + 0.3f) continue;
				const float TH = 17.f + (ti % 5) * 3.8f;
				FTransform XF(FRotator(0.f, (float)((ti * 67 + Seed) % 360), 0.f), Hq::ToUnreal(TP.X, TY - 0.8f, TP.Y), FVector(1.25f, 1.25f, TH));
				if (ti % 3 == 0) RidgeBirch.Add(XF); else RidgeOak.Add(XF);
			}
			SpawnSkinnedGrove(TEXT("birch"), RidgeBirch, false, false);
			SpawnSkinnedGrove(TEXT("oak"), RidgeOak, false, false);

			auto BuildSwedishBarn = [&](const FVector2D& BP, float YawDeg, float Sc)
			{
				const float GY = MinGround9(BP.X, BP.Y, 10.f * Sc);
				if (GY < Hole.WaterLevel + 0.4f) return;
				const FRotator R(0.f, YawDeg, 0.f);
				AddMatShape(TEXT("Cube"), StoneMat,  Hq::ToUnreal(BP.X, GY - 1.0f, BP.Y), FVector(28.5f * Sc, 14.5f * Sc, 5.0f * Sc), R);
				AddMatShape(TEXT("Cube"), FalunRed,  Hq::ToUnreal(BP.X, GY + 4.4f * Sc, BP.Y), FVector(27.5f * Sc, 13.5f * Sc, 7.2f * Sc), R);
				// Crisp white fascia eaves & dark recessed timber doorway + warm lit windows (no flat white + cross!)
				AddMatShape(TEXT("Cube"), WhiteTrim, Hq::ToUnreal(BP.X, GY + 7.9f * Sc, BP.Y), FVector(28.6f * Sc, 14.4f * Sc, 0.42f * Sc), R);
				AddMatShape(TEXT("Cube"), SlateRoof, Hq::ToUnreal(BP.X, GY + 2.6f * Sc, BP.Y), FVector(4.2f * Sc, 13.85f * Sc, 3.8f * Sc), R);
				AddMatShape(TEXT("Cube"), WhiteTrim, Hq::ToUnreal(BP.X, GY + 4.6f * Sc, BP.Y), FVector(4.8f * Sc, 13.88f * Sc, 0.35f * Sc), R);
				AddMatShape(TEXT("Cube"), WinGlow,   Hq::ToUnreal(BP.X, GY + 5.2f * Sc, BP.Y), FVector(27.7f * Sc, 2.2f * Sc, 1.35f * Sc), R);
				AddMatShape(TEXT("Cube"), SlateRoof, Hq::ToUnreal(BP.X, GY + 9.4f * Sc, BP.Y), FVector(29.2f * Sc, 15.0f * Sc, 2.5f * Sc), R);
				AddMatShape(TEXT("Cube"), SlateRoof, Hq::ToUnreal(BP.X, GY + 11.4f * Sc, BP.Y), FVector(28.8f * Sc, 10.2f * Sc, 2.2f * Sc), R);
				AddMatShape(TEXT("Cube"), SlateRoof, Hq::ToUnreal(BP.X, GY + 13.0f * Sc, BP.Y), FVector(28.4f * Sc, 4.8f * Sc, 1.8f * Sc), R);
				AddMatShape(TEXT("Cube"), WhiteTrim, Hq::ToUnreal(BP.X, GY + 14.6f * Sc, BP.Y), FVector(3.0f * Sc, 3.0f * Sc, 2.4f * Sc), R);
				AddMatShape(TEXT("Cube"), SlateRoof, Hq::ToUnreal(BP.X, GY + 16.0f * Sc, BP.Y), FVector(3.6f * Sc, 3.6f * Sc, 1.2f * Sc), R);
			};

			// S2 HERO LANDMARK (15-25% frame width, 88-120m from tee, alternating left/right per hole, ALL 18 holes!)
			const float HeroSide = (Hole.Number % 2 == 1) ? -1.f : 1.f;
			// Prime Hero Swedish Falun-Red Estate Barn framed UNOBSTRUCTED in every tee view (95m along tee sightline, 15-22% width!)
			const FVector2D EstateTarget = Tee2 + Fwd2 * 116.f + Right2 * (HeroSide * 30.f);
			FVector2D EstateP = EstateTarget;
			if (!FindSafeSpot(EstateTarget, HeroSide, 10.f, EstateP)) EstateP = Tee2 + Fwd2 * 108.f + Right2 * (HeroSide * 36.f);
			// Move the entire farm including both wings. Its foundation extends
			// almost 18 m from the origin, well beyond the previous point test.
			bool bClearEstate = !Hole.IsStylizedGolf();
			for (int32 Step = 0; !bClearEstate && Step < 16; ++Step)
			{
				const FVector2D Candidate = EstateTarget + Right2 * (HeroSide * Step * 6.f);
				if (!IsSafeSpot(Candidate.X, Candidate.Y, 10.f) ||
					!Hole.IsClearOfPlayable(Candidate.X, Candidate.Y, 25.f)) continue;
				EstateP = Candidate;
				bClearEstate = true;
			}
			if (bClearEstate)
			{
				BuildSwedishBarn(EstateP, CourseYaw + HeroSide * 16.f, 1.22f);
				const FVector2D WingP = EstateP + Fwd2 * 16.f + Right2 * (HeroSide * 14.f);
				if (Hole.IsClearOfPlayable(WingP.X, WingP.Y, Hole.IsStylizedGolf() ? 15.f : 12.f)) BuildSwedishBarn(WingP, CourseYaw + 90.f, 0.58f);
				for (int32 h = 0; h < 6; ++h)
				{
					const FVector2D HP = EstateP - Right2 * (HeroSide * (14.f + (h % 3) * 5.5f)) + Fwd2 * (-12.f + (h / 3) * 14.f);
					if (!Hole.IsClearOfPlayable(HP.X, HP.Y, 8.f)) continue;
					const float HY = Hole.HeightAt(HP.X, HP.Y);
					SpawnStaticAsset((h % 2 == 0) ? HorseBlk : HorseWht, Hq::ToUnreal(HP.X, HY - 0.05f, HP.Y), FRotator(0.f, CourseYaw + h * 65.f, 0.f), FVector(1.45f, 1.45f, 1.45f), true);
				}
				const FVector2D WagP = EstateP - Right2 * (HeroSide * 16.f) - Fwd2 * 16.f;
				if (Hole.IsClearOfPlayable(WagP.X, WagP.Y, 8.f))
					SpawnStaticAsset(WagonM, Hq::ToUnreal(WagP.X, Hole.HeightAt(WagP.X, WagP.Y) - 0.08f, WagP.Y), FRotator(0.f, CourseYaw + 35.f, 0.f), FVector(1.3f, 1.3f, 1.3f), true);
			}

			// S2 LEADING-LINE CONTINUOUS WHITE TRIPLE-RAIL PADDOCK FENCES (terrain-conforming, strictly outside corridor!)
			for (const float Side : { -1.f, 1.f })
			{
				FVector2D PrevFP;
				bool bHasPrev = false;
				for (int32 seg = 0; seg < 24; seg++)
				{
					const float FwdM = 14.f + seg * 11.5f;
					if (FwdM > HoleDistM + 15.f) break;
					FVector2D FP;
					if (!FindSafeSpot(Tee2 + Fwd2 * FwdM + Right2 * (Side * 24.f), Side, 8.f, FP, true)) { bHasPrev = false; continue; }
					const float GY = Hole.HeightAt(FP.X, FP.Y);
					if (GY < Hole.WaterLevel + 0.25f) { bHasPrev = false; continue; }
					AddMatShape(TEXT("Cube"), WhiteTrim, Hq::ToUnreal(FP.X, GY + 0.35f, FP.Y), FVector(0.26f, 0.26f, 3.2f), FRotator(0.f, CourseYaw, 0.f));
					if (bHasPrev)
					{
						const FVector2D Mid = (PrevFP + FP) * 0.5f;
						const float Len = FVector2D::Distance(PrevFP, FP);
						if (Len > 1.f && Len < 22.f)
						{
							const float PrevY = Hole.HeightAt(PrevFP.X, PrevFP.Y);
							const float MidY = 0.5f * (PrevY + GY);
							const FVector UDir = Hq::ToUnreal(FP.X - PrevFP.X, GY - PrevY, FP.Y - PrevFP.Y);
							const FRotator SegRot = UDir.Rotation();
							AddMatShape(TEXT("Cube"), WhiteTrim, Hq::ToUnreal(Mid.X, MidY + 1.55f, Mid.Y), FVector(Len + 0.2f, 0.14f, 0.18f), SegRot);
							AddMatShape(TEXT("Cube"), WhiteTrim, Hq::ToUnreal(Mid.X, MidY + 1.05f, Mid.Y), FVector(Len + 0.2f, 0.14f, 0.18f), SegRot);
							AddMatShape(TEXT("Cube"), WhiteTrim, Hq::ToUnreal(Mid.X, MidY + 0.55f, Mid.Y), FVector(Len + 0.2f, 0.14f, 0.18f), SegRot);
						}
					}
					PrevFP = FP;
					bHasPrev = true;
				}
			}

			// S2 MID-DISTANCE GROUP 2: Opposite-flank Equestrian Jumping Arena
			const float OppSide = -HeroSide;
			for (int32 j = 0; j < 4; ++j)
			{
				FVector2D JP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (46.f + j * 24.f) + Right2 * (OppSide * 28.f), OppSide, 10.f, JP)) continue;
				const float GY = Hole.HeightAt(JP.X, JP.Y);
				if (GY < Hole.WaterLevel + 0.3f) continue;
				SpawnStaticAsset((j % 2 == 0) ? Jump1M : Jump2M, Hq::ToUnreal(JP.X, GY - 0.05f, JP.Y), FRotator(0.f, CourseYaw + OppSide * 45.f, 0.f), FVector(1.5f, 1.5f, 1.5f), true);
				if (j < 3)
				{
					const FVector2D HP = JP + Right2 * (OppSide * 6.5f);
					SpawnStaticAsset((j % 2 == 0) ? HorseWht : HorseBlk, Hq::ToUnreal(HP.X, Hole.HeightAt(HP.X, HP.Y) - 0.05f, HP.Y), FRotator(0.f, CourseYaw + j * 80.f, 0.f), FVector(1.45f, 1.45f, 1.45f), true);
				}
				AddMatShape(TEXT("Cylinder"), HayGold, Hq::ToUnreal(JP.X + Fwd2.X * 4.f, GY + 0.7f, JP.Y + Fwd2.Y * 4.f), FVector(1.6f, 1.6f, 1.5f), FRotator(90.f, CourseYaw + j * 30.f, 0.f));
			}

			// Secondary mid-distance Falun-Red stable on opposite flank (matches target card's distant second red barn!)
			FVector2D MidBarnP;
			if (FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * 0.62f) + Right2 * (OppSide * 32.f), OppSide, 14.f, MidBarnP))
			{
				BuildSwedishBarn(MidBarnP, CourseYaw - OppSide * 15.f, 0.72f);
			}
			// S2 GREEN LANDMARK: Cozy Red Stable behind every green!
			FVector2D GrBarnP;
			if (FindSafeSpot(Pin2 + Fwd2 * 42.f + Right2 * (OppSide * 28.f), OppSide, 16.f, GrBarnP))
			{
				BuildSwedishBarn(GrBarnP, CourseYaw - OppSide * 25.f, 0.65f);
			}

			// S4 FOREGROUND PLANTING framing BOTH tee shoulders (corridor-clean: lat >= 26m!)
			TArray<FTransform> TeeBirch, TeeLav;
			for (const float Side : { -1.f, 1.f })
			{
				for (int32 k = 0; k < 5; ++k)
				{
					FVector2D FP;
					if (!FindSafeSpot(Tee2 + Fwd2 * (14.f + k * 10.f) + Right2 * (Side * (26.f + (k % 3) * 4.f)), Side, 8.f, FP)) continue;
					const float GY = Hole.HeightAt(FP.X, FP.Y);
					if (GY < Hole.WaterLevel + 0.25f) continue;
					SpawnStaticAsset(PhloxM, Hq::ToUnreal(FP.X, GY - 0.08f, FP.Y), FRotator(0.f, k * 57.f, 0.f), FVector(1.9f, 1.9f, 1.7f), false);
					TeeLav.Add(FTransform(FRotator(0.f, k * 71.f, 0.f), Hq::ToUnreal(FP.X + Right2.X * Side * 2.5f, GY - 0.12f, FP.Y + Right2.Y * Side * 2.5f), FVector(1.1f, 1.1f, 1.1f)));
				}
				// Keep the hero barn sightline 100% open; only plant framing birch on the OPPOSITE side!
				if (Side != HeroSide)
				{
					FVector2D BP;
					if (FindSafeSpot(Tee2 + Fwd2 * 42.f + Right2 * (Side * 36.f), Side, 12.f, BP))
					{
						TeeBirch.Add(FTransform(FRotator(0.f, Side * 40.f, 0.f), Hq::ToUnreal(BP.X, Hole.HeightAt(BP.X, BP.Y) - 0.8f, BP.Y), FVector(1.1f, 1.1f, 15.f)));
					}
				}
			}
			SpawnSkinnedGrove(TEXT("birch"), TeeBirch, false, true);
			SpawnSkinnedGrove(TEXT("lavender"), TeeLav, false, false);
		}
		// =====================================================================
		// D2. MAGIC GOLF — Enchanted Woodland Kingdom (S1-S4 v3, ZERO spheres, ZERO smooth cylinders!)
		// =====================================================================
		else if (Hole.Course == TEXT("magic-golf") && !Hole.Key.StartsWith(TEXT("wind-gate/")))
		{
			const TCHAR* TowerM  = TEXT("/Game/Fab/Castles/Medieval_Tower/SM_F16_Tower_Round_r400/StaticMeshes/SM_F16_Tower_Round_r400.SM_F16_Tower_Round_r400");
			const TCHAR* RoofM   = TEXT("/Game/Fab/Castles/Medieval_Tower_Roof/SM_F16_Roof_Cone_Slate_r470/StaticMeshes/SM_F16_Roof_Cone_Slate_r470.SM_F16_Roof_Cone_Slate_r470");
			const TCHAR* WallM   = TEXT("/Game/Fab/Castles/Medieval_Wall_10m/SM_F16_Curtain_Wall_10m/StaticMeshes/SM_F16_Curtain_Wall_10m.SM_F16_Curtain_Wall_10m");
			const TCHAR* GateM   = TEXT("/Game/Fab/Castles/Medieval_Gatehouse/SM_F16_Gatehouse_Block/StaticMeshes/SM_F16_Gatehouse_Block.SM_F16_Gatehouse_Block");
			const TCHAR* CrysM   = TEXT("/Game/Fab/Voxel/EnchantedCrystal/enchanted_crystal/StaticMeshes/enchanted_crystal.enchanted_crystal");
			const TCHAR* PhloxM  = TEXT("/Game/Fab/Flowers/Phlox_Candystrip/phlox_candystrip_cluster_glb/StaticMeshes/Phlox_Candy_Stripe.Phlox_Candy_Stripe");
			const TCHAR* CannaM  = TEXT("/Game/Fab/Flowers/Canna_Lily/ud0mcinia_tier_1/StaticMeshes/SM_ud0mcinia_VarA.SM_ud0mcinia_VarA");
			const TCHAR* CliffM  = TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high");
			UMaterialInterface* MushCap    = MakeColorMat(FLinearColor(0.76f, 0.22f, 0.88f));
			UMaterialInterface* MushStem   = MakeColorMat(FLinearColor(0.92f, 0.88f, 0.96f));

			// S1 HORIZON: Dense emerald woodland treeline strictly BEHIND the green (ZERO teal spheres, ZERO grey mountains!)
			TArray<FTransform> BackSpruce, BackOak;
			for (int32 ti = 0; ti < 105; ++ti)
			{
				const float Ang = ((float)ti / 104.f * 2.f - 1.f) * 1.15f;
				// Allow for the green apron, deep crowns and the arc's shorter forward projection.
				const float Setback = Hole.IsStylizedGolf() && ti % 5 == 4 ? 55.f : 0.f;
				const float Dist = HoleDistM + 60.f + (ti % 5) * 28.f + Setback;
				const FVector2D Dir = Fwd2 * FMath::Cos(Ang) + Right2 * FMath::Sin(Ang);
				const FVector2D TP = Tee2 + Dir * Dist;
				if (!Hole.IsClearOfPlayable(TP.X, TP.Y, 26.f)) continue;
				const float TY = Hole.HeightAt(TP.X, TP.Y);
				if (TY < Hole.WaterLevel + 0.3f) continue;
				const float TH = 19.f + (ti % 5) * 4.5f;
				FTransform XF(FRotator(0.f, (float)((ti * 53 + Seed) % 360), 0.f), Hq::ToUnreal(TP.X, TY - 0.8f, TP.Y), FVector(1.25f, 1.25f, TH));
				if (ti % 2 == 0) BackSpruce.Add(XF); else BackOak.Add(XF);
			}
			SpawnSkinnedGrove(TEXT("spruce"), BackSpruce, false, false);
			SpawnSkinnedGrove(TEXT("oak"), BackOak, false, false);

			// S2 HERO LANDMARK: Grand Multi-Tower Fairytale Castle perched on REAL stacked Megascans Cliffs
			//                   rising majestically ABOVE the distant treeline along the target sightline (ALL 18 holes!)
			const float CastSide = (Hole.Number % 2 == 1) ? 1.f : -1.f;
			const float CastDist = HoleDistM + 95.f;
			const FVector2D CastP = Tee2 + Fwd2 * CastDist + Right2 * (CastSide * 42.f);
			{
				const float GroundY = MinGround9(CastP.X, CastP.Y, 18.f);
				const float CliffTopY = GroundY + 42.f;
				UMaterialInterface* RoyalBlue   = MakeColorMat(FLinearColor(0.035f, 0.075f, 0.24f));
				UMaterialInterface* TerraRoof   = MakeColorMat(FLinearColor(0.24f, 0.048f, 0.028f));
				UMaterialInterface* LanternGlow = MakeColorMat(FLinearColor(1.00f, 0.82f, 0.32f));
				// Tall grounded Megascans cliff promontory 95m BEHIND green so castle towers boldly above trees from EVERY tee!
				SpawnStaticAsset(CliffM, Hq::ToUnreal(CastP.X, GroundY - 2.f, CastP.Y), FRotator(0.f, CourseYaw, 0.f), FVector(3.6f, 3.6f, 4.8f), false);
				SpawnStaticAsset(CliffM, Hq::ToUnreal(CastP.X - Right2.X * 18.f, GroundY - 4.f, CastP.Y - Right2.Y * 18.f), FRotator(0.f, CourseYaw + 95.f, 0.f), FVector(2.9f, 2.9f, 4.0f), false);
				SpawnStaticAsset(CliffM, Hq::ToUnreal(CastP.X + Right2.X * 18.f, GroundY - 4.f, CastP.Y + Right2.Y * 18.f), FRotator(0.f, CourseYaw - 75.f, 0.f), FVector(2.9f, 2.9f, 4.0f), false);
				// Warm golden-sandstone fairytale citadel with royal blue & terracotta spires (ZERO pale grey ghost!)
				const float TOff[5][3] = {
					{  0.f,  0.f, 3.05f },
					{ -20.f, -4.f, 2.05f },
					{  19.f, -5.f, 2.25f },
					{  -9.f, 12.f, 2.45f },
					{  12.f, 10.f, 1.90f }
				};
				for (int32 ti = 0; ti < 5; ++ti)
				{
					const FVector2D TP = CastP + Right2 * TOff[ti][0] + Fwd2 * TOff[ti][1];
					const float Sc = TOff[ti][2];
					SpawnStaticAsset(TowerM, Hq::ToUnreal(TP.X, CliffTopY - 6.f, TP.Y), FRotator(0.f, CourseYaw + ti * 35.f, 0.f), FVector(Sc, Sc, Sc), false);
					if (auto* RC = SpawnStaticAsset(RoofM,  Hq::ToUnreal(TP.X, CliffTopY - 6.f + 13.5f * Sc, TP.Y), FRotator(0.f, CourseYaw + ti * 35.f, 0.f), FVector(Sc * 1.08f, Sc * 1.08f, Sc * 1.15f), false))
						for (int32 m = 0; m < RC->GetNumMaterials(); ++m) RC->SetMaterial(m, (ti % 2 == 0) ? RoyalBlue : TerraRoof);
				}
				SpawnStaticAsset(WallM, Hq::ToUnreal(CastP.X - Right2.X * 10.f, CliffTopY - 6.f, CastP.Y - Right2.Y * 10.f), FRotator(0.f, CourseYaw + 90.f, 0.f), FVector(3.4f, 2.4f, 2.2f), false);
				SpawnStaticAsset(WallM, Hq::ToUnreal(CastP.X + Right2.X * 10.f, CliffTopY - 6.f, CastP.Y + Right2.Y * 10.f), FRotator(0.f, CourseYaw + 90.f, 0.f), FVector(3.4f, 2.4f, 2.2f), false);
				SpawnStaticAsset(GateM, Hq::ToUnreal(CastP.X, CliffTopY - 6.f, CastP.Y - 10.f), FRotator(0.f, CourseYaw, 0.f), FVector(2.3f, 2.3f, 2.3f), false);
				// Warm glowing fairy-tale lanterns lining BOTH fairway edges from tee (18m..98m, outside corridor!)
				UMaterialInterface* PostWood = MakeColorMat(FLinearColor(0.18f, 0.11f, 0.06f));
				for (int32 li = 0; li < 8; ++li)
				{
					const float Side = (li % 2 == 0) ? -1.f : 1.f;
					FVector2D LP;
					if (!FindSafeSpot(Tee2 + Fwd2 * (18.f + li * 12.f) + Right2 * (Side * 19.f), Side, 6.f, LP, true)) continue;
					const float LY = Hole.HeightAt(LP.X, LP.Y);
					if (LY < Hole.WaterLevel + 0.3f) continue;
					AddMatShape(TEXT("Cylinder"), PostWood,    Hq::ToUnreal(LP.X, LY + 1.5f, LP.Y), FVector(0.28f, 0.28f, 3.6f));
					AddMatShape(TEXT("Sphere"),   LanternGlow, Hq::ToUnreal(LP.X, LY + 3.4f, LP.Y), FVector(0.85f, 0.85f, 1.05f));
				}
			}

			// S2 MID-DISTANCE GROUP 1 (30-85m both flanks): Enchanted Crystal & Glowing Mushroom Gardens + Flowering Cherry Trees
			TArray<FTransform> MagicCherry, MagicFerns;
			for (int32 g = 0; g < 6; ++g)
			{
				const float Side = (g % 2 == 0) ? -1.f : 1.f;
				FVector2D GP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (30.f + g * 14.f) + Right2 * (Side * (24.f + (g % 3) * 4.f)), Side, 10.f, GP)) continue;
				const float GY = Hole.HeightAt(GP.X, GP.Y);
				if (GY < Hole.WaterLevel + 0.3f) continue;
				for (int32 c = 0; c < 3; ++c)
				{
					const float CSc = 1.6f + c * 0.75f;
					SpawnStaticAsset(CrysM, Hq::ToUnreal(GP.X + c * 1.8f, GY - 0.25f, GP.Y + (c - 1) * 1.4f), FRotator(c * 9.f - 9.f, CourseYaw + c * 55.f, 0.f), FVector(CSc, CSc, CSc * 1.25f), false);
				}
				AddMatShape(TEXT("Cylinder"), MushStem, Hq::ToUnreal(GP.X - 2.2f, GY + 1.0f, GP.Y + 1.6f), FVector(0.7f, 0.7f, 2.4f));
				AddMatShape(TEXT("Sphere"),   MushCap,  Hq::ToUnreal(GP.X - 2.2f, GY + 2.3f, GP.Y + 1.6f), FVector(2.8f, 2.8f, 1.4f));
				SpawnStaticAsset((g % 2 == 0) ? PhloxM : CannaM, Hq::ToUnreal(GP.X + 2.5f, GY - 0.1f, GP.Y - 1.5f), FRotator(0.f, g * 61.f, 0.f), FVector(2.2f, 2.2f, 2.0f), false);
				if (g < 4) MagicCherry.Add(FTransform(FRotator(0.f, g * 77.f, 0.f), Hq::ToUnreal(GP.X + Right2.X * Side * 10.f, GY - 0.8f, GP.Y + Right2.Y * Side * 10.f), FVector(1.25f, 1.25f, 15.f + g * 2.f)));
			}

			// S2 MID-DISTANCE GROUP 2 (48-68m): Low weathered stone ruin wall on flank (matching target card right ruin!)
			FVector2D RuinP;
			if (FindSafeSpot(Tee2 + Fwd2 * 56.f + Right2 * (CastSide * 26.f), CastSide, 10.f, RuinP))
			{
				const float RY = MinGround9(RuinP.X, RuinP.Y, 6.f);
				SpawnStaticAsset(WallM, Hq::ToUnreal(RuinP.X, RY - 1.2f, RuinP.Y), FRotator(0.f, CourseYaw + 22.f, 0.f), FVector(1.1f, 1.1f, 0.85f), true);
			}

			// S2 GREEN LANDMARK: Miniature Wizard Tower + Cherry Blossoms + Cyan Crystals behind every green!
			FVector2D WizP;
			if (FindSafeSpot(Pin2 + Fwd2 * 38.f + Right2 * (-CastSide * 24.f), -CastSide, 14.f, WizP))
			{
				const float WY = MinGround9(WizP.X, WizP.Y, 6.f);
				SpawnStaticAsset(TowerM, Hq::ToUnreal(WizP.X, WY - 1.5f, WizP.Y), FRotator(0.f, CourseYaw, 0.f), FVector(1.35f, 1.35f, 1.35f), true);
				SpawnStaticAsset(RoofM,  Hq::ToUnreal(WizP.X, WY - 1.5f + 18.2f, WizP.Y), FRotator(0.f, CourseYaw, 0.f), FVector(1.42f, 1.42f, 1.42f), true);
				SpawnStaticAsset(CrysM,  Hq::ToUnreal(WizP.X - Right2.X * CastSide * 6.f, WY - 0.25f, WizP.Y - Right2.Y * CastSide * 6.f), FRotator(0.f, 30.f, 0.f), FVector(2.8f, 2.8f, 3.2f), false);
				MagicCherry.Add(FTransform(FRotator(0.f, 45.f, 0.f), Hq::ToUnreal(WizP.X + Right2.X * CastSide * 8.f, WY - 0.8f, WizP.Y + Right2.Y * CastSide * 8.f), FVector(1.3f, 1.3f, 16.f)));
			}

			// S4 FOREGROUND PLANTING framing BOTH tee shoulders (corridor-clean: lat >= 22m!)
			for (const float Side : { -1.f, 1.f })
			{
				for (int32 k = 0; k < 5; ++k)
				{
					FVector2D FP;
					if (!FindSafeSpot(Tee2 + Fwd2 * (12.f + k * 8.f) + Right2 * (Side * (22.f + (k % 3) * 3.5f)), Side, 6.f, FP)) continue;
					const float GY = Hole.HeightAt(FP.X, FP.Y);
					if (GY < Hole.WaterLevel + 0.25f) continue;
					MagicFerns.Add(FTransform(FRotator(0.f, k * 63.f, 0.f), Hq::ToUnreal(FP.X, GY - 0.15f, FP.Y), FVector(1.5f, 1.5f, 1.6f)));
					if (k % 2 == 0) SpawnStaticAsset(PhloxM, Hq::ToUnreal(FP.X + Right2.X * Side * 1.5f, GY - 0.1f, FP.Y + Right2.Y * Side * 1.5f), FRotator(0.f, k * 41.f, 0.f), FVector(1.9f, 1.9f, 1.7f), false);
					if (k == 1 || k == 3) SpawnStaticAsset(CrysM, Hq::ToUnreal(FP.X + Right2.X * Side * 2.5f, GY - 0.2f, FP.Y + Right2.Y * Side * 2.5f), FRotator(0.f, k * 55.f, 0.f), FVector(1.4f, 1.4f, 1.8f), false);
				}
			}
			SpawnSkinnedGrove(TEXT("yoshino_cherry"), MagicCherry, false, false);
			SpawnSkinnedGrove(TEXT("fern"), MagicFerns, false, false);
		}
		// =====================================================================
		// E. ROBOT GOLF — Ljus Solarpunk-Resort (ZERO crude block-stack toy robots!)
		// =====================================================================
		else if (Hole.Course == TEXT("robot-golf"))
		{
			UMaterialInterface* Travertine = MakeColorMat(FLinearColor(0.94f, 0.94f, 0.92f));
			UMaterialInterface* WarmGold   = MakeColorMat(FLinearColor(0.84f, 0.68f, 0.32f));
			UMaterialInterface* GlassTint  = MakeColorMat(FLinearColor(0.28f, 0.72f, 0.86f));
			UMaterialInterface* CyanGlow   = MakeColorMat(FLinearColor(0.14f, 0.90f, 1.00f), true);
			UMaterialInterface* StonePlinth = MakeColorMat(FLinearColor(0.36f, 0.39f, 0.43f));

			// 1) Sleek Modern Solarpunk Terrace Pavilions
			for (int32 p = 0; p < 3; p++)
			{
				const float Side = (p % 2 == 0) ? -1.f : 1.f;
				FVector2D PP;
				const FVector2D Site = Tee2 + Fwd2 * (HoleDistM * (0.28f + p * 0.32f)) + Right2 * (Side * 34.f);
				// Check the full plinth, glass facade and offset columns together.
				auto FitsVilla = [&](const FVector2D& P)
				{
					if (!IsSafeSpot(P.X, P.Y, 11.f)) return false;
					if (!(Hole.Season.Active || Hole.IsStylizedGolf())) return true;
					for (float Margin : {12.f, 12.75f, 15.f})
						if (!Hole.IsClearOfPlayable(P.X, P.Y, Margin)) return false;
					for (float Dx : {-5.46f, 5.46f})
						for (float Dz : {-3.5f, 3.5f})
							if (!Hole.IsClearOfPlayable(P.X + Dx, P.Y + Dz, 12.f)) return false;
					return true;
				};
				bool bFits = false;
				for (int Step = 0; Step <= 11; ++Step)
				{
					PP = Site + Right2 * (Side * Step * 6.f);
					if (FitsVilla(PP)) { bFits = true; break; }
				}
				if (!bFits) continue;
				const float GY = MinGround9(PP.X, PP.Y, 9.f);
				if (GY < Hole.WaterLevel + 0.5f) continue;
				const FRotator Rot(0.f, CourseYaw + Side * 22.f, 0.f);
				AddMatShape(TEXT("Cube"), StonePlinth, Hq::ToUnreal(PP.X, GY - 0.6f, PP.Y), FVector(18.f, 12.f, 3.6f), Rot);
				AddMatShape(TEXT("Cube"), Travertine,  Hq::ToUnreal(PP.X, GY + 1.5f, PP.Y), FVector(19.f, 13.f, 0.7f), Rot);
				AddMatShape(TEXT("Cube"), GlassTint,   Hq::ToUnreal(PP.X, GY + 4.4f, PP.Y), FVector(13.5f, 8.2f, 5.2f), Rot);
				AddMatShape(TEXT("Cube"), Travertine,  Hq::ToUnreal(PP.X, GY + 7.4f, PP.Y), FVector(21.f, 14.5f, 0.9f), Rot);
				AddMatShape(TEXT("Cube"), CyanGlow,    Hq::ToUnreal(PP.X, GY + 7.95f, PP.Y), FVector(19.8f, 13.6f, 0.22f), Rot, false);
				AddMatShape(TEXT("Cube"), Travertine,  Hq::ToUnreal(PP.X, GY + 10.6f, PP.Y), FVector(12.f, 8.0f, 0.7f), Rot);
				AddMatShape(TEXT("Cube"), GlassTint,   Hq::ToUnreal(PP.X, GY + 9.2f, PP.Y), FVector(9.2f, 6.0f, 2.8f), Rot);
				for (int32 c = 0; c < 4; c++)
				{
					const float Cx = (c < 2 ? -7.8f : 7.8f);
					const float Cz = (c % 2 == 0 ? -5.0f : 5.0f);
					AddMatShape(TEXT("Cylinder"), WarmGold, Hq::ToUnreal(PP.X + Cx * 0.7f, GY + 4.4f, PP.Y + Cz * 0.7f), FVector(0.45f, 0.45f, 5.8f));
				}
			}

			// 2) Grand Futuristic Solarpunk Resort Tower & Glowing Turquoise Water-Garden Boulders (matching menu card!)
			{
				const float Side = (Hole.Number % 2 == 0) ? -1.f : 1.f;
				FVector2D HP;
				if (FindSafeSpot(Pin2 + Fwd2 * 28.f + Right2 * (Side * 38.f), Side, 14.f, HP))
				{
					const float GY = MinGround9(HP.X, HP.Y, 14.f);
					const FRotator Rot(0.f, CourseYaw + Side * 28.f, 0.f);
					AddMatShape(TEXT("Cylinder"), StonePlinth, Hq::ToUnreal(HP.X, GY - 1.5f, HP.Y), FVector(28.f, 22.f, 6.f), Rot);
					AddMatShape(TEXT("Cylinder"), Travertine,  Hq::ToUnreal(HP.X, GY + 4.5f, HP.Y), FVector(26.f, 20.f, 6.f), Rot);
					AddMatShape(TEXT("Cylinder"), GlassTint,   Hq::ToUnreal(HP.X, GY + 10.5f, HP.Y), FVector(21.f, 16.f, 8.f), Rot);
					AddMatShape(TEXT("Cylinder"), Travertine,  Hq::ToUnreal(HP.X, GY + 15.2f, HP.Y), FVector(29.f, 22.f, 1.4f), Rot);
					AddMatShape(TEXT("Cylinder"), CyanGlow,    Hq::ToUnreal(HP.X, GY + 16.1f, HP.Y), FVector(27.f, 20.5f, 0.45f), Rot, false);
					AddMatShape(TEXT("Cylinder"), Travertine,  Hq::ToUnreal(HP.X, GY + 24.f, HP.Y), FVector(13.f, 13.f, 18.f), Rot);
					AddMatShape(TEXT("Cylinder"), GlassTint,   Hq::ToUnreal(HP.X, GY + 24.f, HP.Y), FVector(14.2f, 10.2f, 12.f), Rot);
					AddMatShape(TEXT("Cylinder"), CyanGlow,    Hq::ToUnreal(HP.X, GY + 33.2f, HP.Y), FVector(11.f, 11.f, 0.55f), Rot, false);
				}
			}
			const TCHAR* ResortRock = TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high");
			for (int32 rk = 0; rk < 6; rk++)
			{
				const float Side = (rk % 2 == 0) ? -1.f : 1.f;
				FVector2D RP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * (0.14f + rk * 0.14f)) + Right2 * (Side * 24.f), Side, 7.f, RP)) continue;
				const float MinY = MinGround9(RP.X, RP.Y, 4.f);
				if (MinY < Hole.WaterLevel - 0.5f) continue;
				SpawnStaticAsset(ResortRock, Hq::ToUnreal(RP.X, MinY - 2.0f, RP.Y), FRotator(0.f, CourseYaw + rk * 61.f, 0.f), FVector(1.0f, 1.0f, 0.65f), true);
				AddMatShape(TEXT("Cylinder"), CyanGlow, Hq::ToUnreal(RP.X, MinY + 0.35f, RP.Y), FVector(3.8f, 3.8f, 0.25f), FRotator::ZeroRotator, false);
			}

			// 3) Manicured Architectural Cypress, Ginkgo & Lavender Resort Gardens
			TArray<FTransform> ResortCypress, ResortGinkgo, ResortLav;
			for (int32 g = 0; g < 22; g++)
			{
				const float Side = (g % 2 == 0) ? -1.f : 1.f;
				FVector2D GP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * (0.08f + g * 0.042f)) + Right2 * (Side * (18.f + (g % 3) * 5.5f)), Side, 4.5f, GP)) continue;
				const float GY = Hole.HeightAt(GP.X, GP.Y);
				if (GY < Hole.WaterLevel + 0.2f) continue;
				if (g % 3 == 0)
					ResortGinkgo.Add(FTransform(FRotator(0.f, (float)(g * 47), 0.f), Hq::ToUnreal(GP.X, GY - 0.5f, GP.Y), FVector(1.15, 1.15, 14.f + (g % 4) * 2.5f)));
				else
					ResortCypress.Add(FTransform(FRotator(0.f, (float)(g * 63), 0.f), Hq::ToUnreal(GP.X, GY - 0.5f, GP.Y), FVector(1.05, 1.05, 16.f + (g % 4) * 2.8f)));
				ResortLav.Add(FTransform(FRotator(0.f, (float)(g * 31), 0.f), Hq::ToUnreal(GP.X - Right2.X * Side * 2.6f, GY - 0.1f, GP.Y - Right2.Y * Side * 2.6f), FVector(1.25, 1.25, 1.3f)));
			}
			SpawnSkinnedGrove(TEXT("cypress"), ResortCypress, false, true);
			SpawnSkinnedGrove(TEXT("ginkgo"), ResortGinkgo, false, true);
			SpawnSkinnedGrove(TEXT("lavender"), ResortLav, false, false);
		}

		// =====================================================================
		// F. SPACE HOP — Dramatisk Basalt- & Kristall-Exoplanet (ZERO white balls on sticks!)
		// =====================================================================
		else if (Hole.Course == TEXT("__disabled_legacy_space-hop__"))
		{
			UMaterialInterface* Titanium   = MakeColorMat(FLinearColor(0.76f, 0.80f, 0.86f));
			UMaterialInterface* ObsGlass   = MakeColorMat(FLinearColor(0.18f, 0.62f, 0.84f));
			UMaterialInterface* CyanCryst  = MakeColorMat(FLinearColor(0.12f, 0.90f, 1.00f), true);
			UMaterialInterface* ViolCryst  = MakeColorMat(FLinearColor(0.62f, 0.24f, 1.00f), true);
			UMaterialInterface* SapphCryst = MakeColorMat(FLinearColor(0.20f, 0.52f, 1.00f), true);
			UMaterialInterface* SaturnGold = MakeColorMat(FLinearColor(0.95f, 0.78f, 0.44f));
			UMaterialInterface* RingCream  = MakeColorMat(FLinearColor(0.90f, 0.84f, 0.68f));
			UMaterialInterface* CrystMats[3] = { CyanCryst, ViolCryst, SapphCryst };

			// 1) Majestic Ringed Saturn + Moon high in the sunlit exoplanet sky
			{
				const FVector2D SkyP = Tee2 + Fwd2 * (HoleDistM + 580.f) + Right2 * 170.f;
				const float SkyY = Hole.Tee.Y + 235.f;
				AddMatShape(TEXT("Sphere"),   SaturnGold, Hq::ToUnreal(SkyP.X, SkyY, SkyP.Y), FVector(120.f), FRotator::ZeroRotator, false);
				AddMatShape(TEXT("Cylinder"), RingCream,  Hq::ToUnreal(SkyP.X, SkyY, SkyP.Y), FVector(270.f, 270.f, 2.2f), FRotator(22.f, CourseYaw + 20.f, 15.f), false);
				const FVector2D MoonP = Tee2 + Fwd2 * (HoleDistM + 480.f) - Right2 * 210.f;
				AddMatShape(TEXT("Sphere"),   Titanium,   Hq::ToUnreal(MoonP.X, Hole.Tee.Y + 190.f, MoonP.Y), FVector(52.f), FRotator::ZeroRotator, false);
			}

			// 2) Real Textured Volcanic Basalt & Dolerite Cliff Formations + Luminous Crystal Clusters
			const TCHAR* BasaltPaths[2] = {
				TEXT("/Game/Megascans/Cliffs/Volcanic_Dolerite_Cliff/volcanic_dolerite_cliff_qegwv_high/StaticMeshes/volcanic_dolerite_cliff_qegwv_high.volcanic_dolerite_cliff_qegwv_high"),
				TEXT("/Game/Megascans/Cliffs/Massive_Nordic_Coastal_Cliff/massive_nordic_coastal_cliff_vdssailfa_high/StaticMeshes/massive_nordic_coastal_cliff_vdssailfa_high.massive_nordic_coastal_cliff_vdssailfa_high"),
			};
			for (int32 r = 0; r < 14; r++)
			{
				const float Side = (r % 2 == 0) ? -1.f : 1.f;
				FVector2D RP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * (0.08f + r * 0.072f)) + Right2 * (Side * (24.f + (r % 3) * 10.f)), Side, 9.f, RP)) continue;
				const float MinY = MinGround9(RP.X, RP.Y, 6.f);
				const float Sc = 2.0f + (r % 4) * 0.65f;
				SpawnStaticAsset(BasaltPaths[r % 2], Hq::ToUnreal(RP.X, MinY - 3.2f, RP.Y), FRotator(0.f, (float)(r * 61 + Seed), 0.f), FVector(Sc, Sc, Sc * 0.95f), true);

				const int32 Spires = 4 + (r % 2);
				for (int32 sp = 0; sp < Spires; sp++)
				{
					// Place glowing crystal clusters on the tee-facing & fairway-facing flanks of each basalt outcrop so they burst visibly from the rock!
					const FVector2D TowardPlay = (-Right2 * Side * 0.85f - Fwd2 * 0.45f).GetSafeNormal();
					const float Spread = (sp - 1.5f) * 3.6f;
					const FVector2D CP = RP + TowardPlay * (7.5f + (sp % 2) * 3.0f) + Fwd2 * Spread;
					const float CY = Hole.HeightAt(CP.X, CP.Y);
					const float H = 5.5f + ((r + sp * 3) % 4) * 2.1f;
					const float W = 1.5f + (sp == 0 ? 0.9f : 0.35f);
					const float Tilt = (sp == 0) ? 10.f : (18.f + sp * 5.f);
					AddMatShape(TEXT("Cone"), CrystMats[(r + sp) % 3],
						Hq::ToUnreal(CP.X, CY + H * 0.42f - 1.2f, CP.Y),
						FVector(W, W, H), FRotator(Tilt, (float)(r * 45 + sp * 95), 0.f), false);
				}
			}

			// 2b) Iconic Glowing Stargate Portal Ring on the left/right mid-ridge (matching Space Hop menu card!)
			{
				const float PortalSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
				FVector2D GP;
				if (FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * 0.52f) + Right2 * (PortalSide * 38.f), PortalSide, 12.f, GP))
				{
					const float GY = MinGround9(GP.X, GP.Y, 10.f);
					constexpr int32 RingSegs = 16;
					const float RingR = 14.f;
					for (int32 rs = 0; rs < RingSegs; rs++)
					{
						const float A = (rs / (float)RingSegs) * 2.f * PI;
						const FVector2D Off = Right2 * (FMath::Cos(A) * RingR);
						const float ZOff = FMath::Sin(A) * RingR + RingR + 1.f;
						AddMatShape(TEXT("Cube"), (rs % 2 == 0) ? Titanium : CyanCryst, Hq::ToUnreal(GP.X + Off.X, GY + ZOff, GP.Y + Off.Y), FVector(2.2f, 4.2f, 4.2f), FRotator(0.f, CourseYaw, FMath::RadiansToDegrees(A)), false);
					}
				}
			}

			// 3) Sleek Glass & Titanium Observatory Domes perched on distant basalt mesas
			for (int32 d = 0; d < 2; d++)
			{
				const float Side = (d == 0) ? -1.f : 1.f;
				FVector2D DP;
				if (!FindSafeSpot(Pin2 + Fwd2 * (28.f + d * 24.f) + Right2 * (Side * 42.f), Side, 12.f, DP)) continue;
				const float GY = MinGround9(DP.X, DP.Y, 9.f);
				AddMatShape(TEXT("Cylinder"), Titanium,  Hq::ToUnreal(DP.X, GY - 0.5f, DP.Y), FVector(16.f, 16.f, 4.5f));
				AddMatShape(TEXT("Sphere"),   ObsGlass,  Hq::ToUnreal(DP.X, GY + 2.2f, DP.Y), FVector(14.5f, 14.5f, 11.5f));
				AddMatShape(TEXT("Cylinder"), CyanCryst, Hq::ToUnreal(DP.X, GY + 2.4f, DP.Y), FVector(15.6f, 15.6f, 0.45f), FRotator::ZeroRotator, false);
			}
		}

		// =====================================================================
		// G. ZOMBIE GARDEN — Mystisk Höst- & Ruinpark i Dagsljus (ZERO cartoon zombies/boxes!)
		// =====================================================================
		else if (Hole.Course == TEXT("zombie-garden"))
		{
			UMaterialInterface* StonePost  = MakeColorMat(FLinearColor(0.38f, 0.38f, 0.37f));
			UMaterialInterface* AmberGlow  = MakeColorMat(FLinearColor(1.00f, 0.68f, 0.16f), true);

			// 1) Authentic Weathered Medieval Stone Ruins & Watchtowers
			const TCHAR* RuinWalls[4] = {
				TEXT("/Game/Smugglers_cove/meshes/structures/SM_fort_01_tower_round.SM_fort_01_tower_round"),
				TEXT("/Game/Smugglers_cove/meshes/structures/SM_fort_01_wall_thin_gate_01.SM_fort_01_wall_thin_gate_01"),
				TEXT("/Game/Smugglers_cove/meshes/structures/SM_fort_01_wall_thick_straight_01.SM_fort_01_wall_thick_straight_01"),
				TEXT("/Game/Smugglers_cove/meshes/structures/SM_fort_01_wall_thick_corner_01.SM_fort_01_wall_thick_corner_01"),
			};
			for (int32 r = 0; r < 6; r++)
			{
				const float Side = (r % 2 == 0) ? -1.f : 1.f;
				FVector2D RP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * (0.16f + r * 0.15f)) + Right2 * (Side * (28.f + (r % 2) * 8.f)), Side, 10.f, RP)) continue;
				const float MinY = MinGround9(RP.X, RP.Y, 6.f);
				if (MinY < Hole.WaterLevel + 0.4f) continue;
				const float Sc = (r % 4 == 0) ? 1.35f : 1.15f;
				SpawnStaticAsset(RuinWalls[r % 4], Hq::ToUnreal(RP.X, MinY - 1.8f, RP.Y), FRotator(0.f, CourseYaw + Side * 28.f + r * 35.f, 0.f), FVector(Sc, Sc, Sc * 1.1f), true);
			}

			// 2) Mossy Granite & Forest Cliff Outcrops + Quixel Japanese Stone Bridge
			const TCHAR* RuinRocks[2] = {
				TEXT("/Game/Megascans/Cliffs/Nordic_Forest_Cliff_Large/nordic_forest_cliff_large_xibldbu_high/StaticMeshes/nordic_forest_cliff_large_xibldbu_high.nordic_forest_cliff_large_xibldbu_high"),
				TEXT("/Game/Megascans/Cliffs/Granite_Cliff/granite_cliff_rivav_high/StaticMeshes/granite_cliff_rivav_high.granite_cliff_rivav_high"),
			};
			for (int32 rk = 0; rk < 7; rk++)
			{
				const float Side = (rk % 2 == 0) ? 1.f : -1.f;
				FVector2D KP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * (0.12f + rk * 0.13f)) + Right2 * (Side * 26.f), Side, 8.f, KP)) continue;
				const float MinY = MinGround9(KP.X, KP.Y, 5.f);
				if (MinY < Hole.WaterLevel - 0.5f) continue;
				const float Sc = 1.8f + (rk % 3) * 0.45f;
				SpawnStaticAsset(RuinRocks[rk % 2], Hq::ToUnreal(KP.X, MinY - 2.4f, KP.Y), FRotator(0.f, CourseYaw + rk * 67.f, 0.f), FVector(Sc, Sc, Sc * 0.85f), true);
			}
			if (!Hole.Bridge.bValid)
			{
				const float BrSide = (Hole.Number % 2 == 0) ? -1.f : 1.f;
				FVector2D BrXZ;
				if (FindSafeSpot(Tee2 + Fwd2 * FMath::Clamp(HoleDistM * 0.45f, 55.f, 130.f) + Right2 * (BrSide * 26.f), BrSide, 10.f, BrXZ))
				{
					const float BrY = FMath::Max(Hole.WaterLevel + 0.40f, Hole.HeightAt(BrXZ.X, BrXZ.Y));
					SpawnFabBridge(Hq::ToUnreal(BrXZ.X, BrY, BrXZ.Y), CourseYaw + (BrSide > 0.f ? -32.f : 32.f), 13.f, 3.6f, true);
				}
			}

			// 3) Overgrown Ferns, Golden-Crimson Autumn Oaks & Warm Glowing Amber Stone Lanterns
			TArray<FTransform> RuinFerns, RuinOaks;
			for (int32 i = 0; i < 16; i++)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				FVector2D LP;
				if (!FindSafeSpot(Tee2 + Fwd2 * (HoleDistM * (0.08f + i * 0.056f)) + Right2 * (Side * (18.f + (i % 3) * 5.f)), Side, 4.5f, LP)) continue;
				const float GY = Hole.HeightAt(LP.X, LP.Y);
				if (GY < Hole.WaterLevel + 0.25f) continue;
				RuinFerns.Add(FTransform(FRotator(0.f, (float)(i * 53), 0.f), Hq::ToUnreal(LP.X, GY - 0.15f, LP.Y), FVector(1.4, 1.4, 1.9f + (i % 3) * 0.5f)));
				if (i % 2 == 0 && (!(Hole.Season.Active || Hole.IsStylizedGolf()) || Hole.IsClearOfPlayable(LP.X, LP.Y, 12.f)))
				{
					AddMatShape(TEXT("Cylinder"), StonePost, Hq::ToUnreal(LP.X, GY + 1.0f, LP.Y), FVector(0.45f, 0.45f, 2.6f));
					AddMatShape(TEXT("Sphere"),   AmberGlow, Hq::ToUnreal(LP.X, GY + 2.45f, LP.Y), FVector(0.68f), FRotator::ZeroRotator, false);
					AddMatShape(TEXT("Cone"),     StonePost, Hq::ToUnreal(LP.X, GY + 2.95f, LP.Y), FVector(1.15f, 1.15f, 0.55f));
				}
				if (i % 2 == 0)
				{
					RuinOaks.Add(FTransform(FRotator(0.f, (float)(i * 77), 0.f), Hq::ToUnreal(LP.X + Right2.X * Side * 6.f, GY - 0.7f, LP.Y + Right2.Y * Side * 6.f), FVector(1.38, 1.38, 20.f + (i % 4) * 3.5f)));
				}
			}
			SpawnSkinnedGrove(TEXT("fern"), RuinFerns, false, false);
			SpawnSkinnedGrove(TEXT("maple"), RuinOaks, true, true);
		}
		// Flush all batched themed biome shapes as InstancedStaticMeshComponents (minimal draw calls & fast hole switches!)
		UMaterialInterface* DefaultWhiteMat = Asset<UMaterialInterface>(TEXT("/Game/SW/M_White.M_White"));
		// The orchard mill shares the same position in both looks. Shapes are batched
		// with course props, have no collision and stay outside the shot corridor.
		if (Hole.IsStylizedGolf())
		{
			const bool Blocks = Hole.bBlock;
			const TCHAR* Round = Blocks ? TEXT("Cube") : TEXT("Sphere");
			const TCHAR* Drum = Blocks ? TEXT("Cube") : TEXT("Cylinder");
			InitBallEdge();
			if (Blocks)
			{
				InitChips();
				for (UActorComponent* Part : HoleParts)
					if (auto* Tree = Cast<UProceduralMeshComponent>(Part); Tree && Tree->ComponentHasTag(TEXT("BlockTree")))
						BreakableTrees.Add({{},INDEX_NONE,Tree->Bounds.GetBox(),Tree->GetComponentTransform(),Tree});
				if (FParse::Param(FCommandLine::Get(),TEXT("HqTreeProbe"))) ProbeTree();
			}
			auto Paint = [&](uint32 RGB) { return MakeColorMat(FLinearColor::FromSRGBColor(FColor::FromHex(FString::Printf(TEXT("%06X"), RGB)))); };
			auto Wood = Paint(0x653947), Cream = Paint(0xFFE7AC), Roof = Paint(0xCB3F33), Gold = Paint(0xFFB32A);
			auto Leaf = Paint(0x207B60), Lime = Paint(0x91BE38), Rock = Paint(0x64647D);
			// The packet's tee is the rear deck. Anchor permanent scenery to
			// the yellow marker, independent of the current player's camera.
			FVector2D BankOrigin = Tee2;
			float Heading = Hole.TeeHeading;
			for (const FHqTeeMarker& Marker : Hole.Tees)
				if (Marker.Id == TEXT("yellow"))
				{
					BankOrigin = FVector2D(Marker.Pos.X, Marker.Pos.Z);
					Heading = Marker.Heading;
					break;
				}
			const FVector2D Axis(FMath::Sin(Heading), -FMath::Cos(Heading));
			const FVector2D Across(-Axis.Y, Axis.X);
			const FRotator Yaw(0, FMath::RadiansToDegrees(FMath::Atan2(Axis.X, -Axis.Y)), 0);
			// Preserve the established framing of the flower, lighthouse and robot.
			if (!Hole.PlayerTees.IsEmpty() && Hole.Course != TEXT("giant-garden") &&
				Hole.Course != TEXT("cliff-coast") && Hole.Course != TEXT("robot-golf"))
			{
				const auto& Start = Hole.PlayerTees[0];
				HqLandmark::Build(Hole, FVector2D(Start.Pos.X, Start.Pos.Z),
					FVector2D(FMath::Sin(Start.Heading), -FMath::Cos(Start.Heading)), Paint, AddMatShape);
			}
			else HqLandmark::Build(Hole, BankOrigin, Axis, Paint, AddMatShape);
			if (Hole.Course == TEXT("autumn-ridge") && Hole.Number == 1)
			for (float Along : {124.f, 131.f, 138.f, 145.f, 152.f, 159.f})
			{
				FVector2D P;
				const FVector2D Candidate = BankOrigin + Axis * Along + Across * (Along * 0.305f);
				if (!Hole.FindClearLandmarkSpot(Candidate, Across, 24.f, P, 40.f)) continue;
				if (!IsSafeSpot(P.X,P.Y,5.f) || !Hole.IsClearOfPlayable(P.X,P.Y,8.f)) continue;
				// Check the full swept area as well as the tower foundation.
				bool Clear = true;
				for (int32 Lateral=-10; Lateral<=10; ++Lateral)
				{
					const FVector2D Q = P - Axis*5.f + Across*Lateral;
					if (!Hole.IsClearOfPlayable(Q.X,Q.Y,12.f)) { Clear=false; break; }
				}
				if (!Clear) continue;
				UE_LOG(LogHq, Display, TEXT("[HQ_MILL] x=%.2f z=%.2f"), P.X, P.Y);
				const FVector Base = Hq::ToUnreal(P.X,Hole.HeightAt(P.X,P.Y),P.Y);
				auto Part = [&](const TCHAR* Shape, UMaterialInterface* Mat, FVector Offset, FVector Size, float Roll = 0.f)
				{
					Offset.Z *= 1.17;
					Size.Z *= 1.17;
					AddMatShape(Shape, Mat, Base + Yaw.RotateVector(Offset * 100.), Size, FRotator(0,Yaw.Yaw,Roll));
				};
				Part(Drum,Cream,{0,0,4},{8,8,14});
				Part(Drum,Wood,{0,0,10.8},{9,9,0.65});
				Part(Drum,Cream,{0,0,13},{7,7,4.2});
				if (Blocks)
				{
					for (int32 J=0; J<5; ++J)
						Part(Drum,Roof,{0,0,15.2+J},{9.-J*1.6,9.-J*1.6,1.05});
				}
				else
				{
					Part(Round,Roof,{0,0,15.2},{9.5,9.5,6.8});
					Part(Drum,Gold,{0,0,15.1},{9.6,9.6,.38});
					Part(Drum,Wood,{0,0,18.9},{.65,.65,2.1});
				}
				Part(Round,Gold,{0,0,20},{1.4,1.4,1.4});
				for (int32 I=0; I<4; ++I)
				{
					const float A = I*90.f + (Blocks ? 31.f : 17.f);
					auto Wing = [&](UMaterialInterface* Mat, FVector Loc, FVector Dims)
					{
						Part(TEXT("Cube"),Mat,FVector(-5,0,13) + FRotator(0,0,A).RotateVector(Loc),Dims,A);
					};
					Wing(Wood,{0,0,4.6},{0.42,0.4,9.2});
					if (Blocks) Wing(Cream,{0,1.05,6.1},{0.28,1.85,6.2});
					else Part(Round,Cream,FVector(-5,0,13) + FRotator(0,0,A).RotateVector(FVector(0,.84,5.8)),{.42,2.6,7.2},A);
					Wing(Roof,{0,1.05,8.9},{0.32,1.94,0.75});
					if (Blocks) for (int32 J=0; J<3; ++J) Wing(Wood,{-0.18,1.05,3.2+J*2.},{0.14,2.,0.15});
				}
				Part(Round,Gold,{-5.3,0,13},{1.7,1.7,1.7});
				Part(TEXT("Cube"),Wood,{-4,0,1.6},{0.4,2.1,4.4});
				break;
			}
			// Trace the actual wet/dry transition rather than laying a straight hedge.
			FRandomStream Bank(913 + 71 * (Hole.Number - 1));
			for (int32 I=-108; I<=108; ++I)
			{
				const float Offset = I*0.52f;
				const float Group = FMath::Sin(Offset*0.83f) + 0.4f*FMath::Cos(Offset*1.41f);
				if (FMath::Abs(Offset)<8.f || Group < (Blocks ? 0.34f : -0.25f)) continue;
				bool Wet = false;
				for (float A=4.f; A<104.f; A+=0.65f)
				{
					const FVector2D P = BankOrigin + Axis*A + Across*Offset;
					const float H = Hole.HeightAt(P.X,P.Y);
					const bool InWater = H < Hole.WaterLevel;
					if (InWater != Wet && A>5 && FMath::Abs(H-Hole.WaterLevel)<1.5f)
					{
						const FVector B = Hq::ToUnreal(P.X,FMath::Max(H,Hole.WaterLevel),P.Y);
						const float ClusterScale = Bank.FRandRange(0.55f,1.55f);
						if (Blocks && Offset > 19.f)
						{
							for (int32 Row=0; Row<3; ++Row)
							{
								const float R = Bank.FRandRange(0.55f,1.35f);
								const FVector RockAt = B + Yaw.RotateVector(FVector(55.*Row, 0., 27.*Row));
								AddMatShape(TEXT("Cube"),Row==2 ? Leaf : Rock,RockAt,FVector(1.1,0.8,0.85)*R,Yaw);
							}
						}
						AddMatShape(Round,I%4 ? Leaf : Rock,B,FVector(1.3,1.7,1.1)*ClusterScale,Yaw,false);
						for (int32 J=0; J<3; ++J)
						{
							const float L = Bank.FRandRange(0.52f,1.25f)*ClusterScale;
							const FVector Stem = B + FVector(Bank.FRandRange(-40,40),Bank.FRandRange(-47,47),L*40.);
							AddMatShape(Round,J ? Lime : Leaf,Stem,{0.22,0.24,L},Yaw,false);
							if (J==0) AddMatShape(Round,I%3 ? Gold : Cream,Stem+FVector(0,0,L*53.),{0.33,0.33,0.42},Yaw,false);
						}
					}
					Wet = InWater;
				}
			}
		}

		for (auto& Pair : ShapeBatches)
		{
			FShapeBatch& B = Pair.Value;
			if (B.Transforms.Num() == 0) continue;
			UStaticMesh* Mesh = Asset<UStaticMesh>(FString::Printf(TEXT("/Engine/BasicShapes/%s.%s"), *B.ShapeName, *B.ShapeName));
			if (!Mesh) continue;
			UInstancedStaticMeshComponent* ISM = NewObject<UInstancedStaticMeshComponent>(this);
			ISM->SetupAttachment(RootComponent);
			ISM->SetMobility(EComponentMobility::Static);
			ISM->SetStaticMesh(Mesh);
			ISM->SetMaterial(0, B.Mat ? B.Mat : DefaultWhiteMat);
			ISM->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			ISM->SetCastShadow(B.bShadow);
			ISM->bAffectDistanceFieldLighting = false;
			ISM->bReceivesDecals = false;
			ISM->SetCanEverAffectNavigation(false);
			ISM->RegisterComponent();
			ISM->AddInstances(B.Transforms, false, false);
			HoleParts.Add(ISM);
		}
	}

	// =========================================================================
	// =========================================================================
	// SWI-151 FAB SHOWCASE PASS — new lightweight Fab packs wired into every
	// fitting course. Not season-gated, so Sommar and Höst both get them.
	// Deleted heavy packs (YunseondoGarden, StarterBundle, ParagonMuriel, KT_Props)
	// are intentionally never referenced.
	// =========================================================================
	if (!(Hole.bBlock && HqThemedWorlds::IsThemedCourse(Hole.Course)))
	{
		const FString CourseF = Hole.Course;
		const FVector2D TeeF(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D PinF(Hole.Pin.X, Hole.Pin.Z);
		const float DistF = FMath::Max(80.f, FVector2D::Distance(TeeF, PinF));
		const FVector2D FwdF = (PinF - TeeF).GetSafeNormal();
		const FVector2D RightF(-FwdF.Y, FwdF.X);
		const float YawF = -FMath::RadiansToDegrees(Hole.TeeHeading);

		auto GroundMin = [&](const FVector2D& P, float R) -> float
		{
			float MinY = Hole.HeightAt(P.X, P.Y);
			for (int32 i = 0; i < 8; i++)
			{
				const float A = i * PI * 0.25f;
				MinY = FMath::Min(MinY, Hole.HeightAt(P.X + FMath::Cos(A) * R, P.Y + FMath::Sin(A) * R));
			}
			return MinY;
		};
		auto LatOf = [&](const FVector2D& P) -> float { return FMath::Abs(FVector2D::DotProduct(P - TeeF, RightF)); };
		auto AlongOf = [&](const FVector2D& P) -> float { return FVector2D::DotProduct(P - TeeF, FwdF); };
		// Dry land, outside the tee corridor, not on top of tee/pin.
		// Doglegs bend away from the straight tee-pin line, so lateral offset alone
		// can still land a prop on the fairway. Use the surface map's fairway distance.
		auto ClearOfPlay = [&](const FVector2D& P, float FootR) -> bool
		{
			float Fw = 99.f, Gr = 99.f, Bk = 99.f, Te = 99.f, Wa = 99.f;
			if (!SampleSurface(P.X, P.Y, Fw, Gr, Bk, Te, Wa)) return true;
			// Surface bytes saturate: fairway distance at +12.7 m, green/bunker norms at 2.55.
			// The old thresholds (Need up to 16, Gr < 3) therefore rejected EVERY point.
			const float Need = FMath::Clamp(FootR * 0.5f, 4.f, 10.f);
			if (Fw < Need || Te < 2.f || Gr < 1.3f) return false;
			// Footprint samples: a wide landmark must not overhang the fairway.
			for (int32 i = 0; i < 8; i++)
			{
				const float A = i * PI * 0.25f;
				float F2 = 99.f, G2 = 99.f, B2 = 99.f, T2 = 99.f, W2 = 99.f;
				if (SampleSurface(P.X + FMath::Cos(A) * FootR, P.Y + FMath::Sin(A) * FootR, F2, G2, B2, T2, W2))
				{
					if (F2 < 2.5f || G2 < 1.1f || T2 < 1.5f) return false;
				}
			}
			return true;
		};
		auto DryFlank = [&](const FVector2D& P, float MinLat, float FootR) -> bool
		{
			if (LatOf(P) < MinLat) return false;
			if (FVector2D::Distance(P, TeeF) < 22.f + FootR) return false;
			if (FVector2D::Distance(P, PinF) < 14.f + FootR) return false;
			if (!ClearOfPlay(P, FootR)) return false;
			return GroundMin(P, FootR) > Hole.WaterLevel + 0.25f;
		};
		auto OpenWater = [&](const FVector2D& P, float R) -> bool
		{
			if (Hole.HeightAt(P.X, P.Y) > Hole.WaterLevel - 0.6f) return false;
			for (int32 i = 0; i < 8; i++)
			{
				const float A = i * PI * 0.25f;
				if (Hole.HeightAt(P.X + FMath::Cos(A) * R, P.Y + FMath::Sin(A) * R) > Hole.WaterLevel - 0.1f) return false;
			}
			return LatOf(P) > 18.f || AlongOf(P) > DistF + 20.f;
		};
		// Place a folder asset on dry flank. Returns true if placed.
		auto PutFlank = [&](const TCHAR* Folder, float Along, float Lat, float Side, float HeightM, float SinkM, float YawAdd,
			const TCHAR* Must = TEXT(""), const TCHAR* ExA = TEXT(""), const TCHAR* ExB = TEXT("")) -> bool
		{
			FVector2D P = TeeF + FwdF * Along + RightF * (Side * Lat);
			const float FootR = FMath::Clamp(HeightM * 0.45f, 2.f, 30.f);
			if (!DryFlank(P, 16.f, FootR))
			{
				bool bFound = false;
				for (float Push = 8.f; Push <= 48.f && !bFound; Push += 8.f)
				{
					const FVector2D Q = P + RightF * (Side * Push);
					if (DryFlank(Q, 16.f, FootR)) { P = Q; bFound = true; }
				}
				if (!bFound) return false;
			}
			const float GY = GroundMin(P, FootR);
			return SpawnFabPick(Folder, Hq::ToUnreal(P.X, GY, P.Y), FRotator(0.f, YawF + YawAdd, 0.f), HeightM, SinkM, Must, ExA, ExB, true);
		};
		auto PutMeshFlank = [&](const TCHAR* Mesh, float Along, float Lat, float Side, float HeightM, float SinkM, float YawAdd) -> bool
		{
			FVector2D P = TeeF + FwdF * Along + RightF * (Side * Lat);
			const float FootR = FMath::Clamp(HeightM * 0.4f, 1.5f, 20.f);
			if (!DryFlank(P, 15.f, FootR))
			{
				bool bFound = false;
				for (float Push = 8.f; Push <= 48.f && !bFound; Push += 8.f)
				{
					const FVector2D Q = P + RightF * (Side * Push);
					if (DryFlank(Q, 15.f, FootR)) { P = Q; bFound = true; }
				}
				if (!bFound) return false;
			}
			const float GY = GroundMin(P, FootR);
			return SpawnMeshAtHeight(Mesh, Hq::ToUnreal(P.X, GY, P.Y), FRotator(0.f, YawF + YawAdd, 0.f), HeightM, SinkM, true);
		};
		auto FindWater = [&](float Along, float Lat, float Side, float R, FVector2D& Out) -> bool
		{
			for (float Extra : { 0.f, 20.f, 40.f, 65.f, 90.f, 120.f })
			{
				const FVector2D P = TeeF + FwdF * Along + RightF * (Side * (Lat + Extra));
				if (OpenWater(P, R)) { Out = P; return true; }
			}
			for (float Extra : { 40.f, 80.f, 130.f })
			{
				const FVector2D P = TeeF + FwdF * (DistF + Extra) + RightF * (Side * Lat);
				if (OpenWater(P, R)) { Out = P; return true; }
			}
			return false;
		};


		// SWI-151 visibility pass: place landmarks in the TEE CAMERA frame (tee heading),
		// not the straight tee->pin line, so dogleg holes keep them inside the 56 deg forward cone.
		const FVector2D CamFwdF(FMath::Sin(Hole.TeeHeading), -FMath::Cos(Hole.TeeHeading));
		const FVector2D CamRightF(-CamFwdF.Y, CamFwdF.X);
		auto CamDry = [&](const FVector2D& P, float FootR) -> bool
		{
			if (FVector2D::Distance(P, TeeF) < 20.f + FootR) return false;
			if (FVector2D::Distance(P, PinF) < 12.f + FootR) return false;
			if (!ClearOfPlay(P, FootR)) return false;
			return GroundMin(P, FootR) > Hole.WaterLevel + 0.25f;
		};
		// Signed camera-lateral Lat (negative = left). Tries the spot, then pushes outward / along.
		auto CamFlankPoint = [&](float Along, float Lat, float FootR, FVector2D& Out) -> bool
		{
			const float Side = Lat < 0.f ? -1.f : 1.f;
			const float Cand[][2] = { {0.f, 0.f}, {0.f, 6.f}, {0.f, 12.f}, {0.f, 18.f}, {0.f, 26.f}, {-12.f, 4.f}, {12.f, 4.f}, {-12.f, 12.f}, {12.f, 12.f}, {0.f, 36.f}, {24.f, 10.f} };
			for (const auto& C : Cand)
			{
				const FVector2D P = TeeF + CamFwdF * (Along + C[0]) + CamRightF * (Lat + Side * C[1]);
				if (CamDry(P, FootR)) { Out = P; return true; }
			}
			return false;
		};
		auto PutCam = [&](const TCHAR* Folder, float Along, float Lat, float HeightM, float SinkM, float YawAdd,
			const TCHAR* Must = TEXT(""), const TCHAR* ExA = TEXT(""), const TCHAR* ExB = TEXT("")) -> bool
		{
			const float FootR = FMath::Clamp(HeightM * 0.4f, 2.f, 26.f);
			FVector2D P;
			if (!CamFlankPoint(Along, Lat, FootR, P)) { UE_LOG(LogTemp, Warning, TEXT("[SWI151] flank miss %s"), Folder); return false; }
			const float GY = GroundMin(P, FootR);
			const bool bOk = SpawnFabPick(Folder, Hq::ToUnreal(P.X, GY, P.Y), FRotator(0.f, YawF + YawAdd, 0.f), HeightM, SinkM, Must, ExA, ExB, true);
			UE_LOG(LogTemp, Warning, TEXT("[SWI151] flank %s ok=%d at %.0f,%.0f"), Folder, bOk ? 1 : 0, P.X, P.Y);
			return bOk;
		};
		auto PutCamMesh = [&](const TCHAR* Mesh, float Along, float Lat, float HeightM, float SinkM, float YawAdd) -> bool
		{
			const float FootR = FMath::Clamp(HeightM * 0.35f, 1.5f, 16.f);
			FVector2D P;
			if (!CamFlankPoint(Along, Lat, FootR, P)) { UE_LOG(LogTemp, Warning, TEXT("[SWI151] flank miss %s"), Mesh); return false; }
			const float GY = GroundMin(P, FootR);
			return SpawnMeshAtHeight(Mesh, Hq::ToUnreal(P.X, GY, P.Y), FRotator(0.f, YawF + YawAdd, 0.f), HeightM, SinkM, true);
		};
		auto CamWaterAt = [&](const FVector2D& P, float R) -> bool
		{
			if (Hole.HeightAt(P.X, P.Y) > Hole.WaterLevel - 0.5f) return false;
			for (int32 i = 0; i < 8; i++)
			{
				const float A = i * PI * 0.25f;
				if (Hole.HeightAt(P.X + FMath::Cos(A) * R, P.Y + FMath::Sin(A) * R) > Hole.WaterLevel - 0.05f) return false;
			}
			return true;
		};
		// Find open water near a camera-frame spot; keeps the result inside the forward cone.
		auto FindCamWater = [&](float Along, float Lat, float R, FVector2D& Out) -> bool
		{
			for (float Rad : { 0.f, 6.f, 12.f, 18.f, 26.f, 36.f, 48.f })
			{
				const int32 N = Rad == 0.f ? 1 : 12;
				for (int32 i = 0; i < N; i++)
				{
					const float A = i * 2.f * PI / N;
					const float D = Along + FMath::Cos(A) * Rad;
					const float L = Lat + FMath::Sin(A) * Rad;
					if (D < 25.f) continue;
					if (FMath::Abs(FMath::Atan2(L, D)) > FMath::DegreesToRadians(26.f)) continue;
					const FVector2D P = TeeF + CamFwdF * D + CamRightF * L;
					if (CamWaterAt(P, R)) { Out = P; return true; }
				}
			}
			return false;
		};
		auto PutCamWaterMesh = [&](const TCHAR* Mesh, float Along, float Lat, float R, float HeightM, float DepthM, float YawAdd) -> bool
		{
			FVector2D W;
			if (!FindCamWater(Along, Lat, R, W)) { UE_LOG(LogTemp, Warning, TEXT("[SWI151] water miss %s"), Mesh); return false; }
			UE_LOG(LogTemp, Warning, TEXT("[SWI151] water %s at %.0f,%.0f"), Mesh, W.X, W.Y);
			return SpawnMeshAtHeight(Mesh, Hq::ToUnreal(W.X, Hole.WaterLevel - DepthM, W.Y), FRotator(0.f, YawF + YawAdd, 0.f), HeightM, 0.f, true);
		};
		auto PutCamWater = [&](const TCHAR* Folder, float Along, float Lat, float R, float HeightM, float DepthM, float YawAdd) -> bool
		{
			FVector2D W;
			if (!FindCamWater(Along, Lat, R, W)) { UE_LOG(LogTemp, Warning, TEXT("[SWI151] water miss %s"), Folder); return false; }
			UE_LOG(LogTemp, Warning, TEXT("[SWI151] water %s at %.0f,%.0f"), Folder, W.X, W.Y);
			return SpawnFabPick(Folder, Hq::ToUnreal(W.X, Hole.WaterLevel - DepthM, W.Y), FRotator(0.f, YawF + YawAdd, 0.f), HeightM, 0.f, TEXT(""), TEXT(""), TEXT(""), true);
		};

		const float HS = (Hole.Number % 2 == 0) ? 1.f : -1.f;
		const int32 HN = Hole.Number;

		// ---------- Flower / plant scatter using one variant per placement ----------
		auto ScatterVar = [&](const TCHAR* Folder, const TCHAR* Var, int32 Count, float Lat0, float LatSpan, float HeightM, float SinkM, float Along0 = 0.08f, float Along1 = 0.95f)
		{
			for (int32 i = 0; i < Count; i++)
			{
				const float Side = (i % 2 == 0) ? -1.f : 1.f;
				const float Frac = Along0 + (Along1 - Along0) * ((float)i / (float)FMath::Max(1, Count - 1));
				const float Lat = Lat0 + (float)((i * 7 + HN) % 5) * (LatSpan / 5.f);
				PutFlank(Folder, DistF * Frac, Lat, Side, HeightM * (0.85f + 0.08f * (i % 4)), SinkM, (float)((i * 47 + HN * 13) % 360), Var);
			}
		};

		if (CourseF == TEXT("candy-land"))
		{
			PutFlank(TEXT("/Game/Fab/Garden/Wisteria_Pergola"), DistF * 0.30f, 24.f, -HS, 3.4f, 0.15f, 90.f, TEXT(""), TEXT("Garden_Base"));
			PutFlank(TEXT("/Game/Fab/Garden/Wisteria_Pergola"), DistF * 0.62f, 26.f, HS, 3.4f, 0.15f, -90.f, TEXT(""), TEXT("Garden_Base"));
			ScatterVar(TEXT("/Game/Fab/Flowers/Bigleaf_Hydrangea"), TEXT("VarC"), 8, 16.f, 10.f, 1.5f, 0.08f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Phlox_Candystrip"), TEXT(""), 6, 15.f, 8.f, 0.7f, 0.05f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Field_Poppy"), TEXT("VarC"), 8, 15.f, 8.f, 0.9f, 0.05f);
			PutMeshFlank(TEXT("/Game/YellowMaiSample/YellowMai_Y015/SM_YellowMai_Y015.SM_YellowMai_Y015"), DistF * 0.22f, 28.f, HS, 5.5f, 0.25f, 20.f);
			PutMeshFlank(TEXT("/Game/YellowMaiSample/YellowMai_Y015/SM_YellowMai_Y015.SM_YellowMai_Y015"), DistF * 0.74f, 30.f, -HS, 6.0f, 0.25f, 140.f);
			PutFlank(TEXT("/Game/Fab/Park/Stone_Fountain"), DistF * 0.46f, 27.f, HS, 2.4f, 0.2f, 0.f);
			PutFlank(TEXT("/Game/Fab/Park/Stone_Bench"), DistF * 0.46f, 32.f, HS, 0.9f, 0.08f, 180.f);
		}
		else if (CourseF == TEXT("giant-garden"))
		{
			ScatterVar(TEXT("/Game/Fab/Flowers/Bird_Of_Paradise"), TEXT("VarA"), 7, 17.f, 12.f, 4.2f, 0.15f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Canna_Lily"), TEXT("VarA"), 7, 16.f, 10.f, 3.6f, 0.15f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Pink_Cordyline"), TEXT("VarD"), 6, 18.f, 10.f, 3.2f, 0.12f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Lucky_Bamboo"), TEXT("VarH"), 5, 16.f, 8.f, 2.8f, 0.1f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Bigleaf_Hydrangea"), TEXT("VarC"), 6, 16.f, 8.f, 1.8f, 0.08f);
			PutFlank(TEXT("/Game/Fab/Palms/Livistona_Fan_Palm"), DistF * 0.35f, 26.f, HS, 9.0f, 0.3f, 0.f, TEXT("LIVISTONA"));
			PutFlank(TEXT("/Game/Fab/Palms/Livistona_Fan_Palm"), DistF * 0.68f, 28.f, -HS, 10.0f, 0.3f, 70.f, TEXT("LIVISTONA"));
			PutMeshFlank(TEXT("/Game/YellowMaiSample/YellowMai_Y015/SM_YellowMai_Y015.SM_YellowMai_Y015"), DistF * 0.52f, 32.f, HS, 7.5f, 0.3f, 40.f);
			PutFlank(TEXT("/Game/Fab/Garden/Wisteria_Pergola"), DistF * 0.18f, 25.f, -HS, 3.6f, 0.15f, 90.f, TEXT(""), TEXT("Garden_Base"));
		}
		else if (CourseF == TEXT("horse-golf"))
		{
			// Gripenberg manor on the raised left ridge overlooking the dogleg fairway, inside the tee view.
			{
				FVector2D P;
				if (!CamFlankPoint(190.f, -64.f, 22.f, P)) P = TeeF + CamFwdF * 190.f + CamRightF * -70.f;
				const float GY = GroundMin(P, 22.f);
				const float BaseY = FMath::Max(GY, Hole.WaterLevel + 0.4f);
				// Replaced Gripenberg chateau with authentic Swedish Falun-Red Horse Estate Barn (SWI-163)
			}
			PutCam(TEXT("/Game/Fab/Horses/Bronze_Statue"), 44.f, -19.f, 3.8f, 0.1f, 100.f);
			PutCam(TEXT("/Game/Fab/Horses/Farm_Wagon"), DistF * 0.50f, 40.f, 3.0f, 0.15f, 30.f);
			PutCam(TEXT("/Game/Fab/Horses/Obstacle_Set"), 45.f, 18.f, 2.4f, 0.05f, 15.f);
			// Show-jump vertical: two standards + pole, scaled up so it reads from the tee
			{
				FVector2D P;
				if (CamFlankPoint(50.f, 19.f, 3.f, P))
				{
					const float GY = GroundMin(P, 3.f);
					const FVector2D A = P - CamFwdF * 1.9f;
					const FVector2D B = P + CamFwdF * 1.9f;
					SpawnMeshAtHeight(TEXT("/Game/PK_Equestrian/Meshes/JumpVertical/SM_Jump_Standard_01.SM_Jump_Standard_01"), Hq::ToUnreal(A.X, GY, A.Y), FRotator(0.f, YawF, 0.f), 2.8f, 0.05f);
					SpawnMeshAtHeight(TEXT("/Game/PK_Equestrian/Meshes/JumpVertical/SM_Jump_Standard_01.SM_Jump_Standard_01"), Hq::ToUnreal(B.X, GY, B.Y), FRotator(0.f, YawF, 0.f), 2.8f, 0.05f);
					SpawnMeshAtHeight(TEXT("/Game/PK_Equestrian/Meshes/JumpVertical/SM_Jump_Pole_3m_01.SM_Jump_Pole_3m_01"), Hq::ToUnreal(P.X, GY + 1.7f, P.Y), FRotator(0.f, YawF, 0.f), 0.18f, 0.f);
				}
			}
			PutCam(TEXT("/Game/Fab/Park/Stone_Fountain"), DistF * 0.26f, -34.f, 3.2f, 0.2f, 0.f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Field_Poppy"), TEXT("VarC"), 6, 16.f, 8.f, 0.8f, 0.05f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Bigleaf_Hydrangea"), TEXT("VarD"), 5, 17.f, 8.f, 1.4f, 0.08f);
		}
		else if (CourseF == TEXT("robot-golf"))
		{
			{
				const FVector2D P = TeeF + FwdF * (DistF + 120.f) - RightF * (HS * 20.f);
				const float GY = FMath::Max(GroundMin(P, 30.f), Hole.WaterLevel + 0.4f);
				SpawnFabPick(TEXT("/Game/Fab/Clubhouses/Solarpunk_Village"), Hq::ToUnreal(P.X, GY, P.Y), FRotator(0.f, YawF + 160.f, 0.f), 22.f, 2.5f, TEXT(""), TEXT(""), TEXT(""), true);
			}
			PutFlank(TEXT("/Game/Fab/Clubhouses/Desert_Courtyard"), DistF * 0.55f, 55.f, HS, 14.f, 1.2f, 90.f);
			PutFlank(TEXT("/Game/Fab/Robots/Delivery_Robot"), DistF * 0.20f, 20.f, -HS, 1.1f, 0.05f, 180.f);
			PutFlank(TEXT("/Game/Fab/Robots/Unitree_Go2"), DistF * 0.38f, 21.f, HS, 0.9f, 0.05f, HS > 0 ? 110.f : -110.f);
			PutMeshFlank(TEXT("/Game/Robot_scout_R_21/Mesh/SK_Robot_scout_R21.SK_Robot_scout_R21"), DistF * 0.64f, 22.f, -HS, 2.4f, 0.05f, 180.f);
			// hovering drone
			{
				const FVector2D P = TeeF + FwdF * (DistF * 0.48f) + RightF * (-HS * 24.f);
				const float GY = Hole.HeightAt(P.X, P.Y);
				SpawnFabPick(TEXT("/Game/Fab/Robots/SciFi_Drone"), Hq::ToUnreal(P.X, GY + 6.5f, P.Y), FRotator(0.f, YawF + 30.f, 0.f), 1.2f, 0.f, TEXT(""), TEXT(""), TEXT(""), true);
			}
			ScatterVar(TEXT("/Game/Fab/Flowers/Lucky_Bamboo"), TEXT("VarA"), 4, 17.f, 6.f, 2.2f, 0.08f);
		}
		else if (CourseF == TEXT("space-hop"))
		{
			// Illustrated golf already has a ringed planet in the landmark batch.
			if (!Hole.IsStylizedGolf())
			{
				const FVector2D P = TeeF + FwdF * (DistF + 620.f) + RightF * 150.f;
				SpawnFabPick(TEXT("/Game/Fab/Space/Saturn"), Hq::ToUnreal(P.X, Hole.Tee.Y + 210.f, P.Y), FRotator(18.f, YawF + 20.f, 8.f), 150.f, 0.f, TEXT(""), TEXT("Mimas"), TEXT("Enceladus"), false);
			}
			PutFlank(TEXT("/Game/Fab/Space/Scifi_Spaceship"), DistF * 0.40f, 42.f, -HS, 6.5f, 0.3f, 25.f);
			PutMeshFlank(TEXT("/Game/StarSparrow/Meshes/Examples/SM_StarSparrow01.SM_StarSparrow01"), DistF * 0.70f, 46.f, HS, 4.5f, 0.2f, -30.f);
			PutFlank(TEXT("/Game/Fab/Space/Space_Dome"), DistF * 0.58f, 48.f, -HS, 8.f, 0.4f, 0.f, TEXT(""), TEXT("Background"));
			PutFlank(TEXT("/Game/Fab/Space/Rover"), DistF * 0.24f, 24.f, HS, 2.2f, 0.1f, 40.f);
			PutFlank(TEXT("/Game/Fab/Space/MMSEV"), DistF * 0.82f, 36.f, -HS, 4.5f, 0.3f, 15.f);
			PutFlank(TEXT("/Game/Fab/Space/Asteroid"), DistF * 0.30f, 34.f, HS, 5.5f, 1.2f, 0.f);
			PutFlank(TEXT("/Game/Fab/Space/Asteroid"), DistF * 0.66f, 38.f, -HS, 7.0f, 1.6f, 80.f);
			// Disabled flat Scifi_Buildings facade card so real 3D StarSparrow fleet, Saturn, Space Dome & Alien Crystals own the horizon
		}
		else if (CourseF == TEXT("zombie-garden"))
		{
			// Halloween props in the foreground tee flanks, in the tee camera frame.
			// Scarecrow folder: Plane_005_Scarecrow_0 IS the scarecrow figure; only the Wheat field mesh is excluded.
			ScatterVar(TEXT("/Game/Fab/Halloween/Pumpkin_Scan"), TEXT(""), 8, 16.f, 8.f, 0.9f, 0.05f);
			PutCam(TEXT("/Game/Fab/Halloween/Pumpkin_Scan"), 28.f, -16.f, 1.9f, 0.0f, 20.f);
			PutCam(TEXT("/Game/Fab/Halloween/Pumpkin_Scan"), 34.f, -20.f, 1.7f, 0.0f, 140.f);
			PutCam(TEXT("/Game/Fab/Halloween/Pumpkin_Scan"), 40.f, -15.f, 1.8f, 0.0f, 60.f);
			PutCam(TEXT("/Game/Fab/Halloween/Pumpkin_Scan"), 32.f, 17.f, 1.9f, 0.0f, 80.f);
			PutCamMesh(TEXT("/Game/HalloweenPumpkin/Mesh/SK_Pumpkin.SK_Pumpkin"), 38.f, 20.f, 2.0f, 0.0f, 180.f);
			PutCamMesh(TEXT("/Game/HalloweenPumpkin/Mesh/SK_Pumpkin.SK_Pumpkin"), 46.f, -19.f, 1.8f, 0.0f, 150.f);
			PutCam(TEXT("/Game/Fab/Halloween/Scarecrow"), 48.f, 19.f, 4.4f, 0.0f, 180.f, TEXT(""), TEXT("Wheat"), TEXT(""));
			PutCam(TEXT("/Game/Fab/Halloween/Latin_Cross"), 42.f, -19.f, 2.6f, 0.0f, 10.f);
			PutCam(TEXT("/Game/Fab/Halloween/Slate_Headstone"), 44.f, -16.f, 2.2f, 0.0f, 0.f);
			PutCam(TEXT("/Game/Fab/Halloween/Round_Headstone"), 50.f, -20.f, 2.2f, 0.0f, 8.f);
			PutCam(TEXT("/Game/Fab/Halloween/Wooden_Cross"), 51.f, 16.f, 2.5f, 0.0f, -6.f);
			PutCam(TEXT("/Game/Fab/Halloween/Fallen_Headstone"), 41.f, 15.f, 1.6f, 0.0f, 25.f);
			PutCam(TEXT("/Game/Fab/Halloween/Railing"), 55.f, -22.f, 1.8f, 0.05f, 90.f);
			PutFlank(TEXT("/Game/Fab/Ruins/Stone_Archway"), DistF * 0.72f, 44.f, -HS, 9.0f, 0.6f, 90.f);
			PutFlank(TEXT("/Game/Fab/Castles/Medieval_Tower"), DistF * 0.62f, 58.f, HS, 20.f, 1.5f, 0.f);
		}
		else if (CourseF == TEXT("pirate-island"))
		{
			// Kraken + sloop in the open water of the tee pond / sea inside the forward cone, scaled as epic landmarks.
			PutCamWaterMesh(TEXT("/Game/Kraken/Meshes/KRAKEN.KRAKEN"), 34.f, -34.f, 3.f, 7.5f, 1.1f, 145.f);
			PutCamWater(TEXT("/Game/Fab/Coast/Sailing_Sloop"), 56.f, -28.f, 3.5f, 15.5f, 0.4f, 70.f);
			PutCam(TEXT("/Game/Fab/Pirate/Cannon_Wood_02"), 70.f, 28.f, 1.8f, 0.08f, -90.f);
			PutCam(TEXT("/Game/Fab/Pirate/Treasure_Chest"), 40.f, 22.f, 1.1f, 0.05f, 30.f);
			PutCam(TEXT("/Game/Fab/Pirate/Wooden_Boat"), 60.f, 30.f, 1.4f, 0.1f, 70.f);
		}
		else if (CourseF == TEXT("cliff-coast"))
		{
			// Built in dedicated HqCliffCoast::Build (Megascans cliffs/sea stacks, architectural lighthouse & cottage, sailing sloops)
		}
		else if (CourseF == TEXT("magic-golf"))
		{
			// Dedicated animated fantasy / 4-style vertical slice built in HqMagicGolf::Build
		}
		else if (CourseF == TEXT("dino-safari"))
		{
			ScatterVar(TEXT("/Game/Fab/Flowers/Bird_Of_Paradise"), TEXT("VarC"), 5, 18.f, 10.f, 3.8f, 0.15f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Canna_Lily"), TEXT("VarB"), 4, 17.f, 8.f, 3.2f, 0.12f);
			PutFlank(TEXT("/Game/Fab/Palms/Livistona_Fan_Palm"), DistF * 0.40f, 28.f, HS, 10.f, 0.3f, 0.f, TEXT("LIVISTONA"));
		}
		else if (CourseF == TEXT("old-heath"))
		{
			// Built in dedicated HqOldHeath::Build (Scottish castle ruins, standing stones, dry-stone walls, heather & pines)
		}
		else if (CourseF == TEXT("__disabled_legacy_old_heath__"))
		{
			// HISTORIC SCOTTISH STONE CASTLE RUINS prominently framed on the highland crest in Tee 1 vista!
			PutCam(TEXT("/Game/Fab/Castles/Medieval_Tower"),     FMath::Clamp(DistF * 0.78f, 150.f, 225.f),  52.f, 34.f, 2.2f, 24.f);
			PutCam(TEXT("/Game/Fab/Castles/Medieval_Gatehouse"), FMath::Clamp(DistF * 0.88f, 175.f, 250.f), -48.f, 24.f, 1.8f, 85.f);
			PutCam(TEXT("/Game/Fab/Ruins/Stone_Archway"),        FMath::Clamp(DistF * 0.52f, 95.f,  145.f),  36.f, 10.f, 0.8f, 75.f);
			PutFlank(TEXT("/Game/Fab/Park/Stone_Bench"), DistF * 0.18f, 20.f, -HS, 0.9f, 0.06f, 90.f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Field_Poppy"), TEXT("VarE"), 4, 16.f, 8.f, 0.75f, 0.05f);
		}
		else if (CourseF == TEXT("autumn-ridge"))
		{
			// Built in dedicated HqAutumnRidge::Build (alpine peaks, Megascans waterfall gorge, stone arch bridge, autumn forest)
		}
		else if (CourseF == TEXT("parkland"))
		{
			const TCHAR* Manor = (HN % 3 == 0) ? TEXT("/Game/Fab/Clubhouses/Karlova_Koruna")
				: (HN % 3 == 1) ? TEXT("/Game/Fab/Clubhouses/Brissac")
				: TEXT("/Game/Fab/Clubhouses/Mirwart_Castle");
			{
				const FVector2D P = TeeF + FwdF * (DistF + 110.f) + RightF * (HS * 36.f);
				const float GY = FMath::Max(GroundMin(P, 24.f), Hole.WaterLevel + 0.4f);
				SpawnFabPick(Manor, Hq::ToUnreal(P.X, GY, P.Y), FRotator(0.f, YawF + 180.f, 0.f), 22.f, 3.0f, TEXT(""), TEXT(""), TEXT(""), true);
			}
			if (HN % 2 == 0)
			{
				const FVector2D P = TeeF + FwdF * (DistF + 150.f) - RightF * (HS * 70.f);
				const float GY = FMath::Max(GroundMin(P, 30.f), Hole.WaterLevel + 0.4f);
				SpawnFabPick(TEXT("/Game/Fab/Clubhouses/French_Chateau"), Hq::ToUnreal(P.X, GY, P.Y), FRotator(0.f, YawF + 200.f, 0.f), 24.f, 3.5f, TEXT(""), TEXT("Sky"), TEXT(""), true);
			}
			PutFlank(TEXT("/Game/Fab/Park/Stone_Fountain"), DistF * 0.42f, 30.f, -HS, 2.8f, 0.2f, 0.f);
			PutFlank(TEXT("/Game/Fab/Park/Stone_Bench"), DistF * 0.42f, 35.f, -HS, 0.9f, 0.06f, 180.f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Bigleaf_Hydrangea"), TEXT("VarC"), 5, 17.f, 8.f, 1.5f, 0.08f);
			ScatterVar(TEXT("/Game/Fab/Flowers/Field_Poppy"), TEXT("VarC"), 5, 16.f, 7.f, 0.8f, 0.05f);

			// Removed primitive Cone/Cube/Plane waterfall that clamped into long holes.

			// LAYERED 4K PHOTOGRAMMETRY ALPINE PEAKS framing the far Golden Valley horizon (deeply grounded, zero floating!)
			if (UStaticMesh* PeakMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Fab/Mountains/Snow_Mountain_Peak/Snow_Mountain_Peak.Snow_Mountain_Peak"), nullptr, LOAD_NoWarn | LOAD_Quiet))
			{
				UHierarchicalInstancedStaticMeshComponent* AlpineH = AddPlants(PeakMesh, 0.f, 0.f);
				AlpineH->SetCastShadow(false);
				const FBox PB = PeakMesh->GetBoundingBox();
				const double Pz = FMath::Max(10.0, PB.Max.Z - PB.Min.Z);
				const double Pxy = FMath::Max(10.0, FMath::Max(PB.Max.X - PB.Min.X, PB.Max.Y - PB.Min.Y));
				TArray<FTransform> PX;
				const float ValleyBaseY = FMath::Max(Hole.Pin.Y - 12.f, Hole.WaterLevel - 2.f);
				const float Offsets[5][3] = {
					{ -540.f, 780.f, 370.f },
					{ -140.f, 960.f, 460.f },
					{  280.f, 880.f, 420.f },
					{  680.f, 920.f, 385.f },
					{ -920.f, 900.f, 340.f },
				};
				for (int32 Pi = 0; Pi < 5; Pi++)
				{
					const FVector2D WP = TeeF + FwdF * (DistF + Offsets[Pi][1]) + RightF * Offsets[Pi][0];
					const float TH = Offsets[Pi][2] * (Hole.IsReferenceStand() ? (Pi == 2 ? 0.77f : 0.61f) : 1.f);
					const float TW = TH * (Hole.IsReferenceStand() ? 4.8f : 3.1f);
					const double Sz = (TH * 100.0) / Pz;
					const double Sxy = (TW * 100.0) / Pxy;
					FVector At = Hq::ToUnreal(WP.X, ValleyBaseY - TH * 0.36f, WP.Y);
					At.Z += -PB.Min.Z * Sz;
					PX.Add(FTransform(FRotator(0.f, YawF + Pi * 53.f, 0.f), At, FVector(Sxy, Sxy * 0.92, Sz)));
				}
				AlpineH->AddInstances(PX, false, true, false);
				AlpineH->MarkRenderStateDirty();
			}
		}
	}


	// 12. Cart path is owned exclusively by HqCourseArch::BuildPath (never two paths per hole).

	// =========================================================================
	// 13. ROCKY COBBLESTONE CREEK RAVINE (GSPro Image 4 valley crossing!)
	// =========================================================================
	if (Hole.SurfaceRes > 0 && Hole.Arch.HasFeature(TEXT("rocky-creek-ravine")))
	{
		UProceduralMeshComponent* Ravine = NewObject<UProceduralMeshComponent>(this);
		Ravine->SetupAttachment(RootComponent);
		Ravine->SetMobility(EComponentMobility::Static);
		Ravine->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Ravine->SetCastShadow(true);
		Ravine->bUseAsyncCooking = true;
		Ravine->RegisterComponent();
		HoleParts.Add(Ravine);

		TArray<FVector> CV, CN;
		TArray<FVector2D> CUv;
		TArray<int32> CT;
		FRandomStream CrkDice(Hole.Number * 1973 + 11);

		auto EmitBoulder = [&](float X, float Z, float RxM, float RzM, float Hm, float YawRad)
		{
			const float Cy = FMath::Cos(YawRad), Sy = FMath::Sin(YawRad);
			constexpr int32 Rings = 4;
			constexpr int32 Secs = 7;
			const float Sd = CrkDice.FRandRange(0.f, 40.f);
			TArray<FVector> G;
			G.SetNum((Rings + 1) * (Secs + 1));
			const float BaseY = Hole.HeightAt(X, Z);
			for (int32 R = 0; R <= Rings; R++)
			{
				const float Fr = (float)R / (float)Rings;
				const float Rp = (R == Rings) ? 0.12f : FMath::Sin((1.f - Fr * 0.85f) * UE_HALF_PI);
				const float Hp = FMath::Pow(Fr, 0.58f);
				for (int32 S2 = 0; S2 <= Secs; S2++)
				{
					const float Ang = ((float)(S2 % Secs) / (float)Secs) * UE_TWO_PI;
					const float J = 0.78f + 0.28f * FMath::Sin(Ang * 3.f + Sd) + 0.14f * FMath::Cos(Ang * 5.f - Sd);
					const float Lx = FMath::Cos(Ang) * RxM * Rp * J;
					const float Lz = FMath::Sin(Ang) * RzM * Rp * J;
					const float Wx = X + Lx * Cy - Lz * Sy;
					const float Wz = Z + Lx * Sy + Lz * Cy;
					const float Wy = Hole.HeightAt(Wx, Wz) - 0.35f + (Hm + 0.35f) * Hp;
					G[R * (Secs + 1) + S2] = Hq::ToUnreal(Wx, Wy, Wz);
				}
			}
			const FVector CenterU = Hq::ToUnreal(X, BaseY - 0.45f, Z);
			const int32 Str = Secs + 1;
			auto Tri = [&](const FVector& P0, const FVector& P1, const FVector& P2)
			{
				FVector A = P0, B = P1, C3 = P2;
				FVector F = FVector::CrossProduct(C3 - A, B - A);
				if (FVector::DotProduct(F, ((A + B + C3) / 3.f) - CenterU) < 0.f) { Swap(B, C3); F = -F; }
				const FVector N = F.GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
				const int32 V0 = CV.Num();
				CV.Append({ A, B, C3 }); CN.Append({ N, N, N });
				CUv.Append({ FVector2D(0, 0), FVector2D(1, 0), FVector2D(0.5f, 1) });
				CT.Append({ V0, V0 + 1, V0 + 2 });
			};
			for (int32 R = 0; R < Rings; R++)
			for (int32 S2 = 0; S2 < Secs; S2++)
			{
				Tri(G[R * Str + S2], G[R * Str + S2 + 1], G[(R + 1) * Str + S2]);
				Tri(G[R * Str + S2 + 1], G[(R + 1) * Str + S2 + 1], G[(R + 1) * Str + S2]);
			}
			const FVector Apex = Hq::ToUnreal(X, BaseY + Hm * 0.96f, Z);
			for (int32 S2 = 0; S2 < Secs; S2++) Tri(G[Rings * Str + S2], G[Rings * Str + S2 + 1], Apex);
		};

		const float HoleDist = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
		const float CrossFwd = FMath::Clamp(HoleDist * 0.44f, 68.f, 155.f);
		const float DiagSlope = (Hole.Number % 2 == 0) ? 0.36f : -0.36f;
		// Scatter 85 river cobblestones & flanking boulders along a meandering diagonal valley ravine
		for (int32 K = 0; K < 132; K++)
		{
			const float SideM = FMath::Lerp(-44.f, 44.f, (float)K / 131.f) + CrkDice.FRandRange(-1.4f, 1.4f);
			const float Meander = 6.5f * FMath::Sin(SideM * 0.11f + Hole.Number);
			const float BankOff = CrkDice.FRandRange(-3.2f, 3.2f);
			const float FwdM = CrossFwd + SideM * DiagSlope + Meander + BankOff;
			const float X = Hole.Tee.X + C * SideM + S * FwdM;
			const float Z = Hole.Tee.Z + S * SideM - C * FwdM;
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
			if (Gr < 1.35f || Te < 18.f || Bk < 1.15f) continue;
			const bool bFlank = FMath::Abs(SideM) > 15.f || FMath::Abs(BankOff) > 1.8f;
			const float Rx = bFlank ? CrkDice.FRandRange(1.5f, 3.2f) : CrkDice.FRandRange(0.85f, 1.75f);
			const float Rz = bFlank ? CrkDice.FRandRange(1.2f, 2.6f) : CrkDice.FRandRange(0.70f, 1.45f);
			const float Hm = bFlank ? CrkDice.FRandRange(1.05f, 2.35f) : CrkDice.FRandRange(0.45f, 0.95f);
			EmitBoulder(X, Z, Rx, Rz, Hm, CrkDice.FRandRange(0.f, UE_TWO_PI));
		}
		if (CV.Num() > 0)
		{
			const TArray<FVector2D> EmptyUv; const TArray<FLinearColor> EmptyCol; const TArray<FProcMeshTangent> EmptyTan;
			Ravine->CreateMeshSection_LinearColor(0, CV, CT, CN, CUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
			if (UMaterialInterface* RM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Rock.M_Rock"))) Ravine->SetMaterial(0, RM);
		}
	}

	// =========================================================================
	// 14. BOULDER-STREWN HILLSIDE (GSPro Image 2 rocky flank beside cart path!)
	// =========================================================================
	if (!Hole.bBlock && Hole.Course != TEXT("block-kingdom") && Hole.Course != TEXT("block-valley") && Hole.SurfaceRes > 0 && Hole.Arch.HasFeature(TEXT("boulder-hillside")))
	{
		UProceduralMeshComponent* Boulders = NewObject<UProceduralMeshComponent>(this);
		Boulders->SetupAttachment(RootComponent);
		Boulders->SetMobility(EComponentMobility::Static);
		Boulders->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Boulders->SetCastShadow(true);
		Boulders->bUseAsyncCooking = true;
		Boulders->RegisterComponent();
		HoleParts.Add(Boulders);

		TArray<FVector> BV, BN;
		TArray<FVector2D> BUv;
		TArray<int32> BT;
		FRandomStream BDice(Hole.Number * 2687 + 53);

		auto EmitRock = [&](float X, float Z, float RxM, float RzM, float Hm, float YawRad)
		{
			const float Cy = FMath::Cos(YawRad), Sy = FMath::Sin(YawRad);
			constexpr int32 Rings = 4;
			constexpr int32 Secs = 8;
			const float Sd = BDice.FRandRange(0.f, 40.f);
			TArray<FVector> G;
			G.SetNum((Rings + 1) * (Secs + 1));
			const float BaseY = Hole.HeightAt(X, Z);
			for (int32 R = 0; R <= Rings; R++)
			{
				const float Fr = (float)R / (float)Rings;
				const float Rp = (R == Rings) ? 0.14f : FMath::Pow(1.f - Fr * 0.84f, 0.45f);
				const float Hp = FMath::Pow(Fr, 0.54f);
				for (int32 S2 = 0; S2 <= Secs; S2++)
				{
					const float Ang = ((float)(S2 % Secs) / (float)Secs) * UE_TWO_PI;
					const float J = 0.76f + 0.28f * FMath::Sin(Ang * 3.f + Sd) + 0.16f * FMath::Cos(Ang * 5.f - Sd);
					const float Lx = FMath::Cos(Ang) * RxM * Rp * J;
					const float Lz = FMath::Sin(Ang) * RzM * Rp * J;
					const float Wx = X + Lx * Cy - Lz * Sy;
					const float Wz = Z + Lx * Sy + Lz * Cy;
					const float Wy = Hole.HeightAt(Wx, Wz) - 0.75f + (Hm + 0.75f) * Hp;
					G[R * (Secs + 1) + S2] = Hq::ToUnreal(Wx, Wy, Wz);
				}
			}
			const FVector CenterU = Hq::ToUnreal(X, BaseY - 0.85f, Z);
			const int32 Str = Secs + 1;
			auto Tri = [&](const FVector& P0, const FVector& P1, const FVector& P2)
			{
				FVector A = P0, B = P1, C3 = P2;
				FVector F = FVector::CrossProduct(C3 - A, B - A);
				if (FVector::DotProduct(F, ((A + B + C3) / 3.f) - CenterU) < 0.f) { Swap(B, C3); F = -F; }
				const FVector N = F.GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
				const int32 V0 = BV.Num();
				BV.Append({ A, B, C3 }); BN.Append({ N, N, N });
				BUv.Append({ FVector2D(0, 0), FVector2D(1, 0), FVector2D(0.5f, 1) });
				BT.Append({ V0, V0 + 1, V0 + 2 });
			};
			for (int32 R = 0; R < Rings; R++)
			for (int32 S2 = 0; S2 < Secs; S2++)
			{
				Tri(G[R * Str + S2], G[R * Str + S2 + 1], G[(R + 1) * Str + S2]);
				Tri(G[R * Str + S2 + 1], G[(R + 1) * Str + S2 + 1], G[(R + 1) * Str + S2]);
			}
			const FVector Apex = Hq::ToUnreal(X, BaseY + Hm * 0.96f, Z);
			for (int32 S2 = 0; S2 < Secs; S2++) Tri(G[Rings * Str + S2], G[Rings * Str + S2 + 1], Apex);
		};

		const float HoleDist = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
		const float FlankSign = (Hole.Number % 2 == 0) ? 1.f : -1.f;
		for (int32 CIdx = 0; CIdx < 24; CIdx++)
		{
			const float FwdM = FMath::Lerp(34.f, FMath::Min(HoleDist - 14.f, 235.f), (float)CIdx / 23.f) + BDice.FRandRange(-4.f, 4.f);
			for (float LatM = 17.5f; LatM <= 36.f; LatM += 2.2f)
			{
				const float X = Hole.Tee.X + C * (FlankSign * LatM) + S * FwdM;
				const float Z = Hole.Tee.Z + S * (FlankSign * LatM) - C * FwdM;
				float Fw, Gr, Bk, Te, Wa;
				if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
				if (Fw < 3.5f || Gr < 1.35f || Bk < 1.25f || Wa < 1.18f || Te < 15.f) continue;
				const float Rx = BDice.FRandRange(1.8f, 4.2f);
				const float Rz = BDice.FRandRange(1.3f, 3.0f);
				const float Hm = BDice.FRandRange(1.0f, 2.5f);
				EmitRock(X, Z, Rx, Rz, Hm, BDice.FRandRange(0.f, UE_TWO_PI));
				// Companion smaller rock nestled beside it
				EmitRock(X + BDice.FRandRange(-2.5f, 2.5f), Z + BDice.FRandRange(-2.5f, 2.5f), Rx * 0.52f, Rz * 0.52f, Hm * 0.55f, BDice.FRandRange(0.f, UE_TWO_PI));
				break;
			}
		}
		if (BV.Num() > 0)
		{
			const TArray<FVector2D> EmptyUv; const TArray<FLinearColor> EmptyCol; const TArray<FProcMeshTangent> EmptyTan;
			Boulders->CreateMeshSection_LinearColor(0, BV, BT, BN, BUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
			if (UMaterialInterface* RM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Rock.M_Rock"))) Boulders->SetMaterial(0, RM);
		}
	}

	// =========================================================================
	// 15. WILDFLOWER & GOLDEN FESCUE FOREGROUND BANKS (GSPro Images 1 & 3!)
	// =========================================================================
	if (!Hole.bBlock && !Hole.bCartoon && Hole.Course != TEXT("block-kingdom") && Hole.Course != TEXT("block-valley") && Hole.SurfaceRes > 0 && Hole.Arch.HasFeature(TEXT("wildflower-fescue-bank")) && Hole.Course != TEXT("old-heath"))
	{
		UProceduralMeshComponent* Fescue = NewObject<UProceduralMeshComponent>(this);
		Fescue->SetupAttachment(RootComponent);
		Fescue->SetMobility(EComponentMobility::Static);
		Fescue->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Fescue->SetCastShadow(false);
		Fescue->bUseAsyncCooking = true;
		Fescue->RegisterComponent();
		HoleParts.Add(Fescue);

		TArray<FVector> FV, FN;
		TArray<FVector2D> FUv;
		TArray<int32> FT;
		FRandomStream WfDice(Hole.Number * 3181 + 71);
		const float HoleSpanM = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
		const float StepM = Hole.bAutumn ? 2.6f : 3.2f;
		const int32 MaxTufts = 0; // Replaced by GPU-instanced PlaceGrass (no hole-length cap!)
		int32 Tufts = 0;
		for (float FwdM = 8.f; FwdM <= HoleSpanM + 58.f && Tufts < MaxTufts; FwdM += StepM)
		for (float SideM = -62.f; SideM <= 62.f && Tufts < MaxTufts; SideM += StepM)
		{
			if (FMath::Abs(SideM) < 10.5f && FwdM < 34.f) continue;
			const float X = Hole.Tee.X + C * (SideM + WfDice.FRandRange(-1.1f, 1.1f)) + S * (FwdM + WfDice.FRandRange(-1.1f, 1.1f));
			const float Z = Hole.Tee.Z + S * (SideM + WfDice.FRandRange(-1.1f, 1.1f)) - C * (FwdM + WfDice.FRandRange(-1.1f, 1.1f));
			float Fw, Gr, Bk, Te, Wa;
			if (!SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa)) continue;
			const float Y = Hole.HeightAt(X, Z);
			if (Y < Hole.WaterLevel - 0.04f) continue;
			const bool bPondBank = (Wa >= 0.965f && Wa <= 1.38f && Fw > 1.6f && Te > 5.0f && Gr > 1.18f);
			const bool bOuterRough = (Fw >= 2.6f && Fw <= 32.f && Te > 7.5f && Gr > 1.18f && Bk > 1.06f && Wa > 1.02f);
			if (!bPondBank && !bOuterRough) continue;
			const float Drift = FMath::Sin(X * 0.11f + Z * 0.085f) * FMath::Cos(X * 0.072f - Z * 0.095f);
			if (!bPondBank && Drift < -0.22f) continue;
			if (bPondBank && Drift < -0.45f) continue;
			const FVector CenterU = Hq::ToUnreal(X, Y, Z);
			const int32 Blades = bPondBank ? 8 : 7;
			for (int32 B = 0; B < Blades; B++)
			{
				const float Ang = WfDice.FRandRange(0.f, UE_TWO_PI);
				const float Rad = WfDice.FRandRange(0.f, 82.f);
				const float H = bPondBank ? WfDice.FRandRange(44.f, 86.f) : WfDice.FRandRange(30.f, 64.f);
				const float Lean = WfDice.FRandRange(16.f, 42.f);
				const float W = WfDice.FRandRange(6.5f, 11.5f);
				const FVector Base = CenterU + FVector(FMath::Cos(Ang) * Rad, FMath::Sin(Ang) * Rad, -4.f);
				const FVector Mid = Base + FVector(FMath::Cos(Ang) * Lean * 0.45f, FMath::Sin(Ang) * Lean * 0.45f, H * 0.56f);
				const FVector Tip = Base + FVector(FMath::Cos(Ang) * Lean, FMath::Sin(Ang) * Lean, H);
				const FVector Side(-FMath::Sin(Ang) * W, FMath::Cos(Ang) * W, 0.f);
				const FVector N(FMath::Cos(Ang), FMath::Sin(Ang), 0.55f);
				const int32 V0 = FV.Num();
				FV.Append({ Base - Side, Base + Side, Mid - Side * 0.65f, Mid + Side * 0.65f, Tip });
				for (int32 q = 0; q < 5; q++) FN.Add(N.GetSafeNormal());
				FUv.Append({ FVector2D(0, 0), FVector2D(1, 0), FVector2D(0, 0.55f), FVector2D(1, 0.55f), FVector2D(0.5f, 1.f) });
				FT.Append({ V0, V0 + 1, V0 + 2, V0 + 1, V0 + 3, V0 + 2, V0 + 2, V0 + 3, V0 + 4 });
			}
			Tufts++;
		}
		if (FV.Num() > 0)
		{
			const TArray<FVector2D> EmptyUv; const TArray<FLinearColor> EmptyCol; const TArray<FProcMeshTangent> EmptyTan;
			Fescue->CreateMeshSection_LinearColor(0, FV, FT, FN, FUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
			if (UMaterialInterface* GM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Grass.M_Grass")))
			{
				UMaterialInstanceDynamic* FM = UMaterialInstanceDynamic::Create(GM, this);
				FM->SetScalarParameterValue(TEXT("R"), Hole.bAutumn ? 0.34f : 0.095f);
				FM->SetScalarParameterValue(TEXT("G"), Hole.bAutumn ? 0.23f : 0.165f);
				FM->SetScalarParameterValue(TEXT("B"), Hole.bAutumn ? 0.052f : 0.036f);
				Fescue->SetMaterial(0, FM);
			}
		}
	}

	// =========================================================================
	// 16. HORIZON MOUNTAIN BACKDROP (TRUE 3D STEPPED VOXEL MOUNTAINS IN BLOCK WORLDS!)
	// =========================================================================
	const bool bBlockMtnWorld = (Hole.bBlock && Hole.Course != TEXT("block-kingdom") && Hole.Course != TEXT("block-valley"));
	if (Hole.Course == TEXT("block-kingdom") && !Hole.bCartoon) { /* Fine-scale voxel alpine mountains built in HqBlockKingdom::Build */ }
	else if (bBlockMtnWorld)
	{
		// ZERO smooth Snow_Mountain_Peak or smooth MtnRidge in Block worlds!
		// Build a monumental multi-layered stepped 3D voxel mountain range wrapping the horizon.
		const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
		const FVector2D FwdMtn = (Pin2D - Tee2D).GetSafeNormal();
		const FVector2D RightMtn(-FwdMtn.Y, FwdMtn.X);
		const float HoleDist = FVector2D::Distance(Tee2D, Pin2D);
		const float CourseYawM = -FMath::RadiansToDegrees(Hole.TeeHeading);
		const float BaseY = FMath::Min(Hole.Tee.Y, Hole.Pin.Y) - 18.f;
		// Retain the course skyline beyond the voxel foreground. Coastal worlds
		// need open water, while the ridge keeps its snow and the heath stays low.
		const auto& Frame = GetHqWorldFrame(Hole.Course);
		const bool Alpine = Frame.bUseAlpineRing;
		float Relief = 0.55f;
		switch (Frame.Skyline)
		{
			case EHqSkylineKind::AlpineRocky: Relief = 1.f; break;
			case EHqSkylineKind::CoastalOceanCliffs: Relief = 0.f; break;
			case EHqSkylineKind::HeatherMoors: Relief = .20f; break;
			case EHqSkylineKind::RollingPastureWoodland: Relief = .28f; break;
			case EHqSkylineKind::CrateredAlienMesas: Relief = .88f; break;
			case EHqSkylineKind::VolcanicJungleCaldera: Relief = .74f; break;
			default: break;
		}

		UStaticMesh* VoxCube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		UMaterialInterface* BasicMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		auto MakeMtnMat = [&](const FColor& C) -> UMaterialInterface*
		{
			if (!BasicMat) return nullptr;
			UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(BasicMat, this);
			M->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(C));
			return M;
		};
		if (VoxCube && Relief > 0.f)
		{
			auto Hill = [&](int32 Index, FColor Snow)
			{
				const uint32 C = Frame.Grove[Index];
				return MakeMtnMat(Alpine ? Snow : FColor((C>>16)&255, (C>>8)&255, C&255));
			};
			UMaterialInterface* MBase = Hill(0, FColor(108,118,132));
			UMaterialInterface* MMid = Hill(2, FColor(146,156,168));
			UMaterialInterface* MCap = Hill(1, FColor(244,248,255));
			UMaterialInterface* MFoot = Hill(0, FColor(58,138,56));
			auto MakeMtnISM = [&](UMaterialInterface* Mat) -> UInstancedStaticMeshComponent*
			{
				UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(this);
				C->SetupAttachment(RootComponent);
				C->SetMobility(EComponentMobility::Static);
				C->SetStaticMesh(VoxCube);
				if (Mat) C->SetMaterial(0, Mat);
				C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				C->SetCastShadow(false);
				C->bAffectDistanceFieldLighting = false;
				C->bReceivesDecals = false;
				C->SetCanEverAffectNavigation(false);
				C->RegisterComponent();
				HoleParts.Add(C);
				return C;
			};
			UInstancedStaticMeshComponent* BaseISM = MakeMtnISM(MBase);
			UInstancedStaticMeshComponent* MidISM  = MakeMtnISM(MMid);
			UInstancedStaticMeshComponent* CapISM  = MakeMtnISM(MCap);
			UInstancedStaticMeshComponent* FootISM = MakeMtnISM(MFoot);
			TArray<FTransform> TB, TM, TC, TF;
			FRandomStream MDice(Hole.Number * 1213 + 17);
			const FRotator MRot(0.f, CourseYawM, 0.f);
			// 28 finely stepped multi-tier voxel alpine peaks (12 stepped terraces + asymmetric sub-blocks per peak — ZERO giant flat boxes!)
			for (int32 pi = 0; pi < 28; pi++)
			{
				const float Frac = ((float)pi / 27.f) * 2.f - 1.f;
				const float Ang = Frac * 1.65f + MDice.FRandRange(-0.04f, 0.04f);
				const bool bBackRidge = (pi % 2 == 0);
				const float Dist = (Hole.IsStylizedGolf() ? (bBackRidge ? 92.f : 160.f) : 0.f) + (bBackRidge ? FMath::Max(HoleDist + 235.f, 380.f) : FMath::Max(HoleDist + 145.f, 270.f)) + MDice.FRandRange(-20.f, 55.f);
				const FVector2D Dir = FwdMtn * FMath::Cos(Ang) + RightMtn * FMath::Sin(Ang);
				const FVector2D P = Tee2D + Dir * Dist;
				const float SkylineMod = 0.72f + 0.48f * FMath::Abs(FMath::Sin(pi * 1.17f + Hole.Number * 0.7f));
				// Open a low saddle in the direction of play and break the repeated alpine silhouette.
				const float RidgeScale = Hole.IsStylizedGolf() ? (0.78f + 0.26f * FMath::SmoothStep(0.03f, 0.31f, FMath::Abs(Ang + 0.08f))) : 1.f;
				const float PeakH = Relief * RidgeScale * (bBackRidge ? 195.f : 132.f) * SkylineMod * MDice.FRandRange(0.85f, 1.20f);
				const float BaseW = MDice.FRandRange(98.f, 152.f);
				const float BaseD = MDice.FRandRange(88.f, 136.f);
				const float ShX = MDice.FRandRange(-BaseW * 0.16f, BaseW * 0.16f);
				const int32 Tiers = Hole.IsStylizedGolf() ? 12 : 18;
				const float TierH = PeakH / (float)Tiers;
				for (int32 t = 0; t < Tiers; ++t)
				{
					const float Fr = (float)t / (float)Tiers;
					const float Taper = FMath::Pow(FMath::Max(0.03f, 1.0f - Fr * 0.97f), 1.28f);
					const float W = FMath::Max(4.f, BaseW * Taper);
					const float D = FMath::Max(4.f, BaseD * Taper);
					const float ZMid = BaseY + (t + 0.5f) * TierH;
					const FVector2D Ctr = P + RightMtn * (ShX * Fr);
					TArray<FTransform>& Dst = (Fr < 0.30f) ? TF : ((Fr < 0.52f) ? TB : ((Fr < 0.68f) ? TM : TC));
					const int32 SubN = (t < 10) ? 3 : ((t < 14) ? 2 : 1);
					for (int32 sb = 0; sb < SubN; ++sb)
					{
						const float OffFrac = (SubN == 1) ? 0.f : ((float)sb / (float)(SubN - 1) * 2.f - 1.f);
						const FVector2D SP = Ctr + RightMtn * (OffFrac * W * 0.34f) + FwdMtn * (MDice.FRandRange(-D * 0.18f, D * 0.18f));
						const float SW = W * (SubN == 3 ? 0.44f : 0.62f) * MDice.FRandRange(0.85f, 1.15f);
						const float SD = D * MDice.FRandRange(0.72f, 1.05f);
						const float SH = TierH * MDice.FRandRange(1.05f, 1.35f);
						Dst.Add(FTransform(MRot, Hq::ToUnreal(SP.X, ZMid, SP.Y), FVector(SD, SW, SH)));
					}
				}
			}
			FootISM->AddInstances(TF, false, true, false);
			BaseISM->AddInstances(TB, false, true, false);
			MidISM->AddInstances(TM, false, true, false);
			CapISM->AddInstances(TC, false, true, false);
		}
		// Mid-far voxel cliff formations for silhouette variety!
		const TCHAR* VoxCliffPaths[] = {
			TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_A_Snow.SM_Cliff_A_Snow"),
			TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_B_Snow.SM_Cliff_B_Snow"),
			TEXT("/Game/VoxelWinter/Meshes/SM_Cliff_C_Snow.SM_Cliff_C_Snow"),
		};
		for (int32 ci = 0; Alpine && ci < 4; ci++)
		{
			UStaticMesh* CM = LoadObject<UStaticMesh>(nullptr, VoxCliffPaths[ci % 3], nullptr, LOAD_NoWarn | LOAD_Quiet);
			if (!CM) continue;
			const float SideF = (ci < 2) ? (-0.85f - ci * 0.35f) : (0.85f + (ci - 2) * 0.35f);
			const FVector2D CP = Tee2D + FwdMtn * (HoleDist + 215.f + (ci % 2) * 70.f) + RightMtn * (SideF * 240.f);
			const FBox B = CM->GetBoundingBox();
			const double Sc = (56.0 * 100.0) / FMath::Max(20.0, B.Max.Z - B.Min.Z);
			FVector At = Hq::ToUnreal(CP.X, BaseY + 8.f, CP.Y);
			At.Z += -B.Min.Z * Sc;
			UStaticMeshComponent* Comp = NewObject<UStaticMeshComponent>(this);
			Comp->SetupAttachment(RootComponent);
			Comp->SetMobility(EComponentMobility::Static);
			Comp->SetStaticMesh(CM);
			Comp->SetWorldLocationAndRotation(At, FRotator(0.f, CourseYawM + ci * 35.f, 0.f));
			Comp->SetWorldScale3D(FVector(Sc));
			Comp->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Comp->SetCastShadow(false);
			Comp->RegisterComponent();
			HoleParts.Add(Comp);
		}
	}
	else if (Hole.bCartoon && !Hole.bBlock && !HqMiniGames::IsMiniGame(Hole.Course)
		&& (Hole.Course == TEXT("block-valley") || Hole.Course == TEXT("block-kingdom") || Hole.Arch.HasFeature(TEXT("forested-autumn-mountain")) || Hole.Course == TEXT("old-heath") || Hole.Course == TEXT("magic-golf") || Hole.Course == TEXT("candy-land") || Hole.Course == TEXT("horse-golf") || Hole.Course == TEXT("robot-golf") || Hole.Course == TEXT("space-hop") || Hole.Course == TEXT("zombie-garden")))
	{
		// Cartoon only: opaque, bright procedural mountains with pale caps; no photogrammetry.
		UMaterialInterface* Base = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/SW/M_DistantMountain.M_DistantMountain"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (Base)
		{
			struct FSection
			{
				TArray<FVector> V, N;
				TArray<int32> T;
				TArray<FVector2D> UV;
			};
			FSection Sections[6];
			FLinearColor Colors[6] = {
				FLinearColor::FromSRGBColor(FColor(103, 181, 91)),
				FLinearColor::FromSRGBColor(FColor(166, 128, 220)),
				FLinearColor::FromSRGBColor(FColor(190, 151, 232)),
				FLinearColor::FromSRGBColor(FColor(67, 181, 190)),
				FLinearColor::FromSRGBColor(FColor(92, 197, 190)),
				FLinearColor::FromSRGBColor(FColor(250, 246, 255))
			};
			if (Hole.IsStylizedGolf() && Hole.Course != TEXT("candy-land"))
			{
				const auto& Frame = GetHqWorldFrame(Hole.Course);
				for (int K=0; K<5; ++K)
				{
					const uint32 RGB = Frame.Grove[K];
					const FLinearColor Tint = FLinearColor::FromSRGBColor(FColor(RGB>>16, (RGB>>8)&255, RGB&255));
					Colors[K] = FMath::Lerp(Tint,Frame.SkyFogTint,.21f);
				}
			}
			const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
			const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
			const FVector2D Fwd = (Pin2D - Tee2D).GetSafeNormal();
			const FVector2D Right(-Fwd.Y, Fwd.X);
			// Measure only the playable corridor; the old test also counted the empty corners of the terrain.
			float Farthest = FVector2D::Distance(Tee2D, Pin2D);
			for (const FHqTeeMarker& Tm : Hole.Tees)
				Farthest = FMath::Max(Farthest, (float)FVector2D::DotProduct(FVector2D(Tm.Pos.X, Tm.Pos.Z) - Tee2D, Fwd));
			for (int32 Ix = 1; Ix < 40; ++Ix)
			for (int32 Iz = 1; Iz < 40; ++Iz)
			{
				const FVector2D Corner(Hole.MinX + Hole.Width * Ix / 40.f, Hole.MinZ + Hole.Depth * Iz / 40.f);
				FHqHole::FSurfaceSample Ss;
				if (Hole.SampleSurface(Corner.X, Corner.Y, Ss) && (Ss.Fairway <= 0.f || Ss.Green <= 1.f || Ss.Tee <= 0.f))
					Farthest = FMath::Max(Farthest, (float)FVector2D::DotProduct(Corner - Tee2D, Fwd));
			}
			TArray<FVector> BackdropLand;
			const int32 LandRound = Hole.ApronAround;
			const bool bLandSculpt = HqCourseArch::IsEnabledFor(Hole);
			const int32 LandStride = FMath::Max(1, LandRound / 100);
			for (int32 Lr = 0; Lr < Hole.ApronRings && LandRound > 0; ++Lr)
			for (int32 Li = 0; Li < LandRound; Li += LandStride)
			{
				const int32 Lk = (Lr * LandRound + Li) * 3;
				if (Lk + 2 >= Hole.Apron.Num()) continue;
				const float* La = Hole.Apron.GetData() + Lk;
				const float Ly = bLandSculpt ? HqCourseArch::SculptApronHeight(Hole, La[0], La[2], La[1], Lr) : La[1];
				BackdropLand.Add(FVector(La[0], Ly, La[2]));
			}
			const bool bMagicLow = Hole.Course == TEXT("magic-golf");
			const int32 Segs = bMagicLow ? 11 : 64;
			const int32 Rings = bMagicLow ? 6 : 20;
			constexpr int32 Peaks = 17;
			float NearestCenter = BIG_NUMBER;
			for (int32 Pi = 0; Pi < Peaks; ++Pi)
			{
				const float Frac = (float)Pi / (float)(Peaks - 1);
				const bool bBack = Pi % 2 == 0;
				const float Hash = FMath::Frac(FMath::Sin((float)(Pi * 17 + Hole.Number * 31)) * 437.5453f);
				const float W = 390.f + Hash * 100.f;
				// On Magic Golf the mountains frame both sides and leave the extended line of play open.
				const bool bLeftMagic = Pi < 8;
				const float MagicSpread = bLeftMagic ? (7 - Pi) / 7.f : (Pi - 8) / 8.f;
				const float U = bMagicLow
					? (bLeftMagic ? -1.f : 1.f) * FMath::Lerp(W + 80.f, 2700.f, MagicSpread)
					: FMath::Lerp(-2700.f, 2700.f, Frac) + (Hash - 0.5f) * 70.f;
				const float D = 235.f + Hash * 35.f;
				// Every footprint stays at least 125 m beyond the last playable surface.
				const float Along = Farthest + D * 1.10f + 125.f + (bBack ? 230.f : 0.f);
				NearestCenter = FMath::Min(NearestCenter, Along);
				const FVector2D CenterG = Tee2D + Fwd * Along + Right * U;
				const FVector2D Away = Fwd;
				const FVector2D Side = Right;
				const float Phase = Pi * 1.37f + Hole.Number * 0.61f;

				TArray<float> FrontLand;
				for (const FVector& Land : BackdropLand)
				{
					const FVector2D Delta(Land.X - CenterG.X, Land.Z - CenterG.Y);
					const float Lv = (float)FVector2D::DotProduct(Delta, Away);
					const float Lu = (float)FVector2D::DotProduct(Delta, Side);
					if (FMath::Abs(Lu) < W * .65f && Lv < 0.f && Lv > -D * 1.65f)
						FrontLand.Add((float)Land.Y);
				}
				float PeakBaseY = FMath::Max(Hole.Pin.Y, Hole.HeightAt(CenterG.X, CenterG.Y));
				if (FrontLand.Num() > 0)
				{
					FrontLand.Sort();
					PeakBaseY = FMath::Max(PeakBaseY, FrontLand[(FrontLand.Num() - 1) * 3 / 4]);
				}
				PeakBaseY = FMath::Max(PeakBaseY, Hole.WaterLevel);
				const float DistanceScale = FMath::Clamp((float)FVector2D::Distance(Tee2D, CenterG) / FMath::Max(Along, 1.f), 1.f, 1.65f);
				float H = ((bBack ? 330.f : 235.f) + Hash * 95.f) * FMath::Sqrt(DistanceScale);
				if (Hole.IsStylizedGolf()) H *= 0.26f + 0.27f * FMath::SmoothStep(0.f, 780.f, FMath::Abs(U));
				if (bMagicLow)
				{
					// Keep the peaks within about 12% of the frame height, even from the green.
					const float GreenDistance = (float)FVector2D::Distance(Pin2D, CenterG);
					const float VisibleSlope = 0.044f + 0.014f * Hash + (bBack ? 0.006f : 0.f);
					const float FrontY = FMath::Max((float)Hole.Pin.Y, PeakBaseY);
					H = FMath::Max(10.f, (float)Hole.Pin.Y + GreenDistance * VisibleSlope - FrontY);
					PeakBaseY = FMath::Min(PeakBaseY, (float)Hole.Pin.Y + GreenDistance * VisibleSlope - H);
				}

				auto Point = [&](float R, float A) -> FVector
				{
					const float Ca = FMath::Cos(A), Sa = FMath::Sin(A);
					const float Lobe = 1.f + 0.06f * FMath::Sin(3.f * A + Phase) + 0.03f * FMath::Cos(5.f * A - Phase);
					const float Angular = R < 0.30f ? 1.f - 1.35f * R : 0.595f * (1.f - R) / 0.70f;
					const float Profile = bMagicLow || (Hole.IsStylizedGolf() && Hole.Course == TEXT("autumn-ridge"))
						? FMath::Max(0.f, Angular + 0.06f * FMath::Sin(3.f * A + Phase) * FMath::Sin(PI * R))
						: FMath::Pow(FMath::Max(0.f, 0.5f + 0.5f * FMath::Cos(PI * R)), 1.35f);
					const float Ridge = (bMagicLow ? 0.f : 0.035f) * FMath::Sin(4.f * A + Phase + R * 5.f) * FMath::Sin(PI * R);
					const float Dip = (bMagicLow ? 35.f : 150.f) * FMath::SmoothStep(0.72f, 1.f, R);
					const float Y = PeakBaseY + H * FMath::Max(0.f, Profile + Ridge) - Dip;
					const float Lean = 0.12f * FMath::Sin(Phase) * Profile;
					const FVector2D G = CenterG + Side * (W * (R * Ca * Lobe + Lean)) + Away * (D * R * Sa * Lobe);
					return Hq::ToUnreal(G.X, Y, G.Y);
				};
				auto Normal = [&](float R, float A) -> FVector
				{
					if (R < 0.005f) return FVector::UpVector;
					const FVector Dr = Point(FMath::Min(1.f, R + 0.01f), A) - Point(FMath::Max(0.f, R - 0.01f), A);
					const FVector Da = Point(R, A + 0.01f) - Point(R, A - 0.01f);
					FVector N = FVector::CrossProduct(Dr, Da).GetSafeNormal();
					if (N.Z < 0.f) N = -N;
					return (N + FVector(0.f, 0.f, 0.85f)).GetSafeNormal();
				};
				auto Cap = [&](float A) { return 0.25f + 0.055f * FMath::Sin(5.f * A + Phase) + 0.025f * FMath::Cos(9.f * A - Phase); };
				auto Radius = [&](int32 K, float A) -> float
				{
					const int32 Caps = bMagicLow ? 1 : 5;
					if (K <= Caps) return Cap(A) * K / (float)Caps;
					return FMath::Lerp(Cap(A), 1.f, (K - Caps) / (float)(Rings - Caps));
				};
				const int32 PeakSection = (Pi % 3 == 1 ? 3 : 1) + ((Pi / 2) % 2);
				const int32 CapRings = bMagicLow ? 1 : 5;
				auto AddFace = [&](FSection& Target, int32 A, int32 B, int32 C3)
				{
					const FVector Face = FVector::CrossProduct(Target.V[C3] - Target.V[A], Target.V[B] - Target.V[A]);
					if (Face.IsNearlyZero()) return;
					if (Face.Z < 0.f) Swap(B, C3);
					Target.T.Append({ A, B, C3 });
				};
				for (int32 J = 0; J < Segs; ++J)
				{
					const float A0 = UE_TWO_PI * J / Segs, A1 = UE_TWO_PI * (J + 1) / Segs;
					for (int32 K = 0; K < Rings; ++K)
					{
						FSection& Sec = Sections[K < CapRings ? 5 : PeakSection];
						const int32 Ks[4] = { K, K + 1, K, K + 1 };
						const float As[4] = { A0, A0, A1, A1 };
						int32 Id[4];
						for (int32 Q = 0; Q < 4; ++Q)
						{
							const float R = Radius(Ks[Q], As[Q]);
							Id[Q] = Sec.V.Add(Point(R, As[Q]));
							Sec.N.Add(Normal(R, As[Q]));
							const float Gradient = 1.f - FMath::SmoothStep(0.38f, 0.76f, R);
							Sec.UV.Add(FVector2D(0.f, K < CapRings ? 1.f : Gradient));
						}
						if (bMagicLow)
						{
							const int32 Tris[6] = { Id[0], Id[1], Id[2], Id[2], Id[1], Id[3] };
							for (int32 Ti = 0; Ti < 6; Ti += 3)
							{
								const FVector Pa = Sec.V[Tris[Ti]], Pb = Sec.V[Tris[Ti + 1]], Pc = Sec.V[Tris[Ti + 2]];
								FVector Flat = FVector::CrossProduct(Pb - Pa, Pc - Pa).GetSafeNormal();
								if (Flat.IsNearlyZero()) continue;
								if (Flat.Z < 0.f) Flat = -Flat;
								Flat = (Flat + FVector(0.f, 0.f, 0.25f)).GetSafeNormal();
								int32 Fi[3];
								for (int32 Vj = 0; Vj < 3; ++Vj)
								{
									const FVector Pv = Sec.V[Tris[Ti + Vj]];
									const FVector2D Uv = Sec.UV[Tris[Ti + Vj]];
									Fi[Vj] = Sec.V.Add(Pv);
									Sec.N.Add(Flat);
									Sec.UV.Add(Uv);
								}
								AddFace(Sec, Fi[0], Fi[1], Fi[2]);
							}
						}
						else
						{
							AddFace(Sec, Id[0], Id[1], Id[2]);
							AddFace(Sec, Id[2], Id[1], Id[3]);
						}
					}
				}
				// Rounded cartoon canopies on the lower slopes break up the intersection with the meadow.
				for (int32 TreeIdx = 0; TreeIdx < (bMagicLow ? 0 : 24); ++TreeIdx)
				{
					const float Tj = FMath::Frac(FMath::Sin((float)(TreeIdx + 1) * 12.9898f + (float)Pi * 78.233f) * 437.31f);
					const float Tj2 = FMath::Frac(Tj * 7.13f + 0.37f + TreeIdx * 0.271f);
					const float Ta = -PI + 0.15f + (PI - 0.30f) * (TreeIdx + Tj) / 24.f;
					const float Tr = 0.62f + 0.20f * Tj2;
					const FVector RootU = Point(Tr, Ta);
					const float TreeR = (15.f + 12.f * Tj) * 100.f;
					FSection& Crown = Sections[0];
					constexpr int32 CrownSegs = 10, CrownRings = 5;
					for (int32 Cj = 0; Cj < CrownSegs; ++Cj)
					for (int32 Ck = 0; Ck < CrownRings; ++Ck)
					{
						const int32 Js[4] = { Cj, Cj, Cj + 1, Cj + 1 };
						const int32 Kc[4] = { Ck, Ck + 1, Ck, Ck + 1 };
						int32 Id[4];
						for (int32 Q = 0; Q < 4; ++Q)
						{
							const float Phi = PI * 0.62f * Kc[Q] / CrownRings;
							const float Theta = UE_TWO_PI * Js[Q] / CrownSegs;
							const FVector Nv(FMath::Sin(Phi) * FMath::Cos(Theta), FMath::Sin(Phi) * FMath::Sin(Theta), FMath::Cos(Phi));
							Id[Q] = Crown.V.Add(RootU + FVector(Nv.X * TreeR, Nv.Y * TreeR, Nv.Z * TreeR * 1.15f - TreeR * 0.15f));
							Crown.N.Add((Nv + FVector(0.f, 0.f, 0.55f)).GetSafeNormal());
							Crown.UV.Add(FVector2D(0.f, 1.f));
						}
						AddFace(Crown, Id[0], Id[1], Id[2]);
						AddFace(Crown, Id[2], Id[1], Id[3]);
					}
				}
			}
			UE_LOG(LogHq, Display, TEXT("[HQ_CARTOON] backdrop playEnd=%.1f nearestCenter=%.1f"), Farthest, NearestCenter);
			UProceduralMeshComponent* M = NewObject<UProceduralMeshComponent>(this);
			M->SetupAttachment(RootComponent);
			M->SetMobility(EComponentMobility::Static);
			M->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			M->SetCastShadow(false);
			M->SetCanEverAffectNavigation(false);
			M->ComponentTags.Add(TEXT("HqCartoonMountain"));
			M->RegisterComponent();
			HoleParts.Add(M);
			const TArray<FLinearColor> EmptyCol;
			const TArray<FProcMeshTangent> EmptyTan;
			for (int32 Si = 0; Si < 6; ++Si)
			{
				FSection& Sec = Sections[Si];
				M->CreateMeshSection_LinearColor(Si, Sec.V, Sec.T, Sec.N, Sec.UV, EmptyCol, EmptyTan, false);
				UMaterialInstanceDynamic* Mat = UMaterialInstanceDynamic::Create(Base, this);
				const bool bSlope = Si >= 1 && Si <= 4;
				const FLinearColor Meadow = FLinearColor::FromSRGBColor(FColor(116, 190, 91));
				Mat->SetVectorParameterValue(TEXT("HazeTint"), bSlope ? Meadow : Colors[Si]);
				Mat->SetVectorParameterValue(TEXT("PeakTint"), Colors[Si]);
				M->SetMaterial(Si, Mat);
			}
			UE_LOG(LogHq, Display, TEXT("[HQ_CARTOON] procedural mountains=%d hole=%s"), Peaks, *Hole.Key);
		}
	}
	else if ((Hole.Arch.HasFeature(TEXT("forested-autumn-mountain")) && GetHqWorldFrame(Hole.Course).bUseAlpineRing) || Hole.Course == TEXT("old-heath") || Hole.Course == TEXT("dino-safari"))
	{
		const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
		const FVector2D FwdMtn = (Pin2D - Tee2D).GetSafeNormal();
		const FVector2D RightMtn(-FwdMtn.Y, FwdMtn.X);
		const bool bSakuraRange = (Hole.Course == TEXT("old-heath"));
		const bool bDinoMtn = (Hole.Course == TEXT("dino-safari"));
		const bool bPirateMtn = (Hole.Course == TEXT("pirate-island"));
		const bool bMagicMtn = (Hole.Course == TEXT("magic-golf")) || (Hole.Course == TEXT("block-kingdom")) || (Hole.Course == TEXT("block-valley")) || (Hole.Course == TEXT("candy-land")) || (Hole.Course == TEXT("horse-golf")) || (Hole.Course == TEXT("robot-golf")) || (Hole.Course == TEXT("space-hop")) || (Hole.Course == TEXT("zombie-garden"));
		const bool bEpicRange = bDinoMtn || bPirateMtn || bMagicMtn;
		const float HoleDist = FVector2D::Distance(Tee2D, Pin2D);
		// Horizon design:
		// - pirate-island: 100% open Caribbean turquoise ocean horizon (ZERO distant mountain wall!)
		// - dino-safari:   100% open bright tropical sky above lush rainforest canopy (ZERO beige clay or ugly mountain wall!)
		// - magic-golf:    ONLY verified 4K photogrammetry Snow_Mountain_Peak (crisp native diffuse+normal, deeply grounded!)
		TArray<UStaticMesh*> MassifMeshes;
		TArray<UMaterialInterface*> MassifOverrideMats;
		bool bUsingRealMountains = false;
		if (bMagicMtn)
		{
			if (UStaticMesh* M = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Fab/Mountains/Snow_Mountain_Peak/Snow_Mountain_Peak.Snow_Mountain_Peak"), nullptr, LOAD_NoWarn | LOAD_Quiet))
			{
				MassifMeshes.Add(M);
				MassifOverrideMats.Add(nullptr);
			}
			bUsingRealMountains = MassifMeshes.Num() > 0;
		}
		// Always skip procedural MtnRidge dome on ALL 3 themed courses (pirate, dino, magic)!
		// Compute farthest playable projection along FwdMtn (handles doglegs and long Par 5s without ever clamping into the green).
		float MaxPlayAlongFwd = HoleDist;
		for (const FHqTeeMarker& Tm : Hole.Tees)
		{
			const float Proj = FVector2D::DotProduct(FVector2D(Tm.Pos.X, Tm.Pos.Z) - Tee2D, FwdMtn);
			MaxPlayAlongFwd = FMath::Max(MaxPlayAlongFwd, Proj);
		}
		{
			constexpr int32 ScanN = 28;
			for (int32 Iz = 0; Iz <= ScanN; Iz++)
			for (int32 Ix = 0; Ix <= ScanN; Ix++)
			{
				const float Sx = Hole.MinX + Hole.Width * ((float)Ix / (float)ScanN);
				const float Sz = Hole.MinZ + Hole.Depth * ((float)Iz / (float)ScanN);
				FHqHole::FSurfaceSample Ss;
				if (Hole.SampleSurface(Sx, Sz, Ss) && (Ss.Fairway <= 2.5f || Ss.Green < 1.25f || Ss.Tee <= 2.5f || Ss.Bunker < 1.15f))
				{
					const float Proj = FVector2D::DotProduct(FVector2D(Sx, Sz) - Tee2D, FwdMtn);
					MaxPlayAlongFwd = FMath::Max(MaxPlayAlongFwd, Proj);
				}
			}
		}
		const bool bUseQuixelMassifs = bEpicRange;
		const float HalfSpanU = bEpicRange ? 760.f : (bSakuraRange ? 540.f : 380.f);
		const float HalfSpanV = bEpicRange ? 210.f : (bSakuraRange ? 165.f : 115.f);
		// Nearest edge of backdrop hill (PeakDist - HalfSpanV) is ALWAYS >= 150 m behind the pin / farthest playable point.
		const float MinClearBehindPlay = bMagicMtn ? 380.f : (bSakuraRange ? 180.f : 155.f);
		const float PeakDist = FMath::Max(MaxPlayAlongFwd, HoleDist) + HalfSpanV + MinClearBehindPlay;
		const float PeakShift = (Hole.Number % 2 == 0) ? -34.f : 34.f;
		const FVector2D PeakCenter = Tee2D + FwdMtn * PeakDist + RightMtn * PeakShift;
		const float PeakBaseY = bPirateMtn ? (Hole.WaterLevel - 4.f) : FMath::Max(Hole.Pin.Y - 12.f, Hole.WaterLevel + 0.5f);
		const float PeakH = bUseQuixelMassifs
			? (46.f + (Hole.Number % 3) * 7.f)
			: (bEpicRange ? (140.f + (Hole.Number % 3) * 18.f)
			: (bSakuraRange ? (64.f + (Hole.Number % 3) * 10.f) : (48.f + (Hole.Number % 3) * 9.f)));

		auto MtnHeight = [&](float Lu, float Lv) -> float
		{
			const float Nu = Lu / HalfSpanU;
			const float Nv = Lv / HalfSpanV;
			const float R2 = Nu * Nu + Nv * Nv;
			if (R2 >= 1.0f) return PeakBaseY - 10.f;
			const float Dome = FMath::Pow(1.f - R2, (bSakuraRange || bEpicRange) ? 1.25f : 1.35f);
			const float Ridge = (bSakuraRange || bEpicRange)
				? (0.92f + 0.26f * FMath::Sin(Nu * 5.2f + Hole.Number * 1.1f) + 0.14f * FMath::Cos(Nu * 9.4f - Hole.Number * 0.7f) + 0.10f * FMath::Cos(Nv * 4.5f))
				: (0.86f + 0.24f * FMath::Sin(Nu * 4.8f + Hole.Number * 1.3f) + 0.13f * FMath::Cos(Nu * 8.6f - Hole.Number * 0.6f) + 0.12f * FMath::Sin(Nv * 3.8f + 0.6f));
			return PeakBaseY - 5.f + PeakH * Dome * FMath::Max(0.25f, Ridge);
		};

		// When real 3D LandscapePackOne / Snow_Mountain_Peak ranges are present, SKIP the smooth procedural MtnRidge dome completely!
		UProceduralMeshComponent* MtnRidge = nullptr;
		if (!bUseQuixelMassifs)
		{
			MtnRidge = NewObject<UProceduralMeshComponent>(this);
			MtnRidge->SetupAttachment(RootComponent);
			MtnRidge->SetMobility(EComponentMobility::Static);
			MtnRidge->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			MtnRidge->SetCastShadow(false);
			MtnRidge->bUseAsyncCooking = true;
			MtnRidge->RegisterComponent();
			HoleParts.Add(MtnRidge);

			constexpr int32 NuSeg = 64;
			constexpr int32 NvSeg = 32;
			TArray<FVector> MV, MN;
			TArray<FVector2D> MUv, MMap;
			TArray<int32> MT;
			for (int32 Iv = 0; Iv <= NvSeg; Iv++)
			for (int32 Iu = 0; Iu <= NuSeg; Iu++)
			{
				const float Lu = FMath::Lerp(-HalfSpanU, HalfSpanU, (float)Iu / NuSeg);
				const float Lv = FMath::Lerp(-HalfSpanV, HalfSpanV, (float)Iv / NvSeg);
				const FVector2D W = PeakCenter + RightMtn * Lu + FwdMtn * Lv;
				const float Y = MtnHeight(Lu, Lv);
				const FVector P0 = Hq::ToUnreal(W.X, Y, W.Y);
				const FVector2D Wu = PeakCenter + RightMtn * (Lu + 3.f) + FwdMtn * Lv;
				const FVector2D Wv = PeakCenter + RightMtn * Lu + FwdMtn * (Lv + 3.f);
				const FVector Pu = Hq::ToUnreal(Wu.X, MtnHeight(Lu + 3.f, Lv), Wu.Y);
				const FVector Pv = Hq::ToUnreal(Wv.X, MtnHeight(Lu, Lv + 3.f), Wv.Y);
				FVector Nrm = FVector::CrossProduct(Pv - P0, Pu - P0).GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
				if (Nrm.Z < 0.f) Nrm = -Nrm;
				MV.Add(P0);
				MN.Add(Nrm);
				MUv.Add((bSakuraRange || bEpicRange) ? FVector2D(W.X, W.Y) : FVector2D((float)Iu / NuSeg, (float)Iv / NvSeg));
				MMap.Add(FVector2D(-1.f, -1.f));
			}
			for (int32 Iv = 0; Iv < NvSeg; Iv++)
			for (int32 Iu = 0; Iu < NuSeg; Iu++)
			{
				const int32 A = Iv * (NuSeg + 1) + Iu;
				const int32 B = A + 1;
				const int32 C2 = A + (NuSeg + 1);
				const int32 D2 = C2 + 1;
				MT.Append({ A, C2, B, B, C2, D2 });
				MT.Append({ A, B, C2, B, D2, C2 });
			}
			const TArray<FVector2D> EmptyUv; const TArray<FLinearColor> EmptyCol; const TArray<FProcMeshTangent> EmptyTan;
			MtnRidge->CreateMeshSection_LinearColor(0, MV, MT, MN, MUv, (bSakuraRange || bEpicRange) ? MMap : EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
		}
		if (bUseQuixelMassifs && MassifMeshes.Num() > 0)
		{
			TArray<UHierarchicalInstancedStaticMeshComponent*> MassifHisms;
			TArray<FBox> MassifBoxes;
			TArray<TArray<FTransform>> MassifXforms;
			for (int32 Mi = 0; Mi < MassifMeshes.Num(); Mi++)
			{
				UStaticMesh* MM = MassifMeshes[Mi];
				UHierarchicalInstancedStaticMeshComponent* MH = AddPlants(MM, 0.f, 0.f);
				MH->SetCastShadow(false);
				if (Mi < MassifOverrideMats.Num() && MassifOverrideMats[Mi]) MH->SetMaterial(0, MassifOverrideMats[Mi]);
				MassifHisms.Add(MH);
				MassifBoxes.Add(MM->GetBoundingBox());
				MassifXforms.AddDefaulted();
			}
			const float MtnYawBase = -FMath::RadiansToDegrees(Hole.TeeHeading);
			FRandomStream MassifDice(Hole.Number * 7919 + 71);
			// 6 majestic, well-spaced 4K photogrammetry snow-capped alpine peaks on Magic Golf, deeply sunk so ZERO floating gap ever appears!
			constexpr int32 NumMassifs = 6;
			for (int32 Mi = 0; Mi < NumMassifs; Mi++)
			{
				const float Frac = ((float)Mi + 0.5f) / (float)NumMassifs;
				const float U = FMath::Lerp(-1100.f, 1100.f, Frac) + MassifDice.FRandRange(-60.f, 60.f);
				const bool bBackRow = (Mi % 2 == 0);
				const float DepthOff = bBackRow ? MassifDice.FRandRange(120.f, 300.f) : MassifDice.FRandRange(-40.f, 100.f);
				const FVector2D W = PeakCenter + RightMtn * U + FwdMtn * DepthOff;
				const float HorizonEnv = 0.78f + 0.22f * FMath::Cos((Frac - 0.5f) * PI * 1.2f);
				const float TargetH = (bBackRow ? 380.f : 275.f) * HorizonEnv * MassifDice.FRandRange(0.90f, 1.10f);
				const float TargetW = TargetH * MassifDice.FRandRange(2.8f, 3.5f);
				const FBox& B = MassifBoxes[0];
				const double Bz = FMath::Max(10.0, B.Max.Z - B.Min.Z);
				const double Bxy = FMath::Max(10.0, FMath::Max(B.Max.X - B.Min.X, B.Max.Y - B.Min.Y));
				const double Sz = (TargetH * 100.0) / Bz;
				const double Sxy = (TargetW * 100.0) / Bxy;
				// Deeply grounded (34% sunk below PeakBaseY) so NO sky gap can ever show underneath!
				const float SinkY = PeakBaseY - TargetH * 0.34f;
				FVector At = Hq::ToUnreal(W.X, SinkY, W.Y);
				At.Z += -B.Min.Z * Sz;
				const FRotator Rot(0.f, MtnYawBase + MassifDice.FRandRange(-180.f, 180.f), 0.f);
				MassifXforms[0].Add(FTransform(Rot, At, FVector(Sxy, Sxy * MassifDice.FRandRange(0.88f, 1.12f), Sz)));
			}
			for (int32 Ci = 0; Ci < MassifHisms.Num(); Ci++)
			{
				if (MassifXforms[Ci].Num() > 0)
				{
					MassifHisms[Ci]->AddInstances(MassifXforms[Ci], false, true, false);
					MassifHisms[Ci]->MarkRenderStateDirty();
				}
			}
		}
		else if (bEpicRange && MtnRidge)
		{
			if (UMaterialInterface* AlpineBase = Asset<UMaterialInterface>(TEXT("/Game/SW/M_AlpinePeak.M_AlpinePeak")))
			{
				UMaterialInstanceDynamic* AlpineMat = UMaterialInstanceDynamic::Create(AlpineBase, this);
				AlpineMat->SetScalarParameterValue(TEXT("BaseZ"), PeakBaseY * 100.f);
				AlpineMat->SetScalarParameterValue(TEXT("PeakH"), PeakH * 100.f);
				if (bMagicMtn)
				{
					AlpineMat->SetVectorParameterValue(TEXT("RockTint"), FLinearColor(0.20f, 0.24f, 0.30f, 1.f));
					AlpineMat->SetScalarParameterValue(TEXT("SnowAmt"), 0.92f);
				}
				else if (bDinoMtn)
				{
					AlpineMat->SetVectorParameterValue(TEXT("RockTint"), FLinearColor(0.14f, 0.14f, 0.13f, 1.f));
					AlpineMat->SetScalarParameterValue(TEXT("SnowAmt"), 0.0f);
				}
				else
				{
					const FLinearColor MtnRockCol = (Hole.Course == TEXT("candy-land"))
						? FLinearColor(0.58f, 0.42f, 0.54f, 1.f)
						: ((Hole.Course == TEXT("space-hop"))
							? FLinearColor(0.24f, 0.18f, 0.36f, 1.f)
							: FLinearColor(0.18f, 0.19f, 0.16f, 1.f));
					AlpineMat->SetVectorParameterValue(TEXT("RockTint"), MtnRockCol);
					AlpineMat->SetScalarParameterValue(TEXT("SnowAmt"), 0.0f);
				}
				MtnRidge->SetMaterial(0, AlpineMat);
			}
			else if (GroundTurf) MtnRidge->SetMaterial(0, GroundTurf);
		}
		else if (MtnRidge && bSakuraRange && GroundTurf) MtnRidge->SetMaterial(0, GroundTurf);
		else if (MtnRidge)
		{
			if (UMaterialInterface* AlpineBase = Asset<UMaterialInterface>(TEXT("/Game/SW/M_AlpinePeak.M_AlpinePeak")))
			{
				UMaterialInstanceDynamic* HillMat = UMaterialInstanceDynamic::Create(AlpineBase, this);
				HillMat->SetScalarParameterValue(TEXT("BaseZ"), PeakBaseY * 100.f);
				HillMat->SetScalarParameterValue(TEXT("PeakH"), PeakH * 100.f);
				// Bright, hazy sunlit midday hill tone so greens never sit against a dark brown wall
				const FLinearColor HillTint = Hole.bAutumn
					? FLinearColor(0.46f, 0.40f, 0.30f, 1.f)
					: FLinearColor(0.36f, 0.46f, 0.34f, 1.f);
				HillMat->SetVectorParameterValue(TEXT("RockTint"), HillTint);
				HillMat->SetScalarParameterValue(TEXT("SnowAmt"), 0.0f);
				MtnRidge->SetMaterial(0, HillMat);
			}
			else if (GroundTurf) MtnRidge->SetMaterial(0, GroundTurf);
		}

		// Populate the procedural mountain face with dense multi-toned Megaplant Nanite trees (ONLY when MtnRidge exists — never floating in air!)
		if (!bUseQuixelMassifs)
		{
		const bool bSakuraMtn = (Hole.Course == TEXT("old-heath"));
		const FString MtnSpecies[4] = {
			bDinoMtn ? TEXT("cottonwood") : (bPirateMtn ? TEXT("medlar")  : (bMagicMtn ? TEXT("spruce") : (bSakuraMtn ? TEXT("pine")   : TEXT("maple")))),
			bDinoMtn ? TEXT("medlar")     : (bPirateMtn ? TEXT("aleppo")  : (bMagicMtn ? TEXT("spruce")       : (bSakuraMtn ? TEXT("spruce") : TEXT("oak")))),
			bDinoMtn ? TEXT("cypress")    : (bPirateMtn ? TEXT("bamboo")  : (bMagicMtn ? TEXT("oak")          : (bSakuraMtn ? TEXT("birch")  : TEXT("birch")))),
			bDinoMtn ? TEXT("bamboo")     : (bPirateMtn ? TEXT("cypress") : (bMagicMtn ? TEXT("birch")          : (bSakuraMtn ? TEXT("oak")    : TEXT("spruce"))))
		};
		TArray<USkeletalMesh*> MtnMegaMeshes;
		bool bHasMtnMega = !Hole.bCartoon && Hole.Course != TEXT("candy-land");
		for (int32 M = 0; M < 4; M++)
		{
			const TArray<USkeletalMesh*> Arr = FindLocalMegaplantAssemblies(MtnSpecies[M]);
			if (Arr.Num() > 0) MtnMegaMeshes.Add(Arr[0]);
			else { bHasMtnMega = false; break; }
		}
		if (bHasMtnMega)
		{
			TArray<UInstancedSkinnedMeshComponent*> MtnSkComps;
			TArray<TArray<FTransform>> MtnSkXforms;
			TArray<FBox> MtnSkBoxes;
			for (int32 M = 0; M < 4; M++)
			{
				UInstancedSkinnedMeshComponent* MtnC = AddSkinnedPlants(MtnMegaMeshes[M], 0.f, 1500.f);
				MtnC->SetCastShadow(false);
				ApplyMegaplantSeasonTint(MtnC, MtnMegaMeshes[M], MtnSpecies[M], M, Hole.bAutumn);
				MtnSkComps.Add(MtnC);
				MtnSkBoxes.Add(MtnMegaMeshes[M]->GetImportedBounds().GetBox());
				MtnSkXforms.AddDefaulted();
			}
			FRandomStream MDice(Hole.Number * 4099 + 19);
			const int32 MtnTreeCount = bEpicRange ? 1420 : (bSakuraMtn ? 1280 : 480);
			for (int32 TIdx = 0; TIdx < MtnTreeCount; TIdx++)
			{
				const float Lu = MDice.FRandRange(-HalfSpanU * 0.94f, HalfSpanU * 0.94f);
				const float Lv = MDice.FRandRange(-HalfSpanV * 0.92f, HalfSpanV * 0.20f);
				const float Nu = Lu / HalfSpanU;
				const float Nv = Lv / HalfSpanV;
				if (Nu * Nu + Nv * Nv > 0.92f) continue;
				const FVector2D W = PeakCenter + RightMtn * Lu + FwdMtn * Lv;
				const float AlongFwd = FVector2D::DotProduct(W - Tee2D, FwdMtn);
				const float DistToPin = FVector2D::Distance(W, Pin2D);
				if (AlongFwd < MaxPlayAlongFwd + 120.f || DistToPin < 120.f) continue;
				if (!Hole.IsClearOfPlayable(W.X, W.Y, 32.f)) continue;
				const float Y = MtnHeight(Lu, Lv);
				if (Y < PeakBaseY - 1.5f) continue;
				if (bEpicRange && !bUseQuixelMassifs && Y > PeakBaseY + PeakH * 0.50f) continue; // Keep rocky summits crisp above treeline!
				const float DyDu = (MtnHeight(Lu + 2.f, Lv) - MtnHeight(Lu - 2.f, Lv)) * 0.25f;
				const float DyDv = (MtnHeight(Lu, Lv + 2.f) - MtnHeight(Lu, Lv - 2.f)) * 0.25f;
				const float MtnSlope = FMath::Sqrt(DyDu * DyDu + DyDv * DyDv);
				if (bEpicRange && MtnSlope > (bUseQuixelMassifs ? 0.72f : 0.45f)) continue; // Strict slope guard: ZERO trees on sheer rock faces!
				int32 M = (TIdx % 5 == 0) ? 3 : (TIdx % 3);
				const bool bFoothill = (Y < PeakBaseY + PeakH * 0.45f);
				if (bSakuraMtn)
				{
					// 86% deep emerald Japanese Cypress & Ginkgo canopy; 14% pink Sakura blossoms tucked into lower foothills!
					M = (bFoothill && (TIdx % 7 == 0)) ? 1 : ((TIdx % 4 == 0) ? 2 : 0);
				}
				const FBox& Box = MtnSkBoxes[M];
				const float TreeH = bSakuraMtn
					? (bFoothill ? MDice.FRandRange(16.f, 25.f) : MDice.FRandRange(22.f, 34.f))
					: MDice.FRandRange(20.f, 32.f);
				const double Scale = TreeH * 100.0 / FMath::Max(1.0, Box.Max.Z - Box.Min.Z);
				const float Slim = bSakuraMtn ? MDice.FRandRange(1.45f, 1.95f) : MDice.FRandRange(1.25f, 1.55f);
				const float MtnSink = FMath::Clamp(2.2f + MtnSlope * 2.8f, 2.2f, 6.2f);
				FVector At = Hq::ToUnreal(W.X, Y - MtnSink, W.Y);
				At.Z += -Box.Min.Z * Scale;
				MtnSkXforms[M].Add(FTransform(FRotator(0.f, MDice.FRandRange(0.f, 360.f), 0.f), At, FVector(Scale * Slim, Scale * Slim, Scale)));
			}
			for (int32 M = 0; M < 4; M++)
			{
				if (MtnSkXforms[M].Num() > 0)
				{
					TArray<int32> Anims; Anims.Init(0, MtnSkXforms[M].Num());
					MtnSkComps[M]->AddInstances(MtnSkXforms[M], Anims, false, false);
					MtnSkComps[M]->MarkRenderStateDirty();
				}
			}
		}
		else
		{
			const TCHAR* TreeAssets[4] = {
				TEXT("/Game/SW/Meshes/SM_maple_0.SM_maple_0"),
				TEXT("/Game/SW/Meshes/SM_oak_0.SM_oak_0"),
				TEXT("/Game/SW/Meshes/SM_birch_0.SM_birch_0"),
				TEXT("/Game/SW/Meshes/SM_spruce_0.SM_spruce_0"),
			};
			const FLinearColor AutumnPalette[7] = {
				FLinearColor(0.48f, 0.14f, 0.012f, 0.96f),
				FLinearColor(0.44f, 0.045f, 0.010f, 0.96f),
				FLinearColor(0.50f, 0.34f, 0.022f, 0.96f),
				FLinearColor(0.36f, 0.19f, 0.020f, 0.94f),
				FLinearColor(0.46f, 0.24f, 0.015f, 0.95f),
				FLinearColor(0.30f, 0.11f, 0.016f, 0.92f),
				FLinearColor(0.028f, 0.062f, 0.020f, 0.85f),
			};
			TArray<UStaticMesh*> MtnMeshes;
			TArray<UHierarchicalInstancedStaticMeshComponent*> MtnISMCs;
			TArray<TArray<FTransform>> MtnXforms;
			TArray<TArray<float>> MtnTints;
			for (int32 M = 0; M < 4; M++)
			{
				UStaticMesh* Mesh = LoadObject<UStaticMesh>(nullptr, TreeAssets[M], nullptr, LOAD_NoWarn | LOAD_Quiet);
				MtnMeshes.Add(Mesh);
				if (Mesh)
				{
					UHierarchicalInstancedStaticMeshComponent* W = AddPlants(Mesh, 0.f, 0.f);
					W->SetCastShadow(false);
					W->bEvaluateWorldPositionOffset = false;
					MtnISMCs.Add(W);
				}
				else MtnISMCs.Add(nullptr);
				MtnXforms.AddDefaulted();
				MtnTints.AddDefaulted();
			}
			FRandomStream MDice(Hole.Number * 4099 + 19);
			for (int32 TIdx = 0; TIdx < 540; TIdx++)
			{
				const float Lu = MDice.FRandRange(-HalfSpanU * 0.88f, HalfSpanU * 0.88f);
				const float Lv = MDice.FRandRange(-HalfSpanV * 0.88f, HalfSpanV * 0.25f);
				const float Nu = Lu / HalfSpanU;
				const float Nv = Lv / HalfSpanV;
				if (Nu * Nu + Nv * Nv > 0.88f) continue;
				const FVector2D W = PeakCenter + RightMtn * Lu + FwdMtn * Lv;
				const float AlongFwd = FVector2D::DotProduct(W - Tee2D, FwdMtn);
				const float DistToPin = FVector2D::Distance(W, Pin2D);
				if (AlongFwd < MaxPlayAlongFwd + 120.f || DistToPin < 120.f) continue;
				if (!Hole.IsClearOfPlayable(W.X, W.Y, 32.f)) continue;
				const float Y = MtnHeight(Lu, Lv);
				if (Y < PeakBaseY + 1.0f) continue;
				const int32 M = (TIdx % 10 == 0) ? 3 : (TIdx % 3);
				if (!MtnMeshes[M]) continue;
				const FBox Box = MtnMeshes[M]->GetBoundingBox();
				const float TreeH = MDice.FRandRange(18.f, 29.f);
				const double Scale = TreeH * 100.0 / FMath::Max(1.0, Box.Max.Z);
				const float Slim = MDice.FRandRange(1.18f, 1.55f);
				const FVector At = Hq::ToUnreal(W.X, Y - 2.4f, W.Y);
				MtnXforms[M].Add(FTransform(FRotator(0.f, MDice.FRandRange(0.f, 360.f), 0.f), At, FVector(Scale * Slim, Scale * Slim, Scale)));
				const FLinearColor& Col = (M == 3) ? AutumnPalette[6] : AutumnPalette[MDice.RandRange(0, 5)];
				MtnTints[M].Append({ Col.R, Col.G, Col.B, Col.A });
			}
			for (int32 M = 0; M < 4; M++)
			{
				if (MtnISMCs[M] && MtnXforms[M].Num() > 0)
				{
					const TArray<int32> Ids = MtnISMCs[M]->AddInstances(MtnXforms[M], true, true, false);
					for (int32 I = 0; I < Ids.Num(); I++) MtnISMCs[M]->SetCustomData(Ids[I], MakeArrayView(MtnTints[M].GetData() + I * 4, 4), false);
					MtnISMCs[M]->MarkRenderStateDirty();
				}
			}
		}
		}
	}

	// =========================================================================
	// 17. DRY-STONE WALLS (stone-wall-tee, terraced-tees, estate-stone-wall, green-terrace-wall)
	// =========================================================================
	if (Hole.SurfaceRes > 0 && Hole.Course != TEXT("cliff-coast") && Hole.Course != TEXT("autumn-ridge") && Hole.Course != TEXT("old-heath") && !HqThemedWorlds::IsThemedCourse(Hole.Course) && !HqMiniGames::IsMiniGame(Hole.Course))
	{
		const bool bTeeWall = Hole.Arch.HasFeature(TEXT("stone-wall-tee")) || Hole.Arch.HasFeature(TEXT("terraced-tees"));
		const bool bEstateWall = Hole.Arch.HasFeature(TEXT("estate-stone-wall"));
		const bool bGreenWall = Hole.Arch.HasFeature(TEXT("green-terrace-wall"));
		if (bTeeWall || bEstateWall || bGreenWall)
		{
			FRandomStream WallDice(Hole.Number * 7331 + 37);
			UProceduralMeshComponent* WallMesh = NewObject<UProceduralMeshComponent>(this);
			WallMesh->SetupAttachment(RootComponent);
			WallMesh->SetMobility(EComponentMobility::Static);
			WallMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			WallMesh->SetCastShadow(true);
			WallMesh->bUseAsyncCooking = true;
			WallMesh->RegisterComponent();
			HoleParts.Add(WallMesh);
			TArray<FVector> WV, WN;
			TArray<FVector2D> WUv;
			TArray<int32> WT;
			auto EmitChiseledBlock = [&](const FVector& CenterU, const FVector& HalfCm, float YawDeg, float PitchDeg)
			{
				const FRotator Rot(PitchDeg, YawDeg, 0.f);
				const FQuat Q(Rot);
				// 8 slightly chiseled irregular corners of a hand-laid granite stone block
				FVector C[8];
				const float Signs[8][3] = {
					{-1,-1,-1},{1,-1,-1},{1,1,-1},{-1,1,-1},
					{-1,-1, 1},{1,-1, 1},{1,1, 1},{-1,1, 1}
				};
				for (int32 i = 0; i < 8; i++)
				{
					const float Taper = (Signs[i][2] > 0) ? 0.88f : 1.04f;
					const FVector Local(
						Signs[i][0] * HalfCm.X * Taper * WallDice.FRandRange(0.86f, 1.12f),
						Signs[i][1] * HalfCm.Y * WallDice.FRandRange(0.92f, 1.08f),
						Signs[i][2] * HalfCm.Z * WallDice.FRandRange(0.88f, 1.10f)
					);
					C[i] = CenterU + Q.RotateVector(Local);
				}
				const int32 Faces[6][4] = {
					{4,5,6,7}, {0,3,2,1}, {0,1,5,4}, {2,3,7,6}, {1,2,6,5}, {3,0,4,7}
				};
				for (int32 f = 0; f < 6; f++)
				{
					const FVector& A = C[Faces[f][0]];
					const FVector& B = C[Faces[f][1]];
					const FVector& D = C[Faces[f][2]];
					const FVector& E = C[Faces[f][3]];
					FVector N = FVector::CrossProduct(D - A, B - A).GetSafeNormal();
					if (FVector::DotProduct(N, (A + B + D + E) * 0.25f - CenterU) < 0.f) N = -N;
					const int32 Base = WV.Num();
					WV.Append({ A, B, D, E });
					WN.Append({ N, N, N, N });
					WUv.Append({ FVector2D(0,0), FVector2D(1,0), FVector2D(1,1), FVector2D(0,1) });
					WT.Append({ Base, Base+1, Base+2, Base, Base+2, Base+3 });
					WT.Append({ Base, Base+2, Base+1, Base, Base+3, Base+2 });
				}
			};
			auto EmitStoneWall = [&](const TArray<FVector2D>& Pts, float BaseH, float ThickM, bool bEndPillars)
			{
				for (int32 I = 0; I + 1 < Pts.Num(); I++)
				{
					const FVector2D A = Pts[I];
					const FVector2D B = Pts[I + 1];
					const float SegLen = FVector2D::Distance(A, B);
					if (SegLen < 0.8f) continue;
					const FVector2D Dir = (B - A) / SegLen;
					const float Yaw = -FMath::RadiansToDegrees(FMath::Atan2(Dir.Y, Dir.X));
					const float YA = Hole.HeightAt(A.X, A.Y);
					const float YB = Hole.HeightAt(B.X, B.Y);
					const float SlopePitch = FMath::RadiansToDegrees(FMath::Atan2(YB - YA, SegLen));
					const int32 Stones = FMath::Max(3, FMath::RoundToInt(SegLen / 0.78f));
					for (int32 Course = 0; Course < 3; Course++)
					{
						for (int32 K = 0; K < Stones; K++)
						{
							const float Tm = (K + 0.5f + (Course == 1 ? 0.28f : 0.f)) / (float)Stones;
							if (Tm > 1.0f) continue;
							const FVector2D P = FMath::Lerp(A, B, Tm);
							const float GY = Hole.HeightAt(P.X, P.Y);
							const float CourseH = BaseH / 3.0f;
							const float ZOff = (Course + 0.5f) * CourseH - 0.16f;
							const float HalfX = ThickM * 50.f * (Course == 2 ? 0.96f : 1.0f);
							const float HalfY = (SegLen / (float)Stones) * 52.f;
							const float HalfZ = CourseH * 54.f;
							EmitChiseledBlock(Hq::ToUnreal(P.X, GY + ZOff, P.Y), FVector(HalfX, HalfY, HalfZ), Yaw, SlopePitch);
						}
					}
				}
				if (bEndPillars && Pts.Num() >= 2)
				{
					for (const int32 EndIdx : { 0, Pts.Num() - 1 })
					{
						const FVector2D P = Pts[EndIdx];
						const float GY = Hole.HeightAt(P.X, P.Y);
						// Natural stacked stone cairn post (3 tapered chiseled stones)
						for (int32 CIdx = 0; CIdx < 3; CIdx++)
						{
							const float R = ThickM * (0.82f - CIdx * 0.10f) * 55.f;
							EmitChiseledBlock(Hq::ToUnreal(P.X, GY + 0.12f + CIdx * 0.36f, P.Y), FVector(R, R, 20.f), WallDice.FRandRange(0.f, 90.f), 0.f);
						}
					}
				}
			};

			// 17a) Curved stone retaining wall framing elevated tee box (left & rear flank, never blocking tee shot!)
			if (bTeeWall)
			{
				TArray<FVector2D> TeeArc;
				const float WallSide = (Hole.Number % 2 == 0) ? 1.f : -1.f;
				for (int32 I = 0; I <= 7; I++)
				{
					const float FwdOff = -6.5f + I * 2.4f;
					const float SideOff = WallSide * (6.8f + 1.8f * FMath::Sin(I * 0.45f));
					TeeArc.Add(FVector2D(Hole.Tee.X + C * SideOff + S * FwdOff, Hole.Tee.Z + S * SideOff - C * FwdOff));
				}
				EmitStoneWall(TeeArc, 1.05f, 0.68f, true);
			}

			// 17b) Meandering Nordic estate dry-stone wall running along rough ridge (visible from tee!)
			if (bEstateWall)
			{
				const float SideSign = (Hole.Number % 2 == 1) ? 1.f : -1.f;
				TArray<FVector2D> EstatePts;
				const float HoleDist = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
				const float StartF = 24.f;
				const float EndF = FMath::Min(HoleDist * 0.58f, 135.f);
				for (float FwdM = StartF; FwdM <= EndF; FwdM += 6.5f)
				{
					const float BaseSide = SideSign * (17.5f + 4.5f * FMath::Sin(FwdM * 0.045f + Hole.Number));
					for (float Off = 0.f; Off <= 18.f; Off += 2.5f)
					{
						const float TrySide = BaseSide + SideSign * Off;
						const float X = Hole.Tee.X + C * TrySide + S * FwdM;
						const float Z = Hole.Tee.Z + S * TrySide - C * FwdM;
						float Fw, Gr, Bk, Te, Wa;
						if (SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa) && Fw >= 4.5f && Wa > 1.25f && Bk > 1.20f && Gr > 1.30f)
						{
							EstatePts.Add(FVector2D(X, Z));
							break;
						}
					}
				}
				if (EstatePts.Num() >= 3) EmitStoneWall(EstatePts, 1.10f, 0.72f, true);
			}

			// 17c) Curved stone retaining terrace cradling the elevated/lakeside green (back/side arc)
			if (bGreenWall)
			{
				TArray<FVector2D> GrnArc;
				const float GrnR = 14.5f;
				for (int32 I = 0; I <= 8; I++)
				{
					const float Ang = FMath::Lerp(-0.75f, 0.75f, I / 8.f); // behind & flanking green facing tee
					const float LocalSide = FMath::Sin(Ang) * GrnR;
					const float LocalFwd = FMath::Cos(Ang) * GrnR;
					const float X = Hole.Pin.X + C * LocalSide + S * LocalFwd;
					const float Z = Hole.Pin.Z + S * LocalSide - C * LocalFwd;
					float Fw, Gr, Bk, Te, Wa;
					if (SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa) && Gr > 1.05f && Wa > 1.02f)
					{
						GrnArc.Add(FVector2D(X, Z));
					}
				}
				if (GrnArc.Num() >= 3) EmitStoneWall(GrnArc, 1.15f, 0.75f, false);
			}
			if (WV.Num() > 0)
			{
				const TArray<FVector2D> EmptyUv; const TArray<FLinearColor> EmptyCol; const TArray<FProcMeshTangent> EmptyTan;
				WallMesh->CreateMeshSection_LinearColor(0, WV, WT, WN, WUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
				if (UMaterialInterface* RM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_Rock.M_Rock"))) WallMesh->SetMaterial(0, RM);
			}
			{
			}
		}
	}

	// =========================================================================
	// 18. FLAGSTONE STEPPING-STONE WALKWAY (flagstone-walkway: tee -> bench/sign -> cart path)
	// =========================================================================
	if (Hole.SurfaceRes > 0 && Hole.Arch.HasFeature(TEXT("flagstone-walkway")))
	{
		FRandomStream FlagDice(Hole.Number * 5471 + 19);
		const float PathSide = (Hole.Number % 2 == 1) ? -1.f : 1.f;
		// Stepping stones curving from tee flank toward cart path & forward apron
		for (int32 I = 0; I < 16; I++)
		{
			const float T = I / 15.f;
			const float SideOff = PathSide * FMath::Lerp(4.2f, 13.8f, T) + FMath::Sin(T * 5.2f) * 0.7f;
			const float FwdOff = FMath::Lerp(-2.5f, 16.5f, T);
			const float X = Hole.Tee.X + C * SideOff + S * FwdOff;
			const float Z = Hole.Tee.Z + S * SideOff - C * FwdOff;
			const float Y = Hole.HeightAt(X, Z);
			const float SX = FlagDice.FRandRange(0.72f, 1.08f);
			const float SY = FlagDice.FRandRange(0.58f, 0.92f);
			const FRotator Rot(0.f, FlagDice.FRandRange(0.f, 180.f), 0.f);
			HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_GravelPath"), Hq::ToUnreal(X, Y + 0.03f, Z), FVector(SX, SY, 0.09f), Rot));
		}
	}

	// =========================================================================
	// 18b. SMOOTH 3D SPLINE GRAVEL CART PATH RIBBON
	if (Hole.SurfaceRes > 0 && Hole.SurfaceB.Num() >= Hole.SurfaceRes * Hole.SurfaceRes * 4 && !Hole.bBlock && !Hole.bCartoon)
	{
		const float HoleDistM = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
		const float CpCos = FMath::Cos(Hole.TeeHeading);
		const float CpSin = FMath::Sin(Hole.TeeHeading);
		TArray<FVector2D> RawPts;
		for (float Fwd = -8.f; Fwd <= HoleDistM + 30.f; Fwd += 3.5f)
		{
			double SumLat = 0.0, SumW = 0.0;
			for (float Lat = -58.f; Lat <= 58.f; Lat += 1.0f)
			{
				const float X = Hole.Tee.X + CpCos * Lat + CpSin * Fwd;
				const float Z = Hole.Tee.Z + CpSin * Lat - CpCos * Fwd;
				const float U = (X - Hole.MinX) / Hole.Width;
				const float V = (Z - Hole.MinZ) / Hole.Depth;
				if (U <= 0.f || V <= 0.f || U >= 1.f || V >= 1.f) continue;
				const int32 Idx = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
				const float Pv = Hole.SurfaceB[Idx + 2] / 255.f;
				if (Pv > 0.25f) { SumLat += Lat * Pv; SumW += Pv; }
			}
			if (SumW > 0.35)
			{
				const float MeanLat = (float)(SumLat / SumW);
				RawPts.Add(FVector2D(Hole.Tee.X + CpCos * MeanLat + CpSin * Fwd, Hole.Tee.Z + CpSin * MeanLat - CpCos * Fwd));
			}
		}
		if (RawPts.Num() >= 4)
		{
			for (int32 Pass = 0; Pass < 5; Pass++)
			{
				TArray<FVector2D> Sm = RawPts;
				for (int32 i = 1; i < RawPts.Num() - 1; i++)
				{
					if (FVector2D::Distance(RawPts[i], RawPts[i - 1]) < 12.f && FVector2D::Distance(RawPts[i], RawPts[i + 1]) < 12.f)
						Sm[i] = RawPts[i - 1] * 0.25f + RawPts[i] * 0.50f + RawPts[i + 1] * 0.25f;
				}
				RawPts = MoveTemp(Sm);
			}
			UProceduralMeshComponent* PathRibbon = NewObject<UProceduralMeshComponent>(this);
			PathRibbon->SetupAttachment(RootComponent);
			PathRibbon->SetMobility(EComponentMobility::Static);
			PathRibbon->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			PathRibbon->SetCastShadow(false);
			PathRibbon->bUseAsyncCooking = true;
			PathRibbon->RegisterComponent();
			HoleParts.Add(PathRibbon);
			TArray<FVector> PV, PN; TArray<FVector2D> PUv; TArray<int32> PT;
			float DistAcc = 0.f;
			const float HalfW = 1.15f;
			for (int32 i = 0; i < RawPts.Num(); i++)
			{
				const FVector2D Prev = RawPts[FMath::Max(0, i - 1)];
				const FVector2D Next = RawPts[FMath::Min(RawPts.Num() - 1, i + 1)];
				if (i > 0) DistAcc += FVector2D::Distance(RawPts[i], RawPts[i - 1]);
				FVector2D Dir = (Next - Prev).GetSafeNormal();
				if (Dir.IsNearlyZero()) Dir = FVector2D(CpSin, -CpCos);
				const FVector2D Right(-Dir.Y, Dir.X);
				const FVector2D PL = RawPts[i] - Right * HalfW;
				const FVector2D PR = RawPts[i] + Right * HalfW;
				const float YL = Hole.HeightAt(PL.X, PL.Y) + 0.058f;
				const float YR = Hole.HeightAt(PR.X, PR.Y) + 0.058f;
				const int32 V0 = PV.Num();
				PV.Add(Hq::ToUnreal(PL.X, YL, PL.Y));
				PV.Add(Hq::ToUnreal(PR.X, YR, PR.Y));
				PN.Add(FVector::UpVector);
				PN.Add(FVector::UpVector);
				PUv.Add(FVector2D(0.f, DistAcc * 0.45f));
				PUv.Add(FVector2D(1.f, DistAcc * 0.45f));
				if (i > 0 && FVector2D::Distance(RawPts[i], RawPts[i - 1]) < 12.f)
				{
					PT.Append({ V0 - 2, V0, V0 - 1, V0 - 1, V0, V0 + 1 });
				}
			}
			if (PT.Num() > 0)
			{
				const TArray<FVector2D> EmptyUv; const TArray<FLinearColor> EmptyCol; const TArray<FProcMeshTangent> EmptyTan;
				PathRibbon->CreateMeshSection_LinearColor(0, PV, PT, PN, PUv, EmptyUv, EmptyUv, EmptyUv, EmptyCol, EmptyTan, false);
				if (UMaterialInterface* GM = Asset<UMaterialInterface>(TEXT("/Game/SW/M_GravelPath.M_GravelPath")))
					PathRibbon->SetMaterial(0, GM);
			}
		}
	}

	// 19. WATERSIDE TIMBER BOARDWALK (timber-boardwalk: Nordic boardwalk hugging pond edge)
	// =========================================================================
	if (Hole.SurfaceRes > 0 && Hole.Arch.HasFeature(TEXT("timber-boardwalk")))
	{
		TArray<FVector2D> ShorePts;
		const float HoleDist = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
		for (float FwdM = 18.f; FwdM <= FMath::Min(HoleDist, 180.f); FwdM += 4.2f)
		{
			for (float Side = -42.f; Side <= 42.f; Side += 2.2f)
			{
				const float X = Hole.Tee.X + C * Side + S * FwdM;
				const float Z = Hole.Tee.Z + S * Side - C * FwdM;
				float Fw, Gr, Bk, Te, Wa;
				if (SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa) && Wa >= 1.02f && Wa <= 1.14f && Fw >= 3.0f)
				{
					ShorePts.Add(FVector2D(X, Z));
					break;
				}
			}
			if (ShorePts.Num() >= 10) break;
		}
		for (int32 I = 0; I + 1 < ShorePts.Num(); I++)
		{
			const FVector2D A = ShorePts[I];
			const FVector2D B = ShorePts[I + 1];
			const float Len = FVector2D::Distance(A, B);
			if (Len < 1.f || Len > 10.f) continue;
			const FVector2D Mid = 0.5f * (A + B);
			const FVector2D Dir = (B - A) / Len;
			const float Yaw = -FMath::RadiansToDegrees(FMath::Atan2(Dir.Y, Dir.X)) + 90.f;
			const float GY = Hole.HeightAt(Mid.X, Mid.Y);
			const float DeckY = GY + 0.38f;
			// Timber deck plank section + 2 pilings + outer safety bollard
			HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Timber"), Hq::ToUnreal(Mid.X, DeckY, Mid.Y), FVector(1.55f, Len * 1.04f, 0.12f), FRotator(0.f, Yaw, 0.f)));
			HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_DarkTimber"), Hq::ToUnreal(A.X, GY + 0.18f, A.Y), FVector(0.14f, 0.14f, 0.95f)));
			if (I % 2 == 0)
			{
				HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_DarkTimber"), Hq::ToUnreal(A.X, DeckY + 0.45f, A.Y), FVector(0.10f, 0.10f, 0.92f)));
			}
		}
	}

	// =========================================================================
	// 20. HERO SENTINEL SPECIMEN TREE (hero-sentinel-tree: iconic Oak/Ginkgo + circular stone ring)
	// =========================================================================
	if (Hole.SurfaceRes > 0 && Hole.Arch.HasFeature(TEXT("hero-sentinel-tree")))
	{
		const float HoleDist = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
		const float TargetF = FMath::Clamp(HoleDist * 0.36f, 48.f, 135.f);
		const float SideSign = (Hole.Number % 2 == 0) ? -1.f : 1.f;
		float BestX = 0.f, BestZ = 0.f;
		bool bFoundSpot = false;
		for (float SideMag = 17.f; SideMag <= ((Hole.Season.Active || Hole.IsStylizedGolf()) ? 70.f : 34.f); SideMag += 2.5f)
		{
			const float X = Hole.Tee.X + C * (SideSign * SideMag) + S * TargetF;
			const float Z = Hole.Tee.Z + S * (SideSign * SideMag) - C * TargetF;
			float Fw, Gr, Bk, Te, Wa;
			if ((!(Hole.Season.Active || Hole.IsStylizedGolf()) || Hole.IsClearOfPlayable(X, Z, 12.f)) && SampleSurface(X, Z, Fw, Gr, Bk, Te, Wa) && Fw >= 4.0f && Wa > 1.25f && Bk > 1.25f && Gr > 1.35f)
			{
				BestX = X; BestZ = Z; bFoundSpot = true; break;
			}
		}
		if (bFoundSpot)
		{
			const float GY = Hole.HeightAt(BestX, BestZ);
			// Low circular dry-stone tree ring (12 granite blocks around trunk base)
			for (int32 K = 0; K < 12; K++)
			{
				const float Ang = K * UE_TWO_PI / 12.f;
				const float RX = BestX + FMath::Cos(Ang) * 2.4f;
				const float RZ = BestZ + FMath::Sin(Ang) * 2.4f;
				const float RY = Hole.HeightAt(RX, RZ);
				HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Rock"), Hq::ToUnreal(RX, RY + 0.24f, RZ), FVector(0.55f, 1.15f, 0.56f), FRotator(0.f, -FMath::RadiansToDegrees(Ang), 0.f)));
			}
			// Place grand 16 m specimen Megaplant Oak (skipped in Tecknat/Block!)
			const TArray<USkeletalMesh*> HeroMeshes = FindLocalMegaplantAssemblies(TEXT("oak"));
			if (!Hole.bCartoon && !Hole.bBlock && HeroMeshes.Num() > 0)
			{
				USkeletalMesh* HM = HeroMeshes[0];
				const FBox Box = HM->GetImportedBounds().GetBox();
				const double Scale = 16.5 * 100.0 / FMath::Max(1.0, Box.Max.Z - Box.Min.Z);
				FVector At = Hq::ToUnreal(BestX, GY - 0.22f, BestZ);
				At.Z += -Box.Min.Z * Scale;
				UInstancedSkinnedMeshComponent* HC = AddSkinnedPlants(HM, 0.f, 0.f);
				HC->SetCastShadow(true);
				ApplyMegaplantSeasonTint(HC, HM, TEXT("ginkgo"), 0, Hole.bAutumn);
				TArray<FTransform> Xf = { FTransform(FRotator(0.f, Hole.Number * 47.f, 0.f), At, FVector(Scale * 1.15, Scale * 1.15, Scale)) };
				TArray<int32> An = { 0 };
				HC->AddInstances(Xf, An, false, false);
				HC->MarkRenderStateDirty();
			}
		}
	}

	// =========================================================================
	// 20b. EXPLICIT IN-PLAY STRATEGIC HERO OBSTACLE TREES (stort träd i vägen)
	// =========================================================================
	for (int32 StIdx = 0; StIdx < Hole.StrategicTrees.Num(); StIdx++)
	{
		if (Hole.Course == TEXT("space-hop") || Hole.Course == TEXT("pirate-island")) break;
		const FHqStrategicTree& ST = Hole.StrategicTrees[StIdx];
		if (!Hole.IsClearOfPlayable(ST.X, ST.Z, 12.f)) continue;
		FString Spec = ST.Kind;
		if (Hole.Course == TEXT("candy-land")) Spec = TEXT("yoshino_cherry");
		if (Hole.Course == TEXT("cliff-coast") && (Spec == TEXT("pine") || Spec == TEXT("spruce"))) Spec = TEXT("aleppo");
		else if (Hole.Course == TEXT("cliff-coast") && Spec == TEXT("oak")) Spec = TEXT("cypress");
		else if (Hole.Course == TEXT("old-heath")) Spec = (Spec == TEXT("spruce") || Spec == TEXT("pine")) ? TEXT("pine") : TEXT("oak");
		TArray<USkeletalMesh*> SMList = FindLocalMegaplantAssemblies(Spec);
		if (SMList.Num() == 0) SMList = FindLocalMegaplantAssemblies(TEXT("oak"));
		if (SMList.Num() > 0)
		{
			USkeletalMesh* HM = SMList[StIdx % SMList.Num()];
			const FBox Box = HM->GetImportedBounds().GetBox();
			const double MeshH = FMath::Max(1.0, (double)(Box.Max.Z - Box.Min.Z));
			const double Scale = (double)ST.Height * 100.0 / MeshH;
			const float GroundY = Hole.HeightAt(ST.X, ST.Z);
			const float DhDx = (Hole.HeightAt(ST.X + 1.5f, ST.Z) - Hole.HeightAt(ST.X - 1.5f, ST.Z)) / 3.0f;
			const float DhDz = (Hole.HeightAt(ST.X, ST.Z + 1.5f) - Hole.HeightAt(ST.X, ST.Z - 1.5f)) / 3.0f;
			const float StSlope = FMath::Sqrt(DhDx * DhDx + DhDz * DhDz);
			const float StSink = FMath::Clamp(0.50f + StSlope * 1.15f, 0.50f, 1.8f);
			const FVector At = Hq::ToUnreal(ST.X, GroundY - StSink, ST.Z) - FVector(0.0, 0.0, (double)Box.Min.Z * Scale);
			UInstancedSkinnedMeshComponent* HC = NewObject<UInstancedSkinnedMeshComponent>(this);
			HC->SetupAttachment(RootComponent);
			HC->SetMobility(EComponentMobility::Static);
			HC->SetSkinnedAsset(HM);
			HC->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			HC->SetCastShadow(true);
			HC->RegisterComponent();
			HoleParts.Add(HC);
			ApplyMegaplantSeasonTint(HC, HM, Spec, StIdx % 2, Hole.bAutumn);
			TArray<FTransform> Xf = { FTransform(FRotator(0.f, (Hole.Number * 53.f + StIdx * 119.f), 0.f), At, FVector(Scale * 1.12, Scale * 1.12, Scale)) };
			TArray<int32> An = { 0 };
			HC->AddInstances(Xf, An, false, false);
			HC->MarkRenderStateDirty();
		}
	}

	// =========================================================================
	// 20c. REAL BANK-TO-BANK CROSS-FAIRWAY WATER BRIDGE (courseBridgeSpan)
	// =========================================================================
	if (Hole.Bridge.bValid)
	{
		const float DX = Hole.Bridge.Bx - Hole.Bridge.Ax;
		const float DZ = Hole.Bridge.Bz - Hole.Bridge.Az;
		const float SpanLen = FMath::Max(4.0f, FMath::Sqrt(DX * DX + DZ * DZ));
		const float DirX = DX / SpanLen;
		const float DirZ = DZ / SpanLen;
		const float PerpX = -DirZ;
		const float PerpZ = DirX;
		const FVector UDir = Hq::ToUnreal(DirX, 0.f, DirZ);
		const float BridgeYaw = FMath::RadiansToDegrees(FMath::Atan2(UDir.Y, UDir.X));
		const float MidX = 0.5f * (Hole.Bridge.Ax + Hole.Bridge.Bx);
		const float MidZ = 0.5f * (Hole.Bridge.Az + Hole.Bridge.Bz);
		const float MidY = FMath::Max(Hole.WaterLevel + 0.35f, 0.5f * (Hole.Bridge.Ay + Hole.Bridge.By));
		if (!SpawnFabBridge(Hq::ToUnreal(MidX, MidY, MidZ), BridgeYaw, SpanLen + 1.6f, 3.6f, SpanLen >= 10.f))
		{
		const float ArchPeak = FMath::Clamp(SpanLen * 0.085f, 0.65f, 2.2f);
		// Heavy granite abutments on both banks
		for (const float EndT : { 0.0f, 1.0f })
		{
			const float EX = FMath::Lerp(Hole.Bridge.Ax, Hole.Bridge.Bx, EndT);
			const float EZ = FMath::Lerp(Hole.Bridge.Az, Hole.Bridge.Bz, EndT);
			const float EY = FMath::Lerp(Hole.Bridge.Ay, Hole.Bridge.By, EndT);
			HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_GraniteRock"), Hq::ToUnreal(EX, EY - 0.55f, EZ), FVector(2.2f, 3.6f, 2.4f), FRotator(0.f, BridgeYaw, 0.f)));
		}
		const int32 Steps = FMath::Clamp(FMath::CeilToInt(SpanLen / 1.35f), 5, 36);
		const float StepLen = SpanLen / (float)Steps;
		for (int32 I = 0; I < Steps; I++)
		{
			const float T = ((float)I + 0.5f) / (float)Steps;
			const float SX = FMath::Lerp(Hole.Bridge.Ax, Hole.Bridge.Bx, T);
			const float SZ = FMath::Lerp(Hole.Bridge.Az, Hole.Bridge.Bz, T);
			const float BaseY = FMath::Lerp(Hole.Bridge.Ay, Hole.Bridge.By, T);
			const float ArchY = ArchPeak * FMath::Sin(T * PI);
			const float Slope = ((Hole.Bridge.By - Hole.Bridge.Ay) + ArchPeak * PI * FMath::Cos(T * PI)) / SpanLen;
			const float PitchDeg = FMath::RadiansToDegrees(FMath::Atan(Slope));
			HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Timber"), Hq::ToUnreal(SX, BaseY + ArchY, SZ), FVector(StepLen * 1.06f, 3.1f, 0.22f), FRotator(PitchDeg, BridgeYaw, 0.f)));
			const bool bSakuraBridge = false;
			const TCHAR* RailMat = bSakuraBridge ? TEXT("M_RedPaint") : TEXT("M_DarkTimber");
			for (const float Side : { -1.48f, 1.48f })
			{
				const float RX = SX + PerpX * Side;
				const float RZ = SZ + PerpZ * Side;
				HoleParts.Add(AddShape(TEXT("Cube"), RailMat, Hq::ToUnreal(RX, BaseY + ArchY + 0.98f, RZ), FVector(StepLen * 1.08f, 0.16f, 0.15f), FRotator(PitchDeg, BridgeYaw, 0.f)));
				if (bSakuraBridge)
				{
					HoleParts.Add(AddShape(TEXT("Cube"), RailMat, Hq::ToUnreal(RX, BaseY + ArchY + 0.52f, RZ), FVector(StepLen * 1.06f, 0.10f, 0.10f), FRotator(PitchDeg, BridgeYaw, 0.f)));
				}
				if (I % 2 == 0 || I == Steps - 1)
				{
					HoleParts.Add(AddShape(TEXT("Cube"), RailMat, Hq::ToUnreal(RX, BaseY + ArchY + 0.50f, RZ), FVector(0.18f, 0.18f, 1.14f), FRotator(0.f, BridgeYaw, 0.f)));
					if (bSakuraBridge && (I == 0 || I == Steps - 1 || I == Steps / 2))
					{
						// Giboshi bronze post finial on vermilion bridge posts
						HoleParts.Add(AddShape(TEXT("Sphere"), TEXT("M_Bronze"), Hq::ToUnreal(RX, BaseY + ArchY + 1.18f, RZ), FVector(0.22f, 0.22f, 0.24f), FRotator::ZeroRotator));
					}
				}
			}
			if (I > 0 && I < Steps - 1 && I % 4 == 0)
			{
				for (const float Side : { -1.2f, 1.2f })
				{
					const float PX = SX + PerpX * Side;
					const float PZ = SZ + PerpZ * Side;
					HoleParts.Add(AddShape(TEXT("Cylinder"), TEXT("M_DarkTimber"), Hq::ToUnreal(PX, BaseY + ArchY - 1.6f, PZ), FVector(0.24f, 0.24f, 3.4f), FRotator::ZeroRotator));
				}
			}
		}
		}
	}

	// =========================================================================
	// 21. RAVINE ARCHED TIMBER & STONE BRIDGE (creek-bridge + rocky-creek-ravine)
	// =========================================================================
	if (!Hole.Bridge.bValid && Hole.SurfaceRes > 0 && Hole.Arch.HasFeature(TEXT("creek-bridge")) && Hole.Arch.HasFeature(TEXT("rocky-creek-ravine")))
	{
		const float HoleDist = FVector2D::Distance(FVector2D(Hole.Tee.X, Hole.Tee.Z), FVector2D(Hole.Pin.X, Hole.Pin.Z));
		const float BridgeF = FMath::Clamp(HoleDist * 0.28f, 38.f, 95.f);
		const float BridgeSide = (Hole.Number % 2 == 1) ? -14.5f : 14.5f;
		const float BX = Hole.Tee.X + C * BridgeSide + S * BridgeF;
		const float BZ = Hole.Tee.Z + S * BridgeSide - C * BridgeF;
		const float BY = Hole.HeightAt(BX, BZ);
		const float Yaw = -FMath::RadiansToDegrees(Hole.TeeHeading);
		const FVector RavineUDir = Hq::ToUnreal(S, 0.f, -C);
		const float RavineBridgeYaw = FMath::RadiansToDegrees(FMath::Atan2(RavineUDir.Y, RavineUDir.X));
		if (!SpawnFabBridge(Hq::ToUnreal(BX, FMath::Max(Hole.WaterLevel + 0.35f, BY + 0.2f), BZ), RavineBridgeYaw, 10.5f, 3.2f, true))
		{
		// Twin stone bridge abutments + arched timber deck + dark timber handrails
		for (const float End : { -4.2f, 4.2f })
		{
			const float AX = BX + S * End;
			const float AZ = BZ - C * End;
			HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Rock"), Hq::ToUnreal(AX, Hole.HeightAt(AX, AZ) + 0.55f, AZ), FVector(2.8f, 1.4f, 1.45f), FRotator(0.f, Yaw, 0.f)));
		}
		for (int32 Seg = -3; Seg <= 3; Seg++)
		{
			const float FOff = Seg * 1.18f;
			const float ArchY = 0.65f + 0.42f * FMath::Cos(Seg * 0.42f);
			const float SX = BX + S * FOff;
			const float SZ = BZ - C * FOff;
			const float Pitch = -Seg * 3.8f;
			HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Timber"), Hq::ToUnreal(SX, BY + ArchY, SZ), FVector(2.35f, 1.24f, 0.14f), FRotator(Pitch, Yaw, 0.f)));
			if (Seg % 2 == 0)
			{
				for (const float RailS : { -1.08f, 1.08f })
				{
					const float RX = SX + C * RailS;
					const float RZ = SZ + S * RailS;
					HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_DarkTimber"), Hq::ToUnreal(RX, BY + ArchY + 0.52f, RZ), FVector(0.11f, 0.11f, 1.05f), FRotator(0.f, Yaw, 0.f)));
				}
			}
		}
		for (const float RailS : { -1.08f, 1.08f })
		{
			const float RX = BX + C * RailS;
			const float RZ = BZ + S * RailS;
			HoleParts.Add(AddShape(TEXT("Cube"), TEXT("M_Timber"), Hq::ToUnreal(RX, BY + 1.48f, RZ), FVector(0.10f, 8.2f, 0.12f), FRotator(0.f, Yaw, 0.f)));
		}
		}
	}

	// Pass 6: Universal procedural golf course architecture (smooth 3D gravel cart paths, fences, bunker lips, stone+reed shorelines, tree undergrowth)
	HqCourseArch::FPathAudit PathAudit;
	if (HqCourseArch::IsEnabledFor(Hole))
	{
		HqCourseArch::Build(this, Hole, HoleParts, &PathAudit);
		if (Hole.IsReferenceStand() && Hole.bSummerStudy && (Hole.Season.Active || FParse::Param(FCommandLine::Get(),TEXT("HqBankBeds"))) && PathAudit.Centreline.Num()>1)
		{
				const auto& Route = PathAudit.Centreline;
				auto RoadDistance = [&Route](const FVector2f& P)
				{
					float Best = MAX_flt;
					for (int32 K=1; K<Route.Num(); ++K)
					{
						const FVector2f Delta = Route[K]-Route[K-1];
						const float T = FMath::Clamp(FVector2f::DotProduct(P-Route[K-1],Delta)/FMath::Max(0.001f,Delta.SizeSquared()),0.f,1.f);
						Best = FMath::Min(Best,(P-Route[K-1]-T*Delta).SizeSquared());
					}
					return FMath::Sqrt(Best);
				};


				// Cluster existing bracken scans in the cool pockets below the granite.
				bool FernPlaced=false, ShrubPlaced=false;
				for (const auto& Part : HoleParts)
				{
					auto* Field = Cast<UInstancedSkinnedMeshComponent>(Part.Get());
					if (!Field) continue;
					const auto* Fern = Cast<USkeletalMesh>(Field->GetSkinnedAsset());
					if (!Fern) continue;
					const bool Woody = Fern->GetName().Contains(TEXT("Arroyo_Willow"));
					if (!Woody && !Fern->GetName().Contains(TEXT("Bracken_Fern"))) continue;
					bool& Placed = Woody ? ShrubPlaced : FernPlaced;
					if (Placed) continue;
					Placed = true;
					const FBox Bounds=Fern->GetImportedBounds().GetBox();
					const float Height=FMath::Max(10.f,float(Bounds.GetSize().Z));
					float MinClear = MAX_flt;
					FRandomStream Herb(Woody ? 8271 : 91881);
					TArray<FTransform> Ferns;
					// Follow long contours, interrupted by sheltered gaps. A
					// declining height profile leaves grass at the lower edge.
					struct FRun { FVector2f A,B; float Width, Height; };
					const FRun Runs[] = {
						{{-108,-437},{-78,-496},9,5.2f},{{-101,-475},{-88,-518},8,4.7f},
						{{-39,-603},{-8,-637},11,5.8f},{{10,-632},{48,-600},12,6.1f},
						{{42,-601},{51,-578},7,3.8f},{{-39,-183},{-12,-229},10,4.8f},
						{{106,-148},{101,-218},9,5.3f},{{44,-398},{36,-449},10,5.7f}
					};
					for (const FRun& Run : Runs)
					for (int32 J=0; J<(Woody ? 195 : 370); ++J)
					{
						const float T=Herb.FRand();
						const float Side=Herb.FRandRange(-1.f,1.f);
						const FVector2f Dir=(Run.B-Run.A).GetSafeNormal();
						const float ArcDistance=T*(Run.B-Run.A).Size();
						const FVector2f P=Run.A+Dir*ArcDistance+FVector2f(-Dir.Y,Dir.X)*(Run.Width*Side+3.f*FMath::Sin(.31f*ArcDistance));
						const float Wave=FMath::PerlinNoise2D(FVector2D(P.X*.085,P.Y*.085));
						const float Mass=FMath::Clamp(1.f-1.32f*Side*Side+Wave-.32f*FMath::Cos(ArcDistance*.35f),0.f,1.f);
						if (Mass < (Woody ? .25f : .07f) || (!Woody && Mass>.8f)) continue;
						FHqHole::FSurfaceSample Soil;
						if (!Hole.SampleSurface(P.X,P.Y,Soil) || Soil.Fairway<8.f || Soil.Green<1.6f ||
							Soil.Bunker<1.4f || Soil.Tee<6.f || Soil.Water<1.14f ||
							Hole.IsInsideLandmarkExclusion(P.X,P.Y,2.f) || !Hole.IsClearOfPlayable(P.X,P.Y,8.f)) continue;
						const float Y=HqCourseArch::DrawnGroundHeight(Hole,P.X,P.Y);
						const float FernScale=(Woody ? 100.f*Run.Height : 87.f)*Herb.FRandRange(.52f,1.13f)*FMath::Clamp(.32f+.68f*Mass,.42f,1.f)/Height;
						const float Clear=RoadDistance(P)-float(Bounds.GetExtent().Size2D())*.01f*FernScale;
						if (Clear<2.1f || FVector2f::Distance(P,FVector2f(-85.7f,-428.5f))<10.f) continue;
						if (Woody && Ferns.ContainsByPredicate([&](const FTransform& Other){
							return FVector::Dist2D(Other.GetLocation(),Hq::ToUnreal(P.X,Y,P.Y)) < 244.;
						})) continue;
						MinClear=FMath::Min(MinClear,Clear);
						Ferns.Emplace(FRotator(0,Herb.FRandRange(0.f,360.f),0),Hq::ToUnreal(P.X,Y-.04f-Bounds.Min.Z*.01f*FernScale,P.Y),FVector(FernScale));
					}
					TArray<int32> Indices;
					Indices.Init(0,Ferns.Num());
					Field->AddInstances(Ferns,Indices,false);
					UE_LOG(LogHq,Display,TEXT("[HQ_STAND] bank beds=%d clear=%.2f species=%s"),Ferns.Num(),MinClear,*Fern->GetName());
				}

		}
	}

	// Ground-truth C++ visual geometry audit over every actually spawned component/instance on this hole.
	if (Hole.SurfaceRes > 0)
	{
		const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
		const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
		const float HoleDist = FVector2D::Distance(Tee2D, Pin2D);
		const FVector2D Fwd = (Pin2D - Tee2D).GetSafeNormal();
		const FVector2D Right(-Fwd.Y, Fwd.X);
		float MaxPlayAlong = HoleDist;
		for (const FHqTeeMarker& Tm : Hole.Tees)
		{
			MaxPlayAlong = FMath::Max(MaxPlayAlong, FVector2D::DotProduct(FVector2D(Tm.Pos.X, Tm.Pos.Z) - Tee2D, Fwd));
		}
		constexpr int32 ScanN = 24;
		for (int32 Iz = 0; Iz <= ScanN; Iz++)
		for (int32 Ix = 0; Ix <= ScanN; Ix++)
		{
			const float Sx = Hole.MinX + Hole.Width * ((float)Ix / (float)ScanN);
			const float Sz = Hole.MinZ + Hole.Depth * ((float)Iz / (float)ScanN);
			FHqHole::FSurfaceSample Ss;
			if (Hole.SampleSurface(Sx, Sz, Ss) && (Ss.Fairway <= 2.5f || Ss.Green < 1.25f || Ss.Tee <= 2.5f || Ss.Bunker < 1.15f))
			{
				MaxPlayAlong = FMath::Max(MaxPlayAlong, FVector2D::DotProduct(FVector2D(Sx, Sz) - Tee2D, Fwd));
			}
		}

		auto IsPlannedTree = [&](float Xg, float Zg, int32 Stride) -> bool
		{
			for (const FHqStrategicTree& St : Hole.StrategicTrees)
			{
				if (FMath::Square(St.X - Xg) + FMath::Square(St.Z - Zg) < 4.0f) return true;
			}
			for (int32 Pi = 0; Pi + Stride <= Hole.Plants.Num(); Pi += Stride)
			{
				if (FMath::Square(Hole.Plants[Pi + 1] - Xg) + FMath::Square(Hole.Plants[Pi + 3] - Zg) < 4.0f) return true;
			}
			return false;
		};

		int32 LegacyViolations = 0;
		int32 CheckedTall = 0;
		int32 CorridorViolations = 0;
		int32 BelowSkyTurf = 0;
		int32 BackdropInFront = 0;
		int32 BackdropWithin120 = 0;
		TArray<FString> Samples;

		const bool bTraceStems = Hole.IsReferenceStand() && FParse::Param(FCommandLine::Get(), TEXT("HqTraceStems"));
		auto CheckPlacement = [&](const FString& CompLabel, const FVector& WorldLocCm, float RadiusM, float HeightM, bool bBelowTurf=false)
		{
			if (HeightM < 2.5f) return;
			CheckedTall++;
			const float Xg = (float)(WorldLocCm.Y / 100.0);
			const float Zg = (float)(-WorldLocCm.X / 100.0);
			// Compare actual instance roots to the authoritative collision field.
			// Include all tall objects so a missing species cannot be silently ignored.
			if (bTraceStems)
				UE_LOG(LogHq, Display, TEXT("[HQ_STAND] root=%.4f,%.4f,%.2f,%s"), Xg, Zg, HeightM, *CompLabel);
			const float CheckMargin = FMath::Clamp(RadiusM + 6.0f, 10.0f, 26.0f);
			const bool bClear = Hole.IsClearOfPlayable(Xg, Zg, CheckMargin);
			// Retain the old measurement alongside the corrected count for the pilot.
			if (Hole.IsReferenceStand() && !bClear && !IsPlannedTree(Xg, Zg, 5)) ++LegacyViolations;
			if (IsPlannedTree(Xg, Zg, Hole.PlantFloats)) return;
			const float Along = FVector2D::DotProduct(FVector2D(Xg, Zg) - Tee2D, Fwd);
			const float Lat = FVector2D::DotProduct(FVector2D(Xg, Zg) - Tee2D, Right);
			const bool bBackdrop = (HeightM >= 35.0f || RadiusM >= 40.0f);
			if (bBackdrop)
			{
				const float NearestEdge = Along - RadiusM;
				if (FMath::Abs(Lat) < RadiusM + 60.0f)
				{
					if (NearestEdge < HoleDist) BackdropInFront++;
					if (NearestEdge < MaxPlayAlong + 120.0f)
					{
						BackdropWithin120++;
						UE_LOG(LogHq, Display, TEXT("[HQ_STAND] backdrop=%s along=%.1f radius=%.1f height=%.1f"), *CompLabel, Along, RadiusM, HeightM);
					}
				}
			}
			if (!bClear)
			{
				CorridorViolations++;
				if (bBelowTurf) ++BelowSkyTurf;
				if (Hole.IsReferenceStand())
				{
					UE_LOG(LogHq, Display, TEXT("[HQ_STAND] conflict=%s x=%.2f z=%.2f radius=%.2f height=%.2f"), *CompLabel, Xg, Zg, RadiusM, HeightM);
				}
				if (Samples.Num() < 5)
				{
					Samples.Add(FString::Printf(TEXT("{\"comp\":\"%s\",\"along\":%.1f,\"lat\":%.1f,\"r\":%.1f,\"h\":%.1f}"), *CompLabel, Along, Lat, RadiusM, HeightM));
				}
			}
		};

		for (const TObjectPtr<UActorComponent>& Comp : HoleParts)
		{
			if (!Comp) continue;
			if (const UInstancedStaticMeshComponent* Ism = Cast<UInstancedStaticMeshComponent>(Comp.Get()))
			{
				const UStaticMesh* Mesh = Ism->GetStaticMesh();
				if (!Mesh) continue;
				const FBox Box = Mesh->GetBoundingBox();
				const FString Label = Mesh->GetName();
				const int32 Count = Ism->GetInstanceCount();
				const bool bBelowTurf=Ism->ComponentHasTag(TEXT("BelowSkyTurf"));
				for (int32 i = 0; i < Count; i++)
				{
					FTransform Xf;
					if (!Ism->GetInstanceTransform(i, Xf, true)) continue;
					const FVector Sc = Xf.GetScale3D().GetAbs();
					const float HeightM = (float)((Box.Max.Z - Box.Min.Z) * Sc.Z / 100.0);
					const float RadiusM = (float)(FMath::Max((Box.Max.X - Box.Min.X) * Sc.X, (Box.Max.Y - Box.Min.Y) * Sc.Y) * 0.5 / 100.0);
					CheckPlacement(Label, Xf.GetLocation(), RadiusM, HeightM, bBelowTurf);
				}
			}
			else if (const UInstancedSkinnedMeshComponent* Skm = Cast<UInstancedSkinnedMeshComponent>(Comp.Get()))
			{
				const USkinnedAsset* Asset = Skm->GetSkinnedAsset();
				if (!Asset) continue;
				const FBox Box = Asset->GetBounds().GetBox();
				const FString Label = Asset->GetName();
				const int32 Count = Skm->GetInstanceCount();
				for (int32 i = 0; i < Count; i++)
				{
					FTransform Xf;
					if (!Skm->GetInstanceTransform(FPrimitiveInstanceId{ i }, Xf, true)) continue;
					const FVector Sc = Xf.GetScale3D().GetAbs();
					const float HeightM = (float)((Box.Max.Z - Box.Min.Z) * Sc.Z / 100.0);
					const float RadiusM = (float)(FMath::Max((Box.Max.X - Box.Min.X) * Sc.X, (Box.Max.Y - Box.Min.Y) * Sc.Y) * 0.5 / 100.0);
					if (bTraceStems && Label.StartsWith(TEXT("Tree_")))
					{
						const USkeletalMesh* TreeMesh = Cast<USkeletalMesh>(Asset);

						const FVector Imported = (TreeMesh ? TreeMesh->GetImportedBounds().BoxExtent : Box.GetExtent()) * Sc;
						const FVector RootPos = Xf.GetLocation();
						if (Hole.bSummerStudy)
							UE_LOG(LogHq,Display,TEXT("[HQ_STAND] scan=%.4f,%.4f,%.5f,%.5f,%.5f,%.4f,%s"),
								RootPos.Y*.01,-RootPos.X*.01,Sc.X,Sc.Y,Sc.Z,Imported.Z*.02,*Label);
						UE_LOG(LogHq,Display,TEXT("[HQ_STAND] crown=%.4f,%.4f,%.4f"),
							RootPos.Y*0.01,-RootPos.X*0.01,FMath::Max(Imported.X,Imported.Y)*0.01);
					}
					CheckPlacement(Label, Xf.GetLocation(), RadiusM, HeightM);
				}
			}
		}

		const TCHAR* StyleStr = Hole.bBlock ? TEXT("block") : (Hole.bCartoon ? TEXT("tecknat") : (Hole.bAutumn ? TEXT("host") : TEXT("sommar")));
		const FString SampleArr = FString::Join(Samples, TEXT(","));
		if (Hole.IsReferenceStand())
		{
			UE_LOG(LogHq, Display, TEXT("[HQ_STAND] stride=%d violations=%d legacyStride5=%d"), Hole.PlantFloats, CorridorViolations, LegacyViolations);
		}
		UE_LOG(LogHq, Display,
			TEXT("[HQ_AUDIT] {\"course\":\"%s\",\"hole\":%d,\"style\":\"%s\",\"holeDistM\":%.1f,\"maxPlayAlongM\":%.1f,\"checkedTall\":%d,\"corridorViolations\":%d,\"belowSkyTurf\":%d,\"backdropInFront\":%d,\"backdropWithin120m\":%d,\"pathEmitted\":%s,\"pathLengthM\":%.1f,\"pathMaxDegPer10m\":%.2f,\"pathOmitReason\":\"%s\",\"samples\":[%s]}"),
			*Hole.Course, Hole.Number, StyleStr, HoleDist, MaxPlayAlong, CheckedTall, CorridorViolations, BelowSkyTurf, BackdropInFront, BackdropWithin120,
			PathAudit.bEmitted ? TEXT("true") : TEXT("false"), PathAudit.LengthM, PathAudit.MaxDegPer10m, *PathAudit.OmitReason, *SampleArr);
	}
}

/** Blades of grass in the rough round the player: laid anew where the ball comes to rest. */
void AHqWorld::PlaceGrass(const FVector& Round)
{
	if (Hole.IsStylizedGolf() || Hole.bBlock || (!Hole.bCartoon && !Hole.Season.Active && (Hole.Course == TEXT("block-kingdom") || Hole.Course == TEXT("block-valley"))))
	{
		if (Grass) Grass->ClearInstances();
		if (Grass2) Grass2->ClearInstances();
		return;
	}
	if (FVector::DistSquaredXY(Round, GrassAt) < FMath::Square(1600.0)) return;
	GrassAt = Round;
	if (Hole.SurfaceRes <= 0) return;

	// The tuft atlas uses crossed cards. At playing distance use the original
	// curved blade meshes with an opaque material and per-instance tint.
	const bool bSod = Hole.Season.Active || (Hole.IsReferenceStand() && Hole.bSummerStudy);
	UMaterialInterface* Meadow = bSod ? Asset<UMaterialInterface>(TEXT("/Game/SW/M_Sod.M_Sod")) : Hole.IsReferenceStand() ? Asset<UMaterialInterface>(TEXT("/Game/SW/M_Meadow.M_Meadow")) : nullptr;
	auto LoadTuft = [Meadow](const TCHAR* Cards, const TCHAR* Stems) {
		const TCHAR* Which = Meadow ? Stems : Cards;
		const FString Path = FString::Printf(TEXT("/Game/SW/Meshes/%s.%s"), Which, Which);
		return LoadObject<UStaticMesh>(nullptr, *Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
	};
	UStaticMesh* Clump = LoadTuft(TEXT("SM_FescueTuftA"), bSod ? TEXT("SM_SodA") : TEXT("SM_FescueClump"));
	if (!Clump) Clump = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/SW/Meshes/SM_grass.SM_grass"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	if (!Clump) return;
	UStaticMesh* ClumpB = LoadTuft(TEXT("SM_FescueTuftB"), bSod ? TEXT("SM_SodB") : TEXT("SM_FescueClumpB"));
	UStaticMesh* ClumpC = LoadTuft(TEXT("SM_FescueTuftC"), bSod ? TEXT("SM_SodC") : TEXT("SM_FescueClumpC"));
	UStaticMesh* ClumpFar = LoadTuft(TEXT("SM_FescueTuftD"), bSod ? TEXT("SM_SodD") : TEXT("SM_FescueFar"));
	if (!ClumpB) ClumpB = Clump;
	if (!ClumpC) ClumpC = Clump;
	if (!ClumpFar) ClumpFar = Clump;

	if (!Grass)
	{
		Grass = AddPlants(Clump, 230.f, 320.f); // v8: far rough fields 60-250 m must survive culling
		Grass->bEvaluateWorldPositionOffset = false;
		Grass->SetMobility(EComponentMobility::Movable);
		Grass->SetCastShadow(bSod);
	}
	// A2: clump variants B/C nearby, wider-blade far LOD beyond 55 m
	if (!Grass2) { Grass2 = AddPlants(ClumpB, 230.f, 320.f); Grass2->SetCastShadow(bSod); Grass2->bEvaluateWorldPositionOffset = false; }
	if (!Grass3) { Grass3 = AddPlants(ClumpC, 230.f, 320.f); Grass3->SetCastShadow(bSod); Grass3->bEvaluateWorldPositionOffset = false; }
	if (!GrassFar) { GrassFar = AddPlants(ClumpFar, 230.f, 320.f); GrassFar->SetCastShadow(bSod); GrassFar->bEvaluateWorldPositionOffset = false; }
	if (Meadow)
	{
		for (UHierarchicalInstancedStaticMeshComponent* Layer : { Grass.Get(), Grass2.Get(), Grass3.Get(), GrassFar.Get() })
		{
			if (Layer) Layer->SetMaterial(0, Meadow);
		}
	}
	for (const auto& Local : LieGrass) Local->ClearInstances();
	Grass->ClearInstances();
	if (Grass2) Grass2->ClearInstances();
	if (Grass3) Grass3->ClearInstances();
	if (GrassFar) GrassFar->ClearInstances();

	const float Cx = (float)(Round.Y / 100.0);
	const float Cz = (float)(-Round.X / 100.0);
	// The resting ball: no tufts on it, and only short ones close by (see FillRing).
	const float BallX = (float)(GrassBall.Y / 100.0);
	const float BallZ = (float)(-GrassBall.X / 100.0);
	FRandomStream Dice(Hole.Number * 977 + 5);

	TArray<FTransform> LocalPatches[4];
	TArray<float> LocalColours[4];
	TArray<FTransform> Where, WhereB, WhereC, WhereFar;
	TArray<float> Tints, TintsB, TintsC, TintsFar;
	Where.Reserve(16000);

	// v8: irregular rough patches (0.5-4 m) plus larger 5-20 m fields filling the slope between the
	// first cut and the tree line. Noise decides the patches, never the hole spline; borders feather out.
	auto Noise = [](float X, float Z) -> float
	{
		const float IX = FMath::FloorToFloat(X), IZ = FMath::FloorToFloat(Z);
		float FX = X - IX, FZ = Z - IZ;
		FX = FX * FX * (3.f - 2.f * FX); FZ = FZ * FZ * (3.f - 2.f * FZ);
		auto H = [](float A, float B) { const float V = FMath::Sin(A * 127.1f + B * 311.7f) * 43758.5453f; return V - FMath::FloorToFloat(V); };
		return FMath::Lerp(FMath::Lerp(H(IX, IZ), H(IX + 1.f, IZ), FX), FMath::Lerp(H(IX, IZ + 1.f), H(IX + 1.f, IZ + 1.f), FX), FZ);
	};
	auto EvalField = [&](float X, float Z, float& OutDensity, float& OutHeightScale, float& OutFairway) -> bool
	{
		const float U = (X - Hole.MinX) / Hole.Width;
		const float V = (Z - Hole.MinZ) / Hole.Depth;
		if (U <= 0.f || V <= 0.f || U >= 1.f || V >= 1.f) return false;
		const int32 I = (FMath::FloorToInt(V * Hole.SurfaceRes) * Hole.SurfaceRes + FMath::FloorToInt(U * Hole.SurfaceRes)) * 4;
		const float Fairway = (Hole.SurfaceA[I] - 128) / 10.f;
		const float GrVal   = Hole.SurfaceA[I + 1] / 100.f;
		const float BkVal   = Hole.SurfaceA[I + 2] / 100.f;
		const float Tee     = (Hole.SurfaceA[I + 3] - 128) / 10.f;
		const float Shade   = Hole.SurfaceB[I] / 170.f;
		const float WaVal   = Hole.SurfaceB[I + 1] / 100.f;
		const bool bPathTex = (Hole.SurfaceB[I + 2] > 85);

		// Clean: tee + surround, fairway, first cut, green + fringe, bunker + lip, water, cart path
		if (Tee < 2.6f || GrVal < 1.30f + Hole.FringeNorm * 1.25f || BkVal < 1.55f || WaVal < 1.25f || bPathTex) return false; // v12: keep strips off bunker surrounds
		if (Fairway < 3.0f) return false; // v12: min 3 m first cut

		// Domain-warped noise: small patches ~1.5-4 m and big fields ~8-20 m, independent of the spline
		const float WX = X + (Noise(X / 9.f + 3.1f, Z / 9.f) - 0.5f) * 5.f;
		const float WZ = Z + (Noise(X / 9.f, Z / 9.f + 7.7f) - 0.5f) * 5.f;
		const float Big = Noise(WX / 13.f, WZ / 13.f) * 0.65f + Noise(WX / 6.5f + 11.f, WZ / 6.5f) * 0.35f;
		const float Small = Noise(WX / 2.3f + 5.f, WZ / 2.3f + 2.f);

		// Start outside the first cut with a wandering inner edge (2.7-5 m), full a few metres further out
		const float Inner = FMath::SmoothStep(0.15f, 1.1f + (Noise(X / 7.f, Z / 7.f) - 0.5f) * 0.5f, Fairway);
		// Large fields where the big noise is high; scattered small patches elsewhere
		const float Field = FMath::SmoothStep(0.30f, 0.46f, Big);
		const float Patch = FMath::SmoothStep(0.55f, 0.68f, Small) * 0.85f;
		// Thin toward deep forest floor (leaf litter takes over) but keep clumps at the forest edge
		const float ForestThin = 1.f - 0.35f * FMath::SmoothStep(0.85f, 1.25f, Shade);
		// A: cover the whole visible rough, clustered in irregular 1-6 m belts, never a thin border
		// A: irregular 1-6 m groups of tall fescue, shorter thinner grass between; denser toward outer rough / forest edge
		const float Group = FMath::SmoothStep(0.40f, 0.62f, Small * 0.7f + Big * 0.3f);
		const float Outer = FMath::SmoothStep(4.5f, 14.f, Fairway);
		const float Belt = FMath::Lerp(0.16f, 0.95f, Group) * FMath::Lerp(0.75f, 1.15f, Outer);
		float D = Inner * Belt * FMath::Lerp(1.f, 1.1f, FMath::SmoothStep(0.4f, 0.9f, Shade));

		// Pond bank: rough patches on the bank above the shore, outside the wet mud
		if (WaVal < 1.9f && Tee > 3.0f) D = FMath::Max(D, FMath::SmoothStep(1.02f, 1.18f, WaVal) * FMath::Max(Field, Patch * 0.9f));
		if (D < 0.05f) return false;
		OutDensity = D;
		OutHeightScale = FMath::Lerp(0.55f, 1.f, Group) * FMath::Lerp(0.50f, 1.f, FMath::SmoothStep(3.0f, 6.5f, Fairway)); // grows up gradually from the first cut
		OutFairway = Fairway;
		return true;
	};

	auto FillRing = [&](float MinR, float MaxR, float StepM, bool bUnderlayer = false)
	{
		const int32 Cells = FMath::CeilToInt(MaxR / StepM);
		for (int32 Gz = -Cells; Gz <= Cells; Gz++)
		for (int32 Gx = -Cells; Gx <= Cells; Gx++)
		{
			const float BaseX = (bUnderlayer ? BallX : Cx) + Gx * StepM;
			const float BaseZ = (bUnderlayer ? BallZ : Cz) + Gz * StepM;
			const float R2 = bUnderlayer ? (Gx * Gx + Gz * Gz) * StepM * StepM : (BaseX - Cx) * (BaseX - Cx) + (BaseZ - Cz) * (BaseZ - Cz);
			if (R2 < MinR * MinR || R2 > MaxR * MaxR) continue;
			const float X = BaseX + Dice.FRandRange(-StepM * 0.85f, StepM * 0.85f); // wide enough that no grid shows
			const float Z = BaseZ + Dice.FRandRange(-StepM * 0.85f, StepM * 0.85f);
			float Dens = 0.f, HScale = 1.f, Fairway = 0.f;
			if (!EvalField(X, Z, Dens, HScale, Fairway)) continue;
			// Thick groups with thinner, shorter grass between them, never an even carpet of equal clumps
			const float Dryness = Meadow ? DryFraction(X, Z) : 0.f;
			if (Meadow) Dens *= FMath::Lerp(1.25f, 0.85f, Dryness);
			if (!bUnderlayer && Dice.FRand() > FMath::Lerp(0.30f, 1.f, FMath::Min(Dens, 1.f))) continue;
			const float BallD = FMath::Sqrt((X - BallX) * (X - BallX) + (Z - BallZ) * (Z - BallZ));
			if (BallD < (bUnderlayer ? 0.11f : 0.7f)) continue;

			const float Y = Hole.HeightAt(X, Z);
			if (Y < Hole.WaterLevel - 0.03f) continue;

			const float DistC = FMath::Sqrt((X - Cx) * (X - Cx) + (Z - Cz) * (Z - Cz));
			if (DistC > 80.f) continue; // v12 p4: none beyond 80 m

			// v12 p5: tuft colour = ground colour function at the tuft (same noise as M_Ground)
			auto SS = [](float A, float B, float V) { const float T = FMath::Clamp((V - A) / (B - A), 0.f, 1.f); return T * T * (3.f - 2.f * T); };
			const float P5Patch = Noise(X / 5.0f + 14.2f, Z / 5.0f + 14.2f) * 0.65f + Noise(X / 3.4f + 2.7f, Z / 3.4f + 2.7f) * 0.35f;
			const float P5Drift = Noise((X * 0.80f + Z * 0.60f) / 6.0f + 5.5f, (-X * 0.60f + Z * 0.80f) / 18.0f + 5.5f);
			const float P5Sel = FMath::Clamp(P5Patch * 0.6f + P5Drift * 0.4f, 0.f, 1.f);
			// Summer has no p5 ground: there the tufts stay green, a little drier in the drifts.
			const FVector3f Liv = Hole.bAutumn ? FVector3f(0.034f, 0.072f, 0.017f) : FVector3f(0.026f, 0.066f, 0.015f);
			const FVector3f Dry = Hole.bAutumn ? FVector3f(0.058f, 0.076f, 0.020f) : FVector3f(0.040f, 0.072f, 0.018f);
			const FVector3f Och = Hole.bAutumn ? (Meadow ? FVector3f(0.060f, 0.072f, 0.022f) : FVector3f(0.090f, 0.074f, 0.021f)) : FVector3f(0.066f, 0.078f, 0.022f);
			FVector3f Pal = FMath::Lerp(Liv, Dry, SS(0.42f, 0.62f, P5Sel));
			Pal = FMath::Lerp(Pal, Och, SS(0.56f, 0.76f, P5Sel) * 0.8f);
			if (Hole.bAutumn) Pal = FMath::Lerp(Pal, FVector3f(0.041f, 0.031f, 0.012f), SS(0.90f, 0.99f, P5Sel) * 0.6f);
			const float P5CutN = (Noise(X / 4.0f + 6.0f, Z / 4.0f + 6.0f) - 0.5f) * 3.0f;
			Pal = FMath::Lerp(Pal, Liv, (1.f - SS(2.0f, 4.5f, Fairway - 3.0f - P5CutN)) * 0.8f);
			if (Meadow) Pal = MeadowColour(Dryness, Fairway);

			float Keep = 1.f;
			if (DistC > 60.f) Keep *= 1.f - FMath::SmoothStep(60.f, 80.f, DistC);
			if (Keep < 1.f && Dice.FRand() > Keep) continue;
			// density noise varies 3-7 per m2 around 5, never 0: handled by ring step; mild variation
			const float VarN = Noise(X / 5.f + 2.2f, Z / 5.f + 4.4f);
			if (VarN < 0.25f && Dice.FRand() > 0.7f) continue;
			float FarShrink = 1.f;
			if (DistC > 60.f) FarShrink = FMath::Lerp(1.f, 0.7f, FMath::SmoothStep(60.f, 80.f, DistC));
			float Sxy = FMath::Lerp(0.55f, 0.90f, Dice.FRand()) * FarShrink * FMath::Lerp(0.75f, 1.f, HScale);
			float Sz = FMath::Lerp(0.55f, 0.92f, Dice.FRand()) * FarShrink * HScale;
			if (bUnderlayer)
			{
				const float Fade = 1.f - FMath::SmoothStep(1.7f, 3.2f, BallD);
				Sxy = Dice.FRandRange(0.27f, 0.51f);
				Sz = Fade * Dice.FRandRange(0.10f, 0.20f) * FMath::Lerp(0.50f, 1.f, HScale);
				Sz = FMath::Min(Sz, 0.03f + FMath::Max(0.f, BallD - 0.12f) * 0.28f);
				if (Sz < 0.025f) continue;
				Pal *= FVector3f(0.70f, 0.95f, 0.86f);
			}
			else if (BallD < 3.f)
			{
				// Tips stay under a line rising 0.30 m per metre from the ball, so it is seen from every side
				// (the tallest tuft mesh is 0.70 m and is rooted 0.08 m down).
				Sz = FMath::Min(Sz, (0.30f * (BallD - 0.35f) + 0.08f) / 0.70f);
				Sxy = FMath::Min(Sxy, Sz * 1.4f);
			}
			const FVector Loc = Hq::ToUnreal(X, HqCourseArch::DrawnGroundHeight(Hole, X, Z) - (bUnderlayer ? 0.004f : 0.08f), Z);
			const FTransform Xf(FRotator(0.f, Dice.FRand() * 360.f, 0.f), Loc, FVector(Sxy, Sxy, Sz));
			const int32 Cell = Meadow && DistC > 9.f ? 3 : FMath::Clamp(FMath::FloorToInt(Dice.FRand() * 4.f), 0, 3);
			if (Cell == 0) Where.Add(Xf);
			else if (Cell == 1) WhereB.Add(Xf);
			else if (Cell == 2) WhereC.Add(Xf);
			else WhereFar.Add(Xf);
			TArray<float>& TT = (Cell == 0 ? Tints : (Cell == 1 ? TintsB : (Cell == 2 ? TintsC : TintsFar)));
			TT.Append({ Pal.X, Pal.Y, Pal.Z, 1.f });
		}
	};

	if (bSod)
	{
		// Root each Nanite patch in a stable world cell. Camera movement
		// only changes residency, never the seed, spacing or orientation.
		// Stagger rows at equal area per tuft. A triangular cell has a
		// 38.5 cm covering radius. Keep jitter within 8 cm so adjacent
		// 49 cm patches still overlap, even at their farthest corners.
		constexpr float Pitch = 0.6662334f;
		constexpr float RowPitch = 0.62f*0.62f/Pitch;
		const bool bBank = Hole.bSummerStudy && Hole.IsReferenceStand() && (Hole.Season.Active || FParse::Param(FCommandLine::Get(),TEXT("HqBank")));
		const int32 CentreX = FMath::FloorToInt(Cx/Pitch);
		const int32 CentreZ = FMath::FloorToInt(Cz/RowPitch);
		for (int32 Row = CentreZ - 60; Row <= CentreZ + 60; ++Row)
		for (int32 Col = CentreX - 53; Col <= CentreX + 53; ++Col)
		{
			FRandomStream Patch(int32(HashCombine(GetTypeHash(Row),GetTypeHash(Col))));
			const float Angle = Patch.FRand()*UE_TWO_PI;
			const float Offset = 0.08f*FMath::Sqrt(Patch.FRand());
			const float X = (Col+0.5f*(Row&1))*Pitch + Offset*FMath::Cos(Angle);
			const float Z = Row*RowPitch + Offset*FMath::Sin(Angle);
			if (FMath::Square(X-Cx)+FMath::Square(Z-Cz)>34.f*34.f) continue;
			float Density, Height, Fair;
			if (!EvalField(X,Z,Density,Height,Fair)) continue;
			auto SodHeight = [&](float A, float B) { return HqCourseArch::DrawnGroundHeight(Hole,A,B); };
			const float Y = SodHeight(X,Z);
			if (Y < Hole.WaterLevel + 0.03f) continue;
			const float Dx = (SodHeight(X+0.28f,Z)-SodHeight(X-0.28f,Z))/0.56f;
			const float Dz = (SodHeight(X,Z+0.28f)-SodHeight(X,Z-0.28f))/0.56f;
			const FVector Up = FVector(Dz,-Dx,1.).GetSafeNormal();
			if (Up.Z < 0.80) continue;
			const float Spread = Patch.FRandRange(1.04f,1.22f);
			const float Length = (0.42f+0.58f*Height)*(0.85f+0.20f*Density)*Patch.FRandRange(0.86f,1.18f);
			const float Heading = Noise(X*0.18f,Z*0.18f)*1.95f + Patch.FRandRange(-0.42f,0.42f);
			const FQuat Rot = FQuat::FindBetweenNormals(FVector::UpVector,Up)*FQuat(FVector::UpVector,Heading);
			float Rise = Length;
			if (bBank)
			{
				const float Radial = FMath::Sqrt(FMath::Square(X-Cx)+FMath::Square(Z-Cz));
				const float Wave = FMath::Sin(0.47f*X+0.29f*Z) * FMath::Sin(0.83f*Z-0.21f*X);
				const float Thin = FMath::SmoothStep(11.f,34.f,Radial);
				const float Strip = 1.f-FMath::SmoothStep(0.7f,2.4f,FMath::Abs(Fair-4.8f-1.6f*Wave));
				Rise *= 1.f-Thin*(1.f-0.55f*Strip*FMath::SmoothStep(-0.45f,0.2f,Wave));
				Rise *= 1.f-FMath::SmoothStep(30.f,34.f,Radial);
				if (Rise < 0.045f) continue;
			}
			const FTransform Transform(Rot,Hq::ToUnreal(X,Y-0.012f,Z),FVector(Spread,Spread,Rise));
			const FVector3f Tint = MeadowColour(DryFraction(X,Z),Fair);
			const int32 Variant = Patch.RandRange(0,3);
			auto& Plants = Variant==0 ? Where : Variant==1 ? WhereB : Variant==2 ? WhereC : WhereFar;
			auto& Colours = Variant==0 ? Tints : Variant==1 ? TintsB : Variant==2 ? TintsC : TintsFar;
			// Only the patches whose leaves can intersect the ball need
			// world-position offset. Keep distant shadow pages cacheable.
			if (FMath::Square(X-BallX)+FMath::Square(Z-BallZ)<2.6f*2.6f)
			{
				LocalPatches[Variant].Add(Transform);
				LocalColours[Variant].Append({Tint.X,Tint.Y,Tint.Z,1.f});
				continue;
			}
			Plants.Add(Transform);
			Colours.Append({Tint.X,Tint.Y,Tint.Z,1.f});

		}
	}
	else if (Meadow)
	{
		FillRing(0.f, 9.f, 0.28f);
		FillRing(9.f, 20.f, 0.61f);
		FillRing(20.f, 40.f, 1.42f);
		// Infill between the larger clumps with low, tightly spaced tillers.
		if (FMath::Abs(BallX - Cx) < 18.f && FMath::Abs(BallZ - Cz) < 18.f)
		{
			const int32 Before = Where.Num() + WhereB.Num() + WhereC.Num() + WhereFar.Num();
			FillRing(0.f, 3.2f, 0.11f, true);
			const int32 Added = Where.Num() + WhereB.Num() + WhereC.Num() + WhereFar.Num() - Before;
			UE_LOG(LogHq, Display, TEXT("[HQ_STAND] lie=(%.2f,%.2f) infill=%d"), BallX, BallZ, Added);
		}
	}
	else
	{
		FillRing(0.f, 25.f, 0.447f);
		FillRing(25.f, 50.f, 0.577f);
		FillRing(50.f, 80.f, 1.0f);
	}

	auto Put = [](UHierarchicalInstancedStaticMeshComponent* C, const TArray<FTransform>& W, const TArray<float>& Tn)
	{
		if (!C || W.Num() == 0) return;
		const TArray<int32> Ids = C->AddInstances(W, true, true, false);
		for (int32 I = 0; I < Ids.Num(); I++) C->SetCustomData(Ids[I], MakeArrayView(Tn.GetData() + I * 4, 4), false);
		C->MarkRenderStateDirty();
	};
	// Load all four reactive grass meshes with the first grass ring.
	// Waiting until the first rough landing stalls the game thread there.
	if (bSod && Meadow)
	{
		if (LieGrass.IsEmpty())
		{
			auto* Pressed = Asset<UMaterialInterface>(TEXT("/Game/SW/M_PressedSod.M_PressedSod"));
			LieMat = UMaterialInstanceDynamic::Create(Pressed ? Pressed : Meadow,this);
			UStaticMesh* Fallback[] = {Clump,ClumpB,ClumpC,ClumpFar};
			for (int32 K=0; K<4; ++K)
			{
				const FString Name = FString::Printf(TEXT("SM_PressedSod%c"),'A'+K);
				auto* Mesh = LoadTuft(*Name,*Name);
				auto* Local = AddPlants(Mesh ? Mesh : Fallback[K],230.f,320.f);
				Local->SetEvaluateWorldPositionOffset(true);
				Local->SetCastShadow(true);
				Local->SetMaterial(0,LieMat);
				LieGrass.Add(Local);
			}
		}
		int32 LocalCount = 0;
		for (int32 K=0; K<4; ++K)
		{
			Put(LieGrass[K],LocalPatches[K],LocalColours[K]);
			LocalCount += LocalPatches[K].Num();
		}
		UE_LOG(LogHq,Display,TEXT("[HQ_STAND] bending patches=%d material=%s"),LocalCount,*LieMat->GetName());
	}
	Put(Grass, Where, Tints);
	Put(Grass2, WhereB, TintsB);
	Put(Grass3, WhereC, TintsC);
	Put(GrassFar, WhereFar, TintsFar);
	UE_LOG(LogHq, Display, TEXT("[HQ_MAT_PARAMS] [HQ_GRASS_COUNT] mesh=%s total=%d a=%d b=%d c=%d far=%d center=(%.1f,%.1f)"), *Clump->GetName(), Where.Num() + WhereB.Num() + WhereC.Num() + WhereFar.Num(), Where.Num(), WhereB.Num(), WhereC.Num(), WhereFar.Num(), Cx, Cz);
}

// ---------------------------------------------------------------------------
// Short blades in the rough, near the player
// ---------------------------------------------------------------------------

/**
 * The tufts of PlaceGrass are 40-80 cm cards and the ground is a flat picture; nothing between them had the
 * size of mown rough. Here every blade is a tapered, bent strip of its own, 1-12 cm high, rooted in the drawn
 * triangles. Which blades there can be is decided by the place in the world alone; the distance from the ball
 * only says how many of them are kept, and how wide those are.
 */
namespace HqRough
{
	constexpr float TileM = 4.f;
	constexpr int32 TileClumps = 25;
	constexpr float ClumpM = TileM / TileClumps;
	/** All blades within this distance of the ball (m), then fewer and wider, none beyond ReachM. */
	constexpr float FullM = 2.7f;
	constexpr float ReachM = 14.f;
	constexpr float BladesPerM2 = 910.f;
	constexpr int32 MaxBlades = 64000;
	constexpr int32 MaxTiles = 64;
	// Z=-1 is an entire tile. Otherwise Z identifies a 5x5-cell patch.
	static_assert(TileClumps == 25);
	const FIntVector NoTile(MAX_int32, MAX_int32, MAX_int32);

	struct FField
	{
		FVector2f Focus = FVector2f::ZeroVector;
		FVector2f BallXZ = FVector2f::ZeroVector;
		float BallCm = 2.1f;
		float Biome = 0.f;
		const TSet<FIntPoint>* Path = nullptr;
	};

	struct FBuf
	{
		TArray<FVector> Verts, Normals;
		TArray<FColor> Colours;
		TArray<int32> Tris;
	};

	/** The value noise of M_Ground and PlaceGrass. */
	static float Noise(float X, float Z)
	{
		const float IX = FMath::FloorToFloat(X), IZ = FMath::FloorToFloat(Z);
		float FX = X - IX, FZ = Z - IZ;
		FX = FX * FX * (3.f - 2.f * FX);
		FZ = FZ * FZ * (3.f - 2.f * FZ);
		auto H = [](float A, float B) { const float V = FMath::Sin(A * 127.1f + B * 311.7f) * 43758.5453f; return V - FMath::FloorToFloat(V); };
		return FMath::Lerp(FMath::Lerp(H(IX, IZ), H(IX + 1.f, IZ), FX), FMath::Lerp(H(IX, IZ + 1.f), H(IX + 1.f, IZ + 1.f), FX), FZ);
	}

	/** About the mean colour (linear) M_Ground gives the rough at a spot, so that a blade grows out of its own ground. */
	static FVector3f TurfColour(const FHqHole& Hole, float Biome, float X, float Z, float Fairway, float Shade, float WaterN)
	{
		if (Hole.bCartoon)
		{
			const FVector3f Painted = Hole.bAutumn ? FVector3f(0.175f, 0.365f, 0.072f) : FVector3f(0.105f, 0.430f, 0.082f);
			return FMath::Lerp(Painted, FVector3f(0.178f, 0.545f, 0.108f), 0.5f);
		}
		const bool bHeath = Biome > 1.75f && Biome < 2.5f;
		const bool bLush = Biome > 2.75f;
		FVector3f Base = Hole.bAutumn ? FVector3f(0.028f, 0.060f, 0.015f) : FVector3f(0.020f, 0.056f, 0.012f);
		if (Biome > 3.75f) Base = FVector3f(0.022f, 0.042f, 0.048f);
		else if (Biome > 3.25f) Base = FVector3f(0.044f, 0.072f, 0.016f);
		else if (bLush) Base = FVector3f(0.022f, 0.056f, 0.016f);
		else if (bHeath) Base = FVector3f(0.022f, 0.046f, 0.015f);
		else if (Biome > 0.75f) Base = FVector3f(0.036f, 0.060f, 0.015f);

		FVector3f Col = Base;
		if (bHeath)
		{
			const float Blend = Noise(X / 43.f, Z / 43.f) * 0.6f + Noise(X / 5.3f + 13.1f, Z / 5.3f + 13.1f) * 0.4f;
			Col = FMath::Lerp(FVector3f(0.018f, 0.048f, 0.013f), FVector3f(0.054f, 0.095f, 0.022f), FMath::SmoothStep(0.20f, 0.78f, Blend));
			const float Drift = Noise((X * 0.80f + Z * 0.60f) / 19.f, (-X * 0.60f + Z * 0.80f) / 7.f);
			Col = FMath::Lerp(Col, FVector3f(0.160f, 0.131f, 0.038f), FMath::SmoothStep(0.46f, 0.74f, Drift) * 0.62f);
		}
		else if (Hole.bAutumn)
		{
			// (the p5 palette of M_Ground, as in PlaceGrass)
			const FVector3f Liv(0.034f, 0.072f, 0.017f), Dry(0.058f, 0.076f, 0.020f), Och(0.090f, 0.074f, 0.021f), Tha(0.041f, 0.031f, 0.012f);
			const float Patch = Noise(X / 5.0f + 14.2f, Z / 5.0f + 14.2f) * 0.65f + Noise(X / 3.4f + 2.7f, Z / 3.4f + 2.7f) * 0.35f;
			const float Drift = Noise((X * 0.80f + Z * 0.60f) / 6.0f + 5.5f, (-X * 0.60f + Z * 0.80f) / 18.0f + 5.5f);
			const float Sel = FMath::Clamp(Patch * 0.6f + Drift * 0.4f, 0.f, 1.f);
			Col = FMath::Lerp(Liv, Dry, FMath::SmoothStep(0.42f, 0.62f, Sel));
			Col = FMath::Lerp(Col, Och, FMath::SmoothStep(0.56f, 0.76f, Sel) * 0.8f);
			const float CutN = (Noise(X / 4.0f + 6.0f, Z / 4.0f + 6.0f) - 0.5f) * 3.0f;
			Col = FMath::Lerp(Col, Liv, (1.f - FMath::SmoothStep(2.0f, 4.5f, Fairway - 3.0f - CutN)) * 0.8f);
			Col = FMath::Lerp(Col, Tha * 1.15f, FMath::SmoothStep(0.35f, 0.75f, Shade) * 0.35f);
			Col = FMath::Lerp(Col, Liv, (1.f - FMath::SmoothStep(1.30f, 1.75f, WaterN)) * 0.7f);
		}
		else if (!bLush)
		{
			const float Warp = FMath::Sin(X * 0.19f + Z * 0.14f) * 3.1f + FMath::Cos(X * 0.43f - Z * 0.37f) * 1.55f;
			const float Patch = FMath::SmoothStep(0.32f, 0.84f, 0.52f + 0.32f * FMath::Sin(X * 0.055f + Z * 0.042f) + 0.22f * FMath::Cos(X * 0.11f - Z * 0.085f));
			const float Straw = FMath::SmoothStep(4.2f, 14.5f, Fairway + Warp * 0.65f) * Patch * FMath::Lerp(0.16f, 0.72f, Hole.Arch.FescueProminence);
			Col = FMath::Lerp(Col, FVector3f(0.105f, 0.088f, 0.026f), FMath::Clamp(Straw * 0.72f, 0.f, 1.f));
		}
		// the first cut, and the shade the ground has under the trees
		const FVector3f Semi = FMath::Lerp(Base * 1.16f, FVector3f(0.028f, 0.068f, 0.015f), 0.35f);
		Col = FMath::Lerp(Semi, Col, FMath::SmoothStep(0.95f, 2.55f, Fairway));
		return Col * FMath::Lerp(1.f, 0.72f, FMath::SmoothStep(0.28f, 0.90f, Shade));
	}

	/** Grows the blades of one tile into Out, as seen from Origin (Unreal, cm). Returns how many. */
	static int32 GrowTile(const FHqHole& Hole, const FField& Field, const FIntVector& Tile, const FVector& Origin, FBuf& Out)
	{
		// The drawn ground: the corners of its triangles under this tile, then the same triangles as BuildGround.
		const float StepX = Hole.Width / (Hole.Nx - 1), StepZ = Hole.Depth / (Hole.Nz - 1);
		const float X0 = Tile.X * TileM, Z0 = Tile.Y * TileM;
		constexpr float Rim = 0.4f;
		const int32 I0 = FMath::Clamp(FMath::FloorToInt((X0 - Rim - Hole.MinX) / StepX), 0, Hole.Nx - 2);
		const int32 J0 = FMath::Clamp(FMath::FloorToInt((Z0 - Rim - Hole.MinZ) / StepZ), 0, Hole.Nz - 2);
		const int32 I1 = FMath::Clamp(FMath::FloorToInt((X0 + TileM + Rim - Hole.MinX) / StepX) + 1, I0 + 1, Hole.Nx - 1);
		const int32 J1 = FMath::Clamp(FMath::FloorToInt((Z0 + TileM + Rim - Hole.MinZ) / StepZ) + 1, J0 + 1, Hole.Nz - 1);
		const int32 Row = I1 - I0 + 1;
		TArray<float> Corner;
		Corner.Reserve(Row * (J1 - J0 + 1));
		for (int32 J = J0; J <= J1; J++)
		for (int32 I = I0; I <= I1; I++) Corner.Add(HqCourseArch::DrawnGroundHeight(Hole, Hole.MinX + I * StepX, Hole.MinZ + J * StepZ));
		auto GroundAt = [&](float X, float Z, float& OutY, float& OutDx, float& OutDz)
		{
			const float Gu = (X - Hole.MinX) / StepX, Gv = (Z - Hole.MinZ) / StepZ;
			const int32 I = FMath::Clamp(FMath::FloorToInt(Gu), I0, I1 - 1), J = FMath::Clamp(FMath::FloorToInt(Gv), J0, J1 - 1);
			const float A = FMath::Clamp(Gu - I, 0.f, 1.f), B = FMath::Clamp(Gv - J, 0.f, 1.f);
			const float* H = Corner.GetData() + (J - J0) * Row + (I - I0);
			const float H00 = H[0], H10 = H[1], H01 = H[Row], H11 = H[Row + 1];
			const bool bFirst = A + B <= 1.f;
			OutDx = bFirst ? H10 - H00 : H11 - H01;
			OutDz = bFirst ? H01 - H00 : H11 - H10;
			OutY = bFirst ? H00 + A * OutDx + B * OutDz : H11 - (1.f - A) * OutDx - (1.f - B) * OutDz;
			OutDx /= StepX;
			OutDz /= StepZ;
		};

		const int32 Res = Hole.SurfaceRes;
		const uint8* MapA = Hole.SurfaceA.GetData();
		const uint8* MapB = Hole.SurfaceB.GetData();
		const float FringeEnd = 1.f + Hole.FringeNorm * 1.25f;
		int32 Grown = 0;
		const bool bMeadow = Hole.IsReferenceStand() || Hole.Season.Active;

		const int32 CellSpan = Tile.Z < 0 ? TileClumps : 5;
		const int32 StartI = Tile.Z < 0 ? 0 : (Tile.Z % 5)*5;
		const int32 StartJ = Tile.Z < 0 ? 0 : (Tile.Z / 5)*5;
		for (int32 Cj = StartJ; Cj < StartJ + CellSpan; Cj++)
		for (int32 Ci = StartI; Ci < StartI + CellSpan; Ci++)
		{
			const FIntPoint Cell(Tile.X * TileClumps + Ci, Tile.Y * TileClumps + Cj);
			const uint32 Hash = HashCombine(HashCombine(GetTypeHash(Cell.X), GetTypeHash(Cell.Y)), GetTypeHash(Hole.Number));
			FRandomStream Dice((int32)Hash);
			const float Px = (Cell.X + Dice.FRand() * 1.2f - 0.1f) * ClumpM;
			const float Pz = (Cell.Y + Dice.FRand() * 1.2f - 0.1f) * ClumpM;
			const float Size = Dice.FRand(), Lush = Dice.FRand(), Rest = Dice.FRand();

			const float Dist = FVector2f::Distance(FVector2f(Px, Pz), Field.Focus);
			if (Dist >= ReachM) continue;
			if (Field.Path && Field.Path->Contains(Cell)) continue;

			// the surface maps, read between their dots as M_Ground does
			const float U = (Px - Hole.MinX) / Hole.Width * Res - 0.5f, V = (Pz - Hole.MinZ) / Hole.Depth * Res - 0.5f;
			const int32 Mi = FMath::FloorToInt(U), Mj = FMath::FloorToInt(V);
			if (Mi < 1 || Mj < 1 || Mi >= Res - 2 || Mj >= Res - 2) continue;
			const int32 K = (Mj * Res + Mi) * 4, KDown = K + Res * 4;
			const float Fu = U - Mi, Fv = V - Mj;
			auto Map = [&](const uint8* M, int32 Ch)
			{
				return FMath::Lerp(FMath::Lerp((float)M[K + Ch], (float)M[K + 4 + Ch], Fu), FMath::Lerp((float)M[KDown + Ch], (float)M[KDown + 4 + Ch], Fu), Fv);
			};
			const float Edge = Noise(Px / 1.7f + 9.1f, Pz / 1.7f + 4.3f) - 0.5f;
			const float FairwayRaw = (Map(MapA, 0) - 128.f) / 10.f;
			const float Fairway = FairwayRaw + Edge * 0.9f;
			const float Green = Map(MapA, 1) / 100.f;
			const float Bunker = Map(MapA, 2) / 100.f + Edge * 0.06f;
			const float TeeD = (Map(MapA, 3) - 128.f) / 10.f + Edge * 0.6f;
			const float Shade = Map(MapB, 0) / 170.f;
			const float WaterN = Map(MapB, 1) / 100.f;

			float Cover = FMath::SmoothStep(1.0f, 1.9f, Fairway) * FMath::SmoothStep(1.0f, 1.8f, TeeD)
				* FMath::SmoothStep(FringeEnd + 0.02f, FringeEnd + 0.14f, Green) * FMath::SmoothStep(1.10f, 1.24f, Bunker)
				* FMath::SmoothStep(1.05f, 1.16f, WaterN) * (1.f - 0.8f * FMath::SmoothStep(0.50f, 1.0f, Shade)); // (litter lies under the trees)
			if (Cover < 0.02f) continue;

			float Py = 0.f, Dx = 0.f, Dz = 0.f;
			GroundAt(Px, Pz, Py, Dx, Dz);
			if (Py < Hole.WaterLevel + 0.03f) continue;
			Cover *= FMath::SmoothStep(0.80f, 0.88f, 1.f / FMath::Sqrt(1.f + Dx * Dx + Dz * Dz)); // (steeper is drawn as rock)

			// Uneven at two sizes: patches of about a metre, and tussocks a few hands wide inside them
			const float Vigour = FMath::SmoothStep(0.28f, 0.72f, Noise(Px / 1.3f + 21.7f, Pz / 1.3f + 3.9f) * 0.55f + Noise(Px / 0.42f + 5.1f, Pz / 0.42f + 17.3f) * 0.45f);
			const float Thin = Dist <= FullM ? 1.f : FMath::Pow(FullM / Dist, 2.4f);
			const float Fade = bMeadow && Hole.bSummerStudy
				? 1.f - FMath::SmoothStep(1.0f, 2.8f, Dist)
				: 1.f - FMath::SmoothStep(ReachM * 0.70f, ReachM, Dist);
			// Concentrate geometry near the lie. Fall off continuously before the
			// existing terrain-scale tuft layer takes over. Density is in stems/m².
			const float Density = bMeadow
				? (250.f + 13800.f / FMath::Square(1.f + Dist * Dist * 0.96f)) * FMath::Lerp(1.18f, 0.86f, DryFraction(Px, Pz))
				: BladesPerM2;
			// Even basal cover under groups of longer, wind-combed leaves.
			const float Stand = bMeadow ? FMath::Lerp(0.82f,1.22f,Vigour) * FMath::Lerp(0.85f,1.15f,Lush)
				: FMath::Lerp(0.35f, 1.5f, Vigour) * FMath::Lerp(0.5f, 1.4f, Lush);
			const int32 Count = FMath::FloorToInt(Density * ClumpM * ClumpM * Cover * Stand * Thin * Fade + Rest);
			if (Count <= 0) continue;

			// Low in the first cut and beside tee, green and sand, full height a few metres out
			const float Rise = FMath::Min(
				FMath::Min(FMath::Lerp(0.24f, 1.f, FMath::SmoothStep(2.2f, 4.6f, Fairway)), FMath::Lerp(0.30f, 1.f, FMath::SmoothStep(1.5f, 3.5f, TeeD))),
				FMath::Min(FMath::Lerp(0.30f, 1.f, FMath::SmoothStep(FringeEnd, FringeEnd + 0.30f, Green)), FMath::Lerp(0.45f, 1.f, FMath::SmoothStep(1.20f, 1.50f, Bunker))));
			const float Tall = 7.3f * Rise * FMath::Lerp(0.62f, 1.3f, Vigour) * (1.f - 0.55f * FMath::SmoothStep(ReachM * 0.55f, ReachM, Dist));
			const float Wide = FMath::Min(2.4f, 1.f / FMath::Sqrt(Thin));
			const float Radius = FMath::Lerp(0.035f, 0.10f, Size);
			const float Contrast = 1.f - 0.55f * FMath::SmoothStep(5.f, ReachM, Dist);
			const bool bSimple = Dist > 6.f;

			const FVector3f Turf = bMeadow ? MeadowColour(DryFraction(Px, Pz), FairwayRaw)
				: TurfColour(Hole, Field.Biome, Px, Pz, FairwayRaw, Shade, WaterN);
			const FVector GroundN = SlopeNormal(Dx, Dz);
			const float WindA = Noise(Px / 3.1f + 1.3f, Pz / 3.1f + 8.8f) * UE_TWO_PI * 1.5f;
			const FVector2f Wind(FMath::Cos(WindA), FMath::Sin(WindA));
			// M_StylizedFoliage tints its vertex colour by the slope of the normal and a slow dapple: worked out here, taken out below
			const float Wx = -Pz, Wy = Px, Wz = Py;
			const float Dapple = 0.5f + 0.5f * FMath::Sin(Wx * 2.4f + Wy * 1.9f + Wz * 2.1f) * FMath::Cos(Wx * 1.7f - Wy * 2.6f + Wz * 1.4f);
			const float Fine = 0.5f + 0.5f * FMath::Sin(Wx * 6.5f - Wy * 5.8f + Wz * 5.2f);

			for (int32 Blade = 0; Blade < Count; Blade++)
			{
				// (each blade has its own dice, so that leaving some out never moves the others)
				FRandomStream Own((int32)HashCombine(Hash, GetTypeHash(Blade + 1)));
				const bool bBetween = bMeadow ? (Blade % 3 != 0) : (Blade & 3) == 3; // short ones between the tussocks: no bare rings round them
				const float Ang = Own.FRand() * UE_TWO_PI;
				const float Rad = FMath::Sqrt(Own.FRand()) * (bBetween ? ClumpM * 0.85f : Radius);
				const float Growth = Own.FRand(), Bend = Own.FRand(), Girth = Own.FRand(), Turn = Own.FRand();
				const float Tone = Own.FRand(), Straw = Own.FRand(), Chance = Own.FRand();
				const FVector2f Dir(FMath::Cos(Ang), FMath::Sin(Ang));
				const FVector2f At = FVector2f(Px, Pz) + Dir * Rad;
				float High = FMath::Min(12.f, Tall * FMath::Lerp(0.6f, 1.1f, Growth) * (bBetween ? 0.6f : 1.f));
				FVector2f Lean = Dir * (bBetween ? 0.3f : 0.8f) + Wind * 0.55f;

				// Mix basal leaves, broad arching fans and sparse tall
				// seed stems. Apply the ball-clearance envelope afterwards.
				const bool SeedHead = bMeadow && !bBetween && Chance>0.81f;
				if (bMeadow)
				{
					const float HeightScale = bBetween ? 0.92f : (SeedHead ? 2.45f : 1.53f);
					High *= FMath::Lerp(1.f,HeightScale,Rise);
					Lean += Wind * (Vigour*0.68f);
				}
				// The ball lies in the grass, not in a clearing: blades reach right up to it but stay under the
				// line of sight to it, each by its own measure, and bend away from it.
				const FVector2f FromBall = At - Field.BallXZ;
				const float FromBallCm = FromBall.Size() * 100.f;
				if (FromBallCm < 60.f)
				{
					const float Gap = FromBallCm - Field.BallCm;
					if (bMeadow)
					{
						if (Gap < -0.16f) continue;
						// Compress the basal mat under the ball. Leave individual
						// leaf tips in front of its lower silhouette.
						High = FMath::Min(High,Field.BallCm * FMath::Lerp(0.38f,0.83f,Tone) + Gap * FMath::Lerp(0.12f,0.22f,Turn));
						Lean += FromBall.GetSafeNormal() * (0.36f * (1.f - FromBallCm / 60.f));
					}
					else
					{
						if (Gap < 0.3f) continue;
						High = FMath::Min(High, Field.BallCm * FMath::Lerp(0.5f, 0.8f, Tone) + Gap * FMath::Lerp(0.17f, 0.30f, Turn));
						Lean += FromBall.GetSafeNormal() * (1.4f * (1.f - FromBallCm / 60.f));
					}
				}
				if (High < 0.8f) continue;

				float RootY = 0.f, RootDx = 0.f, RootDz = 0.f;
				GroundAt(At.X, At.Y, RootY, RootDx, RootDz);
				const FVector Root = Hq::ToUnreal(At.X, RootY, At.Y) - Origin - FVector(0.0, 0.0, 1.0);
				const FVector LeanU = FVector(-Lean.Y, Lean.X, 0.0).GetSafeNormal(UE_SMALL_NUMBER, FVector::ForwardVector);
				const float Twist = (Turn - 0.5f) * 1.2f;
				const float Half = bMeadow
					? FMath::Min((SeedHead ? 0.11f : FMath::Lerp(0.21f, 0.37f, Girth)) * (1.f + FMath::SmoothStep(0.8f, 4.f, Dist)), High * 0.13f)
					: FMath::Min(FMath::Lerp(0.29f, 0.49f, Girth) * Wide, High * 0.30f);
				const FVector Side = (FVector(-LeanU.Y, LeanU.X, 0.0) * FMath::Cos(Twist) + LeanU * FMath::Sin(Twist)) * Half;
				const float Over = High * (bMeadow ? (SeedHead ? 0.32f : FMath::Lerp(0.43f, 1.42f, Bend)) : FMath::Lerp(0.20f, 0.75f, Bend));
				const FVector Tip = Root + LeanU * Over + FVector(0.0, 0.0, 1.0 + High * (1.f - 0.18f * Bend));
				const FVector N = (GroundN * 0.8 + LeanU * 0.3).GetSafeNormal();

				const float Lit = FMath::Clamp(FMath::SmoothStep(-0.35f, 0.85f, (float)N.Z) * 0.72f + Dapple * 0.22f + Fine * 0.08f, 0.f, 1.f);
				const FVector3f Undo(1.f / FMath::Lerp(0.46f, 1.24f, Lit), 1.f / FMath::Lerp(0.62f, 1.18f, Lit), 1.f / FMath::Lerp(0.72f, 0.92f, Lit));
				FVector3f Body = Turf * FMath::Lerp(0.86f, 1.14f, Tone);
				if (Straw < 0.09f) Body = Body * FVector3f(1.55f, 1.15f, 1.05f);
				if (bMeadow)
				{
					const FVector3f Hue = FMath::Lerp(FVector3f(0.64f,1.04f,0.83f), FVector3f(1.34f,1.02f,0.86f), Lush);
					Body = Body * Hue * 255.f;
					if (SeedHead) Body *= FVector3f(1.7f,1.44f,1.12f);
				}
				else Body = Body * Undo * 255.f;
				// (bytes are coarse this dark: rounded by chance, so that the mean is right)
				auto Paint = [&Body, Contrast, Chance](float Gain)
				{
					const float G = FMath::Lerp(1.f, Gain, Contrast);
					auto ToByte = [Chance](float C) { return (uint8)FMath::Clamp(FMath::FloorToInt(C + Chance), 0, 255); };
					return FColor(ToByte(Body.X * G), ToByte(Body.Y * G), ToByte(Body.Z * G), 255);
				};

				// (every triangle both ways round: the material is one-sided)
				const int32 V0 = Out.Verts.Num();
				if (bMeadow && Dist < 2.4f)
				{
					// Three intervals on a quadratic centreline. Rotate the section
					// as it narrows, so neighbouring tips catch different highlights.
					const FVector Up(0, 0, High);
					const FVector Low = Root + FVector::UpVector + Up * 0.34 + LeanU * (Over * 0.12);
					const FVector Upper = Root + FVector::UpVector + Up * (0.76 - 0.07 * Bend) + LeanU * (Over * 0.52);
					const FVector BladeEdge = Side * 0.76 + LeanU * (Half * Twist * 0.50);
					const FVector End = Side * 0.31 + LeanU * (Half * Twist * 0.66);
					Out.Verts.Append({ Root - Side, Root + Side, Low - BladeEdge, Low + BladeEdge, Upper - End, Upper + End, Tip });
					Out.Colours.Append({ Paint(0.36f), Paint(0.39f), Paint(0.68f), Paint(0.79f), Paint(1.08f), Paint(1.18f), Paint(1.52f) });
					for (int32 I = V0; I < V0 + 5; I++)
					{
						Out.Tris.Append({ I, I + 1, I + 2, I, I + 2, I + 1 });
					}
				}
				else if (bSimple)
				{
					Out.Verts.Append({ Root - Side, Root + Side, Tip });
					Out.Colours.Append({ Paint(0.72f), Paint(0.72f), Paint(1.22f) });
					Out.Tris.Append({ V0, V0 + 1, V0 + 2, V0, V0 + 2, V0 + 1 });
				}
				else
				{
					const FVector Mid = Root + LeanU * (Over * (bMeadow ? 0.18f : 0.32f)) + FVector(0.0, 0.0, 1.0 + High * 0.58f);
					const FVector Fold = bMeadow ? Side * 0.48 + LeanU * (Twist * Half * 0.55) : Side * 0.8;
					Out.Verts.Append({ Root - Side, Root + Side, Mid - Fold, Mid + Fold, Tip });
					const FColor RootColour = Paint(bMeadow ? 0.30f : 0.58f);
					Out.Colours.Append({ RootColour, RootColour, Paint(0.95f), Paint(0.95f), Paint(bMeadow ? 1.48f : 1.25f) });
					Out.Tris.Append({ V0, V0 + 1, V0 + 2, V0 + 1, V0 + 3, V0 + 2, V0 + 2, V0 + 3, V0 + 4,
						V0, V0 + 2, V0 + 1, V0 + 1, V0 + 2, V0 + 3, V0 + 2, V0 + 4, V0 + 3 });
				}
				if (bMeadow && !bSimple)
				{
					const FVector Ridge = (GroundN*0.68+LeanU*0.52).GetSafeNormal();
					const FVector FoldNormal = Side.GetSafeNormal()*0.32;
					const FVector Left = (Ridge-FoldNormal).GetSafeNormal();
					const FVector Right = (Ridge+FoldNormal).GetSafeNormal();
					for (int32 Vi=V0; Vi<Out.Verts.Num()-1; Vi+=2)
					{
						Out.Normals.Add(Left);
						Out.Normals.Add(Right);
					}
					Out.Normals.Add(N);
				}
				else for (int32 Vi = V0; Vi < Out.Verts.Num(); Vi++) Out.Normals.Add(N);
				Grown++;
			}
		}
		return Grown;
	}
}

/** (The meshes themselves are parts of the hole and go with it.) */
void AHqWorld::ForgetRoughBlades()
{
	RoughBladeMat = nullptr;
	RoughBlades.Reset();
	RoughBladeTiles.Reset();
	RoughBladeQueue.Reset();
	RoughBladePath.Reset();
	bRoughPathRead = false;
	RoughBladeAt = RoughBladeBall = RoughCamSeen = FVector(1e9, 1e9, 1e9);
	RoughCamSince = 0.0;
	RoughBladeCount = 0;
	RoughBladeMs = RoughBladeWorstMs = 0.0;
}

/**
 * Drawing only. Lays the short blades round the ball at rest or, with no ball near, before a camera that
 * stands still. A new place is worked off a few tiles a frame, nearest first; otherwise nothing is done.
 */
void AHqWorld::UpdateRoughBlades()
{
	// The summer pilot uses the same world-rooted patches at all distances.
	if (Hole.IsReferenceStand() && Hole.bSummerStudy) return;
	if (!bShown || !Camera || !Ground || VoxelEngine.IsActive() || Hole.Nx < 2 || Hole.Nz < 2 || !HqCourseArch::IsEnabledFor(Hole)
		|| HqMiniGames::IsMiniGame(Hole.Course)) return;

	const double Now = FPlatformTime::Seconds();
	const bool bHasBall = Frames.Num() > 0;
	if (!bHasBall || !Frames.Last().bFlying)
	{
		const FVector CamPos = Camera->GetActorLocation();
		if (FVector::DistSquared(CamPos, RoughCamSeen) > FMath::Square(3.0))
		{
			RoughCamSeen = CamPos;
			RoughCamSince = Now;
		}
		const FVector BallAt = bHasBall ? Frames.Last().Ball : FVector(1e9, 1e9, 1e9);
		// (turning the aim swings the camera round the ball: the grass then stays as it is)
		const bool bByBall = bHasBall && FVector::DistSquaredXY(CamPos, BallAt) < FMath::Square(1800.0);
		FVector Focus = BallAt;
		bool bLay = false;
		if (bByBall)
		{
			bLay = FVector::DistSquaredXY(BallAt, GrassBallSeen) <= 1.0 && Now - GrassBallSince > 0.1
				&& FVector::DistSquaredXY(BallAt, RoughBladeAt) > FMath::Square(2.0);
		}
		else if ((bHasBall || bShownSent) && Now - RoughCamSince > 0.15)
		{
			const FVector Ahead = Camera->GetActorForwardVector();
			Focus = CamPos + FVector(Ahead.X, Ahead.Y, 0.0).GetSafeNormal() * 500.0;
			const double UnderCam = Hole.HeightAt((float)(CamPos.Y / 100.0), (float)(-CamPos.X / 100.0));
			bLay = CamPos.Z / 100.0 - UnderCam < 14.0 && FVector::DistSquaredXY(Focus, RoughBladeAt) > FMath::Square(150.0);
		}
		if (bLay)
		{
			RoughBladeAt = Focus;
			RoughBladeBall = BallAt;
			RoughBladeBallR = bHasBall ? FMath::Clamp((float)Frames.Last().BallR, 2.f, 8.f) : 2.1f;
			RoughBladeCount = 0;
			RoughBladeMs = RoughBladeWorstMs = 0.0;
			RoughBladeQueue.Reset();
			const FVector2f At((float)(Focus.Y / 100.0), (float)(-Focus.X / 100.0));
			TArray<FIntPoint> Parents;
			auto Middle = [](const FIntPoint& T) { return FVector2f((T.X + 0.5f) * HqRough::TileM, (T.Y + 0.5f) * HqRough::TileM); };
			const int32 Span = FMath::CeilToInt(HqRough::ReachM / HqRough::TileM);
			const FIntPoint Home(FMath::FloorToInt(At.X / HqRough::TileM), FMath::FloorToInt(At.Y / HqRough::TileM));
			for (int32 J = -Span; J <= Span; J++)
			for (int32 I = -Span; I <= Span; I++)
			{
				const FIntPoint T = Home + FIntPoint(I, J);
				const FVector2f Off = Middle(T) - At;
				const FVector2f Beyond(FMath::Max(0.f, FMath::Abs(Off.X) - HqRough::TileM * 0.5f), FMath::Max(0.f, FMath::Abs(Off.Y) - HqRough::TileM * 0.5f));
				if (Beyond.SizeSquared() < FMath::Square(HqRough::ReachM)) Parents.Add(T);
			}
			Parents.Sort([&](const FIntPoint& A, const FIntPoint& B)
			{
				const float Da = FVector2f::DistSquared(Middle(A), At), Db = FVector2f::DistSquared(Middle(B), At);
				return Da != Db ? Da < Db : (A.X != B.X ? A.X < B.X : A.Y < B.Y);
			});
			if (Parents.Num() > HqRough::MaxTiles) Parents.SetNum(HqRough::MaxTiles);
			for (const FIntPoint& Parent : Parents)
			{
				// Split only dense tiles. The patch indices partition the exact
				// same cell seeds, including on the negative side of the origin.
				if (!Hole.IsReferenceStand() || FVector2f::DistSquared(Middle(Parent),At)>16.f)
				{
					RoughBladeQueue.Emplace(Parent.X,Parent.Y,-1);
					continue;
				}
				for (int32 Part=0; Part<25; ++Part)
					RoughBladeQueue.Emplace(Parent.X,Parent.Y,Part);
			}
			if (Hole.IsReferenceStand())
			{
				auto Centre = [&](const FIntVector& Key)
				{
					const FVector2f Offset = Key.Z<0 ? FVector2f::ZeroVector :
						FVector2f(Key.Z%5-2,Key.Z/5-2)*(HqRough::TileM/5.f);
					return Middle(FIntPoint(Key.X,Key.Y))+Offset;
				};
				RoughBladeQueue.StableSort([&](const FIntVector& A,const FIntVector& B)
				{
					return FVector2f::DistSquared(Centre(A),At)<FVector2f::DistSquared(Centre(B),At);
				});
			}
			// (tiles that stay in reach keep their old blades until their turn comes)
			for (int32 K = 0; K < RoughBlades.Num(); K++)
			{
				if (RoughBladeTiles[K] == HqRough::NoTile || RoughBladeQueue.Contains(RoughBladeTiles[K])) continue;
				if (RoughBlades[K]) RoughBlades[K]->ClearAllMeshSections();
				RoughBladeTiles[K] = HqRough::NoTile;
			}
		}
	}
	if (RoughBladeQueue.Num() == 0) return;

	if (!RoughBladeMat)
	{
		RoughBladeMat = Asset<UMaterialInterface>(Hole.IsReferenceStand()
			? TEXT("/Game/SW/M_MeadowBlade.M_MeadowBlade")
			: TEXT("/Game/SW/M_StylizedFoliage.M_StylizedFoliage"));
	}
	if (!RoughBladeMat)
	{
		RoughBladeQueue.Reset();
		return;
	}
	if (!bRoughPathRead)
	{
		// The gravel path is a mesh of HqCourseArch and is not in the surface maps: no blades where it stands above the ground
		bRoughPathRead = true;
		for (UActorComponent* Piece : HoleParts)
		{
			UProceduralMeshComponent* Gravel = Cast<UProceduralMeshComponent>(Piece);
			UMaterialInterface* Mat = Gravel ? Gravel->GetMaterial(0) : nullptr;
			if (!Mat || !Mat->GetName().StartsWith(TEXT("M_GravelPath"))) continue;
			const FProcMeshSection* Section = Gravel->GetProcMeshSection(0);
			if (!Section) continue;
			for (const FProcMeshVertex& Vertex : Section->ProcVertexBuffer)
			{
				const FVector P = Gravel->GetComponentTransform().TransformPosition(Vertex.Position);
				const float X = (float)(P.Y / 100.0), Z = (float)(-P.X / 100.0);
				if (P.Z / 100.0 < HqCourseArch::DrawnGroundHeight(Hole, X, Z) + 0.02) continue;
				constexpr float NearM = 0.42f; // (its points are about 0.5 m by 0.6 m apart)
				for (int32 J = FMath::FloorToInt((Z - NearM) / HqRough::ClumpM); J <= FMath::FloorToInt((Z + NearM) / HqRough::ClumpM); J++)
				for (int32 I = FMath::FloorToInt((X - NearM) / HqRough::ClumpM); I <= FMath::FloorToInt((X + NearM) / HqRough::ClumpM); I++)
				{
					const FVector2f Off((I + 0.5f) * HqRough::ClumpM - X, (J + 0.5f) * HqRough::ClumpM - Z);
					if (Off.SizeSquared() < NearM * NearM) RoughBladePath.Add(FIntPoint(I, J));
				}
			}
		}
	}

	HqRough::FField Field;
	Field.Focus = FVector2f((float)(RoughBladeAt.Y / 100.0), (float)(-RoughBladeAt.X / 100.0));
	Field.BallXZ = FVector2f((float)(RoughBladeBall.Y / 100.0), (float)(-RoughBladeBall.X / 100.0));
	Field.BallCm = RoughBladeBallR;
	Field.Biome = GetHqWorldFrame(Hole.Course).GroundBiomeId;
	Field.Path = &RoughBladePath;

	// (before the hole is revealed there is time to spare; after that no new tile is begun once 2 ms are spent)
	const double BudgetMs = bShownSent ? 2.0 : 6.0;
	const double Began = FPlatformTime::Seconds();
	double SpentMs = 0.0;
	int32 Done = 0;
	while (Done < RoughBladeQueue.Num() && SpentMs < BudgetMs)
	{
		const FIntVector Tile = RoughBladeQueue[Done++];
		int32 Slot = RoughBladeTiles.Find(Tile);
		HqRough::FBuf Buf;
		const float MidX = (Tile.X + 0.5f) * HqRough::TileM, MidZ = (Tile.Y + 0.5f) * HqRough::TileM;
		const FVector Origin = Hq::ToUnreal(MidX, Hole.HeightAt(MidX, MidZ), MidZ);
		if (RoughBladeCount < HqRough::MaxBlades) RoughBladeCount += HqRough::GrowTile(Hole, Field, Tile, Origin, Buf);
		if (Buf.Tris.Num() == 0)
		{
			if (Slot != INDEX_NONE)
			{
				if (RoughBlades[Slot]) RoughBlades[Slot]->ClearAllMeshSections();
				RoughBladeTiles[Slot] = HqRough::NoTile;
			}
		}
		else
		{
			if (Slot == INDEX_NONE) Slot = RoughBladeTiles.Find(HqRough::NoTile);
			if (Slot == INDEX_NONE)
			{
				UProceduralMeshComponent* Made = NewObject<UProceduralMeshComponent>(this);
				Made->SetupAttachment(RootComponent);
				Made->SetMobility(EComponentMobility::Movable);
				Made->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Made->SetCanEverAffectNavigation(false);
				Made->SetCastShadow(false);
				Made->bAffectDynamicIndirectLighting = false;
				Made->bAffectDistanceFieldLighting = false;
				Made->bReceivesDecals = false;
				Made->SetCullDistance(6000.f);
				Made->SetVisibility(!Grass || Grass->IsVisible());
				Made->RegisterComponent();
				Made->SetMaterial(0, RoughBladeMat);
				HoleParts.Add(Made);
				Slot = RoughBlades.Add(Made);
				RoughBladeTiles.Add(HqRough::NoTile);
			}
			UProceduralMeshComponent* Patch = RoughBlades[Slot];
			RoughBladeTiles[Slot] = Tile;
			Patch->SetWorldLocation(Origin);
			Patch->CreateMeshSection(0, Buf.Verts, Buf.Tris, Buf.Normals, TArray<FVector2D>(), Buf.Colours, TArray<FProcMeshTangent>(), false);
		}
		SpentMs = (FPlatformTime::Seconds() - Began) * 1000.0;
	}
	RoughBladeQueue.RemoveAt(0, Done);
	RoughBladeMs += SpentMs;
	RoughBladeWorstMs = FMath::Max(RoughBladeWorstMs, SpentMs);
	if (RoughBladeQueue.Num() == 0)
	{
		if (Hole.IsReferenceStand()) UE_LOG(LogHq, Display, TEXT("[HQ_STAND] meadow=%s blades=%d worstMs=%.2f"), *RoughBladeMat->GetName(), RoughBladeCount, RoughBladeWorstMs);
		int32 Used = 0;
		for (const FIntVector& T : RoughBladeTiles) Used += T != HqRough::NoTile ? 1 : 0;
		UE_LOG(LogHq, Display, TEXT("[HQ_ROUGH_BLADES] blades=%d tiles=%d meshes=%d buildMs=%.1f worstFrameMs=%.1f pathCells=%d at=(%.2f,%.2f)"),
			RoughBladeCount, Used, RoughBlades.Num(), RoughBladeMs, RoughBladeWorstMs, RoughBladePath.Num(), Field.Focus.X, Field.Focus.Y);
	}
}

// ---------------------------------------------------------------------------
// The picture
// ---------------------------------------------------------------------------

void AHqWorld::Tick(float DeltaSeconds)
{
	// Grow the cloth about the top seam, leaving the pin and cup fixed.
	if (PilotFlag && Camera)
	{
		const double Range = FVector::Distance(Camera->GetActorLocation(), PilotFlag->GetComponentLocation());
		const double TanHalf = FMath::Tan(FMath::DegreesToRadians(Camera->GetCameraComponent()->FieldOfView * 0.5));
		const bool bSkyPin = Hole.Key.StartsWith(TEXT("wind-gate/"));
		const double Scale = FMath::Clamp(Range * TanHalf * 2. * (bSkyPin ? 44. : 17.) / (1920. * 134.), 1., bSkyPin ? 5. : 3.1);
		// Do not invalidate shadow pages for subpixel changes to a
		// distant flag which is enlarged purely for legibility.
		if (Hole.bBlock)
		{
			const bool CastClothShadow = Range < (PilotFlag->CastShadow ? 9500. : 8500.);
			if (PilotFlag->CastShadow != CastClothShadow) PilotFlag->SetCastShadow(CastClothShadow);
		}
		if (!Hole.bBlock || FMath::Abs(PilotFlag->GetRelativeScale3D().Y - Scale) > .015)
			PilotFlag->SetRelativeScale3D(FVector(1.,Scale,Scale));
	}
	// Read optional development overrides at most twice a second.
	const double TweakTime = FPlatformTime::Seconds();
	const bool PollTweaks = TweakTime >= NextTweakPoll;
	if (PollTweaks) NextTweakPoll = TweakTime + .5;
	// SWI-163: lock exposure on golf courses so material tweaks never move the whole picture.
	// /tmp/swi163_exposure.txt (optional) = fixed EV; default 1.0. Absent override keeps the lock.
	if (PostProcess)
	{
		static float LockEV = 0.34f;
		FString ETxt;
		if (PollTweaks && FFileHelper::LoadFileToString(ETxt, TEXT("/tmp/swi163_exposure.txt"))) LockEV = FCString::Atof(*ETxt.TrimStartAndEnd());
		PostProcess->Settings.bOverride_AutoExposureMinBrightness = true;
		PostProcess->Settings.bOverride_AutoExposureMaxBrightness = true;
		PostProcess->Settings.AutoExposureMinBrightness = LockEV;
		PostProcess->Settings.AutoExposureMaxBrightness = LockEV;
	}
	// SWI-163 step 1 hot tweak: /tmp/swi163_canopy.txt = "gain contrast relief"
	if (GroundTurf && PollTweaks)
	{
		FString CTxt;
		if (FFileHelper::LoadFileToString(CTxt, TEXT("/tmp/swi163_canopy.txt")))
		{
			TArray<FString> CT;
			CTxt.TrimStartAndEnd().ParseIntoArrayWS(CT);
			if (CT.Num() >= 3)
			{
				GroundTurf->SetScalarParameterValue(TEXT("CanopyGain"), FCString::Atof(*CT[0]));
				GroundTurf->SetScalarParameterValue(TEXT("CanopyContrast"), FCString::Atof(*CT[1]));
				GroundTurf->SetScalarParameterValue(TEXT("CanopyRelief"), FCString::Atof(*CT[2]));
			}
		}
	}
	// SWI-163 measurement only: /tmp/swi163_fpsab.txt = "grass reeds treeshadows" (0/1). Absent file = no effect.
	{
		static double AbNext = 0.0;
		static int32 AbState[3] = { 1, 1, 1 };
		static const bool bMeasureTrees = FParse::Param(FCommandLine::Get(), TEXT("HqTreeProfile"));
		static TMap<TWeakObjectPtr<UPrimitiveComponent>, bool> AbOrigShadow;
		const double AbNow = FPlatformTime::Seconds();
		if (AbNow >= AbNext)
		{
			AbNext = AbNow + 0.2;
			FString AbTxt;
			if (FFileHelper::LoadFileToString(AbTxt, TEXT("/tmp/swi163_fpsab.txt")))
			{
				TArray<FString> Tok;
				AbTxt.TrimStartAndEnd().ParseIntoArrayWS(Tok);
				if (bMeasureTrees && Tok.Num() == 5 && Hole.IsReferenceStand())
				{
					for (UActorComponent* Part : HoleParts)
					{
						if (UPrimitiveComponent* Component = Cast<UPrimitiveComponent>(Part))
						{
							if (Component->ComponentHasTag(TEXT("StandNear"))) Component->SetVisibility(Tok[3] == TEXT("1"));
							if (Component->ComponentHasTag(TEXT("StandFar"))) Component->SetVisibility(Tok[4] == TEXT("1"));
						}
					}
				}
				if (Tok.Num() >= 3)
				{
					const int32 Want[3] = { FCString::Atoi(*Tok[0]), FCString::Atoi(*Tok[1]), FCString::Atoi(*Tok[2]) };
					if (Want[0] != AbState[0] || Want[1] != AbState[1] || Want[2] != AbState[2])
					{
						AbState[0] = Want[0]; AbState[1] = Want[1]; AbState[2] = Want[2];
						if (Grass) Grass->SetVisibility(Want[0] != 0);
						if (Grass2) Grass2->SetVisibility(Want[0] != 0);
						if (Grass3) Grass3->SetVisibility(Want[0] != 0);
						if (GrassFar) GrassFar->SetVisibility(Want[0] != 0);
						for (UProceduralMeshComponent* Patch : RoughBlades) if (Patch) Patch->SetVisibility(Want[0] != 0);
						int32 NReed = 0, NTree = 0;
						for (UActorComponent* Part : HoleParts)
						{
							UPrimitiveComponent* PC = Cast<UPrimitiveComponent>(Part);
							if (!PC) continue;
							FString AN;
							if (UInstancedSkinnedMeshComponent* SK = Cast<UInstancedSkinnedMeshComponent>(PC))
								AN = SK->GetSkinnedAsset() ? SK->GetSkinnedAsset()->GetName() : FString();
							else if (UStaticMeshComponent* SM = Cast<UStaticMeshComponent>(PC))
								AN = SM->GetStaticMesh() ? SM->GetStaticMesh()->GetName() : FString();
							const bool bReed = AN.Contains(TEXT("Reed")) || AN.Contains(TEXT("Bulrush"));
							if (bReed) { PC->SetVisibility(Want[1] != 0); NReed++; continue; }
							const bool bTree = AN.Contains(TEXT("Tree")) || AN.Contains(TEXT("Maple")) || AN.Contains(TEXT("Birch"))
								|| AN.Contains(TEXT("Aspen")) || AN.Contains(TEXT("Spruce")) || AN.Contains(TEXT("Pine"))
								|| AN.Contains(TEXT("Oak")) || AN.Contains(TEXT("trunk")) || AN.Contains(TEXT("Trunk"));
							if (!bTree) continue;
							TWeakObjectPtr<UPrimitiveComponent> Key(PC);
							if (!AbOrigShadow.Contains(Key)) AbOrigShadow.Add(Key, PC->CastShadow != 0);
							PC->SetCastShadow(Want[2] != 0 && AbOrigShadow[Key]);
							NTree++;
						}
						UE_LOG(LogHq, Display, TEXT("[HQ_FPSAB] apply grass=%d reeds=%d treeshadows=%d reedComps=%d treeComps=%d"), Want[0], Want[1], Want[2], NReed, NTree);
					}
				}
			}
			static double AbLog = 0.0;
			if (FPlatformMisc::GetEnvironmentVariable(TEXT("SW_FPS_AB")) == TEXT("1") && AbNow >= AbLog)
			{
				AbLog = AbNow + 0.5;
				const float MedMs = GetHqMedianFrameMs();
				UE_LOG(LogHq, Display, TEXT("[HQ_FPSAB] t=%.2f state=%d%d%d frameMs=%.2f gpuMs=%.2f gtMs=%.2f rtMs=%.2f grass=%d"),
					AbNow, AbState[0], AbState[1], AbState[2], MedMs,
					FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()),
					FPlatformTime::ToMilliseconds(GGameThreadTime),
					FPlatformTime::ToMilliseconds(GRenderThreadTime),
					Grass ? (int32)Grass->GetInstanceCount() : 0);
			}
		}
	}
	// Wall time includes hitches that a clamped simulation delta can hide.
	const double TickTime = FPlatformTime::Seconds();
	if (LastFrameWallTime > 0 && bShown)
	{
		const float ElapsedMs = static_cast<float>((TickTime - LastFrameWallTime) * 1000.0);
		if (StyleBudget.Ceiling && StyleBudget.Sample(FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()),
			!bFlyoverActive && FlyCVarSaved.IsEmpty()))
		{
			if (auto* Scale = IConsoleManager::Get().FindConsoleVariable(TEXT("r.ScreenPercentage")))
				Scale->SetWithCurrentPriority(float(StyleBudget.Percentage));
		}
		GHqFrameRing[GHqFrameRingIdx] = ElapsedMs;
		GHqFrameRingIdx = (GHqFrameRingIdx + 1) % UE_ARRAY_COUNT(GHqFrameRing);
		GHqFrameRingCount = FMath::Min(GHqFrameRingCount + 1, static_cast<int32>(UE_ARRAY_COUNT(GHqFrameRing)));
		static const bool bTraceFrameTimes = FParse::Param(FCommandLine::Get(), TEXT("HqFrameTimings"));
		if (bTraceFrameTimes)
		{
			if (TraceGcMs > 0.)
				UE_LOG(LogHq, Display, TEXT("[HQ_COLLECTION] wall=%.3f collection=%.3f"), ElapsedMs, TraceGcMs);
			UE_LOG(LogHq, Display, TEXT("[HQ_TIMING] wall=%.3f gpu=%.3f game=%.3f render=%.3f focus=%d scale=%d"),
				ElapsedMs, FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()),
				FPlatformTime::ToMilliseconds(GGameThreadTime), FPlatformTime::ToMilliseconds(GRenderThreadTime),
				FApp::HasFocus() ? 1 : 0, StyleBudget.Percentage);
		}
	}
	TraceGcMs = 0.;
	LastFrameWallTime = TickTime;
	if (!ArrivalTiles.IsEmpty()) UpdateArrival(TickTime);
	if (Hole.bBlock) UpdateChips(TickTime);
	if (!bFlyoverActive && Frames.Num() > 0)
	{
		static int32 StillN = 0;
		if ((StillN++ % 10) == 0)
		{
			UE_LOG(LogHq, Display, TEXT("[HQ_STILLDT] %.2f Game=%.2f Render=%.2f GPU=%.2f"), DeltaSeconds * 1000.f,
				FPlatformTime::ToMilliseconds(GGameThreadTime), FPlatformTime::ToMilliseconds(GRenderThreadTime), FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()));
		}
	}
	if (bFlyoverActive)
	{
		FlyFrameMs.Add(DeltaSeconds * 1000.f);
		UE_LOG(LogHq, Display, TEXT("[HQ_FLYDT] %.2f dirty=%d scaled=%d Game=%.2f Render=%.2f GPU=%.2f"), DeltaSeconds * 1000.f, FlyDirtyLast, FlyScaledLast,
			FPlatformTime::ToMilliseconds(GGameThreadTime), FPlatformTime::ToMilliseconds(GRenderThreadTime), FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()));
		if (DeltaSeconds > 0.045f && FlyFrameAt.Num() > 1 && FlyFrameAt.Last() - FlyFrameAt[0] > 12.0 && !bFlyDumped && GEngine)
		{
			bFlyDumped = true;
			UE_LOG(LogHq, Display, TEXT("[HQ_FLYSTAT] dumpframe dt=%.2f t=%.2f dirty=%d scaled=%d"), DeltaSeconds * 1000.f, FlyFrameAt.Last() - FlyFrameAt[0], FlyDirtyLast, FlyScaledLast);
		}
		{
			static std::atomic<int32> HqGcCount{ 0 };
			static std::atomic<double> HqGcStart{ 0.0 };
			static std::atomic<double> HqGcMs{ 0.0 };
			static bool bHqGcBound = false;
			if (!bHqGcBound)
			{
				bHqGcBound = true;
				FCoreUObjectDelegates::GetPreGarbageCollectDelegate().AddLambda([]()
				{
					++HqGcCount;
					HqGcStart.store(FPlatformTime::Seconds());
				});
				FCoreUObjectDelegates::GetPostGarbageCollect().AddLambda([]()
				{
					HqGcMs.store((FPlatformTime::Seconds() - HqGcStart.load()) * 1000.0);
				});
			}
			static FPSORuntimeCreationStats PrevPSO;
			static int32 PrevGC = 0;
			const FPSORuntimeCreationStats CurPSO = PipelineStateCache::GetPSORuntimeCreationStats();
			const int32 CurGC = HqGcCount.load();
			const double WallMs = FlyFrameAt.Num() > 0 ? (FPlatformTime::Seconds() - FlyFrameAt.Last()) * 1000.0 : 0.0;
			if (FlyFrameAt.Num() > 0 && (DeltaSeconds > 0.080f || WallMs > 80.0))
			{
				const double HitchT = FPlatformTime::Seconds() - FlyFrameAt[0];
				UE_LOG(LogHq, Display,
					TEXT("[HQ_FLYHITCH] t=%.2f dt=%.2f wall=%.2f newPSO=%u psoHitches=%u precachePending=%u pipelineCachePending=%u streamingWanting=%d asyncLoading=%d gc=%d lastGcMs=%.2f Render=%.2f GPU=%.2f"),
					HitchT, DeltaSeconds * 1000.f, WallMs,
					CurPSO.TotalPSOCreations - PrevPSO.TotalPSOCreations,
					(CurPSO.GraphicsPSOHitches - PrevPSO.GraphicsPSOHitches) + (CurPSO.ComputePSOHitches - PrevPSO.ComputePSOHitches),
					PipelineStateCache::NumActivePrecacheRequests(),
					FShaderPipelineCache::NumPrecompilesRemaining(),
					IStreamingManager::Get().GetNumWantingResources(),
					IsAsyncLoading() ? 1 : 0,
					CurGC - PrevGC, HqGcMs.load(),
					FPlatformTime::ToMilliseconds(GRenderThreadTime),
					FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()));
			}
			PrevPSO = CurPSO;
			PrevGC = CurGC;
		}
		FlyFrameAt.Add(FPlatformTime::Seconds());
		const double GtMs = FPlatformTime::ToMilliseconds(GGameThreadTime);
		const double RtMs = FPlatformTime::ToMilliseconds(GRenderThreadTime);
		const double GpuMs = FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles());
		const double NowS = FPlatformTime::Seconds();
		if (NowS - FlyStatAt > 2.0 && FlyFrameMs.Num() > 4)
		{
			TArray<float> Sorted = FlyFrameMs;
			Sorted.Sort();
			int32 Worst = 0;
			for (int32 i = 1; i < FlyFrameMs.Num(); i++) if (FlyFrameMs[i] > FlyFrameMs[Worst]) Worst = i;
			UE_LOG(LogHq, Display, TEXT("[HQ_FLYSTAT] running frames=%d medianMs=%.2f p95Ms=%.2f longestMs=%.2f longestAtS=%.2f"),
				FlyFrameMs.Num(), Sorted[Sorted.Num()/2], Sorted[FMath::Clamp(FMath::FloorToInt(Sorted.Num()*0.95f),0,Sorted.Num()-1)], FlyFrameMs[Worst], FlyFrameAt.IsValidIndex(Worst) ? FlyFrameAt[Worst]-FlyFrameAt[0] : 0.0);
		}
		if (NowS - FlyStatAt > 0.5)
		{
			FlyStatAt = NowS;
			UE_LOG(LogHq, Display, TEXT("[HQ_FLYSTAT] t=%.2f dt=%.2f UNIT Game=%.2f Render=%.2f GPU=%.2f"), FlyFrameAt.Num() ? FlyFrameAt.Last() - FlyFrameAt[0] : 0.f, DeltaSeconds * 1000.f, GtMs, RtMs, GpuMs);
		}
		if (DeltaSeconds > 0.040f && FlyFrameAt.Last() - FlyFrameAt[0] > 8.0 && !bFlyProfiled && FParse::Param(FCommandLine::Get(), TEXT("HqFlyProfile")) && GEngine)
		{
			bFlyProfiled = true;
			UE_LOG(LogHq, Display, TEXT("[HQ_FLYSTAT] slow dt=%.2f at t=%.2f UNIT Game=%.2f Render=%.2f GPU=%.2f -> ProfileGPU"), DeltaSeconds * 1000.f, FlyFrameAt.Last() - FlyFrameAt[0], GtMs, RtMs, GpuMs);
			GEngine->Exec(GetWorld(), TEXT("ProfileGPU"));
		}
	}
	if (DeltaSeconds > 0.0005f && DeltaSeconds < 0.25f) GHqFrameMsEma = GHqFrameMsEma * 0.90f + (DeltaSeconds * 1000.f) * 0.10f;
	Super::Tick(DeltaSeconds);
	StepVoxelScene();
	const double Now = FPlatformTime::Seconds();
	UpdateSplash(Now);
	if (bWebUiActive && bWebLoaded)
	{
		FVector2D VSize(0, 0);
		if (GEngine && GEngine->GameViewport) GEngine->GameViewport->GetViewportSize(VSize);
		const FIntPoint CurSize(FMath::RoundToInt(VSize.X), FMath::RoundToInt(VSize.Y));
		if (!bMacWebTransparent || (CurSize.X > 0 && CurSize != LastWebViewportSize))
		{
			double WidthPts = 0.0, Zoom = 1.0;
			if (HqConfigureMacWebView(&WidthPts, &Zoom))
			{
				bMacWebTransparent = true;
				LastWebViewportSize = CurSize;
				UE_LOG(LogHq, Display, TEXT("Configured macOS WKWebView (viewport=%dx%d, widthPts=%.0f, pageZoom=%.3f)"), CurSize.X, CurSize.Y, WidthPts, Zoom);
			}
		}
	}
	if (RetryAt > 0 && Now > RetryAt)
	{
		RetryAt = 0;
		Connect();
	}
	if (!bWebUiActive && Now - AloneSince > AloneLimitS && !(Socket.IsValid() && Socket->IsConnected()))
	{
		UE_LOG(LogHq, Display, TEXT("No game to draw for: closing"));
		UKismetSystemLibrary::QuitGame(this, nullptr, EQuitPreference::Quit, false);
		return;
	}
	// (the hole has had a moment to come up on the screen: now the game may hand the picture over)
	// (-HqShot=<file>: a picture of the hole a few seconds after it is shown, for looking at HQ from outside)
	// The loading screen may take longer than the old wall-clock delay.
	// Sample a rendered hole after the sky and pond captures have settled.
	static bool bHqProfileRan = false;
	static const bool bProfileRequested = FParse::Param(FCommandLine::Get(), TEXT("HqProfile")) ||
		FPlatformMisc::GetEnvironmentVariable(TEXT("SW_HQ_PROFILE")) == TEXT("1");
	static int32 ProfileFrames = 0;
	if (bProfileRequested && !bHqProfileRan && GEngine)
	{
		ProfileFrames = bShown && bShownSent ? ProfileFrames + 1 : 0;
		if (ProfileFrames >= 180)
		{
			bHqProfileRan = true;
			UE_LOG(LogHq, Display, TEXT("[HQ_STAND] GPU profile after %d ready frames"), ProfileFrames);
			GEngine->Exec(GetWorld(), TEXT("r.ProfileGPU.ShowUI 0"));
			GEngine->Exec(GetWorld(), TEXT("ProfileGPU"));
		}
	}
	if (bShown && !bShownSent && ++SettleFrames == 1)
		Send(FString::Printf(TEXT("{\"type\":\"built\",\"key\":\"%s\"}"), *Hole.Key));
	if (SkyRecaptureAt < 0.0 && SettleFrames >= 1)
	{
		// First capture with the new hole on screen; a second one a little later catches late sky/streaming changes.
		// Blockkaos uses a fixed sky without streamed clouds. Only the
		// final capture is needed, before signalling the scene is lit.
		if (SkyLight && !VoxelEngine.IsActive()) SkyLight->RecaptureSky();
		SkyRecaptureAt = Now + 0.35;
	}
	// The first few frames can span the whole sky timer during streaming.
	// Wait for rendered frames before freezing the six pond faces and
	// signalling readiness. Keep the existing timing for ordinary rounds.
	else if (SkyRecaptureAt > 0.0 && Now >= SkyRecaptureAt &&
		(!Hole.bSummerStudy || !(Hole.Season.Active || FParse::Param(FCommandLine::Get(),TEXT("HqMirrorPond"))) ||
		 (SettleFrames >= 60 && Now - BuiltAt >= 2.0)))
	{
		SkyRecaptureAt = 0.0;
		if (SkyLight) SkyLight->RecaptureSky();
		bSkyRecaptured = true;
		SkySettledFrame = SettleFrames;
		if (bShown && !bShownSent)
			Send(FString::Printf(TEXT("{\"type\":\"lit\",\"key\":\"%s\"}"), *Hole.Key));
		if (Hole.bSummerStudy && Water && (Hole.Season.Active || FParse::Param(FCommandLine::Get(),TEXT("HqMirrorPond"))))
		{
			if (auto* Base = Asset<UMaterialInterface>(TEXT("/Game/SW/M_MirrorPond.M_MirrorPond")))
			{
				auto* Cube = NewObject<UTextureRenderTargetCube>(this);
				Cube->Init(512, PF_FloatRGBA);
				Cube->UpdateResourceImmediate(true);
				auto* Probe = NewObject<USceneCaptureComponentCube>(this);
				Probe->SetupAttachment(RootComponent);
				Probe->bCaptureEveryFrame = false;
				Probe->bCaptureOnMovement = false;
				Probe->CaptureSource = ESceneCaptureSource::SCS_SceneColorSceneDepth;
				Probe->TextureTarget = Cube;
				Probe->SetWorldLocation(Hq::ToUnreal(36.f,Hole.WaterLevel+0.65f,-144.f));
				Probe->HideComponent(Water);
				Probe->RegisterComponent();
				HoleParts.Add(Probe);
				Probe->CaptureScene();
				auto* Pond = UMaterialInstanceDynamic::Create(Base,this);
				Pond->SetTextureParameterValue(TEXT("BankSky"),Cube);
				Water->SetMaterial(0,Pond);
				UE_LOG(LogHq,Display,TEXT("[HQ_STAND] pond capture=512 source=scene frames=%d seconds=%.3f"),SettleFrames,Now-BuiltAt);
			}
		}
	}
	if (bShown && Now >= FpsStart)
	{
		FpsTime += DeltaSeconds;
		FpsFrames++;
	}
	{
		static double WarmT = 0.0, WarmNext = 0.0;
		static int32 WarmN = 0;
		if (bShown && Now >= ShownAt + 10.0)
		{
			WarmT += DeltaSeconds; WarmN++;
			if (WarmNext <= 0.0) WarmNext = Now + 3.0;
			if (Now >= WarmNext && WarmT > 0.0)
			{
				UE_LOG(LogHq, Display, TEXT("WARM_FPS: %.1f (%.2f ms) over %d frames"), WarmN / WarmT, WarmT * 1000.0 / WarmN, WarmN);
				WarmT = 0.0; WarmN = 0; WarmNext = Now + 3.0;
			}
		}
	}
	if (ShotDue > 0)
	{
		ShotFrames++;
		if (Now > ShotDue && ShotFrames >= 45)
		{
			ShotDue = 0;
			FScreenshotRequest::RequestScreenshot(ShotFile, !FParse::Param(FCommandLine::Get(), TEXT("HqClean")), false);
			const double AvgFps = FpsTime > 0.0 ? (double)FpsFrames / FpsTime : 0.0;
			const double AvgMs = FpsFrames > 0 ? (FpsTime * 1000.0) / (double)FpsFrames : 0.0;
			UE_LOG(LogHq, Display, TEXT("FPS: %.1f (%.2f ms) over %d frames"), AvgFps, AvgMs, FpsFrames);
			const double GtMs = FPlatformTime::ToMilliseconds(GGameThreadTime);
			const double RtMs = FPlatformTime::ToMilliseconds(GRenderThreadTime);
			const double GpuMs = FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles());
			UE_LOG(LogHq, Display, TEXT("UNIT: Game=%.2fms Render=%.2fms GPU=%.2fms Focus=%d GrassInst=%d HoleParts=%d"), GtMs, RtMs, GpuMs, FApp::HasFocus() ? 1 : 0, Grass ? (int32)Grass->GetInstanceCount() : 0, (int32)HoleParts.Num());
			UE_LOG(LogHq, Display, TEXT("Screenshot to %s (frame %d)"), *ShotFile, ShotFrames);
		}
	}
	// Tell the game the hole is ready only when the sky has been recaptured and the picture has had
	// time to settle: at least 15 rendered frames and 0.5 s since the build, and a few frames after the
	// last sky capture, so VSM pages, Nanite LODs, TSR and auto exposure no longer pop after the reveal.
	if (bShown && !bShownSent && bSkyRecaptured && SettleFrames >= SkySettledFrame + 4 && (bWarmReveal || (SettleFrames >= 15 && Now - BuiltAt >= 0.5)))
	{
		bShownSent = true;
		Send(FString::Printf(TEXT("{\"type\":\"shown\",\"key\":\"%s\"}"), *Hole.Key));
	}
	if (!bWebUiActive) ForwardKeys();
	VoxelEngine.Tick(DeltaSeconds);
	ShowFrame(DeltaSeconds);
	UpdateRoughBlades();
}

void AHqWorld::CalcCamera(float DeltaTime, FMinimalViewInfo& OutResult)
{
	if (Camera && Camera->GetCameraComponent())
	{
		Camera->GetCameraComponent()->GetCameraView(DeltaTime, OutResult);
	}
	else
	{
		Super::CalcCamera(DeltaTime, OutResult);
	}

}

double AHqWorld::ArcadeRadius() const
{
	return Ball ? Ball->GetComponentScale().X * 50. : 0.;
}

FVector AHqWorld::ArcadeBall() const
{
	return Ball ? Ball->GetComponentLocation() : FVector::ZeroVector;
}

void AHqWorld::ResetTrail()
{
	Trail.Reset();
	bTrailTip = false;
	BlockMarkerRadius = 0.;
	TrailFade = 0.f;
	bTrailShot = false;
	bTrailSettled = false;
	TrailSpeed = 0.f;
	TrailSettledAt = 0.0;
}

void AHqWorld::UpdateTrail(const FHqFrame& A, const FHqFrame& B, const FVector& BallAt, float DeltaSeconds)
{
	if (!FMath::IsFinite(BallAt.X) || !FMath::IsFinite(BallAt.Y) || !FMath::IsFinite(BallAt.Z))
	{
		return;
	}
	const double Now = FPlatformTime::Seconds();
	// a new shot: the ball leaves from rest (or jumps back to the tee / a drop after a mulligan)
	const bool bNewShot = B.bFlying && (!bTrailShot || !A.bFlying || (bTrailTip && FVector::DistSquared(TrailTip, BallAt) > FMath::Square(5000.0)));
	if (bNewShot)
	{
		ResetTrail();
		bTrailShot = true;
		TrailSpeed = 100000.f;
		TrailPrevBall = BallAt;
		Trail.Add(BallAt);
	}

	if (bTrailShot && B.bFlying)
	{
		// speed of the ball (cm/s), smoothed a little so one uneven frame does not flip the slow-roll rule
		if (DeltaSeconds > 1e-4f)
		{
			const float Instant = (float)(FVector::Dist(BallAt, TrailPrevBall) / DeltaSeconds);
			TrailSpeed = FMath::Lerp(TrailSpeed, Instant, 0.35f);
		}
		TrailPrevBall = BallAt;

		// near or on the ground: the ball's middle is then only a little above the turf
		const double Gx = BallAt.Y / 100.0, Gz = -BallAt.X / 100.0;
		const bool bHasHeightGrid = (Hole.Nx >= 2 && Hole.Nz >= 2 && Hole.Heights.Num() >= Hole.Nx * Hole.Nz);
		const double GroundY = bHasHeightGrid ? (double)Hole.HeightAt((float)Gx, (float)Gz) : 0.0;
		const double Above = BallAt.Z / 100.0 - GroundY;
		const bool bNearGround = Above < 0.45;

		// slow roll on the ground: no more points (tiny terrain steps would zig-zag the line);
		// the tip below still follows the ball smoothly
		const bool bSlowRoll = bNearGround && TrailSpeed < 150.f;
		const double Spacing = bNearGround ? 85.0 : 45.0;
		if (!bSlowRoll && (Trail.Num() == 0 || FVector::DistSquared(Trail.Last(), BallAt) > FMath::Square(Spacing)))
		{
			if (Trail.Num() < 4000) Trail.Add(BallAt);
		}
		TrailTip = BallAt;
		bTrailTip = true;
		TrailFade = 1.f;
		bTrailSettled = false;
	}
	else if (bTrailShot && !bTrailSettled)
	{
		// the ball has stopped: finish the line at its resting place, hold it, then ease it out
		if (Trail.Num() == 0 || FVector::DistSquared(Trail.Last(), BallAt) > FMath::Square(2.0)) Trail.Add(BallAt);
		TrailTip = BallAt;
		bTrailTip = true;
		bTrailSettled = true;
		TrailSettledAt = Now;
	}

	if (bTrailSettled)
	{
		constexpr double HoldS = 1.5, FadeS = 1.0;
		const double Since = Now - TrailSettledAt;
		if (Since <= HoldS) TrailFade = 1.f;
		else
		{
			const float T = (float)FMath::Clamp((Since - HoldS) / FadeS, 0.0, 1.0);
			TrailFade = 1.f - T * T * (3.f - 2.f * T);
			if (T >= 1.f) ResetTrail();
		}
	}
}

void AHqWorld::ShowFrame(float DeltaSeconds)
{
	if (Frames.Num() == 0)
	{
		// before the first frame: the hole from its tee (or -HqView=approach for greenside/approach inspection)
		if (bShown)
		{
			if (VoxelEngine.IsActive())
			{
				const FVector From = VoxelEngine.GetDefaultCamPos();
				const FVector To = VoxelEngine.GetDefaultCamLook();
				FRotator Rot = (To - From).Rotation();
				Rot.Pitch += VoxelEngine.GetCameraKick();
				Camera->SetActorLocationAndRotation(From, Rot);
				return;
			}
			if (ViewMode.Equals(TEXT("canopy"), ESearchCase::IgnoreCase))
			{
				FVector BestTree(0, 0, 0);
				float BestDist = 1e9f;
				const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
				const FVector2D Fwd2D(FMath::Sin(Hole.TeeHeading), -FMath::Cos(Hole.TeeHeading));
				for (int32 K = 0; K + Hole.PlantFloats <= Hole.Plants.Num(); K += Hole.PlantFloats)
				{
					const float* T = Hole.Plants.GetData() + K; if (Hole.IsInsideLandmarkExclusion(T[1], T[3], 3.5f)) continue;
					const int32 KindIdx = (int32)T[0];
					if (KindIdx < 0 || KindIdx >= Hole.PlantNames.Num()) continue;
					const FString& PName = Hole.PlantNames[KindIdx];
					if (PName == TEXT("shrub") || PName == TEXT("bush")) continue;
					const FVector2D D(T[1] - Tee2D.X, T[3] - Tee2D.Y);
					const float Ahead = FVector2D::DotProduct(D, Fwd2D);
					const float Dist = D.Size();
					if (Ahead > 12.f && Dist > 18.f && Dist < 65.f && Dist < BestDist)
					{
						BestDist = Dist;
						BestTree = FVector(T[1], T[2] + T[4] * 0.42f, T[3]);
					}
				}
				if (BestDist < 1e8f)
				{
					const FVector2D ToTree = FVector2D(BestTree.X - Tee2D.X, BestTree.Z - Tee2D.Y).GetSafeNormal();
					const float Cx = BestTree.X - ToTree.X * 19.f;
					const float Cz = BestTree.Z - ToTree.Y * 19.f;
					const FVector From = Hq::ToUnreal(Cx, Hole.HeightAt(Cx, Cz) + 3.2f, Cz);
					const FVector Target = Hq::ToUnreal(BestTree.X, BestTree.Y, BestTree.Z);
					Camera->SetActorLocationAndRotation(From, (Target - From).Rotation());
					PlaceGrass(From);
				}
				else
				{
					const FVector From = Hq::ToUnreal(Hole.Tee) + FVector(0, 0, 170);
					Camera->SetActorLocationAndRotation(From, (Hq::ToUnreal(Hole.Pin) - From).Rotation());
				}
			}
			else if (BlockValleyViews.bValid && ViewMode.Equals(TEXT("canyon"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockValleyViews.CanyonCam, (BlockValleyViews.CanyonLook - BlockValleyViews.CanyonCam).Rotation());
				PlaceGrass(BlockValleyViews.CanyonCam);
			}
			else if (BlockValleyViews.bValid && ViewMode.Equals(TEXT("waterfall"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockValleyViews.WaterfallCam, (BlockValleyViews.WaterfallLook - BlockValleyViews.WaterfallCam).Rotation());
				PlaceGrass(BlockValleyViews.WaterfallCam);
			}
			else if (BlockValleyViews.bValid && ViewMode.Equals(TEXT("overview"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockValleyViews.OverviewCam, (BlockValleyViews.OverviewLook - BlockValleyViews.OverviewCam).Rotation());
				PlaceGrass(BlockValleyViews.OverviewCam);
			}
			else if (BlockKingdomViews.bValid && ViewMode.Equals(TEXT("castle"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockKingdomViews.CastleCam, (BlockKingdomViews.CastleLook - BlockKingdomViews.CastleCam).Rotation());
				PlaceGrass(BlockKingdomViews.CastleCam);
			}
			else if (BlockKingdomViews.bValid && ViewMode.Equals(TEXT("forest"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockKingdomViews.ForestCam, (BlockKingdomViews.ForestLook - BlockKingdomViews.ForestCam).Rotation());
				PlaceGrass(BlockKingdomViews.ForestCam);
			}
			else if (BlockKingdomViews.bValid && ViewMode.Equals(TEXT("river"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockKingdomViews.RiverCam, (BlockKingdomViews.RiverLook - BlockKingdomViews.RiverCam).Rotation());
				PlaceGrass(BlockKingdomViews.RiverCam);
			}
			else if (BlockKingdomViews.bValid && ViewMode.Equals(TEXT("overview"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockKingdomViews.OverviewCam, (BlockKingdomViews.OverviewLook - BlockKingdomViews.OverviewCam).Rotation());
				PlaceGrass(BlockKingdomViews.OverviewCam);
			}
			else if (BlockKingdomViews.bValid && ViewMode.Equals(TEXT("fairway"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockKingdomViews.FairwayCam, (BlockKingdomViews.FairwayLook - BlockKingdomViews.FairwayCam).Rotation());
				PlaceGrass(BlockKingdomViews.FairwayCam);
			}
			else if (BlockKingdomViews.bValid && ViewMode.Equals(TEXT("grass"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockKingdomViews.GrassCam, (BlockKingdomViews.GrassLook - BlockKingdomViews.GrassCam).Rotation());
				PlaceGrass(BlockKingdomViews.GrassCam);
			}
			else if (BlockKingdomViews.bValid && ViewMode.Equals(TEXT("waterfall"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockKingdomViews.WaterfallCam, (BlockKingdomViews.WaterfallLook - BlockKingdomViews.WaterfallCam).Rotation());
				PlaceGrass(BlockKingdomViews.WaterfallCam);
			}
			else if (BlockKingdomViews.bValid && ViewMode.Equals(TEXT("green"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(BlockKingdomViews.GreenCam, (BlockKingdomViews.GreenLook - BlockKingdomViews.GreenCam).Rotation());
				PlaceGrass(BlockKingdomViews.GreenCam);
			}
			else if (CliffCoastViews.bValid && ViewMode.Equals(TEXT("cliffs"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(CliffCoastViews.CliffsCam, (CliffCoastViews.CliffsLook - CliffCoastViews.CliffsCam).Rotation());
				PlaceGrass(CliffCoastViews.CliffsCam);
			}
			else if (CliffCoastViews.bValid && ViewMode.Equals(TEXT("lighthouse"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(CliffCoastViews.LighthouseCam, (CliffCoastViews.LighthouseLook - CliffCoastViews.LighthouseCam).Rotation());
				PlaceGrass(CliffCoastViews.LighthouseCam);
			}
			else if (CliffCoastViews.bValid && ViewMode.Equals(TEXT("grass"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(CliffCoastViews.GrassCam, (CliffCoastViews.GrassLook - CliffCoastViews.GrassCam).Rotation());
				PlaceGrass(CliffCoastViews.GrassCam);
			}
			else if (CliffCoastViews.bValid && ViewMode.Equals(TEXT("overview"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(CliffCoastViews.OverviewCam, (CliffCoastViews.OverviewLook - CliffCoastViews.OverviewCam).Rotation());
				PlaceGrass(CliffCoastViews.OverviewCam);
			}
			else if (MagicGolfViews.bValid && ViewMode.Equals(TEXT("tree"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(MagicGolfViews.TreeCam, (MagicGolfViews.TreeLook - MagicGolfViews.TreeCam).Rotation());
				PlaceGrass(MagicGolfViews.TreeCam);
			}
			else if (MagicGolfViews.bValid && ViewMode.Equals(TEXT("ruins"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(MagicGolfViews.RuinsCam, (MagicGolfViews.RuinsLook - MagicGolfViews.RuinsCam).Rotation());
				PlaceGrass(MagicGolfViews.RuinsCam);
			}
			else if (MagicGolfViews.bValid && ViewMode.Equals(TEXT("grass"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(MagicGolfViews.GrassCam, (MagicGolfViews.GrassLook - MagicGolfViews.GrassCam).Rotation());
				PlaceGrass(MagicGolfViews.GrassCam);
			}
			else if (MagicGolfViews.bValid && ViewMode.Equals(TEXT("overview"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(MagicGolfViews.OverviewCam, (MagicGolfViews.OverviewLook - MagicGolfViews.OverviewCam).Rotation());
				PlaceGrass(MagicGolfViews.OverviewCam);
			}
			else if (AutumnRidgeViews.bValid && ViewMode.Equals(TEXT("overview"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(AutumnRidgeViews.OverviewCam, (AutumnRidgeViews.OverviewLook - AutumnRidgeViews.OverviewCam).Rotation());
				PlaceGrass(AutumnRidgeViews.OverviewCam);
			}
			else if (AutumnRidgeViews.bValid && ViewMode.Equals(TEXT("waterfall"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(AutumnRidgeViews.WaterfallCam, (AutumnRidgeViews.WaterfallLook - AutumnRidgeViews.WaterfallCam).Rotation());
				PlaceGrass(AutumnRidgeViews.WaterfallCam);
			}
			else if (OldHeathViews.bValid && ViewMode.Equals(TEXT("overview"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(OldHeathViews.OverviewCam, (OldHeathViews.OverviewLook - OldHeathViews.OverviewCam).Rotation());
				PlaceGrass(OldHeathViews.OverviewCam);
			}
			else if (OldHeathViews.bValid && ViewMode.Equals(TEXT("ruins"), ESearchCase::IgnoreCase))
			{
				Camera->SetActorLocationAndRotation(OldHeathViews.RuinsCam, (OldHeathViews.RuinsLook - OldHeathViews.RuinsCam).Rotation());
				PlaceGrass(OldHeathViews.RuinsCam);
			}
			else if (ViewMode.Equals(TEXT("approach"), ESearchCase::IgnoreCase))
			{
				const FVector2D Tee2D(Hole.Tee.X, Hole.Tee.Z);
				const FVector2D Pin2D(Hole.Pin.X, Hole.Pin.Z);
				const FVector2D Dir = (Tee2D - Pin2D).GetSafeNormal();
				const float Dist = FMath::Min(54.f, FVector2D::Distance(Tee2D, Pin2D) * 0.42f);
				const float Cx = Pin2D.X + Dir.X * Dist;
				const float Cz = Pin2D.Y + Dir.Y * Dist;
				const FVector From = Hq::ToUnreal(Cx, Hole.HeightAt(Cx, Cz) + 5.2f, Cz);
				const FVector Target = Hq::ToUnreal(Hole.Pin.X, Hole.Pin.Y + 1.2f, Hole.Pin.Z);
				Camera->SetActorLocationAndRotation(From, (Target - From).Rotation());
				PlaceGrass(From);
			}
			else
			{
				const FVector From = Hq::ToUnreal(Hole.Tee) + FVector(0, 0, 170);
				Camera->SetActorLocationAndRotation(From, (Hq::ToUnreal(Hole.Pin) - From).Rotation());
			}
		}
		return;
	}
	// Aiming, putting and standing still: show the newest camera at once. The HTML pin
	// badge is projected from that same camera, and the ShowLateS buffer (35 ms, plus the
	// wait for the next frame) made the 3D flagstick trail the badge while the aim moved.
	// Keep the delayed interpolation only while the ball is in flight, where it smooths motion.
	// During the flyover the camera must move every rendered frame, not only when a 33 ms packet arrives.
	const bool bLiveCam = !Frames.Last().bFlying && !bFlyoverActive;
	if (bLiveCam && Frames.Num() > 1) Frames.RemoveAt(0, Frames.Num() - 1);
	const double At = bLiveCam ? Frames.Last().At : FPlatformTime::Seconds() + ClockOffset - ShowLateS;
	while (Frames.Num() > 2 && Frames[1].At <= At) Frames.RemoveAt(0);
	const FHqFrame& A = Frames[0];
	const FHqFrame& B = Frames[FMath::Min(1, Frames.Num() - 1)];
	const double T = B.At > A.At ? FMath::Clamp((At - A.At) / (B.At - A.At), 0.0, 1.0) : 1.0;
	// (between two shots the view jumps: that is not a move to be drawn out)
	const bool bJump = FVector::DistSquared(A.Cam, B.Cam) > FMath::Square(1500.0);
	const FVector Cam = bJump ? B.Cam : FMath::Lerp(A.Cam, B.Cam, T);
	const FVector Look = bJump ? B.Look : FMath::Lerp(A.Look, B.Look, T);
	const FVector BallAt = FVector::DistSquared(A.Ball, B.Ball) > FMath::Square(2000.0) ? B.Ball : FMath::Lerp(A.Ball, B.Ball, T);
	// fade belongs to the same frames as the camera, so the cut stays behind the darkest frame
	FlyoverFade = bJump ? FMath::Max(A.Fade, B.Fade) : FMath::Lerp(A.Fade, B.Fade, (float)T);
	FRotator ViewRot = (Look - Cam).Rotation();
	if (VoxelEngine.IsActive())
	{
		VoxelEngine.SetBlastCamera(Cam, Look);
		const float Kick = VoxelEngine.GetCameraKick();
		ViewRot.Pitch += Kick;
		ViewRot.Roll += Kick * 0.25f;
		static float LastKickLog = -1.f;
		if (Kick > 0.f && (LastKickLog < 0.f || Kick < LastKickLog - 0.15f))
		{
			UE_LOG(LogHq, Display, TEXT("VOXEL_KICK: pitch=%.3f"), Kick);
			LastKickLog = Kick;
		}
		if (Kick <= 0.f) LastKickLog = -1.f;
	}
	Camera->SetActorLocationAndRotation(Cam, ViewRot);
	bShowSkyRoutes = Hole.SkyRoutes[0].Z<0 && !B.bFlying && Hole.Key.StartsWith(TEXT("wind-gate/")) && FMath::Abs(Hole.Tee.Z)<10.f
		&& FVector::Dist2D(Cam,Hq::ToUnreal(Hole.Tee)) < 3000.
		&& FVector::Dist2D(BallAt,Hq::ToUnreal(Hole.Tee)) < 600.;

	// the game measures its view from top to bottom, Unreal from side to side
	FVector2D Size(1920, 1080);
	if (GEngine && GEngine->GameViewport) GEngine->GameViewport->GetViewportSize(Size);
	const double Aspect = Size.Y > 0 ? Size.X / Size.Y : 16.0 / 9.0;
	UCameraComponent* CamComp = Camera->GetCameraComponent();
	CamComp->bConstrainAspectRatio = false;
	CamComp->bOverrideAspectRatioAxisConstraint = true;
	CamComp->SetAspectRatioAxisConstraint(AspectRatio_MaintainXFOV);
	// If the view ever falls back to MaintainYFOV, recover the vertical angle with the
	// real viewport aspect rather than the camera default of 16:9.
	CamComp->SetAspectRatio((float)Aspect);
	CamComp->SetFieldOfView((float)FMath::RadiansToDegrees(2.0 * FMath::Atan(FMath::Tan(FMath::DegreesToRadians(B.Fov * 0.5)) * Aspect)));

	// The game sets the ball on its own smooth height field; the drawn ground is that field in flat
	// triangles about a metre across, which can stand higher and cut the ball in two. Drawing only: lift
	// the picture of the ball until it touches the drawn ground. Never in the cup, over water or on voxels.
	FVector DrawnBall = BallAt;
	if (Hole.SurfaceRes > 0 && !Hole.bBlock && !VoxelEngine.IsActive() && FVector::DistSquaredXY(BallAt, Hq::ToUnreal(Hole.Pin)) > FMath::Square(25.0))
	{
		const float Gx = (float)(BallAt.Y / 100.0), Gz = (float)(-BallAt.X / 100.0);
		const float GroundM = HqCourseArch::DrawnGroundHeight(Hole, Gx, Gz);
		if (GroundM > Hole.WaterLevel)
		{
			const float SlopeX = (HqCourseArch::DrawnGroundHeight(Hole, Gx + 0.1f, Gz) - HqCourseArch::DrawnGroundHeight(Hole, Gx - 0.1f, Gz)) / 0.2f;
			const float SlopeZ = (HqCourseArch::DrawnGroundHeight(Hole, Gx, Gz + 0.1f) - HqCourseArch::DrawnGroundHeight(Hole, Gx, Gz - 0.1f)) / 0.2f;
			const double Lift = GroundM * 100.0 + B.BallR * FMath::Min(FMath::Sqrt(1.f + SlopeX * SlopeX + SlopeZ * SlopeZ), 1.8f) - BallAt.Z;
			if (Lift > 0.0 && Lift < 35.0) DrawnBall.Z += Lift;
			// A resting ball can also float over the recessed sand toe. Test
			// the lower hemisphere once per lie, never alter the shot packet.
			FHqHole::FSurfaceSample Bank;
			if (!B.bFlying && Hole.IsReferenceStand() && Hole.SampleSurface(Gx, Gz, Bank)
				&& Bank.Bunker < 1.32f && Bank.Green > 1.04f && Bank.Tee > 0.2f && Bank.Water > 1.f)
			{
				if (SandContactRadius != B.BallR || SandContactAt != BallAt)
				{
					SandContactAt = BallAt;
					SandContactRadius = B.BallR;
					SandContactHeight = HqBallContact::RestHeight(B.BallR, GroundM * 100., [&](double Dx, double Dz)
					{
						return 100. * HqCourseArch::DrawnGroundHeight(Hole, Gx + float(Dx * 0.01), Gz + float(Dz * 0.01));
					});
					UE_LOG(LogHq, Display, TEXT("[HQ_STAND] sand contact offset=%.2f cm"), SandContactHeight - BallAt.Z);
				}
				DrawnBall.Z = SandContactHeight;
			}
		}
	}
	// Enlarge only the display mesh. Its bottom stays on the original contact point.
	const bool StyledShot=Hole.IsStylizedGolf();
	const bool BlockShot=StyledShot && Hole.bBlock;
	const double ViewDistance=FVector::Dist(Cam,BallAt);
	// Blockkaos uses a fixed spectator camera. Keep the shot readable as it flies away.
	const double VisualRadius = VoxelEngine.IsActive() && VoxelEngine.UsesGolfBall() ? double(B.BallR)
		: VoxelEngine.IsActive()
		? FMath::Max(double(B.BallR), FMath::Min(60., ViewDistance * .0105))
		: StyledShot
		? FMath::Max(double(B.BallR),FMath::Min(26.,ViewDistance*.012)) : B.BallR;
	if (!B.bFlying) DrawnBall.Z += VisualRadius - B.BallR;
	Ball->SetWorldLocation(DrawnBall);
	Ball->SetWorldScale3D(FVector(VisualRadius / 50.0));
	// Thin camera-facing contrast disc behind the ball, independent of collision.
	const bool bContrastBacking = (VoxelEngine.IsActive() && VoxelEngine.UsesGolfBall()) || Hole.Key.StartsWith(TEXT("wind-gate/"));
	BombBallBacking->SetVisibility(bContrastBacking);
	if (bContrastBacking)
	{
		const FVector Away = (DrawnBall - Cam).GetSafeNormal();
		BombBallBacking->SetWorldLocationAndRotation(DrawnBall + Away * (VisualRadius * 1.1), Away.Rotation());
		BombBallBacking->SetWorldScale3D(FVector(.04, 1.26, 1.26) * (VisualRadius / 50.));
	}
	if (Hole.IsStylizedGolf() && GroundTurf)
	{
		const FLinearColor Contact = B.bFlying ? FLinearColor::Transparent :
			FLinearColor(DrawnBall.X,DrawnBall.Y,VisualRadius,1);
		if (Contact != LastBallContact)
		{
			GroundTurf->SetVectorParameterValue(TEXT("ContactBall"),Contact);
			LastBallContact=Contact;
		}
	}
	// A ball that has come to rest in or by the rough: lay the grass anew with room round it.
	if (!B.bFlying)
	{
		const double RestNow = FPlatformTime::Seconds();
		if (FVector::DistSquaredXY(BallAt, GrassBallSeen) > 1.0)
		{
			GrassBallSeen = BallAt;
			GrassBallSince = RestNow;
		}
		else if (RestNow - GrassBallSince > 0.1 && FVector::DistSquaredXY(BallAt, GrassBall) > FMath::Square(30.0))
		{
			GrassBall = BallAt;
			FHqHole::FSurfaceSample Lie;
			if (!Hole.SampleSurface((float)(BallAt.Y / 100.0), (float)(-BallAt.X / 100.0), Lie) || Lie.Fairway > 0.5f) GrassAt = FVector(1e9, 1e9, 1e9);
		}
	}
	if (TeePeg)
	{
		const bool bOnTee = !B.bFlying && ((StrokeNum <= 1 && (LieName.IsEmpty() || LieName.Equals(TEXT("tee"), ESearchCase::IgnoreCase))) || (StrokeNum == 0 && FVector::DistSquaredXY(BallAt, Hq::ToUnreal(Hole.Tee)) < FMath::Square(500.0)));
		TeePeg->SetWorldLocation(bOnTee ? BallAt - FVector(0, 0, B.BallR + 2.0) : FVector(0, 0, -100000));
	}
	// A new ball at the tee is not a return leg of the last flight.
	if (VoxelEngine.IsActive() && !B.bFlying) ResetTrail();
	else UpdateTrail(A, B, BallAt, DeltaSeconds);
	BlockBallCentre = DrawnBall;
	bBlockInFlight = B.bFlying;
	BlockMarkerRadius = BlockShot && !bPutting && ViewDistance > 450. ? VisualRadius : 0.;
	if (StyledShot)
	{
		if (auto* Edge=BallEdge.Get())
		{
			const FVector Eye=(DrawnBall-Cam).GetSafeNormal();
			Edge->SetVisibility(ViewDistance>300.);
			Edge->SetWorldTransform(FTransform(Eye.Rotation(),DrawnBall+Eye*VisualRadius,
				FVector(.05,1.22,1.22)*(VisualRadius/50.)));
		}
	}
	if (BlockShot)
	{
		// Follow the sampled flight path, including curved shots. Never
		// extrapolate across a new shot, a hole change or a teleport.
		FVector Head=BallAt;
		int Index=Trail.Num()-1;
		const double Fade=B.bFlying ? 1. : bTrailSettled ? 1.-FMath::SmoothStep(.08,.38,FPlatformTime::Seconds()-TrailSettledAt) : 0.;
		for (int I=0;I<7;I++) if (auto* Dot=Streak[I].Get())
		{
			while (Index>=0 && FVector::DistSquared(Head,Trail[Index])<16.) --Index;
			const bool Draw=Fade>.01 && Index>=0 && ViewDistance>450. && FVector::DistSquared(Head,Trail[Index])<250000.;
			Dot->SetVisibility(Draw);
			if (!Draw) continue;
			const FVector Tail=Trail[Index--];
			const double Width=VisualRadius*(.58-.07*I)*Fade;
			Dot->SetWorldTransform(FTransform((Head-Tail).Rotation(),(Head+Tail)*.5,
				FVector((Head-Tail).Size()*.57,Width,Width)/50.));
			Head=Tail;
		}
	}
	UpdateFlyoverViewFade(DeltaSeconds);
	if (Camera)
	{
		const FVector CamPos = Camera->GetActorLocation();
		const FVector CamFwd = Camera->GetActorForwardVector();
		const FVector FlatFwd = FVector(CamFwd.X, CamFwd.Y, 0.f).GetSafeNormal();
		// Only aim the distance layer ahead when the lie is out of view.
		// Near the resting ball a 38 m lead made the 18 m infill test
		// unreachable. Anchor the rings to the lie so aiming won't slide them.
		const bool bNearLie = Hole.IsReferenceStand() && !B.bFlying
			&& FVector::DistSquaredXY(CamPos, BallAt) < FMath::Square(1800.0)
			&& FVector::DistSquaredXY(GrassBall, BallAt) <= FMath::Square(30.0);
		PlaceGrass(bNearLie ? GrassBall : CamPos + FlatFwd * 3800.f);
		if (LieMat && !B.bFlying)
		{
			LieMat->SetVectorParameterValue(TEXT("LieCentre"),FLinearColor(DrawnBall.X,DrawnBall.Y,DrawnBall.Z,1.f));
			LieMat->SetVectorParameterValue(TEXT("LieEye"),FLinearColor(CamPos.X,CamPos.Y,CamPos.Z,1.f));
			LieMat->SetScalarParameterValue(TEXT("LieRadius"),B.BallR);
		}
	}
	else if (!B.bFlying)
	{
		PlaceGrass(BallAt);
	}
}

void AHqWorld::ForwardKeys()
{
	APlayerController* Player = GetWorld()->GetFirstPlayerController();
	if (!Player) return;
	static const TPair<FKey, const TCHAR*> Keys[] = {
		{ EKeys::Escape, TEXT("Escape") }, { EKeys::Left, TEXT("ArrowLeft") }, { EKeys::Right, TEXT("ArrowRight") }, { EKeys::Up, TEXT("ArrowUp") }, { EKeys::Down, TEXT("ArrowDown") },
		{ EKeys::SpaceBar, TEXT(" ") }, { EKeys::Enter, TEXT("Enter") }, { EKeys::One, TEXT("1") }, { EKeys::Two, TEXT("2") }, { EKeys::Three, TEXT("3") }, { EKeys::Four, TEXT("4") },
		{ EKeys::Five, TEXT("5") }, { EKeys::A, TEXT("a") }, { EKeys::D, TEXT("d") }, { EKeys::R, TEXT("r") }, { EKeys::C, TEXT("c") }, { EKeys::M, TEXT("m") }, { EKeys::O, TEXT("o") }, { EKeys::G, TEXT("g") }, { EKeys::V, TEXT("v") },
	};
	for (const TPair<FKey, const TCHAR*>& K : Keys)
	{
		if (Player->WasInputKeyJustPressed(K.Key))
		{
			if (K.Key == EKeys::G) bGreenGrid = !bGreenGrid;
			Send(FString::Printf(TEXT("{\"type\":\"key\",\"key\":\"%s\"}"), K.Value));
		}
	}
	if (Player->WasInputKeyJustPressed(EKeys::Tab) || Player->WasInputKeyJustPressed(EKeys::S))
	{
		bShowScorecard = !bShowScorecard;
	}
	if (Player->WasInputKeyJustPressed(EKeys::LeftMouseButton))
	{
		float Mx = 0.f, My = 0.f;
		if (Player->GetMousePosition(Mx, My))
		{
			FVector2D VSize(1920, 1080);
			if (GEngine && GEngine->GameViewport) GEngine->GameViewport->GetViewportSize(VSize);
			const float U = (float)(VSize.Y / 1080.0);
			if (Mx >= 24.f * U && Mx <= 198.f * U && My >= 22.f * U && My <= 66.f * U)
			{
				RequestMenu();
			}
		}
	}
}

// ---------------------------------------------------------------------------
// Flyover view fade (same rules as src/modes/fantasy/course/flyoverNearHide.ts).
// Only instances whose fade changes are written, and only by scaling in place,
// so a hierarchical tree updates the instance without a rebuild.
// ---------------------------------------------------------------------------

bool AHqWorld::IsFlySetPiece(float X, float Z) const
{
	for (const FVector3f& P : Hole.SetPieces)
	{
		const float Reach = FMath::Max(P.Z, 6.f) + 4.f;
		if (FMath::Square(X - P.X) + FMath::Square(Z - P.Y) <= FMath::Square(Reach)) return true;
	}
	return false;
}

void AHqWorld::CollectFlyoverViewFade()
{
	FlyFade.Reset();
	bFlyFadeCollected = true;
	bFlyFadeOff = FParse::Param(FCommandLine::Get(), TEXT("HqFlyFadeOff"));
	for (UActorComponent* Part : HoleParts)
	{
		if (!Part || Part == Grass) continue;
		if (UInstancedStaticMeshComponent* Ism = Cast<UInstancedStaticMeshComponent>(Part))
		{
			const UStaticMesh* Mesh = Ism->GetStaticMesh();
			if (!Mesh) continue;
			const FBoxSphereBounds MB = Mesh->GetBounds();
			const int32 Count = Ism->GetInstanceCount();
			// grass blades and tiny clutter never cover the view; skip huge counts of small meshes
			if (Count > 4000 && MB.SphereRadius < 80.f) continue;
			for (int32 i = 0; i < Count; i++)
			{
				FTransform Local, World;
				if (!Ism->GetInstanceTransform(i, Local, false) || !Ism->GetInstanceTransform(i, World, true)) continue;
				const FVector Sc = World.GetScale3D().GetAbs();
				const float Scale = (float)FMath::Max3(Sc.X, Sc.Y, Sc.Z);
				FHqFlyFadeRec R;
				R.Ism = Ism;
				R.Index = i;
				R.Orig = Local;
				R.Center = World.TransformPosition(MB.Origin);
				R.Radius = (float)MB.SphereRadius * Scale;
				R.HalfH = (float)MB.BoxExtent.Z * (float)Sc.Z;
				R.GameX = (float)(R.Center.Y / 100.0);
				R.GameZ = (float)(-R.Center.X / 100.0);
				R.bSetPiece = IsFlySetPiece(R.GameX, R.GameZ);
				FlyFade.Add(R);
			}
		}
		else if (UInstancedSkinnedMeshComponent* Skm = Cast<UInstancedSkinnedMeshComponent>(Part))
		{
			const USkinnedAsset* Asset = Skm->GetSkinnedAsset();
			if (!Asset) continue;
			const FBoxSphereBounds MB = Asset->GetBounds();
			const int32 Count = Skm->GetInstanceCount();
			for (int32 i = 0; i < Count; i++)
			{
				FTransform Local, World;
				if (!Skm->GetInstanceTransform(FPrimitiveInstanceId{ i }, Local, false) || !Skm->GetInstanceTransform(FPrimitiveInstanceId{ i }, World, true)) continue;
				const FVector Sc = World.GetScale3D().GetAbs();
				const float Scale = (float)FMath::Max3(Sc.X, Sc.Y, Sc.Z);
				FHqFlyFadeRec R;
				R.Skm = Skm;
				R.Index = i;
				R.Orig = Local;
				R.Center = World.TransformPosition(MB.Origin);
				R.Radius = (float)MB.SphereRadius * Scale;
				R.HalfH = (float)MB.BoxExtent.Z * (float)Sc.Z;
				R.GameX = (float)(R.Center.Y / 100.0);
				R.GameZ = (float)(-R.Center.X / 100.0);
				R.bSetPiece = IsFlySetPiece(R.GameX, R.GameZ);
				FlyFade.Add(R);
			}
		}
	}
	UE_LOG(LogHq, Display, TEXT("[HQ_FLYFADE] collected %d instances hole=%s"), FlyFade.Num(), *Hole.Key);
}

void AHqWorld::ApplyFlyFade(FHqFlyFadeRec& R, float F)
{
	FTransform Xf = R.Orig;
	if (F < 0.999f) Xf.SetScale3D(R.Orig.GetScale3D() * FMath::Max(0.0001f, F));
	if (UInstancedStaticMeshComponent* Ism = R.Ism.Get())
	{
		Ism->UpdateInstanceTransform(R.Index, Xf, false, false, true);
	}
	else if (UInstancedSkinnedMeshComponent* Skm = R.Skm.Get())
	{
		Skm->SetInstanceTransform(FPrimitiveInstanceId{ R.Index }, Xf, false);
	}
	R.Applied = F;
}


void AHqWorld::SetFlyoverPerf(bool bOn)
{
	if (bOn == bFlyPerfOn) return;
	if (FParse::Param(FCommandLine::Get(), TEXT("HqFlyPerfOff")) && bOn) return;
	bFlyPerfOn = bOn;
	struct FFlyPerfValue { const TCHAR* Name; float Flight; };
	auto SetCVar = [this](const TCHAR* Name, float Value)
	{
		if (auto* CVar = IConsoleManager::Get().FindConsoleVariable(Name)) CVar->SetWithCurrentPriority(Value);
	};
	auto ReadCVar = [](const TCHAR* Name) -> float
	{
		if (IConsoleVariable* CVar = IConsoleManager::Get().FindConsoleVariable(Name)) return CVar->GetFloat();
		return -1.f;
	};
	const FFlyPerfValue Values[] = {
		{ TEXT("r.ScreenPercentage"), FMath::Min(85.f, ReadCVar(TEXT("r.ScreenPercentage"))) },
		{ TEXT("r.Shadow.Virtual.ResolutionLodBiasDirectional"), 1.5f },
		{ TEXT("r.Shadow.Virtual.SMRT.RayCountDirectional"), 1.f },
		{ TEXT("r.BloomQuality"), 1.f },
		{ TEXT("r.AmbientOcclusionLevels"), 0.f },
		{ TEXT("r.SSR.Quality"), 0.f },
		{ TEXT("r.VolumetricCloud.ViewRaySampleMaxCount"), 16.f },
		{ TEXT("r.VolumetricCloud.ShadowMap"), 0.f },
	};

	if (bOn)
	{
		FlyCVarSaved.Reset();
		for (const FFlyPerfValue& V : Values)
		{
			if (IConsoleVariable* CVar = IConsoleManager::Get().FindConsoleVariable(V.Name))
			{
				FlyCVarSaved.Add(TPair<FString, FString>(FString(V.Name), CVar->GetString()));
				SetCVar(V.Name, V.Flight);
			}
		}
	}
	else
	{
		bool bMatch = true;
		FString Before, After;
		for (const TPair<FString, FString>& Saved : FlyCVarSaved)
		{
			if (IConsoleVariable* CVar = IConsoleManager::Get().FindConsoleVariable(*Saved.Key))
			{
				CVar->SetWithCurrentPriority(*Saved.Value);
				const FString Now = CVar->GetString();
				Before += FString::Printf(TEXT(" %s=%s"), *Saved.Key, *Saved.Value);
				After += FString::Printf(TEXT(" %s=%s"), *Saved.Key, *Now);
				if (!FMath::IsNearlyEqual(FCString::Atof(*Saved.Value), FCString::Atof(*Now), 0.001f)) bMatch = false;
			}
		}
		UE_LOG(LogHq, Display, TEXT("[HQ_FLYPERF] restore match=%d saved:{%s } actual:{%s }"), bMatch ? 1 : 0, *Before, *After);
		FlyCVarSaved.Reset();
	}
	if (bOn)
	{
		FlyWpoSaved.Reset();
		for (UActorComponent* Part : HoleParts)
		{
			if (UInstancedStaticMeshComponent* Ism = Cast<UInstancedStaticMeshComponent>(Part))
			{
				FlyWpoSaved.Add(TPair<TWeakObjectPtr<UInstancedStaticMeshComponent>, int32>(Ism, Ism->WorldPositionOffsetDisableDistance));
				Ism->WorldPositionOffsetDisableDistance = 2500;
				Ism->MarkRenderStateDirty();
			}
		}
	}
	else
	{
		for (const TPair<TWeakObjectPtr<UInstancedStaticMeshComponent>, int32>& Saved : FlyWpoSaved)
		{
			if (UInstancedStaticMeshComponent* Ism = Saved.Key.Get())
			{
				Ism->WorldPositionOffsetDisableDistance = Saved.Value;
				Ism->MarkRenderStateDirty();
			}
		}
		FlyWpoSaved.Reset();
	}
	UE_LOG(LogHq, Display, TEXT("[HQ_FLYPERF] %s screen=%.0f shadowBias=%.2f smrt=%.0f bloom=%.0f ao=%.0f ssr=%.0f cloudSamples=%.0f cloudShadow=%.0f"),
		bOn ? TEXT("on") : TEXT("off"),
		ReadCVar(TEXT("r.ScreenPercentage")),
		ReadCVar(TEXT("r.Shadow.Virtual.ResolutionLodBiasDirectional")),
		ReadCVar(TEXT("r.Shadow.Virtual.SMRT.RayCountDirectional")),
		ReadCVar(TEXT("r.BloomQuality")),
		ReadCVar(TEXT("r.AmbientOcclusionLevels")),
		ReadCVar(TEXT("r.SSR.Quality")),
		ReadCVar(TEXT("r.VolumetricCloud.ViewRaySampleMaxCount")),
		ReadCVar(TEXT("r.VolumetricCloud.ShadowMap")));
}

void AHqWorld::RestoreFlyoverViewFade()
{
	TSet<UInstancedStaticMeshComponent*> Dirty;
	for (FHqFlyFadeRec& R : FlyFade)
	{
		if (R.Applied < 0.999f) ApplyFlyFade(R, 1.f);
		if (UInstancedStaticMeshComponent* Ism = R.Ism.Get()) Dirty.Add(Ism);
	}
	for (UInstancedStaticMeshComponent* Ism : Dirty) Ism->MarkRenderStateDirty();
	if (FlyFrameMs.Num() > 0)
	{
		TArray<float> Sorted = FlyFrameMs;
		Sorted.Sort();
		const float Median = Sorted[Sorted.Num() / 2];
		const float P95 = Sorted[FMath::Clamp(FMath::FloorToInt(Sorted.Num() * 0.95f), 0, Sorted.Num() - 1)];
		int32 Worst = 0;
		for (int32 i = 1; i < FlyFrameMs.Num(); i++) if (FlyFrameMs[i] > FlyFrameMs[Worst]) Worst = i;
		const float T0 = FlyFrameAt.Num() ? FlyFrameAt[0] : 0.f;
		UE_LOG(LogHq, Display, TEXT("[HQ_FLYSTAT] hide=%s frames=%d medianMs=%.2f p95Ms=%.2f longestMs=%.2f longestAtS=%.2f spanS=%.2f"),
			bFlyFadeOff ? TEXT("off") : TEXT("on"), FlyFrameMs.Num(), Median, P95, FlyFrameMs[Worst], FlyFrameAt.IsValidIndex(Worst) ? FlyFrameAt[Worst] - T0 : 0.f, FlyFrameAt.Num() ? FlyFrameAt.Last() - T0 : 0.f);
	}
	FlyFrameMs.Reset();
	FlyFrameAt.Reset();
	FlyFade.Reset();
	bFlyFadeCollected = false;
	FlyFadeLongestMs = 0.f;
	FlyFadeFrames = 0;
}

void AHqWorld::UpdateFlyoverViewFade(float DeltaSeconds)
{
	if (!bFlyoverActive)
	{
		if (bFlyFadeCollected) RestoreFlyoverViewFade();
		SetFlyoverPerf(false);
		return;
	}
	if (!Camera || !Camera->GetCameraComponent()) return;
	if (!bFlyFadeCollected) CollectFlyoverViewFade();
	SetFlyoverPerf(true);
	FlyFadeFrames++;
	FlyFadeLongestMs = FMath::Max(FlyFadeLongestMs, DeltaSeconds * 1000.f);
	if (bFlyFadeOff) return;

	const FVector Cam = Camera->GetActorLocation();
	const FRotator Rot = Camera->GetActorRotation();
	const FRotationMatrix Basis(Rot);
	const FVector Fwd = Basis.GetUnitAxis(EAxis::X);
	const FVector Right = Basis.GetUnitAxis(EAxis::Y);
	const FVector Up = Basis.GetUnitAxis(EAxis::Z);
	FVector2D Size(1920, 1080);
	if (GEngine && GEngine->GameViewport) GEngine->GameViewport->GetViewportSize(Size);
	const float Asp = Size.Y > 0 ? (float)(Size.X / Size.Y) : 16.f / 9.f;
	const float VFov = Frames.Num() ? Frames.Last().Fov : 50.f;
	const float Tv = FMath::Tan(FMath::DegreesToRadians(VFov * 0.5f));
	const float Step = FMath::Clamp(DeltaSeconds / 0.3f, 0.f, 1.f);

	const FVector Pin = Hq::ToUnreal(Hole.Pin.X, Hole.Pin.Y + 1.5f, Hole.Pin.Z);
	const FVector Sight = Pin - Cam;
	const float Zs = (float)FVector::DotProduct(Sight, Fwd);
	const float Sx = Zs > 0.5f ? (float)FVector::DotProduct(Sight, Right) / (Zs * Tv * Asp) : 0.f;
	const float Sy = Zs > 0.5f ? (float)FVector::DotProduct(Sight, Up) / (Zs * Tv) : 0.f;

	const float Gx = Hole.Pin.X, Gz = Hole.Pin.Z;
	const float Dx = Gx - Hole.Tee.X, Dz = Gz - Hole.Tee.Z;
	const float Dl = FMath::Max(1.f, FMath::Sqrt(Dx * Dx + Dz * Dz));

	auto Cover = [&](const FVector& C, float R, float Hy) -> float
	{
		const FVector V = C - Cam;
		const float Z = (float)FVector::DotProduct(V, Fwd);
		if (Z <= 50.f) return V.Size() < (R + Hy) ? 1.f : 0.f;
		const float Hw = R / (Z * Tv * Asp);
		const float Hh = Hy / (Z * Tv);
		const float Cx = (float)FVector::DotProduct(V, Right) / (Z * Tv * Asp);
		const float Cy = (float)FVector::DotProduct(V, Up) / (Z * Tv);
		const float X0 = FMath::Max(-1.f, Cx - Hw), X1 = FMath::Min(1.f, Cx + Hw);
		const float Y0 = FMath::Max(-1.f, Cy - Hh), Y1 = FMath::Min(1.f, Cy + Hh);
		if (X1 <= X0 || Y1 <= Y0) return 0.f;
		return ((X1 - X0) * (Y1 - Y0)) / 4.f;
	};

	TSet<UInstancedStaticMeshComponent*> Dirty;
	for (FHqFlyFadeRec& R : FlyFade)
	{
		const float Cov = Cover(R.Center, R.Radius, R.HalfH > 1.f ? R.HalfH : R.Radius);
		const bool bBehind = ((R.GameX - Gx) * Dx + (R.GameZ - Gz) * Dz) / Dl > 0.f;
		bool bInWay = false;
		if (!R.bKeep)
		{
			if (Cov > 0.25f) bInWay = true;
			else if (Cov > (R.bSetPiece ? 0.04f : 0.08f) && !bBehind && Zs > 0.5f)
			{
				const FVector V = R.Center - Cam;
				const float Zc = (float)FVector::DotProduct(V, Fwd);
				if (Zc > 50.f && Zc < Zs)
				{
					const float Hw = R.Radius / (Zc * Tv * Asp);
					const float Hh = (R.HalfH > 1.f ? R.HalfH : R.Radius) / (Zc * Tv);
					const float Cx = (float)FVector::DotProduct(V, Right) / (Zc * Tv * Asp);
					const float Cy = (float)FVector::DotProduct(V, Up) / (Zc * Tv);
					const float Gap = FMath::Sqrt(FMath::Square(FMath::Max(0.f, FMath::Abs(Sx - Cx) - Hw)) + FMath::Square(FMath::Max(0.f, FMath::Abs(Sy - Cy) - Hh)));
					bInWay = Gap <= (R.bSetPiece ? 0.26f : 0.f);
				}
			}
		}
		R.F = bInWay ? FMath::Max(0.f, R.F - Step) : FMath::Min(1.f, R.F + Step);
		if (!FMath::IsNearlyEqual(R.F, R.Applied, 0.001f) || (R.F >= 0.999f && R.Applied < 0.999f) || (R.F <= 0.001f && R.Applied > 0.001f))
		{
			ApplyFlyFade(R, R.F >= 0.999f ? 1.f : R.F);
			if (UInstancedStaticMeshComponent* Ism = R.Ism.Get()) Dirty.Add(Ism);
		}
	}
	FlyDirtyLast = Dirty.Num();
	FlyScaledLast = 0;
	for (const FHqFlyFadeRec& R : FlyFade) if (R.Applied < 0.999f) FlyScaledLast++;
	for (UInstancedStaticMeshComponent* Ism : Dirty) Ism->MarkRenderStateDirty();
}
