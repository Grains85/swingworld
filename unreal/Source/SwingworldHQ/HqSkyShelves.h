#pragma once

// Derive the entire underside from the playable height grid. A distance
// transform gives each shelf a different keel without a second layout.
struct FHqSkyShelves
{
	int32 Width = 0, Depth = 0;
	TArray<int32> Steps;
	// Shared lower vertices across tile boundaries. Keep a separate normal
	// at the lip so the horizontal rock bed doesn't shade the cliff face.
	struct FCorner { int32 Bed, Lip, Foot, Sod; float TopCm; };
	TArray<FCorner> Corners;
	TArray<FVector> P, N;
	TArray<FVector2D> UV;
	TArray<int32> Tri, Turf;
    TArray<FIntPoint> Rim;
    TArray<int32> CliffAnchors;

	bool Land(int32 X, int32 Z) const
	{
		return X>=0 && Z>=0 && X<Width && Z<Depth && Steps[X+Width*Z]>0;
	}

	template<class Sample>
	void Init(int32 W, int32 D, Sample Height,bool bNatural=false)
	{
		Width=W; Depth=D;
		Steps.SetNumZeroed(W*D);
		if (bNatural) Corners.Init(FCorner{-1,-1,-1,-1,0.f},W*D);
		for (int32 J=1; J<D-1; ++J)
		for (int32 I=1; I<W-1; ++I)
		{
			const int32 K=J*W+I;
			if (Height(I,J)>=48 && Height(I+1,J)>=48 && Height(I,J+1)>=48 && Height(I+1,J+1)>=48)
				Steps[K]=1+FMath::Min(Steps[K-1],Steps[K-W]);
		}
		for (int32 J=D-2; J>0; --J)
		for (int32 I=W-2; I>0; --I)
		{
			const int32 K=J*W+I;
			Steps[K]=FMath::Min(Steps[K],1+FMath::Min(Steps[K+1],Steps[K+W]));
		}
	}

    // One relaxation step along the two incident shore edges. Both
    // adjacent tiles and the cliff receive this exact same render vertex.
    // The logical height grid and collision samples stay unchanged.
    static constexpr double RimInset=.235;
    FVector RoundRim(FVector V,int32 I,int32 J,float StepX,float StepZ) const
    {
        const int NW=Land(I-1,J-1), NE=Land(I,J-1), SW=Land(I-1,J), SE=Land(I,J);
        // Straight edges and diagonal point contacts stay fixed.
        if ((NW+NE+SW+SE)%2==0) return V;
        const int East=(NE!=SE)-(NW!=SW);
        const int South=(SW!=SE)-(NW!=NE);
        V.Y+=East*FMath::Min(35.,100.*StepX*RimInset);
        V.X-=South*FMath::Min(35.,100.*StepZ*RimInset);
        return V;
    }

	FVector Base(FVector V, int32 I, int32 J) const
	{
		const int32 K=J*Width+I;
		const double D=FMath::Min(FMath::Min(Steps[K],Steps[K-1]),FMath::Min(Steps[K-Width],Steps[K-Width-1]));
		const double Folds=FMath::Sin(I*.31+J*.18)+FMath::Cos(J*.38-I*.15);
		V.Z-=100.*(6.2+.65*D+Folds*(1.45+.045*D));
		return V;
	}

	void Face(FVector A, FVector B, FVector C)
	{
		const int32 K=P.Num();
		const FVector Normal=FVector::CrossProduct(C-A,B-A).GetSafeNormal();
		P.Append({A,B,C});
		N.Append({Normal,Normal,Normal});
		Tri.Append({K,K+1,K+2});
		for (const FVector& V : {A,B,C})
			UV.Add(FVector2D(V.X+.45*V.Z,V.Y+.51*V.Z)*.002);
	}

	void NaturalCell(int32 I,int32 J,FVector A,FVector B,FVector C,FVector D)
	{
		const FVector East=B-A, South=C-A;
		auto Vertex=[this](FVector V)
		{
			const int32 Id=P.Num();
			P.Add(V);
			N.Add(FVector::ZeroVector);
			UV.Add(FVector2D(V.X+.45*V.Z,V.Y+.51*V.Z)*.002);
			return Id;
		};
		auto Corner=[&](int32 X,int32 Z,FVector V) -> FCorner&
		{
			FCorner& Out=Corners[X+Z*Width];
			if (Out.Bed>=0) return Out;
			Out.TopCm=V.Z;
			// Pull the lower contour towards neighbouring land.
			const int32 NW=Land(X-1,Z-1), NE=Land(X,Z-1), SW=Land(X-1,Z), SE=Land(X,Z);
			const int32 Count=NW+NE+SW+SE;
			FVector Low=Base(V,X,Z);
			if (Count<4)
			{
				const double Pull=.39/Count;
				Low.X+=South.X*(SW+SE-NW-NE)*Pull;
				Low.Y+=East.Y*(NE+SE-NW-SW)*Pull;
				Out.Lip=Vertex(V);
				Out.Foot=Vertex(Low);
                Out.Sod=Vertex(V-FVector(0,0,105.+34.*FMath::Sin(.48*X+.32*Z)));
			}
			Out.Bed=Vertex(Low);
			return Out;
		};
		auto Triangle=[this](int32 U,int32 V,int32 W)
		{

			Tri.Append({U,V,W});
		};
		const FCorner& E=Corner(I,J,A);
		const FCorner& F=Corner(I+1,J,B);
		const FCorner& G=Corner(I,J+1,C);
		const FCorner& H=Corner(I+1,J+1,D);
		Triangle(E.Bed,F.Bed,G.Bed); Triangle(F.Bed,H.Bed,G.Bed);
		auto Wall=[&](const FCorner& U,const FCorner& V)
		{
			Rim.Emplace(U.Lip,V.Lip);
            Turf.Append({V.Lip,U.Lip,U.Sod,V.Lip,U.Sod,V.Sod});
            Tri.Append({V.Sod,U.Sod,U.Foot,V.Sod,U.Foot,V.Foot});
		};
		if (!Land(I-1,J)) Wall(E,G);
		if (!Land(I+1,J)) Wall(H,F);
		if (!Land(I,J-1)) Wall(F,E);
		if (!Land(I,J+1)) Wall(G,H);
	}

