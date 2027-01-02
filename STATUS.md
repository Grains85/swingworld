# Status, 2027-01-02

## Horse Day — fit the saddle before tightening the girth

Care seats the saddle, slides it back and then raises the girth buckles.
Use the same raised irons for riding and preparation, a continuous curved
pad, shorter browband, curved hook and flatter coat dirt. Build, flow,
menu and click tests passed. New assertions cover order and final fit.
Astra requested via Codex on four live views before mirroring the far buckle.
Overall 8.3/10, unchanged from 531. Picking 8, brushing 8.8, saddle 8.5,
bridle 8. Six care reviews complete. Visual approval blocked on the rig and
mane occlusion. Inspect skinned contact points before another art pass.
Chrome at 1080p recorded 373 fade intervals up to 16.8 ms and one 33.3 ms
paddock follow interval among 2,527 live intervals. No stable 60 FPS claim.
Older CI run 53282070913 timed out on Garden Adventure and Crystal Front.

## Horse Day — jump visibility and handoff

Run riderless irons up, reshape the girth and ease the camera around Sol.
Reuse twelve warm sparks at the standards. A long clicked roll now delays
the next shot without stopping the canter and camera. Build, click shots,
flow and menu passed, including a 60 m roll regression. Two 1080p Chrome
cycles recorded 5,057 active frame intervals up to 16.8 ms. One of 745
transition intervals took 33.4 ms entering the wash. Not stable yet.
Astra requested via Codex on four new frames, 8/10 overall, action 8,
body and tack 7, arena 8.5, UI 8. No overall gain. Inspect limb separation
and mane/bridle overlap before further rig changes. Not visually approved.

## Horse Day jumping

Sample Sol's ten leg tracks with course-controlled lift on fences and trail
jumps. Fix inverted pitch at takeoff and landing. Announce show jumping
results and award rosettes at landing. Build, flow, click shots passed.
Browser capture covered four fences through transition to the race.
Astra requested via Codex on four frames before the result timing change,
8/10 overall, action 8, body and tack 7, arena 9, UI 8. Check saddle fit,
camera separation and alignment of the apex over each rail next.
Chrome 1080p before the timing change recorded 2,528 live intervals up to
16.8 ms and one of 372 fades at 33.4 ms. Earlier run had 100 ms outlier.
Neither visual nor stable 60 FPS acceptance.

## Horse Day leg rinse

Shot direction picks the first of the two camera-side legs and loft adjusts
spray height. Follow animated lower legs, shade wet patches and hold the
wash view into hoof care. Solo spa keeps its four stations. Build, flow,
menu, click shots and i18n passed. Local Chrome at 1920x1080 recorded all
373 fade intervals at or below 16.8 ms and one 33.3 ms interval in paddock
flight among 2,527 live intervals. No stable 60 FPS sign-off.
Requested Astra high via Codex, served model unverified. Rinse 6.5 then 7.5
(the second review misread riding experience as age). Latest review with
clarified rider context 7.4, action clarity 9, water contact 7, anatomy 6.
Next inspect Sol's unused Gallop_Jump clip for natural limb articulation
without duplicating root motion. No visual acceptance yet.

## Horse Day frame pacing and built-game browser checks

Draw each stationary pose once while CSS fades between activities. Invalidate
on resize and stage changes. Keep four samples and depth for the 3D scene,
skip them for the fullscreen output quad. A same-frame 1920x1080 readback in
the paddock matched the previous buffer settings byte-for-byte.
Two local full-day headless Chrome runs recorded 4,807 live frame intervals,
all at most 16.8 ms. Each run had one 33.3 ms interval during a stable fade.
These are animation callback timings, not hardware presentation guarantees.
Build, flow, menu, forest walk and resize/fade regression passed.

CI now serves its fresh build to the playability test instead of transforming
source during navigation. No change to time limits, shots or assertions.
Local preview completed all rounds including save and profile checks.
First five shots including navigation took 31.1 / 30.1 / 29.8 seconds for
Garden Adventure / Robot Field / Crystal Front. Linux CI still needs verification.

## Orchard to arena

Sol shortens the approach, stops at a fallen apple and eats it in profile.
Horse Day continues directly into jumping from there. Free play still returns
to the tee. The guided day hides golf stats and the struck ring recedes.
Build, flow, menu, i18n, click shots and targeted aim including bowling passed.
Chrome reached the first fence after the bite. Requested Astra high via Codex
(served model unverified), orchard 8 overall, action clarity 9, tack 7.
Review mane near the eye and the second pony at frame edge. No FPS sign-off.
CI on 9e5891a timed out in Garden Adventure and Crystal Front.

## Horse Day competition circuit

Ride four different fences before the automatic gallop finale. Keep moving
between landings and the next tee. Reset existing fences instead of rebuilding
them on repeat days. Solo still loops six fences. Hide the flat contact decal
in the air and keep shot stats outside the day jumping view.
Build, flow, menu, click shots and i18n passed. Chrome played all four fences
into the race. Requested Astra high via Codex, served model unverified.
Four jumping frames scored 7.5 then 8 overall, arena 9, body and tack 7.
Review hind legs and stirrup separation next. No FPS acceptance.

## Horse Day and riding mechanics

The third station now takes four shots to pick one raised forehoof, brush,
saddle and bridle Sol. Riding scenes reuse the tack. Solo spa keeps its stations.
Fetch speed, trail pace, gate alignment, apple approaches, fence technique,
junior rhythm and race placement respond to shots. A weak race can finish last.

Build, flow, menu, click shots, i18n and targeted aim checks passed locally.
Chrome reached the orchard after four care shots. Requested Astra high via
Codex (served model unverified). Care 7.4 → 8 → 8 → 8.3. Remaining fit issues
include browband, mane overlap and saddle pad. Eight live game frames scored
7–8.5. Junior Cup needs a more distinct rhythm course. No motion or FPS
sign-off. GitHub checks failed on previous main 51b3827.

## Obstacle bowling as a ten-lane clearance round

Each obstacle has a matching rack. Remove only fallen pins and keep the
lane until clear. Two consecutive misses open the lane for the remaining
pins. Earn 3/2/1 stars for par/one over/later, with two shots for the
split ramp. Classic has its own ten pins. Switching back restores the spare.
Build, flow, click and i18n passed. Updated the obsolete one-shot advancement
test to require real clearances, including all ten lanes at par, partial
hits, misses, mode switching and a loop. The horse submenu test now checks
the three requested entries and all six free-play translations separately.
Chrome check522 verified the partial 4 left, then levels 2, 3 and 4.
Requested Astra high (served model unknown) bw522 rated both frames 8,
clarity and obstacle readability 9. Reduce simultaneous reward panels and
improve the rear wall next. No FPS or visual sign-off. Earlier GitHub
45cf7df timed out in Garden and Crystal browser checks. Recheck latest CI.

## Horse identification and bowling visibility

Sol turns side-on for brushing, with a separate camera angle and a
regression test. The race now identifies Sol with a tracking nameplate
and a 50% wider tee ring. Chrome care518 captured both care stations and
race setup. 300 race-ready frame intervals peaked at 16.8 ms. This does
not verify sustained speed during play or transitions. Sequence review
remains blocked at 8 after six attempts. Build, flow, click and targeted
aim tests passed. Bowling reached level 4 in three shots with opaque stats.
Astra requested high (served model unknown) gave gate and jump 8 in bw520.
The trophy cabinet on a rewarded run covers the adjacent lane. Address
collection placement next rather than tuning the stats card further.

## Shared games and horse menu

Removed the separate junior Garden Adventure scene. Both profiles now use
the same hero, lane, camera and objectives. Keep shot assistance per seat.
Chrome verified the same layout through profile changes, five aimed hits
at the start and at saved stop 60, and a deliberate miss. Garden tests
passed across eight lands and 25 Garden War levels. Standardized the
default presentation in shooting games and golf. The legacy Block missions
now use adult star thresholds and target placements for everyone.

The horse menu has three entries. Horse Day offers six jump points and
six free-play choices. Verified a jump to brushing and opening Knattecupen
in Chrome. Requested Astra high (served model unknown) rated the menus
8.3/10 before adding care tool badges and a stronger current selection.
Wash and brush still share base art. No visual acceptance or FPS claim.
Build, player, flow, menu, click and kidsPlayable tests passed.

## First jump and race cues

Separate the first ramp from the rail and tune lift for the larger gap.
Click test checks at least 16 pixels at 1080p and clearance at four speeds.
Build, flow and click tests passed. bw513 in Chrome saw 509 intervals up to
16.8 ms. Requested Astra high, served model unknown, rated the gate 8.5
and jump 8.3, both 9 for obstacle readability. Improve stats contrast next.
Horse Day hd513 with pace chevrons saw 2186 intervals up to 16.8 ms during
one day. Sixth review still 8 overall. Change strategy before another
sequence review. Distinguish Sol and rethink the care scenes. Neither
mode has visual acceptance or verified sustained performance.

## Repeat-day actors and CI follow-up

Reuse the race field, jumping horse and day spa horse on restart. A second
day after a simulated lap in Chrome 1080p measured 33.4 ms worst instead
of 66.6 ms, 31/2048 over 18 ms. Other tests ran in parallel. Orchard and
paddock still rebuild horses. Monitor memory and initial loading cost.

CI 53269666022 failed on the headless bowling button lookup and a Crystal
Front browser timeout. Keep direct references to the mounted buttons.
Observe the target continuously across short CDP requests, keeping the
20 s RPC, 45 s moving target deadline and five-sample stability check.
Local kidsPlayableTest passed including Crystal Front 5/5 and one miss
in six. Targeted allGamesClickTest passed bowling, galopplopp, hopptavling
and ponnyspa. Build, flow, menu and clickShotTest passed. Await hosted CI.

## Horse Day handoffs

The main hitch came from building a scene and uploading it in the same
frame. Prepare the five scenes once under the initial loader, reuse the
stable for both care steps, release all five on exit. This trades more
initial work and resident graphics memory for smoother transitions.
Chrome 1080p, eight swings, no capture, before vs after: worst interval
250.1 to 33.4 ms, intervals over 18 ms 33/2026 to 4/2071. Repeat day
after a simulated lap reached 66.6 ms with other tests overlapping.
Race actor recreation is still expensive. No sustained 60 FPS claim.
Local build, menu, full-day flow, scene reuse/disposal and click tests passed.

## Horse Day first in the horse menu

Horse Day runs paddock play, washing, brushing, orchard trot, show jumping
and a whole race with Sol, then loops automatically. Keep the eight solo
games. The spa guides each swing to the active station in the day only.
The race camera and tee also change in standalone racing for visibility.
The transition uses a short fade between separate scenes. No continuous
ride between locations yet. Progress is per session.

The local flow covers the six-stage loop, shot lock, correct station,
cleared bubbles and return to the paddock. Chrome 1080p reached the next
day in eight simulated swings. No physical launch monitor test. Prior
no-capture sample hd506 had 36 of 2023 intervals over 18 ms, max 283 ms.
Stable 60 FPS and visual acceptance remain open. Codex requested Astra
high, served model unknown. hd504 8, hd506 8, hd507 7.8 overall.
hd508 and hd509 scored 8. hd509 continuity 9, interface hierarchy 7.
Next show how a swing accelerates the horse with a directional marker.
The race now retires stale flight state before teeing up and lets a
targeted roll land before handing over. Earlier main CI timed out
waiting for Crystal Front in kidsPlayableTest. Check independently.

## Obstacle bowling first

Start on the ten-lane obstacle tour in WebGL. Classic remains selectable
with native support. Build, flow/menu and click tests passed including
gate deflection and classic accuracy. Chrome sampled 512 intervals up to
16.8 ms. Requested Astra high (served model unknown) rated gate 8.5 and
jump 7.8. Ramp separation and sustained performance remain open.

## Expedition distances and Desert Marksman assists, Jan 2

Expedition now starts with the live aim and distance. Show distances
under the map toggles secondary labels, guide rings and extra stats.
The player editor moved above the nests. The developer controls no
longer cover the rover. Skip redundant score and currency DOM writes.
Chrome 1080p confirmed off/on/off with the aim visible throughout.
The Crystal Front click sequence passed 5/5 then 5/6 (intentional
miss only), as did the conquest and 15-wave tests. 647 intervals,
worst 16.8 ms in a two-shot sample. Sustained 60 FPS remains open.

Visual approval blocked after six trials. Codex requesting Astra high
(served model unknown) scored cf500 and cf500b 8 overall. Retain b
for HUD hierarchy 8 from 7 and player controls 9. Objective 7, world 8.
A tree can overlap the aim. Next strategy is camera occlusion handling,
after independent quick wins. No more layout tweaks in this series.

Desert Marksman now grants near-miss help by shooter at dispatch,
or active seat for direct clicks. The opposite-profile two-seat
regression reproduced false Pro hits before the change and passed
afterwards. Explicit auto-aim remains separate. All five sectors passed.

## Crystal Front shared expedition, Jan 2

Retired the alternate toy stage, camera and reduced enemy count. One
map, party editor, progress and damage rules. Junior carry solves
for the selected distance with softened sidespin. Aim still matters.
Pro retains measured speed. The live ring accepts clicks at its actual
screen position. Lead charging packs before launch. Allies cover the
flanks while the shell is airborne. Hits include nonlethal damage.
No changes to golf physics. Labels avoid the aim and roster region.

Build, flow/menu and Crystal Front tests passed, including 15 survival
waves and both profiles. The isolated Crystal Front browser sequence
now samples five distinct frames for moving aim. First trials missed
moving packs and packs cleared by allies. Final run hit 5/5 then 5/6
with exactly the deliberate miss. Chrome 1080p editor saved two seats.
Two simulated 10 m/s launches produced 9.66 m Pro and 96.16 m junior.
Turn text and speed changed correctly. The harness's separate dynamic
party import reported seat zero twice, so use the UI and Node test for
turn evidence. 644 frame intervals peaked at 16.8 ms in isolation.
Concurrent browser trials had hitches. No sustained FPS approval.

Codex requesting gpt-6.3-astra high, served model unknown. Actual
frames cf499, b, d and g scored 8.0 each. Final player controls 9,
world 8, objective and HUD 7. Next try showing secondary labels only
when requested and removing redundant hints. No visual acceptance.

## Boss Battle reward ownership, Jan 2

Blocked on visual approval after six layouts. The last two inline
shot panels scored 7.8 and 7.5 (panel498, panel498b) against 8.0 for
497c with the same Codex review prompt. Both trials backed out.
Keep 497c. The reviewer flagged a previous player's special ball
during the next turn. Claude traced the shared queue across impacts.

Changed notification timing only. A special ball announcement now
waits for its saved owner in Boss Battle. Other awards can pass it.
Game changes clear the queue. No change to earned balls or physics.
Build, flow/menu, target and click tests passed including an interrupted
banner, seat replacement and restart. In Chrome at 1080p the second
hit earned Kim 65 damage and Johan saw his own rocket ball on return.
653 frame intervals, worst 16.8 ms. Local frame turn498c is functional
evidence only. No new visual score or sustained performance claim.
Next check Crystal Front's separate profile camera and rules.

## Boss Battle roster, Jan 2

One shared arena, weak-point display, boss health, movement and damage
table. Use the party editor and player names. Retain scores on edits.
Expose the actual seat to Game for launch scaling and rewards. Lock
junior carry, aim, hit tolerance and rescue to the shooter. The old
profile switch no longer reloads a fight. Tests now select assistance
by seat against the opposite global profile, keeping both thresholds.

Build, flow/menu, clicks and target tests passed. 120/120 shots aimed
at the visible zone and 360 exact edge checks passed. Added a six-shot
mixed test with personal misses, rewards, score and mid-fight join.
Chrome 1080p with two synthetic 10 m/s launches: Pro unchanged, junior
36.024 m/s and 65 damage. Editor opened, both turns correct, worst
16.8 ms in 653 rAF intervals. A short sample, not a full boss cycle.
Codex requesting gpt-6.3-astra high, served model unknown. Independent
frames scored 7, 7.5, 8 and 7. Kept the third layout with explicit
damage instead of HP for players. Reverted the extra name in the
central message. Next consolidate feedback near the turn indicator,
especially when a special ball and reward arrive together.

## Range frame time, Jan 2

The WebGL practice range was paying for long chains of terrain texture
samples at grazing angles. Chrome 1920x1080, M4 Pro Metal, fixed tee,
119 intervals per condition. Freezing shadow updates still left 29
intervals above 17 ms. A temporary texture filter sweep at full resolution
gave 35 with 16x across all channels and zero with 4x color and 2x detail.
Keep native resolution, shadows and shared textures. Only the range floor
and its bunker lips widen the transverse sampling footprint on long views.
Other modes keep the original shader path.

Two synthetic 35 m/s launches, alternating Pro and junior in 7 m/s wind:
247/966 animation intervals above 17 ms before, worst 83.3 ms. Two runs
after, each 0/1221 and worst 16.8 ms. Shot positions unchanged. These
are browser frame delivery samples after load, not GPU timings or Unreal.
Codex requested gpt-6.3-astra high, served model unknown. Independent
comparison of the two live frames found no meaningful visual loss,
scene 9.2 and turf 9.0. This separate comparison does not supersede
the 8.4 multiplayer HUD assessment. Build, range flight, all 34 click
limits, mixed wind and realistic detail checks across 198 holes passed.
Two additional angled shots at 65 m/s had one 50 ms interval in 1705.
Stable 60 across every shot remains unverified.

## Practice range turn order, Jan 2

The range previously skipped party rotation and read the global
junior flag continuously for wind. Give the range the roster button,
hold the shooter through flight, label the last shot at the metrics
and identify shared statistics. Remove obsolete junior controls.
Use the launching seat for wind and simulated spin. Game already
corrects simulated direction once. Keep measured speed, spin and
angle intact. Direct clicks use the current seat for solver and shot.

Range test passed 34 existing limits, 33 within 0.3 m. At 35 m/s
with 2100 rpm backspin and 7 m/s crosswind the Pro/junior lateral
rest positions were 14.49/7.21 m, unchanged by edits during flight.
Chrome 1080p opened the dialog and confirmed both turns and shot
owners. Codex requesting gpt-6.3-astra high, served model unknown,
scored three frames 8, 8 and 8.4. Turn and edit 9, hierarchy 7.5.
No visual approval. Profile range rendering next. In two synthetic
Chrome shots 247 of 966 rAF intervals exceeded 17 ms, worst 83.3 ms.
This is WebGL and does not establish Unreal performance.

## Mixed-player feedback and duck assistance, Jan 2

Garden 3D now labels the shooter during flight and impact. The
next player is announced and highlighted when the tee reopens.
Restart and mode changes cancel stale banners. Chrome 1080p,
four alternating swings, correct shooter on all four and correct
next player on return. 655 rAF intervals peaked at 16.8 ms in
this sample only. Two independent 550 ms frames via Codex requesting
gpt-6.3-astra high (served model unknown) held at 8/10. After
separating the prompts, action remained 7 and art 7.5. Stop this
HUD series after six frames. Revisit the contrast between cast
and environment and targets crossing airborne actors.

Duck Pond locks assistance to the shooter or the current pointer
seat. An intervening Pro hit no longer resets the junior rescue.
Build, 99-level garden test and flow/menu tests passed, including
a new six-turn mixed duck regression and tee/impact/reset checks.
Duck changes tested in simulation only.

## Garden impact framing, Jan 2

Follow the spread of flying enemies through the bounce, retire the
tracer at impact and rim-light airborne regulars. No change to
launch, scoring or knockback. Across 60 seeded opening junior shots
at three angles, 100 launched body sample points projected inside
the central view at 300/550/800 ms versus 100/73/41 before. At 800 ms
zero frames had no such point versus 21 before. This checks framing,
not occlusion. Added a 12-shot regression. Build, gardenLevelsTest
(99 levels) and test:flow passed.

Chrome 1080p mixed seats, four synthetic swings. First-hit spike of
266.6 ms with cold rim shader, then 654 rAF intervals at most 16.8 ms
after warming it at scene entry. Short sample only, startup excluded.
Codex requested gpt-6.3-astra high, served model unknown. Impact
frames at 550 ms scored 8/10 both before and after the rim. Feedback
8 to 8.5, action 7. Still below target. Next keep the shooter's
highlight until the next tee, separate from the next-player hint.

## Garden junior overshoots, Jan 2

A long high swing could clear every zombie and land at the fence.
On ordinary junior waves, estimate carry and brake overshoots at
the last reachable target along the original line. Preserve normal
short shots, boss priority, Pro flight and explicit click positions.
Garden War also now takes click radius from the shooter instead of
the global profile. Separate Garden 3D hit and next-turn messages
and start its independent Ball Data dock collapsed.

Seeded level-one runs, six speeds, five directions and three lofts
on opening and replenished lawns. Junior shots without a knockdown
fell from 40/180 to 0/180. Pro counts did not change. A separate
high-launch stress case across 99 levels at each of 30/60/120 Hz
missed 297/297 before and 0/297 after. These are selected simulations,
not a real player hit rate. Build, garden suite on port 5291, click
and flow passed. After HUD changes reran build, 99 levels and flow.

Chrome 1080p, four alternating synthetic 65 m/s shots. Pro reached
58 m, junior 39 m and two hits. 656 animation intervals peaked at
16.8 ms. Measured 10 px between messages, dock opened and closed.
No native FPS or hardware claim. Codex requested gpt-6.3-astra,
actual model unknown. Single impact frames 7.5 then 7 overall with
different knockback poses. Progress 9, action 5 on last frame.
Keep functional fixes only. Next frame airborne zombies through
the peak of the blast. No visual acceptance.

