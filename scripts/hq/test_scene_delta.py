import unittest

import numpy as np
from scene_delta import footprint


class DeltaTests(unittest.TestCase):
    def setUp(self):
        self.base = np.full((80, 80, 3), 130, np.uint8)

    def test_signed_difference(self):
        scene = self.base.copy()
        scene[:40, :40] -= 11
        scene[40:, :40] += 10
        self.assertEqual(footprint(self.base, scene, 40), .25)

    def test_detail_cancels_only_at_larger_scale(self):
        scene = self.base.copy()
        scene[:8] += 40
        scene[8:16] -= 40
        self.assertAlmostEqual(footprint(self.base, scene, 8), .2)
        self.assertEqual(footprint(self.base, scene, 40), 0)

    def test_alignment(self):
        for other in (self.base[1:], self.base[:, :, 0]):
            with self.assertRaises(ValueError):
                footprint(self.base, other, 8)
        with self.assertRaises(ValueError):
            footprint(self.base, self.base, 9)
