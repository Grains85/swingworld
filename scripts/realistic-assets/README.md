# Realistic asset pipeline

Rebuilds everything under `public/assets/realistic/` from the original CC0 downloads
(Poly Haven). Needs Node 22+, `npm i sharp meshoptimizer` in this folder, and the raw
downloads laid out as:

```
<raw>/hdri/kloofendal_38d_partly_cloudy_puresky_4k.hdr
<raw>/textures/<id>/<id>_{diff,nor_gl,arm,disp}_2k.jpg
<raw>/models/<id>/<id>_2k.gltf (+ .bin and textures/)
```

```
node sky.mjs   <raw>/hdri/kloofendal_38d_partly_cloudy_puresky_4k.hdr ../../public/assets/realistic/sky
node tex.mjs   <raw>/textures ../../public/assets/realistic/tex
REALISTIC_RAW=<raw> node trees.mjs ../../public/assets/realistic/models [species]
```

* `sky.mjs` - measures the sun (direction, irradiance), rescales the HDRI so the sun delivers
  10 units of irradiance, writes a sun-removed 1k map for image based lighting and a 4k
  background with a clamped solar disc. The printed values go into
  `src/modes/fantasy/course/realistic/assetManifest.ts`.
* `tex.mjs` - packs each ground material into `*_albedo.webp`, `*_nr.webp`
  (normal.xy + roughness) and `*_aoh.webp` (ambient occlusion + height).
* `trees.mjs` - turns the multi-million triangle scans into three LODs per variant
  (`treeSpecs.json`): every leaf / needle sprig becomes one alpha card (coverage rasterised
  from the original UV layout), cards are thinned towards the outer shell and enlarged to
  keep the crown volume, branches and trunks are simplified with meshoptimizer, and canopy
  occlusion + per-leaf randoms are baked into vertex colours.