## Dart calibration and mixed turns, Jan 2

Reproduced +20 cm landing at +14.4 cm on a 4 m projection for an
explicit Pro seat with an old junior preference. Dart also skipped
turn rotation because its custom scoreboard hides the common frame.
Use the actual shooter and freeze help through impact. Track misses
per seat, reset on restart. Keep one shared match, rotate on each swing
and show current and next levels with an in-game roster editor.
Shift-click remains an exact debug placement without turn rotation.

Build, party and flow passed including +/-20 cm on 3.2 and 4 m screens,
opposing profile defaults, alternating misses and mid-flight edits.
Chrome WebGL 1080p, twelve simulated hardware events with two seats:
+/-20 cm on Pro, +/-14.4 cm with junior pull, zero centred on both.
685 animation intervals peaked at 16.8 ms. No physical sensor, native
FPS or transition certification. Normal-play roster click opened setup.

Codex requested gpt-6.3-astra, actual model unknown. Same prompt and
cameras rated 7.4 then 8.6 then 8.3. Keep explicit turns and shared score
for functionality. Editing discoverability 9 vs 5 originally, turn
clarity 7.5. Not visually accepted. Next distinguish the active name.

## Bullseye and horse objectives, Jan 2

A saved junior preference still replaced Bullseye with a toy scene,
changed click mapping and silently set every player's distance to 60 m.
All seats now set their own distance on the first shot and see the same
range, target overview and five-ball counter. Miss forgiveness uses the
shooter's level at launch. Hardware distances remain measured. The
existing two-miss help adjusts scoring, not the physical resting spot.
The horse trail and paddock now show the actual stop and stage task for
both profiles. Moved horse selection away from players and removed
the duplicate opening title over the trail.

Build, players, flow, horsewalk, clickShotTest and kidsPlayHudTest passed.
New regression covers changing the assist level in flight. Captured
Chrome at 1080p with profile=kids, including a real Shift-click setting
159 m and ball 1/5. Codex requested gpt-6.3-astra, actual model unknown.
First review 6.1 included debug controls. Normal play after changes 7.1,
so scores are not directly comparable. Shared controls and occlusion
8, progress 6. Simplify the trail prompts and align progress across
games next. No visual acceptance or native FPS verification.

## Blockkaos Story village opening, Jan 2

Replace the full-screen map on chapter entry with a skippable 6.4 s
in-world cue. The guide points at the bell before the camera settles
on the tee. Restore the map, aim and shot HUD for play. Respect reduced
motion and pause the clock under loading. Shared camera and guide pose
for WebGL and HQ. No new level or asset load.

Build and test:blocks passed. Rechecked the build and adult/child
playthrough after reshaping the bell. Chapter one took 3/2/3 shots
including two deliberate misses on both profiles. Regression checks
cover loading, Enter and shooting during the intro. Captured six live
1920x1080 Chrome frames and checked the skip button returned to the
tee with zero shots. No Unreal or stable FPS claim.

Independent Codex reviews requested gpt-6.3-astra, served model
unreported. Same prompt and menu cover against the first and revised
intro yielded 5.5 then 5.8 overall. Not visually accepted. The shot
reads clearly but the stakes do not. Next show a stranded villager,
connect the bell to the latch with moving light and improve the warm
key and contact shadows before spending more on props.

## Bomb cold jumps, Jan 2

A manual jump, restart or back step missed the normal sequential
preload. Keep the current world drawing while the worker builds the
requested stage. Queue the biggest terrain uploads first without
changing draw order. Stop stale jobs when leaving or changing target,
gate shots during handoff and fall back to a synchronous build on
worker failure or timeout. Fixed inactive arrows inside the menu.

1920x1080 headless Chrome WebGL, 12 non-sequential changes, 792
animation intervals per pass. Before, 14 exceeded 17 ms and the
worst was 350 ms. Worker alone still left a 33.3 ms cabin hitch.
After prioritising uploads, two passes peaked at 16.8 ms. Final pass
took 134–569 ms per request until the new stage was observed, with
the old scene still moving. This is not zero latency or an Unreal
FPS measurement. Check first-visible work on Unreal separately.

Build and test:blocks passed. After guarding a repeated request during
upload, repeated the build, journey tests and cold pass. Chrome also
verified drawer arrows, restart and rapid opposite taps. No visual
rating change. Next compare Story opening guidance with the menu
illustration and check how clearly it shows the first rescue.

## Snail Trail tee and full marker grid, Jan 2

A nearby stream cut into Giant Garden 11 after the white tee had
been levelled. The ball stood 24 cm below the intended pad and the
terrain dropped 70 cm on one side at the normal marker width. Fade
the dry bank carve inside tee pads. Water boundaries, in-hazard
terrain, tee coordinates and the 24 cm pair tolerance are unchanged.
Both marker bases and the ball now share the 1.38 m ground height
at 2.15 m per side. The change affects the shared collision and
render surface, including minor bank overlaps on other tee pads.

The transmitted height grid supports both markers for 2,016 of 2,016
starts on the 252 regular holes (five explicit tees and three automatic
junior levels). Chrome confirmed the white start and packet in Block
and Cartoon on Giant Garden 11. Build, player, physics, fantasy golf and HQ
tests passed. The running Unreal session was left alone. No new frame
rate or visual rating. Next check cold transitions in Blockkaos and
the opening shot guidance against the menu art.

## Junior tee alignment, Jan 2

The Block and Cartoon marker pair needs dry ground within 24 cm of
the tee on both sides. Of 1,008 combinations (252 holes by automatic
levels 3–5 and explicit orange), 18 failed the grid test. Search nearby
short grass when needed, keeping the clearance and visibility checks.
All 1,008 now support a pair. The largest observed shift was 7 m.
Cache resolved tees by field, choice and level. Include orange start
coordinates in the Unreal scene key so changing help levels at the tee
does not leave the previous pair behind.

Robot Golf 15 in Chrome, both styles, levels 3 through 5 in sequence:
six outgoing packets matched the live ball to 1 cm with distinct scene
keys and a 25 cm marker offset. Build, test:players and test:hq passed.
No new Unreal capture or FPS claim.
Separate issue: Giant Garden 11 white still fails the paired marker
grid test. Check that platform before changing adult starts. Summer
and autumn have separate marker rendering and need their own checks.

## Mixed golf rounds, Jan 2

Manual turn changes now use the same live ball positions and finished
flags as automatic turns. Prevent a switch during a shot or pending
drop. When everyone except one player leaves, pause match and skins
awards until another player joins. Preserve wins and tied skins.

Chrome WebGL, Horse Golf, simulated 17 pars then edited the roster via
Players on hole 18. Verified four seats, a returning ball, 34 points
for each late arrival including HCP 18, no switch mid-flight, skipping
a finished seat and returning to the original ball. The test injected
shot state and used real buttons. Covered all 98 starting seat and
finished flag combinations in unit tests. Build, test:players and test:hq passed.
No visual or FPS change claimed. Next check tee marker alignment.

## Wind Gate junior recovery, Jan 2

A child could repeatedly land on the lip they just left. On a junior
rescue only, if the nearest dry lie gains under 5 m, search forward
for safe ground on the next shelf. Require at least 8 m of forward
travel, lateral displacement at most half the forward travel and at
least 45 m to the pin at launch. Leave a minimum 15 m approach.
A rescue can bridge a large gap. No extra launch speed, green drop,
adult physics change or new rule for ordinary courses.

From the wide island rim, all 315 simulated flights at 8–22 m/s and
±20 degrees gained under 5 m using the old recovery. All 315 now
recover within 60 m of the pin. At 7 m/s, six of 21 shots still took
the local drop because they fell below the forward threshold. This
tests a single lie in still air with post-assistance launch speeds.
Verified 63 additional animated rescue paths and the existing 796,
plus tap and sideways controls. Build, test:physics and test:hq passed,
including the 252 regular hole data checks. No new visual or FPS claim.
Next verify late joiner points and player access in mixed rounds.

## Bomb WebGL handoff, Jan 2

The prepared map itself loaded in 1–2 ms. The first draw was the
problem. Removing the outgoing materials released shader programs
before the next stage could reuse them. Unparent the old groups
immediately and release them after the new draw. Keep the cabin's
accent light slot at zero intensity elsewhere so leaving the cabin
does not change shader variants. Tests cover lifetime at draw, skip
and exit. Build and full test:blocks passed.

At 1920x1080 in headless Chrome the profiled first level 13 render
fell from 34.4 to 6.4 ms. Deferring disposal alone still left a 49.9 ms
callback interval leaving the cabin. With both fixes, two fresh runs
of 20 prepared switches, including wraparound, yielded 2,640 measured
animation callback intervals, none above 16.8 ms. An aimed shot into
the cabin, destruction and automatic progression also had no intervals
above 17 ms over 392 samples. No claim for Unreal, cold unprepared
maps or actual displayed frame pacing on other machines.

All five sampled WebP frames matched byte for byte before and after the
light change. Independent Codex review requesting Astra (served model
unknown) gave 8 overall, 7 readability and 8.5 art. Keep the ball size.
Next check junior safety and difficulty on Himmelsöarna, including water
and off-island outcomes, before wider course edits.

## Bomb contrast and shot tracking, Jan 2

The WebGL Bomb renderer applied each palette color twice. Keep the
instance tint and neutralize the material multiplier. Powder crates and
the primary charge now have distinct shared textures. Dim the caldera
lava and separate the tower bands. Web shots leave a short tapered
trail of actual positions. Ball diameter, collision and scoring stay
unchanged. Unreal shares the caldera palette edits only.

Review 481c on level 13 raised target readability from 7 to 8. Overall
stayed 8, art 8.5. Cross-stage review 481d (1, 13, 20) scored 7 for
targets, 8.5 art and 8 overall. Requested Astra via Codex, served model
unknown. Visual approval blocked. Stop marker tweaks. Next investigate
the first stage frame and move to other backlog items. Review also
caught stale shot data after a switch. Cleared on stage load and verified
in Chrome by shooting in Volcanic Base then switching to TNT Planet.

A cold trail shader and an extra emissive map variant coincided with
133 and 183 ms stalls respectively. Warm the trail on entry and reuse
the standard diffuse path. Three 1080p runs after this change had zero
of 300 shot intervals over 17 ms. One of 336 transition intervals took
33.4 ms, immediately after the first switch. Stable 60 FPS unverified.
Full test:blocks passed before the panel fix. Build and trilogy tests
passed again after it.

## Volcanic Base review and Robot Field check, Jan 2

At 5f68d4b, headless WebGL 1920x1080, the right beacon broke in three
shots from fresh stage starts. Each removed 13 scenery blocks. The
prepared stage 12 to 13 switch took 1.4–2.4 ms synchronously. One of
336 transition callback intervals hit 33.4 ms on the first switch.
All 300 shot intervals were at most 16.8 ms. The first hitch repeated
on three fresh browser launches with experimental markers. Profile
first-use GPU work and stage handoff separately. No stable 60 FPS claim.

Independent Codex reviews requested Astra (served model unknown) on
ready, flight and aftermath frames. Baseline 8 overall, readability 7,
art 8.5. Mesh rings and tracking brackets both scored 8. The projected
outline and hollow reticle fell to 7.5. None improved readability.
Discarded all three. Next separate the TNT and bunker from the lava
by changing the environment. Preserve the current ball size. No Unreal
changes or review in this pass.

Robot Field already rolls once per station. TNT 1%, vortex 4%, bomb
20%, normal 75%. The flow suite passed the probability boundaries.
Visual quality of the vortex still needs gameplay review.

## Bomb side hits and Garden Defence click visibility, Jan 2

Volcanic Base was the only Bomb stage with zero breakable props. Its
beacons, crates, columns and watchtower now use the shared scenery
blocks. The terrain stays baked. All five sampled side shots removed
the selected block without triggering a breach. New regressions launch
one aimed scenery shot and one weak straight junior swing per stage.
All 20 stages passed both checks in simulation. Full test:blocks passed.

Reproduced the Garden Defence CI failure at (0.30, 0.45). Slime hid the
resting ball. Putting it farther down the left lane cleared the view
in three repeat runs. Worst direct miss 0.21 m (limit 0.35). The seeded
formation check yielded 117 close pairs and 170 power alignments, down
from 138 and 193 respectively. Build, all 99 levels and
junior carry passed. No new visual score or FPS certification. Next
check CI and verify the caldera in game, including transition timings.

## Garden Defence sightlines, Jan 2

Stagger the first nine attackers and keep slime on a fixed left lane
inside the swing direction limit. Replenish power-ups before selecting
new enemy positions. Compare prospective sightlines three seconds
ahead, leaving existing hitboxes and ball behaviour alone.

In a seeded comparison against d07c9dd across 100 full refills, measured
at two and four seconds (2,000 enemy observations), close adjacent marker
pairs fell from 948 to 138. Power-up alignments fell from 974 to 193.
These are horizontal projection proxies, not actual occlusion or hit
rates. Build, all 99 levels, junior carry, Adventure, War and click shots
passed. Four staged refills at 1080p took 1.3–2.8 ms each. Max animation
callback interval 16.8 ms over 630 samples, not a full-game FPS pass.

Independent Codex review requesting Astra (served model unknown) confirmed
nine markers. Wave 8, bosses 9 at 1080p and 8.3 at 720p. Still some
central ambiguity. Discarded uniform marker height. Leave marker tweaks
for now. Next check Bomb scenery collisions and children’s access to targets.

## Garden Defence boss entrance, Jan 2

Prepare only the current level's bosses while ready, one model at a time
beneath the opaque lawn for one render. Split first-use material work
for sculpted skin and the cape across frames. No extra live enemies,
targets or collision objects. An early entrance builds missing models
normally. Restart, level change and disposal release unused models.
Build, 99 levels, mixed junior shots, early activation and disposal tests,
Adventure and War passed.

Staged Chrome 1080p level 10–11 comparison (profile476.mjs). Boss entry
10.1 to 2.8 ms and first render 32.4 to 4.8 ms. Worst callback interval
33.4 to 16.8 ms. Two longer tests (trans477.mjs) across levels 9–11
also maxed at 16.8 ms over 710 measured intervals each. One preparation
render still cost 23 ms. These are animation callbacks after warmup,
not presented frames or a certification of all transitions at 60 FPS.

Same independent Codex prompt requesting Astra (actual model unknown).
All nine marked. Wave 7.7, bosses 9 at 1080p and 8.3 at 720p. No visual
pass. Next investigate sightlines from the tee, particularly the green
slime power-up covering a zombie. Do not retry detached markers.

## Garden Defence target visibility, Jan 2

The renderer submitted nine chevrons, but scenery could paint over
nearer markers because the markers do not write depth. Draw them after
opaque scenery and keep foreground depth testing. Exclude them from
fog. No movement or collision changes. Added regression checks for draw
order and target alignment. Build, all 99 levels, mixed junior shots,
Garden Adventure and Garden War passed.

Independent Codex reviews requesting Astra (served model unknown), same
prompt and staged level 10 frames. Normal wave 6.3 to 8.2, boss 1080p
8.3 to 8.8 and boss 720p 7.7 to 8.3. All nine markers visible, but
two are close together. Discarded two screen-space separation variants
(8.0 normal wave and 8.2 overall). Offsetting the arrows made it harder
to identify the owner. Not a visual pass.

Next priority is the three-boss entrance. Chrome 1080p, staged level
10 to 11, 510 callback intervals. Max 16.8 ms during normal wave and
level change but one 33.3 ms interval on boss entry. Reproduced in a
second run. Entry cost 10.1 ms plus first render 32.4 ms. An isolated
browser experiment preparing one boss at a time under the lawn reduced
entry to 2.3 ms plus 3.8 ms render, max interval 16.8 ms. First warmup
render still took 21.7 ms. Investigate shader preparation before play.
The experiment is not shipped. Reuse studio/profile476.mjs and fps476.mjs
in the local reference folder. Check disposal and restart paths.

## Expandable standings and bowling help, Jan 2

At up to 700 px height the shared multiplayer HUD keeps the active seat
and its assistance visible. The arrow shows all scores without opening
the player editor. At 960×540 the panel now ends at y=105, down from
179. At 1080p the full roster remains visible. Bowling now explains
automatic hooks, with exact junior and adult rates in the tooltip.
Modified shortcuts and open dialogs no longer toggle assistance.
No physics changes.

Chrome pointer checks at 960×540 switched four rows to one and back
in Garden, Robot Field and Bowling. Checked all three hook button
states in Swedish and English. Build, flow, party and player tests
passed. Four single-player web shot samples at 1080p (241 animation
callback intervals each) peaked at 16.8 ms, excluding warmup. No
level transitions or Unreal certification.

Three fixed-prompt Codex reviews requesting Astra (actual model unknown)
each gave 8.3 overall. Last pass roster 9, assistance 8.5, Robot Field
8 and Bowling 7.5. Keep the functional fixes. No visual acceptance.
Further small label changes had little effect. Next address Garden
target association in groups before another HUD redesign.

## Four-player controls, Jan 2

Bowling controls now sit below Menu, away from player four, and count
balls. Robot Field identifies the ball type without a score-like distance
multiplier. The player dialog labels each column and keeps assistance
options readable at 960×540. Short screens show only the active player
until there are points to show. The edit button still opens all seats.
The bottom of the four-player panel moved from y=400 to 179 at opening.

Checked four names and a second-seat assistance change in Garden, Robot
Field and Bowling in Chrome at 960×540 and 1920×1080. Independent Codex
reviews requested Astra (served model unknown) on the same small-screen
views. First pass 7–9 by frame, second 8.1 overall, final 8.0 with no
visible clipping or collisions. Keep for the overlap fix. No visual pass.
Next try an expandable player strip and contextual strike help.

Build, flow, party and player tests passed. Separate 1080p single-player
shot samples in Garden, Robot Field, football and Bowling each had 241
animation callback intervals, max 16.8 ms. This excludes warmup and
does not verify presented frames, level changes or Unreal.

## Minigame objectives, Jan 2

Football shows the next penalty and a separate sudden-death prompt.
Classic Bowling counts each ten-ball cheer cycle. Challenge shows its
actual lane number and obstacle cue. Robot Field shows the shot number
beside the objective, then in the side panel during flight. Its element
names now have English translations. Garden uses a crown for an upcoming
single boss, preserving the progress track, wave and remaining counts.

Independent Codex reviews requested Astra (served model unknown) on
four 1080p web openings. Overall 7.3 baseline, 8.3, 8.7, 8.3. Kept the
8.7 layout with explicit player count and edit label. Objective clarity
9, controls 8, consistency 9. The alternative yellow numeric player
badge was ambiguous and was dropped. Still below visual acceptance.
Next address secondary controls as a group rather than changing labels
again. Verify the player dialog and multiseat state at narrow widths.

Build, 16-mode flow, menus, 99 Garden levels and cup tests passed.
Checked 960x540 Swedish staged final shot, sudden death and switching
from classic to challenge lanes 1 and 10. Checked English at 800x600
during the alternative button trial. Chrome Metal 1080p sampled 241
animation intervals from shot input per game. All four max 16.8 ms.
Robot Field was still in flight at the end. No sustained or transition
FPS claim, hardware or Unreal validation.

## Shared controls and Robot Field regression, Jan 2

Stopped mounting the retired junior HUD at startup. Its hidden DOM,
listeners, 250 ms timer and animation loop were still active. Profile
assistance and shot events remain separate. After the change, build and
HUD checks passed. Chrome 1080p with junior profile confirmed shared
layout, no legacy HUD node and a visible Players button in Garden 3D,
Robot Field, Goal Shots, Bowling, Garden Adventure and Crystal Front.
Independent Codex review requesting Astra (served model unknown) of
the first four scored 7.3. Objectives 7, player controls 8, consistency
7. No visual acceptance. Next unify the objective panel around Garden's
progress bar, show Bowling progress, enlarge Robot attempts, shorten
football copy and use an explicit edit players label. No new FPS claim.

Before removing the inactive HUD, test:garden passed with five distinct
rendered target samples replacing Robot Field's 300 ms polling. Same
60 s limit, result checks and required miss. In separate SwiftShader
runs first to fifth ready times were 30.8 to 26.9 s and 29.6 to 25.5 s.
Random effects differed. This measures test waiting, not gameplay speed.
CI timeout did not reproduce locally. Keep monitoring the new timing log.
test:players and fantasyGolfTest passed. CI now also exercises returning
and new golfers together, credit replacement and podium ties.

## Bomb festival aiming and blast, Jan 2

The hovering click target on level 19 used to send shots 24 m beyond the
pad. Clicks there now use the ground solver at the selected X/Z. Verified
the centre and a 4 m lateral offset. Hardware shots are unchanged. The aim
ring follows the actual pad. WebGL adds a fading radial flash, wider inner
wave and small charge shadow without enlarging the ball.

Independent Astra requests via Codex on four web frames (served model
unknown) scored 8.5 with a floating reticle, then 8.8 with the anchored
reticle and dimmer glow. Objective clarity rose from 8 to 9, arena 9,
characters and blast 8.5. Still open. Next separate the gold debris from
the flash with orange sides and widen late framing to reduce cropping.

Build, test:blocks and final targeted trilogy regression passed. Three
1080p Chrome Metal runs without capture, each with a preloaded arena and
500 characters launched. Maximum callback interval 16.8 ms across entry,
flight, charge and first 91 blast intervals in all three. Earlier runs
showed a 33.4 ms first entry. Cold start and native FPS remain unverified.
Prior main CI run 53237140781 timed out on five aimed Robot Field shots.
Investigate software renderer performance without relaxing the deadline.

## Bomb festival arena, Jan 2

