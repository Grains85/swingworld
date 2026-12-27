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
        existing_meshes = [p for p in existing if isinstance(unreal.load_asset(p), (unreal.StaticMesh, unreal.SkeletalMesh))]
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
    # For FBX, combine meshes as static mesh so we get a single clean static mesh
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
                        pass
                        assets.save_loaded_asset(obj)
                    except Exception as e:
                        say("Nanite skip %s: %s" % (p, e))
                imported.append(p)
            elif isinstance(obj, unreal.SkeletalMesh):
                imported.append(p)
    say("Imported %d Mesh(es) into %s" % (len(imported), dest_folder))
    return imported

def import_texture(src, dest_folder, dest_name):
    if not src or not os.path.exists(src):
        return None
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

def build_pbr_material(dest_folder, mat_name, diff_path=None, norm_path=None, rough_path=None, metal_path=None, default_rough=0.65):
    mat_path = dest_folder + "/" + mat_name
    if assets.does_asset_exist(mat_path):
        return unreal.load_asset(mat_path)
    t_diff = import_texture(diff_path, dest_folder, "T_" + mat_name + "_Diff") if diff_path else None
    t_norm = import_texture(norm_path, dest_folder, "T_" + mat_name + "_Norm") if norm_path else None
    t_rough = import_texture(rough_path, dest_folder, "T_" + mat_name + "_Rough") if rough_path else None
    t_metal = import_texture(metal_path, dest_folder, "T_" + mat_name + "_Metal") if metal_path else None
    if t_norm:
        t_norm.set_editor_property("compression_settings", unreal.TextureCompressionSettings.TC_NORMALMAP)
        t_norm.set_editor_property("srgb", False)
        assets.save_loaded_asset(t_norm)
    if t_rough:
        t_rough.set_editor_property("srgb", False)
        assets.save_loaded_asset(t_rough)
    if t_metal:
        t_metal.set_editor_property("srgb", False)
        assets.save_loaded_asset(t_metal)
    factory = unreal.MaterialFactoryNew()
    mat = tools.create_asset(mat_name, dest_folder, unreal.Material, factory)
    if t_diff:
        n_diff = mat_lib.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -450, -200)
        n_diff.texture = t_diff
        mat_lib.connect_material_property(n_diff, "RGB", unreal.MaterialProperty.MP_BASE_COLOR)
    if t_norm:
        n_norm = mat_lib.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -450, 260)
        n_norm.texture = t_norm
        n_norm.sampler_type = unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL
        mat_lib.connect_material_property(n_norm, "RGB", unreal.MaterialProperty.MP_NORMAL)
    if t_rough:
        n_rough = mat_lib.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -450, 40)
        n_rough.texture = t_rough
        n_rough.sampler_type = unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR
        mat_lib.connect_material_property(n_rough, "R", unreal.MaterialProperty.MP_ROUGHNESS)
    else:
        n_rough = mat_lib.create_material_expression(mat, unreal.MaterialExpressionConstant, -200, 40)
        n_rough.r = default_rough
        mat_lib.connect_material_property(n_rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    if t_metal:
        n_metal = mat_lib.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -450, -40)
        n_metal.texture = t_metal
        n_metal.sampler_type = unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR
        mat_lib.connect_material_property(n_metal, "R", unreal.MaterialProperty.MP_METALLIC)
    mat_lib.recompile_material(mat)
    assets.save_loaded_asset(mat)
    return mat

def assign_material_to_meshes(mesh_paths, mat):
    if not mat:
        return
    for p in mesh_paths:
        obj = unreal.load_asset(p)
        if isinstance(obj, unreal.StaticMesh):
            mats = obj.get_editor_property("static_materials")
            for idx in range(max(1, len(mats))):
                obj.set_material(idx, mat)
            pass
            assets.save_loaded_asset(obj)

