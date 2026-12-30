import tempfile
import unittest
from pathlib import Path

import numpy as np

from label_positions import is_win, parse
from line_engine import CELLS, ForcingPlayer, LineModel, Position, Search, cell_name, index


class LineEngineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rng = np.random.default_rng(42)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "model.npz"
            shapes = {"table": (65536, 4), "fusion_w": (8, 4), "fusion_b": (4,),
                      "gate_w": (4, 8), "gate_b": (8,), "policy_w": (4, 2),
                      "value_w": (4, 2), "value_b": (2,)}
            np.savez(path, **{k: rng.normal(0, 0.1, size).astype(np.float32) for k, size in shapes.items()})
            cls.model = LineModel(path)

    def test_incremental_make_unmake_matches_full_rebuild(self):
        history = ["H8", "G7", "I9", "A15", "O1", "H9"]
        p = Position(self.model, [])
        for size in list(range(1, len(history) + 1)) + list(range(len(history) - 1, -1, -1)):
            sign = 1 if size > p.count else -1
            ply = min(size, p.count)
            p.change(index(history[ply]), 1 + ply % 2, sign)
            expected = Position(self.model, history[:size], incremental=False)
            np.testing.assert_array_equal(p.board, expected.board)
            np.testing.assert_array_equal(p.codes, expected.codes)
            np.testing.assert_array_equal(p.near[:-1], expected.near[:-1])
            self.assertEqual(p.matrix, expected.matrix)
            np.testing.assert_allclose(p.local, expected.local, atol=1e-7)
            np.testing.assert_allclose(p.mean, expected.mean, atol=1e-7)

    def test_finishes_agree_with_reference_including_overline_and_boundary(self):
        fixtures = [
            "A1 A15 B1 B15 C1 C15 D1 D15 E1 F15 A2",
            "C8 I1 D8 I2 E8 I3 F8 I4 G8 A1 H7 O15 H9 A2 H10 O14 H11",
            "A13 B10 B12 C10 C11 F10 D10 A9",
        ]
        rng = np.random.default_rng(258)
        histories = [text.split() for text in fixtures]
        histories.extend([list(map(cell_name, rng.choice(CELLS, 60, replace=False))) for _ in range(10)])
        for history in histories:
            p = Position(self.model, history)
            stones = {parse(m): 1 + i % 2 for i, m in enumerate(history)}
            for side in (1, 2):
                expected = {i for i in CELLS if not p.board[i] and is_win(stones, parse(cell_name(i)), side)}
                self.assertEqual(set(p.finishes(side)), expected)

    def test_tactics_override_policy_even_at_zero_depth_or_node_budget(self):
        for depth, nodes in ((0, 1), (2, 1), (2, 64)):
            search = Search(self.model, depth=depth, nodes=nodes)
            self.assertEqual(search.choose("A1 A15 B1 B15 C1 C15 D1 D15".split()), "E1")
            self.assertEqual(search.choose("A15 A1 B15 B1 C15 C1 H8 D1".split()), "E1")
            self.assertLessEqual(search.visited, nodes)

    def test_search_does_not_play_a_black_double_three(self):
        history = "G8 A1 I8 A2 H7 A3 H9 B1".split()
        p = Position(self.model, history)
        self.assertFalse(p.legal(index("H8"), 1))
        self.assertNotIn(index("H8"), p.quiet_moves(1, len(CELLS)))

    def test_continuous_four_requires_two_attacks_and_restores_state(self):
        history = "H8 G9 F10 E10 E11 E9 F12 F9 D9 G8 D11 G7 G10 F7 D12".split()
        p = Position(self.model, history)
        forcing = ForcingPlayer(self.model)
        self.assertIsNone(forcing.prove(p, 2, 1, [128]))
        self.assertIsNone(forcing.prove(p, 2, 2, [1]))
        self.assertEqual(forcing.prove(p, 2, 2, [128]), index("H7"))
        expected = Position(self.model, history)
        self.assertEqual(p.matrix, expected.matrix)
        np.testing.assert_array_equal(p.codes, expected.codes)
        np.testing.assert_allclose(p.mean, expected.mean, atol=1e-7)


if __name__ == "__main__":
    unittest.main()