Level 19 now has a continuous lower meadow, banked team sections,
striped turf and a clear central lane through 500 characters. Mountain
tiles used to cover the back half of the pitch. The charge camera pulls
back before the blast. The WebGL crowd now has faces, arms and five
colour schemes in two instanced batches. The shared web debris pool
had cached an empty bounding sphere even with 120 fragments active.
Disabled frustum culling for that bounded pool. Ball size is unchanged.
Build and test:blocks passed, including adult and junior playthroughs.

Chrome Metal at 1080p, three runs without screenshots. All three shots
launched 500 characters. No callback interval over 16.8 ms during flight,
charge or the first 91 explosion intervals. First entry had one 33.3 ms
interval. Both repeat entries stayed at or below 16.8 ms. No native run
while the owner's Unreal session is active. The new crowd meshes, ground
rings and debris fix are web-specific. The layout and camera are shared.

Independent four-frame web reviews requested Astra via Codex (served
model unknown). Overall 7.5, 8.5, 8.6. Final characters and arena 9,
blast 8.5, objective clarity 8. Still open. Raise the aim chevron for
better contrast and test a radial flash at the actual landing point.
The test shot aimed through a point 2.5 m above the pad landed 24 m
beyond it, so do not paint an explosion on the pad for that shot.

## Bomb level handoff, Jan 2

Prepare only the next level in a browser worker. Transfer its terrain
and vertex buffers, then submit one hidden geometry per web frame.
A jump or early shot can still use the synchronous builder. Stop cancels
the job. Replays always get fresh damage state.

At Bomb index 18 (500 mobs), three 1080p Chrome comparisons with the
worker preview disabled/enabled took 35–38 vs 1–1.2 ms in loadStage.
After adding incremental GPU uploads, two complete web laps prepared all
40 transitions. The median switch took 1.5 and 1.7 ms. In the first 66
animation intervals per switch, 37 of 40 had no interval above 17 ms.
Leaving the cabin for the first time still peaked at 66.6 and 50 ms.
Deferring geometry disposal alone did not remove the spike. The return
to the cabin went from a 49.9 ms peak to 16.8 in both laps.

Build and test:blocks passed. All 40 HQ packet hashes matched the synchronous path in Node. No new
native timing while the owner's Unreal process is active. The previous
49.19 ms GPU spike in Unreal remains unverified. Keep the 60 FPS gate open.
Independent review of five real web frames requested Astra via Codex
(served model unconfirmed). 7.8 overall, art 8, targets 7.5. Next improve
the domino tower silhouette, fill the stadium gap and increase contrast
around the existing small ball. No visual approval.

## Wind Gate junior drop safety, Jan 2

On the same 796 misses, 239 old drops had a gap within the 3 m
test ring. Now zero. The first margin-only change increased fallbacks to
the original tee from 39 to 51. A denser long-range search brought that
to zero. No changes to adult shot physics. The test samples 24 directions
per drop and verifies consecutive rescues restore the normal tracer.

Web camera now leads toward the landing ring. Gold diamonds trace the
remaining arc, the minimap and pin panel return on landing, and the
no-penalty notice is immediately legible. Checked all three web looks
with the castle or village on a dedicated shelf. Filtered unsupported
grass cards. Final Chrome 1080p shot had 353 callbacks, 50 in rescue,
16.8 ms maximum interval. No native capture or sustained FPS claim.

Fixed-prompt Codex reviews requested Astra (served model unconfirmed)
on four frames each. Overall 8.0, 8.2, 8.0, 8.3 vs 8.3 before. Final
tracking 8.5, rescue 8, art 8.5. No overall gain or approval. Keep the
safer drops. Next revisit the camera composition and landing contrast
after checking Bomb level 18 load times. Build, physics, flow, menus
and Wind Gate tests passed. HQ checks passed across 252 holes.

## Wind Gate cliffs and rescue visibility, Jan 2

Web only. Replaced stretched turf walls and the black gap with faceted
rock sides derived from the playable mesh and a cloud layer. Checked
cartoon, block and realistic tee views in Chrome. No changes to physics
or native Unreal. Check stray vegetation at the rim and the large trunk
at the left of the realistic tee before expanding to more holes.

Fixed-prompt independent review of four 1080p junior rescue frames
(requested gpt-6.3-astra via Codex, served model unconfirmed) went
from 7 overall to 7.7 with cliffs, then 8.3 with a wider camera, dark
ring and 850 ms landing pulse. Ball tracking 9, art 8.5, rescue 7.5.
Still open. Show the landing shelf earlier and distinguish the rescue
with a gold trail and an immediately visible notice.

Chrome recorded 343 callbacks on the final 25 m/s shot, 40 during
recovery, maximum interval 16.8 ms. Sustained 60 FPS remains unverified.
Build and Wind Gate tests passed including three mesh styles, 796 rescue
paths and 572 adult flights. HQ suite passed before the final web ring
and camera changes.

## Wind Gate junior recovery, Jan 2

A dry destination was not enough. The return arc crossed cliffs on 57
of 796 sampled misses, up to 24 m below terrain. Sample the horizontal
path once to solve the required lift, leaving room for vertical takeoff
and descent. Same grid now has zero buried paths. In Chrome three staged
misses previously passed 3.85, 11.08 and 24.00 m below the island. All
three and a bounds miss reached fairway for one stroke without penalty.
An adult control retained the water decision. Landing rules unchanged.

A wider chase view tracks the rescue, WebGL adds a gold ring and restarts
the trail, and the curve clears before aiming again. One 1080p Chrome
Metal shot at 25 m/s recorded 343 callbacks, 40 during rescue, maximum
interval 16.8 ms. No native Unreal capture or sustained FPS claim.
Build, physics and Wind Gate including 572 adult flights passed. The HQ
suite also passed before the final web camera and trail refinements.

Same review prompt on three real WebGL sequences, Astra requested via
Codex (returned model unavailable). 5.7 then 6.3 then 7 overall, tracking
and rescue clarity both 8 on the final pass. Art 5. Next address the
black abyss, stretched grass cliffs and abrupt panorama boundary before
further camera tuning. This is not a visual sign-off.

## Robot Field vertex reuse, Jan 2

Preserve geometry indices when merging robot parts. With 713 nearby and
6,388 distant robots the meshes now reference 2,015,468 vertex records
across instances instead of 3,960,240. The triangle count is unchanged.
Expanded positions, normals, UVs and colours matched e98e591 exactly for
both renderers and both detail levels. Build, flow, menu, click shots and
two Robot Field browser rounds passed. The former CI timeout did not
reproduce locally. SwiftShader five-hit time 46.2 before and 46.5 s after,
so no demonstrated speedup there. Discarded the temporary sky changes.

One Chrome Metal 1080p shot, impact and travel sample gave 633 animation
intervals at 60 Hz with maximum 16.8 ms. This excludes startup and does
not certify sustained GPU frame times. Independent review requested Astra
via Codex (actual model unknown) on two software frames, 8/10, depth 9,
no broken geometry. Chest visibility differed between fire and ice.
Compare a fixed element before adjusting near-robot edge lighting.

## Garden Defence 3D objectives, Jan 2

The shared level bar now distinguishes completed hits from how many more
are needed in Swedish and English. Increased fill contrast and numeral
size, moved hat markers closer, and kept the player button clear at
800, 960 and 1024 px. Staged Chrome checks covered levels 10–11 and
eight viewport widths from 800 to 1920. At 1080p a short idle sample
gave 60.0 animation callbacks/s, p95 16.7 ms, max 16.8 ms over 181
intervals. This does not certify impacts, transitions or native rendering.

Same progress-only prompt on 1080p and 720p frames via Codex requesting
Astra (returned model unavailable). Scores 8.6, 8.8 and 8.5. Kept the
second layout. A wider boss gauge and gold text did not establish a gain.
Readability and integration 9, clarity 8.5. Target association remains
open, particularly with grouped enemies. Build, 99 levels, mixed junior
shots, 25 Garden War levels and 8 Adventure lands passed.

The combined browser suite lost its Garden Adventure tab during edits.
The isolated Adventure rerun passed, including stop 60 and the miss.
Robot Field and Crystal Front passed locally. Check CI separately for
the previous Robot Field 60 s timeout on 3bf52b3. No limits changed.

## Story valley opening, Jan 2

The valley worker now expands the web geometry and transfers its buffers
once. A change to the saved bridge state during loading discards the
prepared surfaces. Both renderers use the same bridge and king cuts.

Cold Chrome production preview at 1080p, one baseline and two worker runs.
Mount blocked the main thread for 240 ms before and 54 / 51 ms after.
First draw went from 144 to 200 / 205 ms. Combined blocking in those two
tasks fell from 384 to 254 / 256 ms, but first draw ended at 6.53 s vs
6.40 s before. This improves responsiveness, not total time to play.
Rejected a staged visibility experiment after a 910 ms stall. Next isolate
shader compilation from geometry upload. Stable 60 FPS remains unverified.

Build, trilogy, journey and both chapter one playthroughs passed. Seven
HQ packet hashes matched the baseline. Independent Chrome frame review
requested Astra via Codex (returned model unavailable), no visible loss,
8/10. Try a third thinner target ring at the same brightness and diameter.

## Crystal Mines transition, Jan 2

The castle now starts a cancellable worker to prepare the mine terrain,
web vertex buffers and bounds. Warm one invisible mesh per drawn frame.
A direct jump or missing worker still builds locally. Regression tests
cover stale results, cancellation, failure, transfer and geometry reuse.

1080p production Chrome preview, stage 2 to 3 with travel skipped for
comparison. One cold baseline and one prepared run gave 308.4 to 6.0 ms
for loadStage and 385.6 to 68.2 ms through two animation callbacks.
With normal travel enabled the prepared call took 5.8 ms, but the
first render still had a 57 ms long task and a 50 ms frame interval.
Those timings exclude native Unreal. Next profile first-render costs.
The extra web geometry is held during the castle quest until use or exit.

Build, trilogy, journey, Chapter 1 (adult and junior), three click suites
and seven unchanged HQ packet hashes passed. The ball's tee ring now
has a charcoal rim and Maja clears the dev controls. Independent web
review 8.5/10 (environment 9, readability 8, cues 8, HUD 8.5). Discarded
an experimental switch outline rated 8. No visual or 60 FPS sign-off.

## Story terrain and quest panel, Jan 2

Removed duplicate terrain meshes and repeated bridge cuts. Cache cuts on
immutable chunks and sample the crystal gorge heights once. Opening web
terrain now uses 163 meshes and 188,460,028 bytes of geometry instead of
326 and 376,920,056. Seven consecutive HQ packet digests match 3e8f3a8.
The 1080p Chrome production preview's longest task went from 449 to
247 ms in one cold comparison. Node stage 0 to 1 and 1 to 2 load calls
went from 47/45 to 6.4/0.24 ms. Crossing into the mines still took 453 ms.
These are not native FPS measurements. Next prepare the mines off-thread.

Quest dialogue sits beside Ture and clears the ball and test controls.
The independent comparison reported no visible terrain regression.
New HUD frames scored 8.5/10 overall (readability and environment 9,
playability 8.5, HUD 8). At 720p the developer layout is still close
to Ture's feet. Build, trilogy, journey, chapter, three click suites and
adult/junior playthrough passed. No visual or 60 FPS sign-off.

## Blockkaos Story startup, Jan 2

The initial valley now builds in a module worker. Transfer 146 chunks
and 2,262 tree voxels before constructing the stage. Cancel on menu
return, reuse the cache on replay, fall back to local construction where
workers are unavailable. No new loading page during quest transitions.

1080p Chrome dev server cold runs, longest main-thread task 6,255 ms
before and 468 ms after (steps458). Total startup still about seven
seconds. Production preview also received all chunks and trees. Tested
cancel and relaunch, production build, trilogy including transfer parity,
and journey. Profile the remaining mount and first render stalls next.
Unreal embedded browser and stable 60 FPS are unverified.

The shared loader has larger text. Story uses seven real milestones and
the cover art. Independent loading screen review 8.7/10, progress 8,
other categories 9. Held the segmented version without a play triangle.
Visual target still open after six valid reviews. Requested gpt-6.3-astra
through Codex, which did not return an independent model ID.

## Mini Golf tunnel aim, Jan 2

Reproduced the 1.72 m shortfall seen on main CI at the Lighthouse
middle pipe by limiting the search to two trials. The solver now probes
near the required strength first, keeping all 25 candidates and the same
25 ms budget. The new two-trial test fails before the change and passes
after it. Production build, miniGolfTest and full allGamesClickTest passed.
No changes to ball physics.

## Story terrain mesh preparation, Jan 2

The terrain optimizer reuses intermediate rectangles and groups faces
by numeric plane and span keys. The new regression checks cross-chunk
merging, negative coordinates, cut boxes, material flags and repeatability.
Three alternating cold Node samples per version gave medians of 8.70 s
on c94a4eb and 7.60 s here. Every opening packet matched the original
27,592,088 bytes. Build, trilogy, chapter (both profiles) and journey
passed. This measures construction only. Move the initial terrain build
off the UI thread next to keep the loading screen responsive.

## Story valley construction, Jan 2

Replaced the persistent per-cell Map with a temporary row-major height
buffer. Skip hidden terrain and distant river, mountain and landmark
calculations. Three separate cold Node launches per version, median
14.56 s on 61b5426 vs 8.72 s now (about 40% faster). This measures
construction and start, excluding packet encoding and rendering.
All 27,592,088 opening packet bytes matched and 184,223 ground samples
were identical. Build, trilogy, chapter (both profiles) and journey
tests passed. The first entry still blocks the main thread.

## Blockkaos opening and timing, Jan 2

A focused 1920x1080 standalone Unreal run on 46e2ad2 covered 14 stages.
After initial load, 6470 frames averaged 79.91 FPS, p99 12.823 ms. Two
misses remained (Story index 6 shot 32.417 ms, Bomb index 18 load 49.19 ms).
First Story load had six consecutive late frames, worst 203.52 ms.
The 60 FPS gate remains open. Both later spikes had high GPU times.

First start now reuses the scene built by the constructor. An isolated
Node sample eliminated a second build of 481 ms for Story and 593 ms for
Bomb. The start call alone took under 0.1 ms in each case. Cold Story
construction still took 12.8 s, with region1GroundY leading the CPU profile.
Build, trilogy and adult/junior chapter tests passed. The renderer timing
above predates the startup change and does not measure menu-to-play delay.

## Blockkaos Story reactions, Jan 2

The last frame of each reaction used to restore only the first block
of the bell, king and crown. Regression checks now verify all 27, 7956
and 1313 transforms respectively and no repeated rest updates. Numeric
transform caching avoids formatting seven strings per block. With 101
simulated king reaction frames, median JS frame assembly fell from 12.30
to 0.41 ms, p95 from 13.48 to 1.26 ms. This excludes JSON encoding,
transport and Unreal rendering. Build, both chapter playthroughs and
the journey test passed. Visible playback and 60 FPS still need checking.

## HQ loading and Blockkaos removals, Jan 2

A scene key change used to requeue the first 600 pending removals and
linearly search the queue for each broken block. Merge the two sets before
sending batches. A synthetic Story replay (15,518 voxels, 5,000 destroyed,
11 samples) sent 5,000 instead of 5,600 IDs. Median first JS frame assembly
went from 2.44 to 0.85 ms. This measures the packet path only. Smaller
queues had mixed timing. The course loading screen now reads round status
without assembling a second render frame. Build, journey, trilogy, HQ
(252 holes) and Wind Gate tests passed. Stable 60 FPS remains unverified.

## Junior shots in Garden Defence 3D, Jan 2

A zombie at 15 m intercepted straight swings meant for the boss at
28.5 m. With a junior shooter, the ball now carries to the boss row
only when the line already passes within blast range on the lawn.
The side angle stays intact. Explicit click targets take precedence.
In the staged level-one obstruction test at 3, 8, 15, 28, 45 and 65 m/s,
junior boss hits went from 0/6 to 6/6. Adult results stayed at 0/6.
Build, 99 simulated levels, mixed-seat regression (including wide miss
and explicit click) and test:players passed. No hardware or FPS claim.

## Garden Defence targets, Jan 2

One instanced mesh marks standing objectives. When bosses arrive, the
arrows and target hint switch to them. Airborne defeated enemies lose
their markers immediately. The bar shows completed/total plus the remaining
objective. Build, 99 levels and 25 Garden War levels passed. Chrome checked
the 10–11 transition with staged inputs. Same Astra prompt on 1080p and
720p frames, 8 then 8.5/10 (readability 8.5, clarity 8). Hold visual approval. Next pass
should distinguish remaining vs completed more clearly with “till” and
better fill contrast. No FPS result from these staged captures.

## Garden Defence progress, Jan 2

The shared bar shows the level, remaining targets and next milestone.
A three-boss wave retains its original denominator after each defeat.
Single bosses count hits. Garden War uses its own quota and stays endless.
Build, 99-level simulation, Adventure and 25 Garden War levels passed.
Chrome at 1080p and 720p with an injected level 10 wave showed 12 zombies
remaining, then 3, 2 and 0 bosses and level 11 with 40 zombies.
Astra requested via Codex, same scoped prompt, 8 / 8.5 / 8 / 8.
Final readability 9, clarity 7, integration 8.5. The final version avoids
player-health ambiguity. Distinguish active targets on the lawn next.
No overall visual approval or FPS claim. Crystal Front lost its Chrome
target during concurrent edits. Isolated kidsPlayableTest rerun passed, including Crystal Front.

## Blockkaos turn handling, Jan 2

Story, Bomb and Range track misses by seat. Two players missing once
each used to redirect the third swing by 11.6 degrees in the Range
regression. Only personal misses now count. A scored green also ends
the run of misses even if the ball touched no voxel.

A shot used to skip a cleared stage no longer spends the next turn or
earns coins. Explicit ball placement can still advance a cleared stage.
Tested the timer firing between automatic readiness and delivery.
Build, replay, 16-mode flow and both profiles on all 20 Bomb levels
passed locally. These are logic tests, not FPS or visual acceptance.

## Late scoring and browser regression coverage, Jan 2

If a seat leaves during a shot, its late score stays with that seat.
The regression reproduced 25 points going to player 1 instead of
player 2. Both the immediate and next-shot updates now credit player 2.

CI on ec1d20e failed because the shared HUD no longer fills the retired
junior stars. The local browser test now checks each result and real
progress. After a miss Garden Adventure reached stop 6, Crystal Front
was ready after six shots, and Robot Field finished on shot five.
The saved Garden run from stop 60 and the profile switches also passed.
The original per-scenario time limits remain in force.

## Shared minigame player controls, Jan 2

The roster editor used to be in the development toolbar. The shared
game frame now opens it directly in normal play in place of the old
number strip. The current seat is marked with a yellow border and
"Spelar nu". Robot Field keeps the quick switch for solo play only.
Games with a dedicated HUD are outside this change.

Chrome without dev controls: opened and saved the player dialog in Goal
Shots, Garden Defence 3D, Bowling and Robot Field at 1080p. Also verified
four seats in Garden and Robot Field at 720p. Build, party, menu and
16-mode flow passed. Player-control review on three games went from
7 to 8.5/10. Larger typography scored 8 and was dropped. Still below
visual acceptance. No new FPS measurement.

## Mixed groups in Goal Shots and Bowling, Jan 1

Football, bandy, hockey and bowling now track eligible corrections per
seat. Previously two alternating players could consume each other's help.
Each seat retains its own sequence (one in two standard, three in four
junior). The football cup and scoreboard use one ruleset for everyone.
Build, 16-mode flow, click shots, football cup and HUD tests passed.
Checked four seats over seven rotations plus reset, and checked scoreboard
visibility in Chrome with a junior profile. No frame-time claim.

## Bowling, Jan 1

Bowling reads the active seat when aiming and keeps the shooter's
assist level for the whole roll. The two-player flow test targets the
adjacent lane with assistance levels 1 and 3 and switches the level
during each roll. The lane and the strike-rate setting remain shared.

## In-round players, Jan 1

Use the players icon in the golf toolbar to edit the roster between
shots. Changing the count no longer restarts the round. Returning seats
recover scores and their current lie in the same live session. Each
completed hole missed is worth two Stableford points, separate from
strokes and arcade rewards. Mixed-start stroke rounds use Stableford for
the podium. Match and skins retain their wins. No new disk save format.

Checked the player dialog and scorecard in Chrome on Cliff Coast with
seeded results. Joining on 5 and 18 gave 8 and 34 points. Removing and
restoring seat two kept the original ball positions and strokes. Real
launch monitor and Unreal presentation still need verification.
The scorecard separates holes played, points earned and starting credit.
The two-player table scored 8.3/10, up from 7.8. Extra subtotal notes
scored 7.5 and were dropped. The compact four-player layout fit at
1920x1080 with handicap rows. No visual acceptance yet.

## Garden targets and player access, Jan 1

Slime slows nearby regular zombies to quarter speed for nine unfrozen
seconds. TNT appears for every fifth shot and clears regular enemies.
Bosses retain the one-heart-per-shot limit. The top bar opens player
settings in place of the old global switch. Verified the dialog opens
with a junior profile in Garden Defence. Check remaining modes separately.

Build, flow, menu and 99-level simulation passed. Chrome aimed shots
at slime, ice, rockets, local bomb and TNT in sequence. All triggered.
Two independent Codex reviews requesting Astra (model unreported)
scored 8/10 overall and 9/10 for impact, including after moving TNT
and increasing icon sizes. Captures used an injected fifth turn and
blast. No visual acceptance or FPS claim. Next address crowded targets,
level objectives and matching the menu enemies.

## Shared mini-game controls, Jan 1

