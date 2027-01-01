#include "HqWorld.h"
#include "Async/Async.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "ProceduralMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "StaticMeshResources.h"

// Rasterize horizontal faces into columns on first contact. The palette
// comes from the actual tree, including its material section and atlas UV.
struct FHqColumnLayer
{
	double Z;
	int Sample;
	bool Top;
};
struct FHqTreeSwatch
{
	FProcMeshVertex Vertex;
	int Section;
};

// Keep the original lattice and section mapping after damage. Re-sampling
// a cut mesh would turn its cut faces into bark and could fill old holes.
struct FHqTreeVolume
{
	TArray<int> Cells, Skin;
	TArray<FHqTreeSwatch> Palette;
	TBitArray<> Removed;
	FVector Origin;
	int W=0,H=0,D=0;
	double Step=0;

	bool Init(const TArray<FProcMeshSection>& Src,double Unit);
	bool Bore(TArray<FProcMeshSection>& Out,const FVector& Centre,const FVector& Axis,
		double Unit,int Grain,bool Wood);
};

bool FHqTreeVolume::Init(const TArray<FProcMeshSection>& Src,double Unit)
{
	FBox Bounds(ForceInit);
	for (const auto& S:Src) for (const auto& V:S.ProcVertexBuffer) Bounds+=V.Position;
	if (!Bounds.IsValid) return false;
	Step=FMath::Max(22.*Unit,Bounds.GetSize().GetMax()/68.);
	Origin=Bounds.Min+FVector(Step*.5);
	const auto Size=Bounds.GetSize()/Step;
	W=FMath::CeilToInt(Size.X); H=FMath::CeilToInt(Size.Y); D=FMath::CeilToInt(Size.Z);
	if (W<1 || H<1 || D<1) return false;
	const int Plane=W*H;
	TArray<TArray<FHqColumnLayer>> Columns;
	Columns.SetNum(Plane);
	// Remember exposed side colours separately. A birch trunk may sit
	// underneath leaves in the same column and must retain its white bark.
	Skin.Init(-1,Plane*D);
	for (int S=0;S<Src.Num();S++)
	{
		const auto& Idx=Src[S].ProcIndexBuffer;
		const auto& V=Src[S].ProcVertexBuffer;
		for (int I=0;I+2<Idx.Num();I+=3)
		{
			const auto& A=V[Idx[I]];
			const auto& B=V[Idx[I+1]];
			const auto& C=V[Idx[I+2]];
			const FVector U=B.Position-A.Position, R=C.Position-A.Position;
			const double Det=U.X*R.Y-U.Y*R.X;

			auto Sample=A;
			Sample.UV0=(A.UV0+B.UV0+C.UV0)/3.;
			const int P=Palette.Add({Sample,S});
			const auto Lo=(A.Position.ComponentMin(B.Position).ComponentMin(C.Position)-Origin)/Step;
			const auto Hi=(A.Position.ComponentMax(B.Position).ComponentMax(C.Position)-Origin)/Step;
			if (FMath::Abs(A.Normal.Z)<.65)
			{
				const bool AlongX=FMath::Abs(A.Normal.X)>FMath::Abs(A.Normal.Y);
				const int Horiz=AlongX ? 1 : 0, Depth=AlongX ? 0 : 1;
				const double Cross=U[Horiz]*R.Z-U.Z*R[Horiz];
				if (FMath::Abs(Cross)<1.e-7) continue;
				for (int Z=FMath::Max(0,FMath::CeilToInt(Lo.Z));Z<D && Z<=Hi.Z;++Z)
					for (int T=FMath::Max(0,FMath::CeilToInt(Lo[Horiz]));T<(AlongX ? H : W) && T<=Hi[Horiz];++T)
					{
						const double Dt=Origin[Horiz]+T*Step-A.Position[Horiz],Dz=Origin.Z+Z*Step-A.Position.Z;
						const double J=(Dt*R.Z-Dz*R[Horiz])/Cross,K=(Dz*U[Horiz]-Dt*U.Z)/Cross;
						if (J<0 || K<0 || J+K>1) continue;
						const double At=A.Position[Depth]+J*U[Depth]+K*R[Depth];
						const int IAxis=FMath::RoundToInt((At-Origin[Depth])/Step-.45*A.Normal[Depth]);
						if (IAxis<0 || IAxis>=(AlongX ? W : H)) continue;
						const int Q=Z*Plane+(AlongX ? T*W+IAxis : IAxis*W+T);
						Skin[Q]=P;
					}
				continue;
			}
			if (FMath::Abs(Det)<1.e-7) continue;
			for (int Y=FMath::Max(0,FMath::CeilToInt(Lo.Y));Y<H && Y<=Hi.Y;++Y)
				for (int X=FMath::Max(0,FMath::CeilToInt(Lo.X));X<W && X<=Hi.X;++X)
				{
					const double Dx=Origin.X+X*Step-A.Position.X,Dy=Origin.Y+Y*Step-A.Position.Y;
					const double J=(Dx*R.Y-Dy*R.X)/Det,K=(Dy*U.X-Dx*U.Y)/Det;
					if (J<0 || K<0 || J+K>1) continue;
					Columns[Y*W+X].Add({A.Position.Z+J*U.Z+K*R.Z,P,A.Normal.Z>0});
				}
		}
	}
	Cells.Init(-1,Plane*D);
	for (int Q=0;Q<Plane;++Q)
	{
		auto& Layers=Columns[Q];
		Layers.Sort([](const FHqColumnLayer& A,const FHqColumnLayer& B){return A.Z<B.Z;});
		int Base=-1;
		for (const auto& F:Layers)
		{
			if (!F.Top) { Base=F.Sample; continue; }
			if (Base<0) continue;
			const double Bottom=Palette[Base].Vertex.Position.Z;
			for (int Z=FMath::Max(0,FMath::CeilToInt((Bottom-Origin.Z)/Step));Z<D && Origin.Z+Z*Step<=F.Z;++Z)
				Cells[Q+Z*Plane]=F.Sample;
			Base=-1;
		}
	}
	for (int Q=0;Q<Cells.Num();Q++) if (Skin[Q]>=0) Cells[Q]=Skin[Q];
	// Keep only swatches referenced by this tree after rasterization.
	TArray<int> Map;
	Map.Init(-1,Palette.Num());
	TArray<FHqTreeSwatch> Used;
	for (auto* Grid : {&Cells,&Skin})
		for (int& Id : *Grid) if (Id>=0)
		{
			if (Map[Id]<0) Map[Id]=Used.Add(Palette[Id]);
			Id=Map[Id];
		}
	Palette=MoveTemp(Used);
	Removed.Init(false,Plane*D);
	return !Palette.IsEmpty();
}

