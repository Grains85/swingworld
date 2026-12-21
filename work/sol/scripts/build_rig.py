"""Control-friendly deform armature with the bone names the game looks up."""

from __future__ import annotations

import bpy
from mathutils import Vector


BONES = [
    # name, head, tail, parent
    ("Root", (0, 0, 0.0), (0, 0, 0.12), None),
    ("Back", (0, 0.02, 0.78), (0, -0.10, 0.80), "Root"),
    ("Torso", (0, -0.10, 0.80), (0, -0.24, 0.82), "Back"),
    ("Neck1", (0, -0.30, 0.88), (0, -0.38, 0.98), "Torso"),
    ("Neck2", (0, -0.38, 0.98), (0, -0.46, 1.08), "Neck1"),
    ("Head", (0, -0.46, 1.08), (0, -0.62, 1.06), "Neck2"),
    ("Jaw", (0, -0.60, 0.99), (0, -0.72, 0.96), "Head"),
    ("Ear1.L", (0.05, -0.50, 1.16), (0.06, -0.50, 1.26), "Head"),
    ("Ear1.R", (-0.05, -0.50, 1.16), (-0.06, -0.50, 1.26), "Head"),
    ("Eye.L", (0.086, -0.608, 1.076), (0.086, -0.64, 1.076), "Head"),
    ("Eye.R", (-0.086, -0.608, 1.076), (-0.086, -0.64, 1.076), "Head"),
    ("Lid.L", (0.086, -0.608, 1.090), (0.086, -0.63, 1.090), "Head"),
    ("Lid.R", (-0.086, -0.608, 1.090), (-0.086, -0.63, 1.090), "Head"),
    ("MouthSocket", (0, -0.76, 0.97), (0, -0.80, 0.97), "Head"),
    ("Tail1", (0, 0.34, 0.84), (0, 0.38, 0.74), "Back"),
    ("Tail2", (0, 0.38, 0.74), (0, 0.40, 0.60), "Tail1"),
    ("Tail3", (0, 0.40, 0.60), (0, 0.42, 0.44), "Tail2"),
    ("Mane1", (0.02, -0.42, 1.12), (0.08, -0.40, 0.96), "Neck2"),
    ("Mane2", (0.08, -0.40, 0.96), (0.12, -0.38, 0.80), "Mane1"),
    ("Forelock", (0.0, -0.50, 1.16), (0.02, -0.58, 1.08), "Head"),
    ("FrontShoulder.L", (0.10, -0.26, 0.74), (0.125, -0.27, 0.60), "Torso"),
    ("FrontUpperLeg.L", (0.125, -0.27, 0.60), (0.125, -0.27, 0.40), "FrontShoulder.L"),
    ("FrontLowerLeg.L", (0.125, -0.27, 0.40), (0.125, -0.275, 0.12), "FrontUpperLeg.L"),
    ("FrontHoof.L", (0.125, -0.275, 0.12), (0.125, -0.278, 0.02), "FrontLowerLeg.L"),
    ("FrontShoulder.R", (-0.10, -0.26, 0.74), (-0.125, -0.27, 0.60), "Torso"),
    ("FrontUpperLeg.R", (-0.125, -0.27, 0.60), (-0.125, -0.27, 0.40), "FrontShoulder.R"),
    ("FrontLowerLeg.R", (-0.125, -0.27, 0.40), (-0.125, -0.275, 0.12), "FrontUpperLeg.R"),
    ("FrontHoof.R", (-0.125, -0.275, 0.12), (-0.125, -0.278, 0.02), "FrontLowerLeg.R"),
    ("BackShoulder.L", (0.10, 0.20, 0.76), (0.132, 0.22, 0.60), "Back"),
    ("BackLeg.L", (0.132, 0.22, 0.60), (0.132, 0.23, 0.42), "BackShoulder.L"),
    ("BackUpperLeg.L", (0.132, 0.23, 0.42), (0.132, 0.22, 0.26), "BackLeg.L"),
    ("BackLowerLeg.L", (0.132, 0.22, 0.26), (0.132, 0.215, 0.12), "BackUpperLeg.L"),
    ("BackHoof.L", (0.132, 0.215, 0.12), (0.132, 0.212, 0.02), "BackLowerLeg.L"),
    ("BackShoulder.R", (-0.10, 0.20, 0.76), (-0.132, 0.22, 0.60), "Back"),
    ("BackLeg.R", (-0.132, 0.22, 0.60), (-0.132, 0.23, 0.42), "BackShoulder.R"),
    ("BackUpperLeg.R", (-0.132, 0.23, 0.42), (-0.132, 0.22, 0.26), "BackLeg.R"),
    ("BackLowerLeg.R", (-0.132, 0.22, 0.26), (-0.132, 0.215, 0.12), "BackUpperLeg.R"),
    ("BackHoof.R", (-0.132, 0.215, 0.12), (-0.132, 0.212, 0.02), "BackLowerLeg.R"),
]


def create_armature():
    arm_data = bpy.data.armatures.new("Sol_Armature")
    arm_obj = bpy.data.objects.new("Sol_Armature", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    edit = arm_data.edit_bones
    created = {}
    for name, head, tail, parent in BONES:
        bone = edit.new(name)
        bone.head = Vector(head)
        bone.tail = Vector(tail)
        if parent:
            bone.parent = created[parent]
        created[name] = bone
    bpy.ops.object.mode_set(mode="OBJECT")
    arm_obj.show_in_front = True
    return arm_obj


def bind_mesh(obj, arm, bone_name=None):
    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    if bone_name:
        vg = obj.vertex_groups.new(name=bone_name)
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    except Exception as exc:
        print("auto weights failed", obj.name, exc)
        # Fallback: nearest-bone weights.
        _nearest_weights(obj, arm)


def _nearest_weights(obj, arm):
    bones = [(b.name, arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones]
    groups = {name: obj.vertex_groups.new(name=name) for name, _, _ in bones}
    for v in obj.data.vertices:
        p = obj.matrix_world @ v.co
        best = min(bones, key=lambda b: _dist_point_segment(p, b[1], b[2]))
        groups[best[0]].add([v.index], 1.0, "REPLACE")


def _dist_point_segment(p, a, b):
    ab = b - a
    t = 0.0 if ab.length_squared == 0 else max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


def add_lid_shape_keys(lid, close_axis="Z", amount=-0.028):
    if lid.data.shape_keys is None:
        lid.shape_key_add(name="Basis")
    key = lid.shape_key_add(name="Blink")
    for i, v in enumerate(lid.data.vertices):
        key.data[i].co = v.co.copy()
        key.data[i].co.z += amount if "Upper" in lid.name else -amount * 0.7


def add_jaw_shape_key(body):
    if body.data.shape_keys is None:
        body.shape_key_add(name="Basis")
    jaw = body.shape_key_add(name="JawOpen")
    chew = body.shape_key_add(name="Chew")
    for i, v in enumerate(body.data.vertices):
        jaw.data[i].co = v.co.copy()
        chew.data[i].co = v.co.copy()
        if v.co.y < -0.62 and v.co.z < 0.99:
            jaw.data[i].co.z -= 0.018
            jaw.data[i].co.y -= 0.006
            chew.data[i].co.x += 0.004 if v.co.x >= 0 else -0.004
