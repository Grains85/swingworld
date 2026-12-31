#pragma once

// Silhouettes in metre coordinates, facing the yellow tee. Emit through the
// existing per-hole ISM batches. No independent actors, collision or ticks.
namespace HqLandmark
{
template<class PaintFn, class EmitFn>
void Build(const FHqHole& Hole, FVector2D Origin, FVector2D Axis, PaintFn Paint, EmitFn Emit)
{
	const FString& C = Hole.Course;
	const bool Block = Hole.bBlock;
	const FVector2D Across(-Axis.Y,Axis.X);
	const int32 N = Hole.Number;
	// Place a single focal point in a side third. Check the entire footprint
	// against all decks and the actual playable surface, including doglegs.
	FVector2D P;
	bool Found = false;
	float Side = 1;
	// Vary the distance down the course. Shorter fallback ranges also suit par threes.
	const float Range = 154.f + float((N-1)%5) * 7.f;
	for (float Along : {Range, 177.f, 133.f, 205.f, 112.f, 230.f, 95.f, 255.f, 84.f, 280.f})
	{
		for (float Ratio : {.30f,.355f,.42f,.47f,.49f})
		{
			for (float Sign : {-1.f,1.f})
			{
				Side = N%2 ? Sign : -Sign;
				P = Origin + Axis*Along + Across*(Side*Along*Ratio);
				if (P.X < Hole.MinX+11 || P.X > Hole.MinX+Hole.Width-11 ||
					P.Y < Hole.MinZ+11 || P.Y > Hole.MinZ+Hole.Depth-11) continue;
				const bool Afloat = C==TEXT("pirate-island") || C==TEXT("space-hop") || C==TEXT("magic-golf");
				if (!Afloat && Hole.HeightAt(P.X,P.Y) < Hole.WaterLevel+.3f) continue;
				if (Hole.IsInsideLandmarkExclusion(P.X,P.Y,9.f) || !Hole.IsClearOfPlayable(P.X,P.Y,26.f)) continue;
				Found = true;
				break;
			}
			if (Found) break;
		}
		if (Found) break;
	}
	UE_LOG(LogTemp, Display, TEXT("[HQ_STAND] landmark=%s placed=%d"), *C, int(Found));
	if (!Found) return;
	const FVector Base = Hq::ToUnreal(P.X,FMath::Max(Hole.WaterLevel, Hole.HeightAt(P.X,P.Y)),P.Y);
	const FVector2D View = (P-Origin).GetSafeNormal();
	const FRotator Yaw(0,FMath::RadiansToDegrees(FMath::Atan2(View.X,-View.Y)),0);
	// Keep the full rig at a coastal schooner scale, including distant placements.
	const double DistanceScale = FMath::Clamp(FVector2D::Distance(P,Origin)/156.,.76,1.28) * (.95 + .035*(N%4));
	const double Scale = C==TEXT("pirate-island") ? FMath::Min(1.,DistanceScale) : DistanceScale;
	const TCHAR* Orb = Block ? TEXT("Cube") : TEXT("Sphere");
	const TCHAR* Pillar = Block ? TEXT("Cube") : TEXT("Cylinder");
	const TCHAR* Box = TEXT("Cube");
	constexpr uint32 Ink=0x20304D, Ivory=0xFFF0C7, Gold=0xFFB32A, Coral=0xE73E39,
		Teal=0x138886, Aqua=0x57E3EE, Plum=0x612B83, Rose=0xFF659A, Moss=0x328451;
	auto Part = [&](const TCHAR* Shape,uint32 RGB,FVector Pos,FVector Size,double Roll=0.)
	{
		Emit(Shape,Paint(RGB),Base+Yaw.RotateVector(Pos*(100.*Scale)),Size*Scale,FRotator(0,Yaw.Yaw,Roll),false);
	};
	auto Tier = [&](uint32 RGB,double Z,double Width,double Height)
	{
		Part(Pillar,RGB,{0,0,Z},{Width,Width,Height});
	};
	auto Arc = [&](uint32 RGB,double Z,double Radius,double Thickness,int Count,double Span,double Tilt)
	{
		for (int I=0;I<Count;++I)
		{
			const double A = Tilt + Span*((I+.5)/Count-.5);
			const double R = FMath::DegreesToRadians(A);
			Part(Block ? Box : Orb,RGB,{0,Radius*FMath::Sin(R),Z+Radius*FMath::Cos(R)},
				{Thickness,Radius*FMath::DegreesToRadians(Span)/Count*1.35,Thickness},Block ? 0. : A);
		}
	};
	// Ground the large silhouettes with a broad, two-tone skirt.
	if (C==TEXT("robot-golf") || C==TEXT("cliff-coast") || C==TEXT("zombie-garden") || C==TEXT("old-heath"))
	{
		Tier(Ink,-2,18,6);
		Tier(C==TEXT("cliff-coast") ? Ivory : Moss,1,16,1.4);
	}
	if (C==TEXT("robot-golf"))
	{
		// A maintenance robot, with an enamel visor and a raised articulated claw.
		for (double S : {-1.,1.})
		{
			Part(Pillar,Ink,{0,S*3,4},{4,4,14});
			Part(Orb,Teal,{0,S*7,16},{5,5,5});
			Part(Pillar,Gold,{0,S*9,16+S*4},{3,3,9});
			Part(Orb,Ink,{0,S*9,16+S*9},{4,4,4});
		}
		Tier(Teal,13,12,11); Tier(Gold,12,12.4,1.3);
		Part(Orb,Ivory,{0,0,23},{12,17,12});
		Part(Orb,Ink,{-4,0,23},{6,14,7});
		for (double S : {-1.,1.}) Part(Orb,Aqua,{-7,S*3,23},{1,2.4,3});
		Tier(Ink,30,.7,5); Tier(Coral,33,2.3,2.3);
	}
	else if (C==TEXT("space-hop"))
	{
		// Tilted orbital plane with real front and back arcs around the planet.
		if (Block)
		{
			for(int K=-4;K<=4;++K)
			{
				const double W=2.*FMath::Sqrt(85.-4.*K*K);
				Part(Box,K==-1 || K==2 ? 0xAD5AD2 : Plum,{0,0,31.+K*2},{W,W,2.1});
			}
		}
		else Part(Orb,Plum,{0,0,31},{17,17,17});
		for (int I=0;I<48;++I)
		{
			const double A=I*UE_DOUBLE_PI/24.;
			const double Y=14*FMath::Sin(A);
			Part(Orb,I%6 ? Gold : Ivory,{12*FMath::Cos(A),Y,31+Y*.36},{2.5,2.5,1.2});
		}
		Part(Orb,Aqua,{-2,-12,40},{4,4,4});
	}
	else if (C==TEXT("giant-garden"))
	{
		for (int I=-1;I<=1;++I)
		{
			const double H=I==0 ? 28 : 19+I*3;
			Part(Pillar,Moss,{0,I*9.,H/2-1},{1.5,1.5,H+3});
			for (int J=0;J<10;++J)
			{
				const double A=J*36.;
				Part(Orb,I==0 ? Gold : Rose,FVector(0,I*9.,H)+FRotator(0,0,A).RotateVector({0,0,4}),{2.6,3,5.5},A);
			}
			Part(Orb,I ? Ivory : 0x893927,{-1,9.*I,H},{3.5,6,6});
			Part(Orb,Moss,{0,9.*I+2,H-10},{3,7,2},-25);
		}
	}
	else if (C==TEXT("dino-safari"))
	{
		for (int I=0;I<10;++I) Tier(I==9 ? Coral : (I%3 ? 0x634756 : 0x873E39),I*3.,29-I*2.35,4.5);
		for (int I=0;I<5;++I)
			Part(Orb,I%2 ? 0xAC8071 : 0xDEC6A5,{0,I*1.7,30+I*3.4},{4.+I,4.+I,5.+I});
		for (int I=0;I<7;++I) Part(Orb,Gold,{-4.-I*.9,2.*FMath::Sin(double(I)),26.-I*2.4},{2.6,2.8,4});
	}
	else if (C==TEXT("cliff-coast"))
	{
		for (int I=0;I<6;++I) Tier(I%2 ? Coral : Ivory,2.+I*4,10.-I*.7,4.2);
		Tier(Ink,24.5,10,1.4); Tier(Gold,27,6,4); Tier(Ink,29,8,1);
		Part(Orb,Coral,{0,0,30},{8,8,4}); Tier(Ink,33,.6,3);
		for (int I=0;I<8;++I) Part(Pillar,Ink,{3*FMath::Cos(I*.785),3*FMath::Sin(I*.785),27},{.35,.35,4});
	}
	else if (C==TEXT("candy-land"))
	{
		Tier(0xB74C75,6,14,16);
		for (int I=0;I<5;++I) Part(Orb,I%2 ? Ivory : Rose,{0,0,14.+I*3},{20.-I*3,20.-I*3,8},I%2 ? 6 : -6);
		Part(Orb,Coral,{0,0,31},{6,6,6}); Part(Pillar,Moss,{0,1,35},{.65,.65,5},28);
		for (int I=-3;I<=3;++I) Part(Orb,I%2 ? Aqua : Gold,{-9.+FMath::Abs(I),I*2.,14.+I%3},{1,1,2},I*25.);
	}
	else if (C==TEXT("pirate-island"))
	{
		Tier(0x623936,14,1.3,32);
		for(int I=0;I<3;++I) Part(Orb,I==2 ? Gold : 0x69312A,{0,0,I*2.},{9,16.+I*4,2.5});
		for (int I=0;I<3;++I)
		{
			const double W=21.-I*4;
			Part(Box,Ink,{0,0,13.+I*7},{1,W,1});
			for (int J=-2;J<=2;++J)
				Part(Orb,J%2 ? Coral : Ivory,{-2.+J*J*.4,J*W*.19,9.5+I*7},{2.2,W*.22,6.6});
		}
		Part(Box,Ink,{0,3,30},{.6,7,4}); Part(Orb,Ivory,{-.4,3,30},{.6,2.6,2.6});
	}
	else if (C==TEXT("horse-golf") || C==TEXT("autumn-ridge"))
	{
		// Festival balloon with a suspended wicker gondola.
		const bool Horse=C==TEXT("horse-golf");
		if (Block)
		{
			for (int K=-3;K<=3;++K)
			{
				const double W=15.-K*K;
				Part(Box,K==0 || K==2 ? Ivory : Horse ? Teal : Coral,{0,0,32.+K*2},{W,W,2.1});
			}
		}
		else
		for (int I=0;I<12;++I)
		{
			const double A=I*UE_DOUBLE_PI/6;
			Part(Orb,I%2 ? (Horse ? Ivory : Gold) : (Horse ? Teal : Coral),
				{5*FMath::Cos(A),5*FMath::Sin(A),32},{5,5,15});
		}
		Tier(Horse ? Teal : Coral,25,7,3); Tier(0x744137,19,4,3);
		for (double S : {-1.,1.}) Part(Box,Ink,{0,S*1.6,22},{.25,.25,4});
		if (Horse)
		{
			Arc(Gold,32,10.5,2.2,28,270,180);
			for (double S : {-1.,1.}) Part(Box,Gold,{0,S*7.7,39.4},{3,3.8,1.8});
		}
	}
	else if (C==TEXT("old-heath"))
	{
		// Weathered dolmen and two smaller pairs of standing stones.
		for (int I=-1;I<=1;++I)
		{
			const double H=I==0 ? 24 : 14+I*3;
			for (double S : {-1.,1.}) Part(Box,0x645B73,{0,I*10.+S*3,H*.5-1},{4,3.8,H+3},S*3);
			Part(Box,0x9E8E91,{0,I*10.,H+1},{5.4,11,3.4},I*6.);
		}
	}
	else if (C==TEXT("zombie-garden"))
	{
		Tier(Moss,8,8,19);
		for (int I=-3;I<=3;++I) Part(Orb,I%2 ? 0xF56813 : 0xF79120,{0,I*2.3,21},{16.-I*I,6,17.-I*I*.6});
		Part(Pillar,Moss,{0,0,31},{3,3,6},18);
		for (double S : {-1.,1.}) Part(Box,Ink,{-7.7,S*3,23},{1,3,3},45.);
		Part(Box,Ink,{-7.9,0,18.8},{1,8,1.5});
	}
	else if (C==TEXT("magic-golf"))
	{
		Arc(Gold,28,12,.95,48,360,0);
		for (int I=-1;I<=1;++I)
		{
			const double H=I ? 9 : 17;
			Part(Orb,I ? Aqua : Plum,{0,I*5.,27},{6,5,H},I*17.);
			Part(Orb,Ivory,{-2,I*5.,30},{2,1.2,H*.4},I*17.);
		}
	}
	else if (C==TEXT("block-valley"))
	{
		for (double S : {-1.,1.})
		{
			for (int I=0;I<6;++I) Part(Pillar,I%2 ? 0xB46044 : 0xEA9651,{0,S*9,I*4.},{11.-I,11.-I,5});
			Part(Orb,Moss,{0,S*9,23},{9,9,3});
		}
		Part(Box,0xA85844,{0,0,20},{6,21,4});
		for (int I=-3; I<=3; ++I)
			Part(Orb,I%2 ? Ivory : Aqua,{-4.,I*1.8,1.5},{3,3,2.+I%2});
		for (int I=-2;I<=2;++I) Part(Orb,I%2 ? Aqua : Teal,{-3.,I*2.,9},{2,2.4,24});
	}
	else if (C==TEXT("block-kingdom"))
	{
		for (int I=-1;I<=1;++I)
		{
			const double H=I ? 20 : 29;
			Part(Pillar,Ivory,{0,I*8.,H*.5-1},{8,8,H+3});
			Part(Box,Ink,{-4,I*8.,H-4},{.6,1.6,4});
			for (int J=0;J<5;++J) Part(Pillar,0x363A99,{0,I*8.,H+1+J*1.6},{11.-J*2,11.-J*2,1.8});
			Part(Orb,Gold,{0,I*8.,H+9},{2,2,2});
			Part(Pillar,Gold,{0,I*8.,H},{9,9,.7});
			Part(Box,Coral,{0,I*8.+2,H+9},{.6,4,2});
			Part(Box,0x345692,{-4,I*8.,H-10},{.5,2.4,6});
			Part(Box,Gold,{-4.4,I*8.,H-10},{.3,1.3,1.3},45);
		}
	}
}
}
