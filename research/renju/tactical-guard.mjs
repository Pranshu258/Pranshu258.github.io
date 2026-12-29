import { checkWinRenju, isForbiddenMove } from '../../src/renju/ai.js';
import { getCandidateIndices, indexToPixel, pixelToIndex } from '../../src/renju/eval/golden_lib.mjs';

const CELLS = Array.from({ length: 225 }, (_, i) => i);

function wins(own, opponent, index, isBlack) {
  const move = indexToPixel(index);
  return checkWinRenju([...own, move], ...move, isBlack)
    && !isForbiddenMove(own, opponent, move, isBlack).forbidden;
}

export function tacticalOverride(own, opponent, isBlack) {
  const legalWins = getCandidateIndices(own, opponent).filter(i => wins(own, opponent, i, isBlack));
  if (legalWins.length) return legalWins.sort((a, b) => a - b);
  const occupied = new Set([...own, ...opponent].map(move => pixelToIndex(...move)));
  const threats = CELLS.filter(i => !occupied.has(i) && wins(opponent, own, i, !isBlack));
  if (threats.length !== 1) return [];
  const [block] = threats;
  return isForbiddenMove(own, opponent, indexToPixel(block), isBlack).forbidden ? [] : [block];
}
