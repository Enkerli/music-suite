"""python3 -m unittest discover tools/budscale  (no macOS needed)"""
import json
import unittest

import budscale as b

MESSIAEN3_C = 3549  # {0,2,3,4,6,7,8,10,11}, leftmost = LSB


class Masks(unittest.TestCase):
    def test_suite_convention(self):
        self.assertEqual(b.pcs_to_mask([0, 2, 4, 5, 7, 9, 11]), 2741)  # C Ionian, not 2773
        self.assertEqual(b.mask_to_pcs(MESSIAEN3_C), [0, 2, 3, 4, 6, 7, 8, 10, 11])


class Spelling(unittest.TestCase):
    def names(self, rel, mode="structural"):
        return [b.interval_name(iv) for iv in b.spell(rel, mode)]

    def test_heptatonic_is_structural(self):
        self.assertEqual(self.names([0, 2, 4, 5, 7, 9, 11]), ["P1", "M2", "M3", "P4", "P5", "M6", "M7"])
        # Lydian ♭7 as the Bud apps store it uses d5; structurally it is A4.
        self.assertEqual(self.names([0, 2, 4, 6, 7, 9, 10]), ["P1", "M2", "M3", "A4", "P5", "M6", "m7"])
        self.assertEqual(self.names([0, 1, 3, 5, 6, 8, 10]), ["P1", "m2", "m3", "P4", "d5", "m6", "m7"])

    def test_non_heptatonic_uses_the_table(self):
        self.assertEqual(self.names([0, 2, 3, 4, 6, 7, 8, 10, 11]),
                         ["P1", "M2", "m3", "M3", "A4", "P5", "m6", "m7", "M7"])

    def test_semitones_always_survive(self):
        for mask in range(1, 4096, 37):
            rel = b.mask_to_pcs(mask)
            rel = [(pc - rel[0]) % 12 for pc in rel]
            for mode in ("structural", "raw"):
                self.assertEqual([iv["semitones"] for iv in b.spell(rel, mode)], rel)

    def test_quality_codes_match_the_store(self):
        # From a real group.bud: Balinese = P1 m2 m3 P5 m6 → qualities 1 2 2 1 2.
        self.assertEqual([iv["quality"] for iv in b.spell([0, 1, 3, 7, 8], "structural")], [1, 2, 2, 1, 2])


class Keys(unittest.TestCase):
    def test_observed_keys(self):
        self.assertEqual(b.parse_root("Bb"), (10, {"type": 11, "accidental": -1}))  # seen in the store
        self.assertEqual(b.parse_root("F#"), (6, {"type": 5, "accidental": 1}))     # seen in the store
        self.assertEqual(b.parse_root("B♭")[0], 10)
        self.assertEqual(b.parse_root("10"), (10, {"type": 11, "accidental": -1}))
        self.assertEqual(b.key_name({"type": 11, "accidental": -1}), "B♭")

    def test_describe_round_trip(self):
        scale = {"description": "t", "intervals": b.spell([0, 2, 3, 4, 6, 7, 8, 10, 11], "structural")}
        text = b.describe(json.loads(json.dumps(scale)), {"type": 0, "accidental": 0})
        self.assertIn(f"mask       {MESSIAEN3_C}", text)


if __name__ == "__main__":
    unittest.main()


class Library(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import os
        cls.names = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pcs-names.json")
        cls.all = b.library_scales(cls.names, only_named=False, sizes=None, all_names=False)

    def test_every_rooted_set_once(self):
        self.assertEqual(len(self.all), 2048)
        self.assertEqual(len({sc["description"] for sc in self.all}), 2048)
        masks = {b.pcs_to_mask(iv["semitones"] for iv in sc["intervals"]) for sc in self.all}
        self.assertEqual(masks, {m for m in range(1, 4096) if m & 1})

    def test_names_carry_their_mask(self):
        by = {sc["description"]: sc for sc in self.all}
        self.assertIn("Ionian (2741)", by)        # not 2773 (that's Lydian)
        self.assertIn("Lydian (2773)", by)
        self.assertIn("Messiaen mode 3 (3549)", by)
        self.assertIn("PCS 3", by)                 # {0,1}: no name
        for d in by:
            self.assertTrue(b.LIBRARY_NAME.search(d), d)

    def test_ordered_by_size_then_mask(self):
        keys = [(len(sc["intervals"]), b.pcs_to_mask(iv["semitones"] for iv in sc["intervals"])) for sc in self.all]
        self.assertEqual(keys, sorted(keys))

    def test_filters(self):
        named = b.library_scales(self.names, only_named=True, sizes=range(7, 8), all_names=False)
        self.assertTrue(all(len(sc["intervals"]) == 7 and "(" in sc["description"] for sc in named))


class MusicTheoryV1(unittest.TestCase):
    """ScaleBud reads MusicTheory v1 only (Cem Olcay, 2026-11-30): quality is the
    plain 0..4 enum (d, P, m, M, A), with no doubly-altered or signed v2 qualities."""
    def test_every_set(self):
        for mask in range(1, 4096, 2):          # sets are written from their root
            rel = b.mask_to_pcs(mask)
            for mode in ("structural", "raw"):
                for iv in b.spell(rel, mode):
                    self.assertEqual(set(iv), {"degree", "quality", "semitones"}, (mask, iv))
                    self.assertIn(iv["quality"], (0, 1, 2, 3, 4), (mask, mode, iv))
                    self.assertTrue(1 <= iv["degree"] <= 7, (mask, mode, iv))
                    self.assertTrue(0 <= iv["semitones"] <= 11, (mask, mode, iv))
