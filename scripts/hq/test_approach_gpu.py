from io import StringIO
import unittest

import numpy as np

from approach_gpu import align, interval, read_profile


class ProfileTests(unittest.TestCase):
    def test_expanding_columns(self):
        head = 'EVENTS,FrameTime,GPUTime,GPU/Basepass'
        keys, rows = read_profile(StringIO(
            f'{head}\n,11,10,2\n,12,11,3,7\n{head},New\n[Metadata],...'))
        self.assertEqual(keys, ['FrameTime', 'GPUTime', 'GPU/Basepass'])
        np.testing.assert_equal(rows, [[11, 10, 2], [12, 11, 3]])
        with self.assertRaises(ValueError):
            read_profile(StringIO(f'{head}\n,11,10\n'))
        with self.assertRaises(ValueError):
            read_profile(StringIO(f'{head}\nEVENTS,Changed\n'))

    def test_recover_offset(self):
        rng = np.random.default_rng(42)
        profile = rng.normal(15, 2, 5300)
        ticks = profile[710:]
        self.assertEqual(align(ticks, profile)[0], 710)
        for bad in [ticks[:200], ticks[::-1], np.ones_like(ticks), np.tile(ticks[:50], 90)]:
            with self.assertRaises(ValueError):
                align(bad, profile)
        with self.assertRaises(ValueError):
            align(ticks, np.tile(ticks, 2))

    def test_frame_start_boundaries(self):
        ticks = np.column_stack((np.full(800, 10), np.arange(800)))
        shot = ticks[100:700]
        self.assertEqual(interval(ticks, np.arange(800), 10, shot, 2, 5), 459.5)
        with self.assertRaises(ValueError):
            interval(ticks, np.arange(600), 10, shot, 2, 5)
