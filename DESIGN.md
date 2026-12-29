# Visual direction and review criteria

Target: 9/10 or better from the independent reviewer, in the running game, for every course, style and mini-game. GSPro/OPCD is the floor, not the goal.

## Applies to everything
- High midday sun (about 55-60 degrees), no dark shadows over tees, fairways or play areas. Depth comes from layered foliage, ambient occlusion, material variation and crown shading.
- Saturated, projector-safe colours. Seen on a 4 m wide screen from about 3.4 m, so targets and text must be large.
- Holes are dramatic: elevation, cliffs, water. Templates are the world's most iconic holes, then pushed further. Every hole has its own strategic idea.
- Nothing blocks the playing line: no mountain, tree clump or set piece in the middle of a hole.
- No see-through or dark backdrops, no hard terrain seams, no unnatural cart paths (at least 6 m from the fairway edge), no glossy trees.
- HUD: shot data in one place, same menus and back button everywhere.

Each review scores 1-10 for composition, realism (or style fidelity), lighting, terrain, materials, vegetation, water, visual consistency, UI, and overall production quality. The overall score decides, and no single category may be below 8.

## Photorealistic summer (Sommar)
Natural greens with subtle mowing stripes; fescue-to-fairway transitions that undulate; crisp white recessed bunkers with clean grass lips (sand near #D8C7A2 in render); stone-lined or reed pond edges without seams; reflective ponds, wind-chopped sea with whitecaps; gravel paths. Reject: plastic grass, flat colour, repeated trees, cartoon primitives on realistic ground.

## Photorealistic autumn (Höst)
As summer, but olive and ochre rough, warm crowns, leaves on the ground, and **green, healthy fairways**. Never orange fairways or rust-coloured ground. Calibrated rough targets (render colour, share): #80773A 50 %, #8C7038 25 %, #6B7434 20 %, #5E4C2C 5 %. The albedo formula is in `unreal/Scripts/build_content.py` on branch `swi-163-golf`.

## Cartoon (Tecknat)
Matches the menu card art: magical, vibrant, rounded shapes, large lush trees, clear hero landmarks, clean silhouettes. Kids layouts: one obvious thing to hit (target about 22-24 % of screen height, bullseye 30 %+), glowing aim arrows, few side props, HUD about 8 % of height, big reward moment, no technical UI. A child who cannot read must know where to aim.

## Voxel (Block)
A living pixel **world**, not a small toy scene. Mountains and cliffs from thousands of 0.5-1 m blocks, never giant boxes; micro-textured block materials; rivers, waterfalls, dense forest, real depth to the horizon. Green fairways. Saturated roofs, not washed to pink. Blockkaos Story is a quest journey from place to place in the spirit of World of Warcraft. Blockkaos Bomb: about 20 themed levels, large blasts with weight, automatic next level, and very easy to hit for children.

## References (originals stay where they are)
| What | Where |
| --- | --- |
| GSPro/OPCD screenshots 1-4 (third party, NEVER commit) | `/Users/johan/swingworld-handover/refs/gspro_*.jpg` |
| Bomb and Story card art | `/Users/johan/swingworld-handover/refs/` and the menu art under `public/` |
| Owner's screenshots of faults, Autumn Ridge 1 | `/Users/johan/swingworld-handover/johan/` |
| Earlier critiques and recipes | `/Users/johan/swingworld-handover/reviews/{golf,flyover,bomb,story,kids}/` |
| Approved Blender garden look | `/Users/johan/swingworld-handover/kids_plate/r4e_dof3_preview.jpg` and its README |
| Design sketches | `design/` |
| Asset sources and licences | `docs/asset-catalog.md` |

The owner is downloading free Quixel assets himself: Nordic Coastal Groundcover, Nordic Beach Rocky Ground, Nordic Beach Rocks, Rocky Forest Path. Import them when he says they are ready. They must stay out of git. The only paid pack considered useful is Coast & Dunes on Fab (about 1,182 SEK). Its page says "Allows usage with AI: No", so ask the seller first, and buy nothing without approval.
