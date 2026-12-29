#include "HqVoxelCollapse.h"

void FHqVoxelCollapse::Build(const TArray<FHqCollapseBlock>& Blocks, const FVector& BlastPoint, const TArray<FHqCollapseKeepBox>& Keep,
	float PlinthTop, const FBox& PlinthFootprint, float GroundY, int32 Seed)
{
	Cubes.Reset();
	Slabs.Reset();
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
			// the chimney box keeps only the chimney's own stone, not roof shingles crossing it
			if (!K.bRaggedTop && K.Max.Y > 8.f && !(C.Mat == 3 || C.Mat == 4 || C.Mat == 38)) continue;
			const float KeepY = (K.bRaggedTop && K.Max.X < 0.f) ? C.Start.Y + C.Size.Y * 0.5f - 0.6f : C.Start.Y;
			if (KeepY <= Top && C.Start.Y >= K.Min.Y) { C.bKeep = true; break; }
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

	// Lower centre wall (door + nearest windows, ~6 m wide) bursts outwards toward the camera.
	{
		float FrontZ = -1e9f;
		for (const FHqCollapseCube& C : Cubes) FrontZ = FMath::Max(FrontZ, C.Start.Z);
		TArray<int32> Cand;
		for (int32 I = 0; I < Cubes.Num(); I++)
		{
			const FHqCollapseCube& C = Cubes[I];
			if (C.bKeep) continue;
			const float Bottom = C.Start.Y - C.Size.Y * 0.5f;
			if (FMath::Abs(C.Start.X - BlastPoint.X) > 3.6f) continue;
			if (Bottom < PlinthTop - 0.05f || C.Start.Y > PlinthTop + 4.6f) continue;
			if (C.Start.Z < FrontZ - 7.5f) continue;
			Cand.Add(I);
		}
		int32 N = 0;
		for (int32 I : Cand)
		{
			if (N >= 120) break;
			FHqCollapseCube& C = Cubes[I];
			C.bBurst = true;
			N++;
			const float Side = (C.Start.X - BlastPoint.X) / 3.2f;
			C.Release = Rng.FRandRange(0.03f, 0.12f);
			C.Vel = FVector(Side * Rng.FRandRange(2.f, 5.f) + Rng.FRandRange(-0.8f, 0.8f), Rng.FRandRange(3.f, 7.f), Rng.FRandRange(7.f, 12.f));
			C.Spin = FVector(Rng.FRandRange(-240.f, 240.f), Rng.FRandRange(-160.f, 160.f), Rng.FRandRange(-200.f, 200.f));
		}
		UE_LOG(LogTemp, Display, TEXT("VOXEL_BURST: candidates=%d burst=%d frontZ=%.1f"), Cand.Num(), N, FrontZ);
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
	TArray<uint8> Blocked; Blocked.Init(0, GW * GH);
	for (const FHqCollapseCube& C : Cubes)
	{
		if (!C.bKeep || C.Start.Y - C.Size.Y * 0.5f <= PlinthTop + 0.05f) continue;
		int32 IX, IZ; CellIdx(C.Start.X, C.Start.Z, IX, IZ);
		const int32 M = 1 + FMath::CeilToInt(FMath::Max(C.Size.X, C.Size.Z) * 0.5f);
		for (int32 DX = -M; DX <= M; DX++) for (int32 DZ = -M; DZ <= M; DZ++)
		{
			const int32 NX = IX + DX, NZ = IZ + DZ;
			if (NX >= 0 && NZ >= 0 && NX < GW && NZ < GH) Blocked[NX * GH + NZ] = 1;
		}
	}
	auto NearestFree = [&](int32& IX, int32& IZ)
	{
		if (!Blocked[IX * GH + IZ]) return;
		for (int32 R = 1; R < 30; R++)
		{
			int32 BX = -1, BZ = -1; float BD = 1e9f;
			for (int32 DX = -R; DX <= R; DX++) for (int32 DZ = -R; DZ <= R; DZ++)
			{
				if (FMath::Max(FMath::Abs(DX), FMath::Abs(DZ)) != R) continue;
				const int32 NX = IX + DX, NZ = IZ + DZ;
				if (NX < 0 || NZ < 0 || NX >= GW || NZ >= GH || Blocked[NX * GH + NZ]) continue;
				const float D = DX * DX + DZ * DZ + Grid[NX * GH + NZ] * 0.5f;
				if (D < BD) { BD = D; BX = NX; BZ = NZ; }
			}
			if (BX >= 0) { IX = BX; IZ = BZ; return; }
		}
	};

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
		// rigid slabs: move as one until the lowest cube reaches the rubble surface, then split
		for (FHqRoofSlab& S : Slabs)
		{
			if (S.SplitTime >= 0.f || T < S.Release) continue;
			FVector Piv; float Ang;
			SlabPose(S, T, Piv, Ang);
			bool bHit = false;
			for (int32 I : S.Members)
			{
				const FHqCollapseCube& C = Cubes[I];
				const FVector P = Piv + RotX(C.Local, Ang);
				int32 IX, IZ; CellIdx(P.X, P.Z, IX, IZ);
				if (P.Y - C.Size.Y * 0.5f <= Grid[IX * GH + IZ] + 0.05f) { bHit = true; break; }
			}
			if (!bHit && T < S.Release + 3.f) continue;
			S.SplitTime = T;
			const float Age = T - S.Release;
			const FVector PivVel = S.Vel - FVector(0, G * Age, 0);
			for (int32 I : S.Members)
			{
				FHqCollapseCube& C = Cubes[I];
				C.SplitTime = T;
				C.SplitPos = Piv + RotX(C.Local, Ang);
				const FVector Rr = RotX(C.Local, Ang);
				// tangential velocity from rotation about X: omega x r
				const float W = FMath::DegreesToRadians(S.AngVel);
				const FVector Tan(0.f, -W * Rr.Z, W * Rr.Y);
				C.SplitVel = PivVel + Tan;
				State[I] = 1;
			}
		}
		for (int32 I : Moving)
		{
			if (State[I] == 2) continue;
			FHqCollapseCube& C = Cubes[I];
			if (C.Slab >= 0 && C.SplitTime < 0.f) continue;
			if (T < C.Release) continue;
			State[I] = 1;
			const FVector P = (C.Slab >= 0) ? C.SplitPos + C.SplitVel * (T - C.SplitTime) - FVector(0, 0.5f * G * (T - C.SplitTime) * (T - C.SplitTime), 0) : PosAt(C, T - C.Release);
			const float Bottom = P.Y - C.Size.Y * 0.5f;
			int32 IX, IZ; CellIdx(P.X, P.Z, IX, IZ);
			if (Blocked[IX * GH + IZ])
			{
				// kept parts (chimney, turret stub, back corner) never collect rubble
				const float H0 = Grid[IX * GH + IZ];
				if (Bottom > H0) continue;
				NearestFree(IX, IZ);
			}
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
					if (Blocked[NX * GH + NZ]) continue;
					if (Grid[NX * GH + NZ] < Best) { Best = Grid[NX * GH + NZ]; BX = NX; BZ = NZ; }
				}
				if ((Here - Best <= 1.2f && Here <= PlinthTop + 4.6f) || (BX == IX && BZ == IZ)) break;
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
		float HiTop = -1e9f; FVector HiP = FVector::ZeroVector; int32 HiMat = -1;
		for (const FHqCollapseCube& C : Cubes) { if (C.bKeep) continue; const float Top = C.RestPos.Y + C.Size.Y * 0.5f; if (Top > HiTop) { HiTop = Top; HiP = C.RestPos; HiMat = C.Mat; } }
		UE_LOG(LogTemp, Display, TEXT("VOXEL_COLUMN_REST: highestNonKeptTop=%.2f abovePlinth=%.2f at=(%.1f,%.1f,%.1f) mat=%d plinth=%.2f"), HiTop, HiTop - PlinthTop, HiP.X, HiP.Y, HiP.Z, HiMat, PlinthTop);
	}

	// ===== closed-form explosion timeline (L01) =====
	if (Keep.Num() > 0)
	{
		const float GX0b = -40.f, GZ0b = -90.f;
		const int32 GWb = 80, GHb = 70;
		// 26 m x 6 m cannot hold ~3300 m3 of cubes (capacity ~1200 m3) and became a flat-topped wall.
		// Wider footprint with the same 27-29 deg slopes lets the edges fall to the ground.
		const float CX = -1.5f, CZ = -57.5f, RX = 24.f, RZ = 18.f;
		auto Shape = [&](float X, float Z) -> float
		{
			const float P1 = FMath::Sqrt(FMath::Square(X + 5.5f) + FMath::Square(Z + 57.5f));
			const float P2 = FMath::Sqrt(FMath::Square(X - 3.5f) + FMath::Square(Z + 59.0f));
			const float H1 = 6.2f - P1 * FMath::Tan(FMath::DegreesToRadians(29.f));
			const float H2 = 5.6f - P2 * FMath::Tan(FMath::DegreesToRadians(28.f));
			const float E = FMath::Square((X - CX) / RX) + FMath::Square((Z - CZ) / RZ);
			if (E > 2.2f) return -1.f;
			return FMath::Max3(H1, H2, 0.6f);
		};
		struct FCell { int32 K; float X, Z, S; };
		TArray<FCell> Cells;
		for (int32 IX = 0; IX < GWb; IX++) for (int32 IZ = 0; IZ < GHb; IZ++)
		{
			const float X = GX0b + IX + 0.5f, Z = GZ0b + IZ + 0.5f;
			const float S = Shape(X, Z);
			if (S > 0.f) Cells.Add({ IX * GHb + IZ, X, Z, S });
		}
		// fresh base: ground, plinth and kept parts only (Grid already holds the old column-fall mound)
		TArray<float> ColH; ColH.Init(GroundY, GWb * GHb);
		for (int32 IX = 0; IX < GWb; IX++) for (int32 IZ = 0; IZ < GHb; IZ++)
		{
			const float X = GX0b + IX + 0.5f, Z = GZ0b + IZ + 0.5f;
			if (X >= PlinthFootprint.Min.X && X <= PlinthFootprint.Max.X && Z >= PlinthFootprint.Min.Y && Z <= PlinthFootprint.Max.Y)
				ColH[IX * GHb + IZ] = FMath::Max(GroundY, PlinthTop);
		}
		for (const FHqCollapseCube& C : Cubes)
		{
			if (!C.bKeep || C.Start.Y - C.Size.Y * 0.5f <= PlinthTop + 0.05f) continue;
			const int32 IX = FMath::Clamp(FMath::FloorToInt(C.Start.X - GX0b), 0, GWb - 1);
			const int32 IZ = FMath::Clamp(FMath::FloorToInt(C.Start.Z - GZ0b), 0, GHb - 1);
			ColH[IX * GHb + IZ] = FMath::Max(ColH[IX * GHb + IZ], (float)(C.Start.Y + C.Size.Y * 0.5f));
		}

		TArray<int32> Moving2;
		for (int32 I = 0; I < Cubes.Num(); I++) if (!Cubes[I].bKeep) Moving2.Add(I);
		TArray<int32> Pile, Scatter;
		for (int32 I : Moving2) { if (Rng.FRand() < 0.08f) Scatter.Add(I); else Pile.Add(I); }
		TMap<int32, int32> CellOf;
		for (int32 I = Pile.Num() - 1; I > 0; I--) { const int32 J = Rng.RandRange(0, I); Pile.Swap(I, J); } // mix materials through the depth
		for (int32 I : Pile)
		{
			FHqCollapseCube& C = Cubes[I];
			int32 Best = -1; float BS = 1e9f;
			for (int32 J = 0; J < Cells.Num(); J++)
			{
				const float Score = ColH[Cells[J].K] - Cells[J].S + Rng.FRand() * 0.15f;
				if (Score < BS) { BS = Score; Best = J; }
			}
			const FCell& Cl = Cells[Best];
			const float H = ColH[Cl.K];
			C.RestPos = FVector(Cl.X + Rng.FRandRange(-0.15f, 0.15f), H + C.Size.Y * 0.5f, Cl.Z + Rng.FRandRange(-0.15f, 0.15f));
			ColH[Cl.K] = H + C.Size.Y;
			CellOf.Add(I, Cl.K);
		}
		for (int32 I : Scatter)
		{
			FHqCollapseCube& C = Cubes[I];
			const float Side = Rng.FRand() < 0.5f ? -1.f : 1.f;
			const float X = CX + Side * Rng.FRandRange(RX + 2.f, RX + 14.f);
			const float Z = Rng.FRand() < 0.6f ? Rng.FRandRange(-50.f, -40.f) : Rng.FRandRange(-66.f, -50.f);
			C.RestPos = FVector(X, GroundY + C.Size.Y * 0.5f, Z);
		}
		// surface mix: 35 % red, 30 % stone, 25 % plaster, 10 % timber
		auto Kind = [](int32 M) -> int32
		{
			if (M == 71 || M == 72) return 0;            // red
			if (M == 3 || M == 4 || M == 5 || M == 38 || M == 33) return 1; // stone
			if (M == 74) return 2;                       // plaster
			if (M == 69 || M == 70) return 3;            // timber
			return 4;
		};
		TMap<int32, int32> TopOf;
		for (int32 I : Pile)
		{
			const int32 K = CellOf[I];
			if (int32* T = TopOf.Find(K)) { if (Cubes[I].RestPos.Y > Cubes[*T].RestPos.Y) *T = I; }
			else TopOf.Add(K, I);
		}
		TArray<int32> Surface;
		for (const TPair<int32, int32>& P : TopOf) Surface.Add(P.Value);
		TSet<int32> SurfSet(Surface);
		TArray<int32> Buried;
		for (int32 I : Pile) if (!SurfSet.Contains(I)) Buried.Add(I);
		const float Want[4] = { 0.35f, 0.30f, 0.25f, 0.10f };
		auto CountKind = [&](int32 K) { int32 N = 0; for (int32 I : Surface) if (Kind(Cubes[I].Mat) == K) N++; return N; };
		for (int32 K = 0; K < 4; K++)
		{
			const int32 Target = FMath::RoundToInt(Want[K] * Surface.Num());
			int32 Have = CountKind(K);
			for (int32 I = 0; I < Surface.Num() && Have < Target; I++)
			{
				const int32 SI = Surface[I];
				const int32 SK = Kind(Cubes[SI].Mat);
				if (SK == K) continue;
				if (SK < 4 && CountKind(SK) <= FMath::RoundToInt(Want[SK] * Surface.Num())) continue;
				int32 BJ = -1;
				for (int32 J = 0; J < Buried.Num(); J++) if (Kind(Cubes[Buried[J]].Mat) == K) { BJ = J; break; }
				if (BJ < 0) break;
				const int32 BI = Buried[BJ];
				Swap(Cubes[SI].RestPos, Cubes[BI].RestPos);
				Surface[I] = BI;
				Buried[BJ] = SI;
				Have++;
			}
		}
		{
			int32 Cnt[5] = { 0, 0, 0, 0, 0 };
			for (int32 I : Surface) Cnt[Kind(Cubes[I].Mat)]++;
			float Peak = 0.f;
			for (int32 I : Pile) Peak = FMath::Max(Peak, (float)(Cubes[I].RestPos.Y + Cubes[I].Size.Y * 0.5f));
			UE_LOG(LogTemp, Display, TEXT("VOXEL_PILE: surface=%d red=%d stone=%d plaster=%d timber=%d other=%d peak=%.2f scatter=%d"),
				Surface.Num(), Cnt[0], Cnt[1], Cnt[2], Cnt[3], Cnt[4], Peak, Scatter.Num());
		}

		// roles and trajectories
		const float GG = 18.f;
		int32 NLaunch = 0, NDrop = 0, NRoof = 0;
		for (int32 I : Moving2)
		{
			FHqCollapseCube& C = Cubes[I];
			const bool bRoof = C.Start.Y > 9.6f && (C.Mat == 71 || C.Mat == 72 || C.Mat == 74 || C.Mat == 69);
			const bool bTurretTop = C.Start.X < -9.8f && C.Start.Y > 14.5f;
			const bool bChimTop = C.Start.X > 7.4f && C.Start.X < 11.4f && C.Start.Y > 0.4f + (24.5f - 0.4f) * 2.f / 3.f;
			if (bRoof || bTurretTop || bChimTop) { C.Mode = 2; NRoof++; }
			else if (Rng.FRand() < 0.45f) { C.Mode = 1; NLaunch++; }
			else { C.Mode = 0; NDrop++; }

			// doorway cubes: sideways first
			if (FMath::Abs(C.Start.X) < 2.2f && C.Start.Z > -57.5f && C.Start.Y < 6.5f)
				C.Side = (C.Start.X >= 0.f ? 1.f : -1.f) * Rng.FRandRange(2.2f, 3.2f);

			if (C.Mode == 0)
			{
				C.T0 = Rng.FRandRange(0.15f, 0.75f);
				FVector D = C.RestPos - C.Start; D.Y = 0.f;
				const float L = FMath::Max(0.01f, (float)D.Size());
				const float Sp = Rng.FRandRange(1.f, 5.f);
				C.V0 = FVector(D.X / L * Sp, Rng.FRandRange(0.f, 1.2f), D.Z / L * Sp);
				C.P0 = C.Start;
				const float Dy = C.Start.Y - C.RestPos.Y;
				const float Disc = C.V0.Y * C.V0.Y + 2.f * GG * FMath::Max(0.1f, Dy);
				C.Flight = (C.V0.Y + FMath::Sqrt(Disc)) / G;
			}
			else
			{
				const float U = Rng.FRand();
				const int32 Band = U < 0.65f ? 0 : (U < 0.95f ? 1 : 2);
				const float WantSp = Band == 0 ? Rng.FRandRange(12.f, 20.f) : (Band == 1 ? Rng.FRandRange(20.f, 30.f) : Rng.FRandRange(30.f, 38.f));
				C.P0 = C.Start;
				if (C.Mode == 2)
				{
					C.P0.Y += 2.4f;
					C.T0 = 0.35f;
					// cluster separation: groups of ~4 neighbouring roof cubes share a direction
					const int32 H = FMath::FloorToInt(C.Start.X / 2.f) * 73856093 ^ FMath::FloorToInt(C.Start.Z / 2.f) * 19349663 ^ FMath::FloorToInt(C.Start.Y / 2.f) * 83492791;
					const float A = ((H & 0xffff) / 65535.f) * UE_TWO_PI;
					C.ClusterOff = FVector(FMath::Cos(A), 0.3f, FMath::Sin(A));
				}
				else C.T0 = Rng.FRandRange(0.02f, 0.12f);
				const FVector D = C.RestPos - C.P0;
				const float TMax = C.Mode == 2 ? 1.25f : 1.55f;
				float BestErr = 1e9f, BestT = 1.f; FVector BestV = FVector::ZeroVector;
				for (float T = 0.35f; T <= TMax; T += 0.02f)
				{
					const float Vx = D.X / T, Vz = D.Z / T;
					const float Vy = D.Y / T + 0.5f * GG * T;
					const float Sp = FMath::Sqrt(Vx * Vx + Vy * Vy + Vz * Vz);
					const float El = FMath::RadiansToDegrees(FMath::Atan2(Vy, FMath::Sqrt(Vx * Vx + Vz * Vz)));
					float Err = FMath::Abs(Sp - WantSp);
					if (El < 20.f) Err += (20.f - El) * 0.5f;
					if (El > 65.f) Err += (El - 65.f) * 0.5f;
					if (Err < BestErr) { BestErr = Err; BestT = T; BestV = FVector(Vx, Vy, Vz); }
				}
				// sky: fastest band gets a high apex so debris reaches the top of the frame
				if (Band == 2) BestV.Y = FMath::Max((float)BestV.Y, Rng.FRandRange(26.f, 32.f));
				C.Flight = BestT;
				C.V0 = BestV;
				// 60 % toward the camera half (+Z)
				if (Rng.FRand() < 0.6f && C.V0.Z < 0.f && C.Mode != 2) { /* landing already chosen; direction follows target */ }
			}
			C.Spin = FVector(Rng.FRandRange(180.f, 720.f) * (Rng.FRand() < 0.5f ? -1.f : 1.f), Rng.FRandRange(180.f, 720.f) * (Rng.FRand() < 0.5f ? -1.f : 1.f), Rng.FRandRange(120.f, 500.f));
			C.LandTime = C.T0 + C.Flight;
			C.RestTime = C.LandTime;
			const float Yaw = Rng.FRandRange(-15.f, 15.f);
			const float Pick[3] = { 0.f, 12.f, -12.f };
			C.RestRot = FRotator(Pick[Rng.RandRange(0, 2)], Yaw, Pick[Rng.RandRange(0, 2)]);
			C.Slab = -1;
		}
		UE_LOG(LogTemp, Display, TEXT("VOXEL_TIMELINE: roof=%d launch=%d drop=%d"), NRoof, NLaunch, NDrop);
	}

	PeakHeight = 0.f;
	for (float H : Grid) PeakHeight = FMath::Max(PeakHeight, H);


}

