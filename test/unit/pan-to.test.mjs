import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  panTransform,
  panOptions,
  panTargetBox,
  checkPanTarget,
  DEFAULT_PAN_DURATION,
  DEFAULT_PAN_MARGIN,
} from '../../src/utils/pan.js';
import { DEVICE_HALF_SIZE, GROUP_ICON_RADIUS } from '../../src/utils/hitTest.js';
import { ZoomPan } from '../../src/interactions/ZoomPan.js';
import { NetworkModel } from '../../src/core/NetworkModel.js';
import { LinkRenderer } from '../../src/renderers/LinkRenderer.js';
import { NetMap } from '../../src/core/NetMap.js';

const close = (a, b) => Math.abs(a - b) < 1e-9;
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const insets = (sides) => ({ ...NO_INSETS, ...sides });
// A device frame (46 x 46) centered on a graph point.
const frame = (x, y) => ({ x1: x - DEVICE_HALF_SIZE, y1: y - DEVICE_HALF_SIZE, x2: x + DEVICE_HALF_SIZE, y2: y + DEVICE_HALF_SIZE });
const point = (x, y) => ({ x1: x, y1: y, x2: x, y2: y });

// --- panTransform -----------------------------------------------------------

test('panTransform: a target already in the visible area gives no move', () => {
  const t = { x: 0, y: 0, k: 1 };
  assert.equal(panTransform(frame(500, 300), t, 1000, 600, { insets: NO_INSETS }), null);
  // Under a left panel of 336 px, a device at x 500 is still clear of it.
  assert.equal(panTransform(frame(500, 300), t, 1000, 600, { insets: insets({ left: 336 }) }), null);
});

test('panTransform: hidden under a left inset, the smallest move to the right, same zoom', () => {
  const t = { x: 10, y: -20, k: 1.5 };
  // Device at graph (100, 200): frame left edge on screen at (100 - 23) * 1.5 + 10 = 125.5.
  const moved = panTransform(frame(100, 200), t, 1000, 600, { insets: insets({ left: 336 }), margin: 24 });
  assert.equal(moved.k, 1.5);
  // The frame's left edge lands exactly at 336 + 24.
  assert.ok(close((100 - DEVICE_HALF_SIZE) * moved.k + moved.x, 336 + 24));
  assert.equal(moved.y, -20, 'no vertical move');
});

test('panTransform: hidden under a right inset, moves left to the edge of the area', () => {
  const t = { x: 0, y: 0, k: 1 };
  const moved = panTransform(frame(900, 300), t, 1000, 600, { insets: insets({ right: 300 }), margin: 10 });
  assert.ok(close((900 + DEVICE_HALF_SIZE) + moved.x, 1000 - 300 - 10));
  assert.equal(moved.y, 0);
  assert.equal(moved.k, 1);
});

test('panTransform: hidden under a top inset, moves down; under the bottom edge, moves up', () => {
  const t = { x: 0, y: 0, k: 2 };
  const down = panTransform(frame(200, 30), t, 1000, 600, { insets: insets({ top: 80 }), margin: 0 });
  assert.ok(close((30 - DEVICE_HALF_SIZE) * 2 + down.y, 80));
  assert.equal(down.x, 0);
  const up = panTransform(frame(200, 290), t, 1000, 600, { insets: NO_INSETS, margin: 0 });
  assert.ok(close((290 + DEVICE_HALF_SIZE) * 2 + up.y, 600));
});

test('panTransform: off screen on both axes moves on both', () => {
  const moved = panTransform(point(-500, 900), { x: 0, y: 0, k: 1 }, 1000, 600,
    { insets: insets({ left: 336 }), margin: 24 });
  assert.ok(close(-500 + moved.x, 360));
  assert.ok(close(900 + moved.y, 576));
});

test('panTransform: the default margin is 24 px', () => {
  assert.equal(DEFAULT_PAN_MARGIN, 24);
  const moved = panTransform(point(0, 300), { x: 0, y: 0, k: 1 }, 1000, 600, { insets: NO_INSETS });
  assert.ok(close(moved.x, 24));
});

