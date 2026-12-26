# Swingworld Foliage & Environment Asset Catalog

This catalog documents Swingworld's logical foliage slots, open-source CC0 fallbacks, and local **Quixel Megaplant Library** auto-discovery mappings for Unreal HQ (UE 5.9).

> **Git / Licensing Policy:** All Quixel / Megascans / Megaplants / Fab assets under `unreal/Content/Megaplant_Library/`, `unreal/Megaplants_*/`, `unreal/Content/Megascans/`, `unreal/Content/Fab/`, and `*.uasset` / `*.umap` are strictly **gitignored** and never committed. Swingworld remains 100% open-source runnable out of the box via bundled 2K CC0 assets in `unreal/SourceAssets/` -> `/Game/SW/Meshes/`.

---

## Quick Answer: Do We Have Fluffy Deciduous Trees?

**Yes — we have a full lineup of lush, fluffy deciduous trees** across the 42 installed Quixel Megaplant species!
- **Hero & Parkland Fluffy Crowns:** `Tree_English_Oak`, `Tree_Norway_Maple`, `Tree_Hornbeam`, `Tree_European_Ash`, `Tree_Ginkgo`, `Tree_Black_Poplar`, `Tree_Cottonwood`, `Tree_Yoshino_Cherry`
- **Nordic Autumn Stars:** `Tree_Silver_Birch`, `Tree_European_Aspen`, `Tree_Rowan` (Rönn), `Tree_Norway_Maple`, `Tree_Ginkgo`, `Tree_European_Beech` (saplings), `Tree_Black_Alder`, `Tree_Goat_Willow`
- **Conifers:** `Tree_Norway_Spruce`, `Tree_Baltic_Pine` (+ saplings), `Tree_Nordmann_Fir`, `Tree_Aleppo_Pine`, `Tree_Himalayan_Cedar`, `Tree_Japanese_Cypress`, `Tree_Utah_Juniper`
- **Waterfront, Shrubs & Groundcover:** `Plant_Bulrush` (kaveldun/reeds), `Plant_Bracken_Fern` (örnbräken), `Shrub_Heather` (ljung), `Plant_Bilberry` (blåbär), `Plant_Lingonberry` (lingon), `Plant_Lavender`, `Shrub_Beach_Rose` (vresros), `Plant_Wood_Anemone` (vitsippa), `Plant_Dandelion`

---

## Technical Format (UE 5.9 Nanite Foliage Assemblies)

All 42 Quixel Megaplant packs in `unreal/Content/Megaplant_Library/<Species>/` ship as **UE 5.7+ / 5.9 Nanite Foliage Assemblies** (`USkeletalMesh` assets named `<Species>_01_A..D` paired with `_Skeleton`, `Instances/`, `Textures/`, and `Materials/MI_*` inheriting from `/ProceduralVegetationEditor/SampleAssets/Materials/MasterMaterials/MA_Foliage_Trees`).

In Unreal HQ (`HqWorld.cpp`):
- `ProceduralVegetationEditor` plugin is enabled in `unreal/SwingworldHQ.uproject` (built-in UE 5.9 plugin) so all `MI_*` materials compile cleanly.
- `FindLocalMegaplantAssemblies(Species)` scans `/Game/Megaplant_Library` via `IAssetRegistry` for `USkeletalMesh` assets (excluding `Instances/SKM_*` twigs, `_Skeleton`, `PVE_*`, `_Decorated`).
- Rendered via `UInstancedSkinnedMeshComponent` (hardware-instanced Nanite Assemblies).
- Automatically height-normalized from `GetImportedBounds()` so every species matches its planned height (metres) and sits grounded on terrain (`Min.Z` aligned).
- Seasonal tinting applies rich, projector-vivid autumn hues via `UMaterialInstanceDynamic` (`BaseColor Tint` / `Tint BaseColor`) when `Hole.bAutumn` is true.

---

## Logical Swingworld Slots -> CC0 Fallback -> Local Megaplant Mapping

