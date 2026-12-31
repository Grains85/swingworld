# Autumn Ridge 1, Höst
## Owner exception for the overnight ceiling study, 30–31 December 2026

Only on codex/ridge-night-1230, from c6853da until 07:00 CET, AGENTS rule
8, this file's terrain, collision and renderer restrictions, and the 9/10
and 60 FPS gates are suspended. Work only on Autumn Ridge 1 and the local
reference scene. The standalone level has no game physics. Preserve game
ball behaviour. No release, PR or merge. Other rules remain in force.
Stop the standalone build phase by 00:19 CET. Use at most six fixed-prompt
Astra comparisons. Transfer only on a paired gain of at least 0.7. Otherwise
freeze turf and materials and allow one more large experiment. No paid API,
purchases, asset commits or overlapping Unreal processes. Keep levels local.

## R2 material correction after review · no new score

Use **M_Woodland02**. The first R2 material applied mud outside the bunker
because the ledge mask had no upper bound. Fade the mask to zero over
normalized bunker radii 1.0–1.045. Remove the second 0.059 stripe multiplier,
fade the single 0.042 pass by slope and fairway distance, and confine exposed
rock to steeper slopes. Lighting, cameras, collision and vegetation unchanged.

Matched left hill patch x474 y330 w137 h69 median RGB, R1 → R2 → corrected,
124/137/70 → 125/126/71 → 124/137/69. Flight patch luminance SD 2.53 →
4.78 → 2.39. Tee −0.67%, fairway −0.10% vs R1. Rough ball 487 vs 487.
All 807 frames focused. FPS tee 35.17, flight 43.34, rough 40.54, green
42.32. No further scoring in this round. Next isolate MakeCrownShadows
against native masked shadows, checking GPU cost and playing corridor.
Do not roll out. The 6.75 review below applies only to M_Woodland01.

## Summer pilot, integrated landscape 2

Branch only, c26b961. Recheck the owner's ASSETS.md and assets.json at the
start of any other course or minigame. The 20:53 index lacks several later
downloads. Eight requested source folders were present. Giant Reed 7df9d5b8
was absent. Keep all vendor material, including derived files, outside Git.
The local Volumetr plugin is excluded in full.

The pilot needs both local Hostsjon_R1 and Hostsjon_R2 in Content/Megascans.
R2 adds 8.9 MiB of packages. Base colours at 1K or 2K use scanArea dimensions.
Cliff uses 10 m tiles, forest floor 1 m and clover 1.5 m. Sand, mud, grassy
soil and gravel use 2 m. The existing surface normals and reactive rough
remain. Three simplified pebbles share one atlas. Runtime logs show 1419
pebbles, 569 existing reeds and bulrushes, 4270 R1 tufts and 41 green hill
sections. Thirteen decorative Norway maples at scale 1 outside playable
ground clear the aim and pin segments by at least 32.55 m counting crown
extent. The largest field maple had no safe site. All 1532 physical stems
matched. No changes to shot logic.

The first cold capture timed out loading geometry and logged a macOS window
crash at shutdown. Warm-up completed separately. The unchanged capture
then passed. Discarded two runs with focus loss. Final run woodlandActive
matched pairedAfter cameras, ball positions and render settings with focus
on all 800 frames. Luma changed −2.23% tee and −4.55% fairway. Rough ball
488 vs 487 bright connected pixels. Five-second FPS at 1080p and 100% were
34.85 tee, 43.24 flight, 39.90 rough and 41.98 green. Below 60. No rollout.

One fixed-prompt paired review with gpt-6.3-astra requested at xhigh
(returned model ID unavailable). R1 control and R2 scored 6.85 / 6.75.
Tee 7.0 → 6.7 regressed. Flight 6.6 → 6.6, rough 7.0 → 7.0 and green
6.8 → 6.7 remain inconclusive. The flight route reads better, but mowing
crosses slopes and reveals terraces. Compare within this pair only.
Evidence in reviews/landscape/c26b961-2. Do not mark accepted.

## Summer pilot, integrated landscape 1

Isolated on `codex/ridge-rebuild` at c37af62. Control bcc2fe0 uses the
same capture harness fix. It now puts the ball at the selected yellow tee
and records camera, target, FOV and ball for each frame. All four pairs
match at 1920 × 1080 with 100% render scale. The full course and kids'
modes are outside the pilot.

Local prerequisites under Content/Megascans/Hostsjon_R1 include M_Meadow02,
the three masked foliage materials and 19 meshes. Grass Cut and Grass and
Leaves use 1 m scans, Uncut Grass 2 m. The plant packs have no physicalSize
entry. Imported bounds match glTF geometry and node transforms within
0.005 mm. Clump, Wild and Swamp use 2500, 1250 and 520 instances at unit
scale near the opening water. The standard reactive sod remains at the deep
rough lie. No source, processed texture or Unreal package belongs in Git.

The 1532 physical roots match rendered trees. All crowns pass the scale and
height check. Tee and fairway median luma changed +0.89% and +1.64%.
The connected bright region on the rough ball went from 411 to 487 pixels.
The terrain test sampled 99015 locations. HQ data passed 252 holes, 41
Python tests passed and the synthetic contact error peaked at 0.589 mm.
Five-second focused FPS samples before → after were 37.6 → 33.5 at tee,
38.0 → 39.0 in flight, 37.9 → 38.3 in rough and 36.9 → 38.4 on green.
This fails 60 FPS. Do not roll out or mark approved.

One fixed review (scripts/hq/ridge_review.txt, gpt-6.3-astra requested,
xhigh, no returned model ID) gave 6.65 → 6.65. Tee 6.9 → 6.9, flight
6.6 → 6.2, rough 6.4 → 6.4, green 6.7 → 7.1. The flight regression
blocks promotion. Prioritize a layered forest edge and less fragmented
shadows, restore directional mowing, replace wire-like deep rough and
break up repeated ripples. Retain the improved bunker contact. Differences
below 0.30 are inconclusive. Evidence in reviews/landscape/c37af62-1.

## Earlier branch notes

## Acceptance and evidence

Keep this trial isolated until independent review reaches 9/10, every category
reaches 8, all functional checks pass and the running simulator sustains 60 FPS.
Capture the same four views each round. Check full flyover, shot, landing and
putt with the HUD as well. A still or a short median cannot pass the motion test.
The December comparison used the owner's four GSPro references, three older
problem views and the four R6 captures. The diagnostic review used a five-point
scale and is excluded from acceptance scoring. See the local handover folder
under reviews/reference for the comparison and reviews. Keep third-party
photos and generated Unreal content out of Git.

| View | Difference from benchmark | Cause to isolate and next test |
| --- | --- | --- |
| Tee | Bright uniform ribbons, abrupt bank, uphill path kink | Verify actual reed material, grounded tee markers and path grade. Separate turf wear from broad mowing direction. |
| Flyover | Repeated orange masses and perforated conifers | Inspect seasonal multiplier, silhouette density and distant coverage at multiple distances. Compare native trees with clustered crown geometry where individual leaves become subpixel. |
| Rough | Rigid fans, sparse blade contact around the ball | Shorten atlas tufts under the close blade layer. Vary bend, taper and root shade on geometry. Test ball contrast through the whole approach. |
| Green | Flat sand, abrupt lip, trees lacking depth | Check imported materials in the runtime log. Separate sand grain and rake direction from bank occlusion. Inspect the rim from inside the bunker before considering a new drawn skirt. |

Keep terrain, pond position, play corridors and collision. A new renderer or new
tree pack is premature while the running engine is substituting default
materials. The bright overhead light is intentional. Check contact and local
contrast before increasing the shadow length. If the best existing species
still lose silhouette at distance, trial consolidated crowns with stable
coverage and shared lighting, then compare temporal breakup in motion.

## Reproducible performance check

Run from the worktree with its own generated content. Use a fresh output folder.
A standalone CourseField builds approximate surface maps. For review use the
actual course packet. In a local development session (?dev=1), select the
adult yellow tee and Höst on Autumn Ridge 1, wait for the round to load, then
export the current packet in the browser developer console.

```js
const mode = window.__swingworld.getMode()
if (mode.hqKey() !== "autumn-ridge/1/autumn/day/yellow") throw Error("Check round settings")
const link = document.createElement("a")
link.href = URL.createObjectURL(new Blob([mode.hqHole()]))
link.download = "autumn-day.bin"
link.click()
```

Set PACKET to the downloaded file path. Regenerate after any course data
change. The native game test still needs the actual controller and HUD.

```sh
tools/agents/unreal_lock.sh setup npm run hq:setup
tools/agents/unreal_lock.sh measure node --experimental-strip-types scripts/hq/capture_batch.mjs \
  --game-packet="${PACKET:?Set PACKET to the local game export}" \
  --width=1920 --height=1080 --sample-ms=7000 --out="$(mktemp -d)" \
  --jobs=autumn-ridge:1:host:tee,fly2,roughball,green
```

Per-image JSON contains wall intervals, GPU, game and render thread times in
milliseconds and focus state. FPS is frame count divided by elapsed time.
The 1% low uses mean duration of the slowest 1% of frames. Do not add thread
times because the pipelines overlap. The camera harness sends fixed frames
and mounts the web view. Engine screenshots exclude the native overlay.
Reject unfocused runs. Check the composited game separately.

Before the material changes, native 1920 × 1080 with the panel active measured
32.55 / 34.19 / 37.84 / 33.13 FPS (tee / flyover / rough / green). Median GPU
26.33–30.74 ms, game thread 1.12–1.14 ms. A reduced internal resolution with
several simultaneous changes reached only 43.66–50.89 FPS. That diagnostic
cannot identify individual savings and does not qualify as a native result.
A first-frame GPU profile is useful for selecting experiments only. Repeat
measurements after streaming and shader warmup.

## Other six-attempt blocks

- Block Valley 6 blue tee. The signed test distance meant the gate was five
  metres ahead of the tee. The diagonal amber wash affected the world while
  markers and HUD remained clear. Moving the gate behind the tee removed the
  obstruction. R3 tied the best at 8.0. Further lighting changes left foliage
  and cohesion at 7. Isolate the translucent pane from opaque geometry with a
  fixed camera and the actual Block conversion. Build grounded block uprights
  with recessed accents and align the opening, visual cue and collision.
  Verify every tee and shot direction, including the multiplayer case.
- Robot, Crystal and Garden. R6 stills improved target recognition but detailed
  backdrops compete with simple foreground models. On a four-metre screen the
  target already spans about half a metre. Prioritise unified lighting and
  grounded articulated geometry over larger targets or new background art.
  Give Robot jointed limbs and visible body panels, Crystal a bevelled
  translucent cluster and an in-world pedestal, Garden a substantial character
  and visible rescue destination. Make the aim direction and reward readable
  in motion. Keep the existing five-hit, miss, save and restoration tests.
  Verify recognition from child eye height under projector lighting. No
  usability claim follows from a still image.

## Reproducing the rejected R5 tree trial at 3d49bbf

Skip this step at R6. R5 uses four additional assemblies from the local Megaplant library. Prepare
their Nanite data once after changing engine, cache or assets. This step uses
the installed meshes and fails on a missing asset. Never commit the content
or cache. Run from the repository root, outside any other Unreal lock.

```sh
tools/agents/unreal_lock.sh prepare-grove "/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor-Cmd" \
  "$PWD/unreal/SwingworldHQ.uproject" -run=pythonscript \
  "-script=$PWD/unreal/Scripts/prewarm_reference.py" -AllowCommandletRendering \
  -unattended -nosplash -nopause -stdout -FullStdOutLogOutput
```

Check for all four Prepared entries and confirm the same four HQ_STAND names
during capture. Count preparation separately from game startup and frame time.
A cold start that times out is a loading defect even if a warm run passes.

## Why six trials have not closed the gap

* **Landscape.** R6 constructs a separate lip at the material mask boundary.
  At the foreground bunker the line separates from the sand in places.
  Marching a raster at 0.6–1.5 m intervals, then fitting a rim only centimetres
  wide to a separately interpolated surface, cannot guarantee a common edge.
  Use a single authored boundary for sand, turf and vertical face. Validate
  shared vertices and UVs at each join, then inspect at ground height and
  from above. Keep the physics surface and its existing acceptance tests.
* **Vegetation.** R5 added 270.9 seconds of first-time tree preparation on this
  machine and lost three paired views. Neither the number nor the file size
  of the species solved the repeated forest layers. Look at silhouette
  coverage against the sky, understory gaps and trunk contact before adding
  more purchased trees. The range of costs from background hide tests
  (about 0.15 ms for distant trees, 2.6 ms for all trees) does not support a
  60 FPS claim. Repeat in focus before deciding on an optimization.
* **Runtime geometry.** The server checks planned trees. Unreal also adds
  decorative instances. In R6 the audit reads the packet's actual stride
  (12 floats), while a second counter reproduces the previous five-float
  walk. It reports 13 violations vs 12 on that legacy walk, both failing.
  There were 17 and 26 with the old walk on R4 and R5. The first five R6
  samples are all Plant_Common_Bulrush_01_A. HqWorld, HqCourseArch and
  HqAutumnRidge generate overlapping pond decoration. HqAutumnRidge stage C
  emitted 260 instances, sizes by imported bounds, and does not check the
  final corridor. Log each offending source and its runtime bounds, unify
  the placement rules and validate all instances. Do not ignore reeds or
  alter clearance limits. A geometric warning alone does not prove a shot
  collision.
* **Motion.** A focused gameplay frame averaged around 25 ms on the M4 Pro.
  Recover about 8–9 ms to reach 16.67 ms, plus headroom for variance.
  Profile the GPU during flight and near the green, including WebKit and
  presentation costs. Measure any proposed preset as a unit. Savings from
  individual render passes can overlap. No acceptance on background frames.

## Focused simulator run on macOS, 2026-12-30

The unlocked run initiated by the owner started a separate surface study
on the same hole. Keep the prior block and all six earlier reviews. This
study measures 1920 × 1080 output, not native internal resolution, on
M4 Pro. It does not certify performance on the minimum Windows PC.

Start the observer on 8787 first. Build the actual revision through the
Unreal lock. Use a new output directory outside Git each time. The motion
test starts its own Vite on loopback 5393, drives an adult round with a
synthetic launch and click shots, captures the game window only and closes
the editor it started. Keep that window in focus. Never run this during an
active simulator session.

```sh
tools/agents/unreal_lock.sh prepare npm run hq:setup
OUT="$TMPDIR/swingworld-round-$(date +%s)" tools/agents/unreal_lock.sh round \
  node scripts/hq/reference_motion.mjs \
  '-ExecCmds=r.TSR.History.ScreenPercentage 100,r.TSR.History.UpdateQuality 2,r.VolumetricCloud.ViewRaySampleMaxCount 20,r.VolumetricRenderTarget.Mode 0,r.SSR.HalfResSceneColor 1,r.AmbientOcclusionLevels 1,r.ScreenPercentage 65,r.Shadow.Virtual.ResolutionLodBiasDirectional 1,r.TSR.History.R11G11B10 1,r.TSR.RejectionAntiAliasingQuality 1,r.TSR.ShadingRejection.Flickering 1,r.Shadow.Virtual.SMRT.RayCountDirectional 1,r.Shadow.Virtual.MaxPhysicalPages 2048,r.Shadow.Virtual.AllowScreenOverflowMessages 1,r.BloomQuality 1,t.MaxFPS 0'
```

These settings are an uncapped experiment. No change was made to the
shipping defaults. With the above settings TSR reconstructs a 1080p output
from a requested 65% linear resolution. Frame times are from Unreal, not
the capture utility. The Retina window captures include the window frame.
Compare only runs of the same revision and profile. Save the command,
audit, motion.json and images. Match the launch, spin, wind, assistance,
lie and landing, not just the input speed.

