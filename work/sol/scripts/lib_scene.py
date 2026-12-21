"""Scene helpers for the Sol pony master. Blender 5.3.1, meters, Z-up."""

from __future__ import annotations

import math
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path("/Users/johan/swingworld/work/sol")
REFS = ROOT / "refs"
PREVIEWS = ROOT / "previews"
VERSIONS = ROOT / "versions"

# Blender: Z-up, pony faces -Y. glTF/Three.js: Y-up, pony faces +Z.
FORWARD = Vector((0.0, -1.0, 0.0))
WITHERS_TARGET = 1.05


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = "METERS"
    scene.render.fps = 30
    scene.render.fps_base = 1.0
    scene.frame_start = 1
    scene.frame_end = 90
    scene.gravity = (0.0, 0.0, -9.81)


def collection(name: str, parent: bpy.types.Collection | None = None) -> bpy.types.Collection:
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def link(obj: bpy.types.Object, col: bpy.types.Collection) -> bpy.types.Object:
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def setup_collections() -> dict[str, bpy.types.Collection]:
    names = [
        "SOL_LIGHTS",
        "SOL_CAMERAS",
        "SOL_REFERENCES",
        "SOL_RIG_CONTROLS",
        "SOL_PROPS",
        "SOL_EXPORT",
        "SOL_BODY",
        "SOL_HAIR",
        "SOL_STUDIES",
        "SOL_GROUND",
    ]
    return {name: collection(name) for name in names}


def principled(name: str, color, roughness=0.55, specular=0.35, metallic=0.0) -> bpy.types.Material:
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    elif "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = specular
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mat.diffuse_color = (*color, 1.0)
    return mat


def add_light(name, type_, loc, rot, energy, color, col, size=1.0, spot_size=math.radians(50)):
    data = bpy.data.lights.new(name, type_)
    data.energy = energy
    data.color = color
    if type_ == "AREA":
        data.size = size
        data.shape = "DISK"
    if type_ == "SPOT":
        data.spot_size = spot_size
        data.shadow_soft_size = 0.12
    if type_ == "SUN":
        data.angle = math.radians(8)
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    obj.rotation_euler = rot
    col.objects.link(obj)
    return obj


def setup_studio_lights(col: bpy.types.Collection) -> None:
    add_light("Key", "AREA", (1.6, -1.8, 2.2), (math.radians(50), 0, math.radians(40)), 250, (1.0, 0.97, 0.92), col, 1.4)
    add_light("Fill", "AREA", (-1.8, -1.2, 1.4), (math.radians(70), 0, math.radians(-50)), 80, (0.82, 0.88, 1.0), col, 1.8)
    add_light("Rim", "AREA", (0.2, 2.2, 1.8), (math.radians(120), 0, math.radians(180)), 160, (1.0, 0.86, 0.7), col, 1.2)
    add_light("Top", "AREA", (0.0, 0.0, 3.2), (0, 0, 0), 40, (1, 1, 1), col, 3.0)
    world = bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.62, 0.62, 0.64, 1.0)
    bg.inputs["Strength"].default_value = 0.55


def setup_paddock_lights(col: bpy.types.Collection) -> None:
    add_light("SunWarm", "SUN", (4.0, 3.5, 6.0), (math.radians(48), 0, math.radians(140)), 4.2, (1.0, 0.86, 0.62), col)
    add_light("SkyFill", "AREA", (-2.4, -2.0, 2.4), (math.radians(65), 0, math.radians(-40)), 90, (0.55, 0.7, 1.0), col, 2.4)
    add_light("RimGold", "AREA", (0.4, 2.6, 1.6), (math.radians(115), 0, math.radians(180)), 180, (1.0, 0.78, 0.45), col, 1.4)


def add_camera(name, loc, look_at, col, ortho=False, ortho_scale=2.4, lens=50):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    data.clip_start = 0.02
    data.clip_end = 80
    if ortho:
        data.type = "ORTHO"
        data.ortho_scale = ortho_scale
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    direction = Vector(look_at) - Vector(loc)
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    col.objects.link(obj)
    return obj


