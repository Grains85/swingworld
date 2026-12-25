using UnrealBuildTool;

public class SwingworldHQEditorTarget : TargetRules
{
	public SwingworldHQEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("SwingworldHQ");
	}
}
