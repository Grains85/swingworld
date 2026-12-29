# Swingworld architecture

Written from the code at `main` 6c9005d, 2026-12-29. Unmerged branches are not described here; see `STATUS.md`.
Unreal was not started for this document. Statements about it come from reading the source, not from watching it run.

## 1. The main idea

The **web page is the game**. It owns rules, physics, score, menus and players.
**Unreal only draws.** It shows the current hole or arena, and shows the web page on top as menus and HUD.
The **observer** is a small Node server between launch monitors, the web page and Unreal.
If Unreal is not installed or not running, the web page draws everything with Three.js.

```
launch monitor --TCP / log files--> observer :8787 --SSE /events--> web page (Vite :5173)
                                        ^                                |
                                        |<-- POST /hq/hole, WS /hq/link -+
                                        v
                                  Unreal app (pulls the hole, draws each frame message)
```

## 2. Processes and ports

| Process | Address | Started by | Notes |
| --- | --- | --- | --- |
| Vite (web game) | 5173, host `::` | `npm start`, `npm run dev` | `strictPort` is false, so Vite can move to another port, but `server/start.mjs` assumes 5173 |
| Vite preview | 4173 | `npm run preview` | serves the built `dist/` |
| Observer | 127.0.0.1:8787 | `npm start`; also by the plugin in `vite.config.ts` | `SWINGWORLD_OBSERVER_PORT` |
| Open Connect | 0.0.0.0:921 TCP | observer | open to the local network; `SWINGWORLD_OPENCONNECT_HOST/PORT/DISABLED` |
| E6 Connect | 0.0.0.0:2483 TCP | observer | open to the local network; `SWINGWORLD_E6_HOST/PORT/DISABLED` |
| Unreal app | no listening port found; connects to the observer | observer, on `/hq/start` | `-HqPort=` selects the observer port |

- `npm start` runs `server/start.mjs`: it reuses or starts the observer, starts Vite, and starts Unreal if `/hq/status` says it is installed. Otherwise it opens a browser. `--web` forces the browser version; `--no-launch` opens nothing.
- `start-swingworld.bat` does the same on Windows.
- Observer HTTP: `GET /health`, `GET /events` (SSE), `POST /launch-monitor/reset` (also `/open-connect/reset`), and `/hq/*`. The `/hq/*` routes accept local origins only.
- Other variables: `UE_ROOT`, `SWINGWORLD_HQ`, `SWINGWORLD_PROTEE_ROOT`, `SWINGWORLD_PROTEE_LINK_DISABLED`.
- Capture scripts use a private observer port, 18789, so they do not disturb a running game.

## 3. How game state reaches Unreal

Page side: `src/core/hq.ts` (`HqLink`). Server side: `server/hq.ts` (`HqBridge`) and `server/hqSocket.ts`. Unreal side: `HqWorld.cpp` (`Connect`, `Hear`, `FetchHole`).

1. The page opens WebSocket `/hq/link?role=game`. One game and one view are connected at a time; the latest wins.
2. A mode that Unreal can draw implements `HqSource`: `hqKey()`, `hqHole()`, `hqFrame()` (defined in `hq/hqHole.ts`). **`hqKey()` returning null means Three.js draws.**
3. For a new key the page POSTs a binary packet to `/hq/hole?key=` (maximum 64 MB).
4. The server sends `{type:"hole",key}`. Unreal GETs `/hq/hole`, builds the scene and answers `{type:"shown",key}`. The page covers the wait with a curtain (up to 240 s).
5. The page then sends a `{type:"frame"}` message every tick: ball, camera, field of view, wind, HUD text, ball data, scorecard, markers, mini-game props, voxel changes. WebSocket messages are text, maximum 256 KB.
6. While Unreal is showing, `Game.ts` skips the Three.js render.

Other messages: `view`, `clear`, `quit`, `exit`, `key` (keys pressed in Unreal), `fullscreen`, `screenshot`.

### Packets

| Packet | Written by | Read by | Content |
| --- | --- | --- | --- |
| `SWHQ` v1 (golf) | `src/modes/fantasy/course/hq/hqHole.ts` (`buildHqHole`) | `HqHole.cpp` (`FHqHole::Read`) | JSON head; heights f32; two surface maps u8; apron f32; plants, 12 floats each |
| `SWHQ` v1 (mini-game) | `src/modes/shared/hqMiniGame.ts` (`buildMiniGameHqHole`) | same reader | same format, with mini-game properties |
| `BKVX` v1 (voxels) | `src/modes/arena/blockkaos/voxelPacket.ts` | `HqVoxel.cpp` (`FHqVoxelPacket::Read`) | JSON head; voxels, 28 bytes each; mobs, 28 bytes each |