| Logical Slot | Open-Source CC0 Fallback | Local Quixel Megaplant Species (Auto-Discovered) | Role & Typical Height | Biomes / Seasons |
| --- | --- | --- | --- | --- |
| `oak` | `/Game/SW/Meshes/SM_oak_0..7` | `Tree_English_Oak` (`Forest_01_A..D`), `Tree_Hornbeam`, `Tree_European_Ash` | Hero & estate deciduous canopy (11–18 m) | Parkland, Autumn, Nordic Summer, Links Estate |
| `maple` | `/Game/SW/Meshes/SM_maple_0..7` | `Tree_Norway_Maple` (`Forest_01_A..D`), `Tree_Rowan` (`01_A..D`), `Tree_Ginkgo` (`01_A..D`) | Blazing crimson/amber/gold autumn & parkland focal trees (9–16 m) | Autumn Parkland, Mountain Resort, Estate |
| `birch` | `/Game/SW/Meshes/SM_birch_0..7` | `Tree_Silver_Birch` (`01_A..D`), `Tree_European_Aspen` (`01_A..D`) | Airy golden-yellow Nordic birch/aspen groves (8–15 m) | Nordic Summer, Autumn, Lakeside, Heathland |
| `spruce` | `/Game/SW/Meshes/SM_spruce_0..7` | `Tree_Norway_Spruce` (`01_A..D`), `Tree_Baltic_Pine` (`01_A..D`), `Tree_Nordmann_Fir` (`01_A..D`) | Evergreen structural contrast & backdrop walls (10–20 m) | Alpine, Nordic Forest, Autumn Parkland, Pine Heath |
| `pine` | `/Game/SW/Meshes/SM_spruce_0..7` | `Tree_Baltic_Pine`, `Tree_Aleppo_Pine`, `Tree_Himalayan_Cedar` | Sculpted coastal & heathland pines (9–18 m) | Coastal Links, Pine Heath, Mediterranean, Alpine |
| `ginkgo` | `/Game/SW/Meshes/SM_maple_0..7` | `Tree_Ginkgo` (`01_A..D`) | Iconic blazing-gold specimen sentinel tree (10–15 m) | Autumn Parkland, Estate Gardens |
| `rowan` | `/Game/SW/Meshes/SM_maple_0..7` | `Tree_Rowan` (`01_A..D`) | Fiery Nordic red-orange autumn accent tree (6–11 m) | Autumn Parkland, Nordic Rocky Ridge |
| `cherry` | `/Game/SW/Meshes/SM_maple_0..7` | `Tree_Yoshino_Cherry` (`01_A..D`) | Spring blossom hero tree (6–11 m) | Spring Parkland, Japanese Garden |
| `willow` | `/Game/SW/Meshes/SM_oak_0..7` | `Tree_Goat_Willow`, `Shrub_Arroyo_Willow`, `Tree_Black_Alder` | Waterfront & creek-bank trees (5–12 m) | Mirror Lake, Creek Ravine, Wetlands |
| `shrub` | `/Game/SW/Meshes/SM_shrub_0..7` | `Plant_Bracken_Fern`, `Tree_Common_Hazel`, `Shrub_European_Spindle`, `Tree_European_Beech` (saplings) | Understory ferns, forest edge, stone-wall edging (0.8–2.5 m) | Forest Valley, Parkland, Autumn Ridge |
| `bush` | `/Game/SW/Meshes/SM_bush_0..7` | `Shrub_Heather`, `Shrub_Beach_Rose`, `Shrub_Huckleberry_Oak`, `Plant_Bilberry`, `Plant_Lingonberry` | Heath banks, bunker collars, rocky slopes (0.5–1.8 m) | Heathland, Coastal, Granite Ridge, Autumn |
| `bulrush` | Procedural `M_Reed` + `M_Cattail` | `Plant_Bulrush` (`Plant_Common_Bulrush_01_A..D`) | Pond & creek shoreline reeds/cattails (1.0–1.8 m) | Mirror Lake, Creek Ravine, Wetlands |
| `fern` | `/Game/SW/Meshes/SM_shrub_0..7` | `Plant_Bracken_Fern` (`01_A..D`) | Lush woodland & rock-ledge fern clusters (0.7–1.4 m) | Forest Valley, Granite Ridge, Ravine |
| `wildflower` | Procedural `M_Wildflower` | `Plant_Lavender`, `Plant_Dandelion`, `Plant_Wood_Anemone`, `Plant_Sand_Verbena`, `Plant_Small_Balsam` | Foreground meadow & fescue bank color pops (0.3–0.8 m) | Open Meadow, Parkland, Coastal Links |
| `grass` | `/Game/SW/Meshes/SM_grass` (Poly Haven CC0) | `/Game/SW/Meshes/SM_grass` (or local Megascans grass if added) | Near-ball rough tufts (0.12–0.28 m) | All realistic courses |