test('panTransform: onlyIfHidden false centers the target in the visible area', () => {
  const moved = panTransform(point(500, 300), { x: 0, y: 0, k: 1 }, 1000, 600,
    { insets: insets({ left: 336 }), onlyIfHidden: false });
  assert.ok(close(500 + moved.x, (336 + 1000) / 2));
  assert.ok(close(300 + moved.y, 300));
  assert.equal(panTransform(point(668, 300), { x: 0, y: 0, k: 1 }, 1000, 600,
    { insets: insets({ left: 336 }), onlyIfHidden: false }), null, 'already centered');
});

test('panTransform: a target larger than the area (with margins) is centered on that axis', () => {
  // Zoom 4: the 46 px frame is 184 px wide; the area left is 100 px wide.
  const moved = panTransform(frame(0, 0), { x: 0, y: 300, k: 4 }, 500, 600,
    { insets: insets({ left: 400 }), margin: 24 });
  assert.ok(close(0 * 4 + moved.x, 450));
});

test('panTransform: no visible area, no size or no box gives null', () => {
  const t = { x: 0, y: 0, k: 1 };
  assert.equal(panTransform(point(-50, 0), t, 1000, 600, { insets: insets({ left: 600, right: 400 }) }), null);
  assert.equal(panTransform(point(-50, 0), t, 0, 600, { insets: NO_INSETS }), null);
  assert.equal(panTransform(point(-50, 0), t, 1000, 0, { insets: NO_INSETS }), null);
  assert.equal(panTransform(null, t, 1000, 600, { insets: NO_INSETS }), null);
});

test('panTransform: a move under half a pixel is not made', () => {
  assert.equal(panTransform(point(23.7, 300), { x: 0, y: 0, k: 1 }, 1000, 600, { insets: NO_INSETS }), null);
});

// --- options and target -------------------------------------------------------

test('panOptions: defaults animate true, duration 300, insets 0, margin 24, onlyIfHidden true', () => {
  assert.equal(DEFAULT_PAN_DURATION, 300);
  const defaults = { animate: true, duration: 300, insets: NO_INSETS, margin: 24, onlyIfHidden: true };
  assert.deepEqual(panOptions(), defaults);
  assert.deepEqual(panOptions({}), defaults);
  assert.deepEqual(panOptions({ animate: false, duration: 0, insets: { left: 336 }, margin: 0, onlyIfHidden: false }),
    { animate: false, duration: 0, insets: insets({ left: 336 }), margin: 0, onlyIfHidden: false });
});

test('panOptions: bad values throw a TypeError', () => {
  for (const bad of [null, 'fast', 1, true]) {
    assert.throws(() => panOptions(bad), TypeError, String(bad));
  }
  for (const v of ['false', 0, 1, null]) {
    assert.throws(() => panOptions({ animate: v }), TypeError, `animate ${v}`);
    assert.throws(() => panOptions({ onlyIfHidden: v }), TypeError, `onlyIfHidden ${v}`);
  }
  for (const v of [-1, NaN, Infinity, '50', null]) {
    assert.throws(() => panOptions({ duration: v }), TypeError, `duration ${v}`);
    assert.throws(() => panOptions({ margin: v }), TypeError, `margin ${v}`);
    assert.throws(() => panOptions({ insets: { left: v } }), TypeError, `insets.left ${v}`);
    assert.throws(() => panOptions({ insets: { bottom: v } }), TypeError, `insets.bottom ${v}`);
  }
  for (const v of [null, 336, 'left', [336]]) {
    assert.throws(() => panOptions({ insets: v }), TypeError, `insets ${v}`);
  }
});

test('checkPanTarget: an id or a finite graph point passes, anything else throws a TypeError', () => {
  checkPanTarget('r1');
  checkPanTarget({ x: 0, y: -10.5 });
  for (const bad of [undefined, null, '', 3, {}, { x: 1 }, { x: NaN, y: 0 }, { x: '1', y: 2 }, [1, 2]]) {
    assert.throws(() => checkPanTarget(bad), TypeError, JSON.stringify(bad));
  }
});

