#include "HqWorld.h"
#include "ProceduralMeshComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Engine/StaticMesh.h"

// Keep the ball legible against bright turf without enabling breakable trees in Cartoon.
void AHqWorld::InitBallEdge()
{
	auto* Paint=LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
	if (!Paint) return;
	auto* Edge=AddShape(TEXT("Sphere"),TEXT("M_GolfBall"),FVector(0,0,-100000),FVector(.01));
	Edge->SetMobility(EComponentMobility::Movable);
	Edge->SetCastShadow(false);
	HoleParts.Add(Edge);
	auto* Ink=UMaterialInstanceDynamic::Create(Paint,this);
	Ink->SetVectorParameterValue(TEXT("Color"),FLinearColor(.006,.018,.065));
	Edge->SetMaterial(0,Ink);
	BallEdge=Edge;
}

// Two colours per hit. Reuse two banks so successive hits can overlap.
void AHqWorld::InitChips()
{
	// Reuse the voxel shader already used by the scenery. No synchronous
	// material load or new dynamic instance on the first trunk impact.
	CutWoodMaterial=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/SW/M_VoxelBlock.M_VoxelBlock"));
	// The first hit switches from instancing to procedural sections. Register
	// the same material/vertex factory pairs during loading so the first
	// visible cut does not wait on the default grey shader.
	TSet<UMaterialInterface*> Surfaces;
	TSet<UStaticMeshComponent*> Seen;
	if (CutWoodMaterial) Surfaces.Add(CutWoodMaterial.Get());
	for (const auto& Tree:BreakableTrees)
	{
		auto* Source=Tree.Forest.Get();
		if (!Source || Seen.Contains(Source)) continue;
		Seen.Add(Source);
		for (int I=0;I<Source->GetNumMaterials();++I)
			if (auto* Surface=Source->GetMaterial(I)) Surfaces.Add(Surface);
	}
	if (!Surfaces.IsEmpty())
	{
		auto* Primer=NewObject<UProceduralMeshComponent>(this);
		Primer->SetupAttachment(RootComponent);
		Primer->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Primer->SetCanEverAffectNavigation(false);
		Primer->SetRelativeLocation(FVector(0,0,-100000));
		FProcMeshSection Face;
		Face.ProcVertexBuffer.SetNum(3);
		Face.ProcVertexBuffer[1].Position=FVector(1,0,0);
		Face.ProcVertexBuffer[2].Position=FVector(0,1,0);
		Face.ProcIndexBuffer={0,1,2};
		Face.SectionLocalBox=FBox(FVector::ZeroVector,FVector(1,1,0));
		int Slot=0;
		for (auto* Surface:Surfaces)
		{
			Primer->SetProcMeshSection(Slot,Face);
			Primer->SetMaterial(Slot++,Surface);
		}
		Primer->RegisterComponent();
		HoleParts.Add(Primer);
	}
	auto* Cube=LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Cube.Cube"));
	auto* Paint=LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
	if (!Cube || !Paint) return;
	for (auto& TrailDot : Streak)
	{
		auto* Dot=AddShape(TEXT("Sphere"),TEXT("M_GolfBall"),FVector(0,0,-100000),FVector(.01));
		Dot->SetMobility(EComponentMobility::Movable);
		Dot->SetCastShadow(false);
		HoleParts.Add(Dot);
		TrailDot=Dot;
	}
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

void AHqWorld::Burst(int32 Id,const FVector& At,const FString& Kind,float Speed,FVector Flight)
{
	if ((Id>=0 && Id<=LastBurst) || At.ContainsNaN() || !FMath::IsFinite(Speed)) return;
	if (Id>=0) LastBurst=Id;
	const bool bSplash=Kind==TEXT("water");
	uint32 Dark=0x37853B, Light=0xAEDD45;
	if (Kind==TEXT("trunk")) { Dark=0xA45323; Light=0xFFDE68; }
	else if (Kind==TEXT("branch")) { Dark=0x69BE27; Light=0xEEFF42; }
	else if (Kind==TEXT("feature")) { Dark=0xF04D35; Light=0xFFDE44; }
	else if (Kind==TEXT("sand")) { Dark=0xD69554; Light=0xFFE6A2; }
	else if (bSplash) { Dark=0x199CD9; Light=0x91FFFF; }
	else if (Kind==TEXT("turf")) Dark=0x815831;
	const double Now=FPlatformTime::Seconds();
	if (!Flight.IsNearlyZero() && (Kind==TEXT("trunk") || Kind==TEXT("branch")))
	{
		TreeHitPosition=At;
		TreeHitTime=Now;
	}
	for (int J=0;J<2;++J)
	{
		auto& Cloud=Chips[(FMath::Abs(Id)%2)*2+J];
		auto* Mesh=Cloud.Mesh.Get();
		if (!Mesh) return;
		const uint32 RGB=J ? Light : Dark;
		if (auto* Mat=Cast<UMaterialInstanceDynamic>(Mesh->GetMaterial(0)))
			Mat->SetVectorParameterValue(TEXT("Color"),FLinearColor::FromSRGBColor(FColor(RGB>>16,(RGB>>8)&255,RGB&255)));
		Cloud.Fan=Flight.IsNearlyZero() ? FVector::ZeroVector :
			FVector::UpVector.Cross(Flight).GetSafeNormal(1.e-8,FVector::RightVector);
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
		const bool Tree=!Cloud.Fan.IsNearlyZero();
		if (T>=(Tree ? .75 : 1.12))
		{
			Mesh->SetVisibility(false);
			Cloud.Start=-1.;
			continue;
		}
		const double Fade=1.-FMath::SmoothStep(.67,1.12,T);
		for (int I=0;I<16;++I)
		{
			const int N=2*I+(K%2);
			if (Tree)
			{
				// Four heavy blocks, twelve chips and sixteen fast splinters.
				// Opposed fans clear the line of flight without camera shake.
				const double Delay=N<16 ? 0. : .012+.005*(N%5);
				const double Age=FMath::Max(0.,T-Delay);
				const double Span=N<4 ? .74 : N<16 ? .61 : .49;
				const double Kt=FMath::Min(1.,Age/Span);
				const double Size=(N<4 ? .87 : N<16 ? .56 : .31)*FMath::SmoothStep(0.,.025,Age)
					*(1.-FMath::SmoothStep(.62,1.,Kt));
				const double Reach=(N<4 ? 470. : N<16 ? 590. : 690.)*(.74+.05*(N%7));
				// Fragments originate on the torn rim, outside the clear bore.
				const double Travel=155.+Reach*Kt*(1.55-.55*Kt);
				const double Lift=(N%4<2 ? 1. : -1.)*(.18+.09*(N%6));
				// Kick fragments back off the entry face as well as through the breach.
				const FVector Forward=Cloud.Fan.Cross(FVector::UpVector);
				const double Depth=(N%5==0 ? .43 : N<16 ? -.91 : -1.12)*(.6+.11*((N*7)%9));
				const FVector P=Cloud.Origin+Forward*(Depth*Travel*Cloud.Power)+Cloud.Fan*(((N+I)%2 ? 1. : -1.)*Travel)
					+FVector::UpVector*(Travel*Lift+145.*Age-490.*Age*Age);
				const FRotator Turn(Kt*(120.+(N%4)*30.),N*41.,Kt*(N%2 ? 175. : -140.));
				Mesh->UpdateInstanceTransform(I,FTransform(Turn,P,N<16 ? FVector(Size) : FVector(1.65,.63,.63)*Size),true,I==15,true);
				continue;
			}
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