Packets use metres, x right, y up, z back. **Change writer and reader in the same commit.** `npm run test:hq` checks the TypeScript side for all 252 holes; it does not run the C++ reader.
Voxel damage is sent as changes in the frame message (`removed`, `explosions`, `mobs`, `charge`), not as a new packet.

### Capture

Unreal arguments: `-HqShot=FILE`, `-HqView=approach`, `-HqShotSplash`, `-HqShotMenu`, `-HqScorecard`, `-HqNoWeb`, `-HqClean`, `-HqProfile`, `-HqBallOffsetCm=`.
Batches: `scripts/hq/capture_batch.mjs --out=DIR --preset=NAME` (for example `ar1_styles`, `styles_and_courses`, `fps_bench`). Its Unreal path is hard-coded for a Mac. It reads `[HQ_FPS]` and `[HQ_AUDIT]` log lines.
Always go through `tools/agents/unreal_lock.sh`.

## 4. Who draws what when Unreal is running

| Drawn by Unreal | Drawn by Three.js |
| --- | --- |
| All 14 golf courses in all their styles | Mini-golf, Bullseye, Dart, Boss Battle: `hqKey()` returns null, although scenes for them exist in `HqMiniGames.cpp` |
| Driving Range, Bowling | All horse and pony games |
| Goal games: football, bandy, hockey | Robot Train, Robot Field, Zombie Field |
| Blockkaos Story, Bomb and Range | Garden games, Crystal Front, Desert Marksman, Duck Pond, Bubble Shooter, the older `blocks` mode |

Menus, settings and most HUD parts are web UI in both cases. Some README text and comments still say Tecknat and Block are not drawn by Unreal. The code says otherwise.

## 5. Directory map

| Path | Content |
| --- | --- |
| `src/core` | game shell, loop, input, hardware client, Unreal link, players, audio |
| `src/catalog`, `src/nav`, `src/ui`, `src/i18n` | menu catalogue (42 games), navigation, UI parts, Swedish and English text |
| `src/physics` | flight, roll, launch and click solving |
| `src/modes/fantasy/course` | golf engine, terrain, courses, HUD |
| `src/modes/arena`, `dart`, `shared`, others | mini-games and shared mode code |
| `server` | observer, connectors, Unreal bridge, and the `*Test.mjs` tests |
| `scripts`, `scripts/hq` | imports, asset processing, Unreal setup, capture |
| `unreal/Source`, `unreal/Scripts`, `unreal/Config` | C++ renderer, Python content build, settings |
| `public` | web assets, about 248 MB, with `ATTRIBUTION.md` |
| `tools/agents` | agent wrappers, Unreal lock, visual review |
| `design`, `work`, `Claude outputs` | working material, left out of exports by `.gitattributes` |

## 6. Main modules

### TypeScript: core

| Module | Job |
| --- | --- |
| `core/Game.ts` | shell: enters modes, routes every shot, runs the loop |
| `core/hq.ts` | link to Unreal and list of courses it can draw |
| `core/hardware.ts` | SSE client, launch monitor settings and brand guides |
| `core/events.ts` | `SwingBus`, where shots are published |
| `core/input.ts` | keyboard and mouse test shots |
| `core/playerProfile.ts`, `players.ts`, `party.ts` | kids/adult rules, seats and calibration, party play |
| `core/followCamera.ts`, `ballOffset.ts` | ball camera, ball start offset |
| `core/audio.ts`, `narrator.ts` | sound; narrator (`public/voice/manifest.json` is empty, so there are no voice clips) |
| `modes/registry.ts`, `modes/types.ts` | mode list and the mode interface |
| `catalog/games.ts`, `catalog/world.ts` | games in the menu and their groups |
| `nav/MenuNavigator.ts`, `ui/swingFocus.ts` | menu navigation, including by golf shot |

### TypeScript: golf (`src/modes/fantasy/course`)

