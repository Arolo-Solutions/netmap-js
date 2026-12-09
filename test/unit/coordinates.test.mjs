import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screenToGraph, graphToScreen } from '../../src/utils/coordinates.js';

const origin = { left: 100, top: 50 };
const identity = { x: 0, y: 0, k: 1 };
const zoomed = { x: 30, y: -20, k: 2 };

test('identity transform only removes the SVG offset', () => {
  assert.deepEqual(screenToGraph({ x: 150, y: 80 }, origin, identity), { x: 50, y: 30 });
  assert.deepEqual(graphToScreen({ x: 50, y: 30 }, origin, identity), { x: 150, y: 80 });
});

test('zoom and pan are inverted', () => {
  // screen = graph * k + t + origin -> 10 * 2 + 30 + 100 = 150, 40 * 2 - 20 + 50 = 110
  assert.deepEqual(graphToScreen({ x: 10, y: 40 }, origin, zoomed), { x: 150, y: 110 });
  assert.deepEqual(screenToGraph({ x: 150, y: 110 }, origin, zoomed), { x: 10, y: 40 });
});

test('round trip keeps the point, fractions included', () => {
  const t = { x: -317.25, y: 12.5, k: 0.37 };
  for (const p of [{ x: 0, y: 0 }, { x: 1234.5, y: -987.25 }, { x: -3, y: 7.125 }]) {
    const back = screenToGraph(graphToScreen(p, origin, t), origin, t);
    assert.ok(Math.abs(back.x - p.x) < 1e-9 && Math.abs(back.y - p.y) < 1e-9, JSON.stringify(back));
  }
});

test('results are not rounded', () => {
  assert.deepEqual(screenToGraph({ x: 101, y: 51 }, origin, { x: 0, y: 0, k: 4 }), { x: 0.25, y: 0.25 });
});

test('bad input throws a TypeError', () => {
  assert.throws(() => screenToGraph(null, origin, identity), TypeError);
  assert.throws(() => screenToGraph({ x: 'a', y: 1 }, origin, identity), TypeError);
  assert.throws(() => graphToScreen({ x: NaN, y: 1 }, origin, identity), TypeError);
  assert.throws(() => graphToScreen({ x: 1, y: 1 }, {}, identity), TypeError);
  assert.throws(() => graphToScreen({ x: 1, y: 1 }, origin, { x: 0, y: 0, k: 0 }), TypeError);
});
