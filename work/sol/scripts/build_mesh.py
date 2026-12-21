"""Sol mesh: compact Shetland body, short legs, portrait head, hooves, eyes."""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector

from lib_mesh import (
    body_ring,
    displace_region,
    ellipse_ring,
    join_objects,
    loft_rings,
    make_uv_sphere,
    shade_smooth,
    smooth_mesh,
    voxel_remesh,
)


def loft_along(name, centers_radii, n=20, up=Vector((0, 0, 1))):
    rings = []
    for i, (center, rx, rz) in enumerate(centers_radii):
        if i < len(centers_radii) - 1:
            tangent = (centers_radii[i + 1][0] - center).normalized()
        else:
            tangent = (center - centers_radii[i - 1][0]).normalized()
        axis_x = tangent.cross(up)
        if axis_x.length < 1e-4:
            axis_x = Vector((1, 0, 0))
        axis_x.normalize()
        axis_z = axis_x.cross(tangent).normalized()
        rings.append(ellipse_ring(center, axis_x, axis_z, rx, rz, n))
    return loft_rings(name, rings, True, True)


def make_ear(name, x, yaw_deg):
    # Soft pony ear: flattened cone with a rounded tip.
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=16,
        radius1=0.034,
        radius2=0.01,
        depth=0.13,
    )
    obj_mesh = bpy.data.meshes.new(name)
    bm.to_mesh(obj_mesh)
    bm.free()
    obj = bpy.data.objects.new(name, obj_mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = (x, -0.50, 1.20)
    obj.rotation_euler = (math.radians(6), 0.0, math.radians(yaw_deg))
    obj.scale = (0.95, 0.38, 1.0)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.select_set(False)
    # Round the tip a little.
    for v in obj.data.vertices:
        if v.co.z > 0.04:
            v.co.x *= 0.85
            v.co.y *= 0.85
    shade_smooth(obj)
    return obj


def shetland_parts():
    parts = []
    body_specs = [
        (0.36, 0.78, 0.10, 0.10, 0.12, 0.00),
        (0.30, 0.80, 0.20, 0.16, 0.19, 0.02),
        (0.18, 0.78, 0.235, 0.17, 0.23, 0.05),
        (0.04, 0.74, 0.25, 0.16, 0.25, 0.08),
        (-0.10, 0.74, 0.245, 0.16, 0.24, 0.06),
        (-0.22, 0.79, 0.22, 0.18, 0.21, 0.03),
        (-0.32, 0.80, 0.17, 0.16, 0.17, 0.00),
        (-0.40, 0.82, 0.12, 0.12, 0.13, 0.00),
    ]
    rings = [body_ring(y, z, rx, ru, rd, n=28, belly_flat=bf) for y, z, rx, ru, rd, bf in body_specs]
    parts.append(loft_rings("BodyCore", rings, True, True))

    parts.append(
        loft_along(
            "NeckCore",
            [
                (Vector((0.0, -0.30, 0.86)), 0.15, 0.135),
                (Vector((0.0, -0.36, 0.94)), 0.135, 0.125),
                (Vector((0.0, -0.41, 1.01)), 0.12, 0.115),
                (Vector((0.0, -0.46, 1.07)), 0.11, 0.105),
                (Vector((0.0, -0.49, 1.11)), 0.105, 0.10),
            ],
            n=22,
        )
    )

    head_path = [
        (Vector((0.0, -0.49, 1.12)), 0.10, 0.095),
        (Vector((0.0, -0.55, 1.105)), 0.105, 0.10),
        (Vector((0.0, -0.61, 1.07)), 0.10, 0.095),
        (Vector((0.0, -0.67, 1.03)), 0.082, 0.078),
        (Vector((0.0, -0.72, 1.005)), 0.068, 0.06),
        (Vector((0.0, -0.765, 0.995)), 0.058, 0.05),
    ]
    parts.append(loft_along("HeadCore", head_path, n=26, up=Vector((0, 0.12, 1))))
    parts.append(make_uv_sphere("CheekL", (0.078, -0.59, 1.045), (0.05, 0.062, 0.055), 18, 12))
    parts.append(make_uv_sphere("CheekR", (-0.078, -0.59, 1.045), (0.05, 0.062, 0.055), 18, 12))
    parts.append(make_uv_sphere("Jaw", (0.0, -0.61, 0.98), (0.072, 0.08, 0.05), 18, 12))
    parts.append(make_uv_sphere("Muzzle", (0.0, -0.735, 0.988), (0.062, 0.055, 0.05), 20, 14))
    parts.append(make_uv_sphere("Lip", (0.0, -0.75, 0.958), (0.046, 0.032, 0.024), 14, 10))
    parts.append(make_uv_sphere("BrowL", (0.07, -0.575, 1.10), (0.03, 0.028, 0.022), 12, 8))
    parts.append(make_uv_sphere("BrowR", (-0.07, -0.575, 1.10), (0.03, 0.028, 0.022), 12, 8))

    legs = {
        "FL": ((0.125, -0.27), False),
        "FR": ((-0.125, -0.27), False),
        "HL": ((0.132, 0.22), True),
        "HR": ((-0.132, 0.22), True),
    }
    for name, ((x, y), hind) in legs.items():
        if hind:
            path = [
                (Vector((x, y, 0.68)), 0.080, 0.088),
                (Vector((x, y + 0.012, 0.56)), 0.064, 0.068),
                (Vector((x, y + 0.016, 0.44)), 0.054, 0.056),
                (Vector((x, y - 0.004, 0.32)), 0.050, 0.052),
                (Vector((x, y, 0.20)), 0.048, 0.050),
                (Vector((x, y, 0.11)), 0.048, 0.050),
                (Vector((x, y - 0.008, 0.045)), 0.050, 0.052),
            ]
        else:
            path = [
                (Vector((x, y, 0.66)), 0.074, 0.082),
                (Vector((x, y, 0.54)), 0.058, 0.062),
                (Vector((x, y - 0.006, 0.42)), 0.050, 0.052),
                (Vector((x, y, 0.30)), 0.048, 0.050),
                (Vector((x, y, 0.18)), 0.046, 0.048),
                (Vector((x, y, 0.10)), 0.047, 0.049),
                (Vector((x, y - 0.006, 0.045)), 0.050, 0.052),
            ]
        parts.append(loft_along(f"Leg_{name}", path, n=16))

    parts.append(make_ear("Ear_L", 0.052, 12))
    parts.append(make_ear("Ear_R", -0.052, -12))
    return parts


def shetland_body_without_legs():
    parts = shetland_parts()
    keep = []
    for obj in parts:
        if obj.name.startswith("Leg_"):
            bpy.data.objects.remove(obj, do_unlink=True)
        else:
            keep.append(obj)
    return keep


def shetland_legs():
    legs = []
    specs = {
        "FL": ((0.125, -0.27), False),
        "FR": ((-0.125, -0.27), False),
        "HL": ((0.132, 0.22), True),
        "HR": ((-0.132, 0.22), True),
    }
    for name, ((x, y), hind) in specs.items():
        if hind:
            path = [
                (Vector((x, y, 0.78)), 0.086, 0.092),
                (Vector((x, y + 0.01, 0.62)), 0.064, 0.068),
                (Vector((x, y + 0.012, 0.48)), 0.054, 0.056),
                (Vector((x, y - 0.002, 0.34)), 0.050, 0.052),
                (Vector((x, y, 0.22)), 0.048, 0.050),
                (Vector((x, y, 0.12)), 0.047, 0.049),
                (Vector((x, y - 0.006, 0.045)), 0.050, 0.052),
            ]
        else:
            path = [
                (Vector((x, y, 0.76)), 0.080, 0.086),
                (Vector((x, y, 0.60)), 0.060, 0.064),
                (Vector((x, y - 0.004, 0.46)), 0.052, 0.054),
                (Vector((x, y, 0.32)), 0.048, 0.050),
                (Vector((x, y, 0.20)), 0.046, 0.048),
                (Vector((x, y, 0.11)), 0.046, 0.048),
                (Vector((x, y - 0.004, 0.045)), 0.050, 0.052),
            ]
        legs.append(loft_along(f"Leg_{name}", path, n=18))
    return legs


def sculpt_forms(body: bpy.types.Object) -> None:
    # Eye sockets, slightly recessed.
    displace_region(body, Vector((0.088, -0.605, 1.078)), 0.048, Vector((-0.006, 0.01, 0.0)), 1.4)
    displace_region(body, Vector((-0.088, -0.605, 1.078)), 0.048, Vector((0.006, 0.01, 0.0)), 1.4)
    # Nostrils
    displace_region(body, Vector((0.028, -0.785, 1.00)), 0.02, Vector((0.002, 0.01, -0.002)), 1.2)
    displace_region(body, Vector((-0.028, -0.785, 1.00)), 0.02, Vector((-0.002, 0.01, -0.002)), 1.2)
    # Mouth crease
    displace_region(body, Vector((0.0, -0.77, 0.955)), 0.04, Vector((0.0, 0.008, -0.004)), 1.6)
    # Withers, croup, chest
    displace_region(body, Vector((0.0, -0.22, 0.98)), 0.12, Vector((0.0, 0.0, 0.028)), 2.0)
    displace_region(body, Vector((0.0, 0.28, 0.92)), 0.13, Vector((0.0, 0.012, 0.018)), 2.0)
    displace_region(body, Vector((0.0, -0.34, 0.74)), 0.11, Vector((0.0, -0.018, -0.01)), 2.0)
    # Soft chin
    displace_region(body, Vector((0.0, -0.70, 0.95)), 0.04, Vector((0.0, -0.004, -0.006)), 1.8)


def make_hoof(name, x, y):
    """Horse hoof: wall, sole and frog. No copied underside grooves."""
    objs = []
    # Wall
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=24,
        radius1=0.046,
        radius2=0.036,
        depth=0.05,
    )
    mesh = bpy.data.meshes.new(name + "_Wall")
    bm.to_mesh(mesh)
    bm.free()
        wall = bpy.data.objects.new("Hoof_" + name + "_Wall", mesh)
    bpy.context.scene.collection.objects.link(wall)
    wall.location = (x, y, 0.025)
    # Slightly oval hoof.
    wall.scale = (0.92, 1.08, 1.0)
    bpy.context.view_layer.objects.active = wall
    wall.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    wall.select_set(False)
    shade_smooth(wall)
    objs.append(wall)

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.043, depth=0.006, location=(x, y, 0.003))
    sole = bpy.context.active_object
        sole.name = "Hoof_" + name + "_Sole"
    sole.scale = (0.92, 1.08, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    shade_smooth(sole)
    objs.append(sole)

    frog = make_uv_sphere("Hoof_" + name + "_Frog", (x, y + 0.006, 0.005), (0.012, 0.022, 0.005), 12, 8)
    objs.append(frog)
    return objs


def make_lid_shell(name, center, radius, upper=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=radius, location=center)
    obj = bpy.context.active_object
    obj.name = name
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    kill = []
    for v in bm.verts:
        if upper and v.co.z < radius * 0.28:
            kill.append(v)
        if (not upper) and v.co.z > -radius * 0.32:
            kill.append(v)
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    shade_smooth(obj)
    solid = obj.modifiers.new("LidSolid", "SOLIDIFY")
    solid.thickness = 0.0035
    solid.offset = 1.0
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=solid.name)
    obj.select_set(False)
    return obj


