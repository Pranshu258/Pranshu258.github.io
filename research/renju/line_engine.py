"""Incremental inference and bounded search for the experimental Renju line model."""

import numpy as np

from label_positions import get_foul_type, notation, parse

N = 15
SIZE = N * N
AXES = ((1, 0), (0, 1), (1, 1), (1, -1))
CELLS = np.arange(SIZE)
WIDTH = 4
HALF = 4 ** WIDTH
POWERS = 4 ** np.arange(2 * WIDTH)


def index(move):
    x, y = parse(move)
    if not (0 <= x < N and 0 <= y < N):
        raise ValueError(f"Invalid square: {move}")
    return y * N + x


def cell_name(cell):
    return notation((cell % N, cell // N))


def ray(cell, dx, dy, distance):
    x, y = cell % N + dx * distance, cell // N + dy * distance
    return y * N + x if 0 <= x < N and 0 <= y < N else SIZE


OFFSETS = (-1, -2, -3, -4, 1, 2, 3, 4)
RAYS = np.array([[[ray(i, *axis, d) for d in OFFSETS] for axis in AXES] for i in CELLS])
FAR = np.array([[[ray(i, *axis, d) for d in (-5, 5)] for axis in AXES] for i in CELLS])
EMPTY_CODES = ((RAYS == SIZE) * (3 * POWERS)).sum(axis=-1, dtype=np.int32)
NEAR = np.array([[ray(i, dx, dy, 1) for dx in (-1, 0, 1) for dy in (-1, 0, 1)
                  if dx or dy] for i in CELLS])


def updates():
    reverse = [[] for _ in CELLS]
    for cell, rays in enumerate(RAYS):
        for axis, points in enumerate(rays):
            for point, power in zip(points, POWERS):
                if point != SIZE:
                    reverse[point].append((cell, axis, power))
    for cell, affected in enumerate(reverse):
        square, axis, delta = np.asarray(affected).T
        dirty = np.union1d(square, [cell])
        yield square, axis, delta, dirty


UPDATES = tuple(updates())


def encoded_board(history):
    board = np.zeros(SIZE + 1, dtype=np.uint8)
    board[-1] = 3
    for ply, move in enumerate(history):
        cell = index(move)
        if board[cell]:
            raise ValueError(f"Repeated square: {move}")
        board[cell] = 1 + ply % 2
    return board


def codes_for(board):
    return (board[RAYS] * POWERS).sum(axis=-1, dtype=np.int32)


def run_table():
    digits = (np.arange(HALF ** 2)[:, None] // POWERS) % 4
    halves = digits.reshape(-1, 2, WIDTH)
    return np.stack([np.cumprod(halves == color, axis=2).sum(axis=2) for color in (1, 2)])


RUN = run_table()


def four_table():
    digits = (np.arange(HALF ** 2)[:, None] // POWERS) % 4
    result = []
    for side in (1, 2):
        windows = np.lib.stride_tricks.sliding_window_view(
            np.column_stack((digits[:, :WIDTH][:, ::-1], np.full(len(digits), side), digits[:, WIDTH:])), 5, axis=1)
        result.append((((windows == side).sum(axis=-1) == 4) & (windows == 0).any(axis=-1)).any(axis=1))
    return np.stack(result)


FOUR = four_table()


def relu(x):
    return np.maximum(x, 0)


class LineModel:
    def __init__(self, path):
        with np.load(path, allow_pickle=False) as arrays:
            for key in ("table", "fusion_w", "fusion_b", "gate_w", "gate_b",
                        "policy_w", "value_w", "value_b"):
                setattr(self, key, arrays[key])

    def local(self, codes):
        lines = self.table[codes]
        fused = np.concatenate((lines.mean(axis=1), lines.max(axis=1)), axis=-1)
        return relu(fused @ self.fusion_w + self.fusion_b)

    def policy(self, local, mean, side):
        gate = (1 + np.tanh(mean @ self.gate_w + self.gate_b)).reshape(2, -1)[side - 1]
        return local @ (self.policy_w[:, side - 1] * gate)

    def value(self, mean, side):
        return float(np.tanh(mean @ self.value_w[:, side - 1] + self.value_b[side - 1]))


class Position:
    def __init__(self, model, history, incremental=True):
        self.model = model
        self.incremental = incremental
        self.board = encoded_board(history)
        self.matrix = self.board[:SIZE].reshape(N, N).T.tolist()
        self.near = np.zeros(SIZE + 1, dtype=np.int16)
        np.add.at(self.near, NEAR[np.flatnonzero(self.board[:SIZE])].ravel(), 1)
        self.count = len(history)
        self.rebuild()

    def rebuild(self):
        self.codes = codes_for(self.board)
        self.local = self.model.local(self.codes)
        self.local[self.board[:SIZE] != 0] = 0
        self.total = self.local.sum(axis=0, dtype=np.float64)

    @property
    def mean(self):
        return (self.total / SIZE).astype(np.float32)

    def change(self, cell, color, sign):
        self.board[cell] = color if sign == 1 else 0
        self.matrix[cell % N][cell // N] = int(self.board[cell])
        self.near[NEAR[cell]] += sign
        self.count += sign
        if not self.incremental:
            self.rebuild()
            return
        squares, axes, powers, dirty = UPDATES[cell]
        self.codes[squares, axes] += sign * color * powers
        old = self.local[dirty]
        new = self.model.local(self.codes[dirty])
        new[self.board[dirty] != 0] = 0
        self.local[dirty] = new
        self.total += new.sum(axis=0, dtype=np.float64) - old.sum(axis=0, dtype=np.float64)

    def finishes(self, color):
        halves = RUN[color - 1, self.codes]
        # A run of four can reach five on that half; Black needs the exterior
        # square to distinguish an exact five from an overline.
        extension = (halves == WIDTH) & (self.board[FAR] == color)
        lengths = (halves + extension).sum(axis=-1) + 1
        wins = lengths == 5 if color == 1 else lengths >= 5
        return CELLS[(self.board[:SIZE] == 0) & wins.any(axis=-1)]

    def legal(self, cell, side):
        return side == 2 or not get_foul_type(self.matrix, cell % N, cell // N)

    def quiet_moves(self, side, width):
        empty = self.board[:SIZE] == 0
        if not self.count:
            return [SIZE // 2]
        candidates = CELLS[empty & (self.near[:SIZE] > 0)]
        scores = self.model.policy(self.local[candidates], self.mean, side)
        chosen = []
        for cell in candidates[np.argsort(-scores, kind="stable")]:
            if self.legal(cell, side):
                chosen.append(cell)
                if len(chosen) == width:
                    break
        if not chosen:
            for cell in CELLS[empty & (self.near[:SIZE] == 0)]:
                if self.legal(cell, side):
                    return [cell]
        return chosen


MATE = 2.0


class ForcingPlayer:
    """Keep the policy move unless a continuous-four line proves a better choice."""

    def __init__(self, model, attacks=4, checks=4, nodes=128):
        if min(attacks, checks, nodes) < 1:
            raise ValueError("Require positive forcing depth, reply checks and node cap")
        self.model = model
        self.attacks, self.checks, self.nodes = attacks, checks, nodes

    def choose(self, history):
        p = Position(self.model, history)
        side = 1 + len(history) % 2
        budget = [self.nodes]
        move = self.prove(p, side, self.attacks, budget)
        if move is not None:
            return cell_name(move)
        moves = p.quiet_moves(side, self.checks)
        if not len(moves):
            raise ValueError("No legal placement")
        threats = p.finishes(3 - side)
        if len(threats) == 1 and p.legal(threats[0], side):
            return cell_name(threats[0])
        for move in moves:
            p.change(move, side, 1)
            try:
                reply = self.prove(p, 3 - side, self.attacks, budget)
            finally:
                p.change(move, side, -1)
            # Failure to prove is not proof of safety.
            if reply is None:
                return cell_name(move)
        return cell_name(moves[0])

    def prove(self, p, side, depth, budget):
        if not budget[0]:
            return None
        budget[0] -= 1
        wins = p.finishes(side)
        if len(wins):
            return wins[0]
        if not depth:
            return None
        candidates = CELLS[(p.board[:SIZE] == 0) & FOUR[side - 1, p.codes].any(axis=1)]
        scores = p.model.policy(p.local[candidates], p.mean, side)
        for move in candidates[np.argsort(-scores, kind="stable")]:
            if not budget[0]:
                break
            budget[0] -= 1
            if not p.legal(move, side):
                continue
            p.change(move, side, 1)
            try:
                if len(p.finishes(3 - side)):
                    continue
                finish = p.finishes(side)
                if len(finish) >= 2 or (len(finish) == 1 and not p.legal(finish[0], 3 - side)):
                    return move
                if len(finish) == 1 and depth > 1:
                    block = finish[0]
                    p.change(block, 3 - side, 1)
                    try:
                        if self.prove(p, side, depth - 1, budget) is not None:
                            return move
                    finally:
                        p.change(block, 3 - side, -1)
            finally:
                p.change(move, side, -1)
        return None


class Search:
    def __init__(self, model, depth=2, width=8, nodes=256, incremental=True):
        if depth < 0 or width < 1 or nodes < 1:
            raise ValueError("Require nonnegative depth and positive width and node cap")
        self.model = model
        self.depth, self.width, self.nodes = depth, width, nodes
        self.incremental = incremental

    def choose(self, history):
        position = Position(self.model, history, self.incremental)
        side = 1 + len(history) % 2
        self.visited = 0
        # The zero-depth choice also provides a legal fallback if an iteration
        # exhausts its budget before all root alternatives are resolved.
        _, best = self.visit(position, side, 0, -np.inf, np.inf, 0)
        for depth in range(1, self.depth + 1):
            result = self.visit(position, side, depth, -np.inf, np.inf, 0)
            if result is None:
                break
            score, move = result
            if move is not None:
                best = move
            if abs(score) > 1:
                break
        if best is None:
            raise ValueError("No legal placement")
        return cell_name(best)

    def visit(self, p, side, depth, alpha, beta, ply):
        if self.visited >= self.nodes:
            return None
        self.visited += 1
        if p.count == SIZE:
            return 0.0, None
        mate = MATE - ply / (2 * SIZE)
        wins = p.finishes(side)
        if len(wins):
            return mate, wins[0]
        threats = p.finishes(3 - side)
        if len(threats):
            if len(threats) != 1 or not p.legal(threats[0], side):
                return -mate, next(iter(p.quiet_moves(side, 1)), None) if not ply else None
            moves = threats
            if not ply and not depth:
                return 0.0, moves[0]
        elif not depth:
            return self.model.value(p.mean, side), next(iter(p.quiet_moves(side, 1)), None) if not ply else None
        else:
            moves = p.quiet_moves(side, self.width)
        score, best = -np.inf, None
        for cell in moves:
            p.change(cell, side, 1)
            try:
                child = self.visit(p, 3 - side, max(0, depth - 1), -beta, -alpha, ply + 1)
            finally:
                p.change(cell, side, -1)
            if child is None:
                return None
            value = -child[0]
            if value > score:
                score, best = value, cell
            alpha = max(alpha, score)
            if alpha >= beta:
                break
        return (score, best) if best is not None else (0.0, None)
