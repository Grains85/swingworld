# Realistic mode assets – sources and licence

Everything in this folder is derived from **Poly Haven** assets (https://polyhaven.com),
published under **CC0 1.0** (public domain). Processed with `scripts/realistic-assets/`.

| Output | Poly Haven asset |
| --- | --- |
| `sky/sky_bg_4k.hdr`, `sky/sky_ibl_1k.hdr` | HDRI `rustig_koppie_puresky` |
| `sky/sky_morning_bg_4k.hdr`, `sky/sky_morning_ibl_1k.hdr` | HDRI `kloofendal_48d_partly_cloudy_puresky` |
| `sky/sky_afternoon_bg_4k.hdr`, `sky/sky_afternoon_ibl_1k.hdr` | HDRI `sunflowers_puresky` |
| `sky/sky_evening_bg_4k.hdr`, `sky/sky_evening_ibl_1k.hdr` | HDRI `table_mountain_2_puresky` |
| `tex/fairway_*` | texture `sparse_grass` |
| `tex/rough_*` | texture `leafy_grass` |
| `tex/fescue_*` | texture `withered_grass` |
| `tex/forest_*` | texture `forest_leaves_02` |
| `tex/sand_*` | texture `dense_sand` |
| `tex/pebbles_*` | texture `ganges_river_pebbles` |
| `tex/mud_*` | texture `mud_forest` |
| `tex/bark_oak_*`, `tex/bark_pine_*` | textures `bark_brown_02`, `pine_bark` |
| `models/oak.glb` | model `jacaranda_tree` (trunk and limbs, crown narrowed to 60 %) + drawn oak leaves filled with the leaf surface of model `island_tree_01` |
| `models/maple.glb` | model `jacaranda_tree` (mirrored, crown narrowed to 50 %, 6 % lower) + drawn maple leaves, same leaf surface |
| `models/birch.glb` | model `jacaranda_tree` (crown narrowed to 40 %, bark re-toned pale grey) + drawn birch leaves, same leaf surface |
| `models/spruce.glb` | model `fir_tree_01` (two variants; bare lower trunk shortened and crown tapered to a spruce cone) |
| `models/shrub.glb` | model `searsia_lucida` (three variants) |
| `models/bush.glb` | model `wild_rooibos_bush` (two variants) |

The file names describe the role a model plays in the Nordic autumn forest, not its botanical
species: Poly Haven has no CC0 scans of oak, maple, birch or Norway spruce, so the closest
broadleaf and conifer scans are used and recoloured per tree in the shader. Oak, maple and birch
all stand on the skeleton of the jacaranda (the only full-grown CC0 broadleaf). Its own feathery
fronds are replaced by species leaves: the outline (lobed oak, five-pointed maple, toothed birch) is
drawn by the asset pipeline and filled with the photographed surface of an `island_tree_01` leaf.
The three still share one limb structure (mirrored for the maple). The spruce is the fir scan with
the bare lower trunk shortened, the crown tapered to a cone and both variants grown to 17 m.
