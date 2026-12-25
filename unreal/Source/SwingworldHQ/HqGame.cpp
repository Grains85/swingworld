#include "HqGame.h"

#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "EngineUtils.h"
#include "HqWorld.h"

AHqGameMode::AHqGameMode()
{
	HUDClass = AHqHud::StaticClass();
	DefaultPawnClass = nullptr;
}

void AHqGameMode::StartPlay()
{
	Super::StartPlay();
	GetWorld()->SpawnActor<AHqWorld>();
}

void AHqHud::Letter(const FString& Text, float X, float Y, float Height, const FLinearColor& Colour, bool bCentre)
{
	if (Text.IsEmpty() || !GEngine) return;
	UFont* Font = GEngine->GetLargeFont();
	float W = 0.f, H = 0.f;
	GetTextSize(Text, W, H, Font, 1.f);
	if (H <= 0.f) return;
	const float Scale = Height / H;
	const float Left = bCentre ? X - W * Scale * 0.5f : X;
	const float Off = FMath::Max(1.f, Height * 0.05f);
	DrawText(Text, FLinearColor(0, 0, 0, 0.65f), Left + Off, Y + Off, Font, Scale);
	DrawText(Text, Colour, Left, Y, Font, Scale);
}

void AHqHud::DrawHUD()
{
	Super::DrawHUD();
	if (!Canvas) return;
	if (!World)
	{
		for (TActorIterator<AHqWorld> It(GetWorld()); It; ++It)
		{
			World = *It;
			break;
		}
		if (!World) return;
	}
	const float W = Canvas->ClipX;
	const float H = Canvas->ClipY;
	const float Unit = H / 1080.f;
	if (!World->Status.IsEmpty()) Letter(World->Status, W * 0.5f, H * 0.46f, 40 * Unit, FLinearColor::White, true);
	if (!World->bShown) return;

	// the line of the ball
	for (int32 I = 1; I < World->Trail.Num(); I++)
	{
		const FVector A = Project(World->Trail[I - 1], false);
		const FVector B = Project(World->Trail[I], false);
		if (A.Z > 0 && B.Z > 0) DrawLine(A.X, A.Y, B.X, B.Y, FLinearColor(1.f, 0.85f, 0.25f, 0.85f), 3.f * Unit);
	}
	// the distance over the pin
	const FVector Pin = Project(World->PinTop, false);
	if (Pin.Z > 0 && World->ToPin > 12.f) Letter(FString::Printf(TEXT("%d m"), FMath::RoundToInt(World->ToPin)), Pin.X, Pin.Y - 34 * Unit, 26 * Unit, FLinearColor::White, true);

	Letter(World->Title, 40 * Unit, 34 * Unit, 34 * Unit, FLinearColor::White, false);
	Letter(World->Info, 40 * Unit, 76 * Unit, 24 * Unit, FLinearColor(0.85f, 0.9f, 1.f), false);
	Letter(World->Shot, 40 * Unit, H - 74 * Unit, 30 * Unit, FLinearColor::White, false);
	Letter(World->Callout, W * 0.5f, H * 0.2f, 56 * Unit, FLinearColor(1.f, 0.9f, 0.45f), true);
}
