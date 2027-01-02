# Swingworld roadmap to a commercial release

## Current playtest queue (supersedes older milestones below)

- Golf picker: cold selector and incremental preparation tested in Chrome. Cold and warm blue tee labels tested in Swedish and English. Check installed click-to-paint and early Round Settings with non-white tees. Check all loading screens and hover art.
- Goal Shots: sport-specific arenas restored. Verify the installed HQ window switches cleanly in both directions. Both minigolf mills passed a full rotation geometry test after recessing the cinnamon tower.
- Robot train: two simulated minutes held at first station. Verify station lock with live input. 3D train approach restored. Check transitions and lighting for the alpine and night encounters on hardware.
- Horse Day: three throws, automatic apple and walk into wash transition tested. Inspect muzzle contact and departure camera in play, including repeated rewards in Runt hagen. Four/six-fence arena circuit tested. Check turn pacing, return-side scenery and spectator detail on projector. Check tack, camera, handoffs, gallop and horse menu.
- Block openings: Story 7–15 now assemble landmarks during the camera sweep. Verify in native HQ. Bomb and Range have 2.4 s builds. Check native frame timing and improve Range scenery. Story 1–6 now assemble local props and objectives. Range has wooded terraces. Open-world challenges have camera arrivals and falling target pieces. Block golf has an elevated arrival and web tree assembly. Check native terrain timing and large static block buildings. Maintain early shots, live collisions, frame pacing and distinct story beats.
- Story: stage an action, objective and resolution on every map, linking all 15 into one rescue arc. Check dragon wing motion and defeat in native HQ. Quarry cart, three-lock vault, golem shield and pharaoh awakening and defeat tested in Chrome. Lavabron now requires extinguishing both halves of the fire wall. Two aimed shots tested in Chrome. Gate breach and tower heart in 14 tested in Chrome. Check final-act junior carry and dragon difficulty on hardware. Check these in HQ and revisit gate, targets, flicker, contrast, HUD and pacing. New terrain in 7–15 is a first pass. Live target selection passed simulated shots on all nine.
- Wind Gate: web seams and ledge clearance tested on 18 holes. All 18 native seasonal views checked after rim and fog work. 1,613 planar flags all below turf. No continuous cuts in four-view review, check local transitions on 6 and 18. Improve remaining vertical sawtooth along the grass/rock boundary (notably 5 and 9), vary turf shading and check arch alignment on 11 and 15. Check rescue and routing in the installed game, then revisit Cartoon and Block.
- Verify Bomb collapse, side damage and scenery, Range aim and arrival, Robot Field powers and occasional films, all garden variants, bowling chip and spin, player-only assistance and Dart calibration with real hardware.
- Check every menu and game for old profile variants, live player changes and continuous play. Review actual gameplay against the illustrated cards.
- Measure transitions and impacts at 60 FPS, especially Old Heath, Horse Golf, stable, Story and Bomb. Obtain independent visual review before claiming 9/10.
- Finish playful Block and Cartoon course events. Rank and repair the weakest holes last. Reconcile historical release tasks with current CI before treating them as open.

## Quick wins first across the backlog

1. Restore one shared interface in all games. Verify Garden Defence 3D
   shows level and progress to the next level even on a junior profile.
   Check player access, shot help, tee alignment and hover artwork.
2. Garden Defence 3D — give the enemies the character of the menu art.
   Distinguish targets by silhouette and effect. Local blast, rare large
   TNT clearing the field, temporary ice freeze and slowing slime.
3. Check Bomb scenery collisions and Robot Field TNT frequency before
   larger black hole, story, obstacle bowling and stable sequences.
4. Save the full weakest-hole pass for last. Give Cartoon playful animals
   and Block destructible villages with residents, distinct from seasonal
   courses. Prototype a tiger retrieving the ball in casual play.

## Blockkaos Story — Solbyn opening and stability (open)

- Reproduce flashing blocks on a locked camera and slow pan, at the gate
  and after destruction. Check overlapping faces, depth precision, texture
  filtering and shadow crawl in Story, Bomb, Range and Block golf. Compare
  frame sequences, not only stills. Remove spent markers on quest completion.
