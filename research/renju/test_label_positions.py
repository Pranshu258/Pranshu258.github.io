import unittest

from label_positions import canonical, parse, tactics


def stones(black=(), white=()):
    return {parse(m): side for moves, side in ((black, 1), (white, 2)) for m in moves}


class TacticsTest(unittest.TestCase):
    def test_own_win_precedes_defense(self):
        board = stones(["B2", "C2", "D2", "E2"], ["B3", "C3", "D3", "E3"])
        self.assertEqual(tactics(board, 1), ("immediate_win", {parse("A2"), parse("F2")}))

    def test_single_block_and_double_ended_threat(self):
        white = ["B3", "C3", "D3", "E3"]
        self.assertEqual(tactics(stones(["A3"], white), 1), ("forced_block", {parse("F3")}))
        self.assertEqual(tactics(stones([], white), 1), (None, set()))

    def test_foul_does_not_count_as_a_block(self):
        black = ["A6", "F3", "F4", "F5", "F7", "F8"]
        white = ["B6", "C6", "D6", "E6"]
        self.assertEqual(tactics(stones(black, white), 1), (None, set()))

    def test_white_overline_is_a_win_but_black_overline_is_not(self):
        segment = ["B2", "C2", "E2", "F2", "G2"]
        self.assertEqual(tactics(stones([], segment), 2), ("immediate_win", {parse("D2")}))
        self.assertEqual(tactics(stones(segment, []), 1), (None, set()))

    def test_symmetry_dedup_keeps_color_and_turn(self):
        board = stones(["B2"], ["C4"])
        reflected = stones(["N2"], ["M4"])
        self.assertEqual(canonical(board, 1), canonical(reflected, 1))
        self.assertNotEqual(canonical(board, 1), canonical(reflected, 2))


if __name__ == "__main__":
    unittest.main()
