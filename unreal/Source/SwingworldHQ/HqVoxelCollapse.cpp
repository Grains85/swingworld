#include "HqVoxelCollapse.h"

void FHqVoxelCollapse::Build(const TArray<FHqCollapseBlock>& Blocks, const FVector& BlastPoint, const TArray<FHqCollapseKeepBox>& Keep,
	float PlinthTop, const FBox& PlinthFootprint, float GroundY, int32 Seed)
{
	Cubes.Reset();
	bBuilt = true;
	VolumeBefore = 0.0;
	VolumeAfter = 0.0;
	FRandomStream Rng(Seed);

	for (const FHqCollapseBlock& B : Blocks) VolumeBefore += (double)B.S.X * B.S.Y * B.S.Z;

	auto Split = [&](float CellSize, TArray<FHqCollapseCube>& Out)
	{
		Out.Reset();
		for (const FHqCollapseBlock& B : Blocks)
		{
			const int32 NX = FMath::Max(1, FMath::RoundToInt(B.S.X / CellSize));
			const int32 NY = FMath::Max(1, FMath::RoundToInt(B.S.Y / CellSize));
			const int32 NZ = FMath::Max(1, FMath::RoundToInt(B.S.Z / CellSize));
			const FVector CS(B.S.X / NX, B.S.Y / NY, B.S.Z / NZ);
			const FVector Min = B.C - B.S * 0.5f;
			for (int32 IX = 0; IX < NX; IX++)
				for (int32 IY = 0; IY < NY; IY++)
					for (int32 IZ = 0; IZ < NZ; IZ++)
					{
						FHqCollapseCube C;
						C.Start = Min + FVector((IX + 0.5f) * CS.X, (IY + 0.5f) * CS.Y, (IZ + 0.5f) * CS.Z);
						C.Size = CS;
						C.Mat = B.Mat;
						Out.Add(C);
					}
		}
	};
	Cell = 0.9f;
	Split(Cell, Cubes);
	if (Cubes.Num() > 6000) { Cell = 1.0f; Split(Cell, Cubes); }
	if (Cubes.Num() > 6000) { Cell = 1.1f; Split(Cell, Cubes); }
	if (Cubes.Num() > 6000) { Cell = 1.25f; Split(Cell, Cubes); }

	// Keep standing: plinth and the keep boxes; a kept cube must be connected to the ground
	// through other kept cubes (checked column by column below).
	for (FHqCollapseCube& C : Cubes)
	{
		const float Bottom = C.Start.Z * 0.f + C.Start.Y - C.Size.Y * 0.5f;
		if (Bottom <= PlinthTop + 0.05f) { C.bKeep = true; continue; }
		for (const FHqCollapseKeepBox& K : Keep)
		{
			if (C.Start.X < K.Min.X || C.Start.X > K.Max.X || C.Start.Z < K.Min.Z || C.Start.Z > K.Max.Z) continue;
			float Top = K.Max.Y;
			if (K.bRaggedTop)
			{
				// stepped ragged top: per 1 m column, vary the top by up to ~0.8 m
				const int32 H = FMath::FloorToInt(C.Start.X * 1.0f) * 73856093 ^ FMath::FloorToInt(C.Start.Z * 1.0f) * 19349663 ^ Seed;
				const float F = ((H & 0xffff) / 65535.f);
				Top -= F * 0.9f;
			}
			if (C.Start.Y <= Top && C.Start.Y >= K.Min.Y) { C.bKeep = true; break; }
		}
	}
	// Connectivity: a kept cube above the plinth must have a kept cube directly below it (within 0.35 m).
	{
		bool bChanged = true;
		int32 Guard = 0;
		while (bChanged && Guard++ < 64)
		{
			bChanged = false;
			for (FHqCollapseCube& C : Cubes)
			{
				if (!C.bKeep) continue;
				const float Bottom = C.Start.Y - C.Size.Y * 0.5f;
				if (Bottom <= PlinthTop + 0.05f) continue;
				bool bSupported = false;
				for (const FHqCollapseCube& O : Cubes)
				{
					if (!O.bKeep || &O == &C) continue;
					const float OTop = O.Start.Y + O.Size.Y * 0.5f;
					if (FMath::Abs(OTop - Bottom) > 0.35f) continue;
					if (FMath::Abs(O.Start.X - C.Start.X) < (O.Size.X + C.Size.X) * 0.5f - 0.05f &&
						FMath::Abs(O.Start.Z - C.Start.Z) < (O.Size.Z + C.Size.Z) * 0.5f - 0.05f) { bSupported = true; break; }
				}
				if (!bSupported) { C.bKeep = false; bChanged = true; }
			}
		}
	}


	// Release times.
	const float Storey = 3.3f;
	for (FHqCollapseCube& C : Cubes)
	{
		VolumeAfter += (double)C.Size.X * C.Size.Y * C.Size.Z;
		if (C.bKeep) continue;
		const float Dist = (float)FVector::Dist(C.Start, BlastPoint);
		const float Bottom = C.Start.Y - C.Size.Y * 0.5f;
		const float StoreyF = FMath::Max(0.f, (Bottom - PlinthTop) / Storey);
		// centre (near the blast, in plan) goes before the sides
		const float SideDelay = 0.018f * FMath::Abs(C.Start.X - BlastPoint.X);
		C.Release = Dist / 25.f + 0.13f * StoreyF + SideDelay + Rng.FRandRange(0.f, 0.18f);
		FVector Out = C.Start - BlastPoint; Out.Y = 0.f;
		if (Out.SizeSquared() < 1e-4f) Out = FVector(0, 0, 1);
		Out.Normalize();
		if (Dist < 4.f)
		{
			const float Spd = Rng.FRandRange(6.f, 12.f);
			C.Vel = Out * Spd + FVector(0, Rng.FRandRange(3.f, 6.f), 0);
		}
		else
		{
			const float Spd = Rng.FRandRange(0.f, 3.f) * FMath::Clamp(1.4f - Dist / 20.f, 0.25f, 1.f);
			C.Vel = Out * Spd + FVector(Rng.FRandRange(-0.4f, 0.4f), Rng.FRandRange(-0.3f, 0.6f), Rng.FRandRange(-0.4f, 0.4f));
		}
		C.Spin = FVector(Rng.FRandRange(-70.f, 70.f), Rng.FRandRange(-60.f, 60.f), Rng.FRandRange(-70.f, 70.f));
	}

	{
		float MaxRel = 0.f;
		for (const FHqCollapseCube& C : Cubes) if (!C.bKeep) MaxRel = FMath::Max(MaxRel, C.Release);
		if (MaxRel > 1.3f) for (FHqCollapseCube& C : Cubes) if (!C.bKeep) C.Release *= 1.3f / MaxRel;
	}
	// Height grid, 1 m cells.
	const float GX0 = -40.f, GZ0 = -90.f;
	const int32 GW = 80, GH = 70;
	TArray<float> Grid;
	Grid.Init(GroundY, GW * GH);
	auto CellIdx = [&](float X, float Z, int32& IX, int32& IZ)
	{
		IX = FMath::Clamp(FMath::FloorToInt(X - GX0), 0, GW - 1);
		IZ = FMath::Clamp(FMath::FloorToInt(Z - GZ0), 0, GH - 1);
	};
	for (int32 IX = 0; IX < GW; IX++)
		for (int32 IZ = 0; IZ < GH; IZ++)
		{
			const float X = GX0 + IX + 0.5f, Z = GZ0 + IZ + 0.5f;
			if (X >= PlinthFootprint.Min.X && X <= PlinthFootprint.Max.X && Z >= PlinthFootprint.Min.Y && Z <= PlinthFootprint.Max.Y)
				Grid[IX * GH + IZ] = FMath::Max(GroundY, PlinthTop);
		}
	for (const FHqCollapseCube& C : Cubes)
	{
		if (!C.bKeep) continue;
		int32 IX, IZ; CellIdx(C.Start.X, C.Start.Z, IX, IZ);
		Grid[IX * GH + IZ] = FMath::Max(Grid[IX * GH + IZ], (float)(C.Start.Y + C.Size.Y * 0.5f));
	}

	// Landing order: simulate by time. Compute landing time iteratively per cube in order of release,
	// but landing depends on grid at landing time, so process events in landing order.
	// Simpler: step time forward in 1/120 s and land cubes whose bottom crosses their cell height.
	TArray<int32> Moving;
	for (int32 I = 0; I < Cubes.Num(); I++) if (!Cubes[I].bKeep) Moving.Add(I);
	TArray<uint8> State; State.Init(0, Cubes.Num()); // 0 waiting, 1 falling, 2 resting
	const float G = 18.f;
	const float Dt = 1.f / 120.f;
	int32 Resting = 0;
	auto PosAt = [&](const FHqCollapseCube& C, float Age) -> FVector
	{
		return C.Start + C.Vel * Age - FVector(0, 0.5f * G * Age * Age, 0);
	};
	for (int32 Step = 0; Step < 120 * 12 && Resting < Moving.Num(); Step++)
	{
		const float T = Step * Dt;
		for (int32 I : Moving)
		{
			if (State[I] == 2) continue;
			FHqCollapseCube& C = Cubes[I];
			if (T < C.Release) continue;
			State[I] = 1;
			const FVector P = PosAt(C, T - C.Release);
			const float Bottom = P.Y - C.Size.Y * 0.5f;
			int32 IX, IZ; CellIdx(P.X, P.Z, IX, IZ);
			float H = Grid[IX * GH + IZ];
			if (Bottom > H) continue;
			// land
			C.LandTime = T;
			C.LandPos = FVector(P.X, H + C.Size.Y * 0.5f, P.Z);
			Grid[IX * GH + IZ] = H + C.Size.Y;
			// roll to lower neighbours while the cell is > 1.5 m higher than its lowest neighbour
			int32 Rolls = 0;
			while (Rolls++ < 40)
			{
				const float Here = Grid[IX * GH + IZ];
				int32 BX = IX, BZ = IZ; float Best = Here;
				const int32 DX[4] = { 1, -1, 0, 0 }, DZ[4] = { 0, 0, 1, -1 };
				for (int32 K = 0; K < 4; K++)
				{
					const int32 NX = IX + DX[K], NZ = IZ + DZ[K];
					if (NX < 0 || NZ < 0 || NX >= GW || NZ >= GH) continue;
					if (Grid[NX * GH + NZ] < Best) { Best = Grid[NX * GH + NZ]; BX = NX; BZ = NZ; }
				}
				if ((Here - Best <= 1.2f && Here <= PlinthTop + 5.0f) || (BX == IX && BZ == IZ)) break;
				Grid[IX * GH + IZ] -= C.Size.Y;
				IX = BX; IZ = BZ;
				Grid[IX * GH + IZ] += C.Size.Y;
			}
			const float Top = Grid[IX * GH + IZ];
			C.RestPos = FVector(GX0 + IX + 0.5f + Rng.FRandRange(-0.15f, 0.15f), Top - C.Size.Y * 0.5f, GZ0 + IZ + 0.5f + Rng.FRandRange(-0.15f, 0.15f));
			const float RollDur = 0.12f * FMath::Max(1, Rolls - 1);
			C.RestTime = T + (FVector::Dist2D(C.RestPos, C.LandPos) > 0.6f ? RollDur : 0.f);
			const float Yaw = Rng.FRandRange(-15.f, 15.f);
			const float Pick[3] = { 0.f, 12.f, -12.f };
			C.RestRot = FRotator(Pick[Rng.RandRange(0, 2)], Yaw, Pick[Rng.RandRange(0, 2)]);
			State[I] = 2;
			Resting++;
		}
	}
	for (int32 I : Moving)
	{
		FHqCollapseCube& C = Cubes[I];
		if (State[I] != 2) { C.LandTime = C.RestTime = 12.f; C.LandPos = C.RestPos = C.Start; }
	}
	{
		int32 NRest = 0, NHigh = 0; float MaxRel = 0.f, MaxRest = -1e9f;
		for (const FHqCollapseCube& C : Cubes) { if (C.bKeep) continue; NRest++; MaxRel = FMath::Max(MaxRel, C.Release); if (C.LandTime >= 12.f) NHigh++; MaxRest = FMath::Max(MaxRest, C.RestTime); }
		UE_LOG(LogTemp, Display, TEXT("VOXEL_COLUMN_SIM: falling=%d neverLanded=%d maxRelease=%.2f maxRest=%.2f"), NRest, NHigh, MaxRel, MaxRest);
	}
	PeakHeight = 0.f;
	for (float H : Grid) PeakHeight = FMath::Max(PeakHeight, H);
}

void FHqVoxelCollapse::Evaluate(const FHqCollapseCube& C, float T, FVector& OutPos, FRotator& OutRot) const
{
	if (C.bKeep || T < C.Release) { OutPos = C.Start; OutRot = FRotator::ZeroRotator; return; }
	if (T >= C.RestTime) { OutPos = C.RestPos; OutRot = C.RestRot; return; }
	if (T < C.LandTime || C.RestTime <= C.LandTime)
	{
		const float Age = T - C.Release;
		OutPos = C.Start + C.Vel * Age - FVector(0, 0.5f * 18.f * Age * Age, 0);
		OutRot = FRotator(C.Spin.X * Age, C.Spin.Y * Age, C.Spin.Z * Age);
		return;
	}
	const float A = FMath::Clamp((T - C.LandTime) / FMath::Max(0.01f, C.RestTime - C.LandTime), 0.f, 1.f);
	OutPos = FMath::Lerp(C.LandPos, C.RestPos, A);
	OutPos.Y += FMath::Sin(A * PI) * 0.25f;
	OutRot = C.RestRot;
}