bool FHqTreeVolume::Bore(TArray<FProcMeshSection>& Out,const FVector& Centre,const FVector& Axis,
	double Unit,int Grain,bool Wood)
{
	const int Plane=W*H;
	auto Pos=[&](int Q){return Origin+FVector(Q%W,Q/W%H,Q/Plane)*Step;};
	const int Offset[]={1,-1,W,-W,Plane,-Plane};
	auto Neighbor=[&](int Q,int Face)
	{
		if ((Face==0 && Q%W==W-1) || (Face==1 && Q%W==0) ||
			(Face==2 && Q/W%H==H-1) || (Face==3 && Q/W%H==0)) return -1;
		const int R=Q+Offset[Face];
		return Cells.IsValidIndex(R) ? R : -1;
	};
	// Stamp on a plane perpendicular to the shot so a glancing strike
	// opens the same continuous tunnel as a centre strike.
	const FVector Side=FVector::UpVector.Cross(Axis).GetSafeNormal(1.e-8,FVector::RightVector);
	const FVector Rise=Axis.Cross(Side);
	const double Block=FMath::Max(1.5*Step,30.*Unit);
	bool HadVolume=false;
	for (int Q=0;Q<Cells.Num();Q++) if (Cells[Q]>=0)
	{
		HadVolume=true;
		const auto R=Pos(Q)-Centre;
		const double Across=R.Dot(Side)/Block, Height=R.Dot(Rise)/Block;
		const int X=FMath::FloorToInt(Across*.5+.5), Z=FMath::FloorToInt(Height*.5+.5);
		const bool Trunk=FMath::Abs(Across)<3. &&
			Height < (Across>0 ? 3.5 : 2.5) && Height > (Across< -1. ? -3.5 : -2.5);
		const bool Crown=FMath::Abs(X)<=2 && FMath::Abs(Z)<=2 &&
			!(X==-2 && Z>0) && !(X>0 && Z==-2);
		if (Wood ? Trunk : Crown) { Removed[Q]=true; Cells[Q]=-1; }
	}
	// Strip disconnected crumbs, preserving both the stump and canopy.
	TBitArray<> Seen(false,Cells.Num());
	TArray<int> Island;
	for (int Q=0;Q<Cells.Num();Q++) if (Cells[Q]>=0 && !Seen[Q])
	{
		Island.Reset(); Island.Add(Q); Seen[Q]=true;
		for (int I=0;I<Island.Num();I++) for (int F=0;F<6;F++)
		{
			const int R=Neighbor(Island[I],F);
			if (R>=0 && Cells[R]>=0 && !Seen[R]) {Island.Add(R); Seen[R]=true;}
		}
		if (Island.Num()<5) for (int R:Island) Cells[R]=-1;
	}

	const FVector Directions[]={FVector::ForwardVector,FVector::RightVector,FVector::UpVector};

	for (int Q=0;Q<Cells.Num();Q++) if (Cells[Q]>=0)
	{
		int Pick=Cells[Q];
		if (Skin[Q]<0)
		{
			for (int F=0;F<4;F++)
			{
				const int R=Neighbor(Q,F);
				if (R>=0 && Skin[R]>=0) {Pick=Skin[R]; break;}
			}
		}
		const auto& Swatch=Palette[Pick];

		for (int F=0;F<6;F++)
		{
			const int Other=Neighbor(Q,F);
			if (Other>=0 && Cells[Other]>=0) continue;
			const FVector N=Directions[F/2]*(F%2 ? -1. : 1.);
			const FVector U=Directions[(F/2+1)%3];
			const FVector R=N.Cross(U);
			const FVector Mid=Pos(Q)+N*(Step*.5);
			// Use a complete band of timber at eye level, even when
			// only the first layer of the original bark was sampled.
			const int Above=Neighbor(Q,4), Below=Neighbor(Q,5);
			auto CutAt=[&](int Id){return Id>=0 && Removed[Id];};
			const bool Lip=F<4 && Grain>=0 && Q/Plane<D*.43 &&
				(CutAt(Above) || CutAt(Below) ||
				(Above>=0 && Cells[Above]>=0 && CutAt(Neighbor(Above,4))) ||
				(Below>=0 && Cells[Below]>=0 && CutAt(Neighbor(Below,5))));
			const bool Inside=Grain>=0 && Other>=0 && Removed[Other];
			// A crown cut exposes only the central branch, not scattered
			// bright wood in every leaf cluster. Shade recessed leaf faces.
			const bool Branch=F>=4 && FMath::Abs(Q%W-W/2)<=2 && FMath::Abs(Q/W%H-H/2)<=2;
			const bool End=Lip || (Inside && (Q/Plane < D*.43 || Branch));
			const bool Rim=Lip && !(CutAt(Above)||CutAt(Below));
			// A torn leaf has a bright edge beside a recessed, darker tunnel.
			// Follow the permanent cut mask so a later hit preserves it.
			const bool LeafEdge=Grain>=0 && !End && !Inside && Q/Plane>=D*.43 &&
				(CutAt(Above) || CutAt(Below) || CutAt(Neighbor(Q,(F/2==0)?2:0)) ||
				 CutAt(Neighbor(Q,(F/2==0)?3:1)));
			auto& S=Out[(End || LeafEdge) ? Grain : Swatch.Section];
			const uint32 Start=S.ProcVertexBuffer.Num();
			for (int J=0;J<4;++J)
			{
				auto V=Swatch.Vertex;
				V.Position=Mid+(U*(J<2 ? -1. : 1.)+R*((J==1||J==2) ? 1. : -1.))*(Step*.5);
				if (LeafEdge)
					V.Color=((Q%W+Q/W%H+Q/Plane)/2)%3 ? FColor(146,223,40,138) : FColor(221,246,89,138);
				else if (End)
				{
					const bool Edge=Rim && ((Q%W+Q/W%H)/3)%3==0;
					V.Color=Edge ? FColor(156,68,16,138) : Rim ? FColor(245,125,23,138) : FColor(255,218,122,138);
				}
				else if (Inside)
				{
					const double Shade=F>=4 ? .62 : .78;
					V.Color=FColor(V.Color.R*Shade,V.Color.G*Shade,V.Color.B*Shade,V.Color.A);
				}
				V.Normal=N;
				V.Tangent=FProcMeshTangent(U,false);
				S.ProcVertexBuffer.Add(V);
				S.SectionLocalBox+=V.Position;
			}
			S.ProcIndexBuffer.Append({Start,Start+1,Start+2,Start,Start+2,Start+3});

		}
	}
	return HadVolume;
}

