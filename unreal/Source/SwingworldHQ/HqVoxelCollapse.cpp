#include "HqVoxelCollapse.h"
#include "HqBlastPanels.h"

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
	// The cabin has a bespoke timeline. Elsewhere carry each panel as
	// one rigid body until first contact, preserving individual materials.
	if (Keep.IsEmpty())
	{
		HqBlastPanels::Group(Cubes, Cubes.Num(), 3.8 * Cell, [&](const auto& Members)
		{
			const int32 Id = Slabs.AddDefaulted();
			FHqRoofSlab& S = Slabs[Id];
			for (int32 I : Members)
			{
				S.Pivot += Cubes[I].Start;
				S.Release += Cubes[I].Release;
				S.Members.Add(I);
			}
			S.Pivot /= double(Members.size());
			S.Release /= float(Members.size());
			FVector Away = S.Pivot - BlastPoint;
			Away.Y = 0;
			Away = Away.GetSafeNormal();
			S.Vel = Away * Rng.FRandRange(2.2f, 4.8f) + FVector(0, Rng.FRandRange(1.f, 3.f), 0);
			S.AngVel = (Away.Z >= 0 ? 1.f : -1.f) * Rng.FRandRange(28.f, 64.f);
			for (int32 I : Members)
			{
				FHqCollapseCube& C = Cubes[I];
				C.Slab = Id;
				C.Local = C.Start - S.Pivot;
				C.Release = S.Release;
			}
		});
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
			while (Rolls++ < (Keep.IsEmpty() ? 2 : 40))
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
			C.RestTime = T + (C.Slab >= 0 ? FMath::Max(0.18f, RollDur) : FVector::Dist2D(C.RestPos, C.LandPos) > 0.6f ? RollDur : 0.f);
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

	// ===== closed-form explosion timeline (L01): reduced rubble budget =====
	if (Keep.Num() > 0)
	{
		FRandomStream Q(Seed + 404);
		auto Shuffle = [&](TArray<int32>& A)
		{
			for (int32 I = A.Num() - 1; I > 0; I--) A.Swap(I, Q.RandRange(0, I));
		};
		auto Kind = [](int32 Mt) -> int32
		{
			if (Mt == 71 || Mt == 72) return 0;                              // red
			if (Mt == 3 || Mt == 4 || Mt == 5 || Mt == 38 || Mt == 33) return 1; // stone
			if (Mt == 74) return 2;                                          // plaster
			if (Mt == 69 || Mt == 70) return 3;                              // timber
			return 4;
		};

		// Occupancy of the original house: cubes with no exposed face are interior.
		const FVector OMin(-18.f, -1.f, -68.f);
		const float Res = 0.25f;
		const int32 OX = 128, OY = 112, OZ = 80;
		TArray<uint8> Occ; Occ.Init(0, OX * OY * OZ);
		for (const FHqCollapseBlock& B : Blocks)
		{
			const FVector Lo = (B.C - B.S * 0.5f - OMin) / Res;
			const FVector Hi = (B.C + B.S * 0.5f - OMin) / Res;
			const int32 X0 = FMath::Max(0, FMath::CeilToInt(Lo.X - 0.5f)), X1 = FMath::Min(OX - 1, FMath::FloorToInt(Hi.X - 0.5f));
			const int32 Y0 = FMath::Max(0, FMath::CeilToInt(Lo.Y - 0.5f)), Y1 = FMath::Min(OY - 1, FMath::FloorToInt(Hi.Y - 0.5f));
			const int32 Z0 = FMath::Max(0, FMath::CeilToInt(Lo.Z - 0.5f)), Z1 = FMath::Min(OZ - 1, FMath::FloorToInt(Hi.Z - 0.5f));
			for (int32 X = X0; X <= X1; X++) for (int32 Y = Y0; Y <= Y1; Y++) for (int32 Z = Z0; Z <= Z1; Z++)
				Occ[(X * OY + Y) * OZ + Z] = 1;
		}
		auto Inside = [&](const FVector& P) -> bool
		{
			const int32 X = FMath::FloorToInt((P.X - OMin.X) / Res);
			const int32 Y = FMath::FloorToInt((P.Y - OMin.Y) / Res);
			const int32 Z = FMath::FloorToInt((P.Z - OMin.Z) / Res);
			if (X < 0 || Y < 0 || Z < 0 || X >= OX || Y >= OY || Z >= OZ) return false;
			return Occ[(X * OY + Y) * OZ + Z] != 0;
		};

		TArray<int32> Exterior, Interior, BaseCubes, Standing;
		for (int32 I = 0; I < Cubes.Num(); I++)
		{
			FHqCollapseCube& C = Cubes[I];
			C.RestSize = C.Size;
			C.bTimeline = !C.bKeep;
			C.Slab = -1;
			if (C.bKeep)
			{
				if (C.Start.Y - C.Size.Y * 0.5f <= PlinthTop + 0.05f) BaseCubes.Add(I);
				else Standing.Add(I);
				continue;
			}
			bool bExposed = false;
			for (int32 Ax = 0; Ax < 3 && !bExposed; Ax++) for (int32 Sg = -1; Sg <= 1; Sg += 2)
			{
				FVector P = C.Start;
				P[Ax] += Sg * (C.Size[Ax] * 0.5f + 0.25f);
				if (!Inside(P)) { bExposed = true; break; }
			}
			if (bExposed) Exterior.Add(I);
			else { Interior.Add(I); C.Fate = 1; C.RemoveTime = Q.FRandRange(0.10f, 0.35f); C.T0 = 0.10f; }
		}

		// Base raster, 0.25 m: only the actual plinth, not its bounding rectangle.
		TArray<float> BaseGrid; BaseGrid.Init(GroundY, OX * OZ);
		TArray<uint8> BlockGrid; BlockGrid.Init(0, OX * OZ);
		auto Mark = [&](const FHqCollapseCube& C, float Margin, bool bBlock)
		{
			const int32 X0 = FMath::Max(0, FMath::FloorToInt((C.Start.X - C.Size.X * 0.5f - Margin - OMin.X) / Res));
			const int32 X1 = FMath::Min(OX - 1, FMath::FloorToInt((C.Start.X + C.Size.X * 0.5f + Margin - OMin.X) / Res));
			const int32 Z0 = FMath::Max(0, FMath::FloorToInt((C.Start.Z - C.Size.Z * 0.5f - Margin - OMin.Z) / Res));
			const int32 Z1 = FMath::Min(OZ - 1, FMath::FloorToInt((C.Start.Z + C.Size.Z * 0.5f + Margin - OMin.Z) / Res));
			for (int32 X = X0; X <= X1; X++) for (int32 Z = Z0; Z <= Z1; Z++)
			{
				if (bBlock) BlockGrid[X * OZ + Z] = 1;
				else BaseGrid[X * OZ + Z] = FMath::Max(BaseGrid[X * OZ + Z], FMath::Min(PlinthTop, (float)(C.Start.Y + C.Size.Y * 0.5f)));
			}
		};
		for (int32 I : BaseCubes) Mark(Cubes[I], 0.f, false);
		for (int32 I : Standing) Mark(Cubes[I], 0.45f, true);
		auto BaseIndex = [&](float X, float Z) -> int32
		{
			const int32 IX = FMath::Clamp(FMath::FloorToInt((X - OMin.X) / Res), 0, OX - 1);
			const int32 IZ = FMath::Clamp(FMath::FloorToInt((Z - OMin.Z) / Res), 0, OZ - 1);
			return IX * OZ + IZ;
		};
		auto BaseAt = [&](float X, float Z) -> float { return BaseGrid[BaseIndex(X, Z)]; };

		auto Field = [&](float X, float Z) -> float
		{
			const float A1 = FMath::Atan2(Z + 59.0f, X + 4.8f), A2 = FMath::Atan2(Z + 59.4f, X - 3.5f);
			const float H1 = 6.0f - FMath::Sqrt(FMath::Square((X + 4.8f) * 0.78f) + FMath::Square(Z + 59.0f)) * 0.625f * (1.f + 0.035f * FMath::Sin(3.f * A1 + 0.7f));
			const float H2 = 4.5f - FMath::Sqrt(FMath::Square((X - 3.5f) * 0.90f) + FMath::Square(Z + 59.4f)) * 0.56f * (1.f + 0.035f * FMath::Sin(3.f * A2 + 2.1f));
			float H = FMath::Max(H1, H2);
			const float Front = -50.95f + 0.45f * FMath::Sin(X * 0.62f) + 0.25f * FMath::Sin(X * 1.37f + 1.f);
			const float Back = -67.25f + 0.40f * FMath::Sin(X * 0.51f + 2.f);
			const float Left = -13.15f + 0.40f * FMath::Sin(Z * 0.73f);
			const float Right = 10.15f - 0.40f * FMath::Sin(Z * 0.81f + 1.f);
			const float Edge = FMath::Min(FMath::Min(Front - Z, Z - Back), FMath::Min(X - Left, Right - X));
			if (Edge <= 0.f) return -1.f;
			H = FMath::Min(H, Edge * 0.9f + 0.15f);
			if (H <= 0.05f) return -1.f;
			return H + 0.12f * FMath::Sin(X * 1.13f + Z * 0.67f) * FMath::Cos(Z * 1.07f - X * 0.31f) * FMath::Min(1.f, H);
		};

		struct FSlot
		{
			FVector P = FVector::ZeroVector;
			FVector S = FVector::OneVector;
			FRotator Rot = FRotator::ZeroRotator;
			bool bSurface = false;
		};
		TArray<FSlot> Slots;
		const float Step = 0.96f;
		const int32 NX = FMath::CeilToInt(25.f / Step), NZ = FMath::CeilToInt(18.f / Step);
		TArray<float> Tops; Tops.Init(-100.f, NX * NZ);
		TArray<TArray<int32>> Cols; Cols.SetNum(NX * NZ);
		for (int32 IX = 0; IX < NX; IX++) for (int32 IZ = 0; IZ < NZ; IZ++)
		{
			const float X = -14.f + (IX + 0.5f) * Step + Q.FRandRange(-0.12f, 0.12f);
			const float Z = -68.f + (IZ + 0.5f) * Step + Q.FRandRange(-0.12f, 0.12f);
			if (X > 11.f || Z > -50.f) continue;
			const float H = Field(X, Z);
			if (H < 0.f || BlockGrid[BaseIndex(X, Z)]) continue;
			const float Base = BaseAt(X, Z);
			float Target = PlinthTop + H;
			if (Target - Base < 0.30f)
			{
				if (H < 0.65f) continue;
				Target = Base + 0.4f;
			}
			float Cur = Base;
			const int32 K = IX * NZ + IZ;
			while (Target - Cur > 0.25f)
			{
				const float Rem = Target - Cur;
				float SY = Q.FRandRange(0.82f, 1.0f);
				if (Rem < 1.25f) SY = FMath::Clamp(Rem, 0.5f, 1.0f);
				FSlot S;
				S.S = FVector(Q.FRandRange(0.78f, 1.f), SY, Q.FRandRange(0.78f, 1.f));
				const float PX = FMath::Clamp(X + Q.FRandRange(-0.08f, 0.08f), -13.5f, 10.5f);
				const float PZ = FMath::Clamp(Z + Q.FRandRange(-0.08f, 0.08f), -67.4f, -50.8f);
				const float Tilt = Q.FRandRange(10.f, 35.f) * (Q.FRand() < 0.5f ? -1.f : 1.f);
				const float Roll = Q.FRand() < 0.45f ? Q.FRandRange(10.f, 24.f) * (Q.FRand() < 0.5f ? -1.f : 1.f) : 0.f;
				S.Rot = FRotator(Tilt, Q.FRandRange(-180.f, 180.f), Roll);
				const float Ext = 0.5f * (SY * FMath::Abs(FMath::Cos(FMath::DegreesToRadians(Tilt))) + S.S.X * FMath::Abs(FMath::Sin(FMath::DegreesToRadians(Tilt))));
				float PY = Cur + SY * 0.43f;
				if (Cols[K].Num() == 0) PY = FMath::Max(PY, Base + Ext - 0.12f);
				S.P = FVector(PX, PY, PZ);
				Cols[K].Add(Slots.Add(S));
				Cur += SY * 0.95f;
				if (Cur >= Target - 0.18f) break;
			}
			if (Cols[K].Num() > 0) Tops[K] = Cur;
		}
		TArray<int32> Surface, Buried;
		for (int32 IX = 0; IX < NX; IX++) for (int32 IZ = 0; IZ < NZ; IZ++)
		{
			const TArray<int32>& Col = Cols[IX * NZ + IZ];
			for (int32 J = 0; J < Col.Num(); J++)
			{
				FSlot& S = Slots[Col[J]];
				float FrontTop = IZ + 1 < NZ ? Tops[IX * NZ + IZ + 1] : -100.f;
				if (FrontTop < -50.f) FrontTop = BaseAt(S.P.X, S.P.Z + Step);
				S.bSurface = J == Col.Num() - 1 || S.P.Y >= FrontTop - 0.15f;
				(S.bSurface ? Surface : Buried).Add(Col[J]);
			}
		}

		// Cap pile volume at ~1000 m3 by removing the least important... (shape normally stays below it)
		double SlotVolume = 0.0;
		for (const FSlot& S : Slots) SlotVolume += S.S.X * S.S.Y * S.S.Z;
		if (SlotVolume > 985.0)
		{
			const float Scale = FMath::Pow((float)(985.0 / SlotVolume), 1.f / 3.f);
			for (FSlot& S : Slots) S.S *= FMath::Max(Scale, 0.5f);
		}

		Shuffle(Exterior);
		TArray<int32> Pool[5];
		for (int32 I : Exterior) Pool[Kind(Cubes[I].Mat)].Add(I);
		auto Take = [&](int32 K) -> int32
		{
			if (Pool[K].Num() == 0)
			{
				int32 Best = -1;
				for (int32 J = 0; J < 5; J++) if (Pool[J].Num() > 0 && (Best < 0 || Pool[J].Num() > Pool[Best].Num())) Best = J;
				if (Best < 0) return -1;
				K = Best;
			}
			return Pool[K].Pop(EAllowShrinking::No);
		};
		auto Assign = [&](int32 I, const FSlot& S)
		{
			FHqCollapseCube& C = Cubes[I];
			C.RestPos = S.P; C.RestSize = S.S; C.RestRot = S.Rot; C.Fate = 0;
		};

		Shuffle(Surface);
		Shuffle(Buried);
		const float Weights[5] = { 0.30f, 0.30f, 0.22f, 0.15f, 0.03f };
		TArray<int32> Labels;
		for (int32 K = 0; K < 5; K++)
		{
			const int32 N = K == 4 ? Surface.Num() - Labels.Num() : FMath::RoundToInt(Weights[K] * Surface.Num());
			for (int32 J = 0; J < N; J++) Labels.Add(K);
		}
		Shuffle(Labels);
		int32 Beams = 0;
		for (int32 J = 0; J < Surface.Num(); J++)
		{
			const int32 K = Labels[J];
			const int32 I = Take(K);
			if (I < 0) break;
			FSlot S = Slots[Surface[J]];
			if (K == 3 && Beams < 12 && Kind(Cubes[I].Mat) == 3)
			{
				Beams++;
				Cubes[I].bBeam = true;
				S.S = FVector(Q.FRandRange(2.f, 3.f), 0.5f, 0.5f);
				S.P.Y += 0.35f;
				S.P.Z = FMath::Min((float)S.P.Z, -51.8f);
				S.P.X = FMath::Clamp((float)S.P.X, -12.4f, 9.4f);
				S.Rot = FRotator(Q.FRandRange(20.f, 40.f) * (Q.FRand() < 0.5f ? -1.f : 1.f), Q.FRandRange(-35.f, 35.f), 0.f);
			}
			Assign(I, S);
		}
		for (int32 J : Buried)
		{
			int32 Total = 0;
			for (int32 K = 0; K < 5; K++) Total += Pool[K].Num();
			if (Total == 0) break;
			int32 N = Q.RandRange(0, Total - 1), K = 0;
			for (; K < 4; K++) { if (N < Pool[K].Num()) break; N -= Pool[K].Num(); }
			const int32 I = Take(K);
			if (I >= 0) Assign(I, Slots[J]);
		}

		// 50 loose cubes around the pile; only five in front, well off the central path.
		TArray<int32> Loose;
		for (int32 J = 0; J < 50; J++)
		{
			const int32 I = Take(Q.RandRange(0, 3));
			if (I < 0) break;
			const float Side = J % 2 == 0 ? -1.f : 1.f;
			float X, Z;
			if (J < 5) { X = Side < 0 ? Q.FRandRange(-13.f, -5.5f) : Q.FRandRange(5.5f, 12.f); Z = Q.FRandRange(-46.5f, -43.5f); } // scattered on the foreground grass, off the path
			else if (J < 38) { X = Side < 0 ? Q.FRandRange(-20.f, -14.5f) : Q.FRandRange(11.6f, 15.5f); Z = Q.FRandRange(-68.f, -50.8f); }
			else { X = Q.FRandRange(-14.f, 12.f); Z = Q.FRandRange(-70.f, -68.4f); }
			FSlot S;
			S.S = FVector(Q.FRandRange(0.5f, 0.9f), Q.FRandRange(0.5f, 0.85f), Q.FRandRange(0.5f, 0.9f));
			// Loose cubes outside the occupancy raster still use the nearest raster only if inside; otherwise ground.
			float Base = GroundY;
			if (X >= OMin.X && X < OMin.X + OX * Res && Z >= OMin.Z && Z < OMin.Z + OZ * Res) Base = BaseAt(X, Z);
			const float Tilt = Q.FRandRange(10.f, 35.f) * (Q.FRand() < 0.5f ? -1.f : 1.f);
			S.P = FVector(X, Base + S.S.Y * 0.5f, Z);
			S.Rot = FRotator(Tilt, Q.FRandRange(-180.f, 180.f), 0.f);
			Cubes[I].bLoose = true;
			Assign(I, S);
			Loose.Add(I);
		}

		TArray<int32> Left;
		for (int32 K = 0; K < 5; K++) Left.Append(Pool[K]);
		Shuffle(Left);

		for (int32 I : Exterior)
		{
			FHqCollapseCube& C = Cubes[I];
			const float X = C.Start.X, Y = C.Start.Y;
			const bool bRoof = Y > 9.6f && (C.Mat == 71 || C.Mat == 72 || C.Mat == 74 || C.Mat == 69);
			const bool bTurretTop = X < -9.8f && Y > 7.5f;
			const bool bChimTop = X > 7.4f && X < 11.4f && Y > 16.47f;
			if (bRoof || bTurretTop || bChimTop) C.Mode = 2;
			else C.Mode = Q.FRand() < 0.55f ? 1 : 0;
		}
		// Mark leftovers first as shrinking, then choose 27.5 % of launched cubes to escape.
		for (int32 I : Left) Cubes[I].Fate = 3;
		int32 Launched = 0;
		for (int32 I : Exterior) if (Cubes[I].Mode != 0) Launched++;
		int32 WantEsc = FMath::RoundToInt(0.275f * Launched);
		int32 Esc = 0;
		for (int32 I : Left)
		{
			if (Esc >= WantEsc) break;
			if (Cubes[I].Mode != 0) { Cubes[I].Fate = 2; Esc++; }
		}
		for (int32 I : Left)
		{
			if (Esc >= WantEsc) break;
			FHqCollapseCube& C = Cubes[I];
			if (C.Fate == 3 && C.Mode == 0)
			{
				C.Mode = 1; Launched++;
				WantEsc = FMath::RoundToInt(0.275f * Launched);
				C.Fate = 2; Esc++;
			}
		}

		// 60 % of launched retained cubes head toward the camera half: no target is moved beyond the front limit.
		const float GG = 18.f;
		int32 NRoof = 0, NLaunch = 0, NDrop = 0;
		for (int32 I : Exterior)
		{
			FHqCollapseCube& C = Cubes[I];
			const float X = C.Start.X, Z = C.Start.Z;
			if (C.Mode == 2)
			{
				NRoof++;
				const int32 KX = FMath::FloorToInt((X + 20.f) / 2.f), KY = FMath::FloorToInt(C.Start.Y / 2.f), KZ = FMath::FloorToInt((Z + 70.f) / 2.f);
				uint32 H = (uint32)KX * 73856093u ^ (uint32)KY * 19349663u ^ (uint32)KZ * 83492791u;
				auto NextH = [&]() -> float { H = H * 1664525u + 1013904223u; return (float)(H >> 8) / 16777216.f; };
				const FVector Center((KX + 0.5f) * 2.f - 20.f, (KY + 0.5f) * 2.f, (KZ + 0.5f) * 2.f - 70.f);
				const float Sx = Center.X < 0.f ? -1.f : 1.f;
				const float Ridge = FMath::Max(0.f, 1.f - FMath::Abs((float)Center.X) / 12.f);
				const float Dz = (KZ % 4) < 2 ? -1.f : 1.f;
				C.Bulge = FVector(0.f, 0.25f + Ridge, 0.f);
				const float Jx = NextH(), Jy = NextH(), Jz = NextH();
				const FVector Out(Sx * (1.2f + 1.3f * Ridge) + (Jx - 0.5f) * 2.2f,
					0.6f + 1.0f * Ridge + Jy * 2.8f,
					Dz * (0.7f + Jz * 1.1f));
				C.P0 = C.Start + C.Bulge + Out * 1.55f;
				C.T0 = 0.12f;
				C.LaunchTime = 0.35f;
				const FVector Local = C.Start - Center;
				C.ClusterOff = FVector(Local.X, Local.Y * 0.6f, Local.Z) * 0.65f;
			}
			else if (C.Mode == 1)
			{
				NLaunch++;
				FVector Out;
				if (FMath::Abs(X) < 2.4f && Z > -57.5f)
					Out = FVector((X < 0.f ? -1.f : 1.f) * 3.2f, 0.f, 0.f);
				else
				{
					FVector Radial;
					if (Z > -57.3f) Radial = FVector(X * 0.65f, 0.f, 3.2f);
					else if (Z < -63.f) Radial = FVector(X * 0.65f, 0.f, -3.f);
					else Radial = FVector(X >= 0.f ? 1.f : -1.f, 0.f, (Z + 60.f) * 0.2f);
					Radial = Radial.GetSafeNormal();
					Out = Radial * Q.FRandRange(2.1f, 3.7f);
				}
				Out.Y = Q.FRandRange(0.5f, 1.3f);
				C.P0 = C.Start + Out;
				C.P0.Z = FMath::Min((float)C.P0.Z, -42.f);
				C.T0 = Q.FRandRange(0.025f, 0.075f);
				C.LaunchTime = 0.25f;
			}
			else
			{
				NDrop++;
				C.P0 = C.Start;
				C.T0 = Q.FRandRange(0.15f, 0.75f);
				C.LaunchTime = C.T0;
			}

			if (C.Fate == 2)
			{
				const float U = Q.FRand();
				if (U < 0.32f) C.V0 = FVector(-Q.FRandRange(32.f, 40.f), Q.FRandRange(14.f, 24.f), -Q.FRandRange(0.f, 5.f));
				else if (U < 0.64f) C.V0 = FVector(Q.FRandRange(36.f, 44.f), Q.FRandRange(14.f, 24.f), -Q.FRandRange(0.f, 5.f));
				else if (U < 0.84f) C.V0 = FVector(Q.FRandRange(-10.f, 10.f), Q.FRandRange(34.f, 42.f), -Q.FRandRange(3.f, 9.f));
				else C.V0 = FVector(Q.FRandRange(-8.f, 8.f), Q.FRandRange(2.f, 6.f), -Q.FRandRange(25.f, 32.f));
				C.V0 *= 1.4f;
				C.RemoveTime = 3.6f;
				for (float T = C.LaunchTime; T < 3.6f; T += 0.01f)
				{
					const float A = T - C.LaunchTime;
					const FVector P = C.P0 + C.V0 * A - FVector(0.f, 0.5f * GG * A * A, 0.f);
					const FVector D = P - BlastCamera;
					const float Depth = FVector::DotProduct(D, BlastForward);
					const float SX = 0.5f + FVector::DotProduct(D, BlastRight) / FMath::Max(0.1f, Depth) / (2.f * 0.5317f * 16.f / 9.f);
					const float SY = 0.5f - FVector::DotProduct(D, BlastUp) / FMath::Max(0.1f, Depth) / (2.f * 0.5317f);
					// Behind the house: sinks below the lawn far behind the plinth.
					if (P.Y < GroundY - 0.8f || SX < -0.06f || SX > 1.06f || SY < -0.08f || SY > 1.08f)
					{
						C.RemoveTime = T;
						break;
					}
				}
				C.LandTime = C.RestTime = C.RemoveTime;
				C.Flight = FMath::Max(0.01f, C.LandTime - C.LaunchTime);
			}
			else if (C.Fate == 3)
			{
				C.RemoveTime = Q.FRandRange(1.15f, 1.6f);
				C.ShrinkStart = Q.FRandRange(0.9f, C.RemoveTime - 0.2f);
				if (C.Mode == 0) { C.T0 = Q.FRandRange(0.15f, 0.6f); C.LaunchTime = C.T0; }
				C.ShrinkStart = FMath::Max(C.ShrinkStart, C.LaunchTime);
				const FVector Target(X * 0.65f + Q.FRandRange(-3.f, 3.f), Q.FRandRange(7.f, 13.f), -64.f + Q.FRandRange(-3.f, 2.f));
				C.Flight = FMath::Max(0.3f, C.RemoveTime - C.LaunchTime);
				C.V0 = (Target - C.P0) / C.Flight;
				C.V0.Y += 0.5f * GG * C.Flight;
				C.LandTime = C.RestTime = C.RemoveTime;
			}
			else
			{
				const FVector D = C.RestPos - C.P0;
				if (C.Mode == 0)
				{
					float T = FMath::Sqrt(2.f * FMath::Max(0.5f, (float)(C.P0.Y - C.RestPos.Y)) / GG);
					T = FMath::Max(0.65f, FMath::Min(T, 1.9f - C.T0));
					C.Flight = T;
					C.V0 = D / T;
					C.V0.Y += 0.5f * GG * T;
				}
				else
				{
					const float U = Q.FRand();
					const int32 Band = U < 0.65f ? 0 : (U < 0.95f ? 1 : 2);
					const float WantSp = Band == 0 ? Q.FRandRange(12.f, 20.f) : (Band == 1 ? Q.FRandRange(20.f, 30.f) : Q.FRandRange(30.f, 38.f));
					float BestErr = 1e9f;
					for (float T = 0.35f; T <= FMath::Max(0.36f, 1.76f - C.LaunchTime); T += 0.025f)
					{
						FVector V = D / T;
						V.Y += 0.5f * GG * T;
						const float El = FMath::RadiansToDegrees(FMath::Atan2(V.Y, FMath::Sqrt(V.X * V.X + V.Z * V.Z)));
						float Err = FMath::Abs((float)V.Size() - WantSp);
						if (El < 20.f) Err += (20.f - El) * 0.5f;
						if (El > 65.f) Err += (El - 65.f) * 0.5f;
						if (Err < BestErr) { BestErr = Err; C.Flight = T; C.V0 = V; }
					}
				}
				C.LandTime = C.LaunchTime + C.Flight;
				C.RestTime = C.LandTime + 0.45f;
			}
			C.LandPos = C.RestPos;
			C.Spin = FVector(Q.FRandRange(180.f, 720.f) * (Q.FRand() < 0.5f ? -1.f : 1.f),
				Q.FRandRange(180.f, 720.f) * (Q.FRand() < 0.5f ? -1.f : 1.f),
				Q.FRandRange(120.f, 500.f) * (Q.FRand() < 0.5f ? -1.f : 1.f));
		}


		// ===== l01r1 structure: 12-18 connected chunks, slow heavy pieces, few fast fragments =====
		Chunks.Reset();
		{
			FRandomStream W(Seed + 909);
			auto IsRoof = [&](const FHqCollapseCube& C) { return C.Start.Y > 9.6f && (C.Mat == 71 || C.Mat == 72 || C.Mat == 74 || C.Mat == 69); };
			TArray<int32> RoofC, WallC;
			for (int32 I : Exterior)
			{
				const FHqCollapseCube& C = Cubes[I];
				if (C.bKeep) continue;
				if (IsRoof(C)) RoofC.Add(I); else WallC.Add(I);
			}
			// Roof groups: [0] tower roof, [1..3] gable pieces, [4..9] six roof slabs split across the width.
			TArray<TArray<int32>> Groups; Groups.SetNum(10);
			{
				TArray<int32> Rest;
				for (int32 I : RoofC)
				{
					const FHqCollapseCube& C = Cubes[I];
					if (C.Start.X < -10.4f && C.Start.Y > 15.0f) { Groups[0].Add(I); continue; }
					if (C.Start.Z > -56.0f && FMath::Abs(C.Start.X) < 4.6f && C.Start.Y > 10.0f)
					{
						Groups[C.Start.X < -1.5f ? 1 : (C.Start.X > 1.5f ? 3 : 2)].Add(I);
						continue;
					}
					Rest.Add(I);
				}
				float MinX = 1e9f, MaxX = -1e9f;
				for (int32 I : Rest) { MinX = FMath::Min(MinX, (float)Cubes[I].Start.X); MaxX = FMath::Max(MaxX, (float)Cubes[I].Start.X); }
				const float Fr[5] = { .16f, .34f, .51f, .68f, .84f };
				for (int32 I : Rest)
				{
					int32 Band = 0;
					while (Band < 5 && Cubes[I].Start.X > MinX + (MaxX - MinX) * Fr[Band]) Band++;
					Groups[4 + Band].Add(I);
				}
			}
			// Walls: chunks around front corners, window frames and side walls.
			const FVector Anchors[10] = {
				FVector(-9.6f, 4.2f, -52.6f), FVector(9.2f, 4.0f, -52.6f),   // front corners
				FVector(-5.2f, 7.6f, -52.8f), FVector(4.6f, 7.6f, -52.8f),   // upper windows
				FVector(-5.0f, 3.6f, -52.4f), FVector(4.8f, 3.6f, -52.4f),   // lower windows
				FVector(-11.6f, 5.5f, -58.f), FVector(10.6f, 5.0f, -58.5f),  // side walls
				FVector(-0.5f, 8.6f, -52.5f),                                 // centre gable base
				FVector(0.0f, 2.8f, -50.5f)                                   // porch
			};
			TArray<TArray<int32>> WGroups; WGroups.SetNum(10);
			for (int32 I : WallC)
			{
				const FHqCollapseCube& C = Cubes[I];
				int32 Best = -1; float BD = 1e9f;
				for (int32 K = 0; K < 10; K++)
				{
					const FVector D = C.Start - Anchors[K];
					const float Dist = FMath::Sqrt(D.X * D.X * 1.0f + D.Y * D.Y * 0.8f + D.Z * D.Z * 1.3f);
					if (Dist < BD) { BD = Dist; Best = K; }
				}
				if (Best >= 0 && BD < 1.9f) WGroups[Best].Add(I);
			}
			auto MakeChunk = [&](TArray<int32>& Members, bool bRoof)
			{
				if (Members.Num() < 3) return;
				FHqBlastChunk K;
				K.bRoof = bRoof;
				FVector Piv = FVector::ZeroVector;
				for (int32 I : Members) Piv += Cubes[I].Start;
				Piv /= Members.Num();
				K.Pivot0 = Piv;
				K.Members = Members;
				for (int32 I : Members) { Cubes[I].ChunkId = Chunks.Num(); Cubes[I].ChunkLocal = Cubes[I].Start - Piv; }
				Chunks.Add(K);
			};
			for (auto& Grp : Groups) MakeChunk(Grp, true);
			for (auto& Grp : WGroups) MakeChunk(Grp, false);

			// End state: every roof piece survives intact but ends lying down, touching the pile or ground.
			{
				int32 SlabJ = 0, GabJ = 0;
				for (int32 CI = 0; CI < Chunks.Num(); CI++)
				{
					FHqBlastChunk& K = Chunks[CI];
					if (!K.bRoof) continue;
					K.bSurvive = true;
					int32 PieceKind = 2;
					if (K.Pivot0.X < -10.4f && K.Pivot0.Y > 15.0f) PieceKind = 0;
					else if (K.Pivot0.Z > -56.0f && FMath::Abs(K.Pivot0.X) < 4.6f && K.Pivot0.Y > 10.0f) PieceKind = 1;
					float TX = 0.f, TZ = -57.f, Sup = 0.5f;
					if (PieceKind == 0)
					{
						K.LandQ = FQuat(FVector(0, 0, 1), FMath::DegreesToRadians(90.f)) * FQuat(FVector(0, 1, 0), FMath::DegreesToRadians(15.f));
						TX = -15.8f; TZ = -56.5f; Sup = 0.5f;
					}
					else if (PieceKind == 1)
					{
						const int32 GP = GabJ++;
						K.LandQ = FQuat(FVector(1, 0, 0), FMath::DegreesToRadians(80.f - 8.f * GP)) * FQuat(FVector(0, 1, 0), FMath::DegreesToRadians(-20.f + 18.f * GP));
						const float GX[3] = { -4.5f, 0.2f, 4.6f };
						TX = GX[FMath::Min(GP, 2)]; TZ = -53.6f - 0.8f * GP; Sup = PlinthTop * 0.6f;
					}
					else
					{
						const int32 S = SlabJ++;
						const float Extra[4] = { 6.f, -8.f, 10.f, -5.f };
						const float Yaw[4] = { 14.f, -10.f, 12.f, -16.f };
						K.LandQ = FQuat(FVector(1, 0, 0), FMath::DegreesToRadians(54.f + Extra[S % 4])) * FQuat(FVector(0, 1, 0), FMath::DegreesToRadians(Yaw[S % 4]));
						// outer left/right slabs: tip 23 deg further outward so they lean on the pile instead of standing on edge
						if (S == 0) K.LandQ = FQuat(FVector(1, 0, 0), FMath::DegreesToRadians(-30.f)) * FQuat(FVector(0, 0, 1), FMath::DegreesToRadians(50.f)) * K.LandQ;
						if (S == 5) K.LandQ = FQuat(FVector(1, 0, 0), FMath::DegreesToRadians(-45.f)) * K.LandQ;
						const float SX[6] = { -15.f, -11.f, -7.f, 7.f, 11.f, 15.f };
						const float SZ[6] = { -58.f, -54.f, -60.f, -60.f, -54.f, -58.f };
						TX = SX[S % 6]; TZ = SZ[S % 6]; Sup = 0.5f;
					}
					FVector Cen = FVector::ZeroVector;
					for (int32 I : K.Members) Cen += K.LandQ.RotateVector(Cubes[I].ChunkLocal);
					Cen /= FMath::Max(1, K.Members.Num());
					float MinY = 1e9f, MaxY = -1e9f;
					for (int32 I : K.Members)
					{
						const FVector L = K.LandQ.RotateVector(Cubes[I].ChunkLocal) - Cen;
						const FVector H = Cubes[I].Size * 0.5f;
						float Ext = 0.f;
						for (int32 Ax = 0; Ax < 3; Ax++)
						{
							FVector E = FVector::ZeroVector; E[Ax] = 1.f;
							Ext += FMath::Abs((float)K.LandQ.RotateVector(E).Y) * (float)H[Ax];
						}
						MinY = FMath::Min(MinY, (float)L.Y - Ext);
						MaxY = FMath::Max(MaxY, (float)L.Y + Ext);
					}
					K.LandPivot = FVector(TX, Sup - MinY - 0.05f, TZ) - Cen;
					for (int32 I : K.Members)
					{
						FHqCollapseCube& C = Cubes[I];
						C.Fate = 0;
						C.bLoose = false;
						C.RestSize = C.Size;
						C.ChunkRestQ = K.LandQ;
						C.RestPos = K.LandPivot + K.LandQ.RotateVector(Cubes[I].ChunkLocal);
						C.RestRot = GameToUnrealRot(K.LandQ);
					}
					UE_LOG(LogTemp, Display, TEXT("VOXEL_CHUNKS slabrest: kind=%d members=%d pivot0=(%.1f,%.1f,%.1f) target=(%.1f,%.1f) sup=%.2f height=%.2f"),
						PieceKind, K.Members.Num(), K.Pivot0.X, K.Pivot0.Y, K.Pivot0.Z, TX, TZ, Sup, MaxY - MinY);
				}
			}

			// Chunk motion.
			for (int32 CI = 0; CI < Chunks.Num(); CI++)
			{
				FHqBlastChunk& K = Chunks[CI];
				FVector Out = K.Pivot0 - BlastPoint; Out.Y = 0.f;
				if (Out.SizeSquared() < 0.01f) Out = FVector(0, 0, 1);
				Out.Normalize();
				if (K.bRoof)
				{
					K.Release = W.FRandRange(0.18f, 0.32f);
					const float Spd = W.FRandRange(2.4f, 4.8f);
					K.Vel = Out * Spd * 0.8f + FVector(0, W.FRandRange(-0.6f, 0.2f), 0);
					K.AngVel = W.FRandRange(35.f, 80.f) * (W.FRand() < 0.5f ? -1.f : 1.f);
					K.Axis = FVector(W.FRandRange(-0.4f, 0.4f), W.FRandRange(-0.3f, 0.3f), 1.f).GetSafeNormal();
				}
				else
				{
					K.Release = W.FRandRange(0.08f, 0.30f);
					const float Spd = W.FRandRange(2.5f, 4.0f);
					K.Vel = Out * Spd + FVector(0, W.FRandRange(0.5f, 1.8f), 0);
					K.AngVel = W.FRandRange(30.f, 70.f) * (W.FRand() < 0.5f ? -1.f : 1.f);
					K.Axis = FVector(W.FRandRange(-1.f, 1.f), W.FRandRange(-0.4f, 0.4f), W.FRandRange(-1.f, 1.f)).GetSafeNormal();
				}
				if (!K.bSurvive)
				{
					// land where the members' pile/loose rest positions are, on average; chunks whose members are not retained
					// fall to the pile area too.
					FVector Avg = FVector::ZeroVector; int32 N = 0;
					for (int32 I : K.Members) if (Cubes[I].Fate == 0) { Avg += Cubes[I].RestPos; N++; }
					if (N > 0) Avg /= N; else Avg = FVector(FMath::Clamp((float)K.Pivot0.X, -11.f, 8.f), PlinthTop + 2.2f, -58.f + W.FRandRange(-3.f, 3.f));
					K.LandPivot = Avg;
				}
				// solve landing time from vertical motion: pivot falls from Pivot0 (after a short sag) to LandPivot
				const float Drop = FMath::Max(0.6f, (float)(K.Pivot0.Y - K.LandPivot.Y));
				const float Vy = K.Vel.Y;
				K.LandTime = K.Release + (-Vy + FMath::Sqrt(Vy * Vy + 2.f * 18.f * Drop)) / 18.f;
				if (K.bRoof) K.LandTime += 0.12f; // sag phase
				K.LandTime = FMath::Min(K.LandTime, 2.3f);
				if (K.bRoof && K.bSurvive) K.LandTime = 1.75f;
				// horizontal velocity to reach the landing pivot
				const float Fl = FMath::Max(0.2f, K.LandTime - K.Release);
				K.Vel.X = (K.LandPivot.X - K.Pivot0.X) / Fl;
				K.Vel.Z = (K.LandPivot.Z - K.Pivot0.Z) / Fl;
				// cap horizontal speed so heavy chunks stay slow
				const float HS = FMath::Sqrt(K.Vel.X * K.Vel.X + K.Vel.Z * K.Vel.Z);
				if (HS > 4.f) { K.Vel.X *= 4.f / HS; K.Vel.Z *= 4.f / HS; }
				for (int32 I : K.Members)
				{
					FHqCollapseCube& C = Cubes[I];
					C.BreakTime = K.bSurvive ? -1.f : K.LandTime;
					if (!K.bSurvive && C.Fate != 0)
					{
						// non-retained chunk members break on impact and shrink away in the dust afterwards
						C.Fate = 3;
						C.ShrinkStart = K.LandTime + 0.25f;
						C.RemoveTime = FMath::Min(2.6f, K.LandTime + W.FRandRange(0.6f, 0.95f));
					}
					if (C.Fate == 0)
					{
						C.LandTime = K.LandTime;
						C.RestTime = FMath::Clamp(K.LandTime + W.FRandRange(0.35f, 0.8f), 1.4f, 2.4f);
						if (C.RestTime <= C.LandTime) C.RestTime = C.LandTime + 0.3f;
					}
				}
			}

			// Loose cubes: a limited set of small fast fragments, the rest medium/slow.
			TArray<int32> LooseC;
			for (int32 I : Exterior) if (Cubes[I].ChunkId < 0) LooseC.Add(I);
			Shuffle(LooseC);
			int32 Fast = 0, Med = 0, Slow = 0;
			for (int32 I : LooseC)
			{
				FHqCollapseCube& C = Cubes[I];
				const bool bSmall = C.Size.GetMax() <= 1.05f;
				FVector Target = C.RestPos;
				if (C.Fate != 0) Target = FVector(C.Start.X * 0.7f + W.FRandRange(-4.f, 4.f), PlinthTop + 1.5f, -58.f + W.FRandRange(-4.f, 3.f));
				if (C.Fate == 2)
				{
					// escaped cubes leave fast but only count as fragments if small; keep their escape velocity
					C.Mode = 1;
					continue;
				}
				const float Dist = FVector::Dist(C.Start, BlastPoint);
				if (Fast < 44 && bSmall && C.Mode != 2 && Dist < 11.f)
				{
					Fast++;
					C.Mode = 1;
					C.T0 = W.FRandRange(0.03f, 0.09f);
					C.LaunchTime = C.T0;
					C.P0 = C.Start;
					const float Want = W.FRandRange(12.f, 22.f);
					// aim up and out
					FVector Dir = C.Start - BlastPoint; Dir.Y = 0.f; Dir = Dir.GetSafeNormal();
					if (Dir.IsNearlyZero()) Dir = FVector(0, 0, 1);
					const float El = FMath::DegreesToRadians(W.FRandRange(30.f, 62.f));
					C.V0 = Dir * Want * FMath::Cos(El) + FVector(0, Want * FMath::Sin(El), 0);
					if (C.Fate == 0)
					{
						// land at its rest position: solve flight to target
						const FVector D = C.RestPos - C.P0;
						float BestErr = 1e9f;
						for (float T = 0.4f; T <= 2.2f; T += 0.025f)
						{
							FVector V = D / T; V.Y += 0.5f * 18.f * T;
							const float Err = FMath::Abs((float)V.Size() - Want);
							if (Err < BestErr) { BestErr = Err; C.Flight = T; C.V0 = V; }
						}
						C.LandTime = C.LaunchTime + C.Flight;
					}
					else
					{
						C.Flight = FMath::Max(0.3f, C.RemoveTime - C.LaunchTime);
					}
				}
				else
				{
					const bool bMedium = W.FRand() < 0.55f;
					const float Want = bMedium ? W.FRandRange(4.f, 9.f) : W.FRandRange(1.f, 4.f);
					if (bMedium) Med++; else Slow++;
					C.Mode = bMedium ? 1 : 0;
					C.T0 = bMedium ? W.FRandRange(0.06f, 0.28f) : W.FRandRange(0.18f, 0.7f);
					C.LaunchTime = C.T0;
					C.P0 = C.Start;
					if (C.Fate == 0)
					{
						const FVector D = C.RestPos - C.P0;
						float BestErr = 1e9f; C.Flight = 1.f;
						for (float T = 0.35f; T <= 2.3f; T += 0.025f)
						{
							FVector V = D / T; V.Y += 0.5f * 18.f * T;
							float Err = FMath::Abs((float)V.Size() - Want);
							if (V.Y > 9.f) Err += 3.f;
							if (Err < BestErr) { BestErr = Err; C.Flight = T; C.V0 = V; }
						}
						C.LandTime = C.LaunchTime + C.Flight;
					}
					else
					{
						FVector Dir = C.Start - BlastPoint; Dir.Y = 0.f; Dir = Dir.GetSafeNormal();
						C.V0 = Dir * Want * 0.8f + FVector(0, Want * 0.6f, 0);
						if (C.Fate == 3) C.RemoveTime = FMath::Max(C.RemoveTime, 1.2f);
					}
				}
				if (C.Fate == 0)
				{
					C.RestTime = FMath::Clamp(C.LandTime + W.FRandRange(0.3f, 0.7f), 1.4f, 2.4f);
					if (C.RestTime <= C.LandTime) C.RestTime = C.LandTime + 0.25f;
				}
				C.Spin *= 0.45f;
			}
			// Front wall and porch pieces are thrown outward toward the camera at 0.10-0.40 s.
			int32 Thrown = 0;
			for (FHqBlastChunk& K : Chunks)
			{
				if (K.bRoof || K.bSurvive || K.Pivot0.Z < -55.5f) continue;
				K.Release = W.FRandRange(0.10f, 0.22f);
				const float Side = K.Pivot0.X >= BlastPoint.X ? 1.f : -1.f;
				K.Vel = FVector(Side * W.FRandRange(1.5f, 3.5f), W.FRandRange(2.5f, 4.5f), W.FRandRange(6.f, 9.f));
				K.AngVel = W.FRandRange(60.f, 120.f) * Side;
				const float Drop = FMath::Max(0.6f, (float)(K.Pivot0.Y - K.LandPivot.Y));
				K.LandTime = FMath::Min(2.3f, K.Release + (-K.Vel.Y + FMath::Sqrt(K.Vel.Y * K.Vel.Y + 2.f * 18.f * Drop)) / 18.f);
				Thrown++;
			}
			for (int32 I : LooseC)
			{
				FHqCollapseCube& C = Cubes[I];
				if (C.bKeep || C.ChunkId >= 0) continue;
				const float Bottom = C.Start.Y - C.Size.Y * 0.5f;
				if (C.Start.Z < -53.5f || Bottom < PlinthTop - 0.05f || C.Start.Y > PlinthTop + 6.5f) continue;
				if (FMath::Abs(C.Start.X - BlastPoint.X) > 7.5f) continue;
				C.Mode = 1;
				C.T0 = W.FRandRange(0.10f, 0.28f);
				C.LaunchTime = C.T0;
				C.P0 = C.Start;
				const float Side = (C.Start.X - BlastPoint.X) / 4.f;
				C.V0 = FVector(Side * W.FRandRange(1.5f, 4.f), W.FRandRange(2.f, 6.f), W.FRandRange(6.f, 11.f));
				if (C.Fate == 0)
				{
					// retained: solve the arc so it lands on its rest position (no snap)
					C.Flight = W.FRandRange(0.9f, 1.4f);
					C.LandTime = C.LaunchTime + C.Flight;
					const FVector D = C.RestPos - C.P0;
					C.V0 = D / C.Flight; C.V0.Y += 0.5f * 18.f * C.Flight;
					C.V0.Z = FMath::Max((float)C.V0.Z, W.FRandRange(4.f, 7.f));
					C.RestTime = FMath::Clamp(C.LandTime + 0.4f, 1.4f, 2.4f);
				}
				else if (C.Fate == 3) C.RemoveTime = FMath::Max(C.RemoveTime, 1.2f);
				Thrown++;
			}
			UE_LOG(LogTemp, Display, TEXT("VOXEL_CHUNKS frontthrow: thrown=%d"), Thrown);
			{
				double VChunk = 0, VLoose = 0, VLooseKept = 0, House = 0; int32 NLoose = 0;
				for (const FHqCollapseCube& C : Cubes) { if (!C.bKeep) House += C.Size.X * C.Size.Y * C.Size.Z; }
				for (int32 I : Exterior)
				{
					const FHqCollapseCube& C = Cubes[I];
					const double V = C.Size.X * C.Size.Y * C.Size.Z;
					if (C.ChunkId >= 0) VChunk += V; else { VLoose += V; NLoose++; if (C.Fate == 0) VLooseKept += V; }
				}
				FString Ext;
				for (const FHqBlastChunk& K : Chunks)
				{
					FVector Mn(1e9), Mx(-1e9);
					for (int32 I : K.Members) { Mn = Mn.ComponentMin(Cubes[I].Start - Cubes[I].Size * 0.5f); Mx = Mx.ComponentMax(Cubes[I].Start + Cubes[I].Size * 0.5f); }
					Ext += FString::Printf(TEXT(" [%s n=%d %.1fx%.1fx%.1f]"), K.bRoof ? TEXT("R") : TEXT("W"), K.Members.Num(), Mx.X - Mn.X, Mx.Y - Mn.Y, Mx.Z - Mn.Z);
				}
				UE_LOG(LogTemp, Display, TEXT("VOXEL_CHUNKS vol: house=%.0f chunk=%.0f looseExterior=%d/%.0f (%.0f%% of house) looseRetained=%.0f%s"), House, VChunk, NLoose, VLoose, 100.0 * VLoose / FMath::Max(1.0, House), VLooseKept, *Ext);
			}
			int32 NSurv = 0; for (const FHqBlastChunk& K : Chunks) if (K.bSurvive) NSurv++;
			UE_LOG(LogTemp, Display, TEXT("VOXEL_CHUNKS: chunks=%d survive=%d fast=%d medium=%d slow=%d loose=%d"), Chunks.Num(), NSurv, Fast, Med, Slow, LooseC.Num());
		}

		double Volumes[4] = { 0, 0, 0, 0 };
		int32 Counts[4] = { 0, 0, 0, 0 };
		for (const FHqCollapseCube& C : Cubes)
		{
			if (C.bKeep) continue;
			Counts[C.Fate]++;
			Volumes[C.Fate] += C.Fate == 0 ? C.RestSize.X * C.RestSize.Y * C.RestSize.Z : C.Size.X * C.Size.Y * C.Size.Z;
		}
		int32 Mix[5] = { 0, 0, 0, 0, 0 };
		double PileVol = 0.0;
		float Peak = 0.f, MaxZ = -100.f;
		for (int32 I : Exterior)
		{
			const FHqCollapseCube& C = Cubes[I];
			if (C.Fate != 0 || C.bLoose) continue;
			PileVol += C.RestSize.X * C.RestSize.Y * C.RestSize.Z;
			Peak = FMath::Max(Peak, (float)(C.RestPos.Y + C.RestSize.Y * 0.45f));
			MaxZ = FMath::Max(MaxZ, (float)C.RestPos.Z);
		}
		// Surface mix is known from the labels only approximately if materials run out; log actual labels.
		for (int32 K : Labels) Mix[K]++;
		UE_LOG(LogTemp, Display, TEXT("VOXEL_PILE: retained=%d pileVol=%.1f peak=%.2f abovePlinth=%.2f maxZ=%.2f loose=%d beams=%d surface=%d red=%d stone=%d plaster=%d timber=%d other=%d interior=%d/%.1f escape=%d/%.1f shrink=%d/%.1f"),
			Counts[0], PileVol, Peak, Peak - PlinthTop, MaxZ, Loose.Num(), Beams, Surface.Num(), Mix[0], Mix[1], Mix[2], Mix[3], Mix[4],
			Counts[1], Volumes[1], Counts[2], Volumes[2], Counts[3], Volumes[3]);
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

FRotator FHqVoxelCollapse::GameToUnrealRot(const FQuat& Q)
{
	auto Map = [](const FVector& G) { return FVector(-G.Z, G.X, G.Y); };
	const FVector Ax = Map(Q.RotateVector(FVector(0, 0, -1)));
	const FVector Ay = Map(Q.RotateVector(FVector(1, 0, 0)));
	const FVector Az = Map(Q.RotateVector(FVector(0, 1, 0)));
	FMatrix M = FMatrix::Identity;
	M.SetAxis(0, Ax);
	M.SetAxis(1, Ay);
	M.SetAxis(2, Az);
	return M.Rotator();
}

void FHqVoxelCollapse::ChunkPose(const FHqBlastChunk& K, float T, FVector& OutPivot, FQuat& OutQ) const
{
	auto Sm = [](float X) { X = FMath::Clamp(X, 0.f, 1.f); return X * X * (3.f - 2.f * X); };
	OutQ = FQuat::Identity;
	if (K.bRoof && K.bSurvive && T > 0.8f)
	{
		FHqBlastChunk Tmp = K;
		Tmp.bSurvive = false;
		Tmp.LandTime = 1e9f;
		FVector P8; FQuat Q8;
		ChunkPose(Tmp, 0.8f, P8, Q8);
		const float A = Sm((T - 0.8f) / 0.95f);
		OutPivot = FMath::Lerp(P8, K.LandPivot, A);
		OutQ = FQuat::Slerp(Q8, K.LandQ, A);
		OutQ.Normalize();
		return;
	}
	if (T <= K.Release)
	{
		OutPivot = K.Pivot0;
		if (K.bRoof && T > 0.12f)
		{
			// ridge bulges slightly, then the piece hangs
			OutPivot.Y += 0.35f * Sm((T - 0.12f) / 0.06f);
		}
		return;
	}
	const float Age = T - K.Release;
	FVector P0 = K.Pivot0;
	if (K.bRoof) P0.Y += 0.35f;
	OutPivot = P0 + K.Vel * Age - FVector(0, 0.5f * 18.f * Age * Age, 0);
	if (K.bRoof)
	{
		// sag: the first 0.12 s drop slowly before the fall takes over
		const float Sag = 1.f - Sm(Age / 0.12f);
		OutPivot.Y += 0.5f * 18.f * Age * Age * 0.55f * Sag;
	}
	const float Ang = K.AngVel * Age * (K.bRoof ? Sm(Age / 0.25f) : 1.f);
	OutQ = FQuat(K.Axis, FMath::DegreesToRadians(Ang));
	if (T >= K.LandTime)
	{
		OutPivot = K.LandPivot;
		OutQ = K.bSurvive ? K.LandQ : OutQ;
	}
}

void FHqVoxelCollapse::SlabPose(const FHqRoofSlab& S, float T, FVector& OutPivot, float& OutAng) const
{
	const float Age = FMath::Max(0.f, T - S.Release);
	OutPivot = S.Pivot + S.Vel * Age - FVector(0, 0.5f * 18.f * Age * Age, 0);
	OutAng = S.AngVel * Age;
}

FVector FHqVoxelCollapse::SizeAt(const FHqCollapseCube& C, float T) const
{
	if (!C.bTimeline || C.bKeep) return C.Size;
	if (C.Fate == 1) return T >= C.RemoveTime ? FVector::ZeroVector : C.Size;
	if (C.Fate == 2) return T >= C.RemoveTime ? FVector::ZeroVector : C.Size;
	auto Smooth = [](float X) { X = FMath::Clamp(X, 0.f, 1.f); return X * X * (3.f - 2.f * X); };
	if (C.Fate == 3)
	{
		if (T >= C.RemoveTime) return FVector::ZeroVector;
		const float K = 1.f - Smooth((T - C.ShrinkStart) / FMath::Max(0.01f, C.RemoveTime - C.ShrinkStart));
		return C.Size * K;
	}
	if (T <= C.T0) return C.Size;
	const float Start = C.Mode == 2 ? 0.18f : C.T0;
	const float K = Smooth((T - Start) / FMath::Max(0.01f, C.LandTime - Start));
	return FMath::Lerp(C.Size, C.RestSize, K);
}

void FHqVoxelCollapse::Evaluate(const FHqCollapseCube& C, float T, FVector& OutPos, FRotator& OutRot) const
{
	if (C.bTimeline && !C.bKeep)
	{
		const float GG = 18.f;
		auto Smooth = [](float X) { X = FMath::Clamp(X, 0.f, 1.f); return X * X * (3.f - 2.f * X); };
		OutRot = FRotator::ZeroRotator;
		if (C.Fate == 1) { OutPos = C.Start; return; }
		if (C.ChunkId >= 0 && Chunks.IsValidIndex(C.ChunkId))
		{
			const FHqBlastChunk& K = Chunks[C.ChunkId];
			FVector Piv; FQuat Q;
			ChunkPose(K, T, Piv, Q);
			if (T < K.LandTime || K.bSurvive)
			{
				if (K.bSurvive && T >= K.LandTime)
				{
					// settle: small dip
					OutPos = K.LandPivot + K.LandQ.RotateVector(C.ChunkLocal);
					const float Since = T - K.LandTime;
					if (Since < 0.35f) OutPos.Y += FMath::Sin(Since / 0.35f * PI) * 0.12f;
					OutRot = GameToUnrealRot(K.LandQ);
					return;
				}
				OutPos = Piv + Q.RotateVector(C.ChunkLocal);
				OutRot = GameToUnrealRot(Q);
			}
			else
			{
				// broken on impact: cubes separate to their own rest positions
				FVector PivL; FQuat QL;
				ChunkPose(K, K.LandTime, PivL, QL);
				const FVector PBreak = PivL + QL.RotateVector(C.ChunkLocal);
				if (C.Fate == 0)
				{
					const float A = Smooth((T - K.LandTime) / FMath::Max(0.05f, C.RestTime - K.LandTime));
					OutPos = FMath::Lerp(PBreak, C.RestPos, A);
					OutPos.Y += FMath::Sin(A * PI) * 0.3f;
					OutRot = FQuat::Slerp(GameToUnrealRot(QL).Quaternion(), C.RestRot.Quaternion(), A).Rotator();
				}
				else
				{
					const float Age = T - K.LandTime;
					OutPos = PBreak + FVector(C.ChunkLocal.X, 0.f, C.ChunkLocal.Z).GetSafeNormal() * 1.5f * Age - FVector(0, 2.f * Age * Age, 0);
					OutPos.Y = FMath::Max((float)OutPos.Y, (float)(C.RestSize.Y * 0.5f + 0.5f));
					OutRot = GameToUnrealRot(QL);
				}
			}
			const float SafeC = 8.5f + 0.5f * (float)C.Size.GetMax();
			FVector FromCamC = OutPos - BlastCamera;
			if (FromCamC.Size() < SafeC) OutPos = BlastCamera + FromCamC.GetSafeNormal() * SafeC;
			return;
		}
		if (T <= C.T0 || (C.Mode == 2 && T < 0.12f)) { OutPos = C.Start; return; }
		if (C.Mode == 2 && T < 0.18f)
		{
			OutPos = C.Start + C.Bulge * Smooth((T - 0.12f) / 0.06f);
			return;
		}
		if (C.Mode != 0 && T < C.LaunchTime)
		{
			if (C.Mode == 2)
			{
				float K = (T - 0.18f) / 0.17f;
				K = 1.f - FMath::Pow(1.f - K, 1.35f);
				OutPos = FMath::Lerp(C.Start + C.Bulge, C.P0, K);
			}
			else
			{
				const float K = (T - C.T0) / FMath::Max(0.001f, C.LaunchTime - C.T0);
				OutPos = FMath::Lerp(C.Start, C.P0, K);
			}
		}
		else if (T < C.LandTime || C.Fate != 0)
		{
			const float Age = T - C.LaunchTime;
			OutPos = C.P0 + C.V0 * Age - FVector(0.f, 0.5f * GG * Age * Age, 0.f);
			if (C.Mode == 2)
			{
				const float U = FMath::Clamp(Age / FMath::Max(0.01f, C.Flight), 0.f, 1.f);
				// clusters separate into individual cubes by 0.65 s
				const float Sep = FMath::Sin(PI * FMath::Min(1.f, U * 0.5f + 0.f)) ;
				const float Grow = Smooth((T - 0.35f) / 0.30f);
				const float Fade = C.Fate == 0 ? 1.f - Smooth((U - 0.65f) / 0.35f) : 1.f;
				(void)Sep;
				OutPos += C.ClusterOff * Grow * Fade;
			}
		}
		else
		{
			const float Since = T - C.LandTime;
			OutPos = C.RestPos;
			if (Since < 0.45f)
				OutPos.Y += FMath::Abs(FMath::Sin(Since / 0.45f * PI * 2.f)) * 0.22f * (1.f - Since / 0.45f);
			OutRot = C.RestRot;
			return;
		}
		const float Age = T - (C.Mode == 2 ? 0.35f : C.T0);
		if (Age > 0.f)
		{
			const FQuat SpinQ = FRotator(C.Spin.X * Age, C.Spin.Y * Age, C.Spin.Z * Age).Quaternion();
			FQuat Result = SpinQ;
			if (C.Mode == 2 && T < 0.65f)
				Result = FQuat::Slerp(FQuat::Identity, SpinQ, Smooth((T - 0.35f) / 0.30f));
			else if (C.Mode != 2 && Age < 0.12f)
				Result = FQuat::Slerp(FQuat::Identity, SpinQ, Smooth(Age / 0.12f));
			if (C.Fate == 0)
			{
				const float BlendStart = C.LandTime - FMath::Min(0.22f, C.Flight * 0.3f);
				if (T > BlendStart)
					Result = FQuat::Slerp(Result, C.RestRot.Quaternion(), Smooth((T - BlendStart) / (C.LandTime - BlendStart)));
			}
			OutRot = Result.Rotator();
		}
		// Never allow debris into the 8 m safety radius around the camera.
		const float Safe = 8.5f + 0.5f * (float)C.Size.GetMax();
		FVector FromCam = OutPos - BlastCamera;
		if (FromCam.Size() < Safe)
			OutPos = BlastCamera + FromCam.GetSafeNormal() * Safe;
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
