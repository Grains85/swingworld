"""Named animation clips for Sol. 30 fps, in-place gaits."""

from __future__ import annotations

import math

import bpy


def _ensure_action(arm, name):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = action
    return action


def _key(arm, bone, frame, rot=None, loc=None):
    pb = arm.pose.bones[bone]
    pb.rotation_mode = "XYZ"
    if rot is not None:
        pb.rotation_euler = rot
        pb.keyframe_insert("rotation_euler", frame=frame)
    if loc is not None:
        pb.location = loc
        pb.keyframe_insert("location", frame=frame)


def _reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)


def _blink_keys(body_lids, frames_closed):
    for lid in body_lids:
        if not lid.data.shape_keys:
            continue
        key = lid.data.shape_keys.key_blocks.get("Blink")
        if not key:
            continue
        key.value = 0.0
        key.keyframe_insert("value", frame=1)
        for f in frames_closed:
            key.value = 0.0
            key.keyframe_insert("value", frame=f - 2)
            key.value = 1.0
            key.keyframe_insert("value", frame=f)
            key.value = 0.0
            key.keyframe_insert("value", frame=f + 2)


def _jaw_keys(body, frames):
    if not body.data.shape_keys:
        return
    jaw = body.data.shape_keys.key_blocks.get("JawOpen")
    chew = body.data.shape_keys.key_blocks.get("Chew")
    if jaw:
        jaw.value = 0
        jaw.keyframe_insert("value", frame=1)
    if chew:
        chew.value = 0
        chew.keyframe_insert("value", frame=1)
    for frame, jv, cv in frames:
        if jaw:
            jaw.value = jv
            jaw.keyframe_insert("value", frame=frame)
        if chew:
            chew.value = cv
            chew.keyframe_insert("value", frame=frame)


def make_idle(arm, lids, body):
    _ensure_action(arm, "Idle")
    _reset_pose(arm)
    for f, breath, sway in ((1, 0.0, 0.0), (20, 0.012, 0.01), (40, 0.0, 0.0), (60, 0.012, -0.01), (80, 0.0, 0.0)):
        _key(arm, "Back", f, rot=(breath * 0.4, 0, sway), loc=(sway * 0.4, 0, breath))
        _key(arm, "Torso", f, rot=(breath * 0.3, 0, -sway * 0.5))
        _key(arm, "Neck1", f, rot=(0.02 + breath, 0, sway * 0.4))
        _key(arm, "Head", f, rot=(0.01, 0, 0))
        _key(arm, "Tail1", f, rot=(0.05, 0, sway * 1.5))
        _key(arm, "Ear1.L", f, rot=(0.02 * math.sin(f * 0.2), 0, 0.03))
        _key(arm, "Ear1.R", f, rot=(0.02 * math.sin(f * 0.2 + 0.4), 0, -0.03))
        _key(arm, "Mane1", f, rot=(0.02, 0, sway))
    _blink_keys(lids, [28, 64])
    bpy.context.scene.frame_end = max(bpy.context.scene.frame_end, 80)


def make_idle_2(arm, lids):
    _ensure_action(arm, "Idle_2")
    _reset_pose(arm)
    keys = [
        (1, 0, 0, 0),
        (12, 0.08, 0.12, 0.18),
        (28, 0.10, 0.16, 0.22),
        (40, 0.02, 0.04, 0.04),
        (52, 0, 0, 0),
    ]
    for f, neck, head, ear in keys:
        _key(arm, "Neck2", f, rot=(neck * 0.4, 0, head * 0.5))
        _key(arm, "Head", f, rot=(neck, 0, head))
        _key(arm, "Ear1.L", f, rot=(-ear, 0, ear * 0.4))
        _key(arm, "Ear1.R", f, rot=(0.02, 0, -0.02))
    _blink_keys(lids, [22])


