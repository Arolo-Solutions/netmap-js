import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fitTransform,
  fitOptions,
  autoFitOption,
  DEFAULT_FIT_PADDING,
  DEFAULT_FIT_DURATION,
} from '../../src/utils/fit.js';
import { AutoFit } from '../../src/interactions/AutoFit.js';
import { ZoomPan } from '../../src/interactions/ZoomPan.js';
import { NetMap } from '../../src/core/NetMap.js';

const close = (a, b) => Math.abs(a - b) < 1e-9;

// A container stand-in with a class list (no DOM).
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

// --- fitTransform --------------------------------------------------------

test('fitTransform: centers the bounds and scales them into the padded view', () => {
  const t = fitTransform({ x: 0, y: 0, width: 400, height: 200 }, 1000, 600, { padding: 50, maxScale: 4 });
  // (1000 - 100) / 400 = 2.25, (600 - 100) / 200 = 2.5: the width limits.
  assert.equal(t.k, 2.25);
  // The bounds center (200, 100) lands on the view center (500, 300).
  assert.ok(close(t.x + 200 * t.k, 500));
  assert.ok(close(t.y + 100 * t.k, 300));
});

test('fitTransform: the height limits, negative bounds, default padding 50', () => {
  const t = fitTransform({ x: -100, y: -300, width: 200, height: 600 }, 800, 400);
  assert.ok(close(t.k, (400 - 2 * DEFAULT_FIT_PADDING) / 600));
  assert.ok(close(t.x + 0 * t.k, 400));
  assert.ok(close(t.y + 0 * t.k, 200));
});

test('fitTransform: the scale is capped at maxScale', () => {
  const t = fitTransform({ x: 10, y: 10, width: 20, height: 20 }, 1000, 1000, { maxScale: 4 });
  assert.equal(t.k, 4);
  assert.ok(close(t.x + 20 * 4, 500));
  assert.ok(close(t.y + 20 * 4, 500));
});

test('fitTransform: null for empty content, a zero-size view or no room left', () => {
  assert.equal(fitTransform({ x: 0, y: 0, width: 0, height: 0 }, 800, 600), null);
  assert.equal(fitTransform({ x: 0, y: 0, width: 10, height: 0 }, 800, 600), null);
  assert.equal(fitTransform(null, 800, 600), null);
  assert.equal(fitTransform({ x: 0, y: 0, width: 10, height: 10 }, 0, 600), null);
  assert.equal(fitTransform({ x: 0, y: 0, width: 10, height: 10 }, 800, 0), null);
  assert.equal(fitTransform({ x: 0, y: 0, width: 10, height: 10 }, 90, 600, { padding: 50 }), null);
});

test('fitTransform: padding 0 fills the view exactly', () => {
  const t = fitTransform({ x: 0, y: 0, width: 100, height: 50 }, 400, 200, { padding: 0 });
  assert.equal(t.k, 4);
  assert.deepEqual({ x: t.x, y: t.y }, { x: 0, y: 0 });
});

// --- options ------------------------------------------------------------

test('fitOptions: defaults animate true, padding 50, duration 500', () => {
  assert.deepEqual(fitOptions(), { animate: true, padding: DEFAULT_FIT_PADDING, duration: DEFAULT_FIT_DURATION });
  assert.deepEqual(fitOptions({}), { animate: true, padding: 50, duration: 500 });
  assert.deepEqual(fitOptions({ animate: false }), { animate: false, padding: 50, duration: 500 });
  assert.deepEqual(fitOptions({ animate: true, padding: 0, duration: 0 }), { animate: true, padding: 0, duration: 0 });
});

test('fitOptions: bad values throw a TypeError', () => {
  for (const bad of [null, 'fast', 1, true]) {
    assert.throws(() => fitOptions(bad), TypeError, String(bad));
  }
  for (const animate of ['false', 0, 1, null]) {
    assert.throws(() => fitOptions({ animate }), TypeError, `animate ${animate}`);
  }
  for (const v of [-1, NaN, Infinity, '50', null]) {
    assert.throws(() => fitOptions({ padding: v }), TypeError, `padding ${v}`);
    assert.throws(() => fitOptions({ duration: v }), TypeError, `duration ${v}`);
  }
});

