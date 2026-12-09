// Adversarial tests of the annotations (N4), written by the verifier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAnnotation, normalizeAnnotations, placeAnnotations, deviceCandidates } from '../../src/utils/annotations.js';

test('an icon name inherited from Object.prototype is not a known icon', () => {
  for (const icon of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
    assert.throws(() => normalizeAnnotation({ id: 'a', on: { device: 'r1' }, text: 'S1', icon }), TypeError, icon);
  }
});

test('malformed targets and fields throw a TypeError', () => {
  const bad = [
    { id: 'a', on: { device: 'r1', link: 'l1' }, text: 'x' },
    { id: 'a', on: { link: 'l1', at: NaN }, text: 'x' },
    { id: 'a', on: { link: 'l1', at: '0.5' }, text: 'x' },
    { id: 'a', on: { link: 'l1', at: -0.01 }, text: 'x' },
    { id: 'a', on: { device: 'r1', at: 0.5 }, text: 'x' },
    { id: 'a', on: { path: 'p', end: 'source' }, text: 'x' },
    { id: 'a', on: { device: 'r1' }, text: '' },
    { id: 'a', on: { device: 'r1' }, text: 'x', offset: { x: '1', y: 0 } },
    { id: 'a', on: { device: 'r1' }, text: 'x', offset: { x: Infinity, y: 0 } },
    { id: 1, on: { device: 'r1' }, text: 'x' },
  ];
  for (const a of bad) assert.throws(() => normalizeAnnotation(a), TypeError, JSON.stringify(a));
  assert.throws(() => normalizeAnnotations([{ id: 'a', on: { device: 'r1' }, text: 'x' }, { id: 'a', on: { device: 'r2' }, text: 'y' }]), TypeError);
});

test('eight badges on one device with nothing around: all free, none overlapping', () => {
  const items = Array.from({ length: 8 }, (_, i) => ({ id: 'b' + i, w: 30, h: 14, forced: null, candidates: deviceCandidates(0, 0, 30, 14) }));
  const placed = placeAnnotations(items, []);
  const boxes = [...placed.values()];
  assert.ok(boxes.every(p => p.free));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    const ox = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
    const oy = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
    assert.ok(!(ox > 0 && oy > 0), `${i} and ${j} overlap`);
  }
});
