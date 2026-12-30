import unittest
import numpy as np
from stand_change import compare


class Movement(unittest.TestCase):
    def test_large_change(self):
        a = np.full((10, 10, 3), 200, dtype=np.uint8)
        b = a.copy()
        b[:3] = 50
        out = compare(a, a, b)
        self.assertAlmostEqual(out['changed_fraction'], .3)
        self.assertIsNone(out['investigate'])
        self.assertIsNone(out['added'])

    def test_no_additions(self):
        a = np.zeros((10, 10, 3))
        out = compare(a, a, a+120, '[HQ_STAND] knoll=A added=0')
        self.assertEqual(out['investigate'], 'no instances placed')

    def test_control_noise(self):
        a = np.zeros((10, 10, 3))
        self.assertTrue(compare(a, a+20, a+30)['investigate'])
        self.assertTrue(compare(a, a, a+8)['investigate'])
