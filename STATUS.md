# Status, 2026-12-30

## Integration checkpoint

The functional integration includes B-06, launch timing, range search,
uphill minigolf putts, aim tests and CI on all pushed branches. B-06
moves the gate behind the tee. Its last visual review rose from 5.5 to
8.0. The owner accepted this functional change without art approval.
No experimental course rendering is included.

Six of the nine original standalone failures passed on bc1935f
(courseTees, ballDynamics, i18n, smartAim, clickCap and allGamesClick).
Three remain outside the green CI suite. Block Valley 1 reports 10.79 m
against an 11 m block top in blockWorld. Candy Land 4 has a 46% slope
in fantasyGolf. Dino Safari 4 has an inverted or near-vertical face in
realisticDetail. Keep the terrain bundle off main pending regression fixes.

## Five open gameplay branches

| Source | Latest verified state | Remaining work |
| --- | --- | --- |
| swi-167-kids-layouts · ea3e425 | codex/integrate-kids 0e64a70, build and kidsPlayable passed. Blocked after six reviews. Last per-scene maxima Robot 8.1, Crystal 7.8, Garden 8.0. | Recover Crystal foreground and Garden lighting and foliage. |
| swi-163-golf · ec91517 | codex/integrate-golf 99ba39a, 252 holes and 56,830 tree checks passed. Best paired candidate 7.8 vs 7.3, only 6.7 against references and 48–54 FPS. | Resolve shore planting, path slope and terrain bands on one hole first. |
| swi-164-golf-hud · use 7c36437 | codex/integrate-hud b3341c9, 855 flights passed after repairs. Unreal 8.6 overall, web 7.7, adult HUD 7.9 and kids 8.5. | Check glyph overflow and eight holes hiding nearby objects. Keep 84e81b9 excluded. |
| swi-165-voxel-worlds · 9751f1d | Pending integration. Last handover scores 6.6 start, 6.1 blast. | Capture the debris fix and inspect roof clusters and aftermath. |
| swi-166-story-quests · 46a4d67 | Pending integration. Chapter one playable in prior tests, last review 6.3. | Rebuild and check pink roof materials before expanding the environment. |

## Autumn Ridge 1, summer

[Study log](https://github.com/Grains85/swingworld/blob/codex/ridge-tee/REFERENCE_HOLE.md).
Six sand and lighting trials closed at 38814dd. Best paired gain +0.02,
last tie 7.50 vs 7.50 with green 59.40 FPS. Local blade compression
retained 418 vs 415 visible ball pixels with two detail levels. All four
timings lacked focus, so repeat before drawing performance conclusions.
No visual approval or rollout to other holes.

Astra acceptance requires at least 9.0 per view and overall, every category
at least 8.0, functional checks and stable 60 FPS. Compare paired game
frames against the same references. Use the same camera and lighting.
After three unsuccessful trials change method, after six document the
blocker and move to another method on this hole. Leave children's games
and other courses unchanged. See [roadmap](ROADMAP.md) and [tests](TESTING.md).

## Handover baseline, 2026-12-29

`main` is the game the owner plays. The five branches below are pushed and unmerged. **No major area has reached 9/10 in independent review.** Work on them stopped for the handover, not because they were finished.

### On main at handover
Implemented: 14 courses x 18 holes x 4 styles, Unreal rendering, mini-games, central click-to-aim (all but Driving Range), Blockkaos Bomb and Boss Battle first versions, mini-golf Solskensparken (reviewed 8.6), horse game theme (8.0-8.7), Dart, Bullseye, cartoon zombies.
B-07 and B-11 pass locally (build, ballDynamics, i18n). B-14 partial. Both horse modes passed five times idle and five times with Unreal, full active suite 4/5. Seven historical failures remain to verify; see `TESTING.md`.
Earlier hole 1 scores: Block Kingdom 7.5, Block Valley 7.1, Dino Safari 6.7, Autumn Ridge Sommar 6.6 / Block 6.3 / Tecknat 6.1, Giant Garden 6.4, Pirate Island 6.2, Old Heath 6.1, Magic Golf 5.9, Candy Land 5.8, Cliff Coast 5.6, Horse 5.4, Robot 5.3, Zombie 5.1, Space Hop 5.0.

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
