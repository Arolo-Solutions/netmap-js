import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LinkPreview } from '../../src/core/LinkPreview.js';
import { NetMap } from '../../src/core/NetMap.js';

const DATA = {
  devices: [
    { id: 'r1', name: 'R1', type: 'router', position: { x: 0, y: 0 } },
    { id: 'r2', name: 'R2', type: 'router', position: { x: 300, y: 0 } },
    { id: 'sw1', name: 'SW1', type: 'switch', position: { x: 150, y: 200 } },
  ],
  links: [
    { id: 'l1', source: { device: 'r1', interface: 'e1' }, target: { device: 'r2', interface: 'e1' } },
  ],
};

const POS = { r1: { x: 0, y: 0 }, r2: { x: 300, y: 0 }, sw1: { x: 150, y: 200 } };
const endpoint = (id) => POS[id] || null;

// NetMap without a view (no DOM): the state and checks of the link preview API.
function netmap() {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container });
  m.model.load(structuredClone(DATA));
  return m;
}

test('LinkPreview starts inactive and draws nothing', () => {
  const p = new LinkPreview();
  assert.equal(p.isActive(), false);
  assert.equal(p.resolve(endpoint), null);
  assert.equal(p.toJSON(), null);
});

test('start without a target draws nothing yet', () => {
  const p = new LinkPreview();
  p.start('r1');
  assert.equal(p.isActive(), true);
  assert.equal(p.resolve(endpoint), null);
  assert.deepEqual(p.toJSON(), { from: 'r1', to: null, point: null, valid: true });
});

test('a point target gives a free line from the source center to the point', () => {
  const p = new LinkPreview();
  p.start('r1');
  p.update({ x: 40.5, y: -12 });
  assert.deepEqual(p.resolve(endpoint), { from: 'r1', to: null, x1: 0, y1: 0, x2: 40.5, y2: -12, state: 'free' });
});

test('a device target snaps the end on that device center', () => {
  const p = new LinkPreview();
  p.start('r1');
  p.update('sw1');
  assert.deepEqual(p.resolve(endpoint), { from: 'r1', to: 'sw1', x1: 0, y1: 0, x2: 150, y2: 200, state: 'snap' });
  POS.sw1 = { x: 160, y: 210 };
  try {
    assert.equal(p.resolve(endpoint).x2, 160, 'follows the device when it moves');
  } finally {
    POS.sw1 = { x: 150, y: 200 };
  }
});

test('valid: false and the source device itself are invalid', () => {
  const p = new LinkPreview();
  p.start('r1');
  p.update('r2', { valid: false });
  assert.equal(p.resolve(endpoint).state, 'invalid');
  assert.equal(p.toJSON().valid, false);
  p.update({ x: 1, y: 2 }, { valid: false });
  assert.equal(p.resolve(endpoint).state, 'invalid');
  p.update('r1');
  assert.equal(p.resolve(endpoint).state, 'invalid');
  assert.equal(p.toJSON().valid, false);
  p.update('r2');
  assert.equal(p.resolve(endpoint).state, 'snap', 'valid again on the next update');
});

test('a null target hides the line and keeps the preview active', () => {
  const p = new LinkPreview();
  p.start('r1');
  p.update({ x: 1, y: 1 });
  p.update(null);
  assert.equal(p.resolve(endpoint), null);
  assert.equal(p.isActive(), true);
});

test('update rejects what is neither a device id nor a finite point', () => {
  const p = new LinkPreview();
  p.start('r1');
  for (const bad of [{ x: 1 }, { x: NaN, y: 0 }, { x: '1', y: 2 }, 42, true]) {
    assert.throws(() => p.update(bad), TypeError);
  }
});

test('restart drops the target, stop clears everything', () => {
  const p = new LinkPreview();
  p.start('r1');
  p.update('sw1', { valid: false });
  p.start('r2');
  assert.deepEqual(p.toJSON(), { from: 'r2', to: null, point: null, valid: true });
  p.stop();
  assert.equal(p.isActive(), false);
  assert.equal(p.resolve(endpoint), null);
});

test('prune stops on a missing source and drops a missing target device', () => {
  const p = new LinkPreview();
  p.start('r1');
  p.update('sw1');
  assert.equal(p.prune((id) => id !== 'sw1'), false);
  assert.deepEqual(p.toJSON(), { from: 'r1', to: null, point: null, valid: true });
  p.update({ x: 3, y: 4 });
  assert.equal(p.prune((id) => id !== 'nope'), false, 'a point target is kept');
  assert.deepEqual(p.toJSON().point, { x: 3, y: 4 });
  assert.equal(p.prune((id) => id !== 'r1'), true);
  assert.equal(p.isActive(), false);
  assert.equal(new LinkPreview().prune(() => false), false);
});

test('resolve draws nothing when the source or target has no position', () => {
  const p = new LinkPreview();
  p.start('ghost');
  p.update({ x: 0, y: 0 });
  assert.equal(p.resolve(endpoint), null);
  p.start('r1');
  p.update('ghost');
  assert.equal(p.resolve(endpoint), null);
});

test('NetMap.startLinkPreview throws for a device not on the map', () => {
  const m = netmap();
  assert.throws(() => m.startLinkPreview('nope'), /Invalid link preview: device 'nope' not found/);
  assert.equal(m.getLinkPreview(), null);
  assert.equal(m.startLinkPreview('r1'), m, 'chainable');
  assert.deepEqual(m.getLinkPreview(), { from: 'r1', to: null, point: null, valid: true });
});

test('NetMap.updateLinkPreview checks device ids and points, ignores calls when inactive', () => {
  const m = netmap();
  assert.equal(m.updateLinkPreview('r2'), m);
  assert.equal(m.getLinkPreview(), null, 'no preview started: nothing happens');
  m.startLinkPreview('r1');
  assert.throws(() => m.updateLinkPreview('nope'), /device 'nope' not found/);
  assert.throws(() => m.updateLinkPreview({ x: 'a', y: 0 }), TypeError);
  m.updateLinkPreview({ x: 10, y: 20 });
  assert.deepEqual(m.getLinkPreview(), { from: 'r1', to: null, point: { x: 10, y: 20 }, valid: true });
  m.updateLinkPreview('r2', { valid: false });
  assert.deepEqual(m.getLinkPreview(), { from: 'r1', to: 'r2', point: null, valid: false });
  assert.equal(m.stopLinkPreview(), m);
  assert.equal(m.getLinkPreview(), null);
});

test('getLinkPreview returns a copy', () => {
  const m = netmap();
  m.startLinkPreview('r1').updateLinkPreview({ x: 1, y: 2 });
  m.getLinkPreview().point.x = 99;
  assert.equal(m.getLinkPreview().point.x, 1);
});

test('removeDevice stops the preview from it, and drops it as a target', () => {
  const m = netmap();
  m.startLinkPreview('r1').updateLinkPreview('sw1');
  m.removeDevice('sw1');
  assert.deepEqual(m.getLinkPreview(), { from: 'r1', to: null, point: null, valid: true });
  m.removeDevice('r1');
  assert.equal(m.getLinkPreview(), null);
});
