"""Play color-swapped free-opening games and measure incremental inference."""

import argparse
from collections import Counter
from contextlib import contextmanager, ExitStack
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from time import perf_counter

import numpy as np

from label_positions import BoardStatus, RenjuBoard, canonical, get_foul_type, is_win, notation, parse
from line_engine import N, NEAR, SIZE, ForcingPlayer, LineModel, Search, cell_name, encoded_board


def key(history):
    return canonical({parse(m): 1 + i % 2 for i, m in enumerate(history)}, 1 + len(history) % 2)


def opening_pairs(data, limit, skip=0):
    grouped = {}
    for game in data["games"]:
        pair, opening = game["pair"], game["moves"][:6]
        if len(opening) != 6 or grouped.setdefault(pair, opening) != opening:
            raise ValueError(f"Invalid opening pair {pair}")
    pairs = sorted(grouped.items())[skip:skip + limit]
    if not pairs or len({key(moves) for _, moves in pairs}) != len(pairs):
        raise ValueError("Require distinct opening pairs up to all board symmetries")
    return pairs


def onnx_player(directory, research=False):
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    prefix = "rapfi_cnn" if research else "renju"
    paths = [directory / f"{prefix}_{color}.onnx" for color in ("black", "white")]
    sessions = [ort.InferenceSession(str(p), options, providers=["CPUExecutionProvider"]) for p in paths]

    def choose(history):
        side = 1 + len(history) % 2
        board = encoded_board(history)[:SIZE]
        planes = np.stack((board == side, board == 3 - side, np.full(SIZE, side == 1)))
        logits, = sessions[side - 1].run(["policy"], {"board": planes.reshape(1, 3, N, N).astype(np.float32)})
        if not np.isfinite(logits).all():
            raise ValueError("Non-finite CNN policy")
        near = set(NEAR[np.flatnonzero(board)].ravel())
        matrix = board.reshape(N, N).T.tolist()
        stones = {parse(m): 1 + ply % 2 for ply, m in enumerate(history)}
        ranked = np.argsort(-logits[0], kind="stable")
        for nearby in (True, False):
            for cell in ranked:
                if not board[cell] and (cell in near) == nearby:
                    coord = (cell % N, cell // N)
                    if side == 2 or is_win(stones, coord, side) or not get_foul_type(matrix, *coord):
                        return cell_name(cell)
        raise ValueError("CNN has no legal placement")

    return choose, {p.name: sha256(p.read_bytes()).hexdigest() for p in paths}


@contextmanager
def rapfi_player(path, nodes):
    coord = re.compile(r"(\d+),(\d+)")
    path = path.resolve()
    with subprocess.Popen([str(path)], cwd=path.parent, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          encoding="utf-8") as process:
        def request(commands, accept):
            process.stdin.write(commands + "\n")
            process.stdin.flush()
            for line in process.stdout:
                line = line.strip()
                if line.startswith(("ERROR", "UNKNOWN")):
                    raise RuntimeError(line)
                if accept(line):
                    return line
            raise RuntimeError("Rapfi exited before answering")

        request(f"START {N}", "OK".__eq__)

        def choose(history):
            request("RESTART", "OK".__eq__)
            placements = "\n".join(f"{x},{y},{1 if ply % 2 == len(history) % 2 else 2}"
                                   for ply, (x, y) in enumerate(map(parse, history)))
            response = request(f"INFO RULE 4\nINFO THREAD_NUM 1\nINFO PONDERING 0\n"
                               f"INFO TIMEOUT_TURN 0\nINFO MAX_NODE {nodes}\nBOARD\n{placements}\nDONE",
                               coord.fullmatch)
            x, y = map(int, response.split(","))
            if not (0 <= x < N and 0 <= y < N):
                raise ValueError(f"Rapfi returned an out-of-board placement: {response}")
            return notation((x, y))

        try:
            yield choose
        finally:
            if process.poll() is None:
                process.stdin.write("END\n")
                process.stdin.flush()


def play(pair, opening, black, white, players, seen):
    history = list(opening)
    board = RenjuBoard()
    for move in opening:
        if board.play_move(*parse(move))[0] != BoardStatus.ONGOING:
            raise ValueError(f"Invalid or terminal opening: {opening}")
    times = {black: [], white: []}
    collision = False
    while True:
        color = len(history) % 2
        player = (black, white)[color]
        collision |= key(history) in seen
        begin = perf_counter()
        move = players[player](history)
        times[player].append(perf_counter() - begin)
        if move in history:
            raise ValueError(f"{player} selected occupied square {move}")
        history.append(move)
        status, _ = board.play_move(*parse(move))
        if status != BoardStatus.ONGOING:
            if status != BoardStatus.DRAW and status != (BoardStatus.BLACK_WIN, BoardStatus.WHITE_WIN)[color]:
                raise ValueError(f"{player} move {move} failed independent adjudication: {status}")
            return {"pair": pair, "black": black, "white": white, "moves": history,
                    "winner": None if status == BoardStatus.DRAW else player,
                    "label_collision": collision, "times_s": times}


def summarize(games, player):
    pairs = {}
    results = Counter()
    for game in games:
        outcome = 0.5 if game["winner"] is None else float(game["winner"] == player)
        results[{0: "loss", 0.5: "draw", 1: "win"}[outcome]] += 1
        pairs.setdefault(game["pair"], []).append(outcome)
    if not pairs:
        return None
    if any(len(pair) != 2 for pair in pairs.values()):
        raise ValueError("Incomplete color-swapped pair")
    points = np.array([np.mean(pair) for pair in pairs.values()])
    rng = np.random.default_rng(258)
    resamples = rng.choice(points, size=(10000, len(points))).mean(axis=1)
    score = float(points.mean())
    report = {"pairs": len(pairs), **{name: results[name] for name in ("win", "draw", "loss")},
              "score": score}
    if score in (0, 1):
        bound = 0.05 ** (1 / len(pairs))
        report["pair_one_sided_95"] = [bound, 1] if score == 1 else [0, 1 - bound]
    else:
        report["pair_bootstrap_95"] = np.quantile(resamples, [0.025, 0.975]).tolist()
    return report


def incremental_benchmark(model, positions, depth, width, nodes):
    def run(incremental):
        search = Search(model, depth, width, nodes, incremental)
        moves, counts, timing = [], [], []
        for history in positions:
            begin = perf_counter()
            moves.append(search.choose(history))
            timing.append(perf_counter() - begin)
            counts.append(search.visited)
        return moves, counts, sum(timing)

    a, na, ta = run(True)
    b, nb, tb = run(False)
    if a != b or na != nb:
        raise ValueError("Incremental and full-rebuild search disagree")
    return {"positions": len(a), "nodes": sum(na), "incremental_s": ta, "rebuild_s": tb,
            "speedup": tb / ta}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("model", "starts", "labels", "out"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    parser.add_argument("--cnn", type=Path, default=Path("public/models"))
    parser.add_argument("--research-cnn", action="store_true")
    parser.add_argument("--rapfi", type=Path, help="Compare against a local Rapfi Piskvork executable instead of CNN")
    parser.add_argument("--rapfi-nodes", type=int, default=512)
    parser.add_argument("--pairs", type=int, default=24)
    parser.add_argument("--skip-pairs", type=int, default=0)
    parser.add_argument("--nodes", type=int, default=256)
    parser.add_argument("--width", type=int, default=8)
    parser.add_argument("--depth", type=int, default=2)
    parser.add_argument("--forcing", action="store_true", help="Test bounded continuous fours instead of value search")
    args = parser.parse_args()
    if args.pairs < 1 or args.rapfi_nodes < 1 or args.skip_pairs < 0:
        parser.error("Expected positive pairs and Rapfi nodes and a nonnegative skip")
    model = LineModel(args.model)
    a = Search(model, args.depth, args.width, args.nodes)
    greedy = Search(model, 0)
    labels = args.labels.read_bytes()
    seen = {key(json.loads(line)["history"]) for line in labels.splitlines()}
    starts = args.starts.read_bytes()
    pairs = opening_pairs(json.loads(starts), args.pairs, args.skip_pairs)
    challenger = "forcing" if args.forcing else "search"
    players = {challenger: ForcingPlayer(model).choose if args.forcing else a.choose, "line_greedy": greedy.choose}
    games, summaries = {}, {}
    with ExitStack() as stack:
        if args.rapfi:
            players["rapfi"] = stack.enter_context(rapfi_player(args.rapfi, args.rapfi_nodes))
            opponent = "rapfi"
            provenance = {"rapfi_sha256": sha256(args.rapfi.read_bytes()).hexdigest(),
                          "rapfi_nodes": args.rapfi_nodes}
        else:
            players["cnn"], cnn_hashes = onnx_player(args.cnn, args.research_cnn)
            opponent = "cnn"
            provenance = {"cnn_sha256": cnn_hashes}
        for first, second in ((challenger, "line_greedy"), (challenger, opponent), ("line_greedy", opponent)):
            comparison = f"{first}_vs_{second}"
            series = [play(pair, opening, black, white, players, seen)
                      for pair, opening in pairs for black, white in ((first, second), (second, first))]
            collisions = {game["pair"] for game in series if game["label_collision"]}
            games[comparison] = series
            summaries[comparison] = {"all": summarize(series, first), "collided_pairs": len(collisions),
                                     "clean": summarize([g for g in series if g["pair"] not in collisions], first),
                                     "p50_p95_ms": {
                                         name: np.quantile([1000 * t for g in series for t in g["times_s"][name]],
                                                           [0.5, 0.95]).tolist()
                                         for name in (first, second)}}
            print(comparison, json.dumps(summaries[comparison]), flush=True)
    histories = [game["moves"][:size] for game in next(iter(games.values()))
                 for size in (6, 12, 18, 24) if size < len(game["moves"])]
    timing = incremental_benchmark(model, histories, args.depth, args.width, args.nodes)
    report = {"model_sha256": sha256(args.model.read_bytes()).hexdigest(), **provenance,
              "starts_sha256": sha256(starts).hexdigest(), "labels_sha256": sha256(labels).hexdigest(),
              "nodes": args.nodes, "width": args.width, "depth": args.depth,
              "skip_pairs": args.skip_pairs, "summaries": summaries,
              "incremental": timing, "games": games}
    with args.out.open("x") as output:
        json.dump(report, output, indent=2)
        output.write("\n")
    print("incremental", json.dumps(timing), flush=True)


if __name__ == "__main__":
    main()
