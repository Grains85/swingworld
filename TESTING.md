# Testing

## Lateral calibration

Run `npm run test:flow` for the live Dart camera projection with simulated
hardware inputs at 0 and ±20 cm, physical widths 3.2 and 4 m, and both
straight and compensating launch angles. The unassisted pin must project
within 1 mm of the computed screen position. The older projection helper
in ballOffsetTest exercises legacy geometry, not current camera behaviour.
For installation checks measure the projected image width, use the 3.4 m
tee distance and an unassisted player. Compare several hits at centre and
on both sides against the physical screen before changing the correction.

## Blockkaos staged handoff

Run `npm run test:blocks`. The journey test holds back the HQ acknowledgement
for 30 ticks after a breach. It checks delivery exactly once and checks that
a click followed by keyboard adjustment matches the actual launch axis.
For pacing, measure real wall intervals from HQ with screenshots disabled.
Separate shots from warm changes, include the bridge and track worst frames
as well as percentiles. A high average alone does not meet the 60 FPS target.

## Bomb side damage

The journey regression shoots a tree, hits the left balcony, waits past the
normal four-second advance and then hits the main charge. Check the damage
packet, surviving opposite wing, golf ball radius and stage change. In Unreal,
repeat from a fresh start to exercise block lifetime initialization before
the cached collapse wave. Verify that the missing wing stays absent when the
remaining structure falls. The two 500-target challenges retain their rules.

## Blockkaos impact and aim

Run `npm run build` and `npm run test:blocks`. The journey test checks the
projected tee ball, a live zombie aim point, scaled mill and gate charges,
breakable tree blocks with zero building credit, first-collapse completion,
and the resident scene key during travel. The playthrough uses both profiles.
In Unreal regenerate the voxel materials with `-HqBlockkaos` through the
Unreal lock. Compare initial view, flash, impact, collapse and the next
building landing. Check the first two Story chapters for retained scenery.
Check Block golf after leaving the arcade and from a cold start.

For timing, sample the same shots with capture disabled. Report wall time,
resolution scale, p99, worst frame and count above 16.67 ms. Treat initial
loads, map changes and embedded browser interaction as separate measurements.

## Blockkaos journey

Run `npm run test:blocks` including `server/blockkaosJourneyTest.mjs`.
The journey test uses the game's click launch and simulation to verify all
12 raised greens, a gold bullseye, the spectator camera, the two switches,
three pillars, golem armour and core, and three stage transitions.
Use the separate region-one playthrough for adult and child shots.

Rebuild SwingworldHQEditor after C++ changes. On a prepared local project
regenerate the four Blockkaos materials (grass, path, sky and soft blast)
from the repository root with the editor closed. Keep generated content local.

```sh
tools/agents/unreal_lock.sh block-materials "/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/unreal/SwingworldHQ.uproject" -run=pythonscript -script="$PWD/unreal/Scripts/build_content.py" -HqBlockkaos -unattended -nop4 -nosplash -AllowCommandletRendering -stdout
```

Check cabin impact, collapse and then a range in the same process for stale
roof pieces. Capture takeoff, hits and aftermath separately from frame timing.
Measure through detonation in the 500-mob arena. A four-second sample can
end while the ball is still airborne.

## Illustrated tee regression

Export the game packet and its frame at the initial aim after loading
the hole. Save the frame fields key (from hqKey), cam, look, fov, ball
and ballR in a JSON sidecar named after the packet plus .json. The
capture_batch.mjs --game-tee flag requires the matching sidecar. Pass
--packet-dir and use tee jobs. This differs from --game-ball, which
keeps the test camera. Keep these files outside the public repository.

Run node scripts/hq/check_tee_pairs.mjs <packet-directory> 504 for one
tee across 14 courses, 18 holes and two styles. It checks unique keys,
the first start against the ball and camera, and both marker footprints
on the height grid. Check the rendered pairs too, especially on raised
tees. This test does not cover every seat or tee colour.

Regenerate local story materials with unreal/Scripts/build_content.py
and -HqRidgeStory under tools/agents/unreal_lock.sh. Measure focused
samples separately from loading and repeat outliers. Do not infer frame
pacing in flight from static tee measurements.

