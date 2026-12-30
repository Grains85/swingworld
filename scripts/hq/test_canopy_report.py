import unittest
from unittest.mock import patch
from pathlib import Path

import numpy as np
from canopy_report import compare


def synthetic(folder, view, rect):
    if view == "fly2":
        sand = np.full((33, 200, 3), (170, 155, 140), dtype=np.uint8)
        if folder.name == "darker":
            sand[:, :50] = 0
        return sand
    image = np.zeros((95, 540, 3), dtype=np.uint8)
    image[:, 110:300] = 160
    return image


class CanopyTests(unittest.TestCase):
    @patch("canopy_report.crop", side_effect=synthetic)
    def test_controls(self, _):
        result = compare(Path("a"), Path("a"))
        self.assertEqual(result["relative_tile_rms"], 1.)
        self.assertEqual(result["relative_block_contrast"], 1.)
        self.assertEqual(result["transitions_per_row"], 2.)
        self.assertEqual(result["retained_fraction"], 1.)

    @patch("canopy_report.crop", side_effect=synthetic)
    def test_lost_sand(self, _):
        self.assertEqual(compare(Path("a"), Path("darker"))["retained_fraction"], .75)

    @patch("canopy_report.crop", return_value=np.zeros((33, 200, 3)))
    def test_no_sand(self, _):
        with self.assertRaises(ValueError):
            compare(Path("empty"), Path("b"))


if __name__ == "__main__":
    unittest.main()
