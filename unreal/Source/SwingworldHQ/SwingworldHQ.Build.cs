using UnrealBuildTool;

public class SwingworldHQ : ModuleRules
{
	public SwingworldHQ(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new string[] { "Core", "CoreUObject", "Engine", "InputCore", "ProceduralMeshComponent" });
		PrivateDependencyModuleNames.AddRange(new string[] { "HTTP", "Json", "WebSockets", "AssetRegistry", "RenderCore", "RHI", "Slate", "SlateCore", "UMG", "WebBrowser", "WebBrowserWidget" });
	}
}
