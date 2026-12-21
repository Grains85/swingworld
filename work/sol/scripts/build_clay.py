"""Build a clay Shetland body for Sol and render proportion checks."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

from lib_mesh import (  # noqa: E402
    body_ring,
    displace_region,
    ellipse_ring,
    join_objects,
    loft_rings,
    make_cone,
    make_uv_sphere,
    shade_smooth,
    smooth_mesh,
    voxel_remesh,
)
from lib_scene import (  # noqa: E402
    PREVIEWS,
    VERSIONS,
    add_ground,
    add_reference_planes,
    link,
    principled,
    render_cam,
    reset_scene,
    setup_cameras,
    setup_collections,
    setup_studio_lights,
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


def shetland_parts():
    parts = []

    # Compact Shetland: short back, round barrel, deep chest, full croup.
    body_specs = [
        (0.38, 0.80, 0.09, 0.09, 0.11, 0.00),
        (0.32, 0.82, 0.19, 0.16, 0.18, 0.02),
        (0.20, 0.80, 0.23, 0.17, 0.22, 0.04),
        (0.06, 0.76, 0.245, 0.16, 0.25, 0.07),
        (-0.08, 0.76, 0.24, 0.16, 0.24, 0.06),
        (-0.20, 0.80, 0.22, 0.18, 0.21, 0.03),
        (-0.30, 0.82, 0.17, 0.16, 0.17, 0.00),
        (-0.38, 0.84, 0.12, 0.12, 0.13, 0.00),
    ]
    rings = [body_ring(y, z, rx, ru, rd, n=28, belly_flat=bf) for y, z, rx, ru, rd, bf in body_specs]
    parts.append(loft_rings("BodyCore", rings, True, True))

    # Shorter, thicker neck with a soft crest.
    parts.append(
        loft_along(
            "NeckCore",
            [
                (Vector((0.0, -0.28, 0.88)), 0.145, 0.13),
                (Vector((0.0, -0.34, 0.96)), 0.13, 0.12),
                (Vector((0.0, -0.40, 1.03)), 0.115, 0.11),
                (Vector((0.0, -0.45, 1.08)), 0.105, 0.10),
                (Vector((0.0, -0.48, 1.11)), 0.10, 0.095),
            ],
            n=22,
        )
    )

    # Head loft from poll to nose. Pony head: broad forehead, short rounded muzzle.
    head_path = [
        (Vector((0.0, -0.48, 1.12)), 0.095, 0.09),
        (Vector((0.0, -0.54, 1.10)), 0.10, 0.095),
        (Vector((0.0, -0.60, 1.06)), 0.095, 0.09),
        (Vector((0.0, -0.66, 1.02)), 0.078, 0.072),
        (Vector((0.0, -0.71, 0.995)), 0.062, 0.055),
        (Vector((0.0, -0.75, 0.985)), 0.052, 0.046),
    ]
    parts.append(loft_along("HeadCore", head_path, n=24, up=Vector((0, 0.15, 1))))
    parts.append(make_uv_sphere("CheekL", (0.072, -0.58, 1.04), (0.048, 0.06, 0.052), 18, 12))
    parts.append(make_uv_sphere("CheekR", (-0.072, -0.58, 1.04), (0.048, 0.06, 0.052), 18, 12))
    parts.append(make_uv_sphere("Jaw", (0.0, -0.60, 0.975), (0.068, 0.075, 0.048), 18, 12))
    parts.append(make_uv_sphere("Muzzle", (0.0, -0.73, 0.978), (0.058, 0.05, 0.046), 18, 12))
    parts.append(make_uv_sphere("Lip", (0.0, -0.745, 0.955), (0.042, 0.03, 0.022), 14, 10))

    # Continuous short legs overlapping the barrel.
    legs = {
        "FL": [(0.118, -0.26), False],
        "FR": [(-0.118, -0.26), False],
        "HL": [(0.128, 0.24), True],
        "HR": [(-0.128, 0.24), True],
    }
    for name, ((x, y), hind) in legs.items():
        if hind:
            path = [
                (Vector((x, y, 0.70)), 0.07, 0.08),
                (Vector((x, y + 0.02, 0.56)), 0.055, 0.06),
                (Vector((x, y + 0.03, 0.42)), 0.042, 0.045),  # stifle/hock start
                (Vector((x, y - 0.01, 0.30)), 0.036, 0.038),  # hock
                (Vector((x, y, 0.18)), 0.032, 0.034),
                (Vector((x, y, 0.09)), 0.034, 0.036),
                (Vector((x, y - 0.012, 0.04)), 0.036, 0.038),
            ]
        else:
            path = [
                (Vector((x, y, 0.68)), 0.065, 0.075),
                (Vector((x, y, 0.54)), 0.05, 0.055),
                (Vector((x, y - 0.01, 0.40)), 0.038, 0.04),
                (Vector((x, y, 0.28)), 0.032, 0.034),
                (Vector((x, y, 0.16)), 0.030, 0.032),
                (Vector((x, y, 0.09)), 0.033, 0.035),
                (Vector((x, y - 0.01, 0.04)), 0.036, 0.038),
            ]
        parts.append(loft_along(f"Leg_{name}", path, n=16))

    # Ears as soft cones overlapping the poll.
    for side, x, yaw in (("L", 0.05, 10), ("R", -0.05, -10)):
        ear = make_cone(
            f"Ear_{side}",
            (x, -0.49, 1.22),
            (math.radians(8), 0, math.radians(yaw)),
            0.032,
            0.008,
            0.12,
            14,
        )
        ear.scale = (0.85, 0.42, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        parts.append(ear)

    return parts


def add_hooves():
    hooves = []
    legs = {
        "FL": (0.118, -0.27),
        "FR": (-0.118, -0.27),
        "HL": (0.128, 0.23),
        "HR": (-0.128, 0.23),
    }
    for name, (x, y) in legs.items():
        wall = make_cone(f"Hoof_{name}", (x, y, 0.026), (0, 0, 0), 0.044, 0.034, 0.052, 22)
        hooves.append(wall)
        bpy.ops.mesh.primitive_cylinder_add(vertices=22, radius=0.042, depth=0.007, location=(x, y, 0.0035))
        sole = bpy.context.active_object
        sole.name = f"Sole_{name}"
        shade_smooth(sole)
        hooves.append(sole)
        frog = make_uv_sphere(f"Frog_{name}", (x, y + 0.006, 0.005), (0.011, 0.02, 0.005), 12, 8)
        hooves.append(frog)
    return hooves


def sculpt_forms(body: bpy.types.Object) -> None:
    displace_region(body, Vector((0.078, -0.60, 1.075)), 0.04, Vector((0.01, -0.01, 0.0)), 1.5)
    displace_region(body, Vector((-0.078, -0.60, 1.075)), 0.04, Vector((-0.01, -0.01, 0.0)), 1.5)
    displace_region(body, Vector((0.03, -0.76, 0.99)), 0.018, Vector((0.003, 0.007, 0.0)), 1.3)
    displace_region(body, Vector((-0.03, -0.76, 0.99)), 0.018, Vector((-0.003, 0.007, 0.0)), 1.3)
    displace_region(body, Vector((0.0, -0.75, 0.95)), 0.035, Vector((0.0, 0.006, -0.003)), 1.7)
    displace_region(body, Vector((0.0, -0.20, 1.00)), 0.11, Vector((0.0, 0.0, 0.03)), 2.0)
    displace_region(body, Vector((0.0, 0.28, 0.94)), 0.12, Vector((0.0, 0.015, 0.02)), 2.0)
    displace_region(body, Vector((0.0, -0.32, 0.78)), 0.10, Vector((0.0, -0.02, -0.01)), 2.0)


def add_eyes():
    eyes = []
    for side, x in (("L", 0.082), ("R", -0.082)):
        eye = make_uv_sphere(f"Eye_{side}", (x, -0.605, 1.078), (0.026, 0.024, 0.026), 28, 18)
        eyes.append(eye)
    return eyes


def withers_height(obj: bpy.types.Object) -> float:
    zs = [v.co.z for v in obj.data.vertices if -0.26 < v.co.y < -0.14 and abs(v.co.x) < 0.06]
    return max(zs) if zs else 0.0


def build():
    reset_scene()
    cols = setup_collections()
    setup_studio_lights(cols["SOL_LIGHTS"])
    cams = setup_cameras(cols["SOL_CAMERAS"])
    add_reference_planes(cols["SOL_REFERENCES"])
    add_ground(cols["SOL_GROUND"])

    clay = principled("Clay", (0.70, 0.46, 0.30), roughness=0.62)
    hoof_mat = principled("HoofClay", (0.10, 0.08, 0.07), roughness=0.42)
    eye_mat = principled("EyeClay", (0.10, 0.05, 0.025), roughness=0.16, specular=0.75)

    parts = shetland_parts()
    for obj in parts:
        obj.data.materials.append(clay)
        link(obj, cols["SOL_BODY"])

    body = join_objects("Sol_Body", parts)
    voxel_remesh(body, 0.009)
    smooth_mesh(body, iterations=8, factor=0.45)
    sculpt_forms(body)
    smooth_mesh(body, iterations=3, factor=0.3)
    shade_smooth(body)
    body.data.materials.clear()
    body.data.materials.append(clay)
    link(body, cols["SOL_BODY"])

    extras = add_hooves() + add_eyes()
    for obj in extras:
        if obj.name.startswith("Eye"):
            obj.data.materials.append(eye_mat)
        else:
            obj.data.materials.append(hoof_mat)
        link(obj, cols["SOL_BODY"])

    zs = [v.co.z for v in body.data.vertices]
    print(
        "BODY_Z",
        round(min(zs), 3),
        round(max(zs), 3),
        "withers",
        round(withers_height(body), 3),
        "verts",
        len(body.data.vertices),
        "faces",
        len(body.data.polygons),
    )

    # Aim portrait cameras at the actual head.
    for cam_name, loc in (
        ("CAM_Portrait", (0.22, -1.05, 1.10)),
        ("CAM_PortraitFront", (0.0, -1.15, 1.06)),
        ("CAM_PortraitProfile", (1.05, -0.58, 1.08)),
        ("CAM_Feed", (0.04, -1.35, 1.12)),
    ):
        cam = cams[cam_name]
        cam.location = loc
        target = Vector((0.0, -0.60, 1.05))
        cam.rotation_euler = (target - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    blend = VERSIONS / "v02_clay.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))

    out = PREVIEWS / "clay2"
    render_cam(cams["CAM_Left"], out / "left.png", samples=28, res=(960, 720))
    render_cam(cams["CAM_Front"], out / "front.png", samples=28, res=(960, 720))
    render_cam(cams["CAM_Right"], out / "right.png", samples=28, res=(960, 720))
    render_cam(cams["CAM_Back"], out / "back.png", samples=28, res=(960, 720))
    render_cam(cams["CAM_Hero"], out / "hero.png", samples=36, res=(1280, 960))
    render_cam(cams["CAM_Portrait"], out / "portrait.png", samples=36, res=(960, 960))
    render_cam(cams["CAM_PortraitFront"], out / "face_front.png", samples=36, res=(960, 960))
    render_cam(cams["CAM_PortraitProfile"], out / "face_profile.png", samples=36, res=(960, 960))
    render_cam(cams["CAM_Top"], out / "top.png", samples=28, res=(960, 720))
    print("saved", blend)


if __name__ == "__main__":
    build()
