import unittest

import numpy as np

from canopy_report import edge_alignment


class AlignmentTests(unittest.TestCase):
    def test_constant(self):
        self.assertEqual(edge_alignment(np.full((95, 540), 71)), 0)

    def test_parallel(self):
        i, j = np.indices((95, 540))
        for axis in (i, j, i+j, i-j):
            self.assertAlmostEqual(edge_alignment(np.sin(axis/5)), 1, places=5)

    def test_crossed(self):
        i, j = np.indices((110, 110))
        self.assertLess(edge_alignment(np.cos(i*np.pi/5)+np.cos(j*np.pi/5)), .01)