The harness fails if the approach or putt is missing, the putt misses,
the repeated shot lands over 1 mm away, required captures are missing or
a measured frame lacks focus. A complete run is not an FPS or visual pass.
The 1% low is 1000 divided by the mean wall time in ms of the slowest
ceil(N/100) frames. Use separate segments for stance, flyover, both drives,
each approach, green and putt. Exclude no stutters. Compare the four fixed
views separately, using the identical game packet and CVar list.

### Evidence and remaining work on the surface branch

All trial pairs used one prompt with the same four benchmark images,
the same yellow-tee packet and matched fixed cameras. Review requested
gpt-6.3-astra xhigh with no fallback. The backend did not report the
returned model. Compare within each pair because separate judgements of
the same images vary. S1 compared the first surface revision to
the original pilot. The live motion test is separate from these grades.

| Trial | Commit | Compared with | Overall vs comparator | Tee / fly / rough / green | Lowest |
|---|---|---|---|---|---|
| S1 | 88ed8a6 | original R4 | 6.41 vs 6.62 | 6.50 / 6.58 / 6.14 / 6.41 | 4.5 |
| S2 | 27572cb | S1 | 6.58 vs 6.55 | 6.64 / 6.75 / 6.28 / 6.66 | 5.0 |
| S3 | 777950b | S2 | 6.90 vs 6.80 | 7.2 / 7.0 / 6.4 / 7.0 | 5.0 |
| S4 | ad52b7b | S3 | 6.80 vs 6.70 | 7.1 / 7.1 / 6.3 / 6.7 | 5.1 |
| S5 | 0cf79bf | S4 | 6.53 vs 7.15 | 7.0 / 6.91 / 7.21 / 5.0 | 2.0 |
| S6 | ef4ea64 | S4 | 6.70 vs 6.70 | 6.7 / 6.6 / 6.9 / 6.6 | 5.6 |

**Blocked after six trials. Keep S4 as the comparison build.** The S6
flyover has slightly darker steps at the nearest bunker tip. The equal
overall score does not clear the regression gate. No view reached 9 and
the weakest category was rough vegetation. Ball readability reached 9.

#### Why the surface method stalled

- S1–3 aligned the ground and grass colour fields and repaired placement.
  An 18 m tee exclusion could never pass a signed byte capped at 12.7 m.
  Sampling across the footprint preserved clearance and enabled 43 trees.
  The final placement audit found zero violations. This solves spacing,
  but reference 1 has a wet bank, varied water depth and a woodland edge
  with visible shrub and canopy layers. Reference 3 has better separation
  between terrain, tree crowns and distant relief. Adding trees alone
  leaves a uniform wall with weak contact shadows.
- After S3 the independent image diagnosis and Claude's code review
  shifted work to geometry. S4 anchored nearby grass to the resting ball
  instead of a camera target 38 m ahead of an 18 m activation radius.
  This restored 1,941 instances in the rough view. Reference 2 still has
  finer directional cuts and distinct collars. The near blades need varied
  curvature, widths, height and grouped growth tied to the ground material.
  None of the four references shows the identical ball close-up.
- S5 subdivided 3,076 bunker cells to 12.5 cm and raised a variable rim.
  Half-precision material coordinates lost sub-cell detail near 570 m.
  S6 reconstructed coordinates from world position and removed the bands.
  More samples on the same shallow profile still leave an angular brown
  outline and flat sand. Reference 4 has a cut turf shelf, exposed soil,
  sloped sand and grass framing the edge. Lighting alone cannot form them.

#### Next method for a separate decision

Start with an authored cross-section at the foreground green bunker.
Use a continuous contour and vary the cut, roll, depth and slope along
it. Verify rendered and playable heights against each other, including
ball rests, before expanding. Match measured sand, soil and grass texture
scale and roughness with rights-cleared materials. Preserve noon lighting
and test local contact shading. Compare S4 and the new section at ground
level and from the flyover before spending GPU time on more foliage.
Reuse meshes at distance and measure the same route. There is no evidence
yet that replacing Unreal would fix the missing geometry.

#### Motion control

The first S6 run holed out but failed the repeat check. The recorded
drives used feather and laser balls respectively. Full swings consume a
queued reward via takeSpecialBall, and a mulligan can therefore change
the ball. The harness now uses a standard ball only on its test instance
and rejects any special ball logged on either drive. No game rules changed.
The older 300.2 m versus 203.5 m discrepancy predates ball logging and
cannot be attributed conclusively. Keep the failed trace separate.

#### S6 focused measurements on M4 Pro

Standard-ball rerun completed with identical landing coordinates after
a mulligan and four counted strokes on par five. The engine logged one
Apple web browser snapshot error at startup. All six external window
captures were present and decoded. This is an automated local test with
the experimental settings above, without a launch monitor or projector.

| Phase | Mean FPS | 1% low FPS |
|---|---:|---:|
| Fixed tee | 62.90 | 57.48 |
| Fixed flyover | 62.34 | 57.06 |
| Fixed rough | 75.63 | 50.76 |
| Fixed green | 60.02 | 55.99 |
| Live tee | 66.54 | 63.43 |
| Live flyover | 67.20 | 59.83 |
| Drive | 75.93 | 59.42 |
| Replay | 75.85 | 60.96 |
| Approach 1 | 74.77 | 59.31 |
| Approach 2 | 89.62 | 62.32 |
| Live green | 87.03 | 78.05 |
| Putt | 73.13 | 55.90 |

Averages clear 60 but sustained 60 is unproven. The fixed green has
essentially no margin. Validate on the target Windows PC before signoff.

## Cut and parkland study, 30 December 2026

The owner selected photographic realism for golf in Sommar and Höst.
Only the Autumn Ridge 1 autumn pilot is active. Preserve the existing
Tecknat and Block choices, all children's minigames and the shot model.
The six new Pureplay reference images stay outside the repository.
Compare using the same four game views as before. Use the first two
references for material quality and the remaining views for composition.
Keep short midday shadows and the original functional and visual gates.

| Build | Comparison | Tee / fly / rough / green | Total vs control | Finding |
|---|---|---|---|---|
| C1 2f58a8f | S4, GSPro | 6.78 / 6.66 / 6.85 / 7.00 | 6.82 vs 6.72 | Better sand face and putting edge. Unfocused timing. |
| C2 c22c833 | C1, GSPro | 6.6 / 6.6 / 6.4 / 6.3 | 6.47 vs 6.52 | Reject the heather borders. First spindle load timed out. Warm startup passed. |
| C3 50e50ee | C2, Pureplay | 5.8 / 5.6 / 6.3 / 6.1 | 5.95 vs 5.75 | Improved rough, exposed horizon and hillside shadows regressed. |

Do not compare totals across different benchmark sets. Independent
reviews requested gpt-6.3-astra xhigh without fallback. Model identity
was not returned. The review after C3 placed vegetation, outdoor light
and ground transitions ahead of renderer changes. The close grass
material now uses the colours of individual blades without a canopy
pattern. Moving clumps follow the camera only within 40 m. A separate
persistent layer is needed for fairway margins and the distant banks.

### Reproduce contact and frame checks

Run the following from the worktree on macOS.

```sh
clang++ -O2 -Wall -Werror -std=c++17 scripts/hq/test_ball_contact.cpp -o "$TMPDIR/sw-contact"
"$TMPDIR/sw-contact"
```

The test covers 108,360 planes, an adjacent slope and a ridge. The
maximum sampled error was 0.589 mm on those planes. It is not a bound
for arbitrary terrain. Add bunkerball and sandtoe to the capture job
for the two stationary lies. The actual engine offsets for a1a4d8b
were +0.29 cm and -3.37 cm. Collision and score use the game packet.
Contact correction only applies to the rendered resting ball on the
reference bank, outside the tee, cup, green and water.

C3 fixed means were 66.79, 61.98, 70.92 and 69.71 FPS respectively.
A 365 ms rough hitch reduced its 1% low to 9.76. A focused four-stroke
live test completed with identical drives and eight phase means of
68.94–90.00 FPS. A 274 ms stall between phases was visible in the engine
log. Its onset and the fixed view stalls each coincided with the 61.1 s
engine purge interval. Include continuous play from tee through putt
alongside the separate phases and retain every frame, including pauses.

### C4 · permanent planting and continuous frame capture

37b4329 placed 14 groups of rocks and understorey in course space.
The stand audit found zero violations in 4,027 checks. In a paired
Pureplay review both C3 and C4 received 6.20. Tee gained 0.1 and fly
lost 0.1. The skyline looked less credible. Fixed fly and green averaged
59.83 and 58.35 FPS. Do not promote C4.

A game-thread sample during the minute hitch implicated the editor
Python plugin. Disable it for game-only measurement launches, keeping
Python available to content builders. On the focused C4 replay with
default GC, the first frame after collection took 67.491 ms. The full
run averaged 72.37 FPS but missed 16.67 ms on 150 of 6,079 frames.
These are development measurements, not shipping performance.

C4c split reachability and gather into nominal 1.5 ms slices. The
first two frames still cost 64.286 and 28.555 ms (145/6094 misses).
Do not adopt the experimental GC settings.

### C5 and C6 · blocked after six attempts

C5 (09d3d9f) shared a bilinear bank sampler between blades and terrain,
changed bank normals, lighting and rock scale. Audit 3957/0. Paired
5.41 vs 5.36. Fly 59.99, tee 62.86, rough 72.90, green 60.21 FPS.
C6 (948b966) used broad distant ribbons and broken reed colonies,
including 1321 shoreline groups, zero new shoreline shrubs. 3948/0.
Paired 6.00 vs 5.95. Tee 60.73, fly and green roughly 60, rough 72.35
with 39.21 worst-percent FPS. Keep C6 as the shoreline comparison.
Differences within each pair are more useful than scores across runs.
The open slopes, lack of depth between vegetation layers and weak
contact lighting persist despite adding geometry. Block this method.
Next address missing collision trunks independently and derive terrain
light occlusion from actual instance transforms. Keep all gates.

## Light and physical woodland · Autumn Ridge 1, autumn pilot only

L1 (859dcca) paired 6.40 against 6.30 for C6, with +0.20 at tee
and fly. Bake cover from the actual instances into a copy of the
ground shade map. Physical tests identified 25 missing in-grid
trunks. The new placement fits one upright tree into the rough for
those planned obstacles. No changes to the collision field. Capture
with --trace-stems and the actual --game-packet, then run

```
node scripts/hq/reference_stems.mjs packet.bin capture.log field.json
```

The optional field file contains the same game key and an obstacles
array of [x,z,height] from the active TreeField. The script checks
planar roots within 5 cm and the height stored in the packet, not
canopy dimensions or vertical alignment. Prior to L1 the packet test
failed 25 of 720. After L1 it passed all 720. The real 12-float audit
showed 0 violations, the retained obsolete five-float walk showed 19.
Another 812 actual field obstacles outside the grid had no packet tree.

L2 (4aec25a) paired 5.95 against 5.90, +0.20 in rough. Repartition
the dense tiles using the same seeds. On identical 64,138-blade
workloads peak construction per frame dropped from 14.92 to 2.63 ms.
Worst-percent rough performance still fell to 35.59 FPS. Do not equate
geometry generation time with total frame cost.

L3 (eec43d3) sent the actual perimeter trees, measured terrain rings
and 420 distant trees. All 1,532 active trunks now matched XY roots.
The new HQ tests passed for all 252 holes, also checking isolation
by byte comparison of summer, cartoon and block packets. Fixed tee,
fly, rough and green means were 59.81, 61.32, 64.73 and 58.35 FPS.
Rejected at 5.75 vs 6.02, fly 5.25 vs 6.33 with a bare left hillside.
Use L2 as the visual baseline. Reconstruct the perimeter past the last
physical tree with a graduated ridge and hierarchical stands. Keep the
physical tree matches and retest. No approved release.

### Light L4–L6 · blocked after six attempts

L4 (6fb1578) restored wooded slopes on triangles beyond the collision
band. Paired 6.10 vs L2 6.30. The smooth distant silhouettes cut
across the scanned peaks. L5 (37994ec) generated one square metre of
clipped turf from 245,000 blade profiles. The tee regressed by 0.1
and green by 0.2, overall 6.10 vs 6.15. Keep it experimental.

L6 (9f4d4c9) removed the duplicate opaque skyline and sized tree
models to the actual collision field. Pass a fourth numeric value
(crown radius in metres) in each field row for the width test. This
checks the larger imported horizontal half-extent against the radius
to 1 cm. It does not certify individual leaf, branch or trunk surfaces.
All 1,532 matched at the yellow tee, including the perimeter. The
current placement audit recorded 4,178 trees and other tall objects,
0 corridor violations, legacy counter 24. HQ tests passed. Compared
with L2, L6 achieved 6.40 vs 6.30, with 6.5 tee, 6.7 fly, 5.8 rough
and 6.6 green. Fixed means were 57.91, 59.93, 60.76 and 57.80 FPS
respectively. Keep L6 for physical correspondence, L2 for comparison.
No visual approval. Increased canopy coverage cannot solve the lack
of fine natural structure across the central play surfaces. New work
uses a distinct summer ground and water response on the same hole.

### Summer 1 · isolated golf study

Independent image review against six Pureplay references rejected the
candidate at 5.75 vs original 5.18. Tee 5.71, fly 5.66, rough 6.21,
green 5.41. Turf, edge transitions and direct light still look artificial.
Focused 1080p / 65% pilot means 58.05, 60.28, 63.62 and 58.26 FPS,
worst 1% 38.43. HQ suite passed 252 holes, link and browser return.
720/720 in-grid stems matched. No release or rollout.

### Summer 2–3 · rough rollback and mown turf

A579c84 tested clustered, swept grass and a different two-sided normal.
Rough regressed 5.5 to 5.0 and got darker. Overall 5.62 vs 5.75.
The 1% low at the ball fell to 24.50. Restored Summer 1 grass for 3.

The new periodic density bake, directional mowing and soil section
scored 6.00 vs 5.70 in a paired review of 3 vs 1. Tee 6.1, fly 6.4,
rough 5.5, green 6.0. No pass. All 720 in-grid stems matched. Tall
audit 0/4177 using the actual stride (legacy count still 24).
Static means 57.63/60.00/62.79/57.75. With HQ_SUMMER_STUDY=1,
reference_motion completed the yellow-tee drive, repeat to identical
coordinates, both approaches and a holed putt. At 1080p and 65% internal
resolution, 5662 focused frames averaged 67.30 FPS, 1% low 50.22,
861 frames late. Longest 60.212 ms, game thread 59.516 ms. Neither
performance nor visuals accepted. Address physical planting and shadows.

### Summer 4–6 · blocked on environmental construction

- c7bda27 grounded tee markers and grouped rushes. 6.10 vs 6.05,
  improved tee only. No woody shrubs in the pond colonies.
- 2687ddc tested volumetric cloud shadows (r.VolumetricCloud.ShadowMap 1
  for the capture only) with different sun orientation. 6.10 vs 5.90.
- 1076463 retains the original woodland eligibility before byte clipping.
  Green and bunker distances on the material map saturate at 2.55 and
  cannot encode thresholds of 4.5 and 2.8. The mask matched 1,048,576
  original half-float samples and the other binary arrays were identical.
  HQ tests include a separate 128-square field and unchanged stylized
  packets. Runtime layer totals 280 saplings and 421 understory plants,
  not additions. All 720 in-grid stems matched. Tall audit 0/4174,
  legacy stride 5 still reports 24. Static means 57.70/60.01/62.05/57.70,
  worst 1% 35.93. Web and Unreal built. HQ suite passed all 252 holes.

