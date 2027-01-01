#include "HqWorld.h"
#include "ProceduralMeshComponent.h"

// Split only the visible stretch beyond the tee. The top vertices, normals
// and texture coordinates are copied from the live course, never resampled.
namespace
{
	struct FSlice
	{
		FProcMeshSection Top;
		TMap<int32,int32> Indices;
		TSet<FIntPoint> Rim;

		int32 Copy(const FProcMeshSection& Source, int32 I)
		{
			if (const auto* Known = Indices.Find(I)) return *Known;
			const auto& V = Source.ProcVertexBuffer[I];
			Top.SectionLocalBox += V.Position;
			const int32 Out = Top.ProcVertexBuffer.Add(V);
			Indices.Add(I,Out);
			return Out;
		}

		void Triangle(const FProcMeshSection& Source, int32 T, bool Moving)
		{
			int32 V[3];
			for (int K=0;K<3;++K)
			{
				V[K] = Copy(Source,Source.ProcIndexBuffer[T+K]);
				Top.ProcIndexBuffer.Add(V[K]);
			}
			if (Moving) for (int K=0;K<3;++K)
			{
				const int32 A=V[K], B=V[(K+1)%3];
				if (!Rim.Remove(FIntPoint(B,A))) Rim.Add(FIntPoint(A,B));
			}
		}

		FProcMeshSection Walls() const
		{
			// Close each slab on the underside with reversed winding.
			const FVector Down(0,0,-290);
			FProcMeshSection Result;
			for (auto V : Top.ProcVertexBuffer)
			{
				V.Position+=Down;
				V.Normal=-V.Normal;
				Result.SectionLocalBox+=V.Position;
				Result.ProcVertexBuffer.Add(V);
			}
			Result.ProcIndexBuffer=Top.ProcIndexBuffer;
			for (int32 I=0;I<Result.ProcIndexBuffer.Num();I+=3)
				Swap(Result.ProcIndexBuffer[I],Result.ProcIndexBuffer[I+1]);
			for (auto Edge : Rim)
			{
				const FVector A=Top.ProcVertexBuffer[Edge.X].Position;
				const FVector B=Top.ProcVertexBuffer[Edge.Y].Position;
				const FVector N=FVector::CrossProduct(Down,B-A).GetSafeNormal();
				const uint32 Start=Result.ProcVertexBuffer.Num();
				for (FVector P : {A,B,A+Down,B+Down})
				{
					auto& V=Result.ProcVertexBuffer.AddDefaulted_GetRef();
					V.Position=P;
					V.Normal=N;
					V.Tangent=FProcMeshTangent((B-A).GetSafeNormal(),false);
					Result.SectionLocalBox+=P;
				}
				Result.ProcIndexBuffer.Append({Start,Start+1,Start+2,Start+1,Start+3,Start+2});
			}
			return Result;
		}
	};
}