The shared layout now stays on adult across all modes, independently of
shot help. Chrome with a junior profile confirmed no legacy overlay in
Garden Defence 3D (level 1 and a 288 px progress track at 1080p), Garden
Adventure, Robot Field and Blockkaos Bomb. Build and flow checks passed.
Remaining modes need visual checks. New garden characters and targets
are still pending.

## Junior hazard recovery, Jan 1

Junior shots now arc back to dry ground from water, missed islands and
out of bounds. Count one shot without a penalty. Build, physics, HQ and
course flight checks passed. Sampled recovery positions on 252 holes and
Wind Gate. Chrome with injected misses on Wind Gate and Cliff Coast
confirmed junior recovery and the adult water choice. Hardware play and
the visual path of every possible miss remain unverified.

## Wind Gate landing guides, Jan 1

The Unreal tee guide now follows fairway and bunker edges, with a
2.5 m inset from the first boundary or a 40 m search limit. It is an
aiming aid, not a guarantee of safe rollout. Both renderers show the
drop to each marker (38 m left, 25 m right). Web clicks reached the
left fairway and green, the labels fit and all four Unreal audits passed.
Two requested Astra reviews remained at 7.5 overall and 7 for route
clarity. The signs occlude some turf. Next reduce their footprint and
address junior hazard protection. No 60 FPS claim from these captures.

## Wind Gate cliff contacts and timing diagnostics, Jan 1

The old terrain normal mixed sea floor samples into cliff-top contacts.
Twelve simulated shots out of 572 failed to settle within 30 seconds.
With one-sided derivatives on island edges all 572 settled or reached
water within 24 seconds. Under ±6 degrees aim and ±10% speed variations
the wide island kept 143/143 drives and the high island 110/143. From
the marked lies, 81/143 and 103/143 approaches ended on green. Each
leg uses a separately calibrated speed, still air and no tree collisions
or assistance. This is a route comparison, not a human success rate.

The 14-stage timing run now logs focus gaps without aborting at the first
one. The run failed as expected after two focus gaps covering 1882/6373
post-load samples. Cold start still missed seven frames, worst 138.9 ms.
Do not infer continuous frame stability from the focused phases alone.

## Bowling challenge and route difficulty, Jan 1

The first obstacle review scored 7 overall, before raising the ceiling
and adding warm cove lights. In classic adult play with strike help off,
lofted misses can clear the gutter. Chrome and clickShotTest verified
both neighbours, no score, rack reset, a normal strike afterwards and
two launches on the double ramp. No hardware playtest yet.

Web bowling retains classic play. The challenge button starts a ten-roll
loop with swinging barriers and jump ramps. A Chrome run at a simulated
60 Hz completed every lane, jumped twice on lane nine and returned to
classic. Physical launch monitor and projector play still need checking.

On Wind Gate a 17 x 17 grid of carry errors (±16%) and angle errors
(±8 degrees) landed on dry ground 283/289 left and 156/289 right. These
are geometric samples, not player success rates or simulated rollouts.
The centre lines first reach dry land at 103 and 177 m respectively.

## Wind Gate depth and Bomb contact, Jan 1

The four Wind Gate audits passed with two depth layers of peaks and
distance fog. The Codex review requested Astra (returned model unknown)
and rated it 7.5 overall, floating islands 9, Cartoon 9, Block 8 and
Summer/Autumn 6 each. Show actual landing widths and elevation next.
The cabin impact sequence scored 9 overall and 9 for drama vs 7 before,
with readability down from 9 to 8. This does not rate all Bomb levels.

Near props such as the cabin fence and quarry scaffolds now break into
local debris without scoring building damage. Terrain and distant baked
scenery are still static. Web and Unreal built, all nine test:blocks
scripts passed including the 20-level adult and junior playthroughs.
Focus loss invalidated timing trials, so stable 60 remains unverified.

## Blockkaos arena and Wind Gate revisions, Jan 1

The first Story camera now sits lower on the shot axis. The bell has
open side arcs, the cabin fuse casts light and the ready ball has a
pulsing locator without a size change. Range classic, aerial and greens
use instanced stands and trophies in place of the meadow props and
unrelated animated characters. The last three opening frames against
the menu art scored 7.5 Story, 7 Bomb and 8.3 Range. Requested Astra
through Codex, returned model unreported. This is still below target.

Use scripts/hq/arcade_pacing.mjs per TESTING.md. An earlier timing
window missed stalls between modes. The first two continuous runs
after startup saw 5/6579 and 2/6501 frames over 16.67 ms. With shared
mesh scratch arrays, 3/6504 missed, worst 44.68 ms. Browser testing
overlapped the last Range stage in that run. The first load had five
late frames in each run. A separate repeat without overlapping browser
tests had 2/6431 late frames after startup, 79.95 FPS, p99 12.83 ms
and scale 72–80%. The 27.451 ms Bomb 5 load included 25.854 ms in GC.
The other miss was a 21.28 ms Bomb shot. Range classic entry stayed
below 13.1 ms on all four passes. These are scripted standalone runs.
Stable 60 FPS remains open.

A benchmark-only trial with incremental reachability and gather
(1.5 ms each) still missed 2/6448 frames, worst 54.218 ms. The two
misses occurred during shots. No experimental GC settings shipped.

Wind Gate now separates the islands with a wider gap, moves the temple
away from the high line and uses a higher tee camera, distant peaks,
a trimmed green border and a backed flag. All four style audits passed
and standalone captures sampled 71.8–119.9 FPS, not a frame-time test.
Both routes reached the green in two simulated web shots. The high
island gives a shorter approach but a longer total route, so the HUD
now says High instead of Shortcut. Tests sample all four bunker rims.
The requested Astra review stayed at 7/10, with 6 for golf readability.
Next address background contrast and the reward for the harder carry
before extending beyond hole one.

## Route choices and arcade encounters, Jan 1

Wind Gate is still a one-hole preview. Back tee players can aim by
clicking a landing label. Shift-click plays the shot. Each guide now
shows the carry and remaining approach. Both simulated routes reached
the green in two shots. The higher tee, cloud banks, temples and side
lighting passed the corridor/backdrop audit in four styles. Standalone
HQ samples ranged from 71.8 to 105.9 FPS. These are capture samples.

Blockkaos now rewards a breach before TNT and distinct aerial targets
in one shot. Eagle Bridge has its own snow peaks and beacons. Warm
swaps retain the lighting and render budget. Two scripted runs over
11 selected transitions each, before enlarging the cabin barrel, had
3/2917 and 1/2904 frames over 16.67 ms respectively. Worst frames
were 199.7 ms at Waterfall Bridge and 70.6 ms at Eagle Bridge. Trace
first-visible GPU work next. Stable 60 FPS and visual approval remain
open. Browser menu hover/focus now uses matching cover art. Five
choices were checked at 720p and 1080p.

## Wind Gate and Blockkaos follow-up, Jan 1

Wind Gate remains an opt-in one-hole preview via
`?mode=magic-golf&course=wind-gate`. Back tee route guides show the
152 m and 207 m options only before the shot. Use the same tee, fly2
and skyline views in capture_batch. Four styles had zero corridor or
backdrop conflicts after relocating the falls. Route clarity rose 5 to
7, overall 7 (the 7.5 trial had physical signs in the corridor).
Standalone HQ samples 72–110 FPS. The shortcut depth, seasonal shadows
and flag separation still need work.

Story gate retained the tighter lens (7 vs 6.8). Cabin and aerial
returned to their earlier framing (6.8 and 8.2) after testing 6.5
and 8. The opening camera test passed again on the final combination.
No acceptance or stable 60 FPS claim.

## Opening cameras and impact timing, Jan 1

Story gate, Bomb cabin and Range aerial use a closer lens with matched
web aiming and HQ framing. All nine Block scripts passed, including a
separate rerun with the new opening camera checks. On a warmed Mac,
one scripted shot each from tee through 36 ticks after first impact
without screenshots measured 643/76/126 wall intervals respectively,
none above 16.67 ms (peak 12.9 ms, dynamic resolution). This does not
test stage transitions, cold start or sustained play. No 9/10 sign-off.

## Sky Islands pilot, Jan 1

Initial preview via `?mode=magic-golf&course=wind-gate`. Wind Gate
is one par 4, outside the 252-hole roster. Two simulated web shots per
route reached the green via the 152 m or 207 m landing. Run
`node --experimental-strip-types server/windGateTest.mjs` for tee,
gap and landing checks. Physics, hole result tests and web and UE builds
passed. Four styles captured in the standalone HQ renderer. Short samples
70.9–79.9 FPS, no sustained performance claim. All three reviews gave
7/10 overall and 5/10 for route clarity. Raising the camera and moving
the shortcut did not lift scores. Next try explicit world-space distance
markers and contrasting landing areas before extending the course.
Blockkaos final tee reviews were 8.2 Range, 6.8 Bomb and 6.8 Story.

## Blockkaos targets, Jan 1

Range opens on aerial targets, classic remains selectable. The first
cover comparison improved Range from 5.5 to 8, Bomb from 6 to 6.5,
Story stayed at 7. A further Unreal pass cleared the bell and bullseye
centres. All nine Block test scripts and the editor build passed. No
visual or frame-rate sign-off. Robotfältet vortex review reached 8.5
(effect 9). Three focused repeats ran at 60 Hz with no interval over 18 ms.
The GitHub software browser still timed out on c98e260 after a green
branch run. Local garden suite passed on e70b26b.

## Paddock and Robotfältet, Jan 1

Paddock camera and meadow tile scored 7.2 vs 6.2 in a paired comparison.
A second lighting trial lost against this version, with different horse poses.
Robotfältet rolls 75% ordinary, 20% bomb, 4% black hole and 1% TNT per
shot. A controlled browser shot at 44 m scored 92 along the flight and
1,185 on detonation. The next station retained 1,277. First visual review
8/10. Keeping the point light registered through the blast removed a
66.7 ms hitch in one repeat (184 intervals, 60.0 Hz, max 16.8 ms).
These are short browser samples, not sustained FPS or visual sign-off.

## Matching gameplay to the illustrated covers, Jan 1

44 pairs reviewed, first pass on robots, garden defenders and pony games.
Five-view comparison (311) 6.1 to 7.5, strongest garden 8. The robot
comparison uses the spikes ball on both sides. Element colours still
vary normally in play. Race finish camera cuts only on the last sprint
after the shot. Separate comparison of chase and finish views scored 4
and 6 (different race moments). None of these are visual sign-off.
Five short 1080p Chrome idle samples and a final sprint ran at about
60 animation callbacks/sec. These do not establish native or sustained FPS.
Next review priorities include horse models, track lighting, distant robot
contrast and larger course landmarks in the fantasy worlds.

## Illustrated menu cards, Jan 1

49 original illustrated WebP covers, art-directed from gameplay references,
replace screenshot cards. Loaders and backgrounds still use real frames.
The final home menu review gave recognition and appeal 9 each, readability
and consistency 8 each, overall 8.5. Not visually approved. Sport deliberately
represents multiple games. All five groups were opened in Chrome, with title
fit checks at 1280 and 1920. No individual scores for every submenu.

## Block golf, later Jan 1

Independent impact review on the same three shots rose from 6.0 to 7.8
(ball visibility 7.5, impact 8). Not visually accepted. No change to ball
geometry or shot physics. At 1080p the 18-hole Horse Golf tee/flight sweep
had 465 of 19,505 frames over 16.67 ms, 455 on hole 18 after focus losses
on 16–17. The focused repeat on holes 6, 7, 9 and 15–18 had 5 of 10,647
over budget (7 and 15), 79.93 FPS, 1% low 72.19, worst 39.78 ms. Neither
run establishes hitch-free play. Keep long-session testing on the roadmap.

## Gameplay artwork, player assistance and Block golf, Jan 1

Loading curtains and the startup splash use our gameplay captures.
Block and Cartoon have tee images for all 252 holes each. Summer and Autumn
use one view per course and season. The flow suite checks the WebP paths.
Golf has one HUD. Individual assistance lives in the player picker and is
separate from scoring handicap. The old global profile no longer grants
tree immunity or shot forgiveness to an unassisted golfer.

Block golf shares the high-contrast ball cue and adds directional chips
and a contact flash on new cuts. The tree probe covers Autumn Ridge 1,
Old Heath 9 and Horse Golf 18. These samples do not certify every hole at
60 FPS. Visual acceptance remains open.

A follow-up removed the second root menu layout for saved junior profiles.
Sports and Robots & Zombies now show multiple games. Block golf uses the
same screen-space tail as Blockkaos with a neutral core. The marker stays
visible at distance after landing without scaling the ball. Latest independent
still review (review261) scored navigation and recognition 8, assistance 9,
ball 6 and impact 7. The same tree sheet scored 7 and 7 in review259.
Visibility against busy trees and unsupported crowns remain open.

Block tree cuts now prepare one likely tree ahead of the shot on a worker
using a copy of its geometry. A fresh synchronous cut remains the fallback.
1080p probes on Autumn Ridge 1, Old Heath 9 and Horse Golf 18 (golf260 vs
golf264) reduced worst impact frame time from 27.26 to 14.43 ms, with 0 of
1,254 impact frames over 16.67 ms on the repeat. Full repeat 79.87 FPS, 1%
low 68.17, 3 of 4,611 frames over budget including a 69.27 ms Horse Golf
flight frame. Intermediate golf263 lost focus on Horse Golf flight and had
one 18.83 ms crown hit. Stable 60 throughout is still unverified.

## Input calibration and frame pacing, Jan 1

Hardware offset now corrects the shot. Dart uses the real lateral origin
and configured image width, with a centred board. Other gameplay converts
the displacement at 3.4 m to an angle. Mouse targets and raw readings stay
unchanged. Use an unassisted seat when checking physical calibration.

On f51ed7d the 1080p HQ diagnostic sampled 17,839 frames across 40 shots
and 37 warm swaps. Range had no frames over 16.67 ms, Story had six and
Bomb four. Worst swaps were 13.24, 29.72 and 35.85 ms respectively.
This forced-level run excludes initial loads. The later click solver changes
reduced the worst local Story click from 329 to 154 ms. All 36 click results across the trilogy and Dart matched apart from time.

## Blockkaos level changes, Jan 1

HQ stages terrain in bounded sections and streams scenery before revealing
the next scene. Warm changes reuse the sky and wait four settled frames.
Hits during the swap stay queued until the correct level is visible.
Range supports click to aim and arrow keys to fine-tune the same shot.
Independent review of nine live frames scored Bomb, Range and Story 8/10
each with 9 for style. Bomb tee contrast, Range ground contact and the
Story bell sight still need work. Neither visual nor 60 FPS sign-off is claimed.

## Shared play and aiming, Jan 1

Use the adult layout across seats. Assistance affects the shot only. Both
players now break two crystals and strike one crown, keeping the three-shot
castle objective. The shared Bomb charge and blast geometry stay unchanged
when seats rotate. Plain click sets the Range launch axis, Shift-click still
fires. Bomb assembly lasts 3.25 s and Block golf arrival lasts 4.65 s.
The 1080p review scored all three Blockkaos scenes 8/10. The ball silhouette
is unchanged, with contrasting tee pointers and a short projected trail.
Robotfältet shows TNT on the ball. A live browser sequence counted 7,101
hits for TNT and restored normal equipment on the following shot.

## Streaming Blockkaos scenes, Jan 1

Decode the next packet and prepare collapse data on a worker. Assemble scene
components in resumable game-thread slices behind the current view. In five
consecutive Bomb transitions at 1080p, the worst wall frame fell from 134.87
to 16.37 ms. Packet-to-ready took 701–902 ms. Two frames during the fourth
shot exceeded 16.67 ms (worst 20.99 ms). This is not a guarantee of 60 FPS
across the trilogy or on cold starts.

## Bomb local impacts, Jan 1

An off-centre shot now opens a hole and returns control. The marked charge
or enough accumulated destruction clears the building. Bomb uses the shared
golf ball with a thin contrast edge in Unreal. On a cold start, initialize
block lifetimes before caching the collapse wave to avoid an array assertion.
In the recorded left balcony shot, damage fell from 5% to 3% after dividing
large spans. The right side and centre stayed intact until the second shot.
Independent review of that sequence (Astra requested via Codex) went from
8 to 8.5 overall, 9.5 for local damage and 9 for impact, but ball visibility
was 5.5. This is a functional improvement, still below visual acceptance.
Floating Island Course is queued after Blockkaos.

## Bomb transition measurements, Jan 1

Five consecutive aimed shots in the live Unreal client advanced from the cabin
to the castle. A full scan of 14,242 path quads per grass candidate stalled
market square for 10.55 seconds. A local spatial index preserves 2,800 tufts
and 25,400 blades there. Reuse the settled arcade sky across consecutive
scenes. Packet to ready now took 603–609 ms including the settle interval.
A separate simulation confirmed the skyline shot hits a real front charge in
52 frames at 60 Hz instead of 533. Re-run the journey regression for this.

The timing clock now includes map rebuilding. Across five shots and five
changes the 99th percentile stayed below 13 ms per segment. One shot frame
took 19.2 ms and each synchronous map build cost a frame of 39–85 ms.
These runs use the game socket and exclude embedded browser overhead.
Stable 60 FPS across map changes remains open. Next stage static terrain
construction across frames and measure the browser's scene generation too.

## Blockkaos impact (gameplay improvements, visual target still open)

Story, Bomb and Range centre the tee ball and draw an objective in Unreal.
Nearby tree blocks break locally without scoring as a building. A normal Bomb
collapse advances automatically, followed by a staged drop of the new structure.
The 500 challenges keep their own rules. Story retains the first two chapter
scenes during forward travel within each. Other stage changes skip the loading
curtain but still require a new packet. Full map transitions can still hitch.
Block golf has its own lighting reset and reduced fill.

Local build and block suite pass, including all 20 Bomb levels in both profiles.
Six same-prompt Unreal reviews scored 7.9, 7.8, 8.0, 8.1, 8.2 and 7.8.
Retained the fifth version with explicit structure membership, illuminated
rubble and separated aiming cues. Hit surfaces and readable destruction
remain at 7.5 each. The sixth version lost clarity with fewer chips and
different shoulder markings. Block golf scored 8.4 vs 7.9 on four views.
The Codex reviewer requests gpt-6.3-astra without model attestation.
Six short 1080p output runs of the retained version averaged 80 FPS each at
75–80% internal resolution. Worst frame was 13.02 ms across 5,326 samples.
An earlier build showed an 89.5 ms GPU stall. Full chapter transitions and
extended play with embedded UI remain unverified. Visual approval is blocked.
Next test objective-specific silhouettes and a staged roof fracture on
a motion sequence before spending further reviews on still-frame changes.

## Blockkaos journey (playable, visual target still open)

Story, Bomb and Range share the menu's voxel festival style, scarf-wearing
guides and spectator framing. Chapter 1 and the quarry have travel sequences.
Later map changes use short arrivals. Raised greens, seven breakable archery
targets, TNT fuses, switches, pillars and separate golem hits have gameplay
coverage. Old roof debris is cleared across worlds.

Web and Mac editor builds and npm run test:blocks passed. Six 1080p Unreal
shot samples (640 simulation ticks each, warmed, no HUD or audio, adaptive
70–80% internal resolution) averaged 79.9–80 fps. One of 5,321 frames exceeded
16.67 ms (cabin 24.54 ms). Skipping lodge classification in Story reduced the
village maximum from 83.35 to 14.45 ms in the repeat. This does not certify
locked 60 fps across every level, map loading or real launch-monitor play.

Independent still reviews requested gpt-6.3-astra xhigh via Codex (served
model unconfirmed). Overall 7.3, 7.8, 7.8, 7.8, 8.3, 8.1. Final framing 8,
blast 8.5, playfulness 9, color separation 7, targets 7.5. Below acceptance.
Next address windmill door and crystal boss contrast with dark voxel surrounds,
reserve clearance for the sails and profile the first cabin collapse.

## Illustrated golf, 252 holes in Block and Tecknat

Player tee pairs follow the starting aim with the ball 25 cm behind
their centre line. The selected starts are separate from physical decks.
Both styles use the same outlined ball. Course landmarks are checked
part by part before placement. New silhouettes include the ranch pony,
long-necked dinosaur, orbital rocket and crystal observatory.

- All 504 yellow-tee poses passed the marker grid check. 502 used
  2.15 m per side and two used 1.85 m. Other tee colours and every
  multiplayer combination were not exhaustively tested.
- All 504 focused 1080p tee captures cleared the corridor and backdrop
  audits after scaling tall models. Five-second initial samples had six
  1% lows below 60 FPS. During longer retests with browser tests also
  running, nine Block Kingdom samples dipped below 60. Those nine
  measured at least 66.2 FPS for 1% lows in individual 20-second repeats.
  Latest samples (5–20 s) minimum average 68.49 FPS, minimum 1% low
  60.1 FPS. Flight, impact and transitions are not certified.
- Independent Astra request on hole 1 of all 14 courses, Block / Tecknat
  7.7 / 7.6 baseline, 8.1 / 8.2 best pass, 7.8 / 7.7 on final review.
  Hole 9 scored 7.6 / 8.0. Ball visibility 9.3 for both on hole 1 and
  9.1 on hole 9. No overall visual acceptance. A trial aiming chevron
  did not help reliably and was removed. Next work should address the
  actual landing view over crests and repetitive horizons.
- Robot Field adapts distant robot detail and postprocessing under
  sustained slow rendering. The 7101 targets and original test time
  limits remain. Branch checks passed at 70d5729.
- Blockkaos environment rollout remains pending.

## 2026-12-31

## Blockkaos Bomb player pilot

