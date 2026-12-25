using UnrealBuildTool;

public class SwingworldHQTarget : TargetRules
{
	public SwingworldHQTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("SwingworldHQ");
	}
}
