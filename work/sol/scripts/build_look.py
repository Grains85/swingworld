"""Materials, blaze, socks and simple coat variation for Sol."""

from __future__ import annotations

import bpy
from mathutils import Vector

from lib_scene import principled


COPPER = (0.55, 0.22, 0.07)
BELLY = (0.70, 0.38, 0.16)
BLAZE = (0.94, 0.91, 0.86)
MUZZLE = (0.88, 0.60, 0.52)
SOCK = (0.91, 0.85, 0.72)
HOOF = (0.08, 0.06, 0.05)
MANE = (0.86, 0.74, 0.48)
MANE_ROOT = (0.62, 0.42, 0.18)
IRIS = (0.18, 0.08, 0.04)
SCLERA = (0.93, 0.90, 0.84)


def make_materials():
    return {
        "coat": principled("Sol_Coat", COPPER, roughness=0.62),
        "belly": principled("Sol_Belly", BELLY, roughness=0.64),
        "blaze": principled("Sol_Blaze", BLAZE, roughness=0.58),
        "muzzle": principled("Sol_Muzzle", MUZZLE, roughness=0.48),
        "sock": principled("Sol_Sock", SOCK, roughness=0.60),
        "hoof": principled("Sol_Hoof", HOOF, roughness=0.38),
        "mane": principled("Sol_Mane", MANE, roughness=0.42),
        "iris": principled("Sol_Iris", IRIS, roughness=0.18, specular=0.7),
        "lid": principled("Sol_Lid", COPPER, roughness=0.55),
        "nostril": principled("Sol_Nostril", (0.22, 0.10, 0.08), roughness=0.4),
    }


def _ensure_slots(obj, mats):
    obj.data.materials.clear()
    for mat in mats:
        obj.data.materials.append(mat)


def _mix_coat_material(mats):
    mat = mats["coat"]
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "CoatColor"
    bsdf.inputs["Roughness"].default_value = 0.62
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def _blaze_weight(c: Vector) -> float:
    if c.y > -0.52 or c.z < 0.97:
        return 0.0
    # Wide on the forehead, narrow mid-face, wider toward the peach muzzle.
    if c.z > 1.08:
        width = 0.042
    elif c.y < -0.70:
        width = 0.038
    else:
        width = 0.018
    edge = width - abs(c.x)
    if edge <= 0:
        return 0.0
    return min(1.0, edge / 0.012)


def paint_body(body, mats):
    coat = _mix_coat_material(mats)
    _ensure_slots(body, [coat])
    mesh = body.data
    attr = mesh.color_attributes.get("CoatColor") or mesh.color_attributes.new("CoatColor", "FLOAT_COLOR", "POINT")
    for i, v in enumerate(mesh.vertices):
        c = v.co
        col = list(COPPER)
        if c.z < 0.64 and abs(c.x) < 0.18 and -0.30 < c.y < 0.30:
            col = list(BELLY)
        if c.z < 0.20 and abs(c.x) > 0.06:
            col = list(SOCK)
        blaze = _blaze_weight(c)
        if blaze > 0:
            target = MUZZLE if c.y < -0.72 and c.z < 1.02 else BLAZE
            col = [col[k] * (1 - blaze) + target[k] * blaze for k in range(3)]
        attr.data[i].color = (*col, 1.0)


def paint_leg(leg, mats):
    _ensure_slots(leg, [mats["coat"], mats["sock"]])
    for poly in leg.data.polygons:
        z = sum(leg.data.vertices[i].co.z for i in poly.vertices) / len(poly.vertices)
        poly.material_index = 1 if z < 0.20 else 0


def paint_hair(obj, mats):
    _ensure_slots(obj, [mats["mane"]])
    # Honey roots via vertex colors for master preview; glTF can keep the mane material.
    mesh = obj.data
    if not mesh.vertex_colors:
        mesh.vertex_colors.new(name="RootTip")
    # Blender 5 uses color attributes.
    attr = mesh.color_attributes.get("RootTip") or mesh.color_attributes.new("RootTip", "FLOAT_COLOR", "POINT")
    zs = [v.co.z for v in mesh.vertices]
    zmin, zmax = min(zs), max(zs)
    span = max(zmax - zmin, 1e-4)
    for i, v in enumerate(mesh.vertices):
        t = (v.co.z - zmin) / span  # 1 at top/root-ish for hanging hair? hanging hair root is high z
        honey = 1.0 - t
        col = (
            MANE[0] * t + MANE_ROOT[0] * honey,
            MANE[1] * t + MANE_ROOT[1] * honey,
            MANE[2] * t + MANE_ROOT[2] * honey,
            1.0,
        )
        attr.data[i].color = col


def add_nostrils(mats):
    objs = []
    for side, x in (("L", 0.026), ("R", -0.026)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.012, location=(x, -0.782, 0.998))
        obj = bpy.context.active_object
        obj.name = f"Nostril_{side}"
        obj.scale = (0.7, 0.45, 0.55)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        obj.data.materials.append(mats["nostril"])
        objs.append(obj)
    return objs