test('autoFitOption: undefined and null give false, booleans pass, anything else throws', () => {
  assert.equal(autoFitOption(undefined), false);
  assert.equal(autoFitOption(null), false);
  assert.equal(autoFitOption(true), true);
  assert.equal(autoFitOption(false), false);
  for (const bad of ['true', 1, 0, {}]) assert.throws(() => autoFitOption(bad), TypeError, String(bad));
});

// --- AutoFit ------------------------------------------------------------

function fakeObserver() {
  const made = [];
  class Observer {
    constructor(cb) { this.cb = cb; this.observed = []; this.disconnected = false; made.push(this); }
    observe(el) { this.observed.push(el); }
    disconnect() { this.disconnected = true; }
    fire(width, height) { this.cb([{ contentRect: { width, height } }]); }
  }
  return { Observer, made };
}

test('AutoFit: observes the element and fits on the first size and on each change', () => {
  const { Observer, made } = fakeObserver();
  const el = {};
  let fits = 0;
  new AutoFit(el, () => { fits++; return true; }, Observer);
  assert.equal(made.length, 1);
  assert.deepEqual(made[0].observed, [el]);
  made[0].fire(800, 600);
  assert.equal(fits, 1);
  made[0].fire(800, 600);   // same size (a notification with no change): no refit
  assert.equal(fits, 1);
  made[0].fire(600, 600);
  made[0].fire(600, 400);
  assert.equal(fits, 3);
});

test('AutoFit: a zero size (hidden container) is skipped, the map is fitted when shown', () => {
  const { Observer, made } = fakeObserver();
  let fits = 0;
  new AutoFit({}, () => { fits++; return true; }, Observer);
  made[0].fire(0, 0);
  made[0].fire(800, 0);
  assert.equal(fits, 0);
  made[0].fire(800, 600);
  assert.equal(fits, 1);
});

test('AutoFit: hidden then shown again at the same size refits', () => {
  const { Observer, made } = fakeObserver();
  let fits = 0;
  new AutoFit({}, () => { fits++; return true; }, Observer);
  made[0].fire(800, 600);
  made[0].fire(0, 0);
  made[0].fire(800, 600);
  assert.equal(fits, 2);
});

test('AutoFit: when nothing was fitted, the same size tries again', () => {
  const { Observer, made } = fakeObserver();
  let ready = false, fits = 0;
  new AutoFit({}, () => { fits++; return ready; }, Observer);
  made[0].fire(800, 600);
  ready = true;
  made[0].fire(800, 600);
  made[0].fire(800, 600);
  assert.equal(fits, 2);
});

test('AutoFit: destroy() disconnects; no ResizeObserver means no auto fit, no error', () => {
  const { Observer, made } = fakeObserver();
  const a = new AutoFit({}, () => true, Observer);
  a.destroy();
  assert.equal(made[0].disconnected, true);
  a.destroy();
  const b = new AutoFit({}, () => true, undefined);
  assert.equal(b.observer, null);
  b.destroy();
});

// --- ZoomPan.fitToView ----------------------------------------------------

// Minimal d3 for ZoomPan: zoom behaviour, identity transform, transition and
// interrupt, recording what is applied and how.
function installFakeD3() {
  const calls = [];
  const transform = (x = 0, y = 0, k = 1) => ({
    x, y, k,
    translate(tx, ty) { return transform(x + tx * k, y + ty * k, k); },
    scale(s) { return transform(x, y, k * s); },
  });
  const zoom = {
    scaleExtent() { return zoom; },
    on() { return zoom; },
    transform: 'zoom.transform',
  };
  globalThis.d3 = { zoom: () => zoom, zoomIdentity: transform() };
  return { calls, zoom };
}