In the last paired review both 5 and 6 scored 6.30 (6.6 tee, 6.4 fly,
5.8 rough, 6.4 green). Retain 6 as the technical baseline only.
Re-scoring varies across reviews. Compare paired changes. Evidence under
reviews/summer by commit. No approval. More scattered instances failed
to connect lit leaf tips, dark roots and soil between rough and short cut.
Test coherent, slope-aligned Nanite patches in a separate branch.

### Nanite grass and wetland · not accepted

12d0fc7: rough 6.0 vs 6.4. Projected wires and hard patch boundaries.
a799743: 21 shrubs on five ledges, minimum 8.75 m from aim and pin
lines including footprint. Tie 6.15. Third experiment added basal
leaves and aligned blade widths. The mesh tangent warnings disappeared.
First review timed out, retry with an extra, separately graded AI concept
gave 6.0 vs 5.9 overall (rough 5.7 vs 5.3, fly 6.0 vs 6.1). Rejected.
Static means 57.64/59.76/59.70/57.93. One unfocused live run discarded.
Repeat completed drives, approaches and putt. 5592 focused frames:
66.43 FPS, 1% low 52.01, 1187 late. Of the 64.456 ms hitch,
59.534 ms coincided with collection and 48.853 ms with reachability
analysis in the editor process. No changes to GC settings. Test the
pond separately against the new concept using real in-engine reflections.

### Pond capture · rejected

The summer pilot uses an optional single HDR cube capture at the pond
centre with -HqMirrorPond. For the capture batch add --mirror-pond.
The first focused run (9f24fc2) scored 6.18 vs 6.14, tee 6.28 vs
6.14. A second version (b63d99d) uses the depth channel to reproject
reflections and places nine granite rocks. On a fresh paired review,
6.47 vs 6.45, tee 6.64 vs 6.57. The AI concept scored 9 as direction
only. Compare within each pair since the reviewer recalibrates.
Focused 1920x1080 static means (65% internal resolution) were 58.04 tee,
59.94 flyover, 60.00 rough, 57.60 green, 60.88 bank and 65.14 over water.
Bank 1% low 33.27. Capture is static, so moving objects and changing
lighting cannot update it. Side views are diagnostic only. Review still
calls out missing foliage depth, turf detail and shoreline structure.

### Forward tee and canopy diagnostics · rejected

- 561d15a. The generic marker function skips this course. Moving the
  clipped surface before the early return produced 70,167 leaves at the
  yellow tee. Tee 6.4 vs 6.3, overall 6.15 vs 6.12. Tee 56.91 FPS.
- b6a9c60. World-space clusters increased foreground luminance detail.
  On the 1920x1080 tee view, standard deviation of adjacent horizontal
  luma differences in [360,1540) x [865,1040) went from 3.15 (pond 2)
  through 4.45 to 7.55. The concept measures 14.71. Diagnostic only.
  Tee 57.31 FPS. Pink shoreline and green reflection artifacts caused
  rejection, 5.95 vs 6.05. Rough 1% low 26.38.
- e4797e9. Scanned tree materials without local tint overrides. Water
  artifact absent, but both fly and green regressed 0.1 in the paired
  review. Tee 57.39 FPS. Original material colours alone are insufficient.
  The two captures both froze the pond at engine frame 3. The next test
  waits at least 60 frames before the one-shot probe and readiness event.

### Delayed capture, tree models and shadow geometry

d505461 waits at least 60 frames. Three restarts showed zero strongly
magenta or green pixels in the pond strip (y=520..629, magenta R-G>38
and B-G>30, green G-R>70 and G-B>55). On b6a9c60 one run produced 1994
and 1679 respectively. This does not prove the artifact impossible.
Paired 6.4 tie with tee down 0.1. Not accepted.

fdc4912 tests beech and hornbeam at 76 flank positions. 720 packet
stems matched. 6.5 tie, tee down 0.1, green up 0.1. 2ab4c13 separates
leaf transmission from pigment. 6.1 tie, tee up 0.1, fly down 0.1.
At Nanite MaxPixelsPerEdge 0.75 and VSM directional bias -1, the tee
fell to 46.82 FPS and square canopy shadows remained. Rejected.

41b75b6 tests 1449 separate branch shadows combined in one procedural
mesh. Tee gained 0.1 but averaged 52.09 FPS, 6.5 tie overall. c217ec7
uses 161 spatial tiles and fewer, smaller leaves, 59.06 tee, 60.01 fly,
63.24 rough and 59.30 green. Rejected at 6.04 vs 6.08 (fly and green).
The live game with -HqMirrorPond passed a repeated drive, two approaches
and a putt. Across 5909 focused frames, mean 70.13 FPS, low 53.02, 240
late. A 72.282 ms drive hitch included 66.480 ms of garbage collection.
Static camera and live play differ. Neither passes stable 60.

### Static shadow cache, wet ledges and short rough

- 978082d restored the dense geometry in 161 tiles. Static tee 58.67.
  Paired 6.30 vs 6.35. Separate live test with single-thread incremental
  reachability requested at 1.5 ms still took 66.86 ms on the first
  iteration. 69.54 FPS, 54.09 low, 283 late / 5849. Settings discarded.
- ec75039 uses smaller double-sided clusters, caching only fixed geometry.
  Paired 6.1 vs 6.0 with tee 6.7 vs 6.5. Tee 58.22 FPS, rough low 41.44.
- The first outcrop patch on ec75039 was rejected despite a 0.1 tee
  improvement. Its footprint reached 0.17 m across the white pin line.
  c83f245 checks all tee directions and flag lines before placement.
  Ten scans remained, with 11.29 m minimum clearance. 46,206 samples
  within the bounding discs all had water norm below 1. 720/720 roots.
  6.00 vs 5.95, tee 6.5 vs 6.3. All are experimental, none accepted.
- de01680 reduced the exclusion around the ball. Discarded the first
  timing run for focus loss. Repeat focused means 58.47/59.43/65.44/58.50.
  The HQ test passed 252 holes, web return and link. 6a0326b exposed
  more bare ground, paired rough 5.7 vs 6.1. Reject that distribution.

### Radial lie treatment · blocked after six

The two populations had incompatible blade height, pigment and density.
7783484 staggered a short layer between patches. Rough 5.5 tie, 415 bright
pixels around the ball. A single population with radial displacement in
c77f3fb removed the oval, but rough dropped from 5.5 to 4.5, 247 bright
pixels. 031d303 limited bending to 33 patches, 350 pixels, rough 5.2 vs
4.8, 54.62 FPS. 90a63bb split the static and reactive shaders, 352 pixels,
rough 5.7 tie and 57.4 FPS. Bright pixels are a local diagnostic, not a
visibility score. Keep de01680 as comparison for playability. No accepted
version. Try clearance along the actual eye ray; 30 cm grass can mask the
ball 1.4 metres away at 12 degrees. Validate in motion and while aiming.

### Camera clearance in the summer study

- 587fbfb projects the ball into the sightline through the nearest patches.
  It left 271 bright pixels on the ball, 62.73 FPS in rough.
- 686e8c6 widens clearance for segments that cross the line between sampled
  vertices. 411 bright pixels, 64.31 FPS in rough, slowest percent 33.98.
  Paired Astra rough 6.1 vs 5.7, overall 6.4 vs 6.3. Angular blades and
  exposed ground still visible. Retained for tests only.
- An unmerged patch on 686e8c6 added 384 flattened blades to each model.
  Paired rough 5.7 tie, overall 5.8 tie. 411 pixels. First run unfocused.
  Focused repeat averaged 58.60 / 59.82 / 59.87 / 58.16 FPS (tee, fly,
  rough, green). Worst percent in rough 16.98 FPS. Collection frame
  101.598 ms. Discarded. Evidence under sightline/686e8c6-ray3.
  Next investigate continuous ground coverage and collection costs.
  Paired judgments vary between calls, so compare within each pair.

### Yellow tee verge

An unmerged trial on 686e8c6 placed 5614 plants including 1097 blooms
outside the short grass. The slope hides nearly all of them. The fairway
extends down the bank, so moving them upslope would invade play.
Astra 6.25 tie, tee 6.5 tie. Removed. Focused 1080p live play at 65%
internal resolution averaged 69.19 FPS, slowest percent 48.63 FPS.
382/5723 frames exceeded 16.67 ms. Longest frame 66.996 ms including
61.706 ms collection. Drive, repeat, both approaches and putt completed.
Evidence and patch under verge/686e8c6-verge1.

### Woodland shape and colour

1. Adding 1390 understory plants and reducing the tint exposed bronze
   foliage. Tee 6.5 tie, fly and green down 0.1. Removed (21dd303-grove1).
2. ef960a0 selects models by native aspect where the requested width
   and height distort a scan. 323/803 changed, 437 to 181 above 1.5x.
   Checked all 1532 summer obstacle root positions and crown radii, all
   stem contacts registered. Tee 6.7 vs 6.6, fly 6.3 vs 6.4, overall 6.3
   tie. Repeated rowan fruit breaks up the near right canopy. Unaccepted.
3. Replacing the rowan with beech removed red highlights (5510 to 1
   pixels in the right flyover crop), but exposed branches. Tee 6.4,
   fly 6.0, rough 6.1, green 6.1, 6.15 vs 6.30 overall. Discarded.
   All three archived under grove. No visual acceptance. Investigate
   ground response and canopy structure before further planting.

### Timing of the GPU profile

The fifth shadow experiment broadened the sun from 0.54 to 1.1 degrees
and raised sky intensity from 0.78 to 1.20. The median of a right-bank
luminance crop rose from 64.9 to 73.7 without improving local contrast.
6.2 vs 6.3, rejected. Patch and review at shade/ef960a0-shade5.

With --profile, the two legacy ProfileGPU requests fired on frames 7
and 49 before the reflection capture. Use a single request after 180
ready frames. Verify the GPU profile marker follows pond capture. The
first corrected sample (frame 245 after pond at 61) showed base pass
4.816 ms, depth 2.037 ms and cloud view 1.225 ms. Profile only to
identify bottlenecks. Run separate focused benchmarks for acceptance.

### More frequent memory collection in the editor

Repeat the live command above at 409db53 with HQ_SUMMER_STUDY=1,
-HqMirrorPond and '-LogCmds=LogGarbage Verbose'. Prepend
'gc.TimeBetweenPurgingPendingKillObjects 5,r.VolumetricCloud.ShadowMap 1,'
inside the existing -ExecCmds value. Separate folders for all three runs.
Keep this experimental. No shipping change. Use
`node scripts/hq/collection_report.mjs RUN1 RUN2 RUN3` for focused runs.
Frame totals include every transition from tee to putt. Collection
statistics cover pond capture through shutdown, including warm-up.

| Run | FPS | Slowest 1% | Late / total | Max wall ms | Max GC ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 69.52 | 55.79 | 264 / 5862 | 30.895 | 6.974 |
| 2 | 68.92 | 48.23 | 355 / 5794 | 59.223 | 6.845 |
| 3 | 69.40 | 49.61 | 254 / 5837 | 54.534 | 6.678 |

All three holed out. Two of 54 collection frames were late. GPU timing
was at least 16 ms on 835 of 873 late frames. The 60 FPS gate still
fails. Memory compression as the cause of the long intervals remains
unproven. Do not equate this editor measurement with a cooked build.

### Sightline and patch coverage · blocked after six

- Trial 4 laid blades over the local tangent plane. 375 bright pixels vs
  413. Astra 5.3 vs 5.5 rough. Removed. Patch under 3446d27-ray4.
- Trial 5 f020aae staggered patch cells at fixed density. 426 pixels,
  64.59 FPS rough, 41.59 slowest percent. Astra 5.7 vs 5.6 rough.
- Trial 6 distributed leaves around a common root with wind bias.
  425 pixels, 64.28 FPS rough, 30.01 slowest percent. Astra 6.4 vs 6.2
  rough, 6.30 vs 6.25 overall. Tee 6.5, fly 6.1, green 6.2.
  Strongest visual comparison, not accepted. The last two timing samples
  include default editor GC. Keep trial 5 as the performance comparator.

No more variations of sightline bending. The remaining exposed substrate
and ribbon silhouettes need different ground and blade geometry. Preserve
the actual lie, unassisted launch and camera controls. See sightline archive.

### Crown shadows · blocked after six

The last patch on f61ddcf removed long limb triangles and expanded
each local leaf cluster. 410296 proxy triangles. Tee 58.20 FPS, rough
64.66, slowest percent in rough 31.26. Astra 6.35 vs 6.30, with better
contact in flight and on green but stronger repetition on the tee's right
bank. Keep the prior ec75039 geometry as comparator. No approval.
See shade/f61ddcf-shade6. Revisit only with a different shadow source.

### Woodland margin trials

4. Patch 3446d27-grove4 reduced the dry tint and double shadow on low
   growth. Astra 6.15 vs 6.10. More uniformly green banks. Tested before
   the staggered patch layout. Kept in the grove archive.
5. Patch f020aae-grove5 selected 130 saplings and 84 ferns by distance
   to the cut within existing safety checks. 280 and 420 total. Astra
   6.47 vs 6.42. Repetition on two banks and flyover 57.94 vs 60.00.
   Held separately. The terrain band between edge and trunk line still
   lacks a continuous plant community. Moving collision trees would
   change play. Keep them fixed.
6. Patch f61ddcf-grove6 split 130 broad crowns over the same root.
   All 1532 physical centres and radii matched, fly 60.01 FPS,
   tee 57.83. Astra tee 6.5 vs 6.4, overall 6.2 tie. Repeated shadows
   intrude toward the fairway. Removed. Woodland trials blocked after
   six. Grove 4 is the retained colour comparison, 5 the planting
   comparison. Do not mix the independent score scales between reviews.
   Next change the source geometry and its shading as a single system.

### Summer photographic dome, two rejected studies

