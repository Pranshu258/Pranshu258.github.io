"""Distill scored Renju positions into a factorized, bakeable line model."""

import argparse
from hashlib import sha256
from itertools import combinations
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from line_engine import HALF, SIZE, LineModel, codes_for, encoded_board, index


class Student(nn.Module):
    def __init__(self, channels):
        super().__init__()
        self.half_embedding = nn.Embedding(HALF, channels)
        self.line = nn.Linear(channels, channels)
        self.fusion = nn.Linear(2 * channels, channels)
        self.gate = nn.Linear(channels, 2 * channels)
        self.policy = nn.Linear(channels, 2, bias=False)
        self.value = nn.Linear(channels, 2)

    def directional(self, codes):
        halves = self.half_embedding(codes % HALF) + self.half_embedding(codes // HALF)
        return self.line(halves).relu()

    def forward(self, codes, empty, side):
        lines = self.directional(codes)
        local = self.fusion(torch.cat((lines.mean(dim=2), lines.amax(dim=2)), dim=-1)).relu()
        local = local * empty.unsqueeze(-1)
        mean = local.mean(dim=1)
        b = torch.arange(len(side), device=side.device)
        gate = 1 + self.gate(mean).unflatten(-1, (2, -1)).tanh()[b, side]
        policy = (local @ (self.policy.weight[side] * gate).unsqueeze(-1)).squeeze(-1)
        return policy, self.value(mean).tanh()[b, side]

    def bake(self, path):
        def array(t):
            return t.detach().numpy()

        with torch.no_grad():
            np.savez_compressed(path, table=array(self.directional(torch.arange(HALF ** 2))),
                                fusion_w=array(self.fusion.weight.T), fusion_b=array(self.fusion.bias),
                                gate_w=array(self.gate.weight.T), gate_b=array(self.gate.bias),
                                policy_w=array(self.policy.weight.T),
                                value_w=array(self.value.weight.T), value_b=array(self.value.bias))


def preferences(row):
    scores = {m: v["score"] for m, v in row["alternatives"].items() if v["score"] is not None}
    for (a, x), (b, y) in combinations(sorted(scores.items(), key=lambda item: -item[1]), 2):
        gap = x - y
        if a in row["rechecks"] and b in row["rechecks"]:
            x, y = (row["rechecks"][m]["score"] for m in (a, b))
            if x is None or y is None:
                continue
            gap = min(gap, x - y)
        if gap >= 0.12:
            yield index(a), index(b), gap


def encode(rows):
    n = len(rows)
    if not n:
        raise ValueError("Both splits need positions")
    codes = np.empty((n, SIZE, 4), dtype=np.int32)
    empty = np.empty((n, SIZE), dtype=bool)
    mask = np.zeros_like(empty)
    side, target = np.empty((2, n), dtype=np.int64)
    # Six labeled alternatives in the scored corpus, hence at most 15 pairs.
    pairs = np.zeros((n, 15, 2), dtype=np.int64)
    gaps = np.zeros((n, 15), dtype=np.float32)
    values = np.full(n, np.nan, dtype=np.float32)
    for i, row in enumerate(rows):
        history = row["history"]
        board = encoded_board(history)
        codes[i] = codes_for(board)
        empty[i] = board[:SIZE] == 0
        mask[i, list(map(index, row["legal"]))] = True
        side[i], target[i] = len(history) % 2, index(row["teacher"])
        if (not mask[i, target[i]] or (mask[i] & ~empty[i]).any()
                or not set(row["alternatives"]) <= set(row["legal"])):
            raise ValueError("Illegal training label")
        for j, (a, b, gap) in enumerate(preferences(row)):
            pairs[i, j], gaps[i, j] = (a, b), gap
        if row["value"] is not None:
            values[i] = row["value"]
    return tuple(map(torch.from_numpy, (codes, empty, side, mask, target, pairs, gaps, values)))


def epoch(model, data, batch, device, optimizer=None, rng=None):
    n = len(data[0])
    order = np.arange(n) if rng is None else rng.permutation(n)
    totals = torch.zeros(7, device=device)
    model.train(optimizer is not None)
    with torch.set_grad_enabled(optimizer is not None):
        for offset in range(0, n, batch):
            ids = order[offset:offset + batch]
            codes, empty, side, mask, target, pairs, gaps, values = (part[ids].to(device) for part in data)
            policy, value = model(codes, empty, side)
            policy = policy.masked_fill(~mask, -1e4)
            difference = policy.gather(1, pairs[..., 0]) - policy.gather(1, pairs[..., 1])
            ce = F.cross_entropy(policy, target)
            weights = gaps / gaps.sum(dim=1, keepdim=True).clamp_min(1e-8)
            pair = (F.softplus(-difference) * weights).sum(dim=1).mean()
            known = values.isfinite()
            value_loss = (F.smooth_l1_loss(value, values.nan_to_num(), reduction="none") * known).sum()
            loss = ce + pair + 0.5 * value_loss / known.sum().clamp_min(1)
            if optimizer is not None:
                optimizer.zero_grad(set_to_none=True)
                loss.backward()
                optimizer.step()
            totals += torch.stack((ce.detach() * len(ids), pair.detach() * len(ids), value_loss.detach(),
                                   (policy.argmax(dim=1) == target).sum(),
                                   ((gaps > 0) & (difference > 0)).sum(), (gaps > 0).sum(), known.sum()))
    ce, pair, value, hits, preferred, compared, known = totals.cpu().tolist()
    return {"ce": ce / n, "pair_loss": pair / n, "value_loss": value / max(1, known),
            "top1": hits / n, "pair_accuracy": preferred / max(1, compared),
            "selection_loss": (ce + pair) / n + 0.5 * value / max(1, known)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--positions", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--channels", type=int, default=16)
    parser.add_argument("--batch", type=int, default=128)
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--seed", type=int, default=258)
    parser.add_argument("--device", choices=("cpu", "mps"), default="cpu")
    parser.add_argument("--threads", type=int, default=4)
    args = parser.parse_args()
    if min(args.channels, args.batch, args.epochs, args.threads) < 1:
        parser.error("Expected positive channels, batch, epochs and threads")
    args.out.mkdir(parents=True, exist_ok=False)
    torch.manual_seed(args.seed)
    torch.set_num_threads(args.threads)
    rng = np.random.default_rng(args.seed)
    source = args.positions.read_bytes()
    rows = [json.loads(row) for row in source.splitlines()]
    training = encode([row for row in rows if row["split"] == "train"])
    validation = encode([row for row in rows if row["split"] == "validation"])
    model = Student(args.channels).to(args.device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.003)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, args.epochs, eta_min=0.00015)
    best = float("inf")
    metrics = []
    for i in range(args.epochs):
        train = epoch(model, training, args.batch, args.device, optimizer, rng)
        valid = epoch(model, validation, args.batch, args.device)
        schedule.step()
        metrics.append({"train": train, "validation": valid})
        print(json.dumps({"epoch": i + 1, **metrics[-1]}), flush=True)
        if valid["selection_loss"] < best:
            best, best_epoch = valid["selection_loss"], i + 1
            selected = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
    model.cpu().load_state_dict(selected)
    path = args.out / "line-model.npz"
    model.bake(path)
    baked = LineModel(path)
    for codes, empty, side in zip(*(part[:8] for part in validation[:3])):
        with torch.no_grad():
            policy, value = model(codes[None], empty[None], side[None])
        local = baked.local(codes.numpy()) * empty.numpy()[:, None]
        mean = local.mean(axis=0)
        np.testing.assert_allclose(baked.policy(local, mean, int(side) + 1), policy[0], atol=1e-5)
        np.testing.assert_allclose(baked.value(mean, int(side) + 1), value[0], atol=1e-5)
    manifest = {"positions_sha256": sha256(source).hexdigest(),
                "model_sha256": sha256(path.read_bytes()).hexdigest(),
                "seed": args.seed, "channels": args.channels, "batch": args.batch,
                "device": args.device, "threads": args.threads, "torch": torch.__version__,
                "training_positions": len(training[0]), "validation_positions": len(validation[0]),
                "selected_epoch": best_epoch, "epochs": metrics}
    (args.out / "training.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
