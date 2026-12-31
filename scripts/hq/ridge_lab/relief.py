"""Estimate terrain-only shadow coverage and diffuse response in the landing area.

Run with RIDGE_PACKET pointing at the captured game packet. Uses bilinear
packet heights and centred one-metre gradients. Ignores foliage, dynamic
occluders, material normals and sky illumination. Not a GPU pass capture.
"""
import numpy as np
from grid import base, d


def main():
    if d["course"] != "autumn-ridge" or d["hole"] != 1 or not d["heightsSculpted"]:
        raise ValueError("Requires the sculpted Autumn Ridge 1 packet")
    # Camera coordinates in metres, with positive q towards negative world Z.
    eye = np.array([23.098307702933873, 8.519739889061391, 91.69282401146492])
    forward = np.array([33.48025681536252, 1.2, 143.69640240868384]) - eye
    forward /= np.linalg.norm(forward)
    right = np.cross([0, 1, 0], forward)
    right /= np.linalg.norm(right)
    up = np.cross(forward, right)
    px, py = np.meshgrid(np.arange(741, 980, 3), np.arange(345, 442, 3))
    focal = 540 / np.tan(np.deg2rad(28))
    rays = forward + ((px - 960)[..., None] * right + (540 - py)[..., None] * up) / focal
    rx, ry, rq = rays.reshape(-1, 3).T

    # Start on the pond side of the far bank. Bracket the first intersection.
    t = np.arange(80, 270, .5)[:, None]
    delta = base(eye[0] + t * rx, -eye[2] - t * rq) - (eye[1] + t * ry)
    if np.any(delta[0] >= 0) or np.any(delta.max(axis=0) <= 0):
        raise ValueError("The chosen rays no longer bracket this landing area")
    i = (delta > 0).argmax(axis=0)
    j = np.arange(len(rx))
    depth = t[i, 0] - .5 * delta[i, j] / (delta[i, j] - delta[i - 1, j])
    x, q = eye[0] + depth * rx, eye[2] + depth * rq
    h = base(x, -q)
    dx = (base(x + 1, -q) - base(x - 1, -q)) / 2
    dq = (base(x, -q - 1) - base(x, -q + 1)) / 2
    azimuth = d["teeHeading"] + 1.17
    sx, sq = np.sin(azimuth), np.cos(azimuth)
    horizon = np.full_like(h, -np.inf)
    for distance in range(1, 81):
        slope = (base(x + distance * sx, -q - distance * sq) - h) / distance
        horizon = np.maximum(horizon, slope)
    for degrees in (48, 23):
        angle = np.deg2rad(degrees)
        direct = (np.sin(angle) - np.cos(angle) * (sx * dx + sq * dq)) / np.sqrt(1 + dx**2 + dq**2)
        print(degrees, "degrees, terrain occlusion", np.count_nonzero(horizon > np.tan(angle)),
              "of", len(x), "N dot L percentiles 10/50/90", np.percentile(direct, [10, 50, 90]))


if __name__ == "__main__":
    main()