Compared the same four game-packet views with fe3d282. Local CC0
Kloppenheim 05 and 03 pure skies from Poly Haven, separately aligned
to the existing 60 degree sun. Source pages
[05](https://polyhaven.com/a/kloppenheim_05_puresky) and
[03](https://polyhaven.com/a/kloppenheim_03_puresky). No asset
redistribution. The second test also reduced skylight intensity to
0.54. The editor reported the dome active on the summer packet and
inactive on the following autumn load in the same process.

| Trial | Paired Astra control → candidate | Tee / fly / rough / green | Continuous FPS | Slow 1% | Late frames | Worst ms |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Volumetric control | — | — | 70.20 | 55.79 | 185/5910 | 29.975 |
| Sky 1 | 6.35 → 6.05 | 6.1 / 5.8 / 6.0 / 6.3 | 73.27 | 57.40 | 15/6165 | 43.890 |
| Sky 2 | 6.2 → 6.1 | 6.0 / 5.9 / 6.5 / 6.0 | 73.57 | 59.91 | 8/6187 | 28.256 |

One focused live run each, 1080p output at 65% linear resolution,
five-second collections, motion blur and depth of field off. The
fixed five-second Sky 2 green sample averaged only 59.88 FPS.
The first dome flattened light and the second showed grey cloud bands
over bright ground. Keep volumetric clouds. Neither the speed nor the
visual gate passed. Patches and frames are in the local review archive
under sky/fe3d282-sky1 and sky/fe3d282-sky2. Review totals are as
reported by the independent reviewer and vary between pairs.

### Summer canopy materials and assembly shadows

All pair scores compare the candidate against the retained ray6
render, reviewed together against the six references. Compare changes
within a pair. The reviewer varies its baseline across sessions.

| Trial | Candidate vs control | Tee FPS | Outcome |
| --- | --- | ---: | --- |
| 1 | 6.8 vs 7.0 | 58.45 | Lost depth after separate split colour controls |
| 2 | 6.5 vs 6.6 | 58.34 | Lower transmission and neutral health offset retained bronze |
| 3 | 6.35 vs 6.40 | 58.28 | Model-specific controls still regressed flyover and green |
| 4 | 6.2 vs 6.0 | 57.90 | Assembly shadows improved depth but obscured the bank |
| 5 | 6.5 vs 6.4 | 58.51 | Fewer triangles and more light, right bunker partly in shadow |

The native UE material trace shows Tint BaseColor and Tint Translucency
are static switches. Gameplay species do not identify their settings.
Maple can select rowan, birch can select ginkgo and oak can select hornbeam.
None of the first three material overrides were retained.

After trial 3, switched to the imported Nanite assembly branch positions.
The editor prototype reads local bounding-box centres for living parts,
skips bone-relative transforms and reuses the original crown for missing
data. It samples them to place shadow triangles, leaving visible meshes
and collisions unchanged. This approximates the distribution of branches,
not the area of every leaf. Trials 4 and 5 produced 500776 and 312766
triangles across 1449 crowns, against 437827 in the control. Right bank
pixels below luma 45 in the same 540 by 95 crop at (1300,360) changed
from 29.2% to 66.4% and 51.9%. No visual acceptance.

Trial 6 thinned the outer shadows. Paired 6.575 vs 6.475, tee 6.9,
fly 6.5, rough 6.5, green 6.4. Fixed tee 58.89 FPS, green 58.81.
The dark fraction fell to 45.3%. In a fixed right bunker crop
(1315,548,200,33), 69.5% of the 2879 bright reference sand pixels
remained bright. Trial 5 retained 70.6%, trial 4 only 57.5%.
This is a local light diagnostic, not a visibility acceptance test.
Trial 5 live measured 70.70 FPS with 172/5960 late frames, slowest
1% 55.98 FPS. GPU time reached 16 ms in 165 of those late frames.

Blocked after six. The best paired improvement (+0.2 in trial 4)
cost too much bunker contrast. Retain the control and the opt-in
--trace-leaves diagnostic. Patches and review frames are in the local
leaves/fa4e740-leaf1 through leaf6 archive. Next investigate the
empty path slope and discrete yellow patch in the flyover.

### Summer approach, grass coverage

Two diagnostic flyovers isolated the yellow edge beside the approach.
Removing the sedge layer left the patch in place. Omitting PlaceGrass
removed it. The summer sod has a 34 m hard radius around the placement
centre. In the fixed right crop (1370,695,487,174), 13.71% of control
pixels met the rough colour diagnostic R>G-7, G>B+35, G>120. With no
PlaceGrass that dropped to 7.89%.

1. Taper from 13 to 32 m with world-space noise, full scale around
   the lie. 8.11% yellow. Fly 6.1 vs 6.2, overall 6.40 vs 6.42.
   The edge disappeared but the slope became bare.
2. Same with 854 fixed sedge clumps. Fly 6.3 vs 6.4, overall 6.60 vs
   6.625. Visible islands. Both trials archived under edge/5ee9a6b-edgeN
   and rejected. Next address the substrate between plants as well
   as clump coverage. Keep the path free.

### First reactive grass landing

The first landing with 37 reactive patches triggered four static mesh
waits and a synchronous package flush. Create the four empty components
and their shared material on the first grass pass instead. Their
lifetime still ends on a hole change. Load cost shifts to startup.
No changes to grass placement, physics, frame limits or material values.

Run `node scripts/hq/landing_report.mjs <run-directory> ...` on focused
reference_motion logs. Align the recorded continuous run to the engine
timings before taking 30 frames on either side of the first nonzero lie.

| Configuration | Max wall ms around landing | Max game ms | Mesh waits | Late / full run |
| --- | ---: | ---: | ---: | ---: |
| Standard, motionAir | 29.975 | 18.363 | 4 | 185 / 5910 |
| Standard, motionPre2 | 17.690 | 4.213 | 0 | 173 / 5830 |
| Edge 1, motionEdge1 | 79.903 | 63.687 | 4 | 192 / 5946 |
| Edge 1, motionPre1 | 17.904 | 3.540 | 0 | 196 / 5904 |

The standard preloaded run recorded 70.44 FPS, slow 1% 56.89,
worst 26.453 ms. GPU time reached 16 ms on 165 of the 173 late frames.
One run per configuration. No claim of stable frame pacing.

### Summer bank planting, trials 3–6

All trials use the yellow tee game packet, 1080p output and the same
65% TSR profile. Paired reviews compare against ray6. Scores vary
between reviews. Local archive in reviews/edge/163da27-edgeN.

| Trial | Method | Control → trial | Tee / fly / rough / green |
| --- | --- | --- | --- |
| 3 | Path and moisture driven sedge, continuous substrate | 6.2 → 5.7 | Rough 4.0 |
| 4 | Narrow blade geometry, 2975 fixed clumps | 6.3 → 6.4 | 6.4 / 6.5 / 6.3 / 6.5 |
| 5b | Two prebuilt spindle variants, 115 shrubs | 6.0 → 5.5 | 6.2 / 6.2 / 3.5 / 6.1 |
| 6 | Trace the opposite fairway edge at each path section, 200 shrubs | 6.33 → 5.56 | 6.42 / 6.50 / 3.00 / 6.33 |

Blocked after six attempts. Retain the control. Trial 4 was the best
paired alternative. Narrow blades removed the dark wedges, but left
the distant bank nearly bare. Its repeat averaged 57.74 FPS on tee.
The path bends too far away to seed the opposite bank by fixed offsets.
Tracing fairway crossings gave 110 left and 90 right. All 1532 trunk
positions matched, with minimum shrub clearances of 2.111 m from path
centre and 8.99 m from tee sightlines. These constraints miss the
moving lie camera. A shrub intercepted the rough view even with its
bounds clear of the ball. Any future tall understorey needs visibility
checks along the camera-to-ball segment for arbitrary lies.

Run `python3 scripts/hq/rough_report.py <capture-directory> ...`.
Longest dark horizontal run in the lower left went from 25 px to
132, 25, 67 and 89 px. Near-white centre pixels went from 425 to
426, 425, 394 and 0. Neither metric alone certifies playability.

Trial 6 live, focused through holed putt, 70.02 FPS, slow 1% 56.36,
222/5892 late, 212 with GPU time at least 16 ms. First landing had no
mesh waits. Claude identified a separate material issue: summer sets
both Autumn and CanopyOn to zero, disabling the normal variation and
pocket occlusion on distant rough. Test that independently of planting.

### Cloud self-shadow and summer rough relief

Opt-in summer study, yellow tee, 1920×1080 at 65% linear TSR. Separate
pairs against ray6. No setting or material promoted. Local evidence
under reviews/cloud/6eda31c-cloud1 and reviews/relief/6eda31c-reliefN.

- Cloud 1 capped r.VolumetricCloud.Shadow.ViewRaySampleMaxCount at 4.
  The log confirmed the override. 6.60 vs 6.60 with no reliable visual
  difference. Tee 59.13 FPS, green 58.61 FPS. Keep the existing profile.
- Relief 1 enabled the dormant rough normal and pocket occlusion paths
  in M_SummerLinks. Eight-pixel horizontal luminance difference in the
  left flyover bank crop increased from 5.06 to 6.44 on an 8-bit scale.
  Astra identified artificial mottling. 6.25 vs 6.40. Tee 6.5, fly 6.0,
  rough 6.2, green 6.3. Rejected.
- Relief 2 added an anisotropic two-pass distance approximation to both
  short grass and crown footprints. Render-only alpha peaks between the
  two. The metre grid is non-square even though the map is 1024².
  A standalone test verified 28,561 distances against the analytical
  eight-neighbour grid metric. Full packet test preserved all RGB bytes
  and zeroed the meadow envelope on every fairway sample. The live
  camera set matched 1532 trunk positions. Tee and green 57.70 FPS,
  rough slow 1% 28.77 FPS. No stable 60.
  Paired Astra 6.10 vs 6.20. Tee 6.6, fly 6.1, rough 5.8, green 5.9.
  Rejected. Sunlit detail improved, but the vegetation still lacked
  structure. The HQ suite passed 252 hole packets, browser handoff
  and bridge. Sward bake passed. Contact stress test passed 108360
  planes, worst error 0.589 mm.
- Relief 3 removed the pocket shading and blended the resident sod
  into the baked ground colour with a 22 m radius. The opening
  tee loaded 2630 patches instead of 8840 in the capture run. 6.10 vs
  6.20 (6.5 / 5.9 / 6.2 / 5.9). Ground colour exposed missing plant
  structure. Reject and change method after three attempts. The focused
  playthrough reached the cup, 70.28 FPS over 5918 frames, slowest
  percentile 57.25 FPS, worst 26.547 ms. Of 172 late frames, 159
  spent at least 16 ms on GPU. No mesh waits around first landing.
- Relief 4 changed to vertical masked strips following both terrain
  endpoints. The path texture was zero throughout this packet, so
  placement used the generated path centreline. 66505 strips in 81
  sections, at least 2.101 m clear including half-width. A camera to
  ball segment mask covers moving and resting balls. A separate CPU
  model checked 131072 segments. The actual rough view retained 425
  light pixels. All 1532 trunk positions matched. Straight, dark turf
  marks covered the banks in flight. Astra 6.20 vs 6.50 (6.6 / 5.7 /
  6.6 / 5.9). Reject. Do not retain isolated strips.
  Live 69.04 FPS, slow 1% 51.90, 323/5825 late, 313 at GPU >=16 ms.
  Longest 67.366 ms, including 66.791 ms render time. No late
  collections or landing mesh waits. Archive relief/6eda31c-relief4.
- Relief 5 tapered the 58741 remaining strips in groups. The fly view
  improved over the straight strips but yellow marks remained. Astra
  6.2 vs 6.3 (6.4 / 6.1 / 6.2 / 6.3). Live 68.87, slow 1% 53.11,
  362/5805 late. Rejected.
- Relief 6 joined 56126 terrain cells into a masked canopy. It cut
  across the grass behind the ball despite 425 light pixels. Astra
  5.6 vs 6.1 (6.2 / 5.9 / 4.5 / 6.0). Live 69.79, slow 1% 53.94,
  253/5863 late. Rejected. Archive relief/6eda31c-relief5 and relief6.
  All three runs with added masked geometry showed 67–73 ms wall
  spikes within six seconds of the opening capture, with GPU time near
  15 ms and no coincident GC. Cause unproven.

Blocked after six trials. Retain the control. Trials 2, 3 and 5 lost
0.1 within their respective pairs. No trial beat its control. Claude
identified the missing blade normals and recommended fixed, curved
Nanite meadow tiles with matching near-ball geometry. Keep this study
isolated from ordinary play.

### World-fixed meadow, summer pilot

1. Eight two-metre blade meshes and eight reactive copies. Closed
   thatch with a buried skirt. Tested 213890 sites, seven exclusions,
   manifold bed edges and repeatable geometry. Each tile has 3072
   curved blades. Measured 69102 beds, 48233 at half width instead
   of the estimated 13000–15000 tiles. The half-width population
   and visible planar beds produced a grid. The four-view review
   rejected the pilot at 5.1 vs 6.3, rough 3.5. Fixed tee 55.95 FPS.
   Focused playthrough 69.93 FPS, slow 1% 54.54, 171/5893 late,
   first approach triggered three bending tiles. No mesh waits,
   16.578 ms maximum in that landing window. Expand landing_report
   to detect both new mesh families. Archive meadow/e7c8ecc-fixed1.
2. Fixed meadow 2 removed the solid bases and used overlapping
   radial clusters. 70619 patches, 50376 reduced. The dark wedge
   diagnostic fell to zero and the ball retained 418 near-white
   pixels against 425. The newly exposed gaps cost 1.2 in the
   rough (5.6 vs 6.8), overall 6.0 vs 6.4. Fixed tee 58.10 FPS.
   Focused playthrough 70.19 FPS, slow 1% 54.51, 117/5913 late.
   Worst frame 67.801 ms, landing window max 16.257 ms. Rejected.
   Archive meadow/e7c8ecc-fixed2.
3. Fixed meadow 3 staggered the lattice, reduced density under
   crowns and blended pigment at distance. 63037 patches, 7830
   reduced. Review 5.85 vs 6.02, rough 5.4 vs 6.1. Bare ground
   remained visible under thin stems. 421 near-white ball pixels.
   All 1532 trunk matches and zero corridor violations. Fixed tee
   57.39, fly 59.80, rough 67.88, green 57.72 FPS. Rejected.
   A geometric diagnostic clips the generated triangles against a
   plane before measuring one-sided area. At XY scale 0.71, Z 0.64,
   full lattice pitch 1.32 m, nominal area above ground is 0.382
   square metres per square metre. A 5 cm rise reduces it to 0.120.
   This is a geometric sensitivity estimate, not pixel coverage.
   Requested Claude diagnosis and per-view Astra gap analysis.
   Focused playthrough 70.18 FPS, slow 1% 54.54, 149/5914 late.
   Worst frame 67.504 ms on tee. Six bending patches, no mesh
   waits, landing window max 16.609 ms. Archive meadow/e7c8ecc-fixed3.
4. Separate the static canopy from a short layer whose individual
   roots follow the terrain triangles. 46525 extra blades in the
   rough, max generation slice 5.64 ms. Paired review 6.1 vs 6.2,
   fly 6.0 vs 5.9 but rough 5.8 vs 6.2. Ball 418 near-white pixels.
   Tee 57.83, fly 59.80, rough 65.95, green 57.48 FPS. Focused
   playthrough 70.16, slow 1% 51.86, 167/5891 late. Landing
   window max 16.721 ms. Rejected. Archive meadow/e7c8ecc-fixed4.
   All four runs had a 55.9–79.0 ms render spike 50.1–50.9 seconds
   after the first timestamped engine log entry. GPU under 15 ms
   and game thread under 1.2 ms on each spike. Cause unverified.
5. A spiral distribution with 1024 three-leaf crowns instead of
   512 six-leaf tufts raised the area above the nominal plane to
   1.377 m²/m² at the same triangle count. Raised terrain (+5 cm)
   still exposed 0.744 m²/m². Review 6.15 vs 6.10. Rough 5.8 vs
   5.5 but fly regressed 6.0 vs 6.1 and the ball clearing looked
   artificial. Tee 57.85, fly 59.69, rough 63.95, green 57.69 FPS.
   Focused playthrough 70.18 FPS, slow 1% 55.25, 152/5903 late,
   worst frame 48.959 ms. First landing window max 17.405 ms.
   Rejected. Archive meadow/e7c8ecc-fixed5.

### Render timing diagnosis

Run `node scripts/hq/render_report.mjs DIR ...` on complete focused
reference_motion runs. The report matches every consecutive wall and
GPU sample to the post-pond engine log. Render-only means that the
reported render duration exceeded 1000/60 ms while game and GPU were
within budget. Durations overlap. Never add them together or infer
the cause from this classification. The first five fixed meadow
experiments show their longest such frames at 50884, 50132, 50294,
50167 and 52195 ms after the first timestamped log entry.

A separate six-second macOS sample of the child editor beginning
8.2 seconds after pond capture found 1562/1915 render stacks waiting
in FVisibilityTaskData::ProcessRenderThreadTasks. Worker stacks
included FGPUOcclusion::WaitForLastOcclusionQuery and Metal sync.
This suggests testing a second buffered query frame. The profiler
itself adds stalls, so exclude this run from performance acceptance.
Compare the same code, camera sequence and resolution without sampling,
and check for stale visibility on fast camera moves before adoption.

### Fixed meadow conclusion

6. Local shadows on the bending canopy, clustered crowns, hue
   variation within a patch and flowering stems. The paired review
   found a substantial improvement in the rough (7.2 vs 6.5),
   especially density, seed heads and tonal separation. The
   flattened ball surround, stiff leaves and lower-left bare ground
   remain conspicuous. Tee 6.8, fly 6.4 (down 0.1), green 6.6.
   Overall 6.75 vs 6.60. Fixed tee 57.93, fly 59.73, green 57.72
   and rough 59.99 FPS. The latter includes a 97.873 ms frame with
   92.459 ms collection. 416 near-white ball pixels, 26-pixel dark
   run, 1532 trunk matches, zero corridor violations.

Blocked after six trials. Keep the existing summer sod. Archive
trial 6 as the strongest paired rough gain. The independent technical
diagnosis proposes fitting triangular patches to the terrain grid,
avoiding the current 5 cm tolerance and covering the ground with
curved basal leaves independently of the taller layer. Test this
as a separate architecture after the green surround. Neither a
higher triangle count nor a larger cleared disc resolves the causes.

Trial 6 focused playthrough 70.24 FPS, slow 1% 56.97, 159/5914
late. Longest frame 38.270 ms in flight. Landing window max 16.915
ms. Archive meadow/e7c8ecc-fixed6 with geometry, review and diagnosis.

### Visibility experiment 1

Same fixed 6 patch, gameplay script, 1080p output and 65% internal
scale. Console confirmed r.NumBufferedOcclusionQueries 2. Focused
playthrough 70.18 FPS, slow 1% 53.52. The worst frame shortened
from 38.270 to 30.068 ms, but total late frames rose from 159/5914
to 679/5897, including 340 render-only vs 89 previously. Late frames
with GPU over budget stayed close (53 vs 54). Reject the second
buffer. No shipping change. Archive visibility/a193d4e-query2.

Before retiring fixed 6, test:hq passed all 252 holes, browser switch
and HQ bridge. Sward and alignment tests passed. Ball contact passed
108360 planes, worst error 0.589 mm, ridge and seam checks included.
The archived patch matched the working tree byte-for-byte before
reverting the experiment. No fixed meadow changes went to main.

### Green surround, summer study

1. Convert normalized sand distance to metres with the screen
   Jacobian. Replace the broad AO halo with a slope-sensitive
   contact term. At the locked green camera the median longest
   dark brown vertical run across 920 columns fell from 24 to 5
   pixels. The camera and pixel test were unchanged. The paired
   review identified a depth regression and exposed segmentation.
   Green 6.3 vs 6.4, fly 6.4 vs 6.5, overall 6.45 vs 6.50.
   Focused playthrough 70.25 FPS, slow 1% 52.80, 201/5920 late.
   Rejected. Archive surround/9e39cdc-lip1.
2. Cubic reconstruction using four bilinear texture reads near
   sand, limited to 3.5 cm of visual displacement. Restore slope
   shading. Median dark band 7 px. The 95th percentile of the
   absolute second difference of the detected top edge at 6 px
   spacing fell from 2 to 1 px. The contour still read as artificial.
   Review green 6.8 vs 6.6, overall 6.45 vs 6.40. Tee 58.71, fly 60.02,
   rough 65.34, green 58.38 FPS. Focused playthrough 70.37 FPS,
   slow 1% 56.38, 234/5927 late. Rejected. Archive surround/9e39cdc-lip2.

   The game packet has zero woodland-eligible cells in the 35–46 m
   band beyond the pin within 26 m either side (2730 cells). Grass
   residency ends 34 m from its current centre, logged 0.2 m from
   the pin in the green view. This leaves an uncovered interval.
   The woodland mask and gameplay margins must remain intact.
3. Align green normals with surface colour. Add a perimeter pass
   around the putting cut. Green 6.7 vs 6.5, overall 6.65 vs 6.60.
   The brown edge stayed at 7 px. Tee 58.05, fly 59.82, rough 63.98,
   green 58.00 FPS. Focused playthrough 70.14 FPS, slow 1% 53.76,
   236/5904 late. Rejected. Archive surround/9e39cdc-lip3.
   Requested independent technical diagnosis of the rear bank and
   per-view Astra gap analysis. Switch from surface shading to
   terrain-rooted vegetation on the rear slope.
4. Rear slope, 5440 additional patches. Green 6.6 vs 6.5,
   overall tied at 6.5. Hard border and yellow stippling.
   Live 69.8 FPS with 209/5889 late. Rejected (surround/9e39cdc-lip4).
5. Diffuse coverage behind pin, 5779 patches. Changed 14.74% of
   slope pixels above the diagnostic threshold vs 25.15% in 4.
   Green 6.4 vs 6.3, overall tied at 6.2. Green 57.29 FPS.
   Live 69.96, low 53.32, 218/5883 late. Rejected (surround/9e39cdc-lip5).

## Paired evidence and revised loop

Run `python3 scripts/hq/paired_reviews.py ARCHIVE lip4 --through lip4`
on the local experiment directory. Through lip4, 9 of 32 paired
reviews improved, 2 tied and 21 declined. Median change was -0.10.
Same control paths scored 6.0 to 7.0. Reports round differently.
Matching prompt, image paths and requested model cannot establish
identical bytes or served model. Never extrapolate points per hour.

Leaf4 gained 0.20 overall but lost bunker light. Fixed6 gained
0.70 in rough but lost 0.10 overhead. All six relief trials lost.
Prioritize structural gaps across views. For each distinct gap,
commission a separate read-only Claude proposal. Challenge it on
projected appearance, engine path and units, motion and other views,
frame budget, and recurrence of a specific past failure. Require a
revision or rejection with evidence for each. These are five checks
within a proposal. Independently inspect the code before implementing.
Isolate each hypothesis and record a measurable rejection condition.
Compare all four game cameras against a fixed control in one fresh
Astra review without previous scores. Recheck promising results.
Keep the original attempt limits, functional tests, full build,
focused live timing and visual gates before any acceptance.

For material-only iteration after full setup, with unchanged texture
inputs, run from the worktree on Mac (replace UE with engine root).

```sh
tools/agents/unreal_lock.sh summer-preview "$UE/Engine/Binaries/Mac/UnrealEditor-Cmd" \
  "$PWD/unreal/SwingworldHQ.uproject" -run=pythonscript -HqPreviewSummerGround \
  "-script=$PWD/unreal/Scripts/build_content.py" -AllowCommandletRendering \
  -unattended -nosplash -nopause -stdout -FullStdOutLogOutput
```

Check for SUMMER PREVIEW COMPLETE and shader errors. Preview changed
only M_SummerLinks by size/time inventory of 190 SW assets in two
tests (24 and 20 seconds). The full setup marker is left alone.
Always rebuild normally for validation and after reverting.
6. Replaced the second grass loop with 215 static understory
   instances in eligible woodland behind the pin. Only 0.44% of
   pixels in the rear slope crop (500,385,900,95) changed by more
   than 12 mean absolute RGB levels vs trial 3. Green 6.2 vs 6.0,
   overall 6.2 vs 6.1 against ray6 as reported. No evidence that
   undergrowth improved on trial 3. Tee 57.91, flyover 59.65,
   rough 64.04 and green 57.90 FPS. Matched 1532 stem positions,
   425 bright ball pixels and 11.29 m minimum rock lane clearance.
   Live 70.05 FPS, low 56.77, 206/5895 late. Archive surround/8ec04cc-lip6.

Surround blocked after six. Keep trial 2 as the simpler archived
edge study. Restore control. The playable clearance and woodland
mask leave the exposed foreground outside the planting zone.
Neither repeated distant mesh placement nor denser camera-local
sod resolved this transition. Return with a continuous ground
cover solution across the collar and bank.

## Sun-space canopy study

Paired report option `--views` shows only four of 32 trials improved
three views without a fourth-view loss. Leaf4–6 and edge4 did this.
Investigate integrated coverage along sunlight rays instead of
independent random patches. Compare tee shadow interruptions per
row and preservation of the 2879 lit flyover bunker pixels together.
Ray6 had 40.4 interruptions per row, leaf4 21.8 but only 57.5%
sand retention. Do not treat either proxy as a visual score.

Three separate Claude reviews used the captured tee and concept,
each with five objections and a revision. My implementation decisions:

- Shadow. Confirmed 60 degree sun before BuildGround and a linear
  BGRA texture path. Test sun attenuation with a height ramp and
  preserve trunks. Replace repeated 2048-square calibration passes
  with a histogram. The calibration estimates integrated projected
  coverage. It cannot guarantee equivalent light on sand. Require
  the paired crops and inspect motion for smearing.
- Canopy. Do not blanket 1532 trees with 18 solid meshes apiece.
  At 1280 triangles per bough that is over 35 million source
  triangles. First test light distribution from assembled branches.
  Any geometry study needs independent near/far cost and ball tests.
- Shore. Confirmed the live cube capture uses scene colour with
  depth and two intersection refinements. Isolate first-hit sampling
  before moving rushes. A 12-step probe risks GPU time, streaks and
  disappearing reflections at grazing angles. Check the reflected
  height, an oblique view, and the 11.29 m lane margin.

Use `python3 scripts/hq/canopy_report.py CONTROL CANDIDATE`
on matching 1080p game frames (numpy and ffmpeg). A lower local
contrast alone can also mean blur. Compare coarse contrast and
sand preservation. Camera changes invalidate the crops.

1. Field1, 3b495f8. Sun-projected transmittance from proxy leaf
   positions, trunk geometry retained. Verified light function in
   Unreal log. Build 265 ms for 1449 crowns and 2898 triangles.
   Tee 59.40, fly 61.94, rough 64.46 and green 60.00 FPS. Fixed
   paired review 6.30 vs 6.40. Tee -0.2 and fly -0.3. Rejected.
   Retained 98.85% of 2879 sunlit bunker pixels. Right bank local
   RMS 61.39% of control, block contrast 102.41%. The softened
   image lost directional detail. Focused gameplay 72.77 FPS,
   slowest 1% 58.67, 37 of 6124 frames late, worst 29.48 ms.
   This single run cannot establish a performance improvement.
   Archive transmittance/3b495f8-field1. Next use measured living
   branch locations and two kernel sizes at equivalent proxy area.
2. Field2, 3b495f8. Real assembly centres with two kernel radii.
   Fixed tee 59.97, fly 61.98, rough 64.82 and green 59.40 FPS.
   6.25 vs 6.35, tee and fly each -0.2. Retained 92.57% of
   lit bunker pixels. Right bank local RMS 54.21%, coarse 106.82%.
   Live 72.23 FPS, slowest 1% 55.52, late 119/6083, worst 49.21 ms.
   Archive transmittance/3b495f8-field2. Rejected.
3. Field3, 2d7c1a1. Hybrid field with 157941 sharp shadow
   triangles including trunks. 58.91 tee, 60.59 fly, 64.26 rough,
   59.35 green. Paired 5.8 vs 6.0 with three view regressions.
   Live 71.25 FPS, slowest 1% 53.47, 116/6005 late. Rejected.
   See transmittance/2d7c1a1-field3. The review found weaker
   ground contact and smeared shadows. Requested Claude diagnosis.
   Retire the light function. Switch to visible crown volumes.
   Also isolate the pond first-hit hypothesis on control lighting.

## First-hit reflection

1. Changed only the mirror pond ray intersection. Twelve expanding
   steps bracket an occluder, then two secant refinements. Confirmed
   a 512 px scene capture at frame 60. In x=450..649 from row 520,
   the reflected texture before three smooth rows grew by only 2 px
   at all three RGB deviation thresholds (6, 8, 10). Target +4 px.
   Paired 6.70 vs 6.67, tee 6.9 vs 6.8. Tee 57.99 FPS, fly 59.92,
   rough 63.94, green 57.37. Rejected before moving any rushes.
   See first-hit/3bffc1f-hit1. Do not retain shader or infer a
   gameplay speed improvement from a static camera.

## Visible crown study

Use `python3 scripts/hq/crown_detail.py CONTROL CANDIDATE`
on matched 1080p cameras. Compare log-luminance standard deviation
at 4 to 24 px scales with fine detail below 1.5 px. Linear exposure
multiplication leaves this ratio unchanged. Sky fraction is a colour
proxy and can change with tint. Inspect the silhouettes directly.
4. Bough1, 3bffc1f. Fitted ellipsoids to living assembly clusters.
   Imported a 404 triangle crown insert and spawned 44928 instances.
   Fixed tee 58.11, fly 56.92, rough 64.11 and green 56.84 FPS.
   Relative branch-to-fine ratio 1.62, 1.52, 1.34 on tee, fly and
   green respectively. Lit sand retention 99.62%. Large opaque
   surfaces showed through the original scans. Rejected 5.9 vs 6.1.
   Live 69.00, slowest 1% 54.34, 590/5817 late, 412 GPU over.
   Archive transmittance/3bffc1f-bough1. Editor-only assembly
   metadata would have to be baked before any shipping use.
5. Bough2, 5949072. 34092 smaller inserts, each 220 triangles with
   filtered leaf variation. Fixed tee 58.09, fly 58.74, rough 65.04,
   green 57.28. Relative contrast ratios 1.35, 1.32, 1.16. Retained
   99.65% of lit sand. Paired 6.0 vs 6.2. Large flat shapes persisted
   in the flyover. Live 69.61 FPS, slowest 1% 50.58, 315/5858 late,
   max 84.33 ms. Rejected. Archive transmittance/5949072-bough2.
6. Bough3, 5949072. Eight rotated, 70–85% scaled scans in the
   original non-shadow-casting batch. All eight fitted original
   root positions and radii. All 1532 collision roots retained.
   Relative ratios 1.003, 0.996 and 0.997. Paired 6.0 tie in
   aggregate, no view changed. Tee 58.30, fly 59.91, rough 64.47,
   green 58.22 FPS. Focused 70.32 FPS, slowest 1% 56.10, late
   192/5920. Archive transmittance/5949072-bough3.

Blocked after six. Keep control. Bough3 avoided the broad opaque
shapes but affected few projected pixels. The two broad-coverage
inserts filled gaps at the cost of implausible foliage sheets.
Meaningful reuse requires actual fine branch geometry with varied
leaf normals and light transmission, rather than a solid centre.

## Terrain submission study

Keep the same ground positions, UVs, normals, triangles, material,
apron, physics and frame settings. Compare independent bounds for
the 64-quad patches with control before and after the change. Verify
the active flag and identical refined cell counts in the game log.
Inspect every view for cracks or newly missing patches. Require green
frame time at or below 16.3 ms before considering extra bank geometry.

1. Independent component bounds via -HqTerrainChunks (capture
   --terrain-chunks). Confirmed 60 chunks and 3473 refined sand
   cells in both modes. Initial repeat lost focus in 191 rough
   frames, so discard that run. Paired review 6.25 vs 6.25.
   No convincing regression, no visual acceptance. All 1532
   physical roots matched, stride 12 violations zero, 425 bright
   ball pixels, 46206 rock samples with 11.29 m minimum clearance.
   HQ tests passed 252 holes, browser switch, bridge, sward,
   motion alignment, 13 Python checks and 108360 contact planes
   including ridge and seam, worst contact error 0.589 mm.
   Second repeat also lost focus. Valid A/B/A (tilesBase, tiles1,
   tilesClean2) FPS by view at 1080p, 65% TSR, identical packet:
   tee 58.20/59.50/59.25, fly 60.00/60.13/60.65, rough
   64.89/67.19/65.46, green 57.93/59.58/59.05. Mean absolute
   RGB, p99 and worst 30px tile differences within control
   variation in all views. Mixed fly result. Green gain only
   0.151–0.479 ms. Live 72.75 FPS, 1% low 45.54, 55/6121 late
   with 98.43 and 80.57 ms render stalls near green. No pass.
   Retain opt-in only for isolated measurements.
### Two isolated cost probes, no visual acceptance
- Flat-ground ceiling. Keep terrain chunks. Substitute constant base
  colour and vertex normals with roughness 0.85 in M_SummerLinks.
  Green 62.49 FPS vs 59.58 before and 60.24 after (all focused).
  Even this extreme diagnostic only saved 0.60–0.78 ms. Below the
  proposed 1 ms trigger for branching around zero-weight samples.
  Restored the original preview, repeated all four cameras.
- Nanite MaxPixelsPerEdge 0.65 alone. Same terrain and shadows.
  Tee/fly/green fell to 53.20/52.36/49.64 FPS. Branch vs fine
  detail ratios relative to tiles1 were 0.971/1.010/1.047 against
  repeat 1.001/0.996/0.999. Right crown P90–P10 luma range 45.7
  against 48.1 and 48.3. No justification to enable globally.
  Views are real static captures, not runtime performance approval.

### Woodland lighting checks
The independent art brief puts grouped woodland ahead of shoreline,
lighting, rough and turf. Preserve the mountain window and camera.
At 480x270 look for three readable groups on the right, then check
the flyover and the green for walls, repetition and lost openings.
Run python3 -B scripts/hq/stand_light.py CONTROL CANDIDATE alongside
canopy_report.py. Report the tee and central fairway separately.
A change beyond ±5% in either median is a warning, not a way to
award points. Use original 1920x1080 summer captures, same camera.
Do not compare native pixel spread to resized concept measurements.

#### Woodland, summer tee
1. Height bands across 14 existing flank groups, 158 instead of
   149 decorative trees. Paired 6.45 vs 6.50, fly and green -0.1.
   In the upper right 35% by 44% of the tee at 480x270, 0.05% of
   pixels changed by >10 mean absolute RGB steps, repeat 0.06%.
   Green changed much more (9.71% in its top 45%). Rejected.
2. Place 33 layered trees near the east side of the pond. Zero
   passed the existing clearance checks. Same scene 6.25 tie.
3. Search inland until the footprint clears the dogleg. 33/33
   placed and 2.47% changed in the tee region. 1532/1532 roots
   matched, no stride-12 violations, 424 bright ball pixels,
   99.72% of lit bunker pixels retained. Tee 59.80 FPS. No
   perceptible improvement per paired review (6.70 tie). Revert.
   Asked for technical root cause and switch to asset selection.
   The same control varies between reviews. Do not compare absolute
   scores across those trials as progress.
4. Replace rowan in the summer maple group with beech, leaving
   the separate groves alone. In the fly crop (1536,0,384,507)
   pixels with R > 90 and R > max(G,B)+30 fell from 7192 to 47.
   Over the tee right side (1248,0,672,475) 628 to 72. All physical
   roots matched, but sparse branches cost 0.1 in the flyover.
   Tee +0.1, total 6.30 tie. Rejected.
5. Second Norway maple scan in the pilot, including grove trees.
   Initial duplicate function error corrected before testing. Fly
   crop 38 red pixels, green top 484 rows 599 vs 14517. Paired
   6.30 vs 6.40 with fly -0.2. Tree colour alone is insufficient.
   Neutral BaseColor Noise Tint on ginkgo in an isolated control
   changed R>G by under one percentage point in each 140x196 fly
   window at y=292 centred on x=238/737/1523. No clear support
   for that parameter as the primary source of warm leaves.
6. Added a Silver Birch B variant in place of ginkgo. Two real
   starts exceeded the unchanged 60 s shown timeout during mesh
   preparation. No captures, no score. Reverted. Placement and
   species replacement blocked after six trials. Retain the
   original stand. Next investigate material coordinates.
   The timeout exposed a shutdown bug. Await exit after TERM
   and escalate only on the owned capture child before releasing
   the Unreal lock.

For trials targeting visible change in the right tee woodland use
python3 -B scripts/hq/stand_change.py CONTROL REPEAT CANDIDATE
--log CAPTURE.log before independent image comparison. Recheck
placement if no instances were placed or change is near control
variation. It never approves a build. A 4x4 box average differs
slightly from ffmpeg area scaling used in the initial reports.

### Crown-scale light, opt-in summer experiment
Use hq:setup then run the same Python content commandlet as the
summer ground preview with -HqPreviewSummerCrown. Use --crown-light
in capture_batch.mjs or -HqCrownLight for gameplay. Check [HQ_STUDY]
for the six broadleaf scans and the texture bound to each.
Keep the flag off outside the experiment. No visual acceptance.
No vendor material or binary is redistributed.

1. Instance-local height diagnostic produced one gradient per ginkgo.
   The first study uses original texture alpha and luminance, new
   species pigment, and the forward intersection with an approximate
   crown ellipsoid to attenuate incoming sun. Paired 6.30 vs 6.20,
   with tee +0.2, fly +0.1, rough equal and green +0.2. Reversing
   order with neutral file names gave 6.58 vs 6.50 (A is the study).
   Both comparisons favour it but remain below the bar. 1532 roots
   matched, 425 bright pixels and 99.58% of lit sand retained. No
   median tee or fairway shift. Static means 60.03/61.42/67.74/59.98
   FPS at 65% TSR, terrain chunks on. The branch-to-fine ratio
   improved by factors 1.138/1.046/1.001 in tee/fly/green, compared
   with 1.115/1.086/1.029 for pigment alone. Cannot attribute the
   paired win to the light term. Keep this as an experimental control.
2. Trial with world-space normals blended toward crown envelope
   over 40–120 m scored 6.0 vs 5.9. Detail ratios 1.178/1.072/1.034.
   Rough low 19.5 FPS and 423 bright pixels. No proof of a gain
   over trial 1. Keep the second version in the evidence archive.

Live check of the rebuilt first material, 1080p output, 65% TSR,
terrain chunks and pond mirror, five-second GC interval. All 24
expected [HQ_STUDY] bindings, six species. Completed repeat drive,
approaches and putt. 6127 focused frames, mean 72.80 FPS, 1% low
58.49 FPS, 68 frames over 16.67 ms, 27 GPU over, 34 render-only.
Longest 25.371 ms during flight. No 60 FPS acceptance.

3. Greener floor with the same crowns tied 6.50 vs terrain chunks
   (flyover −0.1). Blind comparison against the first crown treatment
   alone was 6.60 vs 6.50, with less surface variation. No clear win.
   Retain the control. Switch from pigment and normals to geometry.
4. Sampled scan branches away from play for 718/1449 crowns. Tied
   6.50, with green −0.1 and slightly better tee and flyover.
   The diagonal banding survived. Isolating hidden proxy casters
   specifically removed the bands. Right tee bank edge alignment fell
   from 0.737 to 0.555 with only those casters off and 0.543 with
   dynamic shadows off (original full-crop diagnostic). Neither
   diagnostic qualifies for scoring. The automated test now uses
   centred differences throughout, discarding the one-sided border.
5. Projected grove density with collision-free shadow geometry.
   30,678 triangles. 6.00 vs 6.30, tee −0.5. Disconnected shadows.
   Only 8% of the right bank below luminance 45. Normalized green
   and bunker radii saturate at 2.55, so subtracting 1.5 then
   dividing by 4 never gave more than 26.25% of intended density.
6. Corrected the range and density with irregular 97 cm cells.
   161,604 triangles. 6.18 vs 6.06 in its own pair. Tee and green
   +0.25 each. Preserved 99.79% lit sand versus trial 1, but 47.9%
   of the bank is dark, overwhelming the thin canopy. Tee 60.86,
   fly 62.64, rough 66.87 (low 31.66), green 61.44 FPS. 426 ball
   pixels and 1532 matching stems. Blocked. Reverted to the first
   optional study. All six trials in handover reviews/crownlight.

Separate foliage health diagnostic, 1 vs 10. Red over green
fraction fell from 37.59% to 20.96% in the spruce crop and 52.98%
to 10.19% in ginkgo, but also from 4.69% to 3.44% in hornbeam.
Failed negative control. No global health override.

Next isolate spruce needles and test their branch architecture.
The tee spruce projects to x418 at 119 m depth. Two equivalent
flyover spruces project to x1469 and x1369 at 119 and 121 m.
Hold exposure, camera and placement. Diagnostic frames may
identify causes only. Require new full-game pairs for review.

### Spruce coverage diagnostic (summer, reference hole only)

Build the optional M_NeedleDiagnostics via the locked build_content.py
commandlet with -HqPreviewNeedle. For the standard 1080p game packet
tee and fly2 capture pair, add --needle-key for magenta needles or
--needle-grey for 18% diffuse grey. Both use the same foliage atlas
and alpha clip of 0.42. Check [HQ_NEEDLE] in the engine log. The
diagnostic replaces the production shader and cannot measure its
exact opacity. Never score or benchmark a diagnostic as game art.

Run python3 scripts/hq/needle_report.py CONTROL_KEY TEST_KEY.
Read the three tee coverages inside the same control convex hull
from leader to base. Proposed ranges 50–65%, 70–85%, 55–70%.
Baseline 42.6%, 47.8%, 47.3%. Count small enclosed voids only as
a secondary check. Target 40% fewer 1–4 pixel holes (baseline 221
tee, 2405 fly), at least 80% of original large voids still open,
and envelope within 5%. The fly hull spans multiple visible trees.
Verify attachment, motion, all normal game views and collision separately.

Spruce trials, archived in reviews/spruce. First three are
diagnostics and have no art score.

1. Added 1,644 hanging sprays to the tee spruce and two flyover
   spruces. Coverage 42.8/48.2/47.8%. Small gaps 228/2387.
2. Rotated primary and secondary branches. 52.1/60.2/62.7%.
   417/2488 small gaps. Only 50% of large tee openings retained.
   Rotating the attachment points can also disconnect branches.
3. Attached 1,049 fans to existing hanging nodes, concentrating
   growth in the middle. 45.9/59.3/57.8%. Small gaps 312/2250.
   Preserved 50% of tee and 70% of flyover large gaps. Rejected.
   Switched to structural model replacements. Independent art
   review stressed the inadequacy of isolated hole counts alone.
   At 65/100/130% internal resolution original middle coverage was
   47.8/47.5/47.5% and tee key pass 60.03/40.55/29.80 FPS.
   Two-second samples at 100/130 for diagnosis only.
4. Substituted the full Nordmann Fir A model with original root,
   height and collision diameter. Tee 6.7 vs 6.4, flyover 6.2 vs
   6.0, rough 6.2 tie, green 6.3 vs 6.1. Overall 6.3 vs 6.2.
   Key coverage 75.5/82.5/85.9%. No large tee gaps survived.
   Outline +17.7%. Only 89.47% lit sand retained vs tiles1.
   Green 59.19 FPS, rough low 31.57. Rejected.
5. Mixed spruce and fir by grove with clearance along the sun ray.
   99.58% illuminated sand retained. Tee 6.5 vs 6.4, fly 6.2 vs
   6.0, rough 6.1 tie, green 6.4 vs 6.3. Overall 6.3 vs 6.2.
   Trees still merge in the flyover and the left conifer loses
   definition. Green 59.10 FPS, rough low 24.84. Rejected.
6. New curved trunk, 100 primary limbs and 498 secondary boughs
   as a local static Nanite assembly. Replaced 13 visible instances
   and measured their real roots without a duplicate shadow tree.
   All 1532 matched. Tee 59.91 FPS, green 59.80. Tee 6.7 vs 6.8,
   fly 6.4 vs 6.7, rough and green tied. Overall 6.5 vs 6.6.
   The 498 fans left the trunk exposed and the vertical tiers
   conspicuous. Blocked after six trials. Retain original trees.
   Trials 4 and 5 shared the best paired overall gain (+0.1).
   No binary assets in Git. The next focus is the ball lie.

## Rough at the ball · 2026-12-30

Summer reference stand only, dd7a514, crownLight1 control. Same
four game cameras with the six photographic benchmarks. Control
scores vary by review, so compare pairs within a row only. Bright
groups are connected detections of narrow highlights over at least
55 of 67 samples in the central 1230 by 650 crop, not a count of
actual leaves. The control had 209, luma 98.14 and detail 19.14.
White pixels are a separate readability check. They cannot establish
a correct lie or replace the live landing and motion tests.

|Trial|Rough control → trial|Overall control → trial|Groups|White|
|---|---|---|---:|---:|
|1|6.0 → 6.5|6.25 → 6.375|139|416|
|2|5.7 → 5.9|5.95 → 6.00|122|413|
|3|6.0 → 6.2|6.4 → 6.4|146|418|
|4|5.8 → 5.8|6.1 → 6.1|250|428|
|5|6.4 → 6.7|6.30 → 6.35|249|420|
|6|6.2 → 5.8|6.40 → 6.30|164|417|

1. Curved leaves, radial groups and short infill. Best initial
   rough improvement but repeated dark-centred fans.
2. Asymmetric clusters. Fewer long highlights, crossings looked
   like shredded straw. Fewer lines alone did not predict quality.
3. Five-leaf shoots with curved tips and baked overhead leaf area.
   The widest blades read as oversized sedge. A second blinded
   review ranked control above 1, 2 and 3, in that order.
4. Switched to the control geometry. Verified all vertex positions
   against all four originals. Baked projected canopy attenuation
   into a UV channel and dimmed the close substrate. Luma 93.54,
   detail 20.16. Greater contrast made bright strands more obvious.
5. Varied pigment by leaf age with a separate dry stem class
   while reducing attenuation. Luma 95.81 and detail 20.22.
   Flyover lost 0.1 in the paired review. An isolated diagnostic
   preferred its colour separation but called for half as much
   visible substrate in two near crops. No geometry change yet.
6. Following the diagnostic, changed one leaf in three to 55%
   height and 180% basal width, tapering over the last third.
   Kept original roots, seed heads, triangle count and lighting
   from trial 5. The separate 51-pixel highlight test in the
   630 by 440 left crop dropped from 183 to 157 groups (-14.2%,
   short of -30%). The dark fraction rose from 9.26% to 19.2%.
   The acceptance reviewer found oversized, angular ribbons.
   Tee 59.90 FPS, rough low 1% 31.38 during still capture.
   Rejected before live qualification. No stable 60 FPS claim.

Separate magenta substrate passes for 5 and 6 used the same locked
rough camera. Run python3 scripts/hq/rough_cover.py tuft5Key tuft6Key
from the repository with paths to the archived folders. At threshold
30 the visible floor fell from 62.67 to 45.35% and 65.03 to 47.97%
in the two crops. Relative reductions of 27.64 and 26.24% both
missed 50%. Thresholds 10 and 50 confirm the direction. Key frames
are diagnostics only, never acceptance evidence. Archived under
tuft/dd7a514-tuft6. Blocked at six. Keep the original sod and
address the bank at landscape scale next.

## Summer banks · 2026-12-30

On 016df81, use crownLight1 as the paired control. Measure
yellow highlights in the 600 by 200 flyover crop at (1250,680)
using weighted luma over 145, R-B > 48, G-B > 55, R > G-12.
This is a diagnostic of bright straw, not a plant count.

1. Matched material albedo and normal variation to the sway of a
   4.8 m verge and tapered sod height before the hard 34 m limit.
   Highlights 2.80 to 0.40%, but a smaller abrupt edge survives.
   Tee 6.5 vs 6.4, fly 6.0 vs 5.8, rough 6.0 tie, green 6.0 vs
   5.8. Overall 6.1 vs 6.0. Green 59.86 FPS. Not accepted.
2. Added 242 sedge patches in four groups at terrain intersections
   of the requested art targets. Minimum path clearance 10 m.
   Independent A/B preferred the new integration around both rocks
   but identified the fourth isolated clump and the distant fringe
   above the ball as artificial. 425 bright ball pixels. Tee 6.5
   vs 6.4, fly 6.1 vs 5.9, rough 5.8 vs 5.9, green 6.4 vs 6.2.
   Overall 6.2 vs 6.1. Tee 59.87 FPS. Rejected.
3. Tested redistribution with a separate random stream, terrain
   curvature and a softened envelope. Only eight of 2905 moved.
   0.61% of the left bank differed from the material-only trial
   by over 12 levels in any RGB channel. Target 25%. Minimum
   path clearance 12.01 m. 424 bright pixels. Against the original
   control, tee 6.5 vs 6.4, fly 6.4 vs 6.2, rough 6.5 tie,
   green 6.6 vs 6.5, overall 6.5 vs 6.4. Tee 59.81, green 59.91.
   Rejected. Changed method after three small paired gains.
4. Replaced bright sedge clusters with 176 scanned bracken plants
   with irregular falloff. Minimum path clearance 11.47 m and
   428 bright pixels. Tee 6.5 tie, fly 6.1 vs 6.0, rough 6.2 tie,
   green 6.0 vs 5.8, overall 6.2 vs 6.1. Green 59.99 FPS.
   Rejected. Dedicated art review identified the missing mid-storey
   on the right in tee and flyover, independent of the left bank.
5. Added 70 spindle shrubs in eight communities, leaving 8.75 m
   minimum footprint clearance across the tee lanes and pin lines.
   Compared to the first bank material, 1.38% of the tee target and
   7.34% of the flyover target changed by over 15 RGB levels.
   Tee 6.3 vs 6.2, fly 5.9 vs 5.7, rough 6.4 tie, green 6.0 vs
   5.7, overall 6.15 vs 6.00. The same reviewer noted coarse
   mottling at the green. These comparisons do not isolate the
   shrub contribution from the underlying ground material.
   Focused gameplay recorded 6110 frames, 72.45 mean FPS and
   58.52 slow 1%. 46 frames missed 1000/60 ms, including 14
   over on GPU and 25 over on render only. No misses at tee or
   on green, 12 in flight. Worst 28.434 ms, GPU 14.837 ms.
   Rejected. render_report.mjs now separates the four frames after
   a grass rebuild. Six of 335 nearby frames were late, versus
   40/5775 elsewhere. The same direction held in motionGC5, b, c
   and motionCrownLight1. This association does not establish a
   cause. No frame is removed and the budget is unchanged.
6. Young hazel, 29 instances on right flyover bank, none at tee
   after clearance checks. Flyover target 22.97% change, but brown
   foliage in summer. Tee 6.5 tie, fly 6.3 vs 6.2, rough 6.2 tie,
   green 6.3 vs 6.2, overall 6.3 vs 6.2. Green 59.68 FPS.
   4183 tall objects, no violations. All 1532 obstacle roots matched.
   HQ tests passed 252 holes, browser switch and bridge. Contact
   passed 108360 planes, worst 0.589 mm. Rejected. Blocked after
   six. Trial 5 had the largest paired gain. Keep control. Archives
   banks/016df81-bank1 through bank6. Next test a continuous meadow
   surface following the actual terrain instead of plant islands.

## Continuous hillside · 2026-12-30

Compare against crownLight1, without the bank material. Summer pilot
on 960a779 only. Eight terrain tiles, actual path audit, opaque leaf
geometry. These are isolated visual prototypes without collision.
For the 430 by 85 flyover region at (90,510), report the fraction
of pixels changing by over 12 in at least one 8-bit RGB channel.
Two control captures tiles1 and tilesBack differed by 0.02% there.
This measurement determines whether a change is visible, not whether
it improves visual quality.

1. Five tapered leaves per rooted patch, 6951 roots, 104265
   triangles and 6.25 m minimum clearance after subtracting 0.9 m
   from the centreline distance. Flyover 1.44% changed, 5.8 tie.
   Rough fell to 4.7 vs 5.9. Broad angular leaves at the ball
   despite 426 bright pixels. Tee and green tied. Overall 5.7
   vs 6.0. Rejected.
2. Two-sided leaves with a world-position offset pulling the coarse
   layer under the fine one between 54 and 27.5 m. Same roots,
   wider leaves. Rough recovered (6.5 tie, 424 bright pixels)
   but repeated clumps in the left field lowered flyover to 6.3
   vs 6.5, overall 6.50 vs 6.55. 29.91% changed. Rejected.
3. Three leaves spread further apart, 9707 roots, 87363 triangles.
   21.71% changed. Rough 6.9 tie, flyover 6.0 vs 6.1 and overall
   6.3 tie. 426 bright pixels. Rejected. Independent comparison
   preferred its smaller clumps but found sparse coverage, weak
   contact and a smooth crest. Change method to connected relief.
4. Eight tiles of continuous, opaque relief. 49739 valid cells
   and 99478 triangles, path clearance 5.52 m. 35.92% changed.
   Median apparent rock base overlap 3 and 4 px vs control
   (last blue-rich pixel along nine central columns). This met
   a local target, but exposed a conspicuous edge above the road.
   Flyover 6.1 vs 6.2, overall 6.32 vs 6.35. 425 bright pixels,
   green 59.77 FPS. Rejected.
5. Varied height and colour around the outer rim using four spatial
   frequencies. Flyover 6.25 vs 6.33 and overall 6.31 vs 6.33.
   35.67% change, 3/4 px rock overlap, 424 bright pixels at ball.
   The artificial diagonal persisted. Reject. A separate nine-camera
   traverse without ForceRes produced 1440 by 1080 frames. Exclude
   from acceptance and force the native resolution on the next run.
6. Match surface dry fraction and add two world-space scales of
   sward texture. 9.77% change. Tee 6.7 tie, flyover 6.4 vs 6.3,
   rough 6.7 tie, green 6.6 tie. Overall 6.600 vs 6.575. 427 bright
   pixels. Nine additional 1920x1080 stops, meadow0 through meadow8,
   spaced 6 m apart. All focused but 17 of 745 frames late. These
   are separate still samples, not continuous motion proof. The
   bank still looks bare. Blocked after six trials. Retain the
   original and the diagnostic cameras. The best small paired gain
   was trial 6. No change to serving code or physics.
   Archive meadowmesh/960a779-lea1 through lea6.

## Whole-hole planting and depth — 2026-12-30

Six studies against the same bank5 frames. Each line is a separate
independent judgement. Compare within rows because the control score
moves more than most changes. Totals below are as reported.

| Study | Control | Trial | Finding |
|---|---:|---:|---|
| 19 groups | 6.2 | 6.2 | Diagnostic only, duplicated fern batches |
| Deduplicate and bake after planting | 6.6 | 6.6 | Green +0.1 |
| Add porous crown discs to ground cover | 6.2 | 6.2 | Flyover -0.2 |
| Contour willows and bracken | 6.50 | 6.62 | Flyover and green +0.2 |
| Three tiers on eleven flanks | 6.8 | 7.0 | Green +0.3, repeated masses |
| Use scanned shadows on flank trees | 6.45 | 6.50 | Green 57.51 FPS |

Blocked. No acceptance. Preserve #5 for lighting trials. The cold
willow build exceeded the 60 s load timeout, so the mesh was built
in an isolated Unreal commandlet before retesting. No change to the
timeout. All 1532 obstacle roots matched in trials 4–6. HQ tests
covered 252 holes, browser switch, bridge and 108360 contact planes.
No stable motion pass or UI sign-off.

Local evidence lives under reviews/landscape. Run
`python3 scripts/hq/scene_delta.py CONTROL CANDIDATE` for coarse and
fine coverage. Compare matched frames, since motion also registers.

## Indirect lighting and frame pacing

Sky volume trial 1 on place5. Metal SM6 reported static lighting
allowed. A constant AO-only decal at 0.30 darkened shadow samples
by 30–45%. A world-space field of 32 slices, 2 m apart, modulated by
4694 plants took 97 ms at load. It changed open turf by at most
0.11% in stand_light.py, darkened the sampled shadow pixels by
13/30/40% and retained 99.41% lit sand. Paired 6.5 vs 6.5 as
reported, loss of woodland detail. Reject. No change to global lighting.

Focused continuous runs at 1080p, 65% TSR, M4 Pro, 16.667 ms budget.
The p99 is nearest rank. All late frames count, including transitions.

| Trial | Misses | Longest streak | p99 ms |
|---|---:|---:|---:|
| Willow contours | 86/6007 | 3 | 16.768 |
| Three tiers (place5) | 100/5992 | 5 | 16.809 |
| Three tiers and sky volume | 106/5965 | 7 | 16.806 |
| With CPU tracing | 109/5969 | 5 | 16.864 |
| Two buffered queries | 660/5958 | 5 | 17.147 |
| Inline RDG compile | 112/5959 | 22 | 16.976 |

The two buffered queries again made pacing worse. Reject both
scheduling changes. A single run per configuration cannot isolate
small effects. In the 23.82 ms render frame at 123.083 s in the CPU
trace, visibility took 12.71 ms (median 12.05), followed by an
unusual 7.75 ms task wait overlapping FRDGBuilder::CreateViews.
This describes one frame, not a proven general cause. On Mac use
UnrealInsights.app/Contents/MacOS/UnrealInsights via unreal_lock.sh
to export timing events, since the sibling executable did not find
the TCP plugin. Local records in reviews/skyvolume/4097c98-sky1.

## 2026-12-30 — penumbra, blocked 6/6

Paired against place5, not a series of absolute score gains. Filtered
shadows alone gained 0.05. Activating real shadows on the whole stand
lost 0.10, preserved only 69.78% of illuminated sand and missed 60.
Half the tint buckets lost 0.10 and retained 96.08% of sand.
Changed method to sky visibility by world position (tie), then directional
canopy self-shadow on 24 bindings (+0.10, right crown P90–P10 from 36
to 54). Extending to 27 bindings (+0.10, 6.8 vs 6.7) dropped the span
to 51 and reduced separation behind the green. Green 59.53 FPS.
Views 6.9/6.7/7.0/6.8. No acceptance. Keep p5 for comparison only.
Astra identified repeated tapering shadows, exposed banks and disconnected
plant layers. Test branch geometry separately with place5 as control.
Evidence in reviews/penumbra/440cfe9-p6 and preceding attempts.

## 2026-12-30 — right woodland edge, blocked 6/6

Paired with place5 using the same four game views, midday, summer
and 1080p. No rollout. Comparisons are within each review only.
The area diagnostic is the share of 10 px squares in x1120–1920,
y300–480 whose mean RGB changes by over 10 levels on average.
It measures change, not quality or projected plant coverage.

| Study | Tee before → after | Area | Result |
| --- | --- | --- | --- |
| 1 · Nine original beech assemblies | 6.64 → 6.50 | 31.46% | Pale trunks, brown foliage, 55% dark bank |
| 2 · Static summer material | 7.2 → 7.0 | 34.17% | 56% dark, tee 59.78 FPS |
| 3 · Restore trees, 62 shrubs, 408 ferns | 6.5 → 6.5 | 6.39% | Mainly at far right |
| 4 · Switch to persistent sedge, 9004 patches | 6.5 → 6.6 | 31.39% | Square yellow edge |
| 5 · Feathered 1678 patches | 6.9 → 7.0 | 18.68% | 57.56 tee, 59.20 green |
| 6 · 2225 simplified patches | 6.5 → 6.4 | 6.74% | Lost the coverage gain |

No other camera improved. Keep 5 as a visual experiment only.
Trials 3, 4 and 6 lacked focus. Exclude from performance conclusions.
Two invalid intermediates excluded from art evidence were the missing
static material permutation and zero instances due to treating a
normalized green value as metres. Shared placement checks restored.
Specialist feedback points to 13–21 m mature trees. Existing collision
heights reach 37 m here. Keep the physics intact while testing sun
transmission and reviewing stand generation. Local evidence under
reviews/beechstand/215055f-b1 through 13f2a82-b6.

### Directional stand depth preflight

Orthographic SceneDepth for StandNear components only on six 20.48 m
squares perpendicular to the actual sun, centred at ground height.
Fraction of rays without geometry between camera and target plane at
64 cm / 8 cm / 1 cm sample spacing, three immediate reads per size.

| X,Z | 64 cm | 8 cm | 1 cm |
| --- | --- | --- | --- |
| 99,-184 | 5.27% | 6.10% | 7.49% |
| 96,-199 | 5.57% | 5.57% | 3.41% |
| 103,-171 | 3.12% | 2.70% | 2.48% |
| 94,-215 | 0.19% | 0.10% | 0.01% |
| 103,-156 | 5.86% | 5.58% | 4.85% |
| 90,-228 | 0.19% | 0.10% | 0.04% |

Largest absolute difference 2.22 percentage points. Do not pursue
higher shadow resolution alone. This measures geometry coverage in
a plane, not terrain irradiance, leaf translucency, actual VSM LOD
or the proxy shadows. Evidence in reviews/solardepth/13f2a82-s1.

## First approach frame-time investigation · 2026-12-30

Run `node scripts/hq/approach_window.mjs path/to/motion.json` on
focused, continuous summer yellow-tee runs. The first approach starts
about 274 m from the pin and aims 145 m ahead. The normal chase
camera ramps from 0.9 to 1.95 seconds, subject to distance. This
diagnostic bins by elapsed wall time starting at the approach signal.
Keep all transitions and the original full-run requirements.

| Study | First approach late | Late from 2 to <5 s | Full run late |
|---|---:|---:|---:|
| CrownLight1 | 15 | 15/189 | 68 |
| Bank5 | 7 | 7/188 | 46 |
| Place4 | 22 | 21/186 | 86 |
| Place5 | 38 | 37/186 | 100 |
| SkyField1 | 36 | 36/185 | 106 |

Of 30,201 frames, 406 exceeded 1000/60 ms. The interval accounted
for 116 of 118 first-approach misses and 116 of 406 overall. These
are varied studies, not five repeats of an identical build.

In a separate SkyTrace run the 708 render durations match the
Insights frame sequence from 91.925 s with correlation 0.99992
and maximum absolute difference 0.069 ms. Mean WaitForVisibilityTasks
rose from 10.745 ms in the first two seconds to 13.404 ms in the
next three. Median GPU time rose from 12.91 to 16.07 ms. Timers
overlap. A wait alone cannot identify the limiting worker or GPU
dependency. Compare worker tasks and GPU timing in the same interval
before changing culling. No performance pass or art approval.

### Summer first approach and close grass, 2026-12-30

Run `python3 -B scripts/hq/approach_gpu.py PROFILE.csv RUN_DIR` on
a UE CSV capture and its matching engine.log and motion.json. This
diagnostic uses the original GPU counter columns, even as the CSV
grows new columns. It requires a unique timing match above 0.95
and an exact match for the shot's wall and GPU samples in the log.
Do not use a profiled run to accept performance.

In motionGpuCsv1, 5,300 frames matched the engine trace at offset
710 with correlation 0.99985. The first approach averaged 13.171 ms
GPU for seconds 0–2 and 16.028 ms for seconds 2–5. Basepass rose
0.771 ms, ShadowDepths 0.312 ms and VolumetricCloud 0.192 ms.
These counters do not explain all the delay. A separate 4x anisotropy
trial still missed 43 of 185 frames in the second interval and 86
of 6,028 overall. Keep 8x. HZB occlusion also missed 3,794 of 4,755.

Run `python3 -B scripts/hq/lie_guard.py CONTROL TRIAL MESH_A` on
sibling capture folders with matching .log files. The fixed 1080p
camera must show the ball at centre. Inspect a loss of connected
light pixels before seeking review. This is a regression signal,
not an art score. It cannot prove the near mesh was loaded, so
also check the individual pressed mesh names in the engine log.

Root fork 1–3 used the same 54 bending patches and 1,532 physical
tree positions. Control had 415 connected pixels. Fork 1 had 410.
Fine 2 had 411. Independent diagnostic comparison, control versus
Fine 2, scored tee 7.4 both, flight 7.1 both, rough 5.4 to 5.8 and
green 6.9 both. Better coverage but angular ribbons. Arc 3 bent
both edges together and recovered 416 pixels, but tee and green
averaged 59.37 and 58.44 FPS. Move extra segments to nearby clumps
only. All three are rejected. Local evidence in reviews/rootfork.

### Root fork blocked after six, 30 December

The first three studies above kept the triangle count of the control.
After the independent diagnostic and the engineering request, switch
to different meshes close to the resting ball.

4. Grow 2,304 blades per local patch with four to five longitudinal
   segments and twist, 18,432 triangles. All four mesh loads verified
   in Unreal's native log, as the capture reader filtered the marker.
   Matched 416 ball pixels. Fixed rough 57.94 FPS, slow 1% 52.46.
   Paired rough fell from 6.0 to 5.6, overall 6.8 to 6.7. Correcting
   apparent width revealed more mottled ground. Bottom-centre local
   contrast (SD of 10 px block means) fell from 16.3 to 10.9.
5. Restrict dense crowns to 10 patches within 1.15 m. Keep the 44
   outer meshes reactive with cheaper geometry. 416 pixels, rough
   59.33 FPS, slow 1% 26.96. Collection took 68.742 ms.
6. Merge 2,048 additional curved basal blades with the taller Arc
   canopy per inner patch. Rough 60.09 FPS, slow 1% 37.17, collection
   49.150 ms. Only 412 connected pixels. Tee and green under 60.

Reject all six. Best paired gain on rough was Fine 2 (+0.4) with
angular blades and reduced measured ball coverage. The controls
scored differently across pairs, so compare within pairs only.
Return to the reference sod. Local evidence under reviews/rootfork.
Do not spend another iteration on blade count alone.

### Sand depth and frame timing · 30 December

1. Deposit 01. At the locked green camera the median longest dark
   run over 920 columns fell from 24 to 14 px. Independent critique
   found lighter sand and a softer edge but less depth at left and
   rear. No numerical ratings returned, no approval. In focused play
   75 of 5,891 frames missed 60, mean 71.16, slow 1% 57.65. With
   directional shadow bias 1.5 the misses increased to 113 of 6,001
   and slow 1% fell to 53.44. Rejected.
2. Pocket 02. Vary toe, face and crest. A sweep of 724,511 samples
   found a maximum change of 32.964 mm. Green fell 7.70 to 7.65,
   overall 7.75 to 7.7375. Same 1,532 roots and 415 connected ball
   pixels. 252 HQ holes passed, worst synthetic contact error 0.589 mm.
   The contact offsets in sand and at the toe repeated at +0.29 and
   −3.40 cm. Reject and restore original geometry. The reference
   packet already falls by a median 0.87 m across 2 m at the rear
   of the greenside bunker before visual sculpting. Test lighting.

Run `python3 -B scripts/hq/timing_audit.py RUN/motion.json` or
supply the fixed-view .png.json files. This is a separate sanity
check, never an acceptance decision. The bunker camera reported
117.96 and 113.23 seconds of GPU time in separate five-second
captures. Do not equate that counter with time spent rendering.
The two focused gameplay runs had 81.98 and 83.07 GPU seconds over
82.78 and 83.89 wall seconds. Keep all wall misses in both reports.

### Deposit study closed, 2026-12-30

Six attempts archived under reviews/deposit. Compare only within
each review because the same control received different scores.

| Test | Observation | Decision |
| --- | --- | --- |
| Sand on slopes | Dark band 24 to 14 px, weaker depth cues, 75 late frames of 5891 | Reject |
| Recessed pocket | Green 7.65 vs 7.70, contact and 252 holes passed | Reject |
| Baked horizon | 5271 cells in 24.46 ms, paired 7.32 vs 7.30, green 57.70 FPS, ball 414 vs 415 | Best delta, fails |
| Reprojected fringe | 5458 groups, median edge change zero, green 59.18 FPS | Reject |
| Sun azimuth | 328 visible ball pixels vs 415 | Reject |
| Rake normals | Paired 7.50 vs 7.50, green 59.40 FPS | Reject |

The rear bank already drops a median 0.87 m over two metres.
Extra depth alone risks changing contact without making that drop
read in the midday view. Keep the original bank and sun. Reopen
only with a new method for showing the cross-section in game.
The independent near-grass study uses UV-encoded roots for rigid
blade compression. Its first Metal pass left soil exposed despite
419 connected ball pixels. No changes to shipped materials.

### Whole-blade compression, first three trials

The first material requested an unsupported Metal permutation. Even
though Unreal reported a successful import, discard those images.
Local non-Nanite usage then compiled cleanly. The 54 reactive patches
now use one encoded anchor per blade to resist ribbon stretching.
This is experimental and confined to local trials.

| Model | Connected pixels vs 415 | Result |
| --- | --- | --- |
| 1680 blades per patch | 419 | Exposed substrate |
| 5376 blades grouped into fans | 411 | Rough 54.82 FPS, visibility failed |
| Dense within 1.8 m of the camera, 12 of 54 patches | 418 | 6.9 overall vs control 7.1, exposed soil away from camera |

All tiered samples lacked focus. The rough GPU counter reported
38.27 seconds over 5.0 seconds of wall time. Neither the 63.4 mean
nor the GPU counter constitutes a pass. Restore the control.
The next method needs continuous low cover across the lie.

Check the mesh families as well as the dynamic material. One import
succeeded while the executable still loaded the previous four meshes.
The guard now rejects that case before counting visible ball pixels.

```sh
python3 -B scripts/hq/lie_guard.py place5 sedgeTier SM_SodA \
  --material MID_M_StemMetal02 --family SM_HillSedge02 --family SM_PressedStem01
```

## Ridge Studio, 2026-12-31
The owner's new rebuild request permits a new hole surface and matching
collision in the summer study on this branch. Retain the yellow tee, pin,
shot rules and the 9/10, minimum 8 in each category, native 60 FPS gates.
Use the same photograph, frozen baseline, camera and review prompt throughout.

Studio D · Use unreal/Scripts/build_ridge_studio.py once locally with the
Woodland02 graph installed. For capture add --studio to --bank --bank-beds
--mirror-pond --terrain-chunks --crown-light. Without that optional material
the bank path retains Woodland02. Tee 7.32 vs 6.65, 39.99 FPS. Disabling
sync gave 40.00 FPS, GPU 23.74 ms. Visual and performance goals still open.

## Retained rebuild G · 4957acc

M_Studio01, yellow summer game packet, --studio --bank --bank-beds
--mirror-pond --terrain-chunks --crown-light --trace-stems --width=1920
--height=1080 --warm=18000 --sample-ms=5000. Use the Unreal lock and
scripts/hq/capture_batch.mjs with this additional argument.

```sh
'--exec=r.VolumetricCloud.ShadowMap 1,r.TSR.History.ScreenPercentage 100,r.TSR.History.UpdateQuality 3,r.VolumetricCloud.ViewRaySampleMaxCount 12,r.VolumetricRenderTarget.Mode 0,r.SSR.HalfResSceneColor 0,r.AmbientOcclusionLevels 2,r.ScreenPercentage 100,r.Shadow.Virtual.ResolutionLodBiasDirectional 0.5,r.TSR.History.R11G11B10 1,r.TSR.RejectionAntiAliasingQuality 1,r.TSR.ShadingRejection.Flickering 1,r.Shadow.Virtual.SMRT.RayCountDirectional 2,r.Shadow.Virtual.MaxPhysicalPages 4096,r.Shadow.Virtual.AllowScreenOverflowMessages 1,r.BloomQuality 1,r.AntiAliasingMethod 2,r.TemporalAA.Quality 2,r.SSR.Quality 0,r.Nanite.MaxPixelsPerEdge 2,r.VolumetricCloud.ReflectionRaySampleMaxCount 4,r.VSync 0,rhi.SyncInterval 0,r.TemporalAACurrentFrameWeight 0.035,r.TemporalAASamples 16,r.Shadow.Virtual.SMRT.SamplesPerRayDirectional 3,r.Shadow.Virtual.Cache 1,t.MaxFPS 0'
```

Only the tee was independently rated. Six fixed-prompt comparisons
(A/C/D/G/H/I) scored 6.08/7.08/7.32/7.58/7.58/7.00 respectively.
H tied G with a flat forest belt. I replaced it with receding canopy surfaces,
but they showed strong vertical artifacts. Both were discarded. B, E and F
were diagnostics. G keeps native foliage shadows near the tee and the
original scanned mountain. Its pale horizon and leaf coverage still fall
short. The next structural experiment should validate an area-preserving
leaf-cluster mesh in motion using the same pivot, crown extent and trunk.
Use the same cameras to compare raster, shading and shadow pass cost.

## Follow-up · 2026-12-31 · M on the study branch only

The owner directed ongoing strategy changes beyond six trials. Retain the
9/10 per view and total, minimum 8 in each category, native 60 FPS and
functional requirements. G is frozen at 4957acc. The J local crown rebuild
is opt-in only. It tied G in the same review. K changed lighting and two
physical traps. Its first focused rerun was slower. L switched to selective
sampling of scanned ground layers. M also replaces the decorative spruce
stand with Baltic pines and uses a separate cool shader for the real hills.

For M start with Woodland02 and run build_ridge_studio.py (now creates
Studio02), build_ridge_surface.py (Studio03) and build_ridge_haze.py through
the locked editor Python commandlet once if the respective local packages
are absent. The opt-in J variant additionally needs build_ridge_crowns.py.
Do not commit any output packages. Capture a fresh yellow summer packet
from the game. Use G dimensions, timings and options with --selective
--ridge-pines --compile-assets, without --canopy-cache or --ridge-crowns.
The asset option only waits longer for first-time Nanite compilation.

```sh
'--exec=r.VolumetricCloud.ShadowMap 1,r.TSR.History.ScreenPercentage 100,r.TSR.History.UpdateQuality 3,r.VolumetricCloud.ViewRaySampleMaxCount 12,r.VolumetricRenderTarget.Mode 0,r.SSR.HalfResSceneColor 0,r.AmbientOcclusionLevels 2,r.ScreenPercentage 100,r.Shadow.Virtual.ResolutionLodBiasDirectional 0.5,r.TSR.History.R11G11B10 1,r.TSR.RejectionAntiAliasingQuality 1,r.TSR.ShadingRejection.Flickering 1,r.Shadow.Virtual.SMRT.RayCountDirectional 2,r.Shadow.Virtual.MaxPhysicalPages 4096,r.Shadow.Virtual.AllowScreenOverflowMessages 1,r.BloomQuality 1,r.AntiAliasingMethod 2,r.TemporalAA.Quality 2,r.SSR.Quality 0,r.Nanite.MaxPixelsPerEdge 2,r.VolumetricCloud.ReflectionRaySampleMaxCount 4,r.VSync 0,rhi.SyncInterval 0,r.TemporalAACurrentFrameWeight 0.035,r.TemporalAASamples 16,r.Shadow.Virtual.SMRT.SamplesPerRayDirectional 3,r.Shadow.Virtual.Cache 1,r.MotionBlurQuality 0,r.Shadow.Virtual.MarkCoarsePagesDirectional 0,r.Shadow.Virtual.MarkCoarsePagesLocal 0,t.MaxFPS 0'
```

M vs G tee scored 7.43 vs 7.10. Vegetation tied at 6.3. The near-threshold
gain is for the bundle. Component attribution is not proven. The controls
themselves varied by more than 0.3 across sessions. No release or rollout.

### M cost isolation, 2026-12-31

One M yellow tee run, 1920x1080 native, 18 s warm-up, 3.5 s to settle
after each switch, 5 s samples. All 1600 sampled frames focused. Results
below are diagnostic interventions, never candidate profiles.

| Variant | Wall ms | GPU ms |
| --- | ---: | ---: |
| M | 24.93 | 24.80 |
| Disable casting on 61 terrain tiles | 24.07 | 23.65 |
| Replace their material with engine default | 23.72 | 23.59 |
| Hide clouds | 23.46 | 23.35 |
| Sun shadow casting off | 18.85 | 18.73 |
| All four cuts | 16.60 | 16.49 |
| Restore M | 25.01 | 24.89 |

Removing all sun shadows alone still misses budget. Savings overlap. Do not
ship these switches. The temporary probe was removed and the editor rebuilt.
The ridge flank components already delegate to static shadow proxies (1526
crowns). Changing their native shadow cache policy cannot fix this profile.

### N · forest edge placement diagnostic

Use M plus --ridge-edge. Eight added shelves. First sites contributed
nothing after playable-footprint checks. Relocated using the actual surface
field, without changing clearance. In the N2 run the totals went from 28
to 50 rocks, 6439 to 7721 drifts, 102 to 284 shrubs. The tee silhouette
hardly changed. Focus was lost, no FPS result and no independent grade.
Do not enable by default. Change the way the crowns are lit next.

### O · left key, M plus --ridge-key

32 degrees, -1.94 radians relative to heading, 22.8 intensity. Native tee,
flight, green and rough measured 40.75, 60.12, 59.20, 56.60 FPS, 1% lows
38.01, 56.67, 50.50, 51.89. All focused. Tee and fairway median luma vs M
+0.16% and -1.24%, but right canopy rose from about 69 to 120 and the tee
lost its foreground shadows. 4562 tall checks, zero corridor violations.
Astra 6.95 vs paired G 6.75. Delta 0.20 inconclusive. Reject as default.

### P · Norway spruce V2

Use the M packet and lighting. Run the same offline crown commandlet as J
with -RidgeSprays, then capture with --ridge-sprays. Local V2 duplicates
1624 hanging sprays about their existing forks with alternating twist,
retaining only additions within the imported box. Checked the game log for
the V2 mesh. At tee, three visible conifers project to columns 1446, 1482,
1612. In the 244x227 region starting at 1420,25 the fraction of luma >175
changed from 38.75% to 37.65%. This is a brightness proxy, not a coverage
mask. crown_detail.py band/fine versus M 1.004 tee, 1.058 fly, 1.059 green.
No convincing tee improvement. No review consumed. Leave V2 off.
Focused P2 repeat, 40.21/56.44/58.05/56.22 FPS. No 60 FPS pass.

### Q · raised spine and deciduous crest

Same capture arguments as M with a fresh summer game packet. Projecting
three tall spruce roots into the tee identified the broken silhouettes.
Use two hornbeams and a birch on that shelf inside the previous fitted
crown radii. Raise the back of the right trap in the shared surface and
widen its sand. No changes to shot integration. Both landscape and studio
tests now run against their own designs. The earlier landscape test also
failed on b1db5b5 because it expected the original bunker count and tees.
The game explicitly selects studio. Verified identical game packet and
contact data before/after separating the modes. 1533/1533 trunk contacts,
4567 tall checks, zero corridor violations.

G 7.37 vs Q 7.65 in one paired tee review. Depth 7.9, light 7.6, trees
6.5, water 7.5, turf/sand 7.5, clarity 8.9. Gain below 0.30. Tee luma
+0.005%, fairway -0.86% vs M. Right bunker is too exposed. Next, pull
its near grass shelf 2–3 m into the sand, raise its lip 0.3–0.6 m,
and use the shared contour for the lie, bowl and visual edge.

### R · right lip follow-up

From Q, pull the near sand line inward by up to 2.64 m and lift the
front shoulder up to 52 cm. Shared signed contour, tested at three
points on the front and back faces. Camera, light and tee unchanged.
With M capture flags and the regenerated R game packet, the 230x110
region at (1020,310) contains 3892 vs Q 5050 pixels where red > 153,
red > green, blue > 112 and green - blue < 60. This estimates exposed
bright sand, not the physical sand area or an independent grade.
Focused native FPS (1% low) tee 40.08 (36.87), flight 55.98 (50.98),
green 57.29 (51.77), rough 55.23 (48.92). No performance pass.
1533/1533 contacts. 4547 tall checks, zero corridor violations.
Minor correction only. Do not copy the Q score to R.
