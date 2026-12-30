"""Fixed summer tee and flyover diagnostics. Requires numpy and ffmpeg."""
import json
from pathlib import Path
import struct
import subprocess
import sys

import numpy as np


def crop(folder, view, rect):
    path = folder / f"autumn-ridge_h1_sommar_{view}.png"
    with path.open("rb") as stream:
        header = stream.read(24)
    if header[:8] != bytes.fromhex("89504e470d0a1a0a") or struct.unpack(">II", header[16:]) != (1920, 1080):
        raise ValueError(f"Expected a 1920x1080 PNG: {path}")
    x, y, w, h = rect
    rgb = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-frames:v", "1",
        "-vf", f"crop={w}:{h}:{x}:{y}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"
    ])
    return np.frombuffer(rgb, np.uint8).reshape(h, w, 3)


def sand(folder):
    r, g, b = crop(folder, "fly2", (1315, 548, 200, 33)).transpose(2, 0, 1)
    return (r > 154) & (g > 148) & (b > 112) & (r > g)


def edge_alignment(y):
    """Structure tensor anisotropy after suppressing individual turf blades.

    Zero means no dominant edge direction, one means parallel edges.
    Report contrast separately because a blank bank also returns zero.
    """
    y = np.asarray(y, dtype=float)
    for _ in range(5):
        y = (y[:-2, :] + 2*y[1:-1, :] + y[2:, :])/4
        y = (y[:, :-2] + 2*y[:, 1:-1] + y[:, 2:])/4
    gradients = np.stack(np.gradient(y))[:, 1:-1, 1:-1].reshape(2, -1)
    lo, hi = np.linalg.eigvalsh(gradients @ gradients.T)
    if hi <= 0:
        return 0.0
    return float((hi-max(lo, 0))/(hi+max(lo, 0)))


def bank(folder):
    y = crop(folder, "tee", (1300, 360, 540, 95)) @ [.2126, .7152, .0722]
    dark = y < 45
    tiles = y[15:79, 14:526].reshape(2, 32, 16, 32)
    return dict(
        dark_fraction=float(dark.mean()),
        edge_alignment=edge_alignment(y),
        transitions_per_row=float((dark[:, 1:] != dark[:, :-1]).sum()/len(y)),
        tile_rms=float(np.sqrt(tiles.var(axis=(1, 3)).mean())),
        block_contrast=float(y.reshape(95, 6, 90).mean(axis=(0, 2)).std()),
    )


def compare(control, candidate):
    lit = sand(control)
    if not lit.any():
        raise ValueError("No illuminated reference sand")
    base = bank(control)
    test = bank(candidate)
    return dict(
        candidate=candidate.name, control=control.name, **test,
        control_edge_alignment=base["edge_alignment"],
        reference_pixels=int(lit.sum()),
        retained_fraction=float(sand(candidate)[lit].mean()),
        relative_tile_rms=test["tile_rms"]/base["tile_rms"],
        relative_block_contrast=test["block_contrast"]/base["block_contrast"],
    )


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit("usage: canopy_report.py CONTROL CANDIDATE ...")
    for folder in sys.argv[2:]:
        print(json.dumps(compare(Path(sys.argv[1]), Path(folder))))
