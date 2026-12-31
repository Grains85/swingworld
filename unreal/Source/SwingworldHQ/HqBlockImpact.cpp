#include "HqWorld.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Engine/StaticMesh.h"

// Two colours per hit. Reuse two banks so successive hits can overlap.
void AHqWorld::InitChips()
{
	// Reuse the voxel shader already used by the scenery. No synchronous
	// material load or new dynamic instance on the first trunk impact.
	CutWoodMaterial=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/SW/M_VoxelBlock.M_VoxelBlock"));
	auto* Cube=LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Cube.Cube"));
	auto* Paint=LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
	if (!Cube || !Paint) return;
	for (auto& Cloud : Chips)
	{
		auto* Mesh=NewObject<UInstancedStaticMeshComponent>(this);
		Mesh->SetupAttachment(RootComponent);
		Mesh->SetMobility(EComponentMobility::Movable);
		Mesh->SetStaticMesh(Cube);
		Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Mesh->SetCanEverAffectNavigation(false);
		Mesh->SetCastShadow(false);
		Mesh->SetMaterial(0,UMaterialInstanceDynamic::Create(Paint,this));
		Mesh->SetVisibility(false);
		for (int I=0;I<16;++I) Mesh->AddInstance(FTransform::Identity);
		Mesh->RegisterComponent();
		HoleParts.Add(Mesh);
		Cloud.Mesh=Mesh;
	}
}

void AHqWorld::Burst(int32 Id,const FVector& At,const FString& Kind,float Speed)
{
	if ((Id>=0 && Id<=LastBurst) || At.ContainsNaN() || !FMath::IsFinite(Speed)) return;
	if (Id>=0) LastBurst=Id;
	const bool bSplash=Kind==TEXT("water");
	uint32 Dark=0x37853B, Light=0xAEDD45;
	if (Kind==TEXT("trunk")) { Dark=0x884325; Light=0xFFC368; }
	else if (Kind==TEXT("feature")) { Dark=0xF04D35; Light=0xFFDE44; }
	else if (Kind==TEXT("sand")) { Dark=0xD69554; Light=0xFFE6A2; }
	else if (bSplash) { Dark=0x199CD9; Light=0x91FFFF; }
	else if (Kind==TEXT("turf")) Dark=0x815831;
	const double Now=FPlatformTime::Seconds();
	for (int J=0;J<2;++J)
	{
		auto& Cloud=Chips[(FMath::Abs(Id)%2)*2+J];
		auto* Mesh=Cloud.Mesh.Get();
		if (!Mesh) return;
		const uint32 RGB=J ? Light : Dark;
		if (auto* Mat=Cast<UMaterialInstanceDynamic>(Mesh->GetMaterial(0)))
			Mat->SetVectorParameterValue(TEXT("Color"),FLinearColor::FromSRGBColor(FColor(RGB>>16,(RGB>>8)&255,RGB&255)));
		Cloud.Start=Now;
		Cloud.Origin=At;
		Cloud.Floor=bSplash ? At.Z : Hole.HeightAt(At.Y*.01,-At.X*.01)*100.;
		Cloud.Power=FMath::Clamp(.62+Speed*.012,.7,1.35);
	}
	UE_LOG(LogTemp,Display,TEXT("[HQ_BLOCK_BURST] id=%d kind=%s"),Id,*Kind);
}

void AHqWorld::UpdateChips(double Now)
{
	for (int K=0;K<4;++K)
	{
		auto& Cloud=Chips[K];
		if (Cloud.Start<0) continue;
		auto* Mesh=Cloud.Mesh.Get();
		if (!Mesh) continue;
		const double T=FMath::Max(0.,Now-Cloud.Start);
		if (T>=1.12)
		{
			Mesh->SetVisibility(false);
			Cloud.Start=-1.;
			continue;
		}
		const double Fade=1.-FMath::SmoothStep(.67,1.12,T);
		for (int I=0;I<16;++I)
		{
			const int N=2*I+(K%2);
			const double Angle=N*2.39996+K*.13;
			const double R=(290.+(N*157)%650)*Cloud.Power*T;
			const double Size=(.16+.062*(N%5))*Cloud.Power*Fade;
			double Z=Cloud.Origin.Z+(280.+(N*103)%580)*Cloud.Power*T-490.*T*T;
			if (Z<Cloud.Floor) Z=Cloud.Floor+.22*(Cloud.Floor-Z);
			const FVector P(Cloud.Origin.X+R*FMath::Cos(Angle),Cloud.Origin.Y+R*FMath::Sin(Angle),Z);
			const FRotator Spin(T*(240+N*8),Angle*57.+T*355.,T*(N%2 ? 520. : -370.));
			Mesh->UpdateInstanceTransform(I,FTransform(Spin,P,FVector(Size)),true,I==15,true);
		}
		if (!Mesh->IsVisible()) Mesh->SetVisibility(true);
	}
}