Changing assistance in Bomb keeps the current stage, damage, shot count
and TNT queue. The shot uses the shooter's level through impact. Initial
target size remains a stage setting. Story and Range still use the shared
profile for their own assistance. No new visual acceptance claimed.

## Players, Robotfältet and stylized golf · 2026-12-31

HCP uses a local playing allowance rounded to the nearest stroke, 0 to
54, independent of flight help. The scorecard retains gross strokes and
subtracts only played holes for net totals. No slope or rating adjustment.
The first-hit grey tree flash was absent after material priming. Latest
Astra stills review: Block 8.3, Robotfältet 8.5 (bomb distinction 9).

Start and world menus share the Players control for one to four names
and assist levels. The first player sets the menu look. Golf retains tee
and colour choices, match settings and holes. Robotfältet uses the same
7,101 robots and effects for both profiles. It samples the shooter's
assist before flight. Close and distant robots share collision and scores.
The five-shot browser check recorded 26 hits on a normal shot, 257 with
a bomb and 7,101 with TNT in the controlled effect sequence.

Old Heath 1 Cartoon, 1920×1080, 130 seconds, mixed window focus:
71.99 FPS, slowest 1% 68.5, 3/9,359 frames above 16.67 ms, maximum
37.656 ms. Another mixed-focus run had 70 late frames. Frame pacing
remains open. Block impacts now cut stepped holes, throw chips to
either side and show a contrasting ball and short trail. No visual
sign-off. The earlier rotating five-robot stage is no longer used.

## Earlier continuous minigames, Robotfältet and frame pacing · 2026-12-31

Sports and pony activities now continue past the old ten-shot stops.
Finite rounds replay after the result, including the robot and zombie
games, Garden finales, Duck Pond, Bubble Shooter, Mini Golf and Crystal
Front conquest. Manual menu exit remains available. Golf is unchanged.
The kids Robotfältet browser test played five shots and returned to wait
with zero shots and zero filled HUD slots. Normal shots have no blast.
At that checkpoint Bomb (20%) affected a local group, TNT (then 5%) pulls back for 0.8 s and
launches the field. The former kids layout required a hit and used five
robots on stage. Earlier independent image assessment 8.5/10, pending
better TNT composition. Loading now counts completed stages, including
Unreal build and sky notifications. The counts do not estimate seconds.

Focused 1920×1080 tee probes of Old Heath 1 Cartoon and Horse Golf 10
Block each measured 80 FPS over 20 s, 1% lows 78.9 and 78.5. Zero of
3200 frames exceeded 16.67 ms. The GPU controller uses earlier pressure
detection at the existing scale limits. Unfocused samples still show
hitches. These measurements do not certify every shot or device.
Block trees retain the original voxel grid across hits. The repeated
trunk pass after a crown shot stayed clear on Autumn Ridge, Block Valley
and Block Kingdom. Latest Astra still scores 8.3 intact, 7.0 trunk,
7.6 crown. Background trunk alignment still obscures the opening.
Neither visual feature is accepted at 9/10.

## Destructible trees in Block golf · 2026-12-31

Block now lets every ball pass through trees in the actual shot and in
the aim predictor. Standard golf outside Block retains tree impulses.
A controlled adult swing travelled 4.46 m forward in 100 ms through a
trunk at 2 m. The two solid-tree controls rebounded. In Unreal the local
mesh is rebuilt only for struck trees. The cut lasts until the hole is
reloaded. A repeated path through air produces no new debris. Three.js
has a separate subdivision path for instanced tree boxes.

Tested trunk, empty tunnel and crown in Autumn Ridge, Block Valley and
Block Kingdom on hole 1. Before the final cut-face colour pass, six
focused impact windows on Autumn Ridge and Block Valley (1920x1080,
adaptive resolution) averaged 79.7–80 FPS. One frame out of 627 took
17.429 ms. Block Kingdom lost focus. This does not certify performance
over full rounds. A later first hit on Block Kingdom had a 160 ms render
stall. After switching to a shared voxel wood material loaded with the
course, all six focused windows on Block Kingdom and Block Valley held
80 FPS, 1% lows 77.6 or higher, maximum 12.931 ms over 628 frames. This
is a short synthetic contact sample, not a long-session guarantee.
Independent review of the revised birch sequence gave
7.5/10 overall (trunk 7.0, canopy 7.4). The cut needs better separation
from distant trees. Not visually approved.

## Course signatures, Block tee and junior assistance · 2026-12-31

Independent visual review of 28 first-hole tee views, before the flight
effects, gave Block 7.8 and Tecknat 7.5. Autumn Ridge 1 scored 8 in both.
Not visually approved. Improve landing-area contrast and cartoon ball
legibility next. New side landmarks are conditional on safe clearance.
All 28 tee compositions and 19 prior slow cases passed placement checks.

The older full sweep below describes the previous revision. In the new
28-view sweep 19 were focused, with 12 consecutive misses at 32–53 FPS
despite 60% internal scale. Render and GPU times spiked. Only four views
retained focus on the reverse-order run, averaging at least 79 FPS, one
with 1% low below 60. One of 19 slow-case rechecks retained focus. No
stable 60 FPS claim. Repeat on AC power with uninterrupted focus and
profile sustained GPU cost before extending the scene budget.

Block assembles the actual fairway once per round, with immediate exit
on a flight packet. Pooled debris and the wider chase camera are cosmetic.
Tree collision rules still apply. Junior assistance limits approach pace
and protects putts on the green. The HUD shows signed launch speed change,
not distance. Five simulated junior putts stayed on green, an adult control
left it. Short approaches can still miss or land in hazards.

## Block and Tecknat rollout · 2026-12-31

Enabled both styles on 14 courses × 18 holes. Course-specific foliage,
terrain palettes and horizons use the existing course layouts and theme
props. The pilot orchard and windmill remain local to Autumn Ridge.
Validated 504 gameplay packets and 504 Unreal tee captures with no
corridor, forward backdrop or 120 m setback violations after corrections
to Block Kingdom, Horse Golf, Cliff Coast, Magic Golf and Old Heath.

Focused 5-second yellow tee samples at 1920 × 1080 output, adaptive
internal scale down to 60%, on the development Mac. Lost-focus runs
were repeated. The first pass had 301 valid samples with 18 low-1%
misses. Latest focused samples across the rollout:

| Style | Mean FPS range | Lowest mean | 1% low below 60 |
|---|---|---|---|
| Block | 76.2–99.0 | Block Kingdom 5 | 10/252 |
| Tecknat | 70.5–116.4 | Old Heath 13 | 9/252 |

Every tee averaged above 60. A sustained minimum is unverified.
The worst 1% low was 24.6 on Block Kingdom 18 in Tecknat.
Prioritize frame-time tracing before further dynamic resolution cuts.
Independent first-hole contact sheet review of 28 views (requested
gpt-6.3-astra xhigh, serving model unconfirmed) scored Block 7.5 and
Tecknat 7.4. No visual acceptance. Revisit recurring skyline shapes,
ball contrast, dark tufts, bright geometric props and the mix of voxel
and rounded features on the two Block-themed courses.

## Earlier integration and Autumn Ridge 1 pilot

Integrated the seasonal work, golf HUD through 7c36437, kids layouts,
voxel worlds and Story. The owner authorized rollout after the
Autumn Ridge hole 1 pilot. The pilot’s six before/after pairs from
Unreal (tee, fairway and green, yellow tees) scored Block 7.5 → 8.3 and
Cartoon 7.3 → 8.6. Codex requested gpt-6.3-astra with xhigh reasoning
and no fallback. The response did not confirm the serving model.
Neither style is visually approved. Block lighting and finish scored
7.5, especially the bunker edge. Cartoon needs more separation in the
tree shadows and a clearer landmark silhouette.

At 1920 × 1080 output with temporal upscaling (85% Block, 78% Cartoon),
four 12-second focused samples per style on the development Mac measured
the following. Each cell gives mean FPS / slowest 1% FPS.

| Pilot | Tee | Fairway | Green | Synthetic drive |
|---|---|---|---|---|
| Block | 86.6 / 66.4 | 82.8 / 72.4 | 89.2 / 77.8 | 81.2 / 62.9 |
| Cartoon | 82.4 / 74.3 | 92.9 / 81.5 | 98.7 / 70.6 | 87.4 / 74.5 |

Six of 8,419 frames exceeded 16.67 ms. No corridor or backdrop
violations were reported. Short rendering samples cannot establish
full-round performance, launch monitor latency or seasonal performance.
The pilot uses M_RidgeStoryTurf and M_RidgeStoryPond generated locally
by build_content.py. No Unreal packages are tracked.

## Seasonal rollout · 2026-12-31

The owner selected the current study as a development baseline for 252
holes in summer and autumn. Block and cartoon have a separate later pass.

Seasonal branch `codex/seasonal-courses-252` passes the game build, physics,
HQ, fantasy golf, Ridge landscape and studio tests and all 504 seasonal
packet checks. The 28 native 1080p tee views of hole 1 on all 14 courses have
matching seasonal cameras, zero reported corridor or backdrop infringements
and no capture material failures after fixes. 26 focused 1.3-second samples
span 26.0–54.3 FPS, median 36.3. The final Robot Golf pair lacked focus.
Ridge measured 31.6/32.1 FPS in this batch. The older 40.87 sample below
is from the earlier R study. Those historical samples predate integration and the resolution changes.
The 504 data checks do not imply that 504 scenes have been rendered.
After the first review, forward tee markers were restored for Cliff Coast
and Block Kingdom and three rough tones changed. The new capture option
uses the actual tee height and visual ball sizing. All 28 retested views
had matching cameras and no flagged play corridor or backdrop incursions.
Two reviews of the same Ridge pair gave 9.2 and 8.8. Corrected Block Valley
and Block Kingdom seasonal frames scored 8.3 and 8.4. Space Hop (7.0) needs
better fairway contrast. These are first-hole stills only. No approval for
the separate Block or Cartoon style rollout.
Local generated material M_SeasonalTurf01 is required for scanned turf.
Existing course defaults stay in place. Season selection now also works on
Giant Garden and the two block courses. Course maintenance fixes cover
landform grades crossing the carry, Ridge 10 mowing and dry bridge spans.

Final optimization removes duplicate ground cover work and parallelizes
the independent dry-map rows. Focused R tee 40.87 FPS, 37.11 low, versus
40.08 before. Median tee/fairway luminance changes below 0.05 percent.
This is a loading optimization. No sustained frame-rate gain claimed.

## Ridge Studio · R · ungraded bunker correction

The lip masks about 23% of the previously exposed bright sand pixels.
Shared surface and collision tests passed. Native 1080p average FPS
40.08 / 55.98 / 57.29 / 55.23 (tee, flight, green, rough). Q remains
the last independently scored build. Neither target has passed. Next
priority is a different rendering path for static scenery and shadows
with a matched moving-camera test. Keep the 16.67 ms frame budget.

## Ridge Studio · Q · experimental branch only

Q paired tee review 7.65 vs 7.37 for frozen G. Delta 0.28 is inconclusive,
vegetation tied at 6.5. No other view graded. Four focused 5 s samples
at native 1080p measured FPS (1% low) tee 40.00 (37.43), flight 56.51
(47.64), green 57.83 (54.10), rough 55.53 (51.24). No acceptance.
M control cost ~25 ms per frame. Even disabling sun shadows left 18.85 ms.
Separate the rendering budget from the next visual review. Stop adding
twigs. P added 1624 Norway spruce sprays without resolving the silhouette.
Q instead changes the actual species on the crest, raises its landform and
retains matched collision. No deployment, no other holes changed.

## Ridge Studio · M · further study needed

In a matched tee comparison, M 7.43 vs G 7.10. Depth 7.9, light 7.3,
vegetation 6.3, water 7.2, turf 7.4, gameplay 8.5. Other views ungraded.
Focused five-second FPS (1% low) on the M4 Pro at native 1920×1080
tee 39.93 (36.85), flight 55.78 (51.30), green 57.59 (43.26), rough
56.05 (45.65). 4560 tall checks, zero corridor violations. Build, physics,
252-hole HQ, peninsula and 5 shutdown tests passed. No approval.
The first pine load timed out and recorded SIGSEGV at shutdown. Mac
capture now waits for engine quit. M2 rejected for missing Nanite usage,
corrected on a local material copy for M3. See REFERENCE_HOLE.md.

## Earlier Ridge Studio · 4957acc control

Independent tee score 7.58 vs paired baseline 6.67, vegetation 6.5,
depth 8.0, gameplay clarity 8.5. Requested gpt-6.3-astra xhigh via Codex,
returned model ID unavailable. Six reviews. Rejected two subsequent skyline
experiments (tie, then artifacts). First G run 39.83 FPS. Rebuilt G after
discarding both experiments. Native 1080p focused repeat, FPS (1% low)

tee 39.73 (36.83), fly2 54.86 (50.31), green 56.17 (28.20), roughball 53.90 (48.98).

No corridor violations. Unreal build, web build, 252-hole HQ test, physics,
Ridge geometry and four capture shutdown tests passed. Capture interruption
now requests quit once before signal fallback. The earlier crash coincided
with a manual termination. Its exact cause remains unconfirmed.
No wider rollout. Next test asset-level canopy coverage and cost.

## Ridge Studio · yellow tee, summer only · experimental branch

New shared contours, two playable traps, trees and terrain shadows.
A scored 6.08 against 6.50 (bad mountain edge). B exposed faceted proxy
shadows. C uses real nearby leaf shadows and scored 7.08 against 6.33,
vegetation 6.0. Native 1080p C ran at 39.99 FPS over 200 focused frames.
Neither visual nor runtime target met. No change to main or minigames.

## Overnight verification · 86a3eb3 · no new designs or ratings

Four blocks (22:43, 01:10, 03:40 and 06:20 CET), rotating order BHCS,
HCSB, CSBH, SBHC. Every launch used the same game packet, camera and ball,
18 seconds of warmup, five focused seconds, 1920×1080 at 100%. All sixteen
audits had zero corridor violations. Medians over four runs per row.

| Case | FPS | 1% low FPS | GPU ms | Landing luma |
| --- | ---: | ---: | ---: | ---: |
| B original | 36.19 | 34.45 | 27.46 | 140.55 |
| H high | 27.77 | 26.34 | 35.47 | 146.48 |
| C high without new trees/fog | 27.80 | 26.53 | 35.70 | 139.62 |
| S side | 27.73 | 26.34 | 35.89 | 87.61 |

Display luma is median Rec.709-weighted sRGB codes, x680–1100 y350–490,
endpoints excluded on the right and bottom. S retains only 60% of H there.
GPU column is median of per-run median GPU timings. Most of the 23.3%
FPS loss is present before adding foliage and fog. These runs cannot split
Lumen cost from the native shadow cost. Do that before optimizing vegetation.

Run scripts/hq/ridge_lab/relief.py on the frozen packet. In a narrower
central region (740–980, 344–442), 0/2640 projected terrain samples are
occluded by terrain within 80 m at either angle. At 48° the middle 80%
of N dot L spans only 0.675–0.767. The long grade lacks overlapping forms.
Proposed separate future test: two offset shoulders 0.6–1.2 m tall and
15–25 m wide, fixed light, camera and trees, verify ground contact. No
additional overnight design attempt. No production changes. Physics, HQ
(252 holes), editor and web builds passed. Non-reference capture rejected.


## Final game experiment · branch only, 22:43 CET

Second and last design. No surface or grass edits. StandNear native shadow
components 18, ground casting on, no hidden crown substitutes. Added 55
native-scale maples and seedlings with a minimum recorded 14.01 m window
clearance. Original water, shoreline and game packet. Fog starts at 96 m.
Runtime audit reports zero corridor violations across 4,514 tall checks,
not a substitute for tracking every additional visual-only instance.

Fixed-prompt review 2 via Codex, same requested model and seven positions.
BASE 6.85, HIGH 7.40 (+0.55), SIDE 7.35 (+0.50). BASE varied 0.60 between
reviews despite identical bytes. Compare within each pair only. HIGH gained
0.80 depth and 1.20 light/contact. SIDE lost 1.10 clarity. Initial focused
measurements at 1080p were 26.75 and 26.71 FPS vs 35.17 in the old run.
Keep HIGH opt-in for evaluation only. No rollout, no further design attempts.
The remaining issue is the continuous central slope. Next study should
test two overlapping shoulders before spending more on foliage density.

## Isolated ceiling study · codex/ridge-night-1230 only

30 Dec 22:36 CET. Standalone editor-only preview Tee02, no game world,
one continuous shadow-casting terrain surface (686,334 triangles), 4,519
placed meshes plus water and a static ball. The first 36-tile prototype had
visible dark seams from internal edges and is excluded. No content in Git.
Fixed 1920×1080 camera and exposure. 48° at 15.4 and 23° at 18, same azimuth.
With software Lumen and virtual shadow maps the two focused five-second
samples were 26.31 and 25.36 FPS. Reference game c6853da was 35.17 FPS.
These are different workloads. Mountain_01 control with the same rig and
pose ran at 58.30 and 57.49 FPS. Its own sky disc stays fixed. Desktop
Metal rendered despite mobile landscape material errors. Review 1 requested gpt-6.3-astra via Codex, model ID not returned.
BASE 7.45, HIGH 7.67 (+0.22), SIDE 7.25 (−0.20). Below +0.70.
High recovered 0.90 each on depth and light, lost 0.40 each on vegetation
and shore. Low lost 2.20 clarity. At x740–980 y344–442, median display
luma changed from 143.5 to 129.8 to 72.0. Disabling diffuse GI under
low sun took it to 74.9. Lighting geometry dominates this loss on this Mac.
Stop turf and material changes. One combined experiment remains, keeping
the original bank and testing native shadows with more depth layers.
HQ bridge, 252 holes, web and editor builds passed.
No visual approval, deployment or merge. See scripts/hq/ridge_lab.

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

`main` is the game the owner plays. The five branches below are pushed and unmerged. **No major area has reached 9/10 in independent review.** Work on them stopped for the handover, not because they were finished.

## Autumn Ridge 1 · summer realism study

Summer rough relief and fixed meadow each blocked after six trials.
The strongest paired rough gain came in fixed 6 (7.2 vs 6.5).
Overall 6.75 vs 6.60 with a flyover regression. Focused gameplay
missed 159/5914 frames. Keep the existing summer sod. Six bunker and rear slope trials blocked.
The sixth scored 6.2 overall and missed 206/5895 live frames.
The new paired review tool separates camera changes with --views.
Canopy transmittance and visible crown inserts blocked after six
paired trials. Restored control. First-hit pond reflection gained
0.03 overall but failed the reflection span and frame tests.
Optional terrain chunks tied 6.25, green 59.58 FPS against 57.93
and 59.05 controls. Live 55/6121 frames late. Default unchanged.
Six woodland grouping and species trials blocked. Colour artefacts
reduced but no paired improvement. Final birch variant timed out
twice. Restored original trees. Optional crown light won both orders
(6.30 vs 6.20, 6.58 vs 6.50), but live 68/6127 frames late
and 1% low 58.49 FPS. No default changes.
Crown treatment blocked after six trials. Grove projection gained
0.12 in the final pair but merged too much shadow. Retain the first
opt-in treatment. Spruce geometry blocked after six trials. Fir
and mixed groves gained 0.1 but lost branch separation. Custom
Nanite prototype lost 0.3 in flyover. Restored original trees.
Curved rough under study. First pair +0.5 in rough, dark repeated
bases remain. No rollout.
No visual acceptance.
See REFERENCE_HOLE.md for the evidence.

Summer bank planting blocked after six trials. Trial 6 improved flyover
from 6.25 to 6.50 but obscured the rough ball (3.00). Keep the original
bank. See REFERENCE_HOLE.md for the paired reviews and diagnostic.

Unmerged. Three focused live runs of 409db53 with five-second collection
intervals recorded 873 late frames out of 17493. Maximum collection
6.974 ms. No stable 60 FPS. Shape-based tree selection improved tee
and regressed flyover in a paired review. Replacement beeches and added
ambient light regressed and were dropped. See REFERENCE_HOLE.md.
No rollout or change to children's games.

## Autumn Ridge 1 · light trials blocked, summer experiment isolated

After six lighting and woodland trials L6 scored 6.40 vs L2 at 6.30,
rough 5.80. All 1,532 live collision positions match tree roots and
the model widths now track the physics radii. Individual branches
are still approximations. The 60 FPS gate remains open. See
REFERENCE_HOLE.md. New summer experiments require hqSummerStudy=1
and realistic summer on this single hole. Keep children's games and
the existing stylized modes separate. No rollout.

## Blocked after six cut and planting trials · Autumn Ridge 1, golf only

The cut and planting experiments are isolated on codex/autumn-cut.
C1–C6 have no visual pass. C6 scored 6.00 vs C5 at 5.95.
The next investigation concerns visibility of physical tree obstacles.
 C4 tied C3 at 6.20 in paired review
against the new Pureplay references. Continuous replay exposed a
minute hitch between shots. See REFERENCE_HOLE.md. Keep the existing
styles and children's games unchanged while developing realistic
summer and autumn. No rollout pending visual, functional and FPS gates.

## BLOCKED after six surface trials — Autumn Ridge 1, 2026-12-30

On codex/autumn-surface, retain S4 ad52b7b as the comparison build.
Final S6 ef4ea64 tied it at 6.7/10 with a minor bunker-edge regression
in flight. Lowest category 5.6, ball readability 9.0. No rollout.
The independent comparison used four reference images and four matched
Unreal views per build. Requested gpt-6.3-astra xhigh, no fallback.
The CLI did not confirm the responding model. See REFERENCE_HOLE.md
for the trial log, technical diagnosis, timing profile and decision point.
Local evidence is under ~/swingworld-handover/reviews/surface/ef4ea64/.
The next design decision concerns a custom bunker cross-section, with
playable height validation, before any work on other holes.

