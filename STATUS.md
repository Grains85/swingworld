# Status, 2026-12-29

`main` is the game the owner plays. The five branches below are pushed and unmerged. **No major area has reached 9/10 in independent review.** Work on them stopped for the handover, not because they were finished.

## Input verification on codex/repair-tests only
CI 52626278033 passed all three jobs at 981b68c. At 158550f the local build, miniGolfTest,
34 calm range shots and five consecutive paired range/minigolf click runs passed.
The exact-trajectory shortcut can choose different lofts and speeds. An additional
4 m/s crosswind trial (dirRad = pi/2) improved from 28 to 32 of 34 within 30 cm.
It still fails at projected (25, -100), 1.81 m from the picked spot in both versions.
CI 52628563426 then reproduced a 0.45 m uphill miss under load. A binary search for
the onset of rollback now finds a 0.25 m miss by the fourth trial. A new deterministic
budget regression in miniGolfTest fails at 981b68c and passes locally, as do five click runs.
No accuracy or time limits changed. This does not clear visual blocks.

## On main
Implemented: 14 courses x 18 holes x 4 styles, Unreal rendering, mini-games, central click-to-aim (all but Driving Range), Blockkaos Bomb and Boss Battle first versions, mini-golf Solskensparken (reviewed 8.6), horse game theme (8.0-8.7), Dart, Bullseye, cartoon zombies.
On codex/repair-tests only, B-06 through B-13 pass locally. See TESTING.md for coverage. Combined CI 52622451771 passed on 9e81845, including all eight B-15 suites. Do not merge. R1 (9e81845) lost tropical planting on repeat load. R2 (3e6fdac) reloads expired mesh variants, restoring Cottonwood on Dino Safari 4 and Norway Maple on Robot Golf 1. In twelve matched captures, Robot Golf tied at 7.9 but Candy Land 4 fell 8.4 to 7.8 and Dino Safari 4 fell 8.1 to 7.3. Remaining issues are tree placement, canopy height and gaps behind the green (handover reviews/terrain/3e6fdac).

On the separate tee branch, Block Valley 6 blue tee. Gate was 5 m ahead (previous failure printed negative distance behind). R1 and R2 placed it 108 m ahead, crowding the aiming line. R3 puts it 41 m behind. Matched browser frames scored 5.5 vs 8.0 with no new structural obstruction (reviews/gate). Under 9, visual approval pending. B-14 reopened after a 793 ms hosted Driving Range click. The horse fix passed with five idle and five consecutive active runs (handover reviews/clicks/3f81f53).
Earlier hole 1 scores: Block Kingdom 7.5, Block Valley 7.1, Dino Safari 6.7, Autumn Ridge Sommar 6.6 / Block 6.3 / Tecknat 6.1, Giant Garden 6.4, Pirate Island 6.2, Old Heath 6.1, Magic Golf 5.9, Candy Land 5.8, Cliff Coast 5.6, Horse 5.4, Robot 5.3, Zombie 5.1, Space Hop 5.0.

Terrain R3 (da8be51) keeps an opposite bank beyond inland ravines in the HQ export.
Build and test:hq passed. Matched Dino Safari H4 green 7.3 to 7.8, H4 tee 7.4 to 7.6,
H5 flyover 6.4 to 7.7. No approval. Pale strips still visible behind the green,
Candy Land not addressed in this change. Local evidence reviews/terrain/da8be51.

## Unmerged branches (all partially implemented)
### swi-163-golf, ec91517, `~/swi163/wt`
Best blind score 7.1 (GSPro reference 9.0 in the same review); a later version got 6.2 and was rejected. The current version (v12) is unscored.
Done: calibrated autumn rough, tufts take ground colour, denser tufts to 80 m, cart path moved out on Autumn Ridge.
Left: magenta bush on the tee (source unknown), orange/green bands on the left slope, jagged tree edges, too much blue in tee and fly2 ground, frame rate 37-43 fps against a 60 fps goal, shorelines, bunker lips, then all 14 courses and 4 styles. Also: a bank on Pirate Island 5 near (24.3, -361.8), and mowing stripes too dark on Magic Golf.
Capture: `node --experimental-strip-types scripts/hq/_cap_s1_tmp.mjs --out=DIR --width=1600 --height=900 --jobs='autumn-ridge:1:host:tee,fly2,roughball,green'`. That script is untracked and only in this worktree.

