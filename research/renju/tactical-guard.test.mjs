import assert from 'node:assert/strict';
import test from 'node:test';
import { notationListToPixels, indexToPixel, pixelToNotation } from '../../src/renju/eval/golden_lib.mjs';
import { tacticalOverride } from './tactical-guard.mjs';

const select = (own, opponent, black = true) => tacticalOverride(
  notationListToPixels(own), notationListToPixels(opponent), black,
).map(indexToPixel).map(pixelToNotation);

test('takes an immediate win before responding to a threat', () => {
  assert.deepEqual(select(['B2', 'C2', 'D2', 'E2'], ['B3', 'C3', 'D3', 'E3']), ['A2', 'F2']);
});

test('blocks a sole legal threat and defers on multiple threats or a foul', () => {
  assert.deepEqual(select(['A3'], ['B3', 'C3', 'D3', 'E3']), ['F3']);
  assert.deepEqual(select([], ['B3', 'C3', 'D3', 'E3']), []);
  assert.deepEqual(select(['A6', 'F3', 'F4', 'F5', 'F7', 'F8'], ['B6', 'C6', 'D6', 'E6']), []);
});