## BLOCKED after six attempts — Autumn Ridge 1, 2026-12-30

Owner requested a single hole first. Autumn Ridge 1, Höst, was evaluated
on codex/autumn-reference. Preserve the earlier six-attempt blocks for golf,
kids and gate. See REFERENCE_HOLE.md for causes and the capture procedure.
The other courses and integration work remain on hold. No visual acceptance.

- 18dacbe addresses the Mac startup deadlock observed in a native thread sample.
  The panel now starts repeatedly. A WebKit snapshot error can still occur at
  startup. Verify actual composited frames, not just Unreal screenshots.
- 8e47f20 records wall-frame samples. 43bef6d can replay an actual game
  packet. With the adult yellow tee, the standalone and running-game height,
  tree and apron buffers matched byte-for-byte, but 100037 bytes of surface A
  and 445741 of B differed. The earlier capture runs are diagnostics only.
- 8cbd47c fixed 11 default-material warnings from reeds, rocks and peaks.
  Diagnostic Astra comparison 6.5 vs 6.6, rough regressed.
- 515f766 restored tall tufts and rebuilt the blade mesh. Rough improved by
  0.5 in the paired comparison. Overall 6.31 vs 6.56 with TAA and coarser
  Nanite/shadow settings. Reject that preset. Actual orange tee, flyover,
  shot on M4 Pro with HUD 38.13 / 36.74 / 38.29 FPS.
- 777dc93 tests a separate material, grade-aware route, real reeds and heather,
  and a front-lit 60-degree sun. Runtime confirmed M_Parkland. Full 1080p,
  TSR history at 100%, 12 cloud samples, uncapped. Yellow tee packet, fixed
  cameras 39.20 / 37.89 / 44.30 / 35.64 FPS (tee, flyover, rough, green).
  Not at 60. Mac figures do not qualify the Windows target.

- 777dc93 paired review using actual game packets 6.5 vs 6.3, lowest
  category 4.1. In the native game the adult tee / flyover / shot reached
  40.70 / 39.63 / 42.19 FPS, with 1% lows of 38.49 / 35.52 / 36.90.
  Both early native runs used the default renderer. The native launcher
  passed --exec rather than -ExecCmds, which Unreal treated as a filename.
  Only the fixed views used the experimental settings.
  Triggered a second structural investigation. The independent reviewer
  prioritised asymmetric crown and branch masses, a middle storey and
  dimensional bank vegetation. Claude identified the shared skinned tree
  representations as a potential cost. Measure the actual savings before
  replacing the existing trees. Keep ball physics unchanged.

### Final three trials

Paired independent comparisons against the four owner references. Requested
gpt-6.3-astra xhigh with no fallback. The subscription CLI does not attest
which model served a request. Scores for the same frames vary between reviews.
Read the paired changes, not cross-review hundredths.

| Commit | Change | Tee / flyover / rough / green | Candidate vs prior | Lowest category |
| --- | --- | --- | --- | --- |
| 5bada1c | Coppices, 3D fescue, sand contour | 7.0 / 6.9 / 6.1 / 6.8 | 6.70 vs 6.65 | 4.3 |
| 3d49bbf | Mature species and close infill | 6.64 / 6.83 / 6.50 / 6.66 | 6.66 vs 6.76 | 5.0 |
| 2a5647f | Restore R4 species, add bank colonies and profiled lip | 6.7 / 6.6 / 6.8 / 6.1 | 6.55 vs 6.75 | 5.1 |

Use R4 as the best visual comparison point. Neither successor won its paired
comparison. R6 regressed at the bunker in particular. Preserve the captures
and audit evidence in ~/swingworld-handover/reviews/reference by commit.
Do not merge the trial head or apply it to other holes. The tree plan,
tree collisions, sightlines and HQ checks passed, as did web and Unreal
builds. The separate runtime audit still flagged 13 placements. See
REFERENCE_HOLE.md for the diagnosis. No test threshold was reduced. The
capture tool's hole-shown timeout was restored from a temporary 120 s to
the original 60 s. R5 required separate cache preparation.

The screen was locked for R4–6. All 899 R6 samples lacked focus and are
ineligible. No live HUD, landing, putting or sustained 60 FPS sign-off.
A new milestone needs shared terrain geometry and a focused GPU profile
before further visual trials. No new hole has been started.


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
B-06, B-07, B-09 and B-11 pass locally (test:players, ballDynamics, five consecutive clickCap runs, i18n). Block Valley 6 blue tee. Gate was 5 m ahead (previous failure printed negative distance behind). R1 and R2 placed it 108 m ahead, crowding the aiming line. R3 puts it 41 m behind. Matched browser frames scored 5.5 vs 8.0 with no new structural obstruction (reviews/gate). Under 9, visual approval pending. B-14 partial. Both horse modes passed five times idle and five times with Unreal, full active suite 4/5. See TESTING.md.
Earlier hole 1 scores: Block Kingdom 7.5, Block Valley 7.1, Dino Safari 6.7, Autumn Ridge Sommar 6.6 / Block 6.3 / Tecknat 6.1, Giant Garden 6.4, Pirate Island 6.2, Old Heath 6.1, Magic Golf 5.9, Candy Land 5.8, Cliff Coast 5.6, Horse 5.4, Robot 5.3, Zombie 5.1, Space Hop 5.0.

## Unmerged branches (all partially implemented)
### swi-163-golf, ec91517, `~/swi163/wt`
**B-02 blocked on codex/integrate-golf after six attempts.** No approval or merge.
Best paired candidate f02c145 scored 7.8 vs main 7.3 on four views and 6.7 against references.
2f4e794 scored 7.5 vs 6.6 paired and 6.8 against references (tied with R1). The ball is visible
in the rough, but shoreline planting, path grade and terrain banding still regress. Autumn Ridge
samples were 48–54 fps. Web and Unreal builds, 252 HQ holes and 56,830 tree checks passed.
See local attempts/golf.md and reviews/golf/{f02c145,2f4e794}. Needs a new terrain and vegetation
approach before reopening. HUD work can be tested independently. Original handover follows.

Best blind score 7.1 (GSPro reference 9.0 in the same review); a later version got 6.2 and was rejected. The current version (v12) is unscored.
Done: calibrated autumn rough, tufts take ground colour, denser tufts to 80 m, cart path moved out on Autumn Ridge.
Left: magenta bush on the tee (source unknown), orange/green bands on the left slope, jagged tree edges, too much blue in tee and fly2 ground, frame rate 37-43 fps against a 60 fps goal, shorelines, bunker lips, then all 14 courses and 4 styles. Also: a bank on Pirate Island 5 near (24.3, -361.8), and mowing stripes too dark on Magic Golf.
Capture: `node --experimental-strip-types scripts/hq/_cap_s1_tmp.mjs --out=DIR --width=1600 --height=900 --jobs='autumn-ridge:1:host:tee,fly2,roughball,green'`. That script is untracked and only in this worktree.

### swi-164-golf-hud, 84e81b9, `~/swi164/wt`
**B-03 paused at attempt 4 on codex/integrate-hud, 007f2fe.** Owner prioritised a reference hole.
Started from 7c36437, excluding 84e81b9. Reproduced 78 failures before and after integrating main.
855 flights passed after repairs, plus a separate 16:10 sweep. Magic Golf 7 web showed 338 m,
flag only in flight, then 338 m. Two Unreal films scored 8.7/8.4 (8.6 overall). Web flyover 7.7,
adult HUD 7.9 and kids 8.5. Default adult data now measures three full rows. The text overflow
probe still flags primary values, so recheck glyph bounds. Eight holes rely on near-object hiding.
No visual approval. See local attempts/flyover.md. Original handover follows.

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
Garden 8.1-8.6, Train 8.8, Boss Battle 8.3, Bullseye 7.8 before its new stage. Robot 7.3/7.1/7.9 and Crystal 7.4/7.0/8.0 (start/aim/hit). R19 integrated with 54164e8 in 933365c on codex/integrate-kids. Build, gardenAdventure, crystalFront, allGamesClick (one run) and kidsPlayable passed, including profile restoration. Independent start/aim/hit scores: Robot 7.5/7.7/8.1, Crystal 7.3/7.5/8.0, Garden 7.7/7.6/8.3. Merge blocked by weaker lighting and materials, plus terrain and vegetation in Garden and Crystal. Evidence: handover reviews/kids/933365c.
B-01 blocked after six attempts. Best mean over nine frames was R3 (a1b865c).
Robot 7.8/7.9/8.4, Crystal 7.5/7.6/8.2, Garden 7.8/7.5/8.3.
After a separate Astra gap review and Claude diagnosis, R4–R6 switched to rendered
backdrops. R6 (4842158) Robot 7.6/7.9/8.1, Crystal 7.2/7.5/7.8,
Garden 7.2/7.5/8.0. Crystal lost foreground consistency and Garden lost lighting,
surface and foliage quality. Build and kidsPlayable passed, including hits, misses,
saved Garden round and profile restoration (zero static matrix differences).
Evidence in the local handover attempts/kids.md and reviews/kids/ by commit.
Do not merge. No visual acceptance.
Capture, from `~/swi167/look` with that worktree's Vite on 5267: `MODE=robotfaltet PREFIX=name node r17cap.mjs`

All branches are 51-104 commits behind `main`. Two git stashes exist: `cf-backdrop-wip` and `forceMap capture helper`. Keep them until someone has looked at them.

When merging clicks and kids work in `CrystalFrontMode`, `GardenAdventureMode`, `TrainMode` and `Swarm`: keep the kids `clickTarget` with `groundY(x, z)` and no `BALL_UP`, plus main's `scene` argument. The `voxel.moved` code from commit 0780271 must survive.

## Open questions for the owner
- Should Garden Adventure and Zombie Garden also use the cartoon zombies? They keep the current model for now.
- Are the free Fab assets downloaded?

### Summer study update

Sightline adjustments, proxy shadows and woodland rearrangements have
each reached six trials. None accepted. The last retained blade layout
is f61ddcf (paired rough 6.4 vs 6.2). Keep further work on this hole,
with independent captures and continuous frame checks before rollout.

Two photographic summer sky trials rejected. Sky 2 had 8 late frames
in 6187 and scored 6.1 against 6.2 in the same review. Volumetric
clouds remain in place. Investigating the actual foliage material
parameters on Autumn Ridge 1. No rollout.

The canopy material and assembly shadow study is blocked after six
trials. Original shadows retained. The final tee scored 6.9, with
58.89 FPS in the fixed view. See REFERENCE_HOLE.md. Focus now on
the physical landscape of the same hole.

Reactive grass now loads before play on the summer study. Two measured
landings showed zero mesh waits after the change. Standard grass still
missed 173/5830 frame deadlines. Two approach grass experiments were
rejected. Keep working on this hole without rollout.

Rough blade and cover study blocked at six. Best initial rough gain
+0.5 in trial 1 did not survive a blind comparison. Trial 6 improved
measured coverage but regressed visually. Retain the original sod.
Next focus is landscape-scale vegetation on the reference hole.

Bank placement blocked at six. Trial 5 gained 0.15 overall but
missed 46 of 6110 focused frames. No approval. Keep the original.
The render report now counts late frames near grass rebuilds.

Continuous meadow study blocked after six. Best paired gain 0.025
overall. A nine-position diagnostic traverse still missed 17 of 745
frame deadlines. Preserve the control and the diagnostic cameras.

Landscape study blocked after six. The strongest comparison used
contour willows and 95 additional trees in three height bands. The
reviewer reported 7.0 against 6.8, with hedge repetition and 59.37
FPS at the green. Keep the study for comparisons only. Checking
indirect lighting in the actual renderer next.

Height-aware ambient occlusion tested on place5. Lost shadow detail,
6.5 vs 6.5 as reported. No stable 60 FPS. Both scheduling variants
rejected. render_report.mjs now includes consecutive misses and p99.

2026-12-30 · Autumn Ridge 1 · Penumbra blocked after six trials.
Last paired review 6.8 vs 6.7, green 59.53 FPS. No rollout.
Next test changes crown structure on the right bank under fixed lighting.

2026-12-30 · Autumn Ridge 1 · Woodland edge blocked 6/6. Best paired
tee gain +0.1, other views unchanged. No stable 60. No rollout.
Orthographic sun transmission study next. Capture preflight and Unreal
material fallback guards on codex/ridge-tee, nine related tests passed.

2026-12-30 · Autumn Ridge 1 · Summer rough study, not accepted.
Paired visual review 6.7 to 6.8 overall. Rough 5.4 to 5.8, ball
readability 9.1 in both. Green and tee still below 60 in the next
trial. See REFERENCE_HOLE.md for trace alignment and visibility
checks. Next test denser curved blades only in the local lie.

2026-12-30 · Autumn Ridge 1 · Root fork blocked after six. No rollout.
Close model reduced paired rough by 0.4. Tiered geometry recovered
some performance but failed stable 60. Restore control grass for a
separate test of sand deposition on the existing bank geometry.

2026-12-30 · Autumn Ridge 1 · Deposit and Pocket studies rejected.
Reference green 7.70 vs candidate 7.65. 252 HQ holes and synthetic
contact tests passed. No stable 60. See REFERENCE_HOLE.md for the
separate Metal timing anomaly and repeat. Next check horizon light.

2026-12-30 · Deposit blocked at six attempts. Best paired change
+0.02 overall with a ball regression. Original bunker restored.
See REFERENCE_HOLE.md for all six results. Local grass compression
under evaluation. Summer hole 1 remains below both gates.

2026-12-30 · Three whole-blade trials rejected. Tiered geometry lost
0.2 overall in paired review. Reverted to control grass. The capture
guard now verifies local mesh names and both tiers when requested.
An independent bank study is testing whether directional shading
can reveal the existing section without losing sunlit sand.

### Crown study J (optional, not accepted)

The owner authorized new strategies past six reviews. On 2026-12-31
rebuilt five local Nanite assemblies via unreal/Scripts/build_ridge_crowns.py.
Use --ridge-crowns in addition to the G profile. The editor changed 9312
interior shoots without moving any attachment points. Local packages only.
J vs G was 6.83 vs 6.83 in a fresh paired tee review. No visual improvement.
Native FPS tee/fly/green/rough 39.67/55.31/56.41/53.94, focused, no corridor
violations. Keep G as control. Change method instead of increasing density.
## Asset inventory in progress

Run `node scripts/audit-assets.mjs` to check the file list against `docs/asset-register.json`. The initial scan found 745 public files, 37 Unreal content roots in string literals and the ProTee connector. A negative check with an extra WebP failed as expected. The `--release` check currently fails with 742 entries missing source, licence or evidence. The inventory includes metadata files. Unreal roots still need mapping to specific packs and account evidence. The SDK notice identifies the DLL source. Written redistribution permission, map rights review and visible elevation credit remain outstanding.

## 2027-01-02 – player assistance, Story resume and Bomb contact

Robot Field uses the shared player editor. The old global switch test was stale because the owner removed that control. kidsPlayableTest now changes the player's level mid-game and checks the scene survives. Flow checks active player and shot owner separately. Story selects the first incomplete quest across the first six quests. A Chrome fixture at 3/3 and 970 XP opened stage index 3, cancelled restart, then confirmed restart into the intro with zero XP. Bomb hides the consumed ball in Three and sends zero radius to HQ until reset.

Local build, flow, clickShot, kidsPlayable and five Story/Blockkaos checks passed. Native rendering, visual scores, sustained frame times and later Story saves remain unverified. HqVoxelCollapse uses the connected blast timeline only with nonempty Keep boxes, currently supplied by bomb-01-cabin alone. Other structures still need rigid sections.

## 2027-01-02 – connected Bomb sections

For structures using the generic column fall, face-connected cells now use the existing rigid slab simulation until first contact. The charge burst, fixed base and bespoke cabin timeline remain separate. Settling travels at most two neighbouring cells instead of forty. server/blastPanelsTest.cpp passed on Mac and covers gaps, corners, exclusions, bounded groups and wall coverage. The actual HqVoxelCollapse.cpp compiled with the existing UE 5.9 response file to a separate object outside the project. bombLodgeCollapseTest also passed. This is not a linked editor build or a visual or frame-time acceptance. The running editor was left untouched.

## 2027-01-02 – grooming strokes and Robot Field regression

Horse Day now uses overlapping strokes along the coat, lifts on return, and keeps cleaned patches clean. Shot direction controls tilt. The hoof pick grip angles away from the contact point. A 1920×1080 browser run passed through all four actions into the orchard. The intermediate care review requested Astra via Codex CLI (returned model unavailable), 8.2 versus 8.3 previously. After feedback the brush bristles were tucked in and the tool contact adjusted. No visual acceptance. Bridle fit and additional hooves remain open.

Robot Field has an end-to-end regression for the vortex station. The forced browser shot at 44 m hit 92 in flight, then 1,185 on detonation, with 1,277 retained at the next station. Local build, flow and clickShot including all ten bowling lanes passed.

## 2027-01-02 – Robot Field highlights

Three in-engine bonus films (Bomb, Vortex, TNT), stabilised 1280×720 captures at 60 fps, 144 frames each, no audio track. Captured from the Swingworld robot scene with scripted camera orbits, additional sprites and a staged 44 m impact. The player's actual impact and score come first. Eligible rolls are 15% for a bomb hitting at least 180, 50% for a vortex hitting 650 and 50% for TNT hitting 3,000. No ordinary-shot clips. Skip five stations after playback starts. Preload only special shots, respect reduced motion, remove before aiming and continue even on decoder failure.

Chrome forced all three cuts. Hits were 291, 1,277 and 7,101. Each time the next station was ready with no video in the DOM. Build, flow, clickShot and asset inventory passed. The clickShot harness bypasses the TrainMode constructor and now initializes the highlight controller and fuse duration explicitly. The register also includes 659 pre-existing public paths and three Unreal references missed by the old inventory. No licence inferred. Release audit remains blocked on 1,407 entries awaiting evidence. The clips' frame rate is not a game performance measurement.

Two CLI reviews requested Astra. Returned model not independently confirmed. Bomb 8.8 in both, kept the raised camera. Vortex 8.8 to 9.3 after spreading the swarm. TNT 9.3 to 8.5, retained the earlier tested TNT film. Both sets played through in Chrome. No overall visual acceptance.

### 2027-01-02 · Steadier aim and indexed figures
- Crystal Front holds its automatic aim inside a 2.6 m deadband and smoothly follows larger pack movements. Manual aim and trajectory are unchanged. The regression checks both small movement and a 22 m relocation.
- Shared figure welding preserves indexed vertices. Mixed indexed and flat parts are checked against the exact expanded positions, normals and UVs.
- On this Mac with forced SwiftShader, the five-shot Crystal Front sequence previously exceeded 180 s. With both changes it took 57.1 s including navigation, with five hits. A deliberate miss also registered between five hits. These are browser test timings, not FPS. Build, flow, click shots and Crystal Front simulation passed. No visual approval claimed.

### 2027-01-02 · Garden Adventure software rendering
- Software rendering uses one quarter of the seeded grass instances and 80 instead of 320 triangles per dry-stone wall stone. Hardware rendering is unchanged. The new regression checks that non-grass counts and full-detail restoration are preserved.
- Forced SwiftShader on Mac, 1920 × 1080 viewport, built web game. Five hits including navigation took 41.48 s versus 41.42 s with indexed figures alone. Geometry cost fell but there was no measurable reduction in overall test duration. The saved round at stop 60 also scored five hits. No timeout or hit requirement changed.
- Garden levels, Adventure, War and Crystal Front simulations passed locally. The garden suite now runs the Crystal Front simulation before the shared browser test. The previous GitHub run on a0714eb timed out in Adventure and Crystal Front. Recheck on Linux before claiming a CI fix.

### 2027-01-02 · Horse Day equipment and continuous play
- Pivoted Sol's hoof pick around its working tip. A regression checks first contact within 1 cm of the dirt. Short brush tufts now share a single instanced draw. The cheek strap and fittings use common attachment points in care and riding.
- Two four-view reviews requested via the Astra CLI gave 8.2/10 overall. The second hoof view improved from 8 to 8.5. Kept the earlier saddle after testing a narrower curved pad. Brush contact and forelock clearance still need work. These are candidate reviews, not approval of the final combination.
- Build, flow and click tests passed, including obstacle bowling across ten layouts, the open lane after two misses and neighbouring lanes. In Chrome at 1920 × 1080 Horse Day went through all six activities back to the start. Care averaged 60 FPS over 549 frames. One frame took 33.3 ms entering the wash. Do not mark the transition target complete.
- A second run reproduced the same 33.3 ms interval at 0.40 s into the wash transition. No other interval exceeded 17 ms in either run.

### 2027-01-02 · Horse Day wash transition
- Simply deferring the stable draw moved the 33.3 ms interval one frame later. Removed that experiment. The paddock now continues drawing for the 0.36 s fade-out. The stationary wash reuses its preloaded shadow map until the first simulation update. A manual switch to grooming invalidates the reuse.
- Four targeted paddock-to-wash checks and one final full day in Chrome at 1920 × 1080 had no interval over 17 ms. The full loop recorded 2,903 requestAnimationFrame intervals, worst 16.8 ms. This is a local measurement, not a guarantee on other devices.
- CI on 124daa3 passed aim/click and asset checks. Crystal Front five shots took 75.4 s. Garden Adventure still exceeded 60 s on Linux. Log per-shot readiness for all three games to locate the delay without changing any timeout.

