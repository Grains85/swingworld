"""Loose feed props and a golf ball for MouthSocket tests. Not exported."""

from __future__ import annotations

import bpy

from lib_scene import principled


def build_props():
    objs = []
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.045, location=(0.0, -0.82, 0.97))
    ball = bpy.context.active_object
    ball.name = "Prop_Ball"
    ball.data.materials.append(principled("PropBall", (0.92, 0.92, 0.9), roughness=0.4))
    objs.append(ball)

    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.05, location=(0.12, -0.82, 0.97))
    apple = bpy.context.active_object
    apple.name = "Prop_Apple"
    apple.scale = (1.0, 0.95, 0.92)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    apple.data.materials.append(principled("PropApple", (0.7, 0.08, 0.06), roughness=0.35))
    objs.append(apple)

    bpy.ops.mesh.primitive_cone_add(radius1=0.022, radius2=0.008, depth=0.16, location=(-0.12, -0.84, 0.97))
    carrot = bpy.context.active_object
    carrot.name = "Prop_Carrot"
    carrot.rotation_euler = (1.2, 0, 0.3)
    carrot.data.materials.append(principled("PropCarrot", (0.9, 0.38, 0.08), roughness=0.45))
    objs.append(carrot)
    return objs
