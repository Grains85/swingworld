"""Generate the optional Nanite forest-distance material without editing its source."""
import unreal as u

assets = u.EditorAssetLibrary
target = "/Game/RidgeNight/M_RidgeForest"
if assets.does_asset_exist(target):
    raise RuntimeError("Local material already exists")
mat = assets.duplicate_asset("/Game/SW/M_DistantMountain", target)
for key in (u.MaterialUsage.MATUSAGE_INSTANCED_STATIC_MESHES, u.MaterialUsage.MATUSAGE_NANITE):
    u.MaterialEditingLibrary.set_material_usage(mat, key)
u.MaterialEditingLibrary.recompile_material(mat)
if not assets.save_loaded_asset(mat, False):
    raise RuntimeError("Failed to save local material")
u.log("[Studio] ridge forest ready")
