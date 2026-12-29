"""Audit the synthetic suite and label post-export RenjuNet positions offline."""

import argparse
from collections import Counter
import gzip
from hashlib import sha256
import itertools
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

from renju import BoardStatus, RenjuBoard
from renju.check_forbid import get_foul_type

N = 15
CELLS = list(itertools.product(range(N), repeat=2))
LINES = ((1, 0), (0, 1), (1, 1), (1, -1))
MOVE = re.compile(r"[a-o](?:1[0-5]|[1-9])", re.I)
CUTOFF = "2026-06-09"
SEED = 258


def parse(move):
    return ord(move[0].lower()) - ord("a"), int(move[1:]) - 1


def notation(move):
    return chr(ord("A") + move[0]) + str(move[1] + 1)


def board_for(stones):
    board = [[0] * N for _ in range(N)]
    for move, side in stones.items():
        board[move[0]][move[1]] = side
    return board


def run(stones, move, side, dx, dy):
    length = 1
    for direction in (-1, 1):
        x, y = move
        while True:
            x, y = x + dx * direction, y + dy * direction
            if stones.get((x, y)) != side:
                break
            length += 1
    return length


def is_win(stones, move, side):
    lengths = [run(stones, move, side, *line) for line in LINES]
    return 5 in lengths if side == 1 else max(lengths) >= 5


def wins(stones, side):
    return {move for move in CELLS if move not in stones and is_win(stones, move, side)}


def tactics(stones, side):
    own = wins(stones, side)
    if own:
        return "immediate_win", own
    other = wins(stones, 3 - side)
    if len(other) != 1:
        return None, set()
    (block,) = other
    if side == 1 and get_foul_type(board_for(stones), *block):
        return None, set()
    after = {**stones, block: side}
    if wins(after, 3 - side):
        return None, set()
    return "forced_block", {block}


def canonical(stones, side):
    transforms = (
        (swap, xflip, yflip) for swap, xflip, yflip in itertools.product((0, 1), repeat=3)
    )
    return side, min(
        tuple(sorted(
            (14 - a if xflip else a, 14 - b if yflip else b, color)
            for (x, y), color in stones.items() for a, b in [(y, x) if swap else (x, y)]
        ))
        for swap, xflip, yflip in transforms
    )


def audit_synthetic(source, output):
    audited = []
    summary = {}
    seen = set()
    for line in source.read_text().splitlines():
        sample = json.loads(line)
        stones = {parse(m): c for color, c in (("black", 1), ("white", 2)) for m in sample[color]}
        side = 1 if sample["side_to_move"] == "black" else 2
        seen.add(canonical(stones, side))
        board = board_for(stones)
        independent_fouls = {notation(m) for m in CELLS if m not in stones and side == 1 and get_foul_type(board, *m)}
        original_fouls = set(sample["forbidden_moves"])
        category = sample["category"]
        counts = summary.setdefault(category, Counter())
        counts["positions"] += 1
        counts["foul_set_disagreements"] += independent_fouls != original_fouls
        counts["referee_only_fouls"] += len(independent_fouls - original_fouls)
        counts["original_only_fouls"] += len(original_fouls - independent_fouls)
        original_moves = set(sample["best_moves"])
        new_moves = original_moves
        if category in {"immediate_win", "broken_four_win", "white_overline_win"}:
            new_moves = {notation(m) for m in wins(stones, side)}
        elif category == "forced_block":
            kind, moves = tactics(stones, side)
            new_moves = {notation(m) for m in moves} if kind == category else set()
        elif original_moves:
            # This checks legality, not tactical optimality or label completeness.
            new_moves = original_moves - independent_fouls
        if original_moves:
            counts["labeled_positions"] += 1
            counts["move_set_disagreements"] += new_moves != original_moves
        audited.append({
            **sample,
            "independent_forbidden_moves": sorted(independent_fouls),
            "independent_moves": sorted(new_moves),
        })
    write_jsonl(output, audited)
    return seen, summary


def stable_order(text):
    return sha256(f"{SEED}:{text}".encode()).digest()


