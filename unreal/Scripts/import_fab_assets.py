import glob
import os
import unreal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tools = unreal.AssetToolsHelpers.get_asset_tools()
assets = unreal.EditorAssetLibrary
mat_lib = unreal.MaterialEditingLibrary

def say(msg):
    unreal.log("[FabImport] " + str(msg))
    print("[FabImport] " + str(msg), flush=True)

def import_file(src, dest_folder, dest_name=None, enable_nanite=False):
    if not os.path.exists(src):
        say("MISSING: " + src)
        return []
    if os.path.exists(src + ".fabresume"):
        say("INCOMPLETE (.fabresume): " + src)
        return []
    # Check if already imported
    if assets.does_directory_exist(dest_folder):
        existing = assets.list_assets(dest_folder, recursive=True)
        existing_meshes = [p for p in existing if isinstance(unreal.load_asset(p), unreal.StaticMesh)]
        if existing_meshes:
            say("Already imported (%d meshes) in %s" % (len(existing_meshes), dest_folder))
            return existing_meshes
    say("Importing %s -> %s" % (os.path.basename(src), dest_folder))
    task = unreal.AssetImportTask()
    task.set_editor_property("filename", src)
    task.set_editor_property("destination_path", dest_folder)
    if dest_name:
        task.set_editor_property("destination_name", dest_name)
    task.set_editor_property("automated", True)
    task.set_editor_property("replace_existing", True)
    task.set_editor_property("save", True)
    # For FBX, combine meshes so we get a single clean static mesh
    if src.lower().endswith(".fbx"):
        opts = unreal.FbxImportUI()
        opts.set_editor_property("import_mesh", True)
        opts.set_editor_property("import_textures", True)
        opts.set_editor_property("import_materials", True)
        opts.set_editor_property("import_as_skeletal", False)
        opts.static_mesh_import_data.set_editor_property("combine_meshes", True)
        task.set_editor_property("options", opts)
    tools.import_asset_tasks([task])
    imported = []
    if assets.does_directory_exist(dest_folder):
        for p in assets.list_assets(dest_folder, recursive=True):
            obj = unreal.load_asset(p)
            if isinstance(obj, unreal.StaticMesh):
                if enable_nanite:
                    try:
                        ns = obj.get_editor_property("nanite_settings")
                        ns.enabled = True
                        obj.set_editor_property("nanite_settings", ns)
                        obj.post_edit_change()
                        assets.save_loaded_asset(obj)
                    except Exception as e:
                        say("Nanite skip %s: %s" % (p, e))
                imported.append(p)
    say("Imported %d StaticMesh(es) into %s" % (len(imported), dest_folder))
    return imported

def import_texture(src, dest_folder, dest_name):
    full = dest_folder + "/" + dest_name
    if assets.does_asset_exist(full):
        return unreal.load_asset(full)
    task = unreal.AssetImportTask()
    task.set_editor_property("filename", src)
    task.set_editor_property("destination_path", dest_folder)
    task.set_editor_property("destination_name", dest_name)
    task.set_editor_property("automated", True)
    task.set_editor_property("replace_existing", True)
    task.set_editor_property("save", True)
    tools.import_asset_tasks([task])
    return unreal.load_asset(full)