// --- target boxes -------------------------------------------------------------

function scene({ collapsed = false } = {}) {
  const model = new NetworkModel();
  model.load({
    devices: [
      { id: 'r1', name: 'R1', type: 'router', position: { x: 0, y: 0 } },
      { id: 'r2', name: 'R2', type: 'router', position: { x: 400, y: 200 } },
      { id: 'h1', name: 'H1', type: 'server', position: { x: 600, y: 0 } },
      { id: 'h2', name: 'H2', type: 'server', position: { x: 800, y: 100 } },
    ],
    links: [
      { id: 'l1', source: { device: 'r1', interface: 'e1' }, target: { device: 'r2', interface: 'e1' } },
      { id: 'l2', source: { device: 'r2', interface: 'e2' }, target: { device: 'h1', interface: 'e1' } },
    ],
    groups: [{ id: 'g1', name: 'Hosts', devices: ['h1', 'h2'], collapsible: true, collapsed }],
  });
  // The drawn ends and group centers, as the view resolves them.
  const renderer = { model, getGroupCentroid: LinkRenderer.prototype.getGroupCentroid };
  return {
    model,
    endpoint: (d) => LinkRenderer.prototype.getEffectiveEndpoint.call(renderer, d),
    centroid: (g) => LinkRenderer.prototype.getGroupCentroid.call(renderer, g),
  };
}

test('panTargetBox: a graph point, a device frame, a link middle', () => {
  const s = scene();
  assert.deepEqual(panTargetBox({ x: 5, y: 6 }, s), point(5, 6));
  assert.deepEqual(panTargetBox('r2', s), frame(400, 200));
  assert.deepEqual(panTargetBox('l1', s), point(200, 100));
});

test('panTargetBox: a device in a collapsed group gives the group icon; its links end there', () => {
  const s = scene({ collapsed: true });
  const r = GROUP_ICON_RADIUS;
  assert.deepEqual(panTargetBox('h2', s), { x1: 700 - r, y1: 50 - r, x2: 700 + r, y2: 50 + r });
  assert.deepEqual(panTargetBox('g1', s), { x1: 700 - r, y1: 50 - r, x2: 700 + r, y2: 50 + r });
  assert.deepEqual(panTargetBox('l2', s), point(550, 125));
});

test('panTargetBox: an expanded group gives its center', () => {
  assert.deepEqual(panTargetBox('g1', scene()), point(700, 50));
});

test('panTargetBox: an unknown id throws an Error naming it', () => {
  assert.throws(() => panTargetBox('nope', scene()), (e) => !(e instanceof TypeError) && /'nope'/.test(e.message));
});

test('panTargetBox: a device with no position yet gives null', () => {
  const s = scene();
  s.model.devices.get('r1').x = undefined;
  assert.equal(panTargetBox('r1', s), null);
});

// --- ZoomPan.panTo --------------------------------------------------------------

// Minimal d3 for ZoomPan, recording what is applied and how (as in fit.test.mjs),
// with a current transform for d3.zoomTransform.
function zoomPan(current, { width = 1000, height = 600 } = {}) {
  const calls = [];
  const transform = (x = 0, y = 0, k = 1) => ({
    x, y, k,
    translate(tx, ty) { return transform(x + tx * k, y + ty * k, k); },
    scale(s) { return transform(x, y, k * s); },
  });
  const zoom = { scaleExtent() { return zoom; }, on() { return zoom; }, transform: 'zoom.transform' };
  globalThis.d3 = { zoom: () => zoom, zoomIdentity: transform(), zoomTransform: () => current };
  const svg = {
    node: () => ({ clientWidth: width, clientHeight: height, parentNode: { clientWidth: width, clientHeight: height } }),
    call(fn, t) { if (fn !== zoom) calls.push(['call', fn, t]); return svg; },
    on() { return svg; },
    interrupt() { calls.push(['interrupt']); return svg; },
    transition() {
      calls.push(['transition']);
      const tr = {
        duration(d) { calls.push(['duration', d]); return tr; },
        call(fn, t) { calls.push(['transition.call', fn, t]); return tr; },
      };
      return tr;
    },
  };
  const zp = new ZoomPan(svg, { node: () => ({}), attr() {} }, { emit() {} });
  return { zp, calls };
}

