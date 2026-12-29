import { getNNMove, loadModel } from '../../src/renju/nnai.js';
import { attack, clearTranspositionTable } from '../../src/renju/ai.js';
import { indexToPixel, notationListToPixels } from '../../src/renju/eval/golden_lib.mjs';
import { tacticalOverride } from './tactical-guard.mjs';
import suite from '../../src/renju/eval/golden_set_v1.jsonl?raw';

const output = document.querySelector('#output');
const summary = values => {
  const ordered = [...values].sort((a, b) => a - b);
  const percentile = p => ordered[Math.ceil(p * ordered.length) - 1];
  return { n: values.length, p50_ms: percentile(0.5), p95_ms: percentile(0.95) };
};

async function main() {
  const samples = suite.trim().split('\n').map(line => JSON.parse(line));
  const boards = samples.filter((_, i) => i % 10 === 0).map(sample => {
    const black = sample.side_to_move === 'black';
    return {
      black,
      own: notationListToPixels(black ? sample.black : sample.white),
      opp: notationListToPixels(black ? sample.white : sample.black),
    };
  });
  const started = performance.now();
  await loadModel();
  const loadMs = performance.now() - started;
  const methods = [
    ['onnx_wasm', board => getNNMove(board.own, board.opp, board.black)],
    ['onnx_wasm_guarded', board => {
      const override = tacticalOverride(board.own, board.opp, board.black);
      return override.length ? indexToPixel(override[0]) : getNNMove(board.own, board.opp, board.black);
    }],
    ...[1, 2].map(depth => [`minimax_${depth}`, board => {
      clearTranspositionTable();
      return attack(board.own, board.opp, 0, depth, -1000, 1000, board.black).bestMove;
    }]),
  ];
  const measurements = Object.fromEntries(methods.map(([name]) => [name, []]));
  for (const board of boards.slice(0, 20)) {
    for (const [, method] of methods) await method(board);
  }
  for (let round = 0; round < methods.length; round++) {
    for (const board of boards) {
      for (let i = 0; i < methods.length; i++) {
        const [name, method] = methods[(i + round) % methods.length];
        const before = performance.now();
        const move = await method(board);
        measurements[name].push(performance.now() - before);
        if (!move) throw new Error(`${name} returned no move`);
      }
    }
  }
  output.textContent = JSON.stringify({
    user_agent: navigator.userAgent,
    positions: boards.length,
    warmups_per_method: 20,
    load_two_models_ms: loadMs,
    timings: Object.fromEntries(Object.entries(measurements).map(([name, times]) => [name, summary(times)])),
  }, null, 2);
  output.dataset.finished = 'true';
}

main().catch(error => {
  output.textContent = error.stack;
  output.dataset.finished = 'error';
});
