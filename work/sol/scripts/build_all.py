"""Assemble Sol master, studies, GLB export and first preview set."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

from build_anim import build_animations  # noqa: E402
from build_hair import build_hair  # noqa: E402
from build_look import add_nostrils, make_materials, paint_body, paint_hair, paint_leg  # noqa: E402
from build_mesh import build_body_mesh, build_leg_meshes, hoof_positions, make_eye, make_hoof  # noqa: E402
from build_look import paint_leg  # noqa: E402
from build_props import build_props  # noqa: E402
from build_rig import add_jaw_shape_key, add_lid_shape_keys, bind_mesh, create_armature  # noqa: E402
from lib_scene import (  # noqa: E402
    PREVIEWS,
    ROOT,
    VERSIONS,
    add_ground,
    add_reference_planes,
    link,
    render_cam,
    reset_scene,
    setup_cameras,
    setup_collections,
    setup_paddock_lights,
    setup_studio_lights,
)


EXPORT_PREFIXES = (
    "Sol_Body",
    "Leg_",
    "Hoof_",
    "Eye_",
    "LidUpper_",
    "LidLower_",
    "ManeLock",
    "Forelock_",
    "TailLock_",
    "Nostril_",
    "Sol_Armature",
)


def is_export(obj):
    return obj.name.startswith(EXPORT_PREFIXES) or obj.name == "Sol_Armature"


def triangle_count(objects):
    total = 0
    for obj in objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
    return total


def save_master(path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(path))


def export_glb(path: Path, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
        obj.hide_set(False)
        obj.hide_render = False
    bpy.context.view_layer.objects.active = objects[0]
    path.parent.mkdir(parents=True, exist_ok=True)
    kwargs = dict(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_nla_strips=True,
        export_morph=True,
        export_skins=True,
        export_apply=False,
        export_yup=True,
    )
    try:
        bpy.ops.export_scene.gltf(**kwargs)
    except TypeError:
        # Blender 5 may rename a few flags.
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True)


def make_study(name, scale, loc, mats, hair_style, note):
    body = build_body_mesh()
    body.name = f"STUDY_{name}_Body"
    body.scale = scale
    body.location = loc
    paint_body(body, mats)
    legs = []
    _, locks = build_hair(hair_style)
    for lock in locks:
        lock.name = f"STUDY_{name}_{lock.name}"
        lock.scale = scale
        lock.location = loc
        paint_hair(lock, mats)
    empty = bpy.data.objects.new(f"STUDY_{name}", None)
    empty.location = loc
    empty["sketch"] = True
    empty["note"] = note
    bpy.context.scene.collection.objects.link(empty)
    return [body, *legs, *locks, empty]


def aim_portraits(cams):
    for cam_name, loc, target in (
        ("CAM_Portrait", (0.28, -1.20, 1.12), (0.0, -0.62, 1.05)),
        ("CAM_PortraitFront", (0.0, -1.28, 1.06), (0.0, -0.62, 1.04)),
        ("CAM_PortraitProfile", (1.20, -0.60, 1.08), (0.0, -0.60, 1.05)),
        ("CAM_Feed", (0.05, -1.45, 1.14), (0.0, -0.55, 1.04)),
        ("CAM_Hero", (1.55, -2.35, 0.92), (0.0, -0.08, 0.68)),
    ):
        cam = cams[cam_name]
        cam.location = loc
        cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def build():
    reset_scene()
    cols = setup_collections()
    setup_studio_lights(cols["SOL_LIGHTS"])
    cams = setup_cameras(cols["SOL_CAMERAS"])
    aim_portraits(cams)
    add_reference_planes(cols["SOL_REFERENCES"])
    add_ground(cols["SOL_GROUND"])
    mats = make_materials()

    body = build_body_mesh()
    paint_body(body, mats)
    link(body, cols["SOL_EXPORT"])
    legs = []

    hooves = []
    for name, (x, y) in hoof_positions().items():
        for obj in make_hoof(name, x, y):
            obj.data.materials.append(mats["hoof"])
            link(obj, cols["SOL_EXPORT"])
            hooves.append(obj)

    eyes = []
    lids = []
    for side, x in (("L", 0.098), ("R", -0.098)):
        eye, upper, lower = make_eye(side, x)
        eye.data.materials.append(mats["iris"])
        upper.data.materials.append(mats["lid"])
        lower.data.materials.append(mats["lid"])
        link(eye, cols["SOL_EXPORT"])
        link(upper, cols["SOL_EXPORT"])
        link(lower, cols["SOL_EXPORT"])
        eyes.append(eye)
        lids.extend([upper, lower])
        add_lid_shape_keys(upper)
        add_lid_shape_keys(lower)

    nostrils = add_nostrils(mats)
    for obj in nostrils:
        link(obj, cols["SOL_EXPORT"])

    curves, locks = build_hair("sol_left_fall")
    for curve in curves:
        curve.hide_render = True
        link(curve, cols["SOL_HAIR"])
    for lock in locks:
        paint_hair(lock, mats)
        link(lock, cols["SOL_EXPORT"])

    add_jaw_shape_key(body)

    arm = create_armature()
    link(arm, cols["SOL_EXPORT"])
    bind_mesh(body, arm)
    for leg in legs:
        bind_mesh(leg, arm)
    hoof_bones = {
        "FL": "FrontHoof.L",
        "FR": "FrontHoof.R",
        "HL": "BackHoof.L",
        "HR": "BackHoof.R",
    }
    for obj in hooves:
        key = obj.name.split("_")[1]
        bind_mesh(obj, arm, hoof_bones[key])
    bind_mesh(eyes[0], arm, "Eye.L")
    bind_mesh(eyes[1], arm, "Eye.R")
    bind_mesh(lids[0], arm, "Lid.L")
    bind_mesh(lids[1], arm, "Lid.L")
    bind_mesh(lids[2], arm, "Lid.R")
    bind_mesh(lids[3], arm, "Lid.R")
    for obj in nostrils:
        bind_mesh(obj, arm, "Head")
    for lock in locks:
        if lock.name.startswith("Tail"):
            bind_mesh(lock, arm, "Tail1")
        elif lock.name.startswith("Forelock"):
            bind_mesh(lock, arm, "Forelock")
        else:
            bind_mesh(lock, arm, "Mane1")

    clips = build_animations(arm, lids, body)

    props = build_props()
    for obj in props:
        link(obj, cols["SOL_PROPS"])

    # Studies sit beside Sol and are marked as sketches.
    studies = []
    studies += make_study(
        "Warmblood",
        (0.92, 1.15, 1.38),
        (1.6, 0.0, 0.0),
        mats,
        "short_even",
        "Skiss: langbent varmblod. Inte en fardig karaktar.",
    )
    studies += make_study(
        "Ardenner",
        (1.28, 1.12, 1.08),
        (-1.7, 0.0, 0.0),
        mats,
        "short_even",
        "Skiss: bred ardenner. Inte en fardig karaktar.",
    )
    studies += make_study(
        "SolManeSwap",
        (1.0, 1.0, 1.0),
        (0.0, 1.8, 0.0),
        mats,
        "short_even",
        "Skiss: manbyte pa Sol utan att andra originalet.",
    )
    for obj in studies:
        link(obj, cols["SOL_STUDIES"])
        obj.hide_render = True

    export_objs = [obj for obj in bpy.data.objects if is_export(obj)]
    tris = triangle_count(export_objs)
    stats = {
        "triangles": tris,
        "exportObjects": [o.name for o in export_objs],
        "clips": clips,
        "bones": [b.name for b in arm.data.bones],
        "materials": [m.name for m in mats.values()],
    }
    (ROOT / "export_stats.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")
    print("STATS", json.dumps(stats))

    master = ROOT / "Sol_Master.blend"
    save_master(VERSIONS / "v05_lookdev.blend")
    save_master(master)

    # Hide studies and refs already hidden from render.
    export_glb(ROOT / "Sol_Game.glb", export_objs)

    for obj in props:
        obj.hide_render = True
    ground = bpy.data.objects.get("Ground")

    out = PREVIEWS
    render_cam(cams["CAM_Left"], out / "studio_left.png", samples=32, res=(1280, 960))
    render_cam(cams["CAM_Front"], out / "studio_front.png", samples=32, res=(1280, 960))
    render_cam(cams["CAM_Right"], out / "studio_right.png", samples=32, res=(1280, 960))
    render_cam(cams["CAM_Back"], out / "studio_back.png", samples=32, res=(1280, 960))
    render_cam(cams["CAM_Hero"], out / "studio_hero.png", samples=40, res=(1600, 1200))
    render_cam(cams["CAM_Portrait"], out / "studio_portrait.png", samples=40, res=(1200, 1200))
    render_cam(cams["CAM_PortraitFront"], out / "studio_face_front.png", samples=40, res=(1200, 1200))
    render_cam(cams["CAM_PortraitProfile"], out / "studio_face_profile.png", samples=40, res=(1200, 1200))
    render_cam(cams["CAM_Top"], out / "studio_top.png", samples=28, res=(1280, 960))
    if ground:
        ground.hide_render = True
    cams["CAM_Bottom"].location = (0.0, -0.05, -1.6)
    cams["CAM_Bottom"].rotation_euler = (3.14159, 0.0, 0.0)
    render_cam(cams["CAM_Bottom"], out / "studio_bottom.png", samples=28, res=(1280, 960))
    if ground:
        ground.hide_render = False
    render_cam(cams["CAM_FrontLeft"], out / "studio_fl.png", samples=28, res=(1280, 960))
    render_cam(cams["CAM_FrontRight"], out / "studio_fr.png", samples=28, res=(1280, 960))
    render_cam(cams["CAM_BackLeft"], out / "studio_bl.png", samples=28, res=(1280, 960))
    render_cam(cams["CAM_BackRight"], out / "studio_br.png", samples=28, res=(1280, 960))

    # Warm paddock-like rim light pass.
    for obj in list(cols["SOL_LIGHTS"].objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    setup_paddock_lights(cols["SOL_LIGHTS"])
    render_cam(cams["CAM_Hero"], out / "paddock_hero.png", samples=40, res=(1600, 1200))
    for obj in props:
        obj.hide_render = False
    render_cam(cams["CAM_Feed"], out / "paddock_feed.png", samples=40, res=(1400, 1000))

    print("MASTER", master)
    print("GLB", ROOT / "Sol_Game.glb")


if __name__ == "__main__":
    build()