namespace
{
// Use a resident CPU-readable LOD. The local editor retains source buffers.
// Never dereference stripped buffers in a cooked build.
const FStaticMeshLODResources* ReadableLOD(const UStaticMesh* Mesh)
{
	if (!Mesh || !Mesh->GetRenderData()) return nullptr;
	if (FPlatformProperties::RequiresCookedData() && !Mesh->bAllowCPUAccess) return nullptr;
	for (const auto& L:Mesh->GetRenderData()->LODResources)
		if (L.GetNumVertices() && L.IndexBuffer.GetNumIndices() && L.VertexBuffers.PositionVertexBuffer.GetVertexData())
			return &L;
	return nullptr;
}

void CopySection(const FStaticMeshLODResources& L,int S,const FTransform& X,FProcMeshSection& Out)
{
	const auto& Sec=L.Sections[S];
	if (!Sec.NumTriangles) return;
	const auto& VB=L.VertexBuffers.StaticMeshVertexBuffer;
	const auto Index=L.IndexBuffer.GetArrayView();
	Out.ProcVertexBuffer.Reserve(Sec.MaxVertexIndex-Sec.MinVertexIndex+1);
	Out.ProcIndexBuffer.Reserve(Sec.NumTriangles*3);
	for (uint32 I=Sec.MinVertexIndex;I<=Sec.MaxVertexIndex;++I)
	{
		auto& V=Out.ProcVertexBuffer.AddDefaulted_GetRef();
		V.Position=X.TransformPosition(FVector(L.VertexBuffers.PositionVertexBuffer.VertexPosition(I)));
		V.Normal=X.TransformVectorNoScale(FVector(VB.VertexTangentZ(I)));
		V.Tangent=FProcMeshTangent(X.TransformVectorNoScale(FVector(VB.VertexTangentX(I))),false);
		if (VB.GetNumTexCoords()) V.UV0=FVector2D(VB.GetVertexUV(I,0));
		if (VB.GetNumTexCoords()>1) V.UV1=FVector2D(VB.GetVertexUV(I,1));
		if (L.VertexBuffers.ColorVertexBuffer.GetNumVertices()>I) V.Color=L.VertexBuffers.ColorVertexBuffer.VertexColor(I);
	}
	for (uint32 I=0;I<Sec.NumTriangles*3;++I)
		Out.ProcIndexBuffer.Add(Index[Sec.FirstIndex+I]-Sec.MinVertexIndex);
}
}

