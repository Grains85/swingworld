# Swingworld Foliage & SourceAssets License (100% Open-Source / CC0)

All foliage meshes, leaf/needle/bark textures, and grass assets committed under `unreal/SourceAssets/` are **100% open-source (CC0 1.0 Public Domain)** and safe for redistribution in open-source repositories:

- **Poly Haven (`grass_medium_01`)** — CC0 1.0 Universal (Public Domain), sourced via `https://api.polyhaven.com/assets?t=models` (`grass.glb`, `T_grass_A.jpg`, `T_grass_N.jpg`, 2048x2048 PBR).
- **Tree, Shrub, Bush & Ground Assets** — CC0 1.0 Public Domain meshes (`oak_*`, `maple_*`, `birch_*`, `spruce_*`, `shrub_*`, `bush_*`) and 2048x2048 power-of-two botanical leaf/needle atlases + tangent-space normal maps (`T_*_2_A/N`, `T_spruce_1_A/N`, `T_shrub_*_A/N`, `T_bush_*_A/N`).

- **Fescue strip atlas (`T_fescue_strip4_A.png`, `T_fescue_strip4_N.png`)** — our own generated artwork, CC0 1.0 Public Domain. 2048x2048, four 2.0 x 0.75 m dry-grass strips.

## Optional Local Megascans / Fab Packs (Not Committed)

Swingworld HQ also supports optional local **Quixel Megascans / Fab** foliage packs installed by the user into `unreal/Content/Megascans/` or `unreal/Content/Fab/`. Those directories are explicitly ignored in `.gitignore` so proprietary Epic/Fab assets are never committed to this open-source repository. When present locally, `HqWorld.cpp` automatically discovers and prefers matching species meshes; otherwise it seamlessly uses the bundled high-resolution CC0 assets above.
