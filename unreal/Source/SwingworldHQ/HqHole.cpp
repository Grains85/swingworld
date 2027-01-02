#include "HqHole.h"

#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace
{
	FVector3f Vec(const TSharedPtr<FJsonObject>& O, const TCHAR* Name)
	{
		const TArray<TSharedPtr<FJsonValue>>* A = nullptr;
		if (!O->TryGetArrayField(Name, A) || A->Num() < 3) return FVector3f::ZeroVector;
		return FVector3f((float)(*A)[0]->AsNumber(), (float)(*A)[1]->AsNumber(), (float)(*A)[2]->AsNumber());
	}

	template <typename T>
	bool Blob(const TSharedPtr<FJsonObject>& Blobs, const TCHAR* Name, const TArray<uint8>& Bytes, int64 Start, TArray<T>& Out)
	{
		const TSharedPtr<FJsonObject>* B = nullptr;
		if (!Blobs->TryGetObjectField(Name, B)) return false;
		const int64 At = Start + (int64)(*B)->GetNumberField(TEXT("at"));
		const int64 Count = (int64)(*B)->GetNumberField(TEXT("count"));
		if (At < Start || Count < 0 || At + Count * (int64)sizeof(T) > Bytes.Num()) return false;
		Out.SetNumUninitialized((int32)Count);
		FMemory::Memcpy(Out.GetData(), Bytes.GetData() + At, Count * sizeof(T));
		return true;
	}
}

