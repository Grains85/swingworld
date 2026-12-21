"""Mesh construction helpers for Sol."""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector


def new_mesh_object(name: str, bm: bmesh.types.BMesh) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def shade_smooth(obj: bpy.types.Object) -> None:
    mesh = obj.data
    for poly in mesh.polygons:
        poly.use_smooth = True
    if hasattr(mesh, "use_auto_smooth"):
        mesh.use_auto_smooth = True
        mesh.auto_smooth_angle = math.radians(60)


def apply_modifiers(obj: bpy.types.Object) -> None:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            pass
    obj.select_set(False)


def loft_rings(name: str, rings: list[list[Vector]], cap_start=True, cap_end=True) -> bpy.types.Object:
    bm = bmesh.new()
    loops = []
    for ring in rings:
        loops.append([bm.verts.new(v) for v in ring])
    bm.verts.ensure_lookup_table()
    n = len(rings[0])
    for i in range(len(loops) - 1):
        a, b = loops[i], loops[i + 1]
        for k in range(n):
            k2 = (k + 1) % n
            bm.faces.new((a[k], a[k2], b[k2], b[k]))
    if cap_start:
        bm.faces.new(list(reversed(loops[0])))
    if cap_end:
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_mesh_object(name, bm)
    shade_smooth(obj)
    return obj


def ellipse_ring(center: Vector, axis_x: Vector, axis_z: Vector, rx: float, rz: float, n: int = 20) -> list[Vector]:
    pts = []
    ax = axis_x.normalized()
    az = axis_z.normalized()
    for i in range(n):
        a = 2.0 * math.pi * i / n
        pts.append(center + ax * (math.cos(a) * rx) + az * (math.sin(a) * rz))
    return pts


def body_ring(y: float, z: float, rx: float, rz_up: float, rz_down: float, n: int = 24, belly_flat=0.0) -> list[Vector]:
    pts = []
    for i in range(n):
        a = 2.0 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        # Flatten the topline slightly and keep a round belly.
        up = rz_up * (0.92 + 0.08 * abs(c))
        down = rz_down * (1.0 - belly_flat * max(0.0, -s))
        rz = up if s >= 0 else down
        x = rx * c * (1.0 - 0.06 * max(0.0, s))
        pts.append(Vector((x, y, z + rz * s)))
    return pts


def make_uv_sphere(name: str, loc, scale, segments=24, rings=16) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    shade_smooth(obj)
    return obj


def make_cone(name, loc, rot, r1, r2, depth, verts=16) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    shade_smooth(obj)
    return obj


def join_objects(name: str, objects: list[bpy.types.Object]) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


def voxel_remesh(obj: bpy.types.Object, voxel=0.012) -> None:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mod = obj.modifiers.new("Voxel", "REMESH")
    mod.mode = "VOXEL"
    mod.voxel_size = voxel
    mod.adaptivity = 0.0
    bpy.ops.object.modifier_apply(modifier=mod.name)
    shade_smooth(obj)
    obj.select_set(False)


def smooth_mesh(obj: bpy.types.Object, iterations=8, factor=0.5) -> None:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mod = obj.modifiers.new("Smooth", "SMOOTH")
    mod.iterations = iterations
    mod.factor = factor
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)


def quadriflow(obj: bpy.types.Object, faces=12000) -> None:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    try:
        bpy.ops.object.quadriflow_remesh(target_faces=faces, use_mesh_symmetry=True, use_preserve_sharp=False, use_preserve_boundary=False, preserve_attributes=False, smooth_normals=True, mode="FACES")
    except Exception as exc:
        print("quadriflow failed", exc)
    shade_smooth(obj)
    obj.select_set(False)


def subdivide(obj: bpy.types.Object, levels=1) -> None:
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    apply_modifiers(obj)
    shade_smooth(obj)


def displace_region(obj: bpy.types.Object, center: Vector, radius: float, delta: Vector, falloff=2.0) -> None:
    mesh = obj.data
    for v in mesh.vertices:
        d = (v.co - center).length
        if d >= radius:
            continue
        w = (1.0 - d / radius) ** falloff
        v.co += delta * w
    mesh.update()
