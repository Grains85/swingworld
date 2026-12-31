#include "RidgeCrownTools.h"
#include "Engine/SkeletalMesh.h"
#if WITH_EDITOR
#include "SkinnedAssetCompiler.h"
#endif

int32 URidgeCrownTools::BuildLocalCrown(USkeletalMesh* Mesh, int32 Design)
{
#if WITH_EDITOR
	if (!IsRunningCommandlet() || !Mesh || !Mesh->GetPathName().StartsWith(TEXT("/Game/RidgeCrowns/")) ||
		!Mesh->IsNaniteAssembly() || (Design != 1 && Design != 2)) return -1;
	auto& Compiler = FSkinnedAssetCompilingManager::Get();
	Compiler.FinishCompilation({Mesh});
	Mesh->RecacheNaniteAssemblyReferences();
	auto Settings = Mesh->GetNaniteSettings();
	auto& Assembly = Settings.NaniteAssemblyData;
	const FBox Bounds = Mesh->GetImportedBounds().GetBox();
	const auto& References = Mesh->GetCachedNaniteAssemblyReferences();
	int32 Changed = 0;
	const int32 OriginalCount = Assembly.Nodes.Num();
	for (int32 Index = 0; Index < OriginalCount; ++Index)
	{
		auto& Node = Assembly.Nodes[Index];
		if (Node.TransformSpace != ENaniteAssemblyNodeTransformSpace::Local ||
			!References.IsValidIndex(Node.PartIndex)) continue;
		auto* Part = References[Node.PartIndex].Get();
		if (!Part) continue;
		const FString Name = Part->GetName();
		if (Name.Contains(TEXT("Dead")) || Name.Contains(TEXT("Berries")) ||
			!(Name.Contains(TEXT("Hanging")) || Name.Contains(TEXT("Hornbeam")) ||
			Name.Contains(TEXT("Spur")) || Name.Contains(TEXT("Twig")) || Name.Contains(TEXT("Silver_Birch")))) continue;
		// Expand interior shoots about the attachment, never moving their root.
		const FBox Local = Part->GetImportedBounds().GetBox();
		if (Design == 2)
		{
			// A second spray on the same living fork. Twist about the shoot,
			// leaving the pivot, bone weights and original growth intact.
			if (!Name.Contains(TEXT("Hanging")) || Assembly.Nodes.Num() >= 65535) continue;
			const FVector3f Axis = FVector3f(Local.GetCenter()).GetSafeNormal();
			if (Axis.IsNearlyZero()) continue;
			auto Copy = Node;
			const float Twist = (Index%2 ? -1.f : 1.f)*(1.43f + 0.13f*(Index%7));
			Copy.Transform = FTransform3f(FQuat4f(Axis,Twist)) * Node.Transform;
			Copy.Transform.SetScale3D(Node.Transform.GetScale3D()*(.89f+.02f*(Index%5)));
			if (!Bounds.IsInside(Local.TransformBy(FTransform(Copy.Transform)))) continue;
			Assembly.Nodes.Add(MoveTemp(Copy));
			++Changed;
			continue;
		}
		auto Proposed = Node.Transform;
		const float Gain = Name.Contains(TEXT("Hanging")) ? 1.24f : 1.17f;
		Proposed.SetScale3D(Proposed.GetScale3D() * Gain);
		if (!Bounds.IsInside(Local.TransformBy(FTransform(Proposed)))) continue;
		Node.Transform = Proposed;
		++Changed;
	}
	if (!Changed) return 0;
	Mesh->SetNaniteSettings(Settings);
	Mesh->Build();
	Compiler.FinishCompilation({Mesh});
	return Changed;
#else
	return -1;
#endif
}
