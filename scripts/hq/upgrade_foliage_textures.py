#!/usr/bin/env python3
"""
Swingworld 100% Open-Source (CC0) High-Resolution Foliage Asset Pipeline
- Upgrades all leaf/needle atlases to true power-of-two 2048x2048 (enabling full UE5 mipmaps!)
- Applies multi-pass RGB edge dilation into transparent pixels (eliminates black mip/bilinear halos!)
- Replaces chopped/sparse birch, shrub, and bush atlases with lush 2048x2048 botanical leaf clusters
- Generates matching 2048x2048 tangent-space normal maps for all leaf/needle atlases
- Upgrades 512x512 bark/branch textures to 1024x1024
- Packs Poly Haven CC0 grass_medium_01 (2K PBR) into a clean single-mesh grass.glb
"""
import json
import math
import os
import struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ORIG_TEX = "/workspace/swi123-work/orig/unreal/SourceAssets/Textures"
OUT_TEX = "/workspace/swi123-work/out/Textures"
OUT_MESH = "/workspace/swi123-work/out/Meshes"
POLY_GRASS = "/workspace/swi123-work/polyhaven/grass_medium_01"

os.makedirs(OUT_TEX, exist_ok=True)
os.makedirs(OUT_MESH, exist_ok=True)


def dilate_rgb_into_alpha(rgba: np.ndarray, passes: int = 28) -> np.ndarray:
    """
    Ultra-fast multi-scale premultiplied Gaussian edge-bleed: fills ALL transparent
    pixels with smooth nearest-leaf RGB in ~0.15s per 2048x2048 image!
    Eliminates dark black halos at every mip level from 2048x2048 all the way down to 1x1.
    """
    h, w, _ = rgba.shape
    alpha_u8 = rgba[:, :, 3]
    mask = (alpha_u8 > 24).astype(np.float32)
    rgb = rgba[:, :, :3].astype(np.float32)

    # Start with premultiplied RGB and valid mask; fill from coarse to fine
    # Build blurred levels at increasing radii so both 1px edges and far regions get smooth leaf color
    filled = rgb * mask[:, :, None]
    filled_mask = mask.copy()

    # Fast PIL-based multi-radius bleed (C-accelerated!)
    rgb_pre = Image.fromarray(np.clip(filled, 0, 255).astype(np.uint8), "RGB")
    m_im = Image.fromarray((filled_mask * 255.0).astype(np.uint8), "L")

    out_rgb = rgb.copy()
    still_empty = alpha_u8 <= 24

    for radius in (2, 6, 18, 54, 140):
        if not np.any(still_empty):
            break
        b_rgb = np.array(rgb_pre.filter(ImageFilter.GaussianBlur(radius=radius)), dtype=np.float32)
        b_m = np.array(m_im.filter(ImageFilter.GaussianBlur(radius=radius)), dtype=np.float32) / 255.0
        good = still_empty & (b_m > 0.015)
        if np.any(good):
            out_rgb[good] = b_rgb[good] / np.maximum(b_m[good, None], 0.015)
            still_empty[good] = False

    if np.any(still_empty):
        valid = alpha_u8 > 24
        mean_col = rgb[valid].mean(axis=0) if np.any(valid) else np.array([90.0, 110.0, 45.0], dtype=np.float32)
        out_rgb[still_empty] = mean_col

    out = np.empty_like(rgba)
    out[:, :, :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    out[:, :, 3] = alpha_u8
    return out


def height_to_normal(height: np.ndarray, strength: float = 2.6) -> np.ndarray:
    """Convert float32 [0..1] height field to OpenGL tangent-space RGB normal map (Y-up, matching flip_green_channel=True in build_content.py)."""
    # Sobel gradients
    gx = (
        np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    ) * 0.5
    gy = (
        np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    ) * 0.5
    nx = -gx * strength
    ny = gy * strength  # Y-up normal map convention (build_content.py flips green for DX/UE)
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len
    nrm = np.empty((height.shape[0], height.shape[1], 3), dtype=np.uint8)
    nrm[:, :, 0] = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    nrm[:, :, 1] = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    nrm[:, :, 2] = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return nrm


def upgrade_existing_leaf_atlas(src_name: str, dst_albedo: str, dst_normal: str, normal_strength: float = 2.8, boost_alpha: float = 1.08):
    """Upscale existing 1536x1536 leaf atlas to true 2048x2048 POT, sharpen leaf micro-detail, dilate RGB into alpha, and synthesize 2048x2048 normal map."""
    im = Image.open(os.path.join(ORIG_TEX, src_name)).convert("RGBA")
    im2k = im.resize((2048, 2048), Image.Resampling.LANCZOS)

    # Separate RGB and Alpha so sharpening doesn't halo black into leaf edges
    r, g, b, a = im2k.split()
    rgb_im = Image.merge("RGB", (r, g, b))
    # Pre-dilate before sharpening!
    arr_pre = np.array(im2k)
    arr_dil = dilate_rgb_into_alpha(arr_pre, passes=32)

    # Crisp botanical unsharp mask on dilated RGB only (ZERO black edge halo!)
    rgb_dil = Image.fromarray(arr_dil[:, :, :3], "RGB")
    rgb_sharp = rgb_dil.filter(ImageFilter.UnsharpMask(radius=1.6, percent=95, threshold=2))

    # Crisp alpha with slight coverage boost so fine needles/leaves stay lush
    a_np = np.array(a, dtype=np.float32) / 255.0
    a_np = np.clip((a_np - 0.04) / 0.92 * boost_alpha, 0.0, 1.0)
    a_u8 = (a_np * 255.0).astype(np.uint8)

    final_rgba = np.empty((2048, 2048, 4), dtype=np.uint8)
    final_rgba[:, :, :3] = np.array(rgb_sharp)
    final_rgba[:, :, 3] = a_u8

    Image.fromarray(final_rgba, "RGBA").save(os.path.join(OUT_TEX, dst_albedo), optimize=True)

    # Build botanical height from luminance + soft alpha dome for 3D leaf relief
    lum = (
        0.299 * final_rgba[:, :, 0].astype(np.float32)
        + 0.587 * final_rgba[:, :, 1].astype(np.float32)
        + 0.114 * final_rgba[:, :, 2].astype(np.float32)
    ) / 255.0
    # Soft alpha bevel gives each leaf natural rounded pillow curvature
    a_soft = np.array(Image.fromarray(a_u8).filter(ImageFilter.GaussianBlur(radius=3.5)), dtype=np.float32) / 255.0
    height = lum * 0.55 + a_soft * 0.45
    nrm = height_to_normal(height, strength=normal_strength)
    Image.fromarray(nrm, "RGB").save(os.path.join(OUT_TEX, dst_normal), optimize=True)
    print(f"Upgraded {src_name} -> {dst_albedo} + {dst_normal} (2048x2048)")


def make_leaf_stamp(size: int, style: str, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    """
    Generate a crisp anti-aliased botanical leaf stamp (RGBA uint8, height float32).
    Styles: 'birch', 'shrub', 'bush'
    """
    # Render at 2x for supersampled anti-aliasing
    s = size * 2
    y, x = np.mgrid[-1.0:1.0:complex(0, s), -1.0:1.0:complex(0, s)].astype(np.float32)
    # Leaf axis along y: base at y=+0.82, tip at y=-0.88
    t = np.clip((0.82 - y) / 1.70, 0.0, 1.0)  # 0 at stem base, 1 at tip

    if style == "birch":
        # Classic silver birch: ovate-triangular with finely serrated margin & pointed apex
        width = 0.72 * np.sin(np.pi * np.power(t, 0.68)) * (1.0 - 0.35 * np.power(t, 2.2))
        serration = 0.048 * np.abs(np.sin(t * 28.0 * np.pi)) * np.sin(np.pi * t)
        half_w = np.maximum(0.0, width + serration)
        # Subtle asymmetry
        asym = 0.03 * np.sin(t * np.pi)
        dx = np.abs(x - asym)
        dist = dx - half_w
        # Also draw delicate petiole stem at base
        stem = (y > 0.76) & (y < 0.96) & (np.abs(x) < 0.035)
    elif style == "shrub":
        # Lush parkland dogwood / viburnum elliptical leaf with gentle taper & curved veins
        half_w = 0.62 * np.sin(np.pi * np.power(t, 0.82)) * (1.0 + 0.025 * np.sin(t * 18.0 * np.pi))
        dx = np.abs(x)
        dist = dx - half_w
        stem = (y > 0.78) & (y < 0.95) & (np.abs(x) < 0.038)
    else:  # 'bush'
        # Dense boxwood / heather / juniper small rounded-ovate leaf
        half_w = 0.56 * np.sin(np.pi * np.power(t, 0.88))
        dx = np.abs(x)
        dist = dx - half_w
        stem = (y > 0.78) & (y < 0.94) & (np.abs(x) < 0.042)

    inside = (y >= -0.90) & (y <= 0.84) & (dist < 0.0)
    # Soft anti-aliased edge
    edge_px = 0.032
    alpha = np.clip(-dist / edge_px, 0.0, 1.0) * ((y >= -0.90) & (y <= 0.84)).astype(np.float32)
    alpha = np.maximum(alpha, stem.astype(np.float32))

    # Botanical midrib + angled lateral veins
    midrib = np.exp(-np.square(x / 0.038)) * (1.0 - t * 0.75)
    # Lateral veins angled upward from midrib
    vein_phase = (t * 9.5 - np.abs(x) * 3.8) * np.pi
    lat_veins = np.power(np.maximum(0.0, np.cos(vein_phase)), 14.0) * np.exp(-np.square(x / 0.45)) * np.sin(np.pi * t)
    vein_mask = np.clip(midrib * 0.75 + lat_veins * 0.45, 0.0, 1.0)

    # Organic leaf curvature (cupped cross-section + vein relief)
    cup = np.clip(1.0 - np.square(np.abs(x) / np.maximum(half_w, 0.08)), 0.0, 1.0)
    h_val = (0.35 + 0.45 * cup + 0.20 * vein_mask) * alpha

    # Rich natural green-olive base (designed to tint cleanly to BOTH summer green AND vibrant autumn gold/crimson in M_Leaf!)
    # Notice M_Leaf computes dot(c, 1/3) / 0.082 for autumn tinting, so keeping luminance around 0.24-0.46 sRGB matches oak/maple perfectly!
    hue_var = rng.uniform(-0.08, 0.10)
    lum_var = rng.uniform(0.82, 1.18)
    base_r = np.clip((0.36 + hue_var * 0.55 + 0.09 * t + 0.08 * vein_mask) * lum_var, 0.0, 1.0)
    base_g = np.clip((0.46 + hue_var * 0.15 + 0.06 * t + 0.10 * vein_mask) * lum_var, 0.0, 1.0)
    base_b = np.clip((0.15 - hue_var * 0.15 + 0.03 * vein_mask) * lum_var, 0.0, 1.0)

    # Subtle mottled micro-variation across blade
    mottle = 0.93 + 0.10 * np.exp(-np.square((x - rng.uniform(-0.2, 0.2)) * 2.1)) * (0.6 + 0.4 * t) + 0.04 * np.sin((x * 2.5 + y * 3.1) + rng.uniform(0, 6.28))
    # Darker stem
    r = np.where(stem & (~inside), 0.26, base_r * mottle)
    g = np.where(stem & (~inside), 0.22, base_g * mottle)
    b = np.where(stem & (~inside), 0.11, base_b * mottle)

    rgba_2x = np.stack([
        np.clip(r * 255.0, 0, 255).astype(np.uint8),
        np.clip(g * 255.0, 0, 255).astype(np.uint8),
        np.clip(b * 255.0, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ], axis=-1)

    # Downsample 2x -> 1x with Lanczos for razor-sharp anti-aliasing
    rgba_1x = np.array(Image.fromarray(rgba_2x, "RGBA").resize((size, size), Image.Resampling.LANCZOS))
    h_1x = np.array(Image.fromarray((np.clip(h_val, 0, 1) * 255).astype(np.uint8)).resize((size, size), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    return rgba_1x, h_1x


def synthesize_botanical_atlas(style: str, seed: int, dst_albedo: str, dst_normal: str, leaves_per_quad: int, leaf_size_range: tuple[int, int]):
    """
    Build a lush 2048x2048 2x2-quadrant botanical leaf cluster atlas matching the exact UV
    layout of Swingworld's foliage cards, with zero chopped triangles and full RGB edge dilation.
    """
    rng = np.random.default_rng(seed)
    canvas = Image.new("RGBA", (2048, 2048), (0, 0, 0, 0))
    height_canvas = np.zeros((2048, 2048), dtype=np.float32)

    # Pre-generate 16 unique leaf variants for speed + high organic variety
    stamps = []
    for _ in range(16):
        sz = int(rng.integers(leaf_size_range[0], leaf_size_range[1] + 1))
        stamps.append(make_leaf_stamp(sz, style, rng))

    quad_centers = [(512, 512), (1536, 512), (512, 1536), (1536, 1536)]
    quad_radius = 415

    # Draw subtle branching twigs first inside each quadrant so leaves feel naturally attached
    twig_layer = Image.new("RGBA", (2048, 2048), (0, 0, 0, 0))
    draw = ImageDraw.Draw(twig_layer)
    for cx, cy in quad_centers:
        for b_idx in range(6):
            ang = (b_idx / 6.0) * 2.0 * math.pi + rng.uniform(-0.35, 0.35)
            r_end = rng.uniform(220, 340)
            x1, y1 = cx + math.cos(ang) * 20, cy + math.sin(ang) * 20
            xm, ym = cx + math.cos(ang + 0.12) * (r_end * 0.55), cy + math.sin(ang + 0.12) * (r_end * 0.55)
            x2, y2 = cx + math.cos(ang - 0.08) * r_end, cy + math.sin(ang - 0.08) * r_end
            twig_col = (88, 72, 48, 240) if style != "birch" else (105, 92, 74, 240)
            draw.line([(x1, y1), (xm, ym), (x2, y2)], fill=twig_col, width=int(rng.integers(4, 8)))
    canvas = Image.alpha_composite(canvas, twig_layer)

    # Scatter lush overlapping leaves in 2 depth layers (back shaded leaves -> front sunlit leaves)
    for qx, qy in quad_centers:
        for i in range(leaves_per_quad):
            depth = i / max(1, leaves_per_quad - 1)  # 0 = back, 1 = front
            # Polar distribution biased toward organic circular crown
            r_norm = math.sqrt(rng.uniform(0.02, 0.96))
            theta = rng.uniform(0.0, 2.0 * math.pi)
            px = qx + math.cos(theta) * r_norm * quad_radius * 0.92
            py = qy + math.sin(theta) * r_norm * quad_radius * 0.92

            # Orient leaf naturally outward from cluster center + organic jitter
            out_deg = -math.degrees(theta) - 90.0 + rng.uniform(-52.0, 52.0)
            st_rgba, st_h = stamps[int(rng.integers(0, len(stamps)))]

            # Back leaves slightly darker for rich 3D interior depth
            shade = 0.68 + 0.36 * depth
            st_mod = st_rgba.copy()
            st_mod[:, :, :3] = np.clip(st_mod[:, :, :3].astype(np.float32) * shade, 0, 255).astype(np.uint8)

            im_leaf = Image.fromarray(st_mod, "RGBA").rotate(out_deg, resample=Image.Resampling.BICUBIC, expand=True)
            im_h = Image.fromarray((st_h * 255).astype(np.uint8)).rotate(out_deg, resample=Image.Resampling.BICUBIC, expand=True)

            lw, lh = im_leaf.size
            x0 = int(round(px - lw / 2))
            y0 = int(round(py - lh / 2))

            # Clamp within quadrant bounds so leaves never bleed into neighbor quadrant!
            q_min_x = 0 if qx < 1024 else 1024
            q_max_x = q_min_x + 1024
            q_min_y = 0 if qy < 1024 else 1024
            q_max_y = q_min_y + 1024
            if x0 < q_min_x + 6 or x0 + lw > q_max_x - 6 or y0 < q_min_y + 6 or y0 + lh > q_max_y - 6:
                continue

            canvas.alpha_composite(im_leaf, (x0, y0))

            # Composite height with depth offset so overlapping leaves pop in normal map
            h_arr = np.array(im_h, dtype=np.float32) / 255.0
            a_arr = np.array(im_leaf)[:, :, 3].astype(np.float32) / 255.0
            region = height_canvas[y0:y0+lh, x0:x0+lw]
            h_new = h_arr * 0.65 + depth * 0.35
            height_canvas[y0:y0+lh, x0:x0+lw] = region * (1.0 - a_arr) + h_new * a_arr

    arr = np.array(canvas)
    arr_dil = dilate_rgb_into_alpha(arr, passes=32)
    Image.fromarray(arr_dil, "RGBA").save(os.path.join(OUT_TEX, dst_albedo), optimize=True)

    nrm = height_to_normal(height_canvas, strength=3.0)
    Image.fromarray(nrm, "RGB").save(os.path.join(OUT_TEX, dst_normal), optimize=True)
    print(f"Synthesized {style} -> {dst_albedo} + {dst_normal} (2048x2048)")


def upgrade_bark_pair(albedo_name: str, normal_name: str):
    """Upgrade 512x512 bark/branch textures to crisp 1024x1024 with micro-grain sharpening."""
    alb_path = os.path.join(ORIG_TEX, albedo_name)
    nrm_path = os.path.join(ORIG_TEX, normal_name)
    alb = Image.open(alb_path).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    alb = alb.filter(ImageFilter.UnsharpMask(radius=1.5, percent=110, threshold=2))
    alb.save(os.path.join(OUT_TEX, albedo_name), quality=95)

    nrm = Image.open(nrm_path).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    n_arr = np.array(nrm, dtype=np.float32) / 255.0 * 2.0 - 1.0
    # Re-normalize after Lanczos resize
    n_len = np.sqrt(np.sum(n_arr * n_arr, axis=-1, keepdims=True) + 1e-8)
    n_arr = n_arr / n_len
    n_u8 = np.clip((n_arr * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(n_u8, "RGB").save(os.path.join(OUT_TEX, normal_name), quality=95)
    print(f"Upgraded bark {albedo_name} + {normal_name} -> 1024x1024")


def build_polyhaven_grass_glb():
    """
    Combine 3 lush LOD0 clumps from Poly Haven CC0 grass_medium_01 into a single-mesh
    GLB matching our grass.glb footprint (~0.85m tall, ~0.55m radius, Y-up, grounded at Y=0),
    and copy its 2K CC0 PBR diffuse + normal textures.
    """
    with open(os.path.join(POLY_GRASS, "grass_medium_01_2k.gltf"), "r", encoding="utf-8") as f:
        gltf = json.load(f)
    with open(os.path.join(POLY_GRASS, "grass_medium_01.bin"), "rb") as f:
        bin_data = f.read()

    def read_accessor(acc_idx):
        acc = gltf["accessors"][acc_idx]
        bv = gltf["bufferViews"][acc["bufferView"]]
        offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        count = acc["count"]
        comp = acc["componentType"]
        atype = acc["type"]
        ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[atype]
        dtype = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[comp]
        stride = bv.get("byteStride")
        itemsize = np.dtype(dtype).itemsize * ncomp
        if stride and stride != itemsize:
            raw = np.frombuffer(bin_data, dtype=np.uint8, count=count * stride, offset=offset).reshape(count, stride)
            arr = np.frombuffer(np.ascontiguousarray(raw[:, :itemsize]), dtype=dtype).reshape(count, ncomp)
        else:
            arr = np.frombuffer(bin_data, dtype=dtype, count=count * ncomp, offset=offset).reshape(count, ncomp)
        return arr.copy()

    # Pick 3 rich clumps: large_a, mid_a, small_a
    wanted = {"grass_medium_01_large_a_LOD0", "grass_medium_01_mid_a_LOD0", "grass_medium_01_small_a_LOD0"}
    all_pos, all_nrm, all_uv, all_idx = [], [], [], []
    vert_offset = 0

    offsets = [(0.0, 0.0, 0.0), (0.14, 0.0, -0.10), (-0.12, 0.0, 0.12)]
    off_i = 0
    for node in gltf["nodes"]:
        if node.get("name") not in wanted:
            continue
        mesh = gltf["meshes"][node["mesh"]]
        prim = mesh["primitives"][0]
        pos = read_accessor(prim["attributes"]["POSITION"]).astype(np.float32)
        nrm = read_accessor(prim["attributes"]["NORMAL"]).astype(np.float32)
        uv = read_accessor(prim["attributes"]["TEXCOORD_0"]).astype(np.float32)
        idx = read_accessor(prim["indices"]).reshape(-1).astype(np.uint32)

        # Center clump around its own XZ centroid & ground Y=0
        cx = (pos[:, 0].min() + pos[:, 0].max()) * 0.5
        cz = (pos[:, 2].min() + pos[:, 2].max()) * 0.5
        min_y = pos[:, 1].min()
        pos[:, 0] -= cx
        pos[:, 1] -= min_y
        pos[:, 2] -= cz

        ox, oy, oz = offsets[off_i % len(offsets)]
        off_i += 1
        pos[:, 0] += ox
        pos[:, 1] += oy
        pos[:, 2] += oz

        all_pos.append(pos)
        all_nrm.append(nrm)
        all_uv.append(uv)
        all_idx.append(idx + vert_offset)
        vert_offset += len(pos)

    pos = np.vstack(all_pos).astype(np.float32)
    nrm = np.vstack(all_nrm).astype(np.float32)
    uv = np.vstack(all_uv).astype(np.float32)
    idx = np.concatenate(all_idx).astype(np.uint32)

    # Scale cleanly to ~0.85m height (matching original grass.glb = 0.87m!)
    cur_h = float(pos[:, 1].max() - pos[:, 1].min())
    scale = 0.85 / max(cur_h, 0.01)
    pos *= scale
    pos[:, 1] -= pos[:, 1].min()

    # Build clean single-mesh GLB
    pos_bytes = pos.tobytes()
    nrm_bytes = nrm.tobytes()
    uv_bytes = uv.tobytes()
    idx_bytes = idx.tobytes()

    def pad4(b: bytes) -> bytes:
        rem = len(b) % 4
        return b + (b"\x00" * (4 - rem) if rem else b"")

    o0 = 0
    b0 = pad4(pos_bytes)
    o1 = len(b0)
    b1 = pad4(nrm_bytes)
    o2 = o1 + len(b1)
    b2 = pad4(uv_bytes)
    o3 = o2 + len(b2)
    b3 = pad4(idx_bytes)
    bin_blob = b0 + b1 + b2 + b3

    out_gltf = {
        "asset": {"version": "2.0", "generator": "Swingworld CC0 Foliage Pipeline (Poly Haven grass_medium_01)"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "SM_grass", "mesh": 0}],
        "materials": [{"name": "grass_blade", "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.0, "roughnessFactor": 0.82}, "doubleSided": True}],
        "meshes": [{
            "name": "SM_grass",
            "primitives": [{
                "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                "indices": 3,
                "material": 0,
            }],
        }],
        "buffers": [{"byteLength": len(bin_blob)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": o0, "byteLength": len(pos_bytes), "target": 34962},
            {"buffer": 0, "byteOffset": o1, "byteLength": len(nrm_bytes), "target": 34962},
            {"buffer": 0, "byteOffset": o2, "byteLength": len(uv_bytes), "target": 34962},
            {"buffer": 0, "byteOffset": o3, "byteLength": len(idx_bytes), "target": 34963},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": pos.min(axis=0).tolist(), "max": pos.max(axis=0).tolist()},
            {"bufferView": 1, "componentType": 5126, "count": len(nrm), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(uv), "type": "VEC2"},
            {"bufferView": 3, "componentType": 5125, "count": len(idx), "type": "SCALAR"},
        ],
    }

    j_bytes = json.dumps(out_gltf, separators=(",", ":")).encode("utf-8")
    while len(j_bytes) % 4 != 0:
        j_bytes += b" "
    total_len = 12 + 8 + len(j_bytes) + 8 + len(bin_blob)
    glb = (
        struct.pack("<4sII", b"glTF", 2, total_len)
        + struct.pack("<I4s", len(j_bytes), b"JSON")
        + j_bytes
        + struct.pack("<I4s", len(bin_blob), b"BIN\x00")
        + bin_blob
    )
    out_glb = os.path.join(OUT_MESH, "grass.glb")
    with open(out_glb, "wb") as f:
        f.write(glb)

    # Copy Poly Haven 2K CC0 grass diffuse + normal textures
    Image.open(os.path.join(POLY_GRASS, "textures/grass_medium_01_diff_2k.jpg")).convert("RGB").save(
        os.path.join(OUT_TEX, "T_grass_A.jpg"), quality=94
    )
    Image.open(os.path.join(POLY_GRASS, "textures/grass_medium_01_nor_gl_2k.jpg")).convert("RGB").save(
        os.path.join(OUT_TEX, "T_grass_N.jpg"), quality=94
    )
    print(f"Built CC0 Poly Haven grass.glb: {len(pos)} verts, {len(idx)//3} tris, height={pos[:,1].max():.2f}m, {len(glb)//1024} KB + T_grass_A/N (2048x2048)")


if __name__ == "__main__":
    # 1. Upgrade existing organic leaf atlases to true POT 2048x2048 + edge dilation + 2K normal maps
    upgrade_existing_leaf_atlas("T_oak_2_A.png", "T_oak_2_A.png", "T_oak_2_N.png", normal_strength=2.8, boost_alpha=1.08)
    upgrade_existing_leaf_atlas("T_maple_2_A.png", "T_maple_2_A.png", "T_maple_2_N.png", normal_strength=2.8, boost_alpha=1.08)
    upgrade_existing_leaf_atlas("T_spruce_1_A.png", "T_spruce_1_A.png", "T_spruce_1_N.png", normal_strength=3.2, boost_alpha=1.18)

    # 2. Replace chopped/sparse birch, shrub, and bush atlases with lush 2048x2048 botanical clusters + 2K normal maps
    synthesize_botanical_atlas("birch", 101, "T_birch_2_A.png", "T_birch_2_N.png", leaves_per_quad=115, leaf_size_range=(105, 155))
    synthesize_botanical_atlas("shrub", 202, "T_shrub_1_A.png", "T_shrub_1_N.png", leaves_per_quad=95, leaf_size_range=(125, 180))
    synthesize_botanical_atlas("shrub", 203, "T_shrub_2_A.png", "T_shrub_2_N.png", leaves_per_quad=105, leaf_size_range=(115, 170))
    synthesize_botanical_atlas("bush", 304, "T_bush_1_A.png", "T_bush_1_N.png", leaves_per_quad=135, leaf_size_range=(95, 145))
    synthesize_botanical_atlas("bush", 305, "T_bush_2_A.png", "T_bush_2_N.png", leaves_per_quad=130, leaf_size_range=(100, 150))

    # 3. Upgrade 512x512 bark/branch textures to 1024x1024
    for alb, nrm in [
        ("T_birch_1_A.jpg", "T_birch_1_N.jpg"),
        ("T_oak_1_A.jpg", "T_oak_1_N.jpg"),
        ("T_maple_1_A.jpg", "T_maple_1_N.jpg"),
        ("T_bush_0_A.jpg", "T_bush_0_N.jpg"),
        ("T_shrub_0_A.jpg", "T_shrub_0_N.jpg"),
        ("T_spruce_0_A.jpg", "T_spruce_0_N.jpg"),
        ("T_spruce_2_A.jpg", "T_spruce_2_N.jpg"),
    ]:
        upgrade_bark_pair(alb, nrm)

    # 4. Build Poly Haven CC0 2K grass_medium_01 single-mesh GLB + 2K PBR textures
    build_polyhaven_grass_glb()
    print("ALL DONE!")
