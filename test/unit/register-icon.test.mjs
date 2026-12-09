import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceIcons, registerIcon, hasIcon } from '../../src/icons/devices.js';

const SVG = '<svg viewBox="0 0 40 40" width="40" height="40"><circle cx="20" cy="20" r="14" fill="currentColor"/></svg>';

test('a registered icon is known and can be replaced by its own name', () => {
  assert.equal(hasIcon('custom-test'), false);
  registerIcon('custom-test', SVG);
  assert.equal(hasIcon('custom-test'), true);
  assert.equal(deviceIcons['custom-test'], SVG);
  const other = SVG.replace('r="14"', 'r="10"');
  registerIcon('custom-test', other);
  assert.equal(deviceIcons['custom-test'], other);
});

test('the built-in icons are known and cannot be replaced', () => {
  assert.equal(hasIcon('router'), true);
  assert.throws(() => registerIcon('router', SVG), /built-in/);
  assert.notEqual(deviceIcons.router, SVG);
});

test('a bad name or a bad svg is refused', () => {
  assert.throws(() => registerIcon('', SVG), TypeError);
  assert.throws(() => registerIcon('a b', SVG), TypeError);
  assert.throws(() => registerIcon('x1', '<div></div>'), TypeError);
  assert.throws(() => registerIcon('x2', 42), TypeError);
  assert.throws(() => registerIcon('x3', '<svg><script>alert(1)</script></svg>'), TypeError);
  assert.throws(() => registerIcon('x4', '<svg onload="x()"></svg>'), TypeError);
  assert.throws(() => registerIcon('x5', '<svg><foreignObject></foreignObject></svg>'), TypeError);
  assert.equal(hasIcon('x1'), false);
});
