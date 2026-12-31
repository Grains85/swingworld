"""Generate local-only material variants from installed stone collections."""
import unreal as u
assets = u.EditorAssetLibrary
edit = u.MaterialEditingLibrary
root = '/Game/SW/StoneISM/'
sources = {}
def variant(src):
    key = src.get_name()
    dst = root + key
    path = src.get_path_name()
    if key in sources and sources[key] != path:
        raise RuntimeError('Ambiguous stone material ' + key)
    sources[key] = path
    if assets.does_asset_exist(dst):
        return assets.load_asset(dst)
    if isinstance(src, u.MaterialInstanceConstant):
        parent = variant(src.get_editor_property('parent'))
        obj = assets.duplicate_asset(path.split('.')[0], dst)
        edit.set_material_instance_parent(obj, parent)
        edit.update_material_instance(obj)
    elif isinstance(src, u.Material):
        obj = assets.duplicate_asset(path.split('.')[0], dst)
        obj.set_editor_property('used_with_instanced_static_meshes', True)
        if '/VoxelHalloween/' in path:
            obj.set_editor_property('used_with_nanite', True)
        edit.recompile_material(obj)
    else:
        raise RuntimeError('Unsupported parent ' + path)
    if not assets.save_loaded_asset(obj, False):
        raise RuntimeError('Failed to save ' + dst)
    return obj

for folder in ['/Game/LandscapePackOne/Environments/Rocks/Rocks','/Game/Megascans/Cliffs']:
    for path in assets.list_assets(folder, recursive=True):
        name = path.split('.')[-1]
        if not (name.startswith('MI_Rock_') or ('/Materials/' in path and name.lower().endswith('_high'))):
            continue
        obj = assets.load_asset(path)
        if isinstance(obj, (u.MaterialInstanceConstant, u.Material)):
            u.log('STONE_ISM ' + variant(obj).get_path_name())

peak = '/Game/Fab/Mountains/Snow_Mountain_Peak/M_SnowMountainPeak'
if assets.does_asset_exist(peak):
    u.log('STONE_ISM ' + variant(assets.load_asset(peak)).get_path_name())

voxel = '/Game/VoxelHalloween/Materials/MI_Voxel'
if assets.does_asset_exist(voxel):
    u.log('STONE_ISM ' + variant(assets.load_asset(voxel)).get_path_name())
