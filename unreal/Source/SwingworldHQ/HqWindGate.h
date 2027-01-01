#pragma once

// Batched scenery, in golf coordinates. No collision proxies or per-frame actors.
template<class Palette, class Shapes>
static void BuildWindGate(const FHqHole& Hole, Palette& Paint, Shapes& Add)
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

    // Rainbow falls spill over the actual island lip into spray.
    for(const FVector2D& P : { FVector2D(-84,-85), FVector2D(86,-295), FVector2D(-91,-237) }) {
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
                Add(Hole.bBlock?TEXT("Cube"):TEXT("Sphere"),j%3?Cloud:Shade,
                    Hq::ToUnreal(U,H+R*.18f,V),FVector(R,R*1.6f,R*.61f),FRotator::ZeroRotator,false);
            }
        }
        // Wind temples on the outlying islands. Only the side shelves carry masonry.
        const float X=Side<0?-91:86, Z=Side<0?-237:-295;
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
    for(int Side : {-1,1}) {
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
