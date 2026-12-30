#include "CoreMinimal.h"
#if WITH_EDITOR
#include "Camera/CameraActor.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/VolumetricCloudComponent.h"
#include "Engine/Engine.h"
#include "Engine/PostProcessVolume.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/HUD.h"
#include "GameFramework/PlayerStart.h"
#include "GameFramework/PlayerController.h"
#include "Materials/MaterialInterface.h"
#include "Misc/App.h"
#include "UnrealClient.h"
#include "ShaderCompiler.h"

namespace RidgeLab
{
template<class T> T* Add(AActor* Parent)
{
	auto* C = NewObject<T>(Parent);
	C->SetMobility(EComponentMobility::Movable);
	Parent->AddInstanceComponent(C);
	return C;
}

void Illuminate(UDirectionalLightComponent* Sun, bool Side)
{
	const double A = 1.386219806, E = FMath::DegreesToRadians(Side ? 23. : 48.);
	Sun->SetWorldRotation((-FVector(cos(A)*cos(E),sin(A)*cos(E),sin(E))).Rotation());
	Sun->SetIntensity(Side ? 18.f : 15.4f);
}
}

void StartRidgeLab(UWorld* W)
{
	using namespace RidgeLab;
	FString Dir;
	if (!FParse::Value(FCommandLine::Get(),TEXT("LabDir="),Dir)) return;
	const bool Sample = FParse::Param(FCommandLine::Get(),TEXT("LabSample"));
	const bool Probe = FParse::Param(FCommandLine::Get(),TEXT("LabProbe"));
	FVector Eye(9169.282401,2309.830770,851.973989);
	FRotator View = (FVector(14369.64024,3348.02568,120.) - Eye).Rotation();
	if (Sample)
	{
		if (TActorIterator<APlayerStart> It{W}; It)
		{
			Eye=It->GetActorLocation()+FVector(0,0,95);
			View=It->GetActorRotation();
		}
		FParse::Value(FCommandLine::Get(),TEXT("LabX="),Eye.X);
		FParse::Value(FCommandLine::Get(),TEXT("LabY="),Eye.Y);
		FParse::Value(FCommandLine::Get(),TEXT("LabZ="),Eye.Z);
		FParse::Value(FCommandLine::Get(),TEXT("LabYaw="),View.Yaw);
		FParse::Value(FCommandLine::Get(),TEXT("LabPitch="),View.Pitch);
	}
	for (TActorIterator<AActor> It(W); It; ++It)
	{
		if (auto* PP=Cast<APostProcessVolume>(*It)) PP->bEnabled=false;
		for (UActorComponent* C : It->GetComponents())
			if (C && (C->IsA<ULightComponentBase>() || C->IsA<USkyAtmosphereComponent>() ||
				C->IsA<UVolumetricCloudComponent>() || C->IsA<UExponentialHeightFogComponent>()))
				CastChecked<USceneComponent>(C)->SetVisibility(false);
	}
	auto* Rig=W->SpawnActor<AActor>();
	auto* Sun=Add<UDirectionalLightComponent>(Rig);
	Sun->bAtmosphereSunLight=true;
	Sun->bUseTemperature=true;
	Sun->Temperature=5900;
	Sun->LightSourceAngle=1.2f;
	Sun->ContactShadowLength=.08f;
	Sun->DynamicShadowDistanceMovableLight=32000;
	Sun->SetCastShadows(true);
	Illuminate(Sun,false);
	Sun->RegisterComponent();
	auto* Air=Add<USkyAtmosphereComponent>(Rig);
	Air->AerialPespectiveViewDistanceScale=.6f;
	Air->RegisterComponent();
	auto* Cloud=Add<UVolumetricCloudComponent>(Rig);
	Cloud->SetLayerBottomAltitude(2.6f);
	Cloud->SetLayerHeight(5.4f);
	Cloud->SetMaterial(LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/EngineSky/VolumetricClouds/m_SimpleVolumetricCloud_Inst.m_SimpleVolumetricCloud_Inst")));
	Cloud->RegisterComponent();
	auto* Sky=Add<USkyLightComponent>(Rig);
	Sky->SetIntensity(1.12f);
	Sky->bLowerHemisphereIsBlack=true;
	Sky->RegisterComponent();
	auto* Cam=W->SpawnActor<ACameraActor>(Eye,View);
	auto* Lens=Cam->GetCameraComponent();
	Lens->SetConstraintAspectRatio(false);
	Lens->bOverrideAspectRatioAxisConstraint=true;
	Lens->SetAspectRatioAxisConstraint(AspectRatio_MaintainXFOV);
	Lens->SetFieldOfView(FMath::RadiansToDegrees(2.*atan(tan(FMath::DegreesToRadians(28.))*16./9.)));
	auto& P=Lens->PostProcessSettings;
#define LAB_SETTING(Name,Value) P.bOverride_##Name=true; P.Name=Value
	LAB_SETTING(AutoExposureMethod,EAutoExposureMethod::AEM_Histogram);
	LAB_SETTING(AutoExposureMinBrightness,.34f);
	LAB_SETTING(AutoExposureMaxBrightness,.34f);
	LAB_SETTING(AutoExposureBias,.08f);
	LAB_SETTING(ColorContrast,FVector4(1.08,1.08,1.08,1));
	LAB_SETTING(ColorGain,FVector4(1.01,1.01,1,1));
	LAB_SETTING(FilmSlope,.9f);
	LAB_SETTING(FilmToe,.34f);
	LAB_SETTING(DynamicGlobalIlluminationMethod,EDynamicGlobalIlluminationMethod::Lumen);
	LAB_SETTING(ReflectionMethod,EReflectionMethod::Lumen);
#undef LAB_SETTING
	auto* PC=W->GetFirstPlayerController();
	PC->bAutoManageActiveCameraTarget=false;
	PC->SetViewTarget(Cam);
	if (PC->GetHUD()) PC->GetHUD()->bShowHUD=false;
	UE_LOG(LogTemp,Display,TEXT("RIDGE %s %s %.4f"),*Eye.ToString(),*View.ToString(),Lens->FieldOfView);
	FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateLambda(
		[World=TWeakObjectPtr<UWorld>(W),Sun,Sky,Dir,Probe,Phase=0,Start=FPlatformTime::Seconds(),Measure=0.,Frames=0,Focus=0,Pending=false](float) mutable
	{
		if (!World.IsValid()) return false;
		const double Now=FPlatformTime::Seconds();
		if (Pending)
		{
			if (FScreenshotRequest::IsScreenshotRequested()) return true;
			++Phase;
			if (Phase>=(Probe?5:2))
			{
				FPlatformMisc::RequestExit(false);
				return false;
			}
			if (Phase==1) { Illuminate(Sun,true); Sky->RecaptureSky(); }
			if (Phase==2) GEngine->Exec(World.Get(),TEXT("r.Lumen.DiffuseIndirect.Allow 0"));
			if (Phase==3)
			{
				GEngine->Exec(World.Get(),TEXT("r.Lumen.DiffuseIndirect.Allow 1"));
				GEngine->Exec(World.Get(),TEXT("r.Lumen.ScreenProbeGather.ScreenTraces 0"));
			}
			if (Phase==4) GEngine->Exec(World.Get(),TEXT("ShowFlag.VisualizeMeshDistanceFields 1"));
			Start=Now; Measure=0.; Frames=Focus=0; Pending=false;
		}
		if (GShaderCompilingManager && GShaderCompilingManager->IsCompiling())
		{ Start=Now; Measure=0.; Frames=Focus=0; return true; }
		if (Now-Start<(Phase<2?16.:6.)) return true;
		if (Measure==0.) { Measure=Now; return true; }
		++Frames;
		if (FApp::HasFocus()) ++Focus;
		if (Now-Measure<5.) return true;
		const TCHAR* Names[]={TEXT("high"),TEXT("side"),TEXT("off"),TEXT("traced"),TEXT("distance")};
		UE_LOG(LogTemp,Display,TEXT("RIDGE %s fps %.3f frames %d focused %d seconds %.4f"),Names[Phase],Frames/(Now-Measure),Frames,Focus,Now-Measure);
		FScreenshotRequest::RequestScreenshot(Dir/(FString(Names[Phase])+TEXT(".png")),false,false);
		Pending=true;
		return true;
	}));
}
#endif
