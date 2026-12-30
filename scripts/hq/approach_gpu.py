"""Align an Unreal CSV profile to gameplay. Diagnostic only, never an FPS pass."""
import csv
import json
from pathlib import Path
import re
import sys

import numpy as np


def read_profile(stream):
    rows = csv.reader(stream)
    keys = next(rows)
    if not {'GPUTime', 'GPU/Basepass', 'FrameTime'} <= set(keys):
        raise ValueError('Missing GPU profile counters')
    indices = [i for i, key in enumerate(keys) if key.startswith('GPU/') or
               key in ('FrameTime', 'GPUTime', 'RenderThreadTime')]
    values = []
    for row in rows:
        # New counters are appended during capture. Never drop frames on width changes.
        if row and row[0] == 'EVENTS':
            if row[:len(keys)] != keys:
                raise ValueError('Changed profile column order')
            break
        if len(row) <= indices[-1]:
            raise ValueError('Incomplete frame')
        values.append([float(row[i] or '0') for i in indices])
    return [keys[i] for i in indices], np.array(values)


def align(timings, profile):
    # Skip startup and reserve room for the capture to have started earlier.
    n = min(len(profile) - 1350, len(timings) - 600, 3600)
    if n <= 300:
        raise ValueError('Too few frames')
    a = timings[500:500+n]
    a = a - a.mean()
    if not np.linalg.norm(a):
        raise ValueError('Constant timing trace')
    sums = np.convolve(profile, np.ones(n), 'valid')
    squares = np.convolve(profile ** 2, np.ones(n), 'valid')
    norm = np.sqrt(np.maximum(1e-12, squares - sums ** 2 / n))
    scores = np.correlate(profile, a, 'valid') / (norm * np.linalg.norm(a))
    j = int(scores.argmax())
    if not scores[j] > .95 or np.count_nonzero(scores > .95) != 1:
        raise ValueError('Unreliable or ambiguous GPU timing alignment')
    return j - 500, float(scores[j])


def interval(timings, profile, offset, shot, start, end):
    shot = np.asarray(shot)[:, :2]
    matches = np.flatnonzero((timings == shot[0]).all(axis=1))
    first, = [i for i in matches if np.array_equal(timings[i:i+len(shot)], shot)]
    elapsed = (shot[:, 0].cumsum() - shot[:, 0]) / 1000
    frames = first + offset + np.flatnonzero((elapsed >= start) & (elapsed < end))
    if not len(frames) or frames[0] < 0 or frames[-1] >= len(profile) or elapsed[-1] < end:
        raise ValueError('Profile does not cover the requested interval')
    return profile[frames].mean(axis=0)


def report(path, folder):
    with path.open(encoding='utf-8-sig') as stream:
        keys, profile = read_profile(stream)
    ticks = re.findall(r'HQ_TIMING\] wall=([\d.]+) gpu=([\d.]+)', (folder / 'engine.log').read_text())
    timings = np.array(ticks, float)
    offset, correlation = align(timings[:, 1], profile[:, keys.index('GPUTime')])
    shot = json.loads((folder / 'motion.json').read_text())['rows']['approach0']
    early = interval(timings, profile, offset, shot, 0, 2)
    slow = interval(timings, profile, offset, shot, 2, 5)
    print(f'GPU shift {offset}, correlation {correlation:.5f}')
    print('counter,0-2s_ms,2-5s_ms,delta_ms')
    for i in np.argsort(early - slow):
        print(f'{keys[i]},{early[i]:.3f},{slow[i]:.3f},{slow[i]-early[i]:.3f}')


if __name__ == '__main__':
    report(Path(sys.argv[1]), Path(sys.argv[2]))