def sample_archive(path, output, excluded, per_cell):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rb") as source:
        root = ET.parse(source).getroot()
    tournaments = {t.attrib["id"]: t for t in root.findall("./tournaments/*")}
    renju_rules = {r.attrib["id"] for r in root.findall("./rules/*") if r.get("category") == "1"}
    eligible = []
    counts = Counter()
    for game in root.findall("./games/*"):
        tournament = tournaments.get(game.get("tournament"))
        if tournament is None or tournament.get("start", "") <= CUTOFF or game.get("rule") not in renju_rules:
            continue
        counts["date_and_rule_eligible"] += 1
        moves = (game.findtext("move") or "").split()
        if len(moves) < 12 or any(not MOVE.fullmatch(m) for m in moves):
            counts["excluded_unparseable_or_short"] += 1
            continue
        eligible.append((game.attrib["id"], [parse(m) for m in moves]))

    selected = []
    strata = Counter()
    for game_id, moves in sorted(eligible, key=lambda game: stable_order(game[0])):
        if len(strata) == 4 and min(strata.values()) >= per_cell:
            break
        counts["scanned_games"] += 1
        play = RenjuBoard()
        stones = {}
        candidates = []
        for ply, move in enumerate(moves):
            if move in stones:
                counts["excluded_duplicate_move"] += 1
                candidates = []
                break
            side = 1 + ply % 2
            # The first ten placed stones may reflect the opening protocol.
            if ply >= 10:
                category, targets = tactics(stones, side)
                if category and strata[(side, category)] < per_cell:
                    key = canonical(stones, side)
                    if key not in excluded:
                        candidates.append((ply, side, category, targets, dict(stones), key))
            play.play_move(*move)
            stones[move] = side
            # A terminal recorded foul has a valid preceding position; a continuation does not.
            if play.status != BoardStatus.ONGOING and ply != len(moves) - 1:
                counts["excluded_invalid_continuation"] += 1
                candidates = []
                break
        if not candidates:
            continue
        ply, side, category, targets, stones, key = min(candidates, key=lambda item: stable_order(f"{game_id}:{item[0]}"))
        excluded.add(key)
        strata[(side, category)] += 1
        board = board_for(stones)
        selected.append({
            "id": len(selected) + 1,
            "side_to_move": {1: "black", 2: "white"}[side],
            "category": category,
            "black": sorted(notation(m) for m, c in stones.items() if c == 1),
            "white": sorted(notation(m) for m, c in stones.items() if c == 2),
            "best_moves": sorted(map(notation, targets)),
            "independent_forbidden_moves": (
                [notation(m) for m in CELLS if m not in stones and get_foul_type(board, *m)] if side == 1 else []
            ),
        })
    write_jsonl(output, selected)
    return {
        "archive_date": root.get("date"),
        "archive_sha256": sha256(path.read_bytes()).hexdigest(),
        "export_cutoff_exclusive": CUTOFF,
        "seed": SEED,
        "positions_per_requested_stratum": per_cell,
        **counts,
        "selected_by_stratum": {
            f"{'black' if side == 1 else 'white'}:{category}": count for (side, category), count in sorted(strata.items())
        },
    }


def write_jsonl(path, rows):
    with path.open("w") as file:
        for row in rows:
            file.write(json.dumps(row) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scratch", type=Path, required=True, help="private output directory; do not publish position files")
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--per-cell", type=int, default=100)
    parser.add_argument("--synthetic", type=Path, default=Path("src/renju/eval/golden_set_v1.jsonl"))
    args = parser.parse_args()
    if args.per_cell < 1:
        parser.error("--per-cell must be positive")
    args.scratch.mkdir(exist_ok=True, parents=True)
    seen, synthetic = audit_synthetic(args.synthetic, args.scratch / "synthetic-audited.jsonl")
    summary = {"synthetic_audit": synthetic}
    if args.archive:
        summary["archive"] = sample_archive(args.archive, args.scratch / "archive-positions.jsonl", seen, args.per_cell)
    (args.scratch / "labels-summary.json").write_text(json.dumps(summary, indent=2) + "\n")


if __name__ == "__main__":
    main()
