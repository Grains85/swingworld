import unittest

import numpy as np
from stand_light import compare, measure


class ExposureTests(unittest.TestCase):
    def test_keep_separate(self):
        image = np.full((100, 100, 3), 100)
        control = measure(image)
        image[62:88, 18:60] = 95
        image[32:41, 32:54] = 105
        self.assertTrue(compare(control, measure(image))['within_five_percent'])
        image[32:41, 32:54] = 106
        self.assertFalse(compare(control, measure(image))['within_five_percent'])

    def test_local_contrast(self):
        image = np.full((100, 100, 3), 100)
        image[18:26, 72:96] = 50
        out = measure(image)
        self.assertAlmostEqual(out['right_crown']['spread'], 50)
        self.assertEqual(out['shore']['spread'], 0)

    def test_black_control(self):
        dark = measure(np.zeros((100, 100, 3)))
        with self.assertRaises(ValueError):
            compare(dark, dark)
