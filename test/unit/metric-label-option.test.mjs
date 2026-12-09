// The metricLabel option of a link: a boolean, false draws no metric label.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLink } from '../../src/core/validators.js';

const ids = new Set(['a', 'b']);
const link = (extra) => ({ id: 'l', source: { device: 'a' }, target: { device: 'b' }, ...extra });

test('metricLabel accepts a boolean or nothing', () => {
  assert.deepEqual(validateLink(link({}), 0, ids), []);
  assert.deepEqual(validateLink(link({ metricLabel: false }), 0, ids), []);
  assert.deepEqual(validateLink(link({ metricLabel: true }), 0, ids), []);
});

test('metricLabel refuses anything else', () => {
  for (const value of ['false', 0, null, {}]) {
    const errors = validateLink(link({ metricLabel: value }), 0, ids);
    assert.equal(errors.length, 1, String(value));
    assert.match(errors[0], /metricLabel must be a boolean/);
  }
});