- Give Solbyn a warm timber village by a stream, lit windows, planted paths,
  roof silhouettes and cool distant hills. Separate foliage, stone, wood and
  the playable target by light and colour. Keep one clear line to the bell.
- Stage a roughly ten-second skippable in-engine opening. Establish a quiet
  village, let a zombie wave break the entrance and strand a resident, then
  follow their gaze to the bell and settle behind the ball. Only then cue
  the first shot. Show the rescue and carry it into the next quest.
- Recheck against the menu with Astra (intro baseline 5.8/10). Verify new
  start, skip, replay, cleared gate, saved progress and 60 FPS in motion.

## Player controls and junior assistance — partially verified

- Keep the Players icon reachable throughout menus, rounds and mini-games.
  Allow changes to player count and individual skill without restarting,
  losing scores or changing the shared adult interface.
- Protect junior golfers from water, falling off islands and going out
  of bounds across Wind Gate and every regular course, in all styles.
  Prefer a visible, gentle correction towards a safe lie before landing.
  Recover to playable ground without penalty if a bounce or roll escapes.
  Test short carries, long shots, wide misses, rollouts and mixed rounds.
  Apply protection per player only. Preserve adult hazards and scoring.
- Test short, ordinary and strong shots for junior and adult profiles in
  every mode with identical inputs. Verify meaningful distance assistance,
  safe green limits and unchanged adult physics, including mixed parties.
- Late joiners start with two Stableford points per completed hole they
  missed. Keep these credits separate from strokes and played holes. Test
  joining on holes 1, 5 and 18, resuming and changing players mid-round.
  Session tests cover these joins, restoring a parked seat and replaying
  a missed hole. Chrome covered joins on 5 and 18. Verify live hardware
  and Unreal HUD separately. No persistent round save is implied.

## Match gameplay to menu illustrations

Compare each mode's actual opening, action and payoff frames to its menu
art. Carry over the landmarks, light, palette and sense of scale into
playable environments. Ask Astra to identify and verify the largest gaps.
Also check the full-size hover background against its card.

## Show Blockkaos Story objectives through action

Build a skippable 5–10 second in-world sequence into each new objective.
Start with Sunlit Village Gate through Waterfall Bridge and Village Keep.
Show who needs help, what blocks the way and which object the player can
hit. For a climb, start at the foot of the mountain and reveal the summit
and route. Return smoothly behind the ball with the first target visible.
After the hit, show the character escaping or crossing the repaired path
and carry that motion into the next quest using the existing travel camera.
Avoid separate loading screens, repeated intros on retries and mandatory
reading. Keep optional accessible captions. Verify with sound muted and
captions hidden that a new player can identify the goal, first shot and
outcome. Check skip, hardware shot readiness and frame times at transitions.

## A day at the stable

Horse Day is the first horse choice. Keep the individual activities.
Plan three throws and feeding in the paddock before washing and in standalone play. Route the jumping competition in a loop or figure eight.
Next, profile handoff spikes, show Sol moving between locations instead
of fading between scenes and make washing and grooming feel distinct.
Check the race tee after both simulator and targeted shots.
Review the horse visuals, motion, clarity and frame times at each handoff.

## After Blockkaos

Design an original Floating Island Course for all play modes. Start with one
playable hole in Summer, Autumn, Block and Cartoon. Use Bomb level 9 as a
reference for floating terrain. Frame clear landing zones across the clouds,
with waterfalls, layered islands and distinct silhouettes in each style.
Verify ball recovery, assisted play, camera sightlines and performance before
expanding the course.

### Himmelsöarna — revise the undersides across all 18 holes

Summer and Autumn are not visually approved. The owner sees pixelated,
unnatural undersides. Start with one shared rock mesh for both seasons.
Shape overhangs, eroded strata and irregular tapered bases, with broad
continuous faces instead of a voxel staircase. Inspect mesh normals, UVs,
mip transitions and seams at the rim before adding detail. Seasonal colour
and vegetation should change without changing landing zones or collision.
Compare the same tee, low flyby and approach in both seasons on small
and large islands, then check all 18 holes for visible seams, frame times
and safe recovery. Preserve the deliberate geometry in Block and Cartoon.

## Course style sequence

