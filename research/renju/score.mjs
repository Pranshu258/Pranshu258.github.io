import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import * as ort from 'onnxruntime-node';
import { attack, clearTranspositionTable, isForbiddenMove } from '../../src/renju/ai.js';
import {
  boardToTensor, getCandidateIndices, indexToPixel, notationListToPixels, parseArgs, pixelToNotation,
} from '../../src/renju/eval/golden_lib.mjs';
import { tacticalOverride } from './tactical-guard.mjs';

const N = 15;
const CELLS = Array.from({ length: N * N }, (_, i) => i);
const METHODS = ['empty_only', 'candidate_only', 'deployed', 'rule_oracle_mask', 'local_tactical_guard', 'minimax_1', 'minimax_2'];

function wilson(hits, n) {
  if (!n) return null;
  const z = 1.959963984540054;
  const p = hits / n;
  const scale = 1 + z ** 2 / n;
  const half = z * Math.sqrt(p * (1 - p) / n + z ** 2 / (4 * n ** 2));
  return [Math.max(0, (p + z ** 2 / (2 * n) - half) / scale),
    Math.min(1, (p + z ** 2 / (2 * n) + half) / scale)];
}

async function analyze(samples, models, synthetic) {
  const groups = {};
  for (const sample of samples) {
    const isBlack = sample.side_to_move === 'black';
    const own = notationListToPixels(isBlack ? sample.black : sample.white);
    const opp = notationListToPixels(isBlack ? sample.white : sample.black);
    const tensor = new ort.Tensor('float32', boardToTensor(own, opp, isBlack), [1, 3, N, N]);
    const { policy } = await models[sample.side_to_move].run({ board: tensor });
    const baseline = models.baseline ? (await models.baseline.run({ board: tensor })).policy.data : null;
    const occupied = new Set([...sample.black, ...sample.white]);
    const independentlyForbidden = new Set(sample.independent_forbidden_moves);
    const asMove = i => pixelToNotation(indexToPixel(i));
    const sort = (indices, logits = policy.data) => [...indices].sort((a, b) => logits[b] - logits[a] || a - b);
    const empty = CELLS.filter(i => !occupied.has(asMove(i)));
    const candidates = getCandidateIndices(own, opp);
    const localLegal = candidates.filter(i => !isForbiddenMove(own, opp, indexToPixel(i), isBlack).forbidden);
    const referenceLegal = candidates.filter(i => !independentlyForbidden.has(asMove(i)));
    const deployed = sort(localLegal).map(asMove);
    const override = tacticalOverride(own, opp, isBlack);
    const guard = override.length ? [asMove(override[0])] : deployed;
    const search = depth => {
      clearTranspositionTable();
      return [pixelToNotation(attack(own, opp, 0, depth, -1000, 1000, isBlack).bestMove)].filter(Boolean);
    };
    const predictions = {
      empty_only: sort(empty).map(asMove),
      candidate_only: sort(candidates).map(asMove),
      deployed,
      rule_oracle_mask: sort(referenceLegal).map(asMove),
      local_tactical_guard: guard,
      minimax_1: search(1),
      minimax_2: search(2),
    };
    if (baseline) predictions.supervised = sort(localLegal, baseline).map(asMove);
    const target = new Set(synthetic ? sample.best_moves : (sample.independent_moves ?? sample.best_moves));
    const ref = new Set(sample.independent_moves ?? sample.best_moves);
    const bins = ['all', sample.side_to_move, sample.category, `${sample.side_to_move}:${sample.category}`];
    for (const bin of bins) {
      const group = groups[bin] ??= {
        positions: 0, targets: 0, independent_targets: 0, black_positions: 0, black_foul_positions: 0,
        candidate_covers_target: 0, deployed_candidates_cover_target: 0,
        methods: {}, pairs_against_deployed: {},
      };
      group.positions++;
      group.targets += Number(target.size > 0);
      group.independent_targets += Number(ref.size > 0);
      group.black_positions += Number(isBlack);
      group.black_foul_positions += Number(independentlyForbidden.size > 0);
      group.candidate_covers_target += Number(candidates.some(i => target.has(asMove(i))));
      group.deployed_candidates_cover_target += Number(localLegal.some(i => target.has(asMove(i))));
      for (const method of baseline ? [...METHODS, 'supervised'] : METHODS) {
        const pred = predictions[method];
        const m = group.methods[method] ??= { hits: 0, independent_hits: 0, fouls: 0, abstentions: 0 };
        const hit = target.has(pred[0]);
        m.hits += Number(hit);
        m.independent_hits += Number(ref.has(pred[0]));
        m.fouls += Number(independentlyForbidden.has(pred[0]));
        m.abstentions += Number(!pred.length);
        if (target.size && method !== 'deployed') {
          const discordant = group.pairs_against_deployed[method] ??= { method_only: 0, deployed_only: 0 };
          const deployedHit = target.has(deployed[0]);
          discordant.method_only += Number(hit && !deployedHit);
          discordant.deployed_only += Number(deployedHit && !hit);
        }
      }
    }
  }
  for (const [name, group] of Object.entries(groups)) {
    if (!synthetic && name.includes(':')) {
      for (const m of Object.values(group.methods)) m.hit_wilson_95 = wilson(m.hits, group.targets);
    }
  }
  return groups;
}

async function main() {
  const args = parseArgs(process.argv.slice(2), {
    black: 'public/models/renju_black.onnx',
    white: 'public/models/renju_white.onnx',
  });
  if (!args.in || !args.out || !['synthetic', 'archive'].includes(args.suite)) {
    throw new Error('Usage: node research/renju/score.mjs --in PATH --out PATH --suite synthetic|archive [--baseline PATH]');
  }
  const contents = (await readFile(args.in, 'utf8')).trim();
  if (!contents) throw new Error('Cannot score an empty suite');
  const samples = contents.split('\n').map(line => JSON.parse(line));
  const models = {};
  const artifacts = {};
  for (const side of args.baseline ? ['black', 'white', 'baseline'] : ['black', 'white']) {
    const file = await readFile(args[side]);
    models[side] = await ort.InferenceSession.create(file, { intraOpNumThreads: 1, executionProviders: ['cpu'] });
    artifacts[side] = { bytes: file.length, sha256: createHash('sha256').update(file).digest('hex') };
  }
  const groups = await analyze(samples, models, args.suite === 'synthetic');
  await writeFile(args.out, `${JSON.stringify({ suite: args.suite, artifacts, groups }, null, 2)}\n`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