def make_headlow(arm, lids):
    _ensure_action(arm, "Idle_Headlow")
    _reset_pose(arm)
    for f, dip, search in ((1, 0.55, 0.0), (20, 0.62, 0.08), (40, 0.55, -0.06), (60, 0.62, 0.05), (80, 0.55, 0.0)):
        _key(arm, "Neck1", f, rot=(dip * 0.45, 0, search * 0.3))
        _key(arm, "Neck2", f, rot=(dip * 0.4, 0, search * 0.3))
        _key(arm, "Head", f, rot=(dip * 0.35, 0, search))
        _key(arm, "Forelock", f, rot=(0.08, 0, 0))
        _key(arm, "Tail1", f, rot=(0.04, 0, search))
    _blink_keys(lids, [36])


def make_walk(arm):
    _ensure_action(arm, "Walk")
    _reset_pose(arm)
    # Four-beat walk, in place. Cycle 24 frames.
    cycle = 24
    legs = [
        ("FrontUpperLeg.L", "FrontLowerLeg.L", 0),
        ("BackLeg.R", "BackUpperLeg.R", 6),
        ("FrontUpperLeg.R", "FrontLowerLeg.R", 12),
        ("BackLeg.L", "BackUpperLeg.L", 18),
    ]
    for f in range(1, cycle + 2):
        t = (f - 1) / cycle
        _key(arm, "Back", f, rot=(0.03 * math.sin(t * math.tau * 2), 0, 0.02 * math.sin(t * math.tau)))
        _key(arm, "Neck1", f, rot=(0.04 * math.sin(t * math.tau), 0, 0))
        _key(arm, "Head", f, rot=(0.05 * math.sin(t * math.tau + 0.4), 0, 0))
        _key(arm, "Tail1", f, rot=(0.08, 0, 0.1 * math.sin(t * math.tau)))
        _key(arm, "Mane1", f, rot=(0.06 * math.sin(t * math.tau), 0, 0.04))
        for upper, lower, offset in legs:
            phase = ((f - 1 + offset) % cycle) / cycle
            swing = math.sin(phase * math.tau)
            lift = max(0.0, math.sin(phase * math.tau))
            _key(arm, upper, f, rot=(0.28 * swing, 0, 0))
            _key(arm, lower, f, rot=(-0.18 * lift, 0, 0))


def make_gallop(arm):
    _ensure_action(arm, "Gallop")
    _reset_pose(arm)
    cycle = 16
    for f in range(1, cycle + 2):
        t = (f - 1) / cycle
        bounce = 0.04 * max(0.0, math.sin(t * math.tau))
        _key(arm, "Root", f, loc=(0, 0, bounce))
        _key(arm, "Back", f, rot=(0.12 * math.sin(t * math.tau), 0, 0))
        _key(arm, "Torso", f, rot=(-0.08 * math.sin(t * math.tau), 0, 0))
        _key(arm, "Neck1", f, rot=(0.1 * math.sin(t * math.tau + 0.5), 0, 0))
        _key(arm, "Head", f, rot=(0.08 * math.sin(t * math.tau + 0.8), 0, 0))
        _key(arm, "Mane1", f, rot=(0.18 * math.sin(t * math.tau + 1.0), 0, 0.05))
        _key(arm, "Tail1", f, rot=(0.2 * math.sin(t * math.tau + 0.6), 0, 0))
        # Front pair then hind pair.
        front = math.sin(t * math.tau)
        hind = math.sin(t * math.tau + math.pi)
        for bone, amp, phase in (
            ("FrontUpperLeg.L", 0.45, front),
            ("FrontUpperLeg.R", 0.45, front),
            ("BackLeg.L", 0.5, hind),
            ("BackLeg.R", 0.5, hind),
        ):
            _key(arm, bone, f, rot=(amp * phase, 0, 0))
        _key(arm, "FrontLowerLeg.L", f, rot=(-0.25 * max(0, front), 0, 0))
        _key(arm, "FrontLowerLeg.R", f, rot=(-0.25 * max(0, front), 0, 0))
        _key(arm, "BackUpperLeg.L", f, rot=(-0.22 * max(0, hind), 0, 0))
        _key(arm, "BackUpperLeg.R", f, rot=(-0.22 * max(0, hind), 0, 0))