bool FHqHole::Read(const TArray<uint8>& Bytes, FString& Error)
{
	if (Bytes.Num() < 8 || FMemory::Memcmp(Bytes.GetData(), "SWHQ", 4) != 0)
	{
		Error = TEXT("not a hole");
		return false;
	}
	uint32 Length = 0;
	FMemory::Memcpy(&Length, Bytes.GetData() + 4, 4);
	if (8 + (int64)Length > Bytes.Num())
	{
		Error = TEXT("cut short");
		return false;
	}
	const FUTF8ToTCHAR Text((const ANSICHAR*)(Bytes.GetData() + 8), (int32)Length);
	TSharedPtr<FJsonObject> O;
	const TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(FString::ConstructFromPtrSize(Text.Get(), Text.Length()));
	if (!FJsonSerializer::Deserialize(Reader, O) || !O.IsValid() || (int32)O->GetNumberField(TEXT("v")) != 1)
	{
		Error = TEXT("another version");
		return false;
	}
	Key = O->GetStringField(TEXT("key"));
	Course.Reset();
	O->TryGetStringField(TEXT("course"), Course);
	Number = (int32)O->GetNumberField(TEXT("hole"));
	double ParVal = 4.0;
	Par = O->TryGetNumberField(TEXT("par"), ParVal) ? FMath::Clamp((int32)ParVal, 3, 6) : 4;
	bAutumn = O->GetBoolField(TEXT("autumn"));
	bBlock = false;
	O->TryGetBoolField(TEXT("block"), bBlock);
	bHeightsSculpted = false;
	O->TryGetBoolField(TEXT("heightsSculpted"), bHeightsSculpted);
	if (Key.Contains(TEXT("/block/"))) bBlock = true;
	bCartoon = false;
	O->TryGetBoolField(TEXT("cartoon"), bCartoon);
	if (Key.Contains(TEXT("/cartoon"))) bCartoon = true;
	bSummerStudy = false;
	if (Course == TEXT("autumn-ridge") && Number == 1 && !bAutumn && !bCartoon && !bBlock)
		O->TryGetBoolField(TEXT("summerStudy"), bSummerStudy);
	Season = FSeasonDesign();
	const TSharedPtr<FJsonObject>* Design = nullptr;
	if (!bCartoon && !bBlock && O->TryGetObjectField(TEXT("seasonDesign"), Design) && Design && Design->IsValid())
	{
		auto Tone = [&](const TCHAR* Name)
		{
			const auto V = Vec(*Design,Name);
			return FLinearColor(FMath::Clamp(V.X,.5f,1.5f),FMath::Clamp(V.Y,.5f,1.5f),FMath::Clamp(V.Z,.5f,1.5f));
		};
		Season.Rough = Tone(TEXT("rough"));
		Season.Sand = Tone(TEXT("sand"));
		Season.Elevation = FMath::Clamp(float((*Design)->GetNumberField(TEXT("elevation"))),35.f,60.f);
		Season.Bearing = float((*Design)->GetNumberField(TEXT("bearing")));
		Season.Kelvin = FMath::Clamp(float((*Design)->GetNumberField(TEXT("kelvin"))),4800.f,6600.f);
		Season.Deciduous = FMath::Clamp(float((*Design)->GetNumberField(TEXT("deciduous"))),0.f,1.f);
		Season.Wind = FMath::Clamp(float((*Design)->GetNumberField(TEXT("wind"))),0.f,1.f);
		Season.Active = true;
	}
	Arch = FHqArch();
	const TSharedPtr<FJsonObject>* ArchObj = nullptr;
	if (O->TryGetObjectField(TEXT("arch"), ArchObj) && ArchObj && (*ArchObj).IsValid())
	{
		(*ArchObj)->TryGetStringField(TEXT("zone"), Arch.Zone);
		(*ArchObj)->TryGetStringField(TEXT("elevationStory"), Arch.ElevationStory);
		double V = 0.0;
		if ((*ArchObj)->TryGetNumberField(TEXT("openness"), V)) Arch.Openness = FMath::Clamp((float)V, 0.f, 1.f);
		if ((*ArchObj)->TryGetNumberField(TEXT("rockOutcropDensity"), V)) Arch.RockOutcropDensity = FMath::Clamp((float)V, 0.f, 1.f);
		if ((*ArchObj)->TryGetNumberField(TEXT("fescueProminence"), V)) Arch.FescueProminence = FMath::Clamp((float)V, 0.f, 1.f);
		(*ArchObj)->TryGetStringField(TEXT("bunkerStyle"), Arch.BunkerStyle);
		(*ArchObj)->TryGetStringField(TEXT("waterShoreline"), Arch.WaterShoreline);
		(*ArchObj)->TryGetStringField(TEXT("clubhouseSide"), Arch.ClubhouseSide);
		if ((*ArchObj)->TryGetNumberField(TEXT("mountainBackdrop"), V)) Arch.MountainBackdrop = FMath::Clamp((float)V, 0.f, 1.f);
		if ((*ArchObj)->TryGetNumberField(TEXT("autumnAccent"), V)) Arch.AutumnAccent = FMath::Clamp((float)V, 0.f, 1.f);
		const TArray<TSharedPtr<FJsonValue>>* Feats = nullptr;
		if ((*ArchObj)->TryGetArrayField(TEXT("signatureFeatures"), Feats) && Feats)
		{
			for (const TSharedPtr<FJsonValue>& FV : *Feats) if (FV.IsValid()) Arch.SignatureFeatures.Add(FV->AsString());
		}
	}
	Sun = Vec(O, TEXT("sun"));
	Tee = Vec(O, TEXT("tee"));
	SkyRoutes[0] = Vec(O, TEXT("skyWide"));
	SkyRoutes[1] = Vec(O, TEXT("skyHigh"));
	Pin = Vec(O, TEXT("pin"));
	auto ReadMarkers = [&](const TCHAR* Field, TArray<FHqTeeMarker>& Out)
	{
		Out.Reset();
		const TArray<TSharedPtr<FJsonValue>>* TeesArr = nullptr;
		if (O->TryGetArrayField(Field, TeesArr) && TeesArr)
		{
			for (const TSharedPtr<FJsonValue>& V : *TeesArr)
			{
				const TSharedPtr<FJsonObject>* TO = nullptr;
				if (!V.IsValid() || !V->TryGetObject(TO) || !TO || !(*TO).IsValid()) continue;
				FHqTeeMarker M;
				(*TO)->TryGetStringField(TEXT("id"), M.Id);
				M.Pos.X = (float)(*TO)->GetNumberField(TEXT("x"));
				M.Pos.Y = (float)(*TO)->GetNumberField(TEXT("y"));
				M.Pos.Z = (float)(*TO)->GetNumberField(TEXT("z"));
				M.Heading = (float)(*TO)->GetNumberField(TEXT("heading"));
				M.Ahead = (float)(*TO)->GetNumberField(TEXT("ahead"));
				Out.Add(M);
			}
		}
	};
	ReadMarkers(TEXT("tees"), Tees);
	ReadMarkers(TEXT("playerTees"), PlayerTees);
	Bridge = FHqBridge();
	const TSharedPtr<FJsonObject>* BridgeObj = nullptr;
	if (O->TryGetObjectField(TEXT("bridge"), BridgeObj) && BridgeObj && (*BridgeObj).IsValid())
	{
		Bridge.bValid = true;
		Bridge.Ax = (float)(*BridgeObj)->GetNumberField(TEXT("ax"));
		Bridge.Az = (float)(*BridgeObj)->GetNumberField(TEXT("az"));
		Bridge.Ay = (float)(*BridgeObj)->GetNumberField(TEXT("ay"));
		Bridge.Bx = (float)(*BridgeObj)->GetNumberField(TEXT("bx"));
		Bridge.Bz = (float)(*BridgeObj)->GetNumberField(TEXT("bz"));
		Bridge.By = (float)(*BridgeObj)->GetNumberField(TEXT("by"));
		(*BridgeObj)->TryGetBoolField(TEXT("jetty"), Bridge.bJetty);
	}
	StrategicTrees.Reset();
	const TArray<TSharedPtr<FJsonValue>>* StArr = nullptr;
	if (O->TryGetArrayField(TEXT("strategicTrees"), StArr) && StArr)
	{
		for (const TSharedPtr<FJsonValue>& V : *StArr)
		{
			const TSharedPtr<FJsonObject>* SO = nullptr;
			if (!V.IsValid() || !V->TryGetObject(SO) || !SO || !(*SO).IsValid()) continue;
			FHqStrategicTree ST;
			ST.X = (float)(*SO)->GetNumberField(TEXT("x"));
			ST.Y = (float)(*SO)->GetNumberField(TEXT("y"));
			ST.Z = (float)(*SO)->GetNumberField(TEXT("z"));
			ST.Height = (float)(*SO)->GetNumberField(TEXT("height"));
			(*SO)->TryGetStringField(TEXT("kind"), ST.Kind);
			StrategicTrees.Add(ST);
		}
	}
	SetPieces.Reset();
	{
		const TArray<TSharedPtr<FJsonValue>>* SpArr = nullptr;
		if (O->TryGetArrayField(TEXT("setPieces"), SpArr) && SpArr)
		{
			for (const TSharedPtr<FJsonValue>& V : *SpArr)
			{
				const TSharedPtr<FJsonObject>* SO = nullptr;
				if (!V.IsValid() || !V->TryGetObject(SO) || !SO || !(*SO).IsValid()) continue;
				SetPieces.Add(FVector3f((float)(*SO)->GetNumberField(TEXT("x")), (float)(*SO)->GetNumberField(TEXT("z")), (float)(*SO)->GetNumberField(TEXT("r"))));
			}
		}
	}
	WaterLevel = (float)O->GetNumberField(TEXT("waterLevel"));
	TeeHeading = (float)O->GetNumberField(TEXT("teeHeading"));
	PlantFloats = (int32)O->GetNumberField(TEXT("plantFloats"));
	const TSharedPtr<FJsonObject> Rect = O->GetObjectField(TEXT("rect"));
	MinX = (float)Rect->GetNumberField(TEXT("minX"));
	MinZ = (float)Rect->GetNumberField(TEXT("minZ"));
	Width = (float)Rect->GetNumberField(TEXT("width"));
	Depth = (float)Rect->GetNumberField(TEXT("depth"));
	const TSharedPtr<FJsonObject> Grid = O->GetObjectField(TEXT("grid"));
	Nx = (int32)Grid->GetNumberField(TEXT("nx"));
	Nz = (int32)Grid->GetNumberField(TEXT("nz"));
	const TSharedPtr<FJsonObject> Surface = O->GetObjectField(TEXT("surface"));
	SurfaceRes = (int32)Surface->GetNumberField(TEXT("res"));
	FringeNorm = (float)Surface->GetNumberField(TEXT("fringeNorm"));
	const TSharedPtr<FJsonObject> Land = O->GetObjectField(TEXT("apron"));
	ApronAround = (int32)Land->GetNumberField(TEXT("around"));
	bMeasuredApron = false;
	Land->TryGetBoolField(TEXT("measured"), bMeasuredApron);
	ApronRings = (int32)Land->GetNumberField(TEXT("rings"));
	PlantNames.Reset();
	for (const TSharedPtr<FJsonValue>& Name : O->GetArrayField(TEXT("plants"))) PlantNames.Add(Name->AsString());

	const TSharedPtr<FJsonObject> Blobs = O->GetObjectField(TEXT("blobs"));
	const int64 Start = 8 + (int64)Length;
	const bool bRead = Blob(Blobs, TEXT("heights"), Bytes, Start, Heights) && Blob(Blobs, TEXT("surfaceA"), Bytes, Start, SurfaceA)
		&& Blob(Blobs, TEXT("surfaceB"), Bytes, Start, SurfaceB) && Blob(Blobs, TEXT("apron"), Bytes, Start, Apron) && Blob(Blobs, TEXT("plants"), Bytes, Start, Plants);
	Woodland.Reset();
	if (bSummerStudy && Blobs->HasField(TEXT("woodland")) &&
		(!Blob(Blobs, TEXT("woodland"), Bytes, Start, Woodland) ||
		 Woodland.Num() != (int64(SurfaceRes) * SurfaceRes + 7) / 8))
	{
		Error = TEXT("Invalid woodland mask");
		return false;
	}
	CollisionRadii.Reset();
	const TArray<TSharedPtr<FJsonValue>>* Radii = nullptr;
	if (IsReferenceStand() && O->TryGetArrayField(TEXT("collisionRadii"), Radii))
	{
		if (PlantFloats < 12 || Radii->Num() != Plants.Num()/PlantFloats)
		{
			Error = TEXT("collision radii do not match the plant records");
			return false;
		}
		for (const TSharedPtr<FJsonValue>& Value : *Radii)
		{
			double Metres = 0;
			if (!Value->TryGetNumber(Metres) || !FMath::IsFinite(Metres) || Metres < 0 || Metres > 100)
			{
				Error = TEXT("invalid tree radius");
				return false;
			}
			CollisionRadii.Add(float(Metres));
		}
	}
	if (!bRead || Nx < 2 || Nz < 2 || PlantFloats < 12 || Heights.Num() != Nx * Nz || SurfaceA.Num() != SurfaceRes * SurfaceRes * 4
		|| SurfaceB.Num() != SurfaceA.Num() || Apron.Num() != ApronAround * ApronRings * 3)
	{
		Error = TEXT("the numbers do not add up");
		return false;
	}
	return true;
}