const OPTS = panOptions({ insets: { left: 336 } });

test('ZoomPan.panTo: animate false applies the move at once, same zoom', () => {
  const { zp, calls } = zoomPan({ x: 0, y: 0, k: 1.5 });
  assert.equal(zp.panTo(frame(100, 200), { ...OPTS, animate: false }), true);
  assert.deepEqual(calls.map(c => c[0]), ['interrupt', 'call']);
  const t = calls[1][2];
  assert.equal(calls[1][1], 'zoom.transform');
  assert.equal(t.k, 1.5);
  assert.ok(close((100 - DEVICE_HALF_SIZE) * 1.5 + t.x, 360));
  assert.equal(t.y, 0);
});

test('ZoomPan.panTo: animated by default (300 ms), duration honoured', () => {
  const { zp, calls } = zoomPan({ x: 0, y: 0, k: 1 });
  zp.panTo(frame(100, 200), OPTS);
  assert.deepEqual(calls.map(c => c[0]), ['transition', 'duration', 'transition.call']);
  assert.equal(calls[1][1], 300);
  calls.length = 0;
  zp.panTo(frame(100, 200), { ...OPTS, duration: 80 });
  assert.equal(calls[1][1], 80);
});

test('ZoomPan.panTo: a visible target, no box or a hidden view touches nothing', () => {
  const visible = zoomPan({ x: 0, y: 0, k: 1 });
  assert.equal(visible.zp.panTo(frame(600, 300), OPTS), false);
  assert.equal(visible.zp.panTo(null, OPTS), false);
  assert.deepEqual(visible.calls, []);
  const hidden = zoomPan({ x: 0, y: 0, k: 1 }, { width: 0, height: 0 });
  assert.equal(hidden.zp.panTo(frame(-600, 300), OPTS), false);
  assert.deepEqual(hidden.calls, []);
});

// --- NetMap ---------------------------------------------------------------------

function fakeContainer() {
  const classes = new Set();
  return {
    innerHTML: '',
    style: { setProperty() {} },
    classList: {
      add(...c) { c.forEach(x => classes.add(x)); },
      remove(...c) { c.forEach(x => classes.delete(x)); },
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); return on; },
      contains(c) { return classes.has(c); },
    },
  };
}

test('NetMap: panTo before load() is chainable and does nothing, even for an unknown id', () => {
  const m = new NetMap({ container: fakeContainer() });
  assert.equal(m.panTo('r1'), m);
  assert.equal(m.panTo({ x: 10, y: 20 }, { animate: false, insets: { left: 336 } }), m);
});

test('NetMap: panTo checks its target and options first, before load() too', () => {
  const m = new NetMap({ container: fakeContainer() });
  assert.throws(() => m.panTo(), TypeError);
  assert.throws(() => m.panTo(42), TypeError);
  assert.throws(() => m.panTo({ x: 1 }), TypeError);
  assert.throws(() => m.panTo('r1', { animate: 'no' }), TypeError);
  assert.throws(() => m.panTo('r1', { insets: { left: -1 } }), TypeError);
  assert.throws(() => m.panTo('r1', { onlyIfHidden: 1 }), TypeError);
});

test('NetMap: panTo passes the target and the checked options to the view', () => {
  const m = new NetMap({ container: fakeContainer() });
  const seen = [];
  m.view = { panTo: (target, o) => seen.push([target, o]) };
  m.panTo('r1', { insets: { left: 336 } });
  m.panTo({ x: 1, y: 2 }, { animate: false, onlyIfHidden: false });
  assert.deepEqual(seen, [
    ['r1', { animate: true, duration: 300, insets: insets({ left: 336 }), margin: 24, onlyIfHidden: true }],
    [{ x: 1, y: 2 }, { animate: false, duration: 300, insets: NO_INSETS, margin: 24, onlyIfHidden: false }],
  ]);
});
