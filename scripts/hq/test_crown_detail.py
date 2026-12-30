import unittest
import numpy as np
from crown_detail import metrics


class CrownDetail(unittest.TestCase):
    def test_exposure(self):
        image = np.random.default_rng(42).integers(0, 256, (100, 100, 3), dtype=np.uint8)
        self.assertAlmostEqual(metrics(image)["ratio"], metrics(image*.7)["ratio"])

    def test_uniform(self):
        with self.assertRaises(ValueError):
            metrics(np.zeros((100, 100, 3)))

    def test_blue_threshold_no_wrap(self):
        image = np.array([[[250, 81, 109], [140, 150, 182]]]*100, dtype=np.uint8)
        self.assertEqual(metrics(image)["sky"], .5)

    def test_add_visible_groups(self):
        image = np.random.default_rng(33).uniform(50, 80, (120, 200, 3))
        grouped = image.copy()
        grouped[:, 40:90] *= 1.9
        self.assertGreater(metrics(grouped)["ratio"], metrics(image)["ratio"])


if __name__ == "__main__":
    unittest.main()
