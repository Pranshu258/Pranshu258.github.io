# A compact, rule-aware Renju engine

**Decision:** For the next site-engine prototype, use the learned line policy
with bounded continuous-four verification, not the tested depth-two value
search. Use the greedy line policy if tail latency is more important than
playing strength. Neither variant is a replacement for Rapfi.

## What changed

[Rapfi §§3 and 5](https://arxiv.org/html/2503.13178) showed why baked directional
features can make depth-first search cheap, but also found that its small MixNet
had weaker raw policy prediction than ResNet. The site's
[Renju article](../../src/blogs/renju.jsx) describes a complementary failure:
its browser CNN calls no search and frequently misses forced tactics. We tested
whether a compact student can keep a strong enough policy to play greedily
and improve it only when a bounded solver finds a forcing line.

The model shares an embedding across four-square half-lines. Opposite
half-lines are summed and transformed, then the four axes are pooled by mean
and max. This makes the model invariant to axis order and line reversal;
policy logits transform with the board. A pooled feature vector gates
the policy and supplies a value estimate, with separate policy and value
outputs for Black and White. Radius four gives `4^8 = 65,536` codebook
entries (empty, Black, White or edge), each with 16 `float32` features:
4 MiB uncompressed and 2.17 MiB for the exported artifact including its
heads. The shipped ONNX pair totals 4.30 MiB on disk. A make or unmake
updates at most 32 directional keys and 33 local feature vectors, including
the newly occupied or vacated center, and adjusts the pooled feature sum.
Win and foul decisions are not inferred from embeddings. Win detection
checks the fifth exterior square where needed for Black's exact-five rule;
Black foul adjudication uses the independent
[Renju referee](https://github.com/wind23/renju-python/tree/eaa8108f6461d8c5e5bcbae84a42e8b125567b79).

Training reused the scored-alternative corpus: 20,000 training positions and
1,000 validation positions with a masked teacher-move loss, preference loss
over scored alternatives, and root-value regression. The checkpoint was
chosen by the combined validation loss, not by match results. Epoch 11
matched the teacher's top move on 519/1,000 validation positions and ordered
72.1% of the retained validation alternatives correctly. The value targets
are transformed teacher search scores, not calibrated win probabilities.

The forcing player preserves the learned ranking unless it can prove its
own continuous-four sequence or prove a refutation of an inspected policy
move. Each attacking move must create at least one legal immediate win and
allow no immediate counter-win. A single legal block is replayed; multiple
winning squares or an illegal block end the proof. A failed or exhausted
probe means **unknown**, not safe. The preset checks up to four policy
moves, four consecutive attacking moves per line and 128 probes per turn.
It is not a general threat-space solver: it can miss wins that depend on
threes, sacrifices, or other quiet moves.

## Results

Each opening was played twice with the colors reversed, from six placements.
These are free-opening games, not tournament swap/offer games. The referee
checked every placement. Games involving a label-corpus board or its
rotation/reflection were excluded as a sensitivity check, not silently
discarded from the main result. Intervals below resample opening pairs.

| First player configuration vs. comparator | W–D–L | Score | 95% pair bootstrap |
|---|---:|---:|---:|
| Forcing line engine vs. same model, greedy | 71–1–24 | 74.5% | 67.7–81.3% |
| Forcing line engine vs. scored CNN | 78–0–18 | 81.3% | 74.0–87.5% |
| Greedy line engine vs. scored CNN | 69–0–27 | 71.9% | 63.5–80.2% |
| Forcing line engine vs. pinned Rapfi at 512 nodes | 13–0–83 | 13.5% | 7.3–19.8% |
| Greedy line engine vs. pinned Rapfi at 512 nodes | 2–0–94 | 2.1% | 0.0–5.2% |

These are the 48 reserved pairs after the first 24, checked after the
forcing variant's separate development run. Excluding label-collided
opening pairs gives 75.0%, 80.4%, 71.7%, 12.0%, and 2.1% respectively. The scored
CNN is the prior validation-selected research network, not the shipped
model. CNN games use its CPU ONNX policy with the independent legal
candidate mask, not the browser's production selector. The matches compare
complete players; they do not isolate architecture from training differences.

In the initial 24-pair experiment, greedy line went 48–0–0 against the
shipped ONNX weights and 35–0–13 against the scored CNN. Adding depth-two
value search went just 14–3–31 against greedy. Thus cheaper search was
verified, but did not make that particular value-based player stronger.
On 355 positions from the reserved matches, incremental and full-rebuild
search agreed on all moves and all 15,787 node visits; incremental search
took 2.33 s vs. 3.72 s (1.59×). In the scored-CNN matches on the Apple M3
Pro, measured median/p95 per turn were 0.26/0.47 ms for greedy line,
1.46/23.70 ms for forcing line, and 2.89/3.35 ms for the scored CNN in
its match against forcing. These are native Python/NumPy and CPU ONNX
measurements, not browser measurements or equal-wall-time tests.

The Rapfi result rules out a superiority claim at these settings. The
next test should keep the policy, move ordering, and rule layer fixed,
and compare the current value targets with independently adjudicated
rollout outcomes and deeper successor scores. Only advance a value
variant if it improves on the forcing player on new color-swapped
openings. To compare with the paper's engine, also run native or WASM
implementations at equal move time; a tactical probe is not a Rapfi node.

## Reproduce

Use the existing pinned referee and the training dependencies in
`src/renju/train/requirements.txt`. Set `pilot` to the existing
scored-alternative experiment output directory (it contains `scored.jsonl`,
`final-starts.json` and the selected ONNX files under `scored/`). Set `out`
to a fresh directory, and `rapfi` to the local executable from tag `250615`
with its matching weights and configuration.

```sh
python research/renju/train_line_model.py --positions "$pilot/scored.jsonl" --out "$out"
python research/renju/benchmark_line_engine.py --model "$out/line-model.npz" \
  --labels "$pilot/scored.jsonl" --starts "$pilot/final-starts.json" \
  --cnn "$pilot/scored" --research-cnn --forcing --skip-pairs 24 --pairs 48 \
  --out "$out/forcing-final-cnn.json"
python research/renju/benchmark_line_engine.py --model "$out/line-model.npz" \
  --labels "$pilot/scored.jsonl" --starts "$pilot/final-starts.json" \
  --rapfi "$rapfi" --forcing --skip-pairs 24 --pairs 48 --out "$out/forcing-final-rapfi.json"
python -m unittest discover -s research/renju -p test_line_engine.py
```

The reference scored-corpus SHA-256 is
`d03829e6a93200dd2c80339413a11d7b348684add0126e4a8439b38c8a434738`;
the exported model SHA-256 is
`1657b86854d2621b2f5d35086f9f0c7c9b0397b4aad76b9ddbd947c5682b234d`.
The generated manifest and match traces record the exact artifact hashes.
The prototype does not replace the live models or change the site.
