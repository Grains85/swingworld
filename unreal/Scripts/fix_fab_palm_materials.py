
import glob
import os
import unreal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tools = unreal.AssetToolsHelpers.get_asset_tools()
assets = unreal.EditorAssetLibrary
mat_lib = unreal.MaterialEditingLibrary

def say(msg):
    unreal.log("[PalmFix] " + str(msg))

def import_tex(src, dest_folder, dest_name, is_normal=False):
    full = dest_folder + "/" + dest_name
    if not assets.does_asset_exist(full):
        task = unreal.AssetImportTask()
        task.set_editor_property("filename", src)
        task.set_editor_property("destination_path", dest_folder)
        task.set_editor_property("destination_name", dest_name)
        task.set_editor_property("automated", True)
        task.set_editor_property("replace_existing", True)
        task.set_editor_property("save", True)
        tools.import_asset_tasks([task])
    tex = unreal.load_asset(full)
    if tex and is_normal:
        tex.set_editor_property("compression_settings", unreal.TextureCompressionSettings.TC_NORMALMAP)
        tex.set_editor_property("srgb", False)
        assets.save_loaded_asset(tex)
    return tex

def build_palm_material(dest_folder, mat_name, bo_path, n_path, tint_rgb=(1.05, 1.25, 0.92)):
    mat_path = dest_folder + "/" + mat_name
    if assets.does_asset_exist(mat_path):
        assets.delete_asset(mat_path)
    t_bo = import_tex(bo_path, dest_folder, "T_" + mat_name + "_BO", is_normal=False)
    t_n = import_tex(n_path, dest_folder, "T_" + mat_name + "_N", is_normal=True)
    factory = unreal.MaterialFactoryNew()
    mat = tools.create_asset(mat_name, dest_folder, unreal.Material, factory)
    mat.set_editor_property("blend_mode", unreal.BlendMode.BLEND_MASKED)
    mat.set_editor_property("two_sided", True)
    mat.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE)
    mat.set_editor_property("opacity_mask_clip_value", 0.38)
    mat.set_editor_property("used_with_instanced_static_meshes", True)

    if t_bo:
        n_bo = mat_lib.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -620, -140)
        n_bo.texture = t_bo
        # Subtle vivid tropical green boost so fronds pop vividly on projector!
        n_tint = mat_lib.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -620, 60)
        n_tint.constant = unreal.LinearColor(tint_rgb[0], tint_rgb[1], tint_rgb[2], 1.0)
        n_mul = mat_lib.create_material_expression(mat, unreal.MaterialExpressionMultiply, -340, -80)
        mat_lib.connect_material_expressions(n_bo, "RGB", n_mul, "A")
        mat_lib.connect_material_expressions(n_tint, "", n_mul, "B")
        mat_lib.connect_material_property(n_mul, "", unreal.MaterialProperty.MP_BASE_COLOR)
        mat_lib.connect_material_property(n_bo, "A", unreal.MaterialProperty.MP_OPACITY_MASK)
        # Warm sunlit foliage subsurface scattering
        n_sss_mul = mat_lib.create_material_expression(mat, unreal.MaterialExpressionMultiply, -340, 120)
        n_sss_c = mat_lib.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -580, 180)
        n_sss_c.constant = unreal.LinearColor(0.32, 0.58, 0.14, 1.0)
        mat_lib.connect_material_expressions(n_bo, "RGB", n_sss_mul, "A")
        mat_lib.connect_material_expressions(n_sss_c, "", n_sss_mul, "B")
        mat_lib.connect_material_property(n_sss_mul, "", unreal.MaterialProperty.MP_SUBSURFACE_COLOR)

    if t_n:
        n_norm = mat_lib.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -620, 320)
        n_norm.texture = t_n
        n_norm.sampler_type = unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL
        mat_lib.connect_material_property(n_norm, "RGB", unreal.MaterialProperty.MP_NORMAL)

    n_rough = mat_lib.create_material_expression(mat, unreal.MaterialExpressionConstant, -260, 260)
    n_rough.r = 0.58
    mat_lib.connect_material_property(n_rough, "", unreal.MaterialProperty.MP_ROUGHNESS)

    mat_lib.recompile_material(mat)
    assets.save_loaded_asset(mat)
    say("Built masked 2-sided palm material: " + mat_path)
    return mat

def main():
    specs = [
        ("Alexandra Palm-*/alexandra_palm_*/Textures/T_ukgkcilia_4K_B-O.png",
         "Alexandra Palm-*/alexandra_palm_*/Textures/T_ukgkcilia_4K_N.png",
         "/Game/Fab/Palms/Alexandra_Palm", "M_FabPalm_Alexandra", (1.15, 1.38, 0.90)),
        ("Tropical Palm-*/tropical_palm_*/Textures/T_rkqjj_4K_B-O.png",
         "Tropical Palm-*/tropical_palm_*/Textures/T_rkqjj_4K_N.png",
         "/Game/Fab/Palms/Tropical_Palm", "M_FabPalm_Tropical", (1.12, 1.35, 0.88)),
        ("Chinese Fan Palm-*/chinese_fan_palm_*/Textures/T_ud4geejja_4K_B-O.png",
         "Chinese Fan Palm-*/chinese_fan_palm_*/Textures/T_ud4geejja_4K_N.png",
         "/Game/Fab/Palms/Chinese_Fan_Palm", "M_FabPalm_Fan", (1.15, 1.36, 0.92)),
    ]
    for bo_pat, n_pat, folder, mname, tint in specs:
        bo_files = sorted(glob.glob(os.path.join(ROOT, bo_pat)))
        n_files = sorted(glob.glob(os.path.join(ROOT, n_pat)))
        if not bo_files or not n_files:
            say("Missing textures for " + mname)
            continue
        mat = build_palm_material(folder, mname, bo_files[0], n_files[0], tint)
        if not mat:
            continue
        count = 0
        for p in assets.list_assets(folder, recursive=True):
            obj = unreal.load_asset(p)
            if isinstance(obj, unreal.StaticMesh):
                num_mats = len(obj.get_editor_property("static_materials"))
                for slot in range(max(1, num_mats)):
                    obj.set_material(slot, mat)
                assets.save_loaded_asset(obj)
                count += 1
        say("Assigned %s to %d StaticMeshes in %s" % (mname, count, folder))
    say("PALM FIX COMPLETE!")

if __name__ == "__main__":
    main()