    // Include all four vertices of every rendered cell touching the
    // rotated scan's bounding box. Their minimum bounds both triangles.
    double LowestSurface(const FBox& Bounds, double MinX, double MinZ, double StepX, double StepZ) const
    {
        // Include cells whose relaxed rim now enters the scan bounds.
        const FBox Box=Bounds.ExpandBy(35.);
        const int32 X0=FMath::Max(0,FMath::FloorToInt((Box.Min.Y*.01-MinX)/StepX));
        const int32 X1=FMath::Min(Width-1,FMath::CeilToInt((Box.Max.Y*.01-MinX)/StepX));
        const int32 Z0=FMath::Max(0,FMath::FloorToInt((-Box.Max.X*.01-MinZ)/StepZ));
        const int32 Z1=FMath::Min(Depth-1,FMath::CeilToInt((-Box.Min.X*.01-MinZ)/StepZ));
        double Low=DBL_MAX;
        for (int32 J=Z0; J<=Z1; ++J)
            for (int32 I=X0; I<=X1; ++I)
            {
                const FCorner& C=Corners[I+Width*J];
                if (C.Bed>=0) Low=FMath::Min(Low,double(C.TopCm));
            }
        return Low;
    }

    void ShadeCliff(bool bAutumn)
    {
        // UV0 carries depth below the rim and the season. Match both
        // duplicates of the lower edge so moss crosses the seam.
        for (auto& V : UV) V=FVector2D(12.,bAutumn ? 1. : 0.);
        for (const FCorner& C : Corners)
        {
            if (C.Lip<0) continue;
            const double Top=P[C.Lip].Z;
            UV[C.Lip].X=0.;
            UV[C.Sod].X=(Top-P[C.Sod].Z)*.01;
            UV[C.Foot].X=UV[C.Bed].X=(Top-P[C.Foot].Z)*.01;
        }
        Tri.Append(Turf);
        Turf.Reset();
    }

    void Finish()
    {
        if (Rim.IsEmpty()) return;
        // The contour follows grid edges. Relax its two lower rings along the
        // actual coastline, preserving the shared top edge.
        // Each rim corner stores Lip, Foot, Sod, Bed consecutively.
        TArray<FVector> Sum;
        TArray<int32> Count;
        Count.Init(0,P.Num());
        for (const FIntPoint& E : Rim) { ++Count[E.X]; ++Count[E.Y]; }
        for (int32 Pass=0;Pass<5;++Pass)
        {
            Sum.Init(FVector::ZeroVector,P.Num());
            for (const FIntPoint& E : Rim)
                for (int32 L=1;L<=2;++L) {
                    Sum[E.X+L]+=P[E.Y+L];
                    Sum[E.Y+L]+=P[E.X+L];
                }
            for (int32 I=0;I<Count.Num();++I) if (Count[I]==2)
            {
                for (int32 L=1;L<=2;++L)
                    P[I+L]=P[I+L]*.5+Sum[I+L]*.25;
                P[I+3]=P[I+1];
            }
        }
        N.Init(FVector::ZeroVector,P.Num());
        for (const auto* Faces : {&Tri,&Turf})
            for (int32 I=0;I<Faces->Num();I+=3)
            {
                const int32 A=(*Faces)[I], B=(*Faces)[I+1], C=(*Faces)[I+2];
                const FVector Area=FVector::CrossProduct(P[C]-P[A],P[B]-P[A]);
                N[A]+=Area; N[B]+=Area; N[C]+=Area;
            }
        TSet<FIntPoint> Filled;
        for (int32 I=0;I<P.Num();++I)
        {
            N[I]=N[I].GetSafeNormal();
            if (N[I].IsNearlyZero()) N[I]=FVector(0,0,-1);
            UV[I]=FVector2D(P[I].X+.45*P[I].Z,P[I].Y+.51*P[I].Z)*.002;
            if (Count[I]!=2) continue;
            const FIntPoint Key(FMath::FloorToInt(P[I].X/960.),FMath::FloorToInt(P[I].Y/960.));
            if (Filled.Contains(Key)) continue;
            Filled.Add(Key);
            CliffAnchors.Add(I);
        }
    }

	void Cell(int32 I,int32 J,FVector A,FVector B,FVector C,FVector D)
	{
		if (!Corners.IsEmpty()) return NaturalCell(I,J,A,B,C,D);
		const FVector E=Base(A,I,J), F=Base(B,I+1,J), G=Base(C,I,J+1), H=Base(D,I+1,J+1);
		Face(E,F,G); Face(F,H,G);
		auto Wall=[this](FVector U,FVector V,FVector L,FVector R)
		{
			Face(V,U,L); Face(V,L,R);
		};
		if (!Land(I-1,J)) Wall(A,C,E,G);
		if (!Land(I+1,J)) Wall(D,B,H,F);
		if (!Land(I,J-1)) Wall(B,A,F,E);
		if (!Land(I,J+1)) Wall(C,D,G,H);
	}
};
