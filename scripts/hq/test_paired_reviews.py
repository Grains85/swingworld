import unittest
from decimal import Decimal
from paired_reviews import group, scores, view_deltas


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

    def test_views(self):
        names = ["Tee", "Flyover", "Ball in rough", "Green"]
        rows = [f"| {name} | 6 | **6.{i}** |" for i, name in enumerate(names)]
        header = "| Category | Tee | Flyover | Rough | Green |\n"
        arrows = "| View score | 6→6 | 6→6.1 | 6→6.2 | 6→6.3 |"
        cols = ("| Previous, frames 7–10 | 6 | 6 | 6 | 6 |\n"
                "| Candidate, frames 11–14 | 6 | 6.1 | 6.2 | 6.3 |")
        for table in ("\n".join(rows[::-1]), header+arrows, header+cols):
            self.assertEqual(view_deltas(table), [Decimal(i)/10 for i in range(4)])

    def test_unknown_view_layout(self):
        for report in ("| Tee | 4 | 5 |", "| Category | Rough | Tee | Flyover | Green |"):
            with self.assertRaises(ValueError):
                view_deltas(report)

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