1. Finish summer and autumn for 252 holes, preserving course identity.
2. Develop Block and Cartoon only on Autumn Ridge 1, using the same cameras and several hours of iteration. Leave minigames alone.
3. Present both pilots with gameplay captures, performance and independent review. Wait for owner approval before extending either style beyond the pilot.

Based on `main` 6c9005d, 2026-12-29. Read with `STATUS.md` (branches), `TESTING.md` (tests) and `DESIGN.md` (visual criteria).

**States:** *Implemented* = the code is there and the named evidence supports it; it does not mean release quality. *Partial* = some of it works or is missing parts. *Planned* = no implementation found. *Not checked* = nobody verified it for this document.

**Priorities:** P0 blocks a release. P1 is needed for a good first release. P2 can follow later.

`T NAME` means `node --experimental-strip-types server/NAME.mjs`. "Review" means `tools/agents/visual_review.py` on frames from the running app: 9/10 or higher, no category below 8.

## Reference hole first · 2026-12-30

Autumn Ridge hole 1 is the current golf priority. Establish realistic
summer lighting, vegetation, grass, shoreline and course detail in the
running game. Verify tee, flyover, ball in rough and green independently.
Require 9/10 per view and overall, every category at least 8, unchanged
functional limits and stable 60 FPS through play. Validate autumn on
the same hole before extending the method across courses. Preserve
the children's mini-games. [Current results and blockers](STATUS.md).

## Overview

| Area | State | Main gap |
| --- | --- | --- |
| Gameplay completeness | Partial | unfinished branches; failing tests |
| Golf physics | Implemented | not compared with real shots on a simulator |
| Launch monitors and GSPro | Partial | no evidence from real devices |
| Navigation by golf shot | Partial | no way found to leave a round by shot |
| Course generation | Partial | layout faults; missing import script |
| Four themes | Partial | scores below 9; not all courses have all four |
| Graphics and performance | Partial | no major area at 9/10; 60 fps not shown |
| Windows packaging | Partial | script exists; no checked build |
| Installation and onboarding | Partial | needs Node and npm; no installer |
| Landing page | Planned | nothing found |
| Trailer | Planned | nothing found |
| GitHub Releases | Not checked | no local tags; no release workflow found |
| Licensing and copyright | Partial | several sources unproven |

## 1. Release blockers (P0)

### 1a. Merge the unfinished branches

Suggested order: **167, 163, 164, 165, 166.** 167 does not change `HqWorld.cpp`, so it can go first, as the handover prompt asks. 166 comes after 165 because both contain different copies of the same voxel files. Trial merges were not run, so the actual conflicts are Not checked.

Acceptance for every merge: both sides' intent is kept; the build passes; no test fails that passed on `main` before; review shows nothing worse than `main`; `STATUS.md` is updated. Merging does not require 9/10; that is B-16.

| ID | Task | Also required | Depends on | Verify |
| --- | --- | --- | --- | --- |
| B-01 | Merge `swi-167-kids-layouts` (ea3e425; 68 files) | keep `main`'s click handling and the kids `clickTarget`, as described in `STATUS.md` | none | `npm run build`; `T allGamesClickTest`; `T gardenAdventureTest`; `T crystalFrontTest`; `kidsPlayableTest` run to the end; review |
| B-02 | Merge `swi-163-golf` (ec91517; 19 files) | its last commit says it is not visually verified, so capture before merging | B-01 | `npm run test:hq`; capture Autumn Ridge 1 before and after; review |
| B-03 | Merge `swi-164-golf-hud` **from 7c36437** (32 files) | do not take 84e81b9: flyover failures rose from 142 to 726. Explain or fix the 142 that remain. Magic Golf 7 shows one stable tee distance | B-02 | `node server/flyoverTest.mjs`; `npm run test:hq`; film review |
| B-04 | Merge `swi-165-voxel-worlds` (9751f1d; 18 files) | `bombLodgeCollapseTest` passes; the uncaptured debris fix is captured | B-03 | that test; `T blockkaosTrilogyTest`; blast film review |
| B-05 | Merge `swi-166-story-quests` (46a4d67; 28 files) | one version of each voxel file; Bomb still works; roofs are not pink | B-04 | `T blockkaosPlaythroughTest`; the branch's story tests; Bomb and Story capture |

