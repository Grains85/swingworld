import unittest
from decimal import Decimal
from paired_reviews import group, scores


class ReviewTests(unittest.TestCase):
    def test_select_scores_instead_of_threshold(self):
        pair = scores("| **Overall** | **6.625** | **6.60** | **9.0** |")
        self.assertEqual(pair[1] - pair[0], Decimal("-0.025"))

    def test_text_formats(self):
        for sep in (":", ""):
            pair = scores(f"**Previous build{sep} 6.2/10 · Candidate{sep} 5.7/10**")
            self.assertEqual(pair[1] - pair[0], Decimal("-0.5"))

    def test_incomplete_is_not_a_tie(self):
        with self.assertRaises(ValueError):
            scores("Overall candidate 6.5")

    def test_shared_baseline(self):
        data = dict(backend="codex", requested_model="astra", prompt="p",
                    images=[f"a/{i}" for i in range(15)])
        key = group(data)
        data["images"][10] = "b/10"
        self.assertEqual(key, group(data))
        for i in (0, 6, 14):
            data["images"][i] = f"b/{i}"
            self.assertNotEqual(key, group(data))
            data["images"][i] = f"a/{i}"
        for field in ("backend", "requested_model", "prompt"):
            self.assertNotEqual(key, group({**data, field: "other"}))


if __name__ == "__main__":
    unittest.main()
