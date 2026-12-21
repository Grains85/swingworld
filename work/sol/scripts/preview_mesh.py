"""Quick clay preview of the current Sol mesh."""

from __future__ import annotations

import sys
from pathlib import Path

import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

from build_mesh import build_body_mesh, build_leg_meshes, hoof_positions, make_eye, make_hoof  # noqa: E402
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


def main():
    reset_scene()
    cols = setup_collections()
    setup_studio_lights(cols["SOL_LIGHTS"])
    cams = setup_cameras(cols["SOL_CAMERAS"])
    add_reference_planes(cols["SOL_REFERENCES"])
    add_ground(cols["SOL_GROUND"])

    clay = principled("Clay", (0.70, 0.46, 0.30), roughness=0.62)
    hoof_mat = principled("HoofClay", (0.10, 0.08, 0.07), roughness=0.42)
    eye_mat = principled("EyeClay", (0.08, 0.04, 0.02), roughness=0.14, specular=0.8)
    lid_mat = principled("LidClay", (0.62, 0.38, 0.24), roughness=0.55)

    body = build_body_mesh()
    body.data.materials.append(clay)
    link(body, cols["SOL_BODY"])
    for leg in build_leg_meshes():
        leg.data.materials.append(clay)
        link(leg, cols["SOL_BODY"])

    for name, (x, y) in hoof_positions().items():
        for obj in make_hoof(name, x, y):
            obj.data.materials.append(hoof_mat)
            link(obj, cols["SOL_BODY"])

    for side, x in (("L", 0.098), ("R", -0.098)):
        eye, upper, lower = make_eye(side, x)
        eye.data.materials.append(eye_mat)
        upper.data.materials.append(lid_mat)
        lower.data.materials.append(lid_mat)
        link(eye, cols["SOL_BODY"])
        link(upper, cols["SOL_BODY"])
        link(lower, cols["SOL_BODY"])

    zs = [v.co.z for v in body.data.vertices]
    withers = max(v.co.z for v in body.data.vertices if -0.28 < v.co.y < -0.14 and abs(v.co.x) < 0.06)
    print("BODY", round(min(zs), 3), round(max(zs), 3), "withers", round(withers, 3), "verts", len(body.data.vertices))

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

    bpy.ops.wm.save_as_mainfile(filepath=str(VERSIONS / "v03_clay.blend"))
    out = PREVIEWS / "clay3"
    render_cam(cams["CAM_Left"], out / "left.png", samples=24, res=(960, 720))
    render_cam(cams["CAM_Front"], out / "front.png", samples=24, res=(960, 720))
    render_cam(cams["CAM_Hero"], out / "hero.png", samples=28, res=(1280, 960))
    render_cam(cams["CAM_PortraitFront"], out / "face_front.png", samples=32, res=(960, 960))
    render_cam(cams["CAM_PortraitProfile"], out / "face_profile.png", samples=32, res=(960, 960))
    render_cam(cams["CAM_Portrait"], out / "portrait.png", samples=32, res=(960, 960))
    render_cam(cams["CAM_Back"], out / "back.png", samples=24, res=(960, 720))


if __name__ == "__main__":
    main()