### swi-164-golf-hud, 84e81b9, `~/swi164/wt`
**Start from 7c36437.** The last commit raised cruise height and made the suite worse (142 to 726 failures).
Blind scores: 8.7/8.3 for an earlier film, 8.2/8.2 for the latest (Autumn Ridge 1 / Magic Golf 7). HUD: adult 7.8, kids 8.7.
Done: starts from the tee camera; the return flight is replaced by 0.8 s hold, 0.7 s fade out, exact tee pose, 0.7 s fade in; arrival 25 m from the pin, 10 m above the green.
Left: cruise height without longer flights (goal: 22-26 m on holes of 400 m+, 18-22 m on 250-400 m, 12-16 m on par 3, outbound 15-16 s Autumn / 12-13 s Magic), green overview, flag marker size and fade, and the "another tee" bug: Magic Golf 7 shows 338, then 334, then 406 m.

### swi-165-voxel-worlds, 9751f1d, `~/swi165/wt`
Blockkaos Bomb. Start frame 6.6, blast 6.1, card art about 9.
Done in code: new detonation, three fragment sizes. A fix for debris in the foreground compiles but was never captured.
Left: roof breaking into clusters, impact dust, aftermath, brown patches on the path, then about 20 themed levels with automatic advance and restart. Recipe: `~/swingworld-handover/reviews/bomb/l01r1l_blind.txt`.
Capture: `TAG=name TIMES=-0.3,0.05,0.25,0.45,0.8,1.2,1.8,2.5,4.0 node --experimental-strip-types ~/swi165/film/film_q4.mjs`

### swi-166-story-quests, 46a4d67, `~/swi166/wt`
Blockkaos Story chapter 1 is playable in tests. Last blind score 6.3.
Done: quest flow, Bomb lighting, calmer materials, green lawn.
Left: roofs still render pink; the latest specular change needs `unreal/Scripts/build_story_calm_mats.py` and a capture. Then a larger castle, a 3D slime king, snowy peaks, waterfall ledges.
Capture: `cd ~/swi166 && node capture_story17e_light.mjs` (takes the lock itself, so do not wrap it).

### swi-167-kids-layouts, ea3e425, `~/swi167/wt`
Garden 8.1-8.6, Train 8.8, Boss Battle 8.3, Bullseye 7.8 before its new stage. Robot 7.3/7.1/7.9 and Crystal 7.4/7.0/8.0 (start/aim/hit). The latest round (r19) is unscored.
Left: stronger yellow aim arrows, calmer reward rays, star placement, then review again. Garden background made in Blender: see `~/swingworld-handover/kids_plate/README.md`; its scene script has a hard-coded layout path that must point to the copy in that folder.
Capture, from `~/swi167/look` with that worktree's Vite on 5267: `MODE=robotfaltet PREFIX=name node r17cap.mjs`

All branches are 51-104 commits behind `main`. Two git stashes exist: `cf-backdrop-wip` and `forceMap capture helper`. Keep them until someone has looked at them.

When merging clicks and kids work in `CrystalFrontMode`, `GardenAdventureMode`, `TrainMode` and `Swarm`: keep the kids `clickTarget` with `groundY(x, z)` and no `BALL_UP`, plus main's `scene` argument. The `voxel.moved` code from commit 0780271 must survive.

## Open questions for the owner
- Should Garden Adventure and Zombie Garden also use the cartoon zombies? They keep the current model for now.
- Are the free Fab assets downloaded?
