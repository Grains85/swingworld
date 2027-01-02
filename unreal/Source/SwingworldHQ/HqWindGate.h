#pragma once

// Natural waterfalls use one translucent mesh, with the same animated
// filaments and spray as the other courses. Trace the visible grid edge
// rather than the interpolated slope into the void.
struct FHqSkyFalls
{
    TArray<FVector> P, N;
    TArray<FVector2D> UV;
    TArray<int32> Tri;

    void Build(const FHqHole& Hole, const FHqSkyShelves& Shelves)
    {
        // A front-facing edge runs from east to west in the rim list.
        // Match scenery along each hole, including the short par threes.
        TArray<FVector> Sources;
        for (const FVector2D Target : {FVector2D(-96,Hole.Pin.Z*.22),FVector2D(104,Hole.Pin.Z*.64),FVector2D(-104,Hole.Pin.Z*.75)})
        {
            double Best=60.*60.;
            FVector Source=FVector::ZeroVector;
            for (const FIntPoint& Edge : Shelves.Rim)
            {
                const FVector A=Shelves.P[Edge.X], B=Shelves.P[Edge.Y];
                if (A.Y<=B.Y) continue;
                const FVector Mid=(A+B)*.005;
                const FVector Candidate(Mid.Y,-Mid.X,Mid.Z);
                if (FMath::Abs(Candidate.X)<78.) continue;
                const double Score=FVector2D::DistSquared(FVector2D(Candidate),Target);
                if (Score>=Best || !Hole.IsClearOfPlayable(Candidate.X,Candidate.Y+6,18.f)) continue;
                if (Sources.ContainsByPredicate([&](const FVector& S){return FVector::DistSquared2D(S,Candidate)<45.*45.;})) continue;
                Best=Score;
                Source=Candidate;
            }
            if (Source.IsZero()) continue;
            Sources.Add(Source);
            const double Top=Source.Z, Z=Source.Y;
            const int32 Start=P.Num();
            constexpr int32 Across=16, Rows=22;
            for (int32 Row=0; Row<=Rows; ++Row)
            {
                const double T=double(Row)/Rows, V=T*T;
                for (int32 Col=0; Col<=Across; ++Col)
                {
                    const double U=double(Col)/Across;
                    const double X=Source.X+(U-.5)*(12.+7.*V);
                    const double Y=FMath::Lerp(Top+.15,double(Hole.WaterLevel),V);
                    const double Arc=10.*T-.85+T*FMath::Sin(U*17.+Z);
                    P.Add(Hq::ToUnreal(X,Y,Z+Arc));
                    N.Add(FVector(-2.*T*(Top-Hole.WaterLevel),0,10.).GetSafeNormal());
                    UV.Add(FVector2D(U,.19+.81*V));
                    if (Row && Col)
                    {
                        const int32 K=Start+Row*(Across+1)+Col;
                        Tri.Append({K-Across-2,K-1,K-Across-1,K-Across-1,K-1,K});
                    }
                }
            }
        }
    }
};