float FHqHole::HeightAt(float X, float Z) const
{
	if (Nx < 2 || Nz < 2 || Width <= 1e-4f || Depth <= 1e-4f || Heights.Num() < Nx * Nz)
	{
		return 0.f;
	}
	if (!FMath::IsFinite(X) || !FMath::IsFinite(Z))
	{
		return 0.f;
	}
	const float U = FMath::Clamp((X - MinX) / Width, 0.f, 1.f) * (float)(Nx - 1);
	const float V = FMath::Clamp((Z - MinZ) / Depth, 0.f, 1.f) * (float)(Nz - 1);
	const int32 I = FMath::Clamp((int32)U, 0, Nx - 2);
	const int32 J = FMath::Clamp((int32)V, 0, Nz - 2);
	const int32 Idx = J * Nx + I;
	if (Idx < 0 || Idx + Nx + 1 >= Heights.Num())
	{
		return 0.f;
	}
	const float A = FMath::Clamp(U - (float)I, 0.f, 1.f);
	const float B = FMath::Clamp(V - (float)J, 0.f, 1.f);
	const float* H = Heights.GetData() + Idx;
	return FMath::Lerp(FMath::Lerp(H[0], H[1], A), FMath::Lerp(H[Nx], H[Nx + 1], A), B);
}