---

## Complete Inventory of All 42 Installed Quixel Megaplant Species

### Deciduous Trees (17 species)
1. **`Tree_English_Oak`** (`Tree_English_Oak_Forest_01_A..D`) — Broad fluffy hero oak; parkland & autumn centerpiece.
2. **`Tree_Norway_Maple`** (`Forest_01_A..D`, `Saplings_01_A..D`) — Dense rounded canopy; primary crimson/amber autumn tree.
3. **`Tree_Silver_Birch`** (`01_A..D`) — White-bark Nordic birch; golden autumn & airy summer groves.
4. **`Tree_European_Aspen`** (`01_A..D`, `Saplings_01_A..D`) — Shimmering golden aspen; mountain & Nordic valleys.
5. **`Tree_Ginkgo`** (`01_A..D`) — Vivid golden fan-leaf specimen tree; signature estate/clubhouse tree.
6. **`Tree_Rowan`** (`01_A..D`, `Saplings_01_A..D`) — Nordic rönn; red autumn berries & granite-ridge accent.
7. **`Tree_Hornbeam`** (`01_A..D`) — Lush dense parkland deciduous filler & avenue tree.
8. **`Tree_European_Ash`** (`01_A..D`+) — Tall feathery canopy; estate boundary & valley backdrop.
9. **`Tree_European_Beech`** (`Saplings_01_A..D`) — Copper-bronze beech saplings; woodland understory.
10. **`Tree_Black_Alder`** (`01_A..D`) — Wet-soil lakeside & creek-bank alder.
11. **`Tree_Black_Poplar`** (`01_A..D`) — Tall architectural windbreak poplar; European parkland.
12. **`Tree_Cottonwood`** (`01_A..D`) — Broad river-valley deciduous tree; golden autumn.
13. **`Tree_Goat_Willow`** (`01_A..D`) — Soft lakeside & stream-edge willow.
14. **`Tree_Common_Hazel`** (`01_A..D`) — Multi-stem woodland edge & stone-wall hedgerow.
15. **`Tree_Elder`** (`01_A..D`) — Parkland border & rustic cottage shrub-tree.
16. **`Tree_Yoshino_Cherry`** (`01_A..D`) — Spring cherry blossom; future Spring / Kyoto course.
17. **`Tree_Japanese_Medlar`** (`01_A..D`) — Broadleaf evergreen ornamental; resort & coastal gardens.

### Conifers & Bamboo (8 species)
18. **`Tree_Norway_Spruce`** (`01_A..D`) — Classic Nordic dark-green spruce; strong contrast against autumn gold/red.
19. **`Tree_Baltic_Pine`** (`01_A..D`, `Saplings_01_A..D`) — Sculpted red-bark Nordic pine; coastal, heath, and rocky ridges.
20. **`Tree_Nordmann_Fir`** (`01_A..D`, plus `_Decorated` variants) — Lush symmetrical alpine fir (decorated variants for future Winter/Holiday course!).
21. **`Tree_Aleppo_Pine`** (`01_A..D`) — Wind-sculpted Mediterranean & coastal cliff pine.
22. **`Tree_Himalayan_Cedar`** (`01_A..D`) — Majestic tiered cedar; grand resort & alpine courses.
23. **`Tree_Japanese_Cypress`** (`01_A..D`) — Refined vertical evergreen; Japanese & parkland courses.
24. **`Tree_Utah_Juniper`** (`01_A..D`) — Gnarled arid/rocky juniper; desert & canyon courses.
25. **`Tree_Giant_Bamboo`** (`01_A..D`) — Tall bamboo groves; future Zen / Tropical / Asian courses.