## Garden Adventure — journey and impact feedback (2027-01-02)

Both assist profiles share level, local stop and wave indicators. A direct hit
shows the zombie count and completed wave. Reduced puff opacity and glow
keep airborne characters visible. Aiming uses the current camera matrix.
Removed a redundant stadium environment bake. Software WebGL uses smaller
terrain arrays and hemisphere fill, while GPU rendering retains full textures.
The earlier main run 53291352037 timed out on five aimed shots. Local Metal
passed the production browser suite (30.15 s for those five) before the final
impact polish. Local SwiftShader probe took about 37 s versus 41 s initially.
Linux CI still needs verification with the unchanged 60 s limit.
Build, flow, click and 98-stop journey tests passed. Codex visual review
(Astra requested) scored 8.8 overall and 9 for shot clarity before the final
wave label. Checked the first hit and next stop again live. No FPS sign-off.

## Horse Day — end of the race (2027-01-02)

Reproduced a snap from z=-117 back to 0 under the final fade. A regression
test now checks Sol, the finish camera and the closed shot gate. Keep the
finish pose, show the actual place once and carry it into the new day.
Standalone races still reset for another lap. Added face fill, wider framing
and split the same 36 victory sparks on both sides of Sol.
Build, flow and click tests passed. Chrome Metal 1920x1080 sampled 468
animation frame intervals at 60 Hz including 112 during the handoff,
maximum 16.8 ms. These are browser callbacks, not distinct GPU draws.
Three Codex reviews requesting Astra, served model unverified. Finish /
fade / paddock went 6.2/4.8/7.1 then 6.6/7.3/7.6 then 6.4/5.8/7.1.
Functional fix only, no visual approval. Next change the presentation
itself to keep the race visible longer and separate the winner from the pack.

## Horse Day — visible finishing order

The old run-out stopped three horses at exactly the same spot. Give each
finisher a stopping point by crossing order after the line, with no change to
scoring or approach. Frame Sol on wins and carry the placing rosette into
the next paddock. Flow covers both first and fourth, plus standalone racing.
Build, flow (including obstacle bowling) and click tests passed.
Fourth requested Codex/Astra review on actual frames (model unverified)
gave 7.8 finish, 7.3 transition, 7.6 paddock. Still below 9. Remaining issues
include paddock aim visibility and competing HUD. Chrome Metal 1080p had
469 callback intervals up to 16.8 ms in a run without capture. During a
separate screenshot run two intervals reached 33.3 and 233.4 ms. Both
runs held 60 Hz across 112 transition intervals. No general FPS sign-off.

## Garden Adventure — CPU path

Kept full graphics on hardware. On software WebGL, use two visible stops,
simpler crowd sculptures cached per detail, nearby mesh trees, vertex-tinted
ground and clip the track beyond the fog. Both profiles passed 98 stops in
Node. Built SwiftShader five-shot run passed in 35.1 s vs 36.1 s before.
First ready draw fell from about 953k triangles to 455k. Linux timeout is
not verified fixed. A separate Crystal Front SwiftShader run hit four then
timed out waiting for a fifth stationary aim. Investigate moving targets.

## Sky Islands — standalone 18-hole routing, par 72

Golf now offers Sky Islands separately from Magical Adventure Golf. The previous
Wind Gate direct link still works. Course selection, tee previews, route labels,
HQ packets, terrain, tree placement and cliff rendering use per-hole layouts.
The initial routing review (Codex requested Astra, identity unconfirmed) rated
variation 5/10 and balance 7/10. Revised holes 6, 9, 11, 12, 14, 17 and 18,
including long plateaus and two split chains. The new routing has no review
score yet. Loading artwork and stills are route illustrations.
Build, flow, menu, 1080 tee preview combinations and windGateTest passed,
including 18 HQ packets, 90 tee placements and 36 targets. Unreal is already
running. Native rebuild, gameplay captures, FPS and visual approval pending.

## Robot Field — rainbow sweep

5% of stations. A seven-colour funnel follows the shot heading and clears
a 32 m strip. Robots launch sideways once each. No bonus movie for this
effect. Build, flow, menu, click shots and a forced local Chrome shot
passed. No native FPS or visual approval claim.

## Sky Islands — second routing review and larger islands

The second assessment of the overview rated variation 7/10 and balance
7/10 (Codex requested Astra, identity unconfirmed). After that review,
changed approach angles on 6 and 14, broadened the joint landing on 12,
added an S bend on 13 and a shorter route to the final green on 18.
The authored route totals 6,289 m. Both forks and continuous 150 m
plateau spans pass automated checks. Build and 1,080 tee previews pass.
Latest changes await playtesting and review.

## Horse Day handoff and playable checks

A short six-stage indicator announces the next activity, with reduced-motion
support. A local Chrome run went from paddock to wash automatically and
accepted the next shot. Its 70 sampled animation intervals peaked at 16.8 ms.
Build, flow, menu and obstacle bowling checks passed. Visual review pending.
Two Linux jobs failed at Chrome startup. Use the launched browser's own
debugging endpoint, log startup failures and await actual shot results.
No test deadlines or aim requirements changed. Local production-browser
suite passed, including five aimed hits each in Garden Adventure (30.6 s),
Robot Field (30.4 s) and Crystal Front (25.5 s), plus miss rounds.
Linux confirmation pending.

## Bowling — guarantee progress after missed shots

The open lane could repeat indefinitely. The last ball is now always free
of obstacles. Advance after four balls (five for twin ramps) even on an
uncleared rack. Count only earned pins and give no clearance stars then.
Show available stars and the last ball in play. Classic is unchanged.
Local build, flow and click tests passed, including all ten lanes played
with misses only, all ten at par, a spare and classic switching.

## Horse Day — diagonal trot in the orchard

Sol now trots at 4.2–5.5 m/s before slowing down at the apple. The
orchard uses a copy of the walk with hind legs advanced a quarter cycle.
Free play retains its own speed and gait. Flow tests sample all four hoof
heights and check both diagonal pairs. Local Chrome advanced from the
orchard to jumping with controls ready (70 transition intervals, max
16.8 ms in one run). This is not a sustained frame rate measurement.
Build, flow, horse walk and click tests passed. The Robot Field click
fixture now supplies both missing rainbow vectors and exercises the sweep.

## Horse Day — visible brush contact

A flared perimeter of bristles shares the existing instanced draw.
The brush now sweeps past each dirt patch before clearing it. The
return stroke stays off the coat. Verified the rim in a local Chrome
capture and the automatic transition to the orchard after bridling.
Build, flow and click tests passed. No new independent visual score.

## Garden Defence 3D — keep impact feedback clear of level progress

Reproduced the level bar covering shot feedback at 768 and 1024 px.
Checked a long Swedish message with the junior profile in Chrome at nine
widths from 360 to 1440 px. The level, progress and feedback now have
separate space in these views. Build and 99-level simulation passed,
including junior carry checks. Separate issue on Linux run 53300345237:
Garden Adventure timed out after three aimed shots. Aim regressions
and asset guard passed. No timeout or hit requirement changed.

## Garden Adventure — avoid submitting off-camera trees on software GL

Cull individual trees against the current camera once per rendered frame
using their transformed mesh bounds plus one metre for wind. Restricted
to the shadowless software path in Garden Adventure. Hardware rendering
and other forest users keep their current selection.

Local forced SwiftShader, 1920 × 1080 viewport. Four same-frame comparisons
(front, both sides, front again) returned identical RGBA pixels with and
without culling. Opening view dropped from 978,831 to 657,097 triangles.
One five-hit run each, excluding the initial load interval, had median
draw intervals of 198 vs 175.5 ms and p95 of 314 vs 275 ms. Total runtime
was essentially unchanged at 35.8 vs 36.0 s. This does not establish a
Linux timeout fix or 60 FPS. Build and 98-stop simulation passed.

## Horse Day — shaped saddle

Replaced three overlapping ovals with one continuous leather seat, a
narrower waist and raised pommel and cantle. Slimmed the knee rolls and
added a seam and stirrup leather fastener. The same saddle follows Sol
into riding activities. A ray test checks the seat profile and winding.
Local build, flow and click tests passed. Checked Chrome captures from
grooming through bridling and the handoff to the orchard. Forelock
clearance remains open. No new independent score or frame-rate claim.

## Robot Field — full-field black hole

TNT and black hole each have a 2.5% chance per shot, previously 1% and
4% respectively. Bomb, rainbow and ordinary shot probabilities are unchanged.
All remaining ranks now spiral inward, including those outside the old
26 m radius. The camera pulls back, then returns for the burst. Only
one wreck per 32 absorbed robots flies back out to keep the blast visible.
Chrome with junior assistance recorded 92 direct hits, 7,101 total at
the blast and the same total at the next tee. Local tests check the
probability boundaries, centre and edge shots at two step counts,
no duplicate points and the separate TNT wave. No new FPS claim.

## Obstacle bowling — golf practice

Launch monitor shots use a short chip's launch slope and estimated carry,
with long shots compressed to land before the rack. Side RPM or spin axis
curves the ball around rails and transfers lateral speed into the head pin.
The classic lane and calibrated mouse shots retain their previous launch.
Build, flow and click tests passed. Simulated chips cleared the ramp and
rail, low shots used the ramp, and opposite bends cleared both side gates
at 30, 60 and 120 simulation steps/s. Physical monitor testing pending.

### Horse Day and Garden War
Each of Sol's four hooves and both sides now get a separate shot before saddle and bridle.
Browser captures checked all six cleaning views. After the opening shot the horses keep
running while the next shot is available. Tests cover a finish without another shot,
wins and losses, and resetting for the next day. Build, flow and click tests passed.
Garden War now has rose borders, blossom trees, fountains and sandstone arches.
The 1440 px browser view and 25-level rules test were checked. No new FPS or visual score.
Story's first view still needs the G-04a redesign.

Horse Day follow-up. Long shift-click rolls previously held the horses in
place at the end of the boost. The pack and camera now keep travelling
without moving the landing target. The flow test checks a 60 m roll,
unassisted finish after a single shot, podium and automatic return to the
paddock. Local build, flow, menu and click tests passed.

### Solbyn opening, G-04a (partial)
The ten-second opening starts above the valley. Five raiders run out, the
gate drops, Ture points and the camera settles behind the ball. A single
world-space bell cue replaces the duplicate sight. No save or collision
change. The browser now uses detailed crowd meshes and applies voxel colour
once. Captured the actual opening in Chrome. Full blocks suite passed before
the final spacing and tint adjustments. Build and chapter replay passed
afterwards for both profiles, including skip by shot and timeout.
Native playback, frame pacing, independent grading, stronger cottage detail
and a more explicit rescue scene remain open. No Unreal launch while the
owner's editor was active. Himmelsöarna underside work recorded in ROADMAP.

### Himmelsöarna rock mesh (Summer and Autumn)
The two realistic seasons now share lower vertices across tiles, with
area-weighted normals and a recessed lower contour. The playable rim,
landing grid and stylized variants keep their coordinates. A standalone
Clang harness exercised the actual shelf header with vector/array stubs
on 100 synthetic outlines. Vertex count fell from 807870 to 165336
with equal triangle counts, valid indices and unit normals. The 18-hole
Wind Gate test passed. Native compilation, visual review and FPS remain
pending while the owner's Unreal session is open. The previous GitHub run
53307092543 timed out in Garden Adventure after four of five shots.

### Solbyn entrance and surface stability
Removed duplicate coplanar faces where fine trim meets larger village and
ground cells. Retained architectural soffits and rebuilt the gate around one
quest bell, framed lofts, amber lamps, flowering hedges and breakable trees.
Static entrance sweep (quad centres |x| <= 50, -91 <= z <= 10, y <= 45)
went from 10,466 overlapping same-facing pairs in 99,049 quads to zero in
105,944. Web captures cover the raid through tee handoff. Build and block
suite passed. Native motion, frame times and independent review remain open.

### Galopplopp stadium lap
Standalone and Horse Day now share a 224 m centre-line oval instead of a
112 m straight. Two bends, trackside banners, grandstands, live metres left,
continuous cruising after launch and a final 48 m sprint cue. Distance stays
in centre-line metres across lanes. Flow coverage includes both bends and
lap closure, winning, losing and finishing without a second shot. Build,
flow/menu and click-shot suites passed. Inspected five web views along the lap.

### Galopplopp boost camera
Replaced the catch-up camera and abrupt re-tee reset with a continuous
shoulder-to-chase arc relative to Sol. Kept the final broadcast cut.
A 40 m stride simulated at 60 steps/s previously jumped 3.86 m relative
to Sol at re-tee. Peak relative step across the new arc is 0.133 m.
Added a flow regression for the return to tee. Build, flow including
obstacle bowling, menu and click-shot checks passed. This is a camera
motion check, not a rendered frame rate measurement.

### Garden Adventure software draws and Solbyn geometry check
The last completed Linux failure on d76c40e timed out on the first garden
round. Preserved all shot checks and deadlines. On shadowless software GL
the garden now filters off-screen plants and stones by individual bounds,
retaining seeded order and colours. Tested a camera reversal, full-detail
restore and all 98 stops. A local forced SwiftShader run took 35.8 s for
five hits including navigation. The saved start, intentional miss, profile
swap and identical planted positions passed. Linux timing remains open.

The Blockkaos trilogy test now sweeps the generated village faces before
worker transfer and rejects overlapping coplanar faces at the entrance.
The trilogy test and build passed. Native motion still needs review.
Four paired draws had identical RGBA pixels. Triangle counts for front,
right and left views were 657095 to 579065, 417090 to 306080 and 455440
to 322730. No frame rate claim.

### Horse Day paddock to wash
The first outing now keeps Sol unsaddled until the actual grooming stage.
After the ball lands, the camera follows Sol into the handoff without
teleporting the pony, prompting another shot or advertising a free-play
lap. Reuse the paddock skeleton across days and place the hooves at the
actual ground height. Added stands to the floating practice rail.
Build, flow (including obstacle bowling), menu and click tests passed.
Two Chrome runs without screenshot capture recorded 70 intervals up to
16.8 ms and 69 up to 33.3 ms. One missed refresh at interval 23 entering
the wash remains open. Both runs unlocked the wash automatically.

## Horse Day — preload stable walkway before the first wash

Chrome traced 23.8 ms of a 29.4 ms draw to uploading arena-sand-pro.webp
after the initial scene warmup. Retry the upload for at most four further
loading frames. A missing image cannot block entry indefinitely. Flow now
checks that the late texture is uploaded once and never before it exists.
Build, flow and click tests passed. Three local Chrome paddock-to-wash
runs recorded 4.3–8.1 ms first wash render CPU time and a maximum 16.8 ms
frame interval across 210 samples. This only covers that transition.
Linux CI on 5d1d643 still timed out in Garden Adventure and Crystal Front.

## Garden Adventure — line up the next shot while travelling

Blend to the destination tee view during the final 0.65 s of each ride.
The camera now settles before input reopens. Travel, impact time, scoring
and the 60 s browser test limit are unchanged. The 98-stop test now checks
the camera position and look point on every arrival. It passed, as did
the build. Local Chrome at 1920 × 1080 hit five targets with five clicks.
Projected target drift after arrival measured zero pixels at all five stops.
This still needs a timed pass on the Linux software renderer.

## Crystal Front — reduce software geometry cost

On software WebGL use the figure kit's lower tessellation for units and
distant fern fronds. Full models keep a separate cache for hardware.
In the local SwiftShader opening view, measured triangle submissions
fell from 398,858 to 223,394. This measures geometry, not frame rate.
The build, flow, expedition and 15-wave tests passed. The cache regression
checks both detail levels retain the same parts and colours. Five aimed
shots in built Chrome with forced SwiftShader gave five hits in 57.2 s.
The CI limits and gameplay rules have not changed.

## Galopplopp — stride timing and finish

Both race entry points now stagger the horses' stride phases and change
cadence with actual progress. Hoofbeats and dust follow the animation and
the curved lanes. Horses at rest no longer gallop during another boost.
The solo finish uses the same face light and camera as Horse Day. Clear
the ball trail for the photo and reuse a single 96-slot confetti draw.

Build, flow, menu and click shots passed. Flow covers different phases,
slower cruising, reusing confetti and clearing the finish light at restart.
Two local 1920 × 1080 Chrome laps sampled 526 and 525 animation intervals,
maximum 16.8 ms in each, from first boost to finish. Both won on six
simulated shots. The solo race reset its grid and Horse Day returned to
the paddock with input unlocked. No screenshot capture during timing.
This does not certify performance on other devices or visual approval.
The previous local forced-software playability suite also finished OK.
Linux on 70a1170 timed out on Garden Adventure's miss round before the
arrival camera change. Awaiting CI on the later commits.

## Horse Day — stay with Sol from leg rinse to hoof care

Reuse the live wash view through the first hoof lift. The camera moves in
over 1.05 s with no opaque card. Later tools approach between actions and
the swing cue waits until input opens. Keep the four individual hoof shots
and one per flank. Replaced hovering brown ovals with mottled mud in the
coat shader. Each flank clears independently behind the brush.

Build, flow, menu, obstacle bowling and click shots passed. Local Chrome
played the wash and eight care actions through to the orchard. Inspected
the first lift, both flanks, saddle and bridle. Tack still hangs above or
ahead of Sol while waiting for the shot. Improve that staging next.
Two separate 1920 × 1080 runs without capture measured 108 and 111 frame
intervals at the rinse handoff, maximum 16.8 ms. Largest camera step
fell from 2.586 m under the old veil to 0.064 m in the continuous view.
Linux 691814d passed Crystal Front but the six-shot Garden Adventure miss
round still exceeded 60 s after the fifth shot. Keep that CI issue open.

## Horse Day — bring tack to Sol on a cart

Saddle and bridle wait on a rail and peg after the second flank. Lift
the saddle around Sol's neck, settle it behind the withers, then fasten
the girth. Move directly into the closer bridle view and follow the
animated head as the cart leaves. The same eight care shots still apply.

Build, flow, menu and click shots passed. Flow now checks the rail,
saddle clearance and stationary bridle. Inspected both ready views in
Chrome after playing from wash through all eight actions to the orchard.
Frame times during tack fitting and independent visual review remain open.

## Horse Day — walk from tack fitting into the orchard

On automatic arrival Sol now walks a curve into the tee view over 1.6 s.
The camera pulls back to normal aim, then the ball and shot cue appear.
Manual stage selection and solo play keep instant access. The existing
scene swap is still masked by the title. Flow checks the walking pose,
travel, closed input and exact final stance. Build, flow, menu, bowling
and click shots passed. Inspected Chrome frames during the approach.
At 1920 × 1080 without capture, bridle shot to ready sampled 296 frames,
max interval 16.8 ms locally. This adds 1.24 s to the previous transition.
Linux CI 010dfd1 timed out on the Garden Adventure miss round again.
Focus next on software rendering there without changing the test budget.

## Garden Adventure — lighter software rendering

On software WebGL use diffuse lighting on scanned garden trees, keep
their leaf maps and per-instance tint, and use fewer faces on landmark
rocks, hats and distant architecture. The hardware path stays at full
detail. Regression coverage checks the castle layout, clock position and
mesh reduction. No changes to shot logic, deadlines or player assistance.

Build, 98-stop journey, flow and menu passed. The focused local SwiftShader
browser run passed five aimed shots, saved stop 60, the six-shot miss
round and profile switching. A final reduction to the moss hat was then
covered by the build, journey, flow and a second opening-view probe.
At 720 × 405 software resolution the opening went from 579,065 to 543,739
triangles and the median of seven subsequent draw intervals from 133 to
117 ms. Still far from 60 FPS on CPU. Linux 72072b0 timed out on the first
five shots. Check the new Linux run before treating this as resolved.

## Horse Day — canter between fences

Steer along the tangent of a curved approach and carry the landing speed
into the next turn. Keep the four fence positions and shot rules. The
first flow run caught missing vertical lift during the change. Restored
the jump arc and reran build, flow, menu and click shots successfully.
Chrome 1920 × 1080 across four jumps saw peak horizontal body/travel
mismatch on moving landing frames fall from 55.47 to 2.93 degrees,
564 frame intervals with maximum 16.8 ms. Added a flow regression on
all three moving landings. Independent visual review remains open.

Blockkaos Story now opens with ten additional seconds above Solbyn. Forward map changes lift away from the previous landmark and descend to the next tee. Build, blocks suite and chapter playthrough passed. Chrome restart checked. Later skyline detail and transition frame times still need review.

Minigolf Väderkvarnen now has a longer axle and 0.60 m more clearance. The sails, moving collisions, reach and resting-ball correction share MILL.z. The build and miniGolfTest passed, including clearance and shot timing.

Story stages 7–15 now have voxel valleys, glacier falls, floating citadels, oasis temples and a caldera. One worker builds the next map during play. Build and blocks suite passed. Checked Chrome arrivals and tees for all nine. Native review, dragon silhouette and measured transition frame times remain open.

Goal Shots uses each sport's own scene again. Chrome switched football to bandy to hockey and back with HQ selected. The football, bandy ball, puck and three keepers were visible without a pin. Build, flow and menu passed.

Wind Gate uses a relaxed lower contour below the unchanged playable rim. Natural styles use the local Nordic Forest Cliff mesh over a continuous rock fallback. Clang syntax check passed against the Unreal response file, plus standalone windGateTest and web build. No native preview while the owner's editor is running. Visual acceptance and frame times pending.

## Golf selector and Robot Train wait