### 1b. Get the tests green

Each test stops at its first failure, so more faults may be hidden behind it. Do not loosen a test. If it is stale, update it and give the reason in the commit. All depend on nothing unless stated; coordinate edits with the merges.

| ID | Test | Historical failure | Acceptance |
| --- | --- | --- | --- |
| B-06 | `courseTeesTest` | Block Valley 6: a gate stands 5 m ahead of blue ([isolated fix](https://github.com/Grains85/swingworld/pull/2)) | no feature blocks any tee on any hole; `npm run test:players` passes |
| B-07 | `ballDynamicsTest` | expected `morning`, got `day` | matches the owner's midday decision |
| B-08 | `blockWorldTest` | Block Valley 1: ground 10.79, column top 11 | ball ground and drawn block top agree on all Block holes |
| B-09 | `clickCapTest` | hole 7, click 960,670 never launched | every click launches within the limit in 5 runs in a row |
| B-10 | `fantasyGolfTest` | Candy Land 4: 46 % of the fairway is steep, at 28 % | fairway slope rule holds on all holes |
| B-11 | `i18nTest` | expected `Block Chaos`, got `Blockkaos` | the name is a product decision; both languages follow it |
| B-12 | `realisticDetailTest` | Dino Safari 4: apron face turned over or nearly vertical | no such faces on any hole |
| B-13 | `smartAimTest` | hole 13 layup is 1.9 degrees off the flag | aim follows the written rule, or the rule is corrected with a reason |
| B-14 | `allGamesClickTest` | **results differ**: `TESTING.md` records a failure in `galopplopp`; one run for this document passed (slowest 452 ms, limit 700 ms) | cause of the difference is known; passes 5 times in a row, both idle and with the game running |

Verify each with `T NAME`.

| ID | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- |
| B-15 | Put these tests in CI | the eight that no package script runs (all above except `courseTeesTest`) run on every push | B-06 to B-14 | green run of `.github/workflows/ci.yml` |

### 1c. Visual quality

| ID | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- |
| B-16 | Reach 9/10 in every major area: golf ground and trees, all four styles, flyover, HUD, Bomb, Story, kids games, menus | review 9+ with no category below 8, on `main`, with the functional tests passing | B-01 to B-05 | captures plus saved review files. Limits on attempts are in `ORCHESTRATION.md` |

Highest scores in `STATUS.md`: golf 7.1, flyover 8.7/8.3, HUD 7.8 adult and 8.7 kids, Bomb 6.6, Story 6.3, kids games 7.0 to 8.8. A later golf version got 6.2, and the current one is unscored. None is 9.

### 1d. Other blockers, described in their areas

`L-01` to `L-04` (rights), `W-01` and `W-02` (Windows build), `I-01` (install without developer tools), `M-01` (real launch monitor), `N-01` (leave a round by golf shot).

## 2. Gameplay completeness: Partial

**Evidence:** 42 menu games in `src/catalog/world.ts`; modes in `src/modes/registry.ts`; round formats in `golfFormats.ts`. Playthrough, party, mini-golf and target-game tests passed. Blockkaos Bomb and Story are unfinished on branches. `public/voice/manifest.json` is empty, so the narrator is silent. No complete manual playthrough was done.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| G-01 | P1 | Decide which games are in version 1 | the owner approves the list; the rest are hidden or marked | B-01 to B-05 | list in the repo matches the menu |
| G-02 | P1 | Play every included game from start to result | no dead end, wrong score or crash, with 1 and with several players | G-01 | written log per game, with captures |
| G-03 | P1 | Finish the Bomb levels | about 20 themed levels; automatic advance and restart | B-04 | level test plus review |
| G-04 | P1 | Finish Story chapter 1 | playable from start to end with real shot input | B-05 | chapter playthrough test plus review |
| G-04a | P1 | Rebuild Solbyn’s opening around Bomb’s best cottages, a stream, footbridge and warm windows. Start wide. Show a friend in danger as the wave breaks the crossing, then glide behind a clean, normal golf ball. Cue the bell with light and motion. | First-time players can tell who needs help and where to aim without text. No wall filling the first view, oversized reticle, flashing blocks or HUD cropping. | G-04 | Record the first ten seconds, first shot and Börja om at wide and narrow aspect ratios. Check saved-game entry separately. |
| G-05 | P1 | Resume an interrupted golf round | restart mid-round keeps players, hole and score. Current behaviour: Not checked | none | new test plus manual restart |
| G-06 | P2 | Add voice clips or remove the narrator | clips with clear rights, or no dead setting | L-01 | `T voiceTest`; listen |
| G-07 | P2 | Remove unused Unreal scenes or use them | mini-golf, Bullseye, Dart and Boss Battle have one chosen renderer | B-16 | `hqKey()` matches the table in `ARCHITECTURE.md` |

## 3. Golf physics: Implemented

**Evidence:** `src/physics/flight.ts`, `launch.ts`. `courseFlightTest` passed: 9 shots within 3.9 % carry and 15 % apex. Physics, putting, range and tree collision tests passed. Not compared with a real simulator session.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| P-01 | P1 | Compare with real measured shots | driver to wedge, at least 30 shots; agreed limits for carry, total, side and apex | M-01 | recorded shots added to `courseFlightTest` |
| P-02 | P1 | Reduce the apex error | worst case under 8 % without worse carry | P-01 | `T courseFlightTest` |
| P-03 | P1 | Check putting on real greens and at real speeds | 1, 3, 6 and 10 m putts stop within an agreed limit | M-01 | `T puttingTest`; logged session |
| P-04 | P1 | Drawn ground equals ball ground | ball not visibly buried or floating on any surface or style | B-02, B-08 | ball captures in rough, bunker, green and Block |
| P-05 | P2 | Show when spin is estimated | the player can see measured and estimated values | none | shot without spin through Open Connect |

## 4. Launch monitors and GSPro: Partial

**Evidence:** `server/proteeLink.ts`, `openConnect.ts`, `e6Connect.ts` and the log readers. `openConnectTest`, `launchMonitorTest` and `proteeLinkTest` passed with simulated data. Real devices: Not checked. Swingworld receives the Open Connect protocol; it does not need GSPro for that.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| M-01 | **P0** | Prove ProTee VX on a real Windows simulator | 50 shots in a row: none lost, none doubled, values equal to ProTee's | the owner's hardware | session log; `npm run test:protee-link` |
| M-02 | P1 | Prove one Open Connect device | same criteria with at least one other brand | access to a device | session log |
| M-03 | P1 | State support honestly | each brand marked *tested*, *should work* or *not supported* in app and web text | M-01, M-02 | compare text with the logs |
| M-04 | P1 | Recover from lost connections | device, bridge or observer restart recovers without restarting the game; the player sees the state | none | new test that breaks and restores the link |
| M-05 | P1 | Limit network exposure | ports 921 and 2483 listen on this computer only unless the user chooses otherwise; bad or oversized input is refused | none | port scan from another computer; malformed input test |
| M-06 | P2 | Clear error when port 921 is taken, for example by GSPro | the message says what to do | none | start with the port occupied |

## 5. Navigation by golf shot, without mouse or keyboard: Partial

**Evidence:** `Game.onShot` handles the start choice, menu cards, course list, round settings (`swingFocus.ts`), play-again choices and the sticker book. `menuTest` and `flowTest` passed. No way was found to leave or pause a game, or to open launch monitor settings, by shot. A full session without mouse and keyboard: Not checked.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| N-01 | **P0** | Leave, pause and continue any game by golf shot | works in every included game; an ordinary shot does not trigger it by accident | owner approves the gesture | new test for every mode; manual run |
| N-02 | P1 | Complete session using shots only | start, players, course, 3 holes, result, another game, back to menu | N-01 | scripted SSE shots, then a real session |
| N-03 | P1 | Always show what the next shot does | clear hint and countdown or confirmation on every choice screen | N-01 | captures of all choice screens; review |
| N-04 | P1 | Cover each remaining dialog | nothing can appear that only a mouse can close, including connection errors | N-02 | list of dialogs, each with a test |
| N-05 | P2 | Tune left/right limits for children and slow shots | agreed share of correct choices in a user test | N-02 | logged session |

## 6. Course generation: Partial

**Evidence:** 14 courses and 252 holes; `hqTest` builds packets for all. `courseTeesTest`, `fantasyGolfTest` and `blockWorldTest` find faults. Hole data names `scripts/import-real-layouts.mjs` as its generator, but that script is missing. `scripts/import-osm-course.mjs` exists; it was not run.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| C-01 | P1 | Audit all 252 holes automatically | tee, fairway, green and pin are reachable; no props in play lines; slopes within rules | B-06, B-08, B-10 | one command that reports every hole |
| C-02 | P1 | Make hole data reproducible | restore the import script, or document that the data is edited by hand and fix the file headers | none | regenerate one course and compare |
| C-03 | P1 | Look at every hole | tee and green capture of every hole, faults listed and fixed | B-02, C-01 | contact sheets; review |
| C-04 | P2 | Documented way to add a course | a new course is added using only the instructions | C-02 | trial by a fresh agent |

## 7. The four themes (Sommar, Höst, Block, Tecknat): Partial

**Evidence:** `CourseLookPreset` in `golfLaunchOptions.ts`; Unreal draws all four. Block Valley and Block Kingdom only offer Block, and Giant Garden only Tecknat, while the Block Kingdom menu text promises all four. The choice is not saved. Scores in `STATUS.md` for hole 1 are 5.0 to 7.5.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| S-01 | P1 | Decide what the three single-style courses should offer | menu text and choices agree with the code | owner decision | menu capture; `T i18nTest` |
| S-02 | P1 | Remember the chosen style | the choice survives a restart | none | new test |
| S-03 | P1 | Lift each style on one reference hole | 9/10 for Autumn Ridge 1 in all four | B-02 | review; part of B-16 |
| S-04 | P1 | Carry the result to all courses | every offered course and style pair reviewed | S-03 | `capture_batch.mjs --preset=styles_and_courses`; review |
| S-05 | P1 | Same play in every style | a fixed shot set ends at the same place in each style, except where Block terrain is meant to differ | B-08 | new test across styles |

## 8. Graphics quality and performance: Partial

**Evidence:** `HqWorld.cpp`, `HqCourseArch.cpp` and course modules; `DefaultEngine.ini` caps at 60 fps. `STATUS.md` gives 37 to 43 fps on `swi-163-golf`. Frame rate on `main` and on Windows: Not checked.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| Q-01 | P1 | Fix the known golf picture faults | magenta bush, orange/green bands, jagged tree edges, blue ground, shorelines, bunker lips are gone | B-02 | same cameras before and after; review |
| Q-02 | P1 | Hold 60 fps | stable on the chosen minimum PC at 1080p; 1 % low agreed; tee, flight, green and flyover | W-01, W-03 | `capture_batch.mjs --preset=fps_bench`; Windows log |
| Q-03 | P1 | Graphics levels | at least low, medium and high; sensible automatic choice | Q-02 | measure each level |
| Q-04 | P1 | Check on a projector | no dark shadow across tee or fairway; readable text; strong colours | B-16 | photos and the owner's approval |
| Q-05 | P1 | Limit loading time | agreed maximum from choice to playable hole | W-01 | timed log for all courses |
| Q-06 | P1 | Long session | 2 hours without crash or steady memory growth | W-01 | automated soak run with memory log |
| Q-07 | P2 | Split `HqWorld.cpp` | smaller modules with identical pictures | B-01 to B-05 | before and after captures |

## 9. Windows packaging: Partial

**Evidence:** `npm run hq:package` and `scripts/hq/setup.mjs` contain a Shipping package step; DX12 is configured. No packaged build was run or found verified. The package holds the Unreal app only, not the web game or Node servers. C++ loads third-party packs that are not in the repo and are not in the always-cook list. No code signing was found.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| W-01 | **P0** | Build and run on a clean Windows PC | starts, connects, plays 18 holes and one game of each type | B-01 to B-05; a Windows PC with Unreal | `npm run hq:package`; log and captures |
| W-02 | **P0** | Package looks like the approved version | no missing mesh or material; every used pack is cooked with cleared rights, or replaced | W-01, L-02 | missing-asset search in the log; same captures as the editor build |
| W-03 | P1 | Set minimum and recommended PC | based on measurements | W-01 | Q-02 results |
| W-04 | P1 | Sign the app and installer | valid signature; no unknown-publisher warning from Windows where avoidable | owner buys a certificate | signature check on a clean PC |
| W-05 | P1 | Repeatable build | one command gives a versioned package with checksums | W-01 | build twice from clean checkouts |

## 10. Installation and onboarding: Partial

**Evidence:** `start-swingworld.bat` and `npm start` start everything, but the user needs Node 22 and npm. Setup guides are in `hardware.ts`; a start choice is in `src/ui/startupChoice`. No installer was found. First use by a new person: Not checked.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| I-01 | **P0** | One installer with everything needed | works on a clean PC without Node, npm, Git or Unreal; includes web build, server and Unreal app; can be uninstalled | W-01, L-01 to L-04 | install, play and uninstall in a clean Windows machine |
| I-02 | P1 | Safe start and stop | one icon; no leftover processes; port conflicts handled, including a moved Vite port | I-01 | start and stop 10 times; start with 5173 and 8787 occupied |
| I-03 | P1 | First-run guide | language, player, launch monitor test shot and screen, finished without help | M-03, N-02 | 3 new users complete it |
| I-04 | P1 | Updates keep data | profiles, calibration and rounds survive an update | I-01 | update from the previous version |
| I-05 | P1 | Help and diagnostics | short manual; one button saves logs without personal data | I-01 | inspect the exported file |

## 11. Landing page: Planned

**Evidence:** no landing page was found in the repo. Whether one exists elsewhere: Not checked.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| LP-01 | P1 | Decide offer, price, licence text and contact | approved by the owner | L-01 | written decision |
| LP-02 | P1 | Build the page | what it is, real pictures, tested devices, PC requirements, download or purchase; Swedish and English; works on phones | LP-01, B-16, M-03, W-03 | link, mobile and accessibility checks; every claim traced to evidence |
| LP-03 | P1 | Publish | privacy text in place; the owner approves the release | LP-02, R-01 | open and download from another computer |

## 12. Trailer: Planned

**Evidence:** no trailer or script for one was found in the repo.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| T-01 | P1 | Script and shot list | 60 to 90 seconds; golf, four styles, mini-games and a real swing; approved by the owner | G-01 | document review |
| T-02 | P1 | Record and edit | only real footage from the release build; no other product's pictures; music rights saved | T-01, B-16, W-02, L-01 | review; rights list |
| T-03 | P2 | Short versions | formats for the page and social media | T-02 | playback check |

## 13. GitHub Releases: Not checked

**Evidence:** `package.json` says version 0.2.0. There are no local tags, and `.github/workflows/ci.yml` builds and tests but does not publish. The release list on GitHub could not be read. CI does not build Unreal.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| R-01 | P1 | First release candidate | tag, notes, known problems, checksums, installer; the owner approves before publishing | all P0 | `gh release view TAG`; clean install from the download |
| R-02 | P1 | Release checklist | tests, reviews, rights, version, install and rollback are signed off | B-15 | completed checklist for R-01 |
| R-03 | P2 | Automate the web part and drafts | a tag creates a draft, never a public release | R-01 | test tag in a safe setup |
| R-04 | P2 | Clean the source download | working folders and large design files are absent. `design`, `work` and `Claude outputs` are already excluded from exports | none | `scripts/clean-export.sh`; list the archive |

## 14. Asset licensing and copyright: Partial

**Evidence:** Apache-2.0 `LICENSE`; `public/ATTRIBUTION.md`; Poly Haven CC0 list in `public/assets/realistic/CREDITS.md`; `unreal/SourceAssets/LICENSE.md`; `server/protee-link/NOTICE.txt`. CI refuses Fab files, `.uasset` and files over 10 MB. This is an engineering inventory, not legal advice.

| ID | P | Task | Acceptance | Depends on | Verify |
| --- | --- | --- | --- | --- | --- |
| L-01 | **P0** | Complete the asset list | every shipped picture, model, sound and font has source, licence and proof. Arena, sky, vista and train images are not listed one by one today, and "image tools" is not a sufficient source | none | script that fails on any unlisted file in `public` |
| L-02 | **P0** | Clear every Unreal pack | for each pack the C++ loads: licence, account, right to ship; or replaced | none | list from the `/Game/` paths in `unreal/Source`, compared with proof |
| L-03 | **P0** | Clear `ProTeeConnector.dll` | written right to redistribute, or the user installs it separately | contact with ProTee, by the owner | saved permission or a package without the file |
| L-04 | **P0** | Clear map data and names | OpenStreetMap (ODbL) and elevation credits visible in the product; share-alike duty for the derived data answered; real course names, layouts and brands reviewed | legal advice | check in the running app; saved answer |
| L-05 | P1 | Fix wrong credits | `ATTRIBUTION.md` points to the real map folder (`realCourses/maps/`); the horse asset licence notes agree | none | path check |
| L-06 | P1 | Review names and working material in the public repo | no confusing third-party product or game names; removals from history only with the owner's approval | none | search report |
| L-07 | P1 | Third-party software notices | npm, Unreal and bundled runtime notices are in the installer | I-01 | inspect the installed files |
| L-08 | P1 | Check Unreal's commercial terms | the owner knows the fees and duties that apply; current terms Not checked | none | saved link and decision |

## Working order

1. B-01 to B-15: merge and get every test green. Start L-01 to L-04 at once, because answers from others may take time.
2. W-01 early, as soon as the merges are done. It can change what the graphics work may use.
3. B-16 with S-03, Q-01 and P-04. At the same time M-01 and N-01.
4. W-02, I-01, Q-02 and the rest of P1.
5. R-01 with landing page and trailer, after the owner's approval.

## Not checked for this document

Unreal build and pictures, packaged app, Windows, frame rate on `main`, real launch monitors, GitHub Releases and CI status, tests on the branches, merge conflicts, and the flyover counts 142 and 726 (taken from the task and `STATUS.md`).

## Summary

1. The base is broad: 14 courses, 42 menu games, tested physics and several launch monitor protocols, but it is not ready to sell.
2. First merge five branches in the order 167, 163, 164 (from 7c36437), 165, 166, and fix the failing tests.
3. No major area has reached 9/10 in independent review.
4. The largest unproven risks are the Windows package, real launch monitors, and rights to third-party assets.
5. Installer, landing page and trailer do not exist in the repo; public release needs the owner's approval.

## Living courses in Cartoon and Block

After the current game work, give these styles playful events and populations,
independent of the player's assistance profile. Keep Summer and Autumn
realistic. Prototype on one hole in each style, then cover every course
including Himmelsöarna. Make each style identifiable from the tee without HUD.

- Build the whole skyline in Block with stepped voxel mountains, giant
  block trees and animated block inhabitants. Hits knock chunks out of
  trunks and crowns. Keep visible openings and collision in sync.
- Give Cartoon equally bold sculpted landscapes and oversized trees.
  Mix hittable characters with playful thieves and bouncy creatures.
  Show anticipation, impact and the ball’s actual new flight, keeping it
  in view through steals, rebounds and releases.
- On Cartoon water hits, a fish leaps up and bats the ball across to
  playable ground, even for an adult with assistance off. Resolve this
  before normal water penalties or child recovery. Verify a single
  scored stroke, no repeated rescue loop, and the correct next lie
  for both profiles in a mixed round. Check Summer and Autumn water
  rules remain unchanged.

- Cartoon: curious animals track the ball. A tiger can steal it after it
  stops and carry it back towards the tee in a clearly signalled playful
  challenge. Make interactions legible without reading and avoid surprise
  score penalties in regular matches.
- Block: a village street crosses the fairway. Villagers open shutters,
  ring a bell and cheer from protected balconies as the player opens a
  route through breakable gates and market stalls. Leave an alternate
  line around town. Show the resulting passage on the next shot.
- Use local animals, characters and landmarks that fit each course.
  Check camera visibility, multiplayer fairness, collisions, recovery
  and frame times during arrivals, impacts and transitions.

## Last major task — review all courses and holes

After the current game and player work, rank the weakest holes across
all 252 holes and all four styles. Compare real tee, approach and green
views, route difficulty, shot visibility and frame pacing. Improve the
weakest first, rebuilding layouts where needed. Preserve each course's
identity and verify the result independently before wider adoption.

## Robot train
Reproduce a station apparently ending before a shot. Verify both the station state and moving view after a long wait. Combine visible train travel and robot arrival with the large machines.
