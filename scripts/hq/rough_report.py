"""Measure the 1080p roughball crop from capture_batch. Requires ffmpeg.

A clear ball alone can coexist with oversized foreground blades. Report
horizontal runs in the foreground as well. Measurements supplement the
independent review, they do not assign a visual acceptance score.
"""
import json
import struct
import subprocess
import sys
from pathlib import Path


def report(folder):
    image = folder / "autumn-ridge_h1_sommar_roughball.png"
    with image.open("rb") as stream:
        header = stream.read(24)
    if header[:8] != bytes.fromhex("89504e470d0a1a0a") or struct.unpack(">II", header[16:]) != (1920, 1080):
        raise ValueError(f"Expected a 1920x1080 PNG: {image}")
    rgb = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(image), "-frames:v", "1",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"
    ])
    if len(rgb) != 1920 * 1080 * 3:
        raise ValueError("Incomplete RGB frame")
    white = 0
    for y in range(500, 580):
        for x in range(920, 1000):
            pos = (y * 1920 + x) * 3
            pixel = rgb[pos:pos + 3]
            white += min(pixel) > 120 and max(pixel) - min(pixel) < 42
    longest = 0
    dark = 0
    for y in range(555, 1080):
        run = 0
        for x in range(920):
            pos = (y * 1920 + x) * 3
            r, g, b = rgb[pos:pos + 3]
            if 2126 * r + 7152 * g + 722 * b < 350000:
                dark += 1
                run += 1
                if run > longest:
                    longest = run
            else:
                run = 0
    return dict(capture=folder.name, nearWhite=white, maxDarkRun=longest,
                darkPercent=round(100 * dark / (920 * 525), 2))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Provide at least one capture directory")
    for arg in sys.argv[1:]:
        print(json.dumps(report(Path(arg))))