Menu warmup now builds one hole per idle callback, prioritises the highlighted course and stops on menu exit. White tee totals use design data immediately. A partial layout is reused if settings need it early. The former cold Node label loop took 4.807 s for 14 courses. Separately, an isolated Chrome selector test returned 15 rows, Play and loading status in 0.8 ms of synchronous JS and filled all 18 Wind Gate tiles after switching. This is not a full app click-to-paint measurement. Build, courseTeesTest, flow, menu and clickShotTest passed.

Robot Train already gated shots. Replaced the urgent cue and moving speed readout with explicit waiting feedback. Simulated 120 seconds at station one with unchanged stage, ammo, boss health and open shot gate, then checked three click targets. Next check real input and make the train visible during travel to the giant robots. Also profile early Round Settings and frame times during idle work.

## Horse Day paddock

Hagen now keeps Sol unsaddled for three throws. The first two resume from the ball with the route marker restored. The third brings the camera to an automatic apple reward, then follows Sol walking before the wash transition. Runt hagen also gives a snack every third ordinary throw and resumes the trail. Ponnyhagen retains its own feeding choices.

Build, clickShotTest and flow/menu passed. The old flow check expected the wash after one throw and timed out. Updated it to require two playable returns, the actual feeding and walk, over two metres travelled and the original wash handoff checks. Click coverage includes restart. Visual review of muzzle alignment, camera and the short walk before the fade is pending. Next route the jumping fences around the arena and review the train approach.

## Show jumping circuit

Horse Day now rides two fences down each long side, free play three per side with a continuous turn back to fence one. A curved canter follows the landing tangent and lines up the next approach. The camera lifts around the short side. Tee, real shot direction, jump, standings and camera follow the active side. Cleared lingering non-click ball state when setting the next tee.

Chrome views at start, apex, turn and return exposed shrubs crowding Sol, an unused sand surface and floating bunting. Moved rocks and bushes outside the rail, fitted textured sand, enclosed the ends, hung the flags and hid the target rosette during flight. Build and flow/menu passed including ten free jumps, day direction and stride checks. ClickShotTest passed before final cord/pole dressing. No independent rating or frame-time claim. Check turn pacing, crowd and backdrop detail on projector. Next restore visible train travel before the giant encounters.

## Robot Train arrival

Each new opponent now starts with a 3D tracking shot from the front of the locomotive past four carriages and onto the roof. The 76 m journey gives way to the existing giant robot. Subsequent attempts at the same opponent take 1.35 s to rearm. Station aim still waits for input. The first Chrome pass showed blown-out windows and an empty gravel valley. Reduced the emissive trim, added instanced carriages and forest banks and restored grass beside the ballast. The approach shares the existing locomotive and station models. All three journeys currently use the same alpine horizon with different light and camera sides.

Build and flow/menu passed including travel, no early shot, no repeat between attempts and the whole run. Click tests passed before scenery dressing. Inspected Chrome images of the engine, side, roof and first robot. Check real hardware, lighting at later stations and frame times. Next check both minigolf mills through a full revolution.

## Minigolf sail clearance

The original windmill cleared its balcony. The cinnamon tower extended into the blades. Recessed its upper structure, moved the window with it and extended the axle while retaining the collision plane. The second test found a zero depth margin between the hub and face bounds, so the hub moved forward 3 cm. The new miniGolfTest samples actual mesh vertices across 361 poses per mill. It now passes with 143 mm and 20 mm minimum depth separation respectively and both rotors above turf. Build passed before the final hub adjustment. Next inspect Story objective staging.

## Story aim on stages 7–15

Six stages stalled within eight simulated shots at the marker, including two with zero damage. Aim now follows surviving charges and destructible targets after each hit. The journey regression clears the nine stages in 1, 2, 1, 3, 1, 2, 2, 2 and 2 targeted shots respectively. Build and game flow passed. Real shot dispersion, visual storytelling and projector readability still need testing.

## Story continuation and replay

Resume now follows saved landmark IDs beyond the quarry. Existing saves without IDs still use the first six quest flags. Returning players see the incoming camera path. The automatic finale loop restores playable quests and keeps XP and earned unlocks. Manual restart remains a full reset. The journey regression loads the final checkpoint from simulated storage, waits for the camera, completes the finale and verifies the next run opens with a closed gate and XP intact. Build passed with the existing bundle size warning. Inspect the saved-game camera on the installed client.

## Story finale, the dragon's heart

Rebuilt the boss silhouette with horns, muzzle, fangs and destructible scalloped wings. The arrival animates the wings and restores authored collision bounds before play. The finale requires destroying the TNT heart as well as meeting the damage threshold. Surviving dragon parts fold and fall on victory. Chrome revealed floating towers hiding both wings, so they moved outward. Rechecked the approach and tee in Chrome. Journey tests now check HQ wing motion, rest, no redundant idle transforms, playable completion and defeat. Build and 16-mode flow passed with the existing bundle warning. Native motion and frame pacing remain unverified. Next check the mine approach and give the next rescue a visible consequence.

## Crystal Mines passenger rescue

The original cart only appeared stationary after both switches, and only on the web. A shared voxel cart with a pink passenger now waits at the mill and travels 38 m after both switches. The camera follows it, then rises to the next flight path. Spent switch remnants clear from the track. Chrome playtesting caught the cart body vanishing at the far end and two identical victory banners. Expanded the affected instance bounds and hid the duplicate hint. Replayed both shots in Chrome and inspected the full cart at the far end with a single banner. Journey regression checks departure, midpoint, arrival and cleared rails in the HQ data. Build and 16-mode flow passed. Verify on installed HQ and review the Resonance Hall pillar sequence next.

## Resonance Hall and Story tee visibility

Each pillar lights its matching vault jewel. After the third hit the camera closes in on the descending door and reveals the golem before joining the existing flight. Completed controls are cleared on glancing hits and reload. Chrome and the HQ transform regression verified the three jewels and clearance. Camera ray checks found clear sightlines at all three mine tees. Enlarged the Story ball to the same 0.17 m display radius across renderers and lowered the temporary player card. At 1080p the card now starts more than 40 px below the ball centre after shots. Journey, flow and build passed. Native presentation remains unchecked. Next inspect the golem hit sequence.

## Crystal Golem armour and defeat

Chrome showed the first heart hit destroying five surrounding body blocks while the heart appeared intact. Each shoulder now slides one side of the chest shield open. The first core strike reveals a crack and leaves the torso intact. The second breaks the golem apart over 1.45 seconds. Replayed four shots in Chrome and inspected both shield positions and the crack. Journey regression checks individual shield and crack transforms, idle HQ packets and hit counts. Flow and build passed. Native timing and frame rates remain unverified. Next check Wind Gate cliff treatment across styles.

## Himmelsöarna cliff seams

Extended windGateTest from one layout to all 18 across realistic (summer/autumn), cartoon and block. Running the new seam check against the previous web renderer reproduced unmatched bottom edges on holes 4, 11, 16, 17 and 18 in all three styles. Neighbouring columns previously picked different foundations. Each connected coastline now chooses one foundation and natural and cartoon rock colours vary spatially. All 54 mesh checks, 90 tee placements, 36 targets, rescue and flight checks passed, as did the build. No changes to playable heights or native geometry. Next inspect native and web visuals separately, particularly adjoining large shelves and the underside at low angles.

### Sky Islands • ledges and low camera checks

Web terrain now uses a single additional instanced draw for sloping fractured stone, rounded cartoon ledges or stepped block pillars with moss. Reviewed H1 terrain in Chrome above and below the rim. Wind Gate tests passed across 54 meshes including transforms, seams, sampled turf clearance and a 135k triangle ceiling per hole for ledges. All 90 tee placements, 36 targets, flight and rescue checks passed. Production build passed with a large chunk warning and test:flow passed all 16 modes.

Added shelf and underside cameras to the native H1 capture batch. All three capture check tests passed. Rebuilt HQ and reviewed standalone views across four styles. Reference 7 remains the goal. The natural shelves still show regular stone posts and horizontal stripes. The captures also revealed distinct rings in the ocean below the natural islands.

Skipped pond shoreline decoration on Wind Gate only. A second locked Unreal build and eight matching H1 captures succeeded. Summer shelf and autumn underside now show clear water where the rings used to be. Static frame samples ranged from 8.26 to 13.90 ms. These are standalone snapshots, not sustained play or installed app measurements. Next vary the cliff anchors and soften the native rock bands, then inspect the grass transition and shadow edges.

### Sky Islands • native shelf depth and flight timing

Made natural Nordic cliff faces wider and sized their vertical extent to each shelf instead of using a fixed random range. Locked Mac editor build and eight H1 captures succeeded. Summer and autumn comparisons show shorter outcrops. Horizontal stripes remain in the shared M_Rock shader. The planar corridor audit flags 84 objects per natural style on H1 (previously 80). Samples point to cliff meshes and the check ignores elevation. Verify clearance against native surfaces before sign-off. Keep the audit intact.

Two five-second synthetic flights at 1920×1080 with focus held measured H1 summer 101.4 FPS (1% low 85.3) and H18 autumn 109.7 FPS (1% low 88.3). No frames over 16.67 ms among 1,061 frames. This covers standalone field packets, not installed gameplay, cold loads or all holes.

### Sky Islands • seasonal rock and turf transition

Built a dedicated M_SkyCliff with the locked -HqSkyCliff content command and added it to normal setup. Summer and autumn now blend the grass lip into moss and irregular stone in one section. The shared M_Rock remains unchanged and is the fallback for older content. Native rotated scan bounds now sit at least 25 cm below the lowest rendered terrain vertex across their footprint. This lowered 130 of 198 scans on H1 and 220 of 331 on H18. The separate 2D overlap audit still reports 84 flags on H1 and needs classification beyond the sampled rocks.

Mac editor build, eight H1 views and three capture tests passed. Compared summer and autumn screenshots with the previous build. Repeating horizontal bands are gone. Focused five-second standalone 1080p flights averaged 102.0 and 110.3 FPS with 1% lows of 85.6 and 90.0 on H1 summer and H18 autumn. No installed or independent visual sign-off. Next replace the bright solid waterfall columns in natural styles.

### Sky Islands • animated waterfalls

Summer and autumn now use the existing animated M_Waterfall shader on curved ribbons attached to actual shelf edges. Origins follow the length of the hole and avoid the playing corridor. One non-colliding mesh per hole. Cartoon and Block retain their rainbow streams.

After correcting a C++ shadowed variable, the locked editor build and the 18-hole capture pass succeeded. Alternating summer and autumn by hole produced two cascades on five holes and three on thirteen. Reviewed H1 and a selection of tee views. H6 looks crowded with trees and H9 and H12 show repeated dark tee rectangles. These remain in the queue along with the conical mountain backdrop. No full-round hardware or independent visual approval.

### Story • Pharaoh's Colossus

Chapter 12 now opens with the colossus emerging from the sand and raising both arms to reveal its TNT heart. Added striped headdress and contrasting cyan eyes. The heart must break before the stage can clear. Surviving pieces sink after victory. Reused the final boss transform path for the native packet and Chrome scene. No pose offsets during shots.

The journey test checks the entrance, collision pose, idle packets, defeat and all later stages. It and npm run build passed (bundle size warning). Two Chrome runs reached victory with two aimed shots. Checked screenshots during the flyover, at rest and during defeat. Still needs native visual review. Next stage the snow bridge rescue and show what crossing it unlocks.

### Sky Islands • opening the approach and extending the mountains

Thinned overlapping canopies and limited tree size in the shared plan, including matching obstacles. Sky tee paint now blends with fairway grass while the original tee data and player markers remain. Replaced cones in natural seasons with the existing Snow Mountain Peak scan when available. The first review via Codex requesting Astra averaged 7.4/10. It called out separation of sky, peaks and water, angular island rims and portal materials. The CLI does not confirm the serving model.

The 18-hole alternating-season Unreal audit classified all 1,579 planar overlaps as cliff instances checked below the turf. No raw warnings were suppressed. No backdrop intrusions. Tree tests passed for 252 regular holes, plus all 18 sky layouts, 54 meshes, 90 tees and 36 targets. Web production build passed with a chunk warning.

After feedback on the cut bases, extended the natural ridges below the visual water level and lowered the valley by 195 m. The original hazard plane stays in place. Compared two mist settings in locked editor builds and reviewed holes 1, 6, 9, 12 and 18. The denser low layer fades the mountain bases but a straight horizon is still visible from some angles. No installed gameplay approval.

The second Codex review requesting Astra gave 6.5/10 on a partially different set of views. It still found a hard horizon, some abrupt transitions at mountain bases and repetitive clouds. Both motion benchmarks lost focus so their results are invalid. Removed the outlined landing patches and leader lines, including their cached mesh sampling, while keeping clickable distance choices. Rebuilt and confirmed in H1 and H6 screenshots. Extending the valley plane did not eliminate the straight horizon. Next add soft, irregular cloud layers at the horizon and below the islands.

### Sky Islands • seasonal cloud banks

Added a soft instanced cloud material for summer and autumn. Layered banks wrap the horizon and smaller wisps sit below the route. Rebuilt the material and editor and checked six views across holes 1, 6, 9, 12 and 18. No backdrop intrusions recorded. Tee views retain distance choices without painted island contours. Codex review requesting Astra (serving model unconfirmed) rated four views 7.2/10. Mountain bases still end abruptly in places on 6 and 18. Next blend these into a continuous cloud layer and refine cliff edges and portals.

Two focused five-second 1080p editor flights averaged 71.3 FPS on summer 1 and 72.3 FPS on autumn 18, with 1% lows of 64.6 and 66.9. Sustained performance in installed play remains unverified.

### Sky Islands • near ridge and shrine

The existing banks were behind the peaks. Added two staggered layers in front and moved them away from the shot corridor after seven backdrop clearance warnings. Replaced the bright stepped gate in summer and autumn with a green-aligned stone arch, capped columns and bronze trim. Shortened the shafts after seeing them protrude below the islands. Scenery only. No collision or scoring changes.

Rebuilt the editor and checked six views of 1, 6, 9, 12 and 18. Final audits show zero backdrop intrusions or 120 m warnings. All 597 planar overlaps were below turf. npm run test:hq passed including 252 standard holes, 18 sky holes and 36 targets. The four-view Codex review requesting Astra (model unconfirmed) scored 6.9/10 against the prior 7.2. No visual approval. Isolate the blue valley surface on 6, 9 and 18 before adding more fog. Then address the sawtooth grass rim and cliff joins.

Found that the capture runner parsed --warmup but ignored the job delay. It now honors it and keeps --warm as fallback. Verified both 1200 ms waits in a new 1080p run. Two focused five-second flights averaged 70.7 and 71.9 FPS with 1% lows of 64.5 and 65.0. These short editor samples do not certify installed gameplay.

### Golf picker • early tee choice

Non-white tees now show the hole count, par and chosen tee immediately while the exact length loads. Incremental map preparation updates only the row that finished and skips identical text. Verified cold and completed Swedish and English blue tee labels, including that reading them on the cold path leaves the map unbuilt. courseTeesTest passed for 14 regular courses and 583 forward boxes. Production build passed with the existing chunk warning. Installed click timing and the early Round Settings handoff still need a live check.

### Sky Islands • seasonal shoreline and mountain bases

Hiding the water plane in a diagnostic build left the pale blue area visible. Restored water and softened the fog gradient with a less saturated tint. Summer and autumn now share a relaxed turf and cliff contour with at most 35 cm of horizontal displacement per axis. The heights and gameplay grid are unchanged. Turf normals ignore the drop to the void. Rock scans sit farther inside the shelf and the clearance test includes the full displacement.

A standalone C++ test of the extracted rim function covered 6,400 masks and grid sizes with no inverted triangles or changed heights. Rebuilt and inspected all 18 tee views alternating summer and autumn. All 1,613 planar overlaps were below turf and both backdrop counts were zero. Four-view Codex review requesting Astra (serving model unconfirmed) rated 7.1/10. No continuous hard cuts identified, some abrupt transitions remain on 6 and 18. Still below visual target. Investigate vertical grass/rock serration on 5 and 9, grass colour range and the floating shrine bases on 11 and 15.

Focused 1080p synthetic flights on summer 1 and autumn 18 averaged 70.7 and 72.0 FPS with 1% lows of 63.8 and 65.9 over five seconds each. Sustained installed play remains unverified.

### Story 13 • Lavabron

Two exposed tower charges feed a rising fire wall during arrival. Each hit extinguishes its own half and aim follows the surviving charge. Both must fall to win. A cyan arch and two outlying falls replace the central permanent lava fall that made the road look closed even after victory.

The full block suite passed. A Codex visual review requesting Astra (serving model unconfirmed) rated the three Chrome frames 8/10 overall and 7/10 for projector readability. Enlarged the targets and switched the frames to glowing cyan after that review. Replayed in Chrome with two aimed shots, verified both halves and the open road. The journey test checks the entrance, both hit states and suppression of repeated HQ transforms. It and the production build passed again after the target adjustment, with the existing bundle warning. No native visual approval or hardware test yet. Next stage 14 needs a visible breach. Check the last dragon with real inputs because the mixed-shot suite took 24 adult and 30 junior attempts.

### Story 14 and final-act assistance

The portcullis closes during arrival. Breaking its lock sinks the gate, exposes a pulsing magenta tower heart and redirects aim. Victory collapses the crown and scatters the legion. Cleared lingering camera shake on stage changes. The dragon has a larger exposed heart. Junior swings get vertical carry help in 13–15 while retaining horizontal aim.

Chrome cleared 14 in two aimed shots. Codex review requesting Astra (model unconfirmed) rated the revised sequence 8/10. Journey tests checked HQ poses, no damage behind the lock, troop defeat and short junior swings on all three stages. Production build passed with a chunk warning. Simulated straight swings with varying loft cleared 13–15 in 2/2/4 adult and 2/2/3 junior shots. The mixed test with deliberately redirected aim still took 24 adult shots on the dragon, 3 junior. No hardware verification. Next build objects from falling cubes and improve arrival framing across block modes.

### Story arrivals on stages 7–15

Landmarks assemble in staggered courses during the existing 5.2 second flights. The camera looks higher before descending to the playable target. A click or early shot settles the geometry. The keep drops its bars and lock after the towers. The collision layout stays fixed throughout.

Reviewed three Chrome frames during the approach to 14 and cleared it with two aimed shots. Journey tests cover the opening, settled transforms, partial assembly and an early shot. HQ packet tests do not establish native frame rate or appearance. Next adapt the sequence to Bomb and Range.

### Bomb and Range openings

All 20 Bomb maps and five Range layouts use a 2.4 s overview with falling targets and a short rebound. Early shots settle the visual transforms immediately. Precision greens build their tops and flags. The cabin flyover exposed missing ground beside the clearing and beneath the ridge. Extended the forest and closed the ridge face. The blue openings disappeared in three new Chrome views.

The blocks suite passed before the terrain adjustment. Chrome measured 141 frame intervals in the cabin approach, median and p95 both 16.7 ms before the terrain extension. Codex review requesting Astra (model unconfirmed) scored the earlier stills 8.5 Bomb and 8.3 Range and misread the build as destruction. No visual approval. Check native HQ motion, target contrast, Range environment and performance. Next tackle the first six Story levels while preserving the village raid and quarry events.
After the terrain adjustment, the production build and Journey test passed, including first-shot HQ transforms in Bomb and Range. The build still warns about large chunks.

### Valley and quarry arrivals, Range environment

Story 1–6 animate selected objects in the current quest during the camera tour. Village towers and props, bridge charges, crystals, switches, pillars and the golem assemble separately from the raid, cart and shield animations. The blocks suite passed with those changes. Chrome showed 408 falling pieces in the opening village. The five Range layouts now have side terraces, with pines, cascades and flower borders or volcanic rock and lava. Chrome checked aerial targets. Journey and production build passed after the environment change, with the existing bundle warning. No native or independent visual approval. Next check the other block games.

### Open-world block challenges

Added a 2.8 s overview for regular challenges with staggered target parts. Bosses keep the existing rise. The normal tee pose and all target parts are restored on an immediate shot. The first Chrome run showed the large help card covering the dominoes. Moved it to the right, shortened the long display and confirmed a clear tee in a second capture. The 32 challenge mission suite passed for junior and adult profiles, including new checks for target assembly and camera return. Blocks test and production build passed. No independent approval. Large terrain buildings remain static. Next review Block golf.

### Himmelsöarna study markers

Removed the WIDE/HIGH island cards and their click interception from normal play. Only development with studyRoutes=1 requests those coordinates. Missing route vectors decode to zero in Unreal, disabling its overlay. Browser verified first hole from both white and orange tees, including 0 labels on white. Production build and HQ tests passed, including 18 sky holes with normal and study packets. Native window not checked. Investigate oversized left tree on the Cartoon opening and the Block camera.

### Floating mainland obstacles

Traced the oversized trunk in Chrome on Wind Gate 1 to the 150 m Magic Golf colonnade. Excluded mainland layouts at the shared set-piece source. White tee before and after captures confirmed the obstructing trunk was gone. Wind Gate tests passed across 18 holes and native payloads. The separate mainland check passed on 198 holes. Production build passed with existing size warning. Next check the block-style approach.

### Block golf tee overview

The camera descends over 4.65 s to match the existing native ground sequence. Web trees land trunk first, with separate foliage tiers. Reduced motion skips the arrival. Early shots, aim and full flyovers restore the scene. The first Chrome attempt showed an entire tree hanging over an island, so the layers now appear as they begin falling. Chrome on Wind Gate 1 confirmed an early swing at 0.9 s and a manual flyover at 0.77 s, with zero position error on return. Tree obstacle tests, 855 flyover cases and production build passed. Native timing and independent rating are still open. Next review the terrain edge and the remaining visual queue.