FVector FHqVoxelCollapse::RotX(const FVector& V, float Deg)
{
	const float A = FMath::DegreesToRadians(Deg);
	const float Cs = FMath::Cos(A), Sn = FMath::Sin(A);
	return FVector(V.X, V.Y * Cs - V.Z * Sn, V.Y * Sn + V.Z * Cs);
}

void FHqVoxelCollapse::SlabPose(const FHqRoofSlab& S, float T, FVector& OutPivot, float& OutAng) const
{
	const float Age = FMath::Max(0.f, T - S.Release);
	OutPivot = S.Pivot + S.Vel * Age - FVector(0, 0.5f * 18.f * Age * Age, 0);
	OutAng = S.AngVel * Age;
}

void FHqVoxelCollapse::Evaluate(const FHqCollapseCube& C, float T, FVector& OutPos, FRotator& OutRot) const
{
	if (!C.bKeep && C.Flight > 0.f && C.Mode >= 0 && Slabs.Num() == 0 && C.T0 > 0.f)
	{
		const float G = 18.f;
		auto SideOff = [&](float t) -> float
		{
			if (C.Side == 0.f || t <= 0.04f) return 0.f;
			const float K = FMath::Clamp((t - 0.04f) / 0.41f, 0.f, 1.f);
			return C.Side * FMath::Sin(K * PI * 0.5f) * (t < 0.45f ? 1.f : FMath::Clamp(1.f - (t - 0.45f) / 0.5f, 0.f, 1.f));
		};
		if (C.Mode == 2 && T < 0.35f)
		{
			OutPos = C.Start;
			if (T > 0.18f)
			{
				const float K = (T - 0.18f) / 0.17f;
				OutPos.Y += 2.4f * K;
				OutPos += C.ClusterOff * 0.6f * K * K; // clusters separate by 0.35 s
			}
			OutRot = FRotator::ZeroRotator;
			return;
		}
		if (T < C.T0) { OutPos = C.Start; OutPos.X += SideOff(T); OutRot = FRotator::ZeroRotator; return; }
		const float Age = T - C.T0;
		if (T < C.LandTime)
		{
			OutPos = C.P0 + C.V0 * Age - FVector(0, 0.5f * G * Age * Age, 0);
			if (C.Mode == 2) OutPos += C.ClusterOff * 0.6f;
			OutPos.X += SideOff(T);
			OutRot = FRotator(C.Spin.X * Age, C.Spin.Y * Age, C.Spin.Z * Age);
			return;
		}
		// two small bounces after landing, then rest
		const float Since = T - C.LandTime;
		OutPos = C.RestPos;
		if (Since < 0.45f)
		{
			const float B = FMath::Abs(FMath::Sin(Since / 0.45f * PI * 2.f)) * 0.35f * (1.f - Since / 0.45f);
			OutPos.Y += B;
		}
		OutRot = C.RestRot;
		return;
	}
	if (C.Slab >= 0 && !C.bKeep && Slabs.IsValidIndex(C.Slab))
	{
		const FHqRoofSlab& S = Slabs[C.Slab];
		if (T < S.Release) { OutPos = C.Start; OutRot = FRotator::ZeroRotator; return; }
		if (C.SplitTime < 0.f || T < C.SplitTime)
		{
			FVector Piv; float Ang;
			SlabPose(S, T, Piv, Ang);
			OutPos = Piv + RotX(C.Local, Ang);
			OutRot = FRotator(Ang, 0.f, 0.f); // game pitch about X -> mapped by caller as Pitch
			return;
		}
		if (T >= C.RestTime) { OutPos = C.RestPos; OutRot = C.RestRot; return; }
		if (T < C.LandTime || C.RestTime <= C.LandTime)
		{
			const float Age = T - C.SplitTime;
			OutPos = C.SplitPos + C.SplitVel * Age - FVector(0, 0.5f * 18.f * Age * Age, 0);
			FVector Piv; float Ang;
			SlabPose(S, C.SplitTime, Piv, Ang);
			OutRot = FRotator(Ang + C.Spin.X * Age * 0.5f, C.Spin.Y * Age * 0.5f, C.Spin.Z * Age * 0.5f);
			return;
		}
		const float A = FMath::Clamp((T - C.LandTime) / FMath::Max(0.01f, C.RestTime - C.LandTime), 0.f, 1.f);
		OutPos = FMath::Lerp(C.LandPos, C.RestPos, A);
		OutPos.Y += FMath::Sin(A * PI) * 0.25f;
		OutRot = C.RestRot;
		return;
	}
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
