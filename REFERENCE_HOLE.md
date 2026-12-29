# Autumn Ridge 1, Höst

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