bool FHqHole::SampleSurface(float X, float Z, FSurfaceSample& Out) const
{
	if (SurfaceRes < 2 || Width <= 1e-4f || Depth <= 1e-4f) return false;
	const float U = (X - MinX) / Width;
	const float V = (Z - MinZ) / Depth;
	if (U <= 0.005f || U >= 0.995f || V <= 0.005f || V >= 0.995f) return false;
	const int32 Col = FMath::Clamp(FMath::FloorToInt(U * SurfaceRes), 0, SurfaceRes - 1);
	const int32 Row = FMath::Clamp(FMath::FloorToInt(V * SurfaceRes), 0, SurfaceRes - 1);
	const int32 I = (Row * SurfaceRes + Col) * 4;
	if (I + 3 >= SurfaceA.Num() || I + 1 >= SurfaceB.Num()) return false;
	Out.Fairway = (SurfaceA[I] - 128) / 10.f;
	Out.Green   = SurfaceA[I + 1] / 100.f;
	Out.Bunker  = SurfaceA[I + 2] / 100.f;
	Out.Tee     = (SurfaceA[I + 3] - 128) / 10.f;
	Out.Water   = SurfaceB[I + 1] / 100.f;
	return true;
}

bool FHqHole::IsClearOfPlayable(float X, float Z, float MarginM) const
{
	const FVector2D P(X, Z);
	const FVector2D T(Tee.X, Tee.Z);
	const FVector2D G(Pin.X, Pin.Z);
	const float EffMargin = FMath::Max(MarginM, 12.f);

	// Clear active tee and EVERY tee box on the hole (red/yellow/white/blue/championship)
	if (FVector2D::Distance(P, T) < EffMargin + 14.f) return false;
	for (const FHqTeeMarker& Tm : Tees)
	{
		const FVector2D TmXZ(Tm.Pos.X, Tm.Pos.Z);
		if (FVector2D::Distance(P, TmXZ) < EffMargin + 14.f) return false;
		const FVector2D ClosestTm = FMath::ClosestPointOnSegment2D(P, TmXZ, G);
		if (FVector2D::Distance(P, ClosestTm) < FMath::Max(EffMargin, 22.f)) return false;
	}

	// Clear green + behind-green apron (40m deep, 26m half-width) so greens always breathe cleanly
	if (FVector2D::Distance(P, G) < EffMargin + 22.f) return false;
	const FVector2D Fwd = (G - T).GetSafeNormal();
	if (!Fwd.IsNearlyZero())
	{
		const FVector2D Right(-Fwd.Y, Fwd.X);
		const FVector2D RelPin = P - G;
		const float AlongPin = FVector2D::DotProduct(RelPin, Fwd);
		const float LatPin = FMath::Abs(FVector2D::DotProduct(RelPin, Right));
		if (AlongPin >= -12.f && AlongPin <= 40.f + EffMargin * 0.5f && LatPin < FMath::Max(EffMargin, 26.f))
			return false;
	}

	const FVector2D Closest = FMath::ClosestPointOnSegment2D(P, T, G);
	if (FVector2D::Distance(P, Closest) < FMath::Max(EffMargin, 22.f)) return false;

	// Direct surface check (dogleg-aware via baked fairway/tee/green/bunker distance fields)
	const float Direct = FMath::Min(EffMargin, 11.5f);
	FSurfaceSample S;
	if (SampleSurface(X, Z, S))
	{
		if (S.Fairway < Direct || S.Tee < Direct || S.Green < 1.35f || S.Bunker < 1.25f) return false;
	}

	// Concentric 12-direction footprint scan (catches large cliff/gorge footprints and dogleg bends)
	static const FVector2D Dirs[] = {
		{1.f, 0.f}, {-1.f, 0.f}, {0.f, 1.f}, {0.f, -1.f},
		{0.866f, 0.5f}, {-0.866f, 0.5f}, {0.866f, -0.5f}, {-0.866f, -0.5f},
		{0.5f, 0.866f}, {-0.5f, 0.866f}, {0.5f, -0.866f}, {-0.5f, -0.866f}
	};
	auto HitsPlayable = [this](const FVector2D& Q) -> bool
	{
		FSurfaceSample C;
		return SampleSurface(Q.X, Q.Y, C) &&
			(C.Fairway <= 3.0f || C.Tee <= 3.0f || C.Green < 1.22f || C.Bunker < 1.12f);
	};
	if (HitsPlayable(P)) return false;
	const float R1 = EffMargin * 0.35f;
	const float R2 = EffMargin * 0.70f;
	const float R3 = EffMargin;
	for (const FVector2D& D : Dirs)
	{
		if (HitsPlayable(P + D * R1) || HitsPlayable(P + D * R2) || HitsPlayable(P + D * R3)) return false;
	}
	return true;
}

