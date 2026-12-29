import { readFile } from 'node:fs/promises';

if (!process.argv[2]) throw new Error('Usage: node research/renju/figure.mjs PATH_TO_ARCHIVE_RESULTS');
const { suite, groups } = JSON.parse(await readFile(process.argv[2], 'utf8'));
if (suite !== 'archive') throw new Error('Expected tournament aggregate results');

const plot = { left: 255, top: 70, width: 485, row: 67 };
const position = p => plot.left + p * plot.width;
const strata = [
  ['black:immediate_win', 'Black: immediate win'],
  ['white:immediate_win', 'White: immediate win'],
  ['black:forced_block', 'Black: forced block'],
  ['white:forced_block', 'White: forced block'],
];
const stop = plot.top + strata.length * plot.row;
const grid = [0, 0.25, 0.5, 0.75, 1].map(p => `
  <line class="grid" x1="${position(p)}" x2="${position(p)}" y1="${plot.top}" y2="${stop}"/>
  <text class="axis" x="${position(p)}" y="${stop + 25}">${p * 100}%</text>`).join('');
const rows = strata.map(([key, label], i) => {
  const { methods, targets } = groups[key];
  const policy = methods.deployed;
  const search = methods.minimax_2;
  const y = plot.top + (i + 0.5) * plot.row;
  const [lo, hi] = policy.hit_wilson_95.map(position);
  const estimate = position(policy.hits / targets);
  const searchEstimate = position(search.hits / targets);
  return `
  <text x="20" y="${y + 5}">${label}</text>
  <line class="interval" x1="${lo}" x2="${hi}" y1="${y}" y2="${y}"/>
  <circle cx="${estimate}" cy="${y}" r="5" class="neural"/>
  <rect x="${searchEstimate - 4}" y="${y - 4}" width="8" height="8" class="search"/>`;
}).join('');

console.log(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 420" role="img" aria-labelledby="title desc">
  <title id="title">Tournament position accuracy by side and tactical target</title>
  <desc id="desc">Deployed neural policy estimates with descriptive Wilson intervals and minimax depth-two estimates, with 100 positions per stratum. The tactical guard, not plotted, matched every target.</desc>
  <style>
    text { font: 15px sans-serif; }
    .title { font: bold 20px sans-serif; }
    .axis { text-anchor: middle; }
    .grid { stroke: #ddd; }
    .neural { fill: #005a75; }
    .interval { stroke: #005a75; stroke-width: 2; }
    .search { fill: #8c4300; }
  </style>
  <rect width="780" height="420" fill="white"/>
  <text class="title" x="20" y="31">Top-one accuracy on tournament positions</text>
  ${grid}
  ${rows}
  <circle class="neural" cx="28" cy="388" r="5"/>
  <text x="40" y="393">Deployed policy (95% Wilson interval)</text>
  <rect class="search" x="355" y="384" width="8" height="8"/>
  <text x="372" y="393">Minimax depth two</text>
</svg>`);