def setup_cameras(col: bpy.types.Collection) -> dict[str, bpy.types.Object]:
    target = (0.0, -0.05, 0.62)
    scale = 2.15
    cams = {
        "CAM_Front": add_camera("CAM_Front", (0.0, -3.2, 0.62), target, col, True, scale),
        "CAM_Back": add_camera("CAM_Back", (0.0, 3.2, 0.62), target, col, True, scale),
        "CAM_Left": add_camera("CAM_Left", (3.2, -0.05, 0.62), target, col, True, scale),
        "CAM_Right": add_camera("CAM_Right", (-3.2, -0.05, 0.62), target, col, True, scale),
        "CAM_FrontLeft": add_camera("CAM_FrontLeft", (2.3, -2.3, 0.7), target, col, True, scale),
        "CAM_FrontRight": add_camera("CAM_FrontRight", (-2.3, -2.3, 0.7), target, col, True, scale),
        "CAM_BackLeft": add_camera("CAM_BackLeft", (2.3, 2.2, 0.7), target, col, True, scale),
        "CAM_BackRight": add_camera("CAM_BackRight", (-2.3, 2.2, 0.7), target, col, True, scale),
        "CAM_Top": add_camera("CAM_Top", (0.0, -0.05, 3.4), (0.0, -0.05, 0.0), col, True, 2.1),
        "CAM_Bottom": add_camera("CAM_Bottom", (0.0, -0.05, -2.2), (0.0, -0.05, 0.4), col, True, 2.1),
        "CAM_Portrait": add_camera("CAM_Portrait", (0.18, -1.15, 1.12), (0.0, -0.52, 1.02), col, False, lens=85),
        "CAM_PortraitFront": add_camera("CAM_PortraitFront", (0.0, -1.25, 1.08), (0.0, -0.52, 1.02), col, False, lens=85),
        "CAM_PortraitProfile": add_camera("CAM_PortraitProfile", (1.15, -0.52, 1.08), (0.0, -0.52, 1.02), col, False, lens=85),
        "CAM_Hero": add_camera("CAM_Hero", (1.55, -2.35, 0.95), (0.0, -0.1, 0.7), col, False, lens=50),
        "CAM_Feed": add_camera("CAM_Feed", (0.05, -1.55, 1.18), (0.0, -0.45, 1.05), col, False, lens=70),
    }
    # Top camera looks down; track quat can flip. Force a stable orientation.
    cams["CAM_Top"].rotation_euler = (0.0, 0.0, 0.0)
    cams["CAM_Bottom"].rotation_euler = (math.pi, 0.0, 0.0)
    bpy.context.scene.camera = cams["CAM_Hero"]
    return cams


def add_reference_planes(col: bpy.types.Collection) -> None:
    specs = [
        ("REF_Body", REFS / "01-kropp.png", (0.0, 2.6, 0.7), (math.radians(90), 0, 0), 3.4),
        ("REF_Face", REFS / "02-ansikte.png", (2.4, -0.5, 1.05), (math.radians(90), 0, math.radians(90)), 1.6),
        ("REF_Top", REFS / "03-ovan-under.png", (0.0, 0.0, -0.35), (0, 0, 0), 2.2),
        ("REF_Breeds", REFS / "04-raser.png", (-2.6, 0.0, 0.8), (math.radians(90), 0, math.radians(-90)), 2.4),
        ("REF_Paddock", REFS / "ponnyhagen.png", (0.0, -3.4, 1.1), (math.radians(90), 0, math.radians(180)), 3.2),
        ("REF_Feed", REFS / "matning.png", (-2.4, -1.6, 1.15), (math.radians(90), 0, math.radians(-50)), 1.8),
    ]
    for name, path, loc, rot, size in specs:
        if not path.exists():
            continue
        img = bpy.data.images.load(str(path))
        bpy.ops.mesh.primitive_plane_add(size=size, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.hide_render = True
        obj.hide_viewport = False
        mat = bpy.data.materials.new(name + "_Mat")
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        emit = nt.nodes.new("ShaderNodeEmission")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
        obj.data.materials.append(mat)
        obj["sol_reference"] = True
        link(obj, col)


def add_ground(col: bpy.types.Collection) -> bpy.types.Object:
    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "Ground"
    mat = principled("Ground", (0.42, 0.43, 0.44), roughness=0.9)
    ground.data.materials.append(mat)
    link(ground, col)
    return ground


def configure_cycles(samples=64, res=(1280, 960), transparent=False) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = True
    scene.view_settings.view_transform = "Filmic"
    scene.view_settings.look = "Medium Contrast"


def render_cam(cam: bpy.types.Object, path: Path, samples=48, res=(1280, 960)) -> None:
    scene = bpy.context.scene
    configure_cycles(samples=samples, res=res)
    scene.camera = cam
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
