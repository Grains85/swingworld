# Autumn Ridge lighting study

Editor-only, local content required. Do not copy or check in downloaded files,
generated meshes, textures, maps, scene packets or images. Use an empty local
/Game/RidgeNight namespace on first generation. The local R1, R2 (M_Woodland02),
NorwayMaple and LandscapePackOne packs must already be installed.

Set RIDGE_PACKET to the absolute path of the original ridgeScene.bin and
RIDGE_LAB_DIR to a local working directory outside the repository. With at
least 20 GiB available, run shape.py then forest.py with Python + NumPy.
In the SwingworldHQ project run land.py then buildmap.py as editor Python
commandlets with -AllowCommandletRendering. The scripts use the existing
local assets and create a static preview in /Game/RidgeNight/Tee02. Existing
imports are reused by name. Use a fresh name for changed geometry.

Build SwingworldHQEditor Development. For every editor, build and game
invocation use tools/agents/unreal_lock.sh with a distinct job name. Pass
this single quoted argument at startup on the import and render commands.

    '-ini:Engine:[/Script/Engine.RendererSettings]:r.GenerateMeshDistanceFields=True,[/Script/Engine.RendererSettings]:r.DynamicGlobalIlluminationMethod=1,[/Script/Engine.RendererSettings]:r.ReflectionMethod=1'

Run the map with ?game=/Script/SwingworldHQ.HqGameMode and -game -RidgeLab
-LabDir=<absolute-existing-output-directory> -ResX=1920 -ResY=1080 -ForceRes
-windowed -unattended -NoSound -DisablePython. Use identical rendering CVars
for all captures. Add -LabProbe for indirect-light-off, screen-traces-off and
mesh-distance-field controls after the two sun angles. For the control map
/Game/LandscapePackOne/Maps/Mountain_01 use -LabSample and the recorded pose.
Monitor the RIDGE records for position, field of view, focus and sample counts.
Each measurement follows at least 16 s of settling for the scored views.
Export comparison frames as JPEG. Use prompt.txt unchanged, with the original
two GSPro references and game baseline first, then candidate high and side,
then sample high and side. Do not send unreviewed debug views for scoring.

## Game capture comparison

Use capture_batch.mjs with the baseline packet and --jobs=autumn-ridge:1:sommar:tee.
The opt-in --ridge-depth switch starts the process with distance fields and
Lumen, retains native tree shadows in place of hidden crown geometry, enables
terrain casting, adds a staggered maple layer and brings the fog start to
96 m. --ridge-side selects 23° instead of 48°. --ridge-light-only removes
the additional tree and fog layer as a diagnostic control. No course data,
physics, grass or materials change. No switches are enabled in ordinary play.
