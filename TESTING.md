# Testing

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

On codex/repair-tests, fantasyGolf, smartAim, realisticDetail, blockWorld, courseTees,
clickCap and test:hq passed on 2026-12-29. Candy Land 1 has a mapped pond centred
near the middle waypoint. The test now checks the water and its depth at the
midpoint and checks fairway on both sides. The previous midpoint expectation
contradicted the mapped carry. Höstparken 13 now checks its actual landing line,
with a separate >10° dogleg on hole 1. The aim sweep covers 2,036 layups on 14 courses.
Block coverage includes 95,056 columns. The apron test checked 930,006 vertices.
Visual comparison recorded in STATUS.md. These results do not describe main.

Direct horse picks now intersect the animated mesh. The old proxy sometimes intercepted
ground clicks through empty space near an ear or between legs. Five idle allGamesClick
runs passed. With Unreal rendering, Galopplopp and Pony passed five times (worst
0.04 m and 0.13 m). The full suite passed runs 1, 3, 4 and 5. During concurrent
terrain tests run 2 missed the Driving Range latency limit (3122 ms) and mini-golf
distance limit (0.48 m on hills). The next five loaded runs passed consecutively with Unreal on Autumn Ridge 1, without parallel terrain tests. Driving Range peaked at 506 ms in that batch.

CI 52623735412 later hit 793 ms on Driving Range (700 ms limit). After
skipping terrain queries safely above the highest possible green, nine local
clicks matched before/after excluding times (358 to 323 ms worst). The separate
34-point test also passed (33 within 0.3 m). Verify on hosted CI before closing.

| Test | Message | Note |
| --- | --- | --- |
| courseTees | block-valley hole 6: a gate stands -5 m behind blue | real layout fault |
| ballDynamics | expected 'morning', got 'day' | probably stale: midday is now the default |
| i18n | expected 'Block Chaos', got 'Blockkaos' | probably stale name |
| blockWorld | block-valley #1: ground 10.79 is not the column top 11 | not investigated |
| fantasyGolf | candy-land hole 4: fairway 46 % steep at 28 % | not investigated |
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
