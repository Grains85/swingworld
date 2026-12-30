import unittest

import numpy as np

from rough_cover import compare, key_fraction


class CoverTests(unittest.TestCase):
    def test_requires_both_channels_without_uint_wrap(self):
        image = np.array([[[255, 0, 255], [95, 65, 98], [0, 200, 0],
                           [240, 16, 20], [20, 16, 255]]], dtype=np.uint8)
        self.assertEqual(key_fraction(image, 30), .2)
        self.assertEqual(key_fraction(image, 10), .4)

    def test_relative_reduction_and_negative_change(self):
        before = np.array([[[55, 10, 55], [55, 10, 55], [0, 0, 0]]])
        after = before.copy()
        after[0, 1] = 0
        self.assertEqual(compare(before, after)[30]["reduction"], .5)
        self.assertEqual(compare(after, before)[30]["reduction"], -1.)
        self.assertIsNone(compare(before, after)[50]["reduction"])

    def test_invalid_images(self):
        image = np.zeros((2, 3, 3))
        for bad in (image, image[:1], image[:0], image[:, :, :2]):
            with self.assertRaises(ValueError):
                compare(image, bad)
        with self.assertRaises(ValueError):
            key_fraction(image[:0], 10)