void AHqWorld::TrackTrees(UHierarchicalInstancedStaticMeshComponent* Forest,const TArray<FTransform>& Instances)
{
	if (Instances.IsEmpty()) return;
	const FBox Local=Forest->GetStaticMesh()->GetBoundingBox();
	for (int I=0;I<Instances.Num();++I)
	{
		const FBox Bounds=Local.TransformBy(Instances[I]);
		BreakableTrees.Add({Forest,I,Bounds,Instances[I],{}});
	}
}

// Pick a clear side view for the deterministic offline capture harness.
void AHqWorld::ProbeTree() const
{
	double Best=0;
	FVector Root;
	double H=0;
	for (const auto& Tree:BreakableTrees)
	{
		auto P=Tree.Original.GetLocation();
		if (auto* Proc=Tree.Cut.Get())
		{
			// Procedural meshes may have a shared origin far from the trunk.
			FVector Sum=FVector::ZeroVector;
			int Count=0;
			for (const auto& Vertex:Proc->GetProcMeshSection(0)->ProcVertexBuffer)
			{
				const FVector Q=Tree.Original.TransformPosition(Vertex.Position);
				if (Q.Z<Tree.Bounds.Min.Z+2.) { Sum+=Q; ++Count; }
			}
			if (Count) P=Sum/Count;
		}
		P.Z=Tree.Bounds.Min.Z;
		const double Height=Tree.Bounds.GetSize().Z;
		if (Height<650 || Height>1680 || FVector::Dist2D(P,FVector(-Hole.Tee.Z*100.,Hole.Tee.X*100.,0))>17000) continue;
		double Score=3000;
		for (const auto& Other:BreakableTrees)
		{
			if (&Tree==&Other) continue;
			const auto Pos=Other.Bounds.GetCenter();
			const auto Nearest=FMath::ClosestPointOnSegment(Pos,P+FVector(-1550,300,0),P+FVector(800,0,0));
			Score=FMath::Min(Score,FVector::Dist2D(Pos,Nearest)-Other.Bounds.GetExtent().X);
			if (Score<=Best) break;
		}
		if (Score>Best) {Best=Score;Root=P;H=Height;}
	}
	if (Best>0)
		UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] probe=%.4f,%.4f,%.4f,%.4f"),Root.Y*.01,Root.Z*.01,-Root.X*.01,H*.01);
}