def make_eating(arm, lids, body):
    _ensure_action(arm, "Eating")
    _reset_pose(arm)
    keys = [
        (1, 0.0, 0.0),
        (10, 0.35, 0.0),
        (18, 0.42, 0.55),
        (28, 0.38, 0.15),
        (38, 0.40, 0.45),
        (48, 0.36, 0.1),
        (60, 0.1, 0.0),
        (72, 0.0, 0.0),
    ]
    for f, dip, jaw in keys:
        _key(arm, "Neck1", f, rot=(dip * 0.4, 0, 0))
        _key(arm, "Neck2", f, rot=(dip * 0.35, 0, 0))
        _key(arm, "Head", f, rot=(dip * 0.3, 0, 0))
        _key(arm, "Jaw", f, rot=(jaw * 0.25, 0, 0))
    _jaw_keys(body, [(1, 0, 0), (18, 0.7, 0), (28, 0.15, 0.6), (38, 0.2, 0.8), (48, 0.1, 0.4), (72, 0, 0)])
    _blink_keys(lids, [54])


def make_hit(arm, name, sign):
    _ensure_action(arm, name)
    _reset_pose(arm)
    for f, yaw, ear in ((1, 0, 0), (6, 0.22 * sign, 0.2), (12, 0.12 * sign, 0.08), (20, 0, 0)):
        _key(arm, "Neck2", f, rot=(0.04, 0, yaw * 0.5))
        _key(arm, "Head", f, rot=(0.02, 0, yaw))
        _key(arm, "Ear1.L", f, rot=(-ear, 0, 0.05 * sign))
        _key(arm, "Ear1.R", f, rot=(-ear * 0.6, 0, -0.04 * sign))
        _key(arm, "Back", f, rot=(0, 0, 0.04 * sign))


def make_pickup(arm, body):
    _ensure_action(arm, "PickUpBall")
    _reset_pose(arm)
    for f, dip, jaw in ((1, 0, 0), (12, 0.7, 0.2), (20, 0.85, 0.7), (28, 0.4, 0.1), (40, 0, 0)):
        _key(arm, "Neck1", f, rot=(dip * 0.4, 0, 0))
        _key(arm, "Neck2", f, rot=(dip * 0.4, 0, 0))
        _key(arm, "Head", f, rot=(dip * 0.35, 0, 0))
        _key(arm, "Jaw", f, rot=(jaw * 0.3, 0, 0))
    _jaw_keys(body, [(1, 0, 0), (20, 0.8, 0), (28, 0.1, 0), (40, 0, 0)])


def make_carry(arm):
    _ensure_action(arm, "CarryBall")
    _reset_pose(arm)
    for f, dip in ((1, 0.28), (12, 0.32), (24, 0.28)):
        _key(arm, "Neck1", f, rot=(dip * 0.4, 0, 0))
        _key(arm, "Neck2", f, rot=(dip * 0.35, 0, 0))
        _key(arm, "Head", f, rot=(dip * 0.25, 0, 0))
        _key(arm, "Jaw", f, rot=(0.08, 0, 0))


def stash_actions(arm):
    """Push each action onto its own NLA track so glTF exports separate clips."""
    if arm.animation_data is None:
        arm.animation_data_create()
    ad = arm.animation_data
    current = ad.action
    ad.action = None
    clip_names = {
        "Idle",
        "Idle_2",
        "Idle_Headlow",
        "Walk",
        "Gallop",
        "Eating",
        "Idle_HitReact_Left",
        "Idle_HitReact_Right",
        "PickUpBall",
        "CarryBall",
    }
    for action in bpy.data.actions:
        if action.name not in clip_names:
            continue
        track = ad.nla_tracks.new()
        track.name = action.name
        start = int(action.frame_range[0]) if action.frame_range else 1
        track.strips.new(action.name, start, action)
    ad.action = current


def build_animations(arm, lids, body):
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    make_idle(arm, lids, body)
    make_idle_2(arm, lids)
    make_headlow(arm, lids)
    make_walk(arm)
    make_gallop(arm)
    make_eating(arm, lids, body)
    make_hit(arm, "Idle_HitReact_Left", 1.0)
    make_hit(arm, "Idle_HitReact_Right", -1.0)
    make_pickup(arm, body)
    make_carry(arm)
    bpy.ops.object.mode_set(mode="OBJECT")
    stash_actions(arm)
    # Shape key actions also need to survive. They live on the mesh objects.
    return [a.name for a in bpy.data.actions]