// Batched scenery, in golf coordinates. No collision proxies or per-frame actors.
template<class Palette, class Shapes>
static void BuildWindGate(const FHqHole& Hole, Palette& Paint, Shapes& Add, bool bScannedPeaks)
{
    auto* Ink = Paint(FLinearColor(.012f,.026f,.075f));
    auto* Gold = Paint(FLinearColor(1.f,.43f,.025f));
    auto* Mint = Paint(FLinearColor(.02f,.82f,.62f));
    auto* Ice = Paint(FLinearColor(.78f,1.f,1.f),true);
    auto* Sea = Paint(FLinearColor(.016f,.43f,.94f));
    auto* Berry = Paint(FLinearColor(.85f,.02f,.14f));
    auto Box = [&](float X,float Y,float Z,float W,float H,float D,UMaterialInterface* M,float Roll=0.f) {
        Add(TEXT("Cube"),M,Hq::ToUnreal(X,Y,Z),FVector(D,W,H),FRotator(0,0,Roll),false);
    };

    // A close-mown collar follows the putting surface and visually separates
    // the green from the landing fairway without adding collidable geometry.
    auto* Collar = Paint(FLinearColor(.028f,.16f,.053f));
    auto Edge = [&](float A) {
        const float C=FMath::Cos(A), S=FMath::Sin(A);
        FHqHole::FSurfaceSample Sample;
        float R=0;
        // Green is the radius divided by the authored reach at this angle.
        for(int D=10;D<=16;D+=2) {
            if(!Hole.SampleSurface(Hole.Pin.X+D*C,Hole.Pin.Z+D*S,Sample) || Sample.Green<.2f) return FVector::ZeroVector;
            R+=D/Sample.Green*.25f;
        }
        const float X=Hole.Pin.X+(R+.6f)*C, Z=Hole.Pin.Z+(R+.6f)*S;
        return Hq::ToUnreal(X,Hole.HeightAt(X,Z)-.045f,Z);
    };
    FVector Prev=Edge(0);
    for(int I=1;I<=96;I++) {
        const FVector Next=Edge(I*PI/48), Delta=Next-Prev;
        if(!Prev.IsZero() && !Next.IsZero() && Delta.Size()<200)
            Add(TEXT("Cube"),Collar,(Prev+Next)*.5,FVector(.001+Delta.Size()/100.,.75f,.11f),
                Delta.Rotation(),false);
        Prev=Next;
    }
    // The stylized courses retain solid rainbow streams.
    if (Hole.bBlock || Hole.bCartoon)
    for(const FVector2D& P : { FVector2D(-84,-85), FVector2D(111,-249), FVector2D(-91,-237) }) {
        for(int i=-5;i<=5;i++) {
            const float X=P.X+i*.84f;
            float Z=P.Y;
            while(Z<P.Y+60 && Hole.HeightAt(X,Z+1)>45) Z+=1;
            const float Top=Hole.HeightAt(X,Z);
            if(Top<45 || !Hole.IsClearOfPlayable(X,Z+1,12.f)) continue;
            const float H=Top-Hole.WaterLevel+.25f;
            auto* Tint=i%3==0?Ice:i%2==0?Mint:Sea;
            Box(X,Top-H*.5f,Z+1,1,H,3,Tint);
            Box(X,Top+.25f,Z-1,1,.6f,6,Tint);
            Add(TEXT("Sphere"),Ice,Hq::ToUnreal(X,Hole.WaterLevel+.2f,Z+1.6f+FMath::Cos(i*2.f)),FVector(6,4,2.4f+FMath::Cos(i*2.f)),FRotator::ZeroRotator,false);
        }
    }

    // A sunlit bank of clouds below the shelves makes the drop readable.
    // Keep an open channel below both shot paths and the green.
    auto* Cloud = Paint(FLinearColor(.97f,.92f,.84f));
    auto* Shade = Paint(FLinearColor(.54f,.68f,.9f));
    // A broken amphitheatre of wind-carved spires, far beyond the finish.
    // Recess the central arch behind the pin so it frames both approaches.
    auto* Slate = Paint(FLinearColor(.07f,.115f,.245f));
    auto* Haze = Paint(FLinearColor(.25f,.37f,.63f));
    auto* Copper = Paint(Hole.bAutumn ? FLinearColor(1.f,.17f,.016f) : FLinearColor(.015f,.62f,.58f));
    const float DepthShift=Hole.Pin.Z+300.f;
    FRandomStream Crags(703+FMath::RoundToInt(DepthShift));
    for(int i=-16;!bScannedPeaks && i<=16;i++) {
        if (FMath::Abs(i)<4) continue;
        const bool Far = (i%3 != 0);
        const float X=i*(Far?38.f:25.f), Z=DepthShift+(Far?-895.f:-633.f)+Crags.FRandRange(-54,54);
        const float H=(Far?Crags.FRandRange(122,238):Crags.FRandRange(60,106))+FMath::Abs(i)*2;
        const float W=Crags.FRandRange(170,286);
        if(Hole.bBlock) {
            for(int j=0;j<10;j++) {
                const float R=W*(1-j*.095f);
                Box(X+j*1.6f,H*(j+.45f)/10.f,Z,R,H*.115f,R,j>=8?Cloud:i%3?Haze:Shade);
            }
        } else {
            const FRotator Lean(Crags.FRandRange(-10,10),i*17.f,0);
            Add(TEXT("Cone"),i%3?Haze:Shade,Hq::ToUnreal(X,H*.5f,Z),FVector(W,W,H),Lean,false);
            const float Cap=Crags.FRandRange(.11,.23);
            const FVector Tip=Hq::ToUnreal(X,H*.5f,Z)+Lean.RotateVector(FVector(0,0,H*50*(1-Cap)));
            Add(TEXT("Cone"),Cloud,Tip,FVector(W*Cap*1.04,W*Cap*1.04,H*Cap),Lean,false);
        }
    }
    if (!Hole.bBlock && !Hole.bCartoon)
    {
        // A wind shrine aligned with the green. Keep the span open above the flag.
        const float GateZ=DepthShift-490.f;
        auto* Limestone=Paint(FLinearColor(.59f,.46f,.32f));
        auto* Bronze=Paint(FLinearColor(.44f,.18f,.045f));
        auto* Patina=Paint(FLinearColor(.035f,.19f,.17f));
        for (int Side : {-1,1})
            for (int I=0; I<4; ++I)
            {
                const float X=Hole.Pin.X+Side*(24.f+14.f*I);
                const float Z=GateZ+6.f*I, Top=72.f-10.f*I;
                auto Drum=[&](float Y,float D,float H,UMaterialInterface* Material) {
                    Add(TEXT("Cylinder"),Material,Hq::ToUnreal(X,Y,Z),FVector(D,D,H),FRotator::ZeroRotator,false);
                };
                constexpr float Foot=24.f;
                Drum((Top+Foot)*.5f,9,Top-Foot,Limestone);
                Drum(Foot,13,3,Slate);
                Drum(Foot+2,11,1,Bronze);
                Add(TEXT("Cone"),Slate,Hq::ToUnreal(X,Foot-7,Z),FVector(12,12,12),FRotator(180,0,0),false);
                for (int J=0; Top-5-J*15>Foot+3; ++J)
                    Drum(Top-5-J*15,9.3f,.65f,Bronze);
                Drum(Top,12,3,Slate);
                Drum(Top+2,13,1,Gold);
                Add(TEXT("Cone"),Patina,Hq::ToUnreal(X,Top+8,Z),FVector(15,15,12),FRotator::ZeroRotator,false);
                Drum(Top+15,1,5,Bronze);
                Add(TEXT("Sphere"),Ice,Hq::ToUnreal(X,Top+18,Z),FVector(2.4),FRotator::ZeroRotator,false);
            }
        // Tangential stone voussoirs and an inset brass rim.
        for (int I=0; I<32; ++I)
        {
            const float A=(I+.5f)*PI/32.f;
            const float C=FMath::Cos(A), S=FMath::Sin(A);
            const float Roll=FMath::RadiansToDegrees(A)-90.f;
            Box(Hole.Pin.X+24*C,64+24*S,GateZ,2.65f,5,6,I%4?Limestone:Bronze,Roll);
            Box(Hole.Pin.X+22*C,64+22*S,GateZ+3.1f,2.35f,.85f,.55f,Gold,Roll);
        }
        Box(Hole.Pin.X,88,GateZ,6,6,8,Patina,45);
        Box(Hole.Pin.X,88,GateZ+4.1f,3,3,1,Gold,45);
    }
    else for(int side : {-1,1}) {
        for(int i=0;i<4;i++) {
            const float X=side*(24+13*i), Z=DepthShift-490+6*i;
            const float Top=89-9*i;
            Box(X,Top*.5f,Z,10,Top,13,Slate);
            Box(X,Top*.5f,Z+7,4,Top,1,Copper);
            for(int j=0;j<3;j++) Box(X,Top+2*j,Z,16-j*3,2,16-j*3,j==1?Gold:Cloud);
            Box(X,Top+10,Z,2,9,2,Gold);
            Box(X,Top+15,Z,3,3,3,Ice);
        }
        for(int j=0;j<6;j++) Box(side*(22-4*j),79+4*j-j*j*.34f,DepthShift-490,5,5,8,Gold);
    }
    UMaterialInterface* Mist=nullptr;
    if (!Hole.bBlock && !Hole.bCartoon)
        Mist=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/SW/M_SkyCloud.M_SkyCloud"),nullptr,LOAD_NoWarn|LOAD_Quiet);
    if (Mist)
    {
        // A broken cloud bank behind the ridges softens the valley horizon.
        FRandomStream Sky(152+Hole.Number);
        for (int32 I=-16; I<=16; ++I)
        {
            const float X=I*168.f;
            const float Z=Hole.Pin.Z-Sky.FRandRange(1200.f,1480.f);
            const float Y=Sky.FRandRange(12.f,109.f);
            Add(TEXT("Sphere"),Mist,Hq::ToUnreal(X,Y,Z),
                FVector(340,Sky.FRandRange(540.f,960.f),Sky.FRandRange(160.f,345.f)),FRotator::ZeroRotator,false);
        }
        // Wrap the bank around both sides for diagonal tee views.
        for (int32 Side : {-1,1})
            for (int32 I=0; I<12; ++I)
            {
                const float Z=Hole.Pin.Z-1120.f+I*165.f;
                const float X=Side*Sky.FRandRange(1770.f,2010.f);
                Add(TEXT("Sphere"),Mist,Hq::ToUnreal(X,Sky.FRandRange(24.f,94.f),Z),
                    FVector(740,420,Sky.FRandRange(165.f,320.f)),FRotator::ZeroRotator,false);
            }
        // The near ridge is 735 m beyond the pin. Stagger two banks on
        // its camera side so the peaks emerge from mist even at low angles.
        FRandomStream Valley(419+Hole.Number);
        for (int32 Row=0; Row<2; ++Row)
            for (int32 I=-12; I<=12; ++I)
            {
                const float X=(I+.5f*Row)*152.f;
                const float Z=Hole.Pin.Z-470.f-Row*145.f+Valley.FRandRange(-48.f,48.f);
                const float Y=Valley.FRandRange(-85.f,-50.f)+Row*32.f;
                const float Height=Valley.FRandRange(132.f,194.f);
                Add(TEXT("Sphere"),Mist,Hq::ToUnreal(X,Y,Z),
                    FVector(415,325,Height),FRotator::ZeroRotator,false);
            }
        // Keep the gaps under the landing zones readable during flight.
        for (int32 I=0; I<82; ++I)
        {
            const float X=Sky.FRandRange(-240.f,240.f);
            const float Z=Sky.FRandRange(Hole.Pin.Z-150.f,-30.f);
            const float Y=Sky.FRandRange(-69.f,-19.f);
            if (!Hole.IsClearOfPlayable(X,Z,30.f)) continue;
            Add(TEXT("Sphere"),Mist,Hq::ToUnreal(X,Y,Z),
                FVector(Sky.FRandRange(40.f,66.f),Sky.FRandRange(57.f,75.f),Sky.FRandRange(14.f,31.f)),FRotator::ZeroRotator,false);
        }
    }
    // Long cloud streaks behind the playable islands create separate depth planes.
    for(int i=0;i<(Mist?28:72);i++) {
        const float X=Crags.FRandRange(-390,390), Y=Crags.FRandRange(13,38), Z=DepthShift+Crags.FRandRange(-600,-520);
        Add(Hole.bBlock?TEXT("Cube"):TEXT("Sphere"),Mist?Mist:(i%4?Cloud:Shade),Hq::ToUnreal(X,Y,Z),
            FVector(65,Crags.FRandRange(54,130),Crags.FRandRange(14,32)),FRotator::ZeroRotator,false);
    }
    FRandomStream Weather(307);
    for(int Side : {-1,1}) {
        for(int i=0;i<10;i++) {
            const float X=Side*Weather.FRandRange(124,182);
            const float Z=-34.f*i-26.f;
            const float H=Weather.FRandRange(17,38);
            for (int j=-3;j<=3;j++) {
                const float U=X+Weather.FRandRange(-6,6), V=Z+6*j;
                if(!Hole.IsClearOfPlayable(U,V,25)) continue;
                const float R=Weather.FRandRange(14,22)-FMath::Abs(j)*2;
                Add(Hole.bBlock?TEXT("Cube"):TEXT("Sphere"),Mist?Mist:(j%3?Cloud:Shade),
                    Hq::ToUnreal(U,H+R*.18f,V),FVector(R,R*1.6f,R*.61f)*(Mist ? 1.65f : 1.f),FRotator::ZeroRotator,false);
            }
        }
        // Wind temples on the outlying islands. Only the side shelves carry masonry.
        const float X=Side<0?-91:111, Z=Side<0?-237:-249;
        const float Y=Hole.HeightAt(X,Z);
        if(Y<45 || !Hole.IsClearOfPlayable(X,Z,26)) continue;
        for(int k=-1;k<=1;k++) {
            const float U=X+9*k, H=k==0?25:14;
            Box(U,Y+H*.5f-1,Z,5,H+2,5,Cloud);
            for(int j=0;j<3;j++) Box(U,Y+H+j*1.7f,Z,9-j*2,1.8f,9-j*2,j==0?Gold:Ink);
            Box(U,Y+H+6,Z,2,4,2,Gold);
            Box(U,Y+H-4,Z+2.6f,2,5,.4f,Sea);
        }
        Box(X,Y+11,Z,24,2,5,Ink);
        Box(X,Y+12,Z,24,.6f,5,Gold);
    }
    if (Hole.bBlock || Hole.bCartoon) for(int Side : {-1,1}) {
        const float X=Side*133, Y=Side<0?101:109, Z=Side<0?-224:-268;
        if(!Hole.IsClearOfPlayable(X,Z,26.f)) continue;
        for(int i=0;i<12;i++) {
            const float A=i*PI/6;
            Add(TEXT("Sphere"),i%2?Ice:Berry,Hq::ToUnreal(X+9*FMath::Cos(A),Y,Z+9*FMath::Sin(A)),FVector(9,9,29),FRotator::ZeroRotator,false);
        }
        Box(X,Y-20,Z,7,5,7,Gold);
        for(int i : {-1,1}) Box(X+i*3,Y-14,Z,.5f,10,.5f,Ink);
    }
}