// One speculative volume per world. Only copied vertex data crosses threads.
// The normal hit test remains authoritative even if preparation misses.
struct FHqTreePrep
{
	int32 Index = INDEX_NONE;
	TFuture<TSharedPtr<FHqTreeVolume>> Result;
};

void AHqWorld::CutTrees(const FVector& From,const FVector& To,bool Motion)
{
	const FVector Delta=To-From;
	const double Length=Delta.Size();
	if (Length<.1 || Length>4000. || Delta.ContainsNaN()) return;
	const FVector Axis=Delta/Length;
	const FBox Sweep=FBox(From.ComponentMin(To),From.ComponentMax(To)).ExpandBy(3.);
	const FVector Ahead=To+Axis*1000.;
	const FBox Path=FBox(From.ComponentMin(Ahead),From.ComponentMax(Ahead));
	int32 Candidate=INDEX_NONE;
	double Nearest=DBL_MAX;
	for (int32 Index=0;Index<BreakableTrees.Num();++Index)
	{
		auto& Tree=BreakableTrees[Index];
		if (!Tree.Volume && Tree.Bounds.Intersect(Path) && FMath::LineBoxIntersection(Tree.Bounds,From,Ahead,Ahead-From))
		{
			const double Dist=Tree.Bounds.ComputeSquaredDistanceToPoint(From);
			if (Dist<Nearest) { Candidate=Index; Nearest=Dist; }
		}
		if (!Tree.Bounds.Intersect(Sweep)) continue;
		auto* Forest=Tree.Forest.Get();

		auto* Cut=Tree.Cut.Get();
		const auto* L=Forest ? ReadableLOD(Forest->GetStaticMesh()) : nullptr;
		if (!L && !Cut) continue;
		const FVector A=Tree.Original.InverseTransformPosition(From);
		const FVector B=Tree.Original.InverseTransformPosition(To);
		FVector Hit,Normal;
		bool Found=false;
		if (Cut)
		{
			for (int S=0;S<Cut->GetNumSections() && !Found;++S)
			{
				const auto* Sec=Cut->GetProcMeshSection(S);
				const auto& Idx=Sec->ProcIndexBuffer;
				const auto& V=Sec->ProcVertexBuffer;
				for (int I=0;I+2<Idx.Num();I+=3)
					if (FMath::SegmentTriangleIntersection(A,B,V[Idx[I]].Position,V[Idx[I+1]].Position,V[Idx[I+2]].Position,Hit,Normal))
					{ Hit=Tree.Original.TransformPosition(Hit); Found=true; break; }
			}
		}
		else
		{
			const auto Idx=L->IndexBuffer.GetArrayView();
			auto V=[&](int I){return FVector(L->VertexBuffers.PositionVertexBuffer.VertexPosition(Idx[I]));};
			for (int I=0;I+2<Idx.Num();I+=3)
				if (FMath::SegmentTriangleIntersection(A,B,V(I),V(I+1),V(I+2),Hit,Normal))
				{ Hit=Tree.Original.TransformPosition(Hit); Found=true; break; }
		}
		if (!Found) continue;
		const bool Fresh=!Cut;
		if (Fresh)
		{
			Cut=NewObject<UProceduralMeshComponent>(this);
			Cut->SetupAttachment(RootComponent);
			Cut->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Cut->SetCanEverAffectNavigation(false);
			Cut->SetCastShadow(Forest->CastShadow);
		}
		const int Count=Fresh ? L->Sections.Num() : Cut->GetNumSections();
		const bool Wood=Hit.Z<Tree.Bounds.Min.Z+Tree.Bounds.GetSize().Z*.42;
		const bool FirstVolume=!Tree.Volume;
		const int Grain=CutWoodMaterial ? (FirstVolume ? Count : Count-1) : INDEX_NONE;
		if (FirstVolume)
		{
			if (TreePrep && TreePrep->Index==Index && TreePrep->Result.IsReady())
			{
				Tree.Volume=TreePrep->Result.Get();
				TreePrep.Reset();
			}
			if (!Tree.Volume)
			{
				TArray<FProcMeshSection> Raw;
				Raw.SetNum(Count);
				for (int S=0;S<Count;++S)
				{
					if (Fresh) CopySection(*L,S,FTransform::Identity,Raw[S]);
					else Raw[S]=*Cut->GetProcMeshSection(S);
				}
				Tree.Volume=MakeShared<FHqTreeVolume>();
				if (!Tree.Volume->Init(Raw,1./Tree.Original.GetScale3D().GetMax())) Tree.Volume.Reset();
			}
			if (!Tree.Volume)
			{
				Tree.Volume.Reset();
				if (Fresh) Cut->DestroyComponent();
				continue;
			}
		}
		TArray<FProcMeshSection> Out;
		Out.SetNum(FMath::Max(Count,Grain+1));
		if (!Tree.Volume->Bore(Out,Tree.Original.InverseTransformPosition(Hit),Tree.Original.InverseTransformVectorNoScale(Axis),
			1./Tree.Original.GetScale3D().GetMax(),Grain,Wood))
		{
			if (FirstVolume) Tree.Volume.Reset();
			if (Fresh) Cut->DestroyComponent();
			continue;
		}
		for (int S=0;S<Count;++S)
		{
			Cut->SetProcMeshSection(S,Out[S]);
			if (Fresh) Cut->SetMaterial(S,Forest->GetMaterial(L->Sections[S].MaterialIndex));
		}
		if (Grain==Count)
		{
			Cut->SetProcMeshSection(Grain,Out[Grain]);
			Cut->SetMaterial(Grain,CutWoodMaterial);
		}
		if (Fresh)
		{
			FTransform Hidden=Tree.Original;
			Hidden.SetScale3D(FVector::ZeroVector);
			if (auto* Batch=Cast<UInstancedStaticMeshComponent>(Forest))
			{
				if (!Batch->UpdateInstanceTransform(Tree.Index,Hidden,true,true,true)) { Tree.Volume.Reset(); Cut->DestroyComponent(); continue; }
			}
			else Forest->SetVisibility(false);
			Cut->SetWorldTransform(Tree.Original);
			Cut->RegisterComponent();
			HoleParts.Add(Cut);
			Tree.Cut=Cut;
		}
		if (Motion) Burst(-(++TreeBursts),Hit,Wood ? TEXT("trunk") : TEXT("branch"),48.f,Axis);
		UE_LOG(LogTemp,Display,TEXT("[HQ_STAND] tree-cut fresh=%d z=%.2f"),int(Fresh),Hit.Z*.01);
	}
	if (Candidate==INDEX_NONE || BreakableTrees[Candidate].Volume ||
		(TreePrep && (TreePrep->Index==Candidate || !TreePrep->Result.IsReady()))) return;
	const auto& Next=BreakableTrees[Candidate];
	const auto* Forest=Next.Forest.Get();
	const auto* Lod=Forest ? ReadableLOD(Forest->GetStaticMesh()) : nullptr;
	auto* Proc=Next.Cut.Get();
	if (!Proc && !Lod) return;
	TArray<FProcMeshSection> Raw;
	Raw.SetNum(Proc ? Proc->GetNumSections() : Lod->Sections.Num());
	for (int S=0;S<Raw.Num();++S)
	{
		if (Proc) Raw[S]=*Proc->GetProcMeshSection(S);
		else CopySection(*Lod,S,FTransform::Identity,Raw[S]);
	}
	TreePrep=MakeShared<FHqTreePrep>();
	TreePrep->Index=Candidate;
	const double Unit=1./Next.Original.GetScale3D().GetMax();
	TreePrep->Result=Async(EAsyncExecution::ThreadPool,[Data=MoveTemp(Raw),Unit]()
	{
		TSharedPtr<FHqTreeVolume> Volume=MakeShared<FHqTreeVolume>();
		if (!Volume->Init(Data,Unit)) Volume.Reset();
		return Volume;
	});
}
