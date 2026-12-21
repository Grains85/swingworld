"""Mane, forelock and tail as editable curves plus realtime lock meshes."""

from __future__ import annotations

import math

import bpy
from mathutils import Vector


def _curve_object(name, points, bevel=0.012):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = bevel
    curve.bevel_resolution = 2
    curve.resolution_u = 8
    spline = curve.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for i, p in enumerate(points):
        spline.points[i].co = (p[0], p[1], p[2], 1.0)
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(points))
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _lock_mesh(name, points, width=0.028, flatten=0.35):
    """Tapered ribbon lock for realtime. points go root -> tip."""
    mesh = bpy.data.meshes.new(name)
    verts = []
    faces = []
    n = len(points)
    for i, p in enumerate(points):
        t = i / max(n - 1, 1)
        w = width * (1.0 - 0.72 * t)
        if i < n - 1:
            tangent = (Vector(points[i + 1]) - Vector(p)).normalized()
        else:
            tangent = (Vector(p) - Vector(points[i - 1])).normalized()
        side = tangent.cross(Vector((0, 0, 1)))
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        up = side.cross(tangent).normalized()
        c = Vector(p)
        verts.append(c + side * w + up * w * flatten)
        verts.append(c - side * w + up * w * flatten)
        verts.append(c - side * w - up * w * flatten)
        verts.append(c + side * w - up * w * flatten)
    for i in range(n - 1):
        a = i * 4
        b = (i + 1) * 4
        for k in range(4):
            k2 = (k + 1) % 4
            faces.append((a + k, a + k2, b + k2, b + k))
    faces.append((0, 1, 2, 3))
    last = (n - 1) * 4
    faces.append((last + 3, last + 2, last + 1, last))
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def _arc(start, end, lift, n=7, sway=0.0):
    pts = []
    for i in range(n):
        t = i / (n - 1)
        p = Vector(start).lerp(Vector(end), t)
        p.z += math.sin(t * math.pi) * lift
        p.x += math.sin(t * math.pi) * sway
        pts.append(p)
    return pts


def build_hair(style="sol_left_fall"):
    """Return curve objects (master) and mesh locks (export)."""
    curves = []
    meshes = []

    # Crest roots from poll to withers. Most locks fall to Sol's left (+X).
    roots = []
    for i in range(14):
        t = i / 13
        y = -0.50 + t * 0.30
        z = 1.16 - t * 0.14
        roots.append(Vector((0.0, y, z)))

    left_bias = 0.78 if style == "sol_left_fall" else 0.5
    for i, root in enumerate(roots):
        side = 1.0 if (i / 13) < left_bias else -1.0
        if style == "short_even":
            side = 1.0 if i % 2 == 0 else -1.0
        length = 0.22 + 0.08 * math.sin(i * 0.7)
        end = Vector((side * (0.12 + 0.05 * (i % 3)), root.y + 0.04, root.z - length))
        pts = _arc(root, end, lift=0.05, n=9, sway=side * 0.06)
        c = _curve_object(f"HairCurve_Mane_{i:02d}", pts, bevel=0.008)
        m = _lock_mesh(f"ManeLock_{i:02d}", pts, width=0.016, flatten=0.28)
        curves.append(c)
        meshes.append(m)

    # Extra left-side volume.
    if style == "sol_left_fall":
        for i in range(8):
            root = Vector((0.04, -0.46 + i * 0.035, 1.12 - i * 0.02))
            end = Vector((0.16, -0.42 + i * 0.03, 0.78 - i * 0.015))
            pts = _arc(root, end, lift=0.04, n=8, sway=0.04)
            curves.append(_curve_object(f"HairCurve_ManeL_{i:02d}", pts, bevel=0.008))
            meshes.append(_lock_mesh(f"ManeLockL_{i:02d}", pts, width=0.018, flatten=0.28))

    # Forelock: parted so the eyes stay visible when the head lowers.
    for i, x in enumerate((-0.035, -0.012, 0.012, 0.04, 0.07)):
        root = Vector((x * 0.4, -0.50, 1.18))
        end = Vector((x, -0.60, 1.08 if abs(x) > 0.03 else 1.10))
        pts = _arc(root, end, lift=0.025, n=6, sway=x * 0.4)
        curves.append(_curve_object(f"HairCurve_Fore_{i:02d}", pts, bevel=0.009))
        meshes.append(_lock_mesh(f"Forelock_{i:02d}", pts, width=0.020))

    # Tail
    for i in range(12):
        x = -0.05 + i * 0.009
        root = Vector((x * 0.3, 0.36, 0.86))
        end = Vector((x, 0.42 + 0.02 * math.sin(i), 0.38 - 0.02 * (i % 3)))
        pts = _arc(root, end, lift=0.02, n=8, sway=x)
        curves.append(_curve_object(f"HairCurve_Tail_{i:02d}", pts, bevel=0.009))
        meshes.append(_lock_mesh(f"TailLock_{i:02d}", pts, width=0.016, flatten=0.3))

    return curves, meshes