| Module | Job |
| --- | --- |
| `courseEngine.ts` | `FantasyCourseMode`: the round, shots, cameras, clicks (4,561 lines) |
| `courseTerrain.ts` | `CourseField`: height and surface for every point |
| `courseTypes.ts`, `golfLaunchOptions.ts` | hole data types, palettes, styles |
| `courseArchitecture.ts`, `courseLandform.ts`, `courseFairway.ts`, `courseGreen.ts` | shapes of ground, fairway, bunkers, greens |
| `courseTees.ts`, `holeSetPieces.ts` | tee boxes and per-hole features |
| `treePlan.ts`, `treeObstacles.ts` | one tree plan per hole, shared by every style; tree collision |
| `blockWorld.ts`, `blockField.ts`, `cartoonTurf.ts`, `realistic/*` | style-specific ground and look |
| `smartAim.ts`, `ballDynamics.ts` | default aim; gravity, assist and boost settings |
| `puttingRead.ts`, `puttingGrid.ts` | green reading |
| `fantasyHud.ts` | golf HUD |
| `roundSetup.ts`, `golfFormats.ts` | round options and scoring formats |
| `hq/hqHole.ts` | Unreal packet and frame data |

Each course has a small wrapper mode of about 30 lines, for example `AutumnRidgeMode.ts`.

### Server