def build_snow_mountain_material(dest_folder, diff_path, norm_path):
    mat_path = dest_folder + "/M_SnowMountainPeak"
    if assets.does_asset_exist(mat_path):
        return unreal.load_asset(mat_path)
    t_diff = import_texture(diff_path, dest_folder, "T_SnowMountain_Diff")
    t_norm = import_texture(norm_path, dest_folder, "T_SnowMountain_Norm")
    if t_norm:
        t_norm.set_editor_property("compression_settings", unreal.TextureCompressionSettings.TC_NORMALMAP)
        t_norm.set_editor_property("srgb", False)
        assets.save_loaded_asset(t_norm)
    factory = unreal.MaterialFactoryNew()
    mat = tools.create_asset("M_SnowMountainPeak", dest_folder, unreal.Material, factory)
    if t_diff:
        n_diff = mat_lib.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -400, -100)
        n_diff.texture = t_diff
        mat_lib.connect_material_property(n_diff, "RGB", unreal.MaterialProperty.MP_BASE_COLOR)
    if t_norm:
        n_norm = mat_lib.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -400, 150)
        n_norm.texture = t_norm
        n_norm.sampler_type = unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL
        mat_lib.connect_material_property(n_norm, "RGB", unreal.MaterialProperty.MP_NORMAL)
    n_rough = mat_lib.create_material_expression(mat, unreal.MaterialExpressionConstant, -200, 50)
    n_rough.r = 0.88
    mat_lib.connect_material_property(n_rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mat_lib.recompile_material(mat)
    assets.save_loaded_asset(mat)
    return mat

def inspect_meshes(label, paths):
    say("=== INSPECT: %s (%d meshes) ===" % (label, len(paths)))
    for p in sorted(paths):
        obj = unreal.load_asset(p)
        if not isinstance(obj, unreal.StaticMesh):
            continue
        bb = obj.get_bounding_box()
        sz = bb.max - bb.min
        mats = obj.get_editor_property("static_materials")
        say("  %s | min=(%.1f,%.1f,%.1f) max=(%.1f,%.1f,%.1f) size=(%.1f,%.1f,%.1f) mats=%d" % (
            p, bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z, sz.x, sz.y, sz.z, len(mats)
        ))

def main():
    # 1. Palms (GLTF)
    palm_specs = [
        ("Alexandra Palm-*/alexandra_palm_*/ukgkcilia_tier_1.gltf", "/Game/Fab/Palms/Alexandra_Palm"),
        ("Tropical Palm-*/tropical_palm_*/rkqjj_tier_1.gltf", "/Game/Fab/Palms/Tropical_Palm"),
        ("Chinese Fan Palm-*/chinese_fan_palm_*/ud4geejja_tier_1.gltf", "/Game/Fab/Palms/Chinese_Fan_Palm"),
    ]
    for pat, dest in palm_specs:
        matches = sorted(glob.glob(os.path.join(ROOT, pat)))
        if matches:
            import_file(matches[0], dest, enable_nanite=False)
        else:
            say("Palm not found: " + pat)

    # 2. Mountains (FBX + GLB)
    snow_fbx = sorted(glob.glob(os.path.join(ROOT, "Snow Mountain Peak Photoscan-*", "**", "Snow_Mountain_Peak.fbx"), recursive=True))
    if snow_fbx:
        sm_list = import_file(snow_fbx[0], "/Game/Fab/Mountains/Snow_Mountain_Peak", enable_nanite=True)
        fbx_dir = os.path.dirname(snow_fbx[0])
        diff = os.path.join(fbx_dir, "mntpeak3sec4_u1_v1_diffuse.jpg")
        norm = os.path.join(fbx_dir, "mntpeak3sec4_u1_v1_normal.png")
        if os.path.exists(diff) and os.path.exists(norm):
            mat = build_snow_mountain_material("/Game/Fab/Mountains/Snow_Mountain_Peak", diff, norm)
            if mat:
                for p in sm_list:
                    m = unreal.load_asset(p)
                    if isinstance(m, unreal.StaticMesh):
                        m.set_material(0, mat)
                        assets.save_loaded_asset(m)

    lush_glb = sorted(glob.glob(os.path.join(ROOT, "Lush green mountains*", "*.glb")))
    if lush_glb:
        import_file(lush_glb[0], "/Game/Fab/Mountains/Lush_Green_Mountains", enable_nanite=True)

    # 3. Pirate Boats & Treasure Chest (GLB)
    pirate_specs = [
        ("Historic Medieval Harbour Boat Wood Old-*/*_high.glb", "/Game/Fab/Pirate/Harbour_Boat"),
        ("Wooden Boat-*/*_high.glb", "/Game/Fab/Pirate/Wooden_Boat"),
        ("Vintage Wooden Treasure Chest-*/fbx.glb", "/Game/Fab/Pirate/Treasure_Chest"),
    ]
    for pat, dest in pirate_specs:
        matches = sorted(glob.glob(os.path.join(ROOT, pat)))
        if matches:
            import_file(matches[0], dest, enable_nanite=False)

    # Inspect all imported /Game/Fab meshes
    if assets.does_directory_exist("/Game/Fab"):
        fab_all = [p for p in assets.list_assets("/Game/Fab", recursive=True) if isinstance(unreal.load_asset(p), unreal.StaticMesh)]
        inspect_meshes("/Game/Fab", fab_all)

    # Inspect Iceland_Environment mountains
    if assets.does_directory_exist("/Game/Iceland_Environment/Static_Meshes"):
        ice_all = [p for p in assets.list_assets("/Game/Iceland_Environment/Static_Meshes", recursive=True) if isinstance(unreal.load_asset(p), unreal.StaticMesh)]
        inspect_meshes("/Game/Iceland_Environment/Static_Meshes", ice_all)

    # Inspect Smugglers_cove ships, structures, props, foliage
    for sub in ["ships", "structures", "props", "foliage", "terrain"]:
        folder = "/Game/Smugglers_cove/meshes/" + sub
        if assets.does_directory_exist(folder):
            sm_all = [p for p in assets.list_assets(folder, recursive=True) if isinstance(unreal.load_asset(p), unreal.StaticMesh)]
            # Keep output concise for terrain/foliage
            inspect_meshes(folder, sm_all[:20])

    say("ALL DONE!")

if __name__ == "__main__":
    main()