### Shrubs (7 species)
26. **`Shrub_Heather`** (`01_A..D`) — Iconic purple/russet Nordic & Scottish heathland shrub.
27. **`Shrub_Beach_Rose`** (`01_A..D`) — Coastal dunes, links rough, and parkland borders.
28. **`Shrub_Huckleberry_Oak`** (`01_A..D`) — Dense rocky-hillside scrub oak.
29. **`Shrub_European_Spindle`** (`01_A..D`) — Vivid crimson autumn parkland shrub.
30. **`Shrub_Arroyo_Willow`** (`01_A..D`) — Low waterside willow thicket.
31. **`Shrub_Greasewood`** (`01_A..D`) — Dry scrub for desert/links courses.
32. **`Shrub_Japanese_Knotweed`** (`01_A..D`) — Lush riverside broadleaf clump.

### Groundcover, Waterfront & Wildflowers (10 species)
33. **`Plant_Bulrush`** (`Plant_Common_Bulrush_01_A..D`) — Authentic pond & creek cattails/reeds.
34. **`Plant_Bracken_Fern`** (`01_A..D`) — Woodland & granite-ridge ferns (turns rich russet-gold in autumn!).
35. **`Plant_Bilberry`** (`01_A..D`) — Nordic forest floor blåbärsris (turns fiery red in autumn!).
36. **`Plant_Lingonberry`** (`01_A..D`) — Evergreen Nordic forest floor lingonris.
37. **`Plant_Lavender`** (`01_A..D`) — Vivid purple wildflower accent banks.
38. **`Plant_Dandelion`** (`01_A..D`) — Bright yellow meadow wildflower pops.
39. **`Plant_Wood_Anemone`** (`01_A..D`) — Delicate white Nordic spring/woodland flowers.
40. **`Plant_Sand_Verbena`** (`01_A..D`) — Coastal & links flowering groundcover.
41. **`Plant_Small_Balsam`** (`01_A..D`) — Shaded woodland & creek-bank herb.
42. **`Plant_Narrow_Leaved_Pepperwort`** (`01_A..D`) — Meadow & waste-area wild grass/herb.

---

## Course Biome Recipes (for Future Courses)

- **Höstparken (Autumn Parkland):** `Tree_English_Oak`, `Tree_Norway_Maple`, `Tree_Silver_Birch`, `Tree_Ginkgo`, `Tree_Rowan`, `Tree_Norway_Spruce`, `Plant_Bulrush`, `Plant_Bracken_Fern`, `Shrub_Heather`, `Plant_Bilberry`, `Plant_Lavender`.
- **Nordic Summer / Skärgård:** `Tree_Baltic_Pine`, `Tree_Silver_Birch`, `Tree_English_Oak`, `Tree_Norway_Spruce`, `Tree_Black_Alder`, `Shrub_Heather`, `Plant_Bilberry`, `Plant_Lingonberry`, `Plant_Wood_Anemone`, `Plant_Bulrush`.
- **Scottish / Coastal Links (Old Heath / Cliff Coast):** `Shrub_Heather`, `Shrub_Beach_Rose`, `Tree_Baltic_Pine`, `Tree_Aleppo_Pine`, `Plant_Sand_Verbena`, `Plant_Narrow_Leaved_Pepperwort`.
- **Alpine Mountain Resort:** `Tree_Norway_Spruce`, `Tree_Nordmann_Fir`, `Tree_Himalayan_Cedar`, `Tree_European_Aspen`, `Plant_Bracken_Fern`, `Shrub_Huckleberry_Oak`.
- **Spring Blossom / Kyoto Garden:** `Tree_Yoshino_Cherry`, `Tree_Japanese_Cypress`, `Tree_Giant_Bamboo`, `Tree_Ginkgo`, `Tree_Japanese_Medlar`, `Plant_Bulrush`.
- **Winter / Holiday Special:** `Tree_Nordmann_Fir` (`_Decorated` near clubhouse!), `Tree_Norway_Spruce`, `Tree_Baltic_Pine`.

