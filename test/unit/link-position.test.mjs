import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkPosition } from '../../src/utils/linkPosition.js';
import { LinkRenderer } from '../../src/renderers/LinkRenderer.js';

const straight = { x1: 0, y1: 0, cx: 50, cy: 0, x2: 100, y2: 0 };

function close(actual, expected, eps = 0.01) {
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} is not within ${eps} of ${expected}`);
}

// The curves LinkRenderer draws, from its own geometry (no DOM needed).
function drawn(x1, y1, x2, y2, offset, curveFactor = 5) {
  return LinkRenderer.prototype.calcCurvePaths.call({ curveFactor }, x1, y1, x2, y2, offset).curve;
}

test('at goes from 0 at the source to 1 at the target', () => {
  close(linkPosition({ x: 0, y: 0 }, straight).at, 0);
  close(linkPosition({ x: 25, y: 0 }, straight).at, 0.25);
  close(linkPosition({ x: 100, y: 0 }, straight).at, 1);
});

test('a point off the line is projected on it', () => {
  const p = linkPosition({ x: 70, y: 5 }, straight);
  close(p.at, 0.7);
  close(p.distance, 5);
  assert.equal(p.nearest, 'target');
});

test('points past the ends are clamped', () => {
  assert.equal(linkPosition({ x: -20, y: 3 }, straight).at, 0);
  assert.equal(linkPosition({ x: 140, y: -3 }, straight).at, 1);
});

test('nearest is source up to the middle, target after', () => {
  assert.equal(linkPosition({ x: 10, y: 0 }, straight).nearest, 'source');
  assert.equal(linkPosition({ x: 49, y: 0 }, straight).nearest, 'source');
  assert.equal(linkPosition({ x: 51, y: 0 }, straight).nearest, 'target');
  assert.equal(linkPosition({ x: 90, y: 0 }, straight).nearest, 'target');
});

test('at is measured from the source whatever the link direction', () => {
  const reversed = { x1: 100, y1: 0, cx: 50, cy: 0, x2: 0, y2: 0 };
  close(linkPosition({ x: 25, y: 0 }, reversed).at, 0.75);
  assert.equal(linkPosition({ x: 25, y: 0 }, reversed).nearest, 'target');
});

test('parallel links drawn as curves: at follows the curve length', () => {
  // Two parallel links between (0,0) and (200,0): offsets -2 and +2, curves bent each way.
  for (const offset of [-2, 2]) {
    const curve = drawn(0, 0, 200, 0, offset);
    assert.notEqual(curve.cy, 0, 'the link is drawn as a curve');
    // The apex of the curve is its middle.
    const apex = { x: (curve.x1 + 2 * curve.cx + curve.x2) / 4, y: (curve.y1 + 2 * curve.cy + curve.y2) / 4 };
    close(linkPosition(apex, curve).at, 0.5, 0.02);
    // A click on the curve near the source, on the hover stroke (4 off the curve).
    const t = 0.2;
    const u = 1 - t;
    const onCurve = { x: u * u * curve.x1 + 2 * u * t * curve.cx + t * t * curve.x2, y: u * u * curve.y1 + 2 * u * t * curve.cy + t * t * curve.y2 };
    const p = linkPosition({ x: onCurve.x, y: onCurve.y + 4 * Math.sign(offset) }, curve);
    assert.equal(p.nearest, 'source');
    assert.ok(p.at > 0.1 && p.at < 0.3, `at ${p.at}`);
  }
});

test('the two sides of a curved parallel link give opposite nearest ends', () => {
  const curve = drawn(0, 0, 0, 300, 4);
  const near = (t) => {
    const u = 1 - t;
    return { x: u * u * curve.x1 + 2 * u * t * curve.cx + t * t * curve.x2, y: u * u * curve.y1 + 2 * u * t * curve.cy + t * t * curve.y2 };
  };
  assert.equal(linkPosition(near(0.3), curve).nearest, 'source');
  assert.equal(linkPosition(near(0.7), curve).nearest, 'target');
  close(linkPosition(near(0.3), curve).at + linkPosition(near(0.7), curve).at, 1, 0.02);
});

test('a zero-length link gives at 0; bad input gives null', () => {
  const dot = { x1: 5, y1: 5, cx: 5, cy: 5, x2: 5, y2: 5 };
  assert.deepEqual(linkPosition({ x: 9, y: 9 }, dot).at, 0);
  assert.equal(linkPosition({ x: NaN, y: 0 }, straight), null);
  assert.equal(linkPosition(null, straight), null);
  assert.equal(linkPosition({ x: 0, y: 0 }, undefined), null);
  assert.equal(linkPosition({ x: 0, y: 0 }, { ...straight, cx: Infinity }), null);
});
