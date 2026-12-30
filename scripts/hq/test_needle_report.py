import unittest
import numpy as np

from needle_report import coverage, measure, compare, thirds


class NeedleTests(unittest.TestCase):
    def test_key(self):
        image = np.array([[[255, 0, 236], [245, 245, 245], [30, 135, 32]]], dtype=np.uint8)
        self.assertEqual(coverage(image).tolist(), [[True, False, False]])

    def test_open_edges_and_size_limits(self):
        m = np.ones((20, 24), dtype=bool)
        m[0:4, 3] = False
        m[5:7, 3:5] = False
        m[6:14, 6:14] = False
        m[5:18, 15:20] = False
        self.assertEqual(measure(m), dict(hull=437, pixels=343, enclosed_area=476, small=1, large=1))

    def test_new_opening_does_not_replace_lost_gap(self):
        before = np.ones((30, 30), dtype=bool)
        before[2:12, 2:12] = False
        before[20, 2] = False
        after = np.ones_like(before)
        after[15:25, 15:25] = False
        self.assertEqual(compare(before, before)["large_retained"], 1.)
        self.assertEqual(compare(before, after)["large_retained"], 0.)
        self.assertEqual(compare(before, after)["small_reduction"], 1.)

    def test_control_envelope_stays_fixed(self):
        before = np.ones((30, 20), dtype=bool)
        after = before.copy()
        after[10:20, :15] = False
        self.assertEqual(thirds(before, after), [1., .25, 1.])