bool FHqHole::IsInsideLandmarkExclusion(float X, float Z, float PadM) const
{
	for (const FVector3f& E : LandmarkExclusions)
	{
		const float R = E.Z + PadM;
		if (FMath::Square(X - E.X) + FMath::Square(Z - E.Y) < R * R) return true;
	}
	return false;
}

bool FHqHole::FindClearLandmarkSpot(const FVector2D& DesiredXZ, const FVector2D& PushDir, float MarginM, FVector2D& OutXZ, float MaxPushM) const
{
	FVector2D Dir = PushDir.GetSafeNormal();
	if (Dir.IsNearlyZero())
		Dir = (DesiredXZ - FVector2D(Tee.X + Pin.X, Tee.Z + Pin.Z) * 0.5f).GetSafeNormal();
	if (Dir.IsNearlyZero()) Dir = FVector2D(1.f, 0.f);
	const FVector2D Side(-Dir.Y, Dir.X);

	for (float Push = 0.f; Push <= MaxPushM; Push += 6.f)
	{
		for (const float Lat : { 0.f, 14.f, -14.f, 28.f, -28.f })
		{
			const FVector2D Q = DesiredXZ + Dir * Push + Side * Lat;
			if (IsClearOfPlayable(Q.X, Q.Y, MarginM) && !IsInsideLandmarkExclusion(Q.X, Q.Y, MarginM * 0.5f))
			{
				OutXZ = Q;
				return true;
			}
		}
	}
	OutXZ = DesiredXZ;
	return false;
}