def make_eye(side, x):
    inward = -0.012 if x > 0 else 0.012
    center = (x + inward, -0.608, 1.076)
    eye = make_uv_sphere(f"Eye_{side}", center, (0.034, 0.032, 0.034), 32, 20)
    upper = make_lid_shell(f"LidUpper_{side}", center, 0.038, True)
    lower = make_lid_shell(f"LidLower_{side}", center, 0.037, False)
    return eye, upper, lower


def build_body_mesh():
    parts = shetland_body_without_legs() + shetland_legs()
    body = join_objects("Sol_Body", parts)
    voxel_remesh(body, 0.0075)
    smooth_mesh(body, iterations=2, factor=0.22)
    sculpt_forms(body)
    shade_smooth(body)
    body.name = "Sol_Body"
    if body.data:
        body.data.name = "Sol_Body"
    return body


def build_leg_meshes():
    legs = shetland_legs()
    for leg in legs:
        shade_smooth(leg)
        sub = leg.modifiers.new("Sub", "SUBSURF")
        sub.levels = 1
        sub.render_levels = 1
        bpy.context.view_layer.objects.active = leg
        leg.select_set(True)
        bpy.ops.object.modifier_apply(modifier=sub.name)
        leg.select_set(False)
        shade_smooth(leg)
    return legs


def hoof_positions():
    return {
        "FL": (0.125, -0.278),
        "FR": (-0.125, -0.278),
        "HL": (0.132, 0.212),
        "HR": (-0.132, 0.212),
    }