void AHqWorld::BeginArrival(const FHqFrame& First)
{
	bArrivalPlayed=true;
	if (!Ground || Ground->GetNumSections()<2) return;
	const FVector Dir=(First.Look-First.Cam).GetSafeNormal2D();
	if (Dir.IsNearlyZero()) return;
	const FVector Right(-Dir.Y,Dir.X,0);
	UMaterialInterface* Earth=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/SW/M_DarkTimber.M_DarkTimber"));
	// The last section is the outer apron. Keep the deck and the ball fixed.
	for (int Id=0;Id<Ground->GetNumSections()-1;++Id)
	{
		const auto* Source=Ground->GetProcMeshSection(Id);
		if (!Source || !Source->bSectionVisible || Source->SectionLocalBox.ComputeSquaredDistanceToPoint(First.Ball)>FMath::Square(15500.)) continue;
		TMap<FIntPoint,FSlice> Parts;
		const FIntPoint Fixed(MAX_int32,MAX_int32);
		for (int T=0;T+2<Source->ProcIndexBuffer.Num();T+=3)
		{
			FVector Mid=FVector::ZeroVector;
			for (int K=0;K<3;++K) Mid+=Source->ProcVertexBuffer[Source->ProcIndexBuffer[T+K]].Position;
			Mid/=3.;
			const FVector Delta=Mid-First.Ball;
			const double Along=Dir.Dot(Delta), Across=Right.Dot(Delta);
			const bool Moving=Along>950 && Along<13800 && FMath::Abs(Across)<900+Along*.35 && Mid.Z>Hole.WaterLevel*100.+5;
			const FIntPoint Key=Moving ? FIntPoint(FMath::FloorToInt(Mid.X/1150.),FMath::FloorToInt(Mid.Y/1150.)) : Fixed;
			Parts.FindOrAdd(Key).Triangle(*Source,T,Moving);
		}
		if (Parts.Num()==1 && Parts.Contains(Fixed)) continue;
		ArrivalSections.Add(Id);
		Ground->SetMeshSectionVisible(Id,false);
		for (auto& Pair : Parts)
		{
			auto* Mesh=NewObject<UProceduralMeshComponent>(this);
			Mesh->SetupAttachment(RootComponent);
			Mesh->SetMobility(EComponentMobility::Movable);
			Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Mesh->SetCanEverAffectNavigation(false);
			Mesh->SetCastShadow(false);
			Mesh->SetProcMeshSection(0,Pair.Value.Top);
			Mesh->SetMaterial(0,Ground->GetMaterial(Id));
			double Delay=0, Height=0;
			if (Pair.Key!=Fixed)
			{
				Mesh->SetProcMeshSection(1,Pair.Value.Walls());
				Mesh->SetMaterial(1,Earth ? Earth : Ground->GetMaterial(Id));
				// Shared tile centres keep seams together across terrain sections.
				const FVector Centre((Pair.Key.X+.5)*1150.,(Pair.Key.Y+.5)*1150.,0);
				const double D=Dir.Dot(Centre-First.Ball);
				const double Phase=(GetTypeHash(Pair.Key)%997)/997.;
				Delay=.12+2.55*FMath::Clamp(D/13800.,0.,1.)+.78*Phase;
				Height=1200.+D*.57+300.*Phase;
				Mesh->SetRelativeLocation(FVector(0,0,Height));
			}
			Mesh->RegisterComponent();
			ArrivalTiles.Add({Mesh,Delay,Height});
		}
	}
	ArrivalStarted=FPlatformTime::Seconds();
	UE_LOG(LogTemp,Display,TEXT("[HQ_BLOCK_ARRIVAL] pieces=%d"),ArrivalTiles.Num());
}

void AHqWorld::UpdateArrival(double Now)
{
	const double Age=Now-ArrivalStarted;
	if (Age>=4.65) { EndArrival(); return; }
	for (const auto& Tile: ArrivalTiles)
	{
		if (Tile.Height==0 || !Tile.Mesh.IsValid() || Age<Tile.Delay) continue;
		const double T=(Age-Tile.Delay)/.90;
		// Accelerate with gravity and rebound once by a few centimetres.
		const double Bounce=FMath::Clamp((T-1.)/.27,0.,1.);
		const double Z=T<1. ? Tile.Height*(1.-T*T) : 48.*Bounce*(1.-Bounce);
		Tile.Mesh->SetRelativeLocation(FVector(0,0,Z));
	}
}

void AHqWorld::EndArrival()
{
	if (!ArrivalTiles.IsEmpty()) UE_LOG(LogTemp,Display,TEXT("[HQ_BLOCK_ARRIVAL] restored after %.3fs"), FPlatformTime::Seconds()-ArrivalStarted);
	if (Ground) for (int Id:ArrivalSections) Ground->SetMeshSectionVisible(Id,true);
	for (auto& Tile:ArrivalTiles) if (auto* Mesh=Tile.Mesh.Get()) Mesh->DestroyComponent();
	ArrivalTiles.Reset();
	ArrivalSections.Reset();
}