function fakeSvg(calls, { width = 1000, height = 600 } = {}) {
  const svg = {
    node: () => ({ clientWidth: width, clientHeight: height, parentNode: { clientWidth: width, clientHeight: height } }),
    call(fn, t) {
      if (typeof fn === 'function') return svg;   // svg.call(this.zoom) in the constructor
      calls.push(['call', fn, t]);
      return svg;
    },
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
  return svg;
}

function zoomPan(bounds, size) {
  const { calls, zoom } = installFakeD3();
  // svg.call(zoom) in the constructor gets the behaviour object, not a function.
  const svg = fakeSvg(calls, size);
  const realCall = svg.call;
  svg.call = (fn, t) => (fn === zoom ? svg : realCall(fn, t));
  const content = { node: () => ({ getBBox: () => bounds }), attr() {} };
  const zp = new ZoomPan(svg, content, { emit() {} });
  return { zp, calls };
}

test('ZoomPan.fitToView: animate false applies the transform at once, interrupting transitions', () => {
  const { zp, calls } = zoomPan({ x: 0, y: 0, width: 400, height: 200 });
  assert.equal(zp.fitToView({ animate: false }), true);
  assert.deepEqual(calls.map(c => c[0]), ['interrupt', 'call']);
  const t = calls[1][2];
  assert.equal(calls[1][1], 'zoom.transform');
  assert.equal(t.k, 2.25);
  assert.ok(close(t.x + 200 * t.k, 500));
  assert.ok(close(t.y + 100 * t.k, 300));
});

test('ZoomPan.fitToView: animated by default (500 ms), duration and padding honoured', () => {
  const { zp, calls } = zoomPan({ x: 0, y: 0, width: 400, height: 200 });
  zp.fitToView();
  assert.deepEqual(calls.map(c => c[0]), ['transition', 'duration', 'transition.call']);
  assert.equal(calls[1][1], 500);
  calls.length = 0;
  zp.fitToView({ duration: 120, padding: 0 });
  assert.equal(calls[1][1], 120);
  assert.equal(calls[2][2].k, 2.5);   // (1000 - 0) / 400 vs (600 - 0) / 200
});

test('ZoomPan.fitToView: nothing to fit returns false and touches nothing', () => {
  const empty = zoomPan({ x: 0, y: 0, width: 0, height: 0 });
  assert.equal(empty.zp.fitToView({ animate: false }), false);
  assert.deepEqual(empty.calls, []);
  const hidden = zoomPan({ x: 0, y: 0, width: 400, height: 200 }, { width: 0, height: 0 });
  assert.equal(hidden.zp.fitToView({ animate: false }), false);
  assert.deepEqual(hidden.calls, []);
});

// --- NetMap ---------------------------------------------------------------

test('NetMap: autoFit is false by default, the option is kept', () => {
  assert.equal(new NetMap({ container: fakeContainer() }).options.autoFit, false);
  assert.equal(new NetMap({ container: fakeContainer(), autoFit: true }).options.autoFit, true);
});

test('NetMap: a bad autoFit option throws a TypeError', () => {
  assert.throws(() => new NetMap({ container: fakeContainer(), autoFit: 'yes' }), TypeError);
});

test('NetMap: fitToView before load() is chainable, bad options throw', () => {
  const m = new NetMap({ container: fakeContainer() });
  assert.equal(m.fitToView(), m);
  assert.equal(m.fitToView({ animate: false }), m);
  assert.throws(() => m.fitToView({ animate: 'no' }), TypeError);
  assert.throws(() => m.fitToView({ padding: -5 }), TypeError);
});

test('NetMap: fitToView passes the checked options to the view', () => {
  const m = new NetMap({ container: fakeContainer() });
  const seen = [];
  m.view = { fitToView: (o) => seen.push(o) };
  m.fitToView({ animate: false });
  m.fitToView();
  assert.deepEqual(seen, [
    { animate: false, padding: 50, duration: 500 },
    { animate: true, padding: 50, duration: 500 },
  ]);
});