## Shared players and Robotfältet

Run npm run test:players for scoring. Reload a course after saving
12.5 and 20 HCP. Expect 13 and 20 strokes respectively. The second player
receives two on indexes 1 and 2, one elsewhere. Check partial cards, a
net tie and a gross one with three strokes received.

Run `node --experimental-strip-types server/golfFormatsTest.mjs` to check
a returning seat and a newcomer in the same round. The returning player
keeps the first result and earns two points for the missed second hole.
The new player starts with four points and zero strokes. Replaying a
missed hole replaces its credit. Match wins still decide match play.

Use Players on the main menu. Save two names with Adult and Kids.
Verify the tees tab shows both, with no second count or name form.
Cancel an edit and confirm the names persist. In Robotfältet check the
active name, swap assistance between shots, and verify score retention.
Run node --experimental-strip-types server/partyTest.mjs, npm run test:flow
and node server/kidsPlayableTest.mjs. The same measured short swing must
get a longer path for the child even after the party advances. A precision
click must still arrive on target. A shot falling short of the front rank
must miss with a normal ball. For Block use --tree-action separately
from --sample-ms so screenshot readbacks do not contaminate timing.

## Continuous play

Run npm run test:flow, npm run test:garden, npm run test:bubbles,
npm run test:minigolf and node --experimental-strip-types server/crystalFrontTest.mjs.
The old prompt assertions described superseded behaviour. Check that
shot eleven is playable without a decision, the round resets only after
the result and a manual exit never causes a later automatic restart.
For Robotfältet verify normal, bomb, vortex and TNT separately, including
the pre-blast delay and the shared HUD resetting after five shots.
The browser test logs time from navigation to each shot. Each round
must finish within 60 seconds. Check five distinct rendered target samples
at the same rounded position before firing. A long first interval includes
startup. Later gaps include ball flight, effects and travel.
Run npm run test:hq to check delivery of built, lit and shown for the
same hole. Inspect progress with the host connected and on web.

## Destructible Block trees

Run scripts/hq/capture_batch.mjs through tools/agents/unreal_lock.sh with
--tree-test --game-ball --sample-ms=6000 and a Block tee job. The probe
chooses a standing tree, sweeps a simulated ball through its lower trunk
twice, through its crown, then through the first opening again. A second
burst through the same empty opening fails the test. Repeat in a fresh
output folder with --tree-timing to avoid screenshot stalls during contact.
The .timing rows contain wall, GPU, game, render, focus and screen scale.
Only count windows with uninterrupted focus. Normal tee FPS is measured
separately. Check an adult shot in both Block and a solid-tree style.
The local editor exposes CPU mesh data. A cooked build must retain CPU
access on voxel tree assets to support the runtime mesh conversion.

## Block entrance and junior golf

Use the locked capture_batch.mjs with --arrival and a Block tee job. Repeat in a fresh process with --arrival --interrupt-arrival to simulate a shot after 900 ms. Check HQ_BLOCK_ARRIVAL start/restoration, the restored terrain, and absence of repeats at subsequent tees in the same round. Screenshot readback can delay frames. These timed stills do not measure animation FPS. Test reduced motion and immediate input separately in the host.

Run npm run test:physics for junior pace and exit tests. In a mixed group check the signed speed adjustment clears on player change. Check severe misses, edge putts, a well struck approach and an adult control.

## Integration checks on 2026-12-31

Local passes include production build, HQ, physics, all 16 flow paths, kids aim and deliberate misses, block world, realistic detail (198 holes, 921 bunkers), and focused Story/Bomb/Range clicks. Run GPU benchmarks separately from browser tests. Capture tee, fly2, green and flight with focus, and report both average and 1% lows. Flight is a synthetic rendering path.

## Verification on 2026-12-30