def inspect_meshes(label, paths):
    say("=== INSPECT: %s (%d meshes) ===" % (label, len(paths)))
    for p in sorted(paths):
        obj = unreal.load_asset(p)
        if isinstance(obj, unreal.StaticMesh):
            bb = obj.get_bounding_box()
            sz = bb.max - bb.min
            mats = obj.get_editor_property("static_materials")
            say("  [SM] %s | min=(%.1f,%.1f,%.1f) max=(%.1f,%.1f,%.1f) size=(%.1f,%.1f,%.1f) mats=%d" % (
                p, bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z, sz.x, sz.y, sz.z, len(mats)
            ))
        elif isinstance(obj, unreal.SkeletalMesh):
            b = obj.get_bounds()
            o = b.origin
            e = b.box_extent
            say("  [SK] %s | origin=(%.1f,%.1f,%.1f) extent=(%.1f,%.1f,%.1f) size=(%.1f,%.1f,%.1f)" % (
                p, o.x, o.y, o.z, e.x, e.y, e.z, e.x*2, e.y*2, e.z*2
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

    # 2. Mountains (FBX + GLB)
    snow_fbx = sorted(glob.glob(os.path.join(ROOT, "Snow Mountain Peak Photoscan-*", "**", "Snow_Mountain_Peak.fbx"), recursive=True))
    if snow_fbx:
        sm_list = import_file(snow_fbx[0], "/Game/Fab/Mountains/Snow_Mountain_Peak", enable_nanite=True)
        fbx_dir = os.path.dirname(snow_fbx[0])
        mat = build_pbr_material(
            "/Game/Fab/Mountains/Snow_Mountain_Peak", "M_SnowMountainPeak",
            diff_path=os.path.join(fbx_dir, "mntpeak3sec4_u1_v1_diffuse.jpg"),
            norm_path=os.path.join(fbx_dir, "mntpeak3sec4_u1_v1_normal.png"),
            default_rough=0.88
        )
        assign_material_to_meshes(sm_list, mat)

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

    # 4. Dinosaurs & Fossils (FBX with PBR textures + GLB)
    fbx_dino_specs = [
        (
            "Animated Argentinosaurus (Free)-*/**/Argentinosaurus.fbx",
            "/Game/Fab/Dinosaurs/Argentinosaurus",
            "M_Argentinosaurus",
            "../textures/AlbedoMap.png", None, "../textures/RoughnessMap.png", "../textures/MetelicMap.png"
        ),
        (
            "Tyrannosaurus Rex Trex Theme Park Statue-*/**/trex_highpoly/SM_trex_highpoly.fbx",
            "/Game/Fab/Dinosaurs/TRex",
            "M_TRex",
            "trex_basecolor.png", "trex_normal.png", "trex_roughness.png", "trex_metallic.png"
        ),
        (
            "Spinosaurus Dinosaur Theme Park Statue-*/**/highpoly/SM_spinosaur.fbx",
            "/Game/Fab/Dinosaurs/Spinosaurus",
            "M_Spinosaurus",
            "spinosaur_basecolor.png", "spinosaur_n.png", "spinosaur_roughness.png", "spinosaur_metallic.png"
        ),
        (
            "Plesiosaurus Dinosaur Theme Park Statue-*/**/plesiosaurus_highpoly/SM_plesiosaurus_highpoly.fbx",
            "/Game/Fab/Dinosaurs/Plesiosaurus",
            "M_Plesiosaurus",
            "plesiosaurus_highpoly_basecolor.png", "plesiosaurus_highpoly_normal.png", "plesiosaurus_highpoly_roughness.png", "plesiosaurus_highpoly_metallic.png"
        ),
        (
            "Mosasaurus Dinosaur Theme Park Statue-*/**/mosasaurus_highpoly/SM_mosasaurus_highpoly.fbx",
            "/Game/Fab/Dinosaurs/Mosasaurus",
            "M_Mosasaurus",
            "mosasaurus_highpoly_basecolor.png", "mosasaurus_highpoly_normal.png", "mosasaurus_highpoly_roughness.png", "mosasaurus_highpoly_metallic.png"
        ),
    ]
    for pat, dest, mat_name, d_rel, n_rel, r_rel, m_rel in fbx_dino_specs:
        matches = sorted(glob.glob(os.path.join(ROOT, pat), recursive=True))
        if matches:
            sm_list = import_file(matches[0], dest, enable_nanite=False)
            base_dir = os.path.dirname(matches[0])
            mat = build_pbr_material(
                dest, mat_name,
                diff_path=os.path.normpath(os.path.join(base_dir, d_rel)) if d_rel else None,
                norm_path=os.path.normpath(os.path.join(base_dir, n_rel)) if n_rel else None,
                rough_path=os.path.normpath(os.path.join(base_dir, r_rel)) if r_rel else None,
                metal_path=os.path.normpath(os.path.join(base_dir, m_rel)) if m_rel else None,
                default_rough=0.62
            )
            assign_material_to_meshes(sm_list, mat)
        else:
            say("FBX Dino not found (ok if optional): " + pat)

    glb_dino_specs = [
        ("PBR Stegasaurus (Animated)-*/pbr_stegasaurus_animated.glb", "/Game/Fab/Dinosaurs/Stegosaurus", False),
        ("PBR Velociraptor (Animated)-*/pbr_velociraptor_animated.glb", "/Game/Fab/Dinosaurs/Velociraptor", False),
        ("dinosaur jurassic creature Free model scan-*/dino.glb", "/Game/Fab/Dinosaurs/Jurassic_Scan", False),
        ("Prehistoric mammoth skeleton*-*/glb.glb", "/Game/Fab/Dinosaurs/Mammoth_Skeleton", False),
    ]
    for pat, dest, nanite in glb_dino_specs:
        matches = sorted(glob.glob(os.path.join(ROOT, pat)))
        if matches:
            import_file(matches[0], dest, enable_nanite=nanite)
        else:
            say("GLB Dino not found (ok if optional): " + pat)

    # 5. Castles & Stone Archway (Magic Golf)
    castle_specs = [
        ("Schwerin Castle-*/schwerin_castle.glb", "/Game/Fab/Castles/Schwerin_Castle", True),
        ("Hohenzollern Castle-*/hohenzollern_castle.glb", "/Game/Fab/Castles/Hohenzollern_Castle", True),
        ("Free Fantasy Castle Towers-*/plane.fbx", "/Game/Fab/Castles/Fantasy_Castle_Towers", False),
        ("medieval village stone archway-*/medieval_village_stone_archway.glb", "/Game/Fab/Ruins/Stone_Archway", True),
    ]
    for pat, dest, nanite in castle_specs:
        matches = sorted(glob.glob(os.path.join(ROOT, pat)))
        if matches:
            import_file(matches[0], dest, enable_nanite=nanite)
        else:
            say("Castle/Ruin not found (ok if optional): " + pat)

    # 6. Bridges (All 6 HQ Courses)
    bridge_specs = [
        ("The Dyavolski most*-*/the_dyavolski_most_bulgaria.glb", "/Game/Fab/Bridges/Dyavolski_Most", True),
        ("Japanese Stone Bridge-*/japanese_stone_bridge_*_raw.glb", "/Game/Fab/Bridges/Japanese_Stone_Bridge", True),
        ("Japanese Arched Wooden Bridge-*/japanese_arched_wooden_bridge_*_raw.glb", "/Game/Fab/Bridges/Japanese_Arched_Wooden_Bridge", True),
        ("Pont de Polleur - Belgium-*/pont_de_polleur_belgium.glb", "/Game/Fab/Bridges/Pont_De_Polleur", True),
    ]
    for pat, dest, nanite in bridge_specs:
        matches = sorted(glob.glob(os.path.join(ROOT, pat)))
        if matches:
            import_file(matches[0], dest, enable_nanite=nanite)
        else:
            say("Bridge not found (ok if optional): " + pat)

    # Inspect all newly imported categories under /Game/Fab
    for sub in ["Dinosaurs", "Castles", "Ruins", "Bridges"]:
        folder = "/Game/Fab/" + sub
        if assets.does_directory_exist(folder):
            found = [
                p for p in assets.list_assets(folder, recursive=True)
                if isinstance(unreal.load_asset(p), (unreal.StaticMesh, unreal.SkeletalMesh))
            ]
            inspect_meshes(folder, found)

    say("ALL DONE!")

if __name__ == "__main__":
    main()

