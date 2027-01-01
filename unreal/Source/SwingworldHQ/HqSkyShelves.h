#pragma once

// Derive the entire underside from the playable height grid. A distance
// transform gives each shelf a different keel without a second layout.
struct FHqSkyShelves
{
	int32 Width = 0, Depth = 0;
	TArray<int32> Steps;
	TArray<FVector> P, N;
	TArray<FVector2D> UV;
	TArray<int32> Tri;

	bool Land(int32 X, int32 Z) const
	{
		return X>=0 && Z>=0 && X<Width && Z<Depth && Steps[X+Width*Z]>0;
	}

	template<class Sample>
	void Init(int32 W, int32 D, Sample Height)
	{
		Width=W; Depth=D;
		Steps.SetNumZeroed(W*D);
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

	FVector Base(FVector V, int32 I, int32 J) const
	{
		const int32 K=J*Width+I;
		const double D=FMath::Min(FMath::Min(Steps[K],Steps[K-1]),FMath::Min(Steps[K-Width],Steps[K-Width-1]));
		const double Folds=FMath::Sin(I*.31+J*.18)+FMath::Cos(J*.38-I*.15);
		V.Z-=100.*(5.+.68*D+Folds*(1.1+.05*D));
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

	void Cell(int32 I,int32 J,FVector A,FVector B,FVector C,FVector D)
	{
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