Reproduced the B-06 failure on `3f81f53`. On [PR #2](https://github.com/Grains85/swingworld/pull/2), `npm run build`, `npm run test:players` (583 forward tee boxes) and `npm run test:blocks` passed locally. The distance assertion is unchanged. The diagnostic now reports the gate 5 m ahead of blue. CI covers branch pushes and pull requests into main on revisions containing the updated workflow. The eight additional B-15 suites remain separate on `codex/repair-tests`.

## Handover baseline

Node 22. Results below: branch `handover` from `main` 6c9005d, 2026-12-29.

`npm ci` and `npm run build`: pass.

| Pass | `test:replay` `test:protee-link` `test:physics` `test:flow` `test:blocks` `test:garden` `test:bubbles` `test:minigolf` `test:hq` `test:holescore` `test:horsewalk` |
| --- | --- |
| **Fail** | `test:players`, in `server/courseTeesTest.mjs:73`. The script stops there, so the tests after it in the chain did not run. |

More tests live in `server/*Test.mjs`. Run one with `node --experimental-strip-types server/NAME.mjs`; several need Vite on 5173.

Passing: aimClickRemaining, audio, ballOffset, clickAim, clickShot, courseArchitecture, courseFlight, crystalFront, dart, desertMarksman, drivingRangeClick, followCamera, golfAnalytics, launchMonitor, openConnect, party, playerProfile, pointerTarget, puttGrid, roundSettingsPreview, zoomCamera.

## Historical failures on main at 6c9005d

Retested 2026-12-29: test:players passes including 583 forward tees across 14 courses. Gate placement now checks the span as well as both supports. clickCap passed five consecutive runs (worst 268 ms). Previously the first click holed out on hole 7, so the second click advanced the hole and the remaining points tested hole 8. Each measurement now starts on the requested tee.

Retested 2026-12-29: ballDynamics passes with retired morning values defaulting to day and all three supported selections round-tripping. i18n passes after adding English Blockkaos group and trilogy entries (107 UI keys, 45 games, 6 groups).

Direct horse picks now intersect the animated mesh. The old proxy sometimes intercepted
ground clicks through empty space near an ear or between legs. Five idle allGamesClick
runs passed. With Unreal rendering, Galopplopp and Pony passed five times (worst
0.04 m and 0.13 m). The full suite passed runs 1, 3, 4 and 5. During concurrent
terrain tests run 2 missed the Driving Range latency limit (3122 ms) and mini-golf
distance limit (0.48 m on hills). B-14 still needs five consecutive loaded passes.

| Test | Message | Note |
| --- | --- | --- |
| courseTees | block-valley hole 6: a gate stands -5 m behind blue | real layout fault |
| ballDynamics | expected 'morning', got 'day' | probably stale: midday is now the default |
| i18n | expected 'Block Chaos', got 'Blockkaos' | probably stale name |
| blockWorld | block-valley #1: ground 10.79 is not the column top 11 | not investigated |
| fantasyGolf | candy-land hole 4: fairway 46 % steep at 28 % | fixed on seasonal branch, full suite passes |
| realisticDetail | dino-safari #4: apron face turned over or near vertical | not investigated |
| smartAim | H13 layup looks down the fairway, not at the flag (-1.9 degrees) | not investigated |
| clickCap | worst 112 ms | may depend on machine load |
| allGamesClick | galopplopp over the click limit, worst 1.46 | not investigated |

Not run: any other server test not named here. CI (`.github/workflows/ci.yml`) runs `npm ci`, the build and unit tests; it does not test Unreal.

## On the unfinished branches
- Flyover: `node server/flyoverTest.mjs [--only=autumn-ridge:1,magic-golf:7]`. 142 failures before, 726 at 84e81b9.
- Bomb: `server/bombLodgeCollapseTest.mjs` fails, "kids: barrel block counted as lodge".
- Story: ring, quest and chapter 1 playthrough tests pass at 46a4d67.
- Kids: garden, HUD and Crystal Front tests pass at ea3e425; `kidsPlayableTest` was stopped without a result.

## Unreal
Engine: `/Users/Shared/Epic Games/UE_5.9`. From the worktree root:
```
"/Users/Shared/Epic Games/UE_5.9/Engine/Build/BatchFiles/Mac/Build.sh" SwingworldHQEditor Mac Development \
  -Project="$PWD/unreal/SwingworldHQ.uproject" -WaitMutex -FromMsBuild
"/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/unreal/SwingworldHQ.uproject" \
  -run=pythonscript -script="$PWD/unreal/Scripts/build_content.py" -unattended -nop4 -nosplash -AllowCommandletRendering
```
Do not add `-NullRHI` to the content build. `HQ_VOXEL_MATS_ONLY=1` rebuilds only voxel materials. Generated content is in `unreal/Content/`, gitignored, and separate for each worktree, except that `swi164/wt/unreal/Content` is a symlink to the live checkout: never build content there.

## Capture
`-HqShot=/path.png` writes a 1920x1080 frame when the hole is ready; `-HqView=approach` moves the camera (see `unreal/README.md`). Branch capture scripts are listed in `STATUS.md`. Delete old frames first: some scripts treat an existing file as finished. If the Mac's screen is locked the app renders plain blue. Do not try to unlock it.

A visual test counts only with frames from the running app, a review file from `visual_review.py`, and the functional tests for that area.

## Seasonal course coverage

Run `node --experimental-strip-types server/seasonalCoursesTest.mjs` for all
504 packets. Optional zero-based shard and count arguments split by hole.
The test uses reduced surface maps and verifies terrain parity, hole identity
and seasonal parameters. It does not measure Unreal frame rate or realism.
The Candy Land opening pond crosses the centre line by design. Check dry
fairway on both banks and a submerged midpoint. All width, grade and
bridge thresholds remain in force.

For the native seasonal render use the existing local scan library. Run
`unreal/Scripts/build_seasonal_turf.py` once after Studio03 and
`unreal/Scripts/build_instanced_stone.py` for the installed rock, mountain
and voxel materials. Run each as an Unreal Python commandlet under the
single Unreal lock. The derivatives stay under local /Game/SW and never
belong in Git. For paired first-hole tests pass `--packet-dir` to
`scripts/hq/capture_batch.mjs` with <course>-summer.bin and
<course>-autumn.bin captured from the running game. Cold compilation may
take many minutes. Reject material errors. Treat unfocused samples as
image evidence only. A 1300 ms diagnostic does not establish sustained FPS.

For tee visibility diagnostics add `--game-ball` to fit the visible ball to
the lens and place it on the packet tee. Use the same option on both sides
of future comparisons. The earlier fixed-size capture remains the default.
Never infer terrain height for a raised tee from a separate local field.

## All-course Block and Tecknat

Run `node scripts/hq/check_style_packets.mjs <packet-directory>` on 504
fresh hqHole packets. Use `course-block.bin` and `course-cartoon.bin`
for hole 1, then `course-h2-block.bin` through `course-h18-cartoon.bin`.
Keep packets and all captures outside Git. Exercise the GPU budget with
`clang++ -std=c++17 scripts/hq/test_style_budget.cpp -o /tmp/sw-style-budget && /tmp/sw-style-budget`.

From an idle Mac, in small batches with a **new output directory** each time:

```sh
tools/agents/unreal_lock.sh styles node --experimental-strip-types scripts/hq/capture_batch.mjs \
  --packet-dir="$PACKETS" --game-ball --out="$OUT" --width=1920 --height=1080 \
  --sample-ms=5000 --jobs='cliff-coast:2:block:tee;cliff-coast:2:tecknat:tee'
```

Check audits.jsonl for corridor and both backdrop counts. Discard timing
if focused is false. Report FPS and 1% low separately, including the
render scale range from rows[][5]. A stationary tee sample cannot establish
a minimum over a round. Check flight separately before claiming that.

## Continuous Blockkaos timing

On Mac with the editor closed, run from the project root (UE_BIN can
override the local 5.9 binary path).

```sh
tools/agents/unreal_lock.sh arcade-timing node --experimental-strip-types scripts/hq/arcade_pacing.mjs
```

This standalone test sends a simulated shot on each of 14 stages and
records the renderer continuously, including both mode switches. It
forces stage loads rather than waiting for objectives to complete.
Report the first load separately. The continuous window starts after
the first load and includes every subsequent load and shot. Any loss
of focus invalidates the run. The test does not measure browser UI or
the time before Unreal emits its first timing sample.
If focus is lost, the harness completes the route for diagnosis and exits
with an error. It logs the first affected phase and the frame span and
episode count per affected window. Never combine unaffected phases from
different runs to claim a pass.
