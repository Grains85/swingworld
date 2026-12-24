# Realistic asset pipeline

Rebuilds everything under `public/assets/realistic/` from the original CC0 downloads
(Poly Haven). Needs Node 22+, `npm i sharp meshoptimizer` in this folder, and the raw
downloads laid out as:

```
<raw>/hdri/rustig_koppie_puresky_4k.hdr
<raw>/textures/<id>/<id>_{diff,nor_gl,arm,disp}_2k.jpg
<raw>/models/<id>/<id>_2k.gltf (+ .bin and textures/)
<raw>/models/jacaranda_tree/textures/jacaranda_tree_leaves_alpha_2k.png   (separate download: "leaves_alpha")
<raw>/models/fir_tree_01/textures/fir_tree_01_twig_alpha_2k.png           (separate download: "twig_alpha")
```

```
node sky.mjs   <raw>/hdri/rustig_koppie_puresky_4k.hdr ../../public/assets/realistic/sky
node tex.mjs   <raw>/textures ../../public/assets/realistic/tex
REALISTIC_RAW=<raw> node trees.mjs ../../public/assets/realistic/models [species]
```

* `sky.mjs` - measures the sun (direction, irradiance), rescales the HDRI so the sun delivers
  10 units of irradiance, writes a sun-removed 1k map for image based lighting and a 4k
  background with a clamped solar disc. The printed values go into
  `src/modes/fantasy/course/realistic/assetManifest.ts`. Run once per sky (morning, afternoon,
  evening: `REALISTIC_SKIES`); the two files it writes are renamed `sky_<hour>_bg_4k.hdr` and
  `sky_<hour>_ibl_1k.hdr` for the morning, afternoon and evening skies (the unnamed pair is the
  cloudless `rustig_koppie_puresky`, kept for a world without a sky).
* `tex.mjs` - packs each ground material into `*_albedo.webp`, `*_nr.webp`
  (normal.xy + roughness) and `*_aoh.webp` (ambient occlusion + height).
* `trees.mjs` - turns the multi-million triangle scans into three LODs per variant
  (`treeSpecs.json`): every leaf / needle sprig becomes one alpha card (coverage rasterised
  from the original UV layout), cards are thinned towards the outer shell and enlarged to
  keep the crown volume, branches and trunks are simplified with meshoptimizer, and canopy
  occlusion + per-leaf randoms are baked into vertex colours.
  Two leaf modes (`leafMode` in `treeSpecs.json`):
  * default - every island is one small leaf or sprig; its sprite is cut out of the atlas and
    composed into branch-tip cluster tiles.
  * `"frond"` - the leaves are large, bent alpha cards (a whole compound leaf per island) that share
    a few atlas sprites and come with a separate opacity map (`alphaTex`), e.g. `jacaranda_tree`.
    Sprites are taken from the real UV bounds (the plane fit of a bent card leaves the 0..1 tile,
    which is why the default mode finds no sprites there), and the fronds of each branch tip are
    clumped into one card per grid cell so every LOD covers the whole crown.
    `leafAtlas.synth` (`"oak"`, `"maple"`, `"birch"`) draws the leaf outline of that species and fills
    it with the scanned leaf surface, since no CC0 scan of those leaves exists.
    With `leafAtlas` (`diff`, `alpha`, `leafLen`) the cluster tiles are composed from the leaves of
    another scan instead (every blob of its opacity map is one leaf): the jacaranda skeleton carries
    the ovate leaves of `island_tree_01` (needs `<raw>/models/island_tree_01/textures/
    island_tree_01_leaves_{diff_2k.jpg,alpha_2k.png}`).
  `shape` re-centres the model on its trunk and narrows the crown (`core`, `squeeze`, `height`,
  `pruneLeavesBelow`, `mirror`, and for conifers `trunkCompress`, `cone` and `targetHeight`); `strictBranchBudget` keeps only the largest limbs until the budget fits;
  `bark` (`saturation`, `brightness`, `lightness`) re-tones the bark textures.
  Height, radius and the linear leaf colour printed to `<out>/models.json` go into `SPECIES` in
  `src/modes/fantasy/course/realistic/forest.ts`.
