import unittest

from timing_audit import audit


class TimingAuditTests(unittest.TestCase):
    def test_detects_counter_without_removing_wall_miss(self):
        rows = [[10, 281, 1, 10, 1]] * 490 + [[32, 9, 1, 32, 1]]
        result = audit(rows)
        self.assertTrue(result['suspect_gpu'])
        self.assertEqual(result['late'], 1)
        self.assertEqual(result['frames'], 491)

    def test_hitch_is_not_counter_corruption(self):
        result = audit([[10, 10, 1], [115, 113, 1], [18, 19, 1]])
        self.assertFalse(result['suspect_gpu'])
        self.assertEqual(result['late'], 2)

    def test_invalid_input(self):
        for rows in [[], [[0, 3, 1]], [[10, float('nan'), 1]], [[10, 8, 0]]]:
            with self.assertRaises(ValueError):
                audit(rows)
