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
            const float H=Top-6+3*FMath::Cos(i*2.f);
            auto* Tint=i%3==0?Ice:i%2==0?Mint:Sea;
            Box(X,Top-H*.5f,Z+1,1,H,3,Tint);
            Box(X,Top+.25f,Z-1,1,.6f,6,Tint);
            Add(TEXT("Sphere"),Ice,Hq::ToUnreal(X,Top-H,Z+1),FVector(5,4,4),FRotator::ZeroRotator,false);
        }
    }

    // A gilded sun wheel frames the castle beyond the green.
    for(int i=0;i<48;i++) {
        const float A=i*PI/24;
        Box(62*FMath::Sin(A),76+62*FMath::Cos(A),-480,8.4f,1.3f,1.3f,Gold,i*7.5f);
        if(i%3==0 && Hole.IsClearOfPlayable(68*FMath::Sin(A),-480,12.f)) Box(68*FMath::Sin(A),76+68*FMath::Cos(A),-480,3,i%6?6:12,3,Ice,i*7.5f);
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