| Module | Job |
| --- | --- |
| `start.mjs`, `observer.ts` | start-up; HTTP, SSE and connector hub |
| `hq.ts`, `hqSocket.ts` | find, start and talk to Unreal; WebSocket protocol |
| `openConnect.ts`, `e6Connect.ts` | TCP connectors |
| `proteeLink.ts`, `proteeLinkParse.ts`, `protee-link/` | ProTee Link bridge (C#) and vendor DLL |
| `proteeParse.ts`, `gsproParse.ts`, `gsproLaunchParse.ts` | log and round-file readers |

### C++ (`unreal/Source/SwingworldHQ`)

| Module | Job |
| --- | --- |
| `HqWorld.cpp` | link, hole building, ground, plants, props, tick, camera, ball trail (9,483 lines) |
| `HqGame.cpp` | HUD and canvas drawing |
| `HqHole.cpp` | `SWHQ` reader |
| `HqVoxel.cpp` | Blockkaos: voxels, debris, mobs, fireworks |
| `HqCourseArch.cpp` | cart paths, bunker lips, shorelines, terrain sculpting |
| `HqMiniGames.cpp` | mini-game scenes |
| `HqTeeSign.cpp` | tee signs, flags and plaques drawn to textures |
| `HqAutumnRidge`, `HqCliffCoast`, `HqOldHeath`, `HqMagicGolf`, `HqBlockKingdom`, `HqBlockValley`, `HqThemedWorlds` | dressing for single courses; the last covers the 8 themed ones |
| `HqMacWeb.mm` | web overlay on Mac (WKWebView); other platforms use Unreal's web browser widget |

`HqCourseArch::SculptGroundHeight` changes only the drawn ground. It leaves fairway, green and tee untouched. The ball follows `CourseField` in TypeScript, so large visual changes in the rough can make the ball look buried or floating.

## 7. Course generation

```
realCourses/<course>.ts (hole data) + maps/*.ts (OpenStreetMap outlines)
  -> CourseField (height, surface)
  -> hole architecture, tees, set pieces, tree plan
  -> Three.js meshes   or   buildHqHole -> SWHQ packet -> Unreal
```

- 14 courses x 18 holes = 252 holes.
- `scripts/import-osm-course.mjs` fetches outlines from Overpass and elevation from Open-Meteo.
- The hole data files say they are generated by `scripts/import-real-layouts.mjs`. **That script is not in the repo**, so they cannot be regenerated from it today.

### The four styles

| In the app | Code (`CourseLookPreset`) | Default for |
| --- | --- | --- |
| Sommar | `summer` (realistic) | Cliff Coast, Old Heath |
| Höst | `autumn` (realistic, autumn season) | Autumn Ridge, Driving Range |
| Block | `block` | Block Valley, Block Kingdom |
| Tecknat | `cartoon` | the other courses |

Exceptions (`onlyLookOf`): Block Valley and Block Kingdom only have Block; Giant Garden only has Tecknat. So it is not true that every course has all four styles. The chosen style is not saved between visits. The style changes the drawing, not the tree plan: a ball meets the same planned trees in every style. Courses with flora `own` (the Block worlds, Giant Garden) place their own plants.

## 8. Physics and ball flight

| Module | Used for |
| --- | --- |
| `physics/flight.ts` | golf courses: drag, lift, spin decay, turf bounce, roll by surface |
| `physics/rangeFlight.ts` | Driving Range and Bullseye, with the same turf model |
| `physics/golfBall.ts` | simpler flat-ground model for mini-games |
| `physics/launch.ts` | turns a measured shot into a launch; limits speed to 0.4-90 m/s and estimates missing spin |
| `physics/clickShot.ts` | finds a shot that reaches a clicked point |
| `modes/fantasy/fantasyPhysics.ts` | arcade physics |

`server/courseFlightTest.mjs` compares 9 launch monitor shots with the model: within 3.9 % for carry and 15 % for apex on 2026-12-29.

## 9. Launch monitors

All sources end as the same shot event on `/events`; `Game.onShot` handles them.

| Source | How |
| --- | --- |
| ProTee VX, live | ProTee Link: C# bridge and vendor DLL, Windows only |
| ProTee VX, fallback | reads the ProTee log |
| GSPro, fallback | reads GSPro's `Player.log` and `currentRound.dat`; paused while ProTee Link is live |
| Open Connect v1 | TCP 921, the GSPro Open Connect protocol. Swingworld is the receiving side |
| E6 Connect | TCP 2483 |

`hardware.ts` has setup guides for Uneekor, Foresight/Bushnell, FlightScope, Garmin, SkyTrak, Rapsodo, Square, TrackMan, TruGolf and Full Swing. A guide is not proof of support: the tests simulate protocols, and no real device was checked.

## 10. Click-to-aim

Product rule: plain click aims, Shift+click plays a test shot. Driving Range is a deliberate exception. Shots from a launch monitor never use this path.

| Step | Module |
| --- | --- |
| Screen point to ray and ground | `modes/shared/clickPoint.ts` |
| First solid drawn surface under the pointer | `modes/shared/clickSurface.ts` |
| Shared entry points (`spotUnderClick`, `solveClickLaunch`) | `modes/shared/clickAim.ts` |
| Launch that lands or stops there | `physics/clickShot.ts` |
| Mini-golf putts | `clickPutt.ts` |
| Golf courses | `courseEngine.ts`, with a 700 ms search limit |

Fix click faults in the shared modules, not in one game.

## 11. Player profile

`core/playerProfile.ts` stores `kids` (default) or `adult` in `localStorage` (`swingworld.playerProfile`); `?profile=` overrides it.
Kids: larger hit radius (x1.38), less direction error (x0.58), less side spin (x0.42) and a speed boost. Adult: shots are played as measured. Calibration per player is in `players.ts`. Golf has five further assist levels in `ballDynamics.ts`. Driving Range and Bullseye use measured shots without help.

## 12. Unreal content build

- `npm run hq:setup` runs `scripts/hq/setup.mjs`: builds the editor target, then runs `unreal/Scripts/build_content.py`. `npm run hq:package` makes a Shipping build in `hq/`.
- `scripts/hq/assets.mjs` fills `unreal/SourceAssets` from CC0 files used by the web game; `sculpt_trees.mjs` and `upgrade_foliage_textures.py` prepare trees.
- `import_fab_assets.py` and `fix_fab_palm_materials.py` handle optional Fab packs.
- **Generated and ignored by git:** `unreal/Content/`, `Binaries`, `Build`, `Intermediate`, `Saved`, `DerivedDataCache`, `/hq`, `dist`, all `.uasset` and `.umap`. Each worktree has its own content; stale content looks like a code fault.
- The C++ code loads many Fab and Megascans packs by path. They are not in the repo. `DefaultGame.ini` always cooks only `/Game/SW` and two engine folders. A packaged build may therefore lack them. Not checked.
- `DefaultEngine.ini`: Nanite, virtual shadow maps, TSR, 60 fps cap; Lumen GI and ray tracing off; DX12 SM6 on Windows, Metal SM6 on Mac.

## 13. Conflict hot spots

One writer at a time for these files. Commit counts are for `main`.

| File | Commits | Unmerged branches that change it |
| --- | --- | --- |
| `src/modes/fantasy/course/courseEngine.ts` | 103 | 164; `main` also changed it heavily |
| `unreal/Source/SwingworldHQ/HqWorld.cpp` | 90 | 163, 164, 165, 166 |
| `src/style.css` | 80 | 167 (one line); others Not checked |
| `src/modes/fantasy/course/fantasyHud.ts` | 52 | 164 |
| `src/core/Game.ts` | 44 | 164; also changed on `main` |
| `unreal/Scripts/build_content.py` | 36 | 163, 165, 166 |
| `src/modes/fantasy/course/hq/hqHole.ts` | 25 | 163, 164, 165, 166 |
| `HqVoxel.cpp`, `voxelPacket.ts`, `BlockkaosTrilogyMode.ts`, `voxelWorld*` | Not counted | 165 and 166, with different copies |
| `src/core/hardware.ts` | Not counted | 165, 166, 167 |
| `package.json` | Not counted | 166, 167 |
