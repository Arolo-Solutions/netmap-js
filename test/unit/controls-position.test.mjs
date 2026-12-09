import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  controlsPosition,
  CONTROLS_POSITIONS,
  DEFAULT_CONTROLS_POSITION,
} from '../../src/utils/controlsPosition.js';
import { NetMap } from '../../src/core/NetMap.js';
import { ControlBar } from '../../src/ui/ControlBar.js';

// A container stand-in with a class list (no DOM).
function fakeContainer() {
  const classes = new Set();
  return {
    classes,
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

// Just enough of `document` for ControlBar: elements with attributes and
// children, and the document click listeners.
function fakeDocument() {
  const listeners = new Set();
  const element = () => {
    const el = {
      attributes: {},
      children: [],
      parentNode: null,
      classList: { add() {}, remove() {} },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] ?? null; },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; return c; },
      addEventListener() {},
      contains() { return false; },
    };
    return el;
  };
  return {
    listeners,
    createElement: element,
    addEventListener(type, fn) { if (type === 'click') listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'click') listeners.delete(fn); },
  };
}

function withDocument(fn) {
  const saved = globalThis.document;
  const doc = fakeDocument();
  globalThis.document = doc;
  try { return fn(doc); } finally { globalThis.document = saved; }
}

const fakeNetmap = { getActiveMetric: () => null, getAllMetricKeys: () => [] };

test('positions are the four corners, top-left by default', () => {
  assert.deepEqual(CONTROLS_POSITIONS, ['top-left', 'top-right', 'bottom-left', 'bottom-right']);
  assert.equal(DEFAULT_CONTROLS_POSITION, 'top-left');
});

test('controlsPosition: undefined and null give top-left, the corners pass', () => {
  assert.equal(controlsPosition(undefined), 'top-left');
  assert.equal(controlsPosition(null), 'top-left');
  for (const p of CONTROLS_POSITIONS) assert.equal(controlsPosition(p), p);
});

test('controlsPosition: any other value throws a TypeError', () => {
  for (const bad of ['middle', 'Top-Right', 'top', 'right', '', true, 1, {}]) {
    assert.throws(() => controlsPosition(bad), TypeError, String(bad));
  }
});

test('NetMap: top-left by default, the option is kept', () => {
  assert.equal(new NetMap({ container: fakeContainer() }).getControlsPosition(), 'top-left');
  for (const p of CONTROLS_POSITIONS) {
    assert.equal(new NetMap({ container: fakeContainer(), controlsPosition: p }).getControlsPosition(), p);
  }
});

test('NetMap: an invalid option throws before touching the container', () => {
  const container = fakeContainer();
  assert.throws(() => new NetMap({ container, controlsPosition: 'center' }), TypeError);
  assert.equal(container.classes.size, 0);
});

test('NetMap: setControlsPosition before load(), with controls false, chainable', () => {
  const m = new NetMap({ container: fakeContainer(), controls: false });
  assert.equal(m.setControlsPosition('bottom-right'), m);
  assert.equal(m.getControlsPosition(), 'bottom-right');
});

test('NetMap: setControlsPosition with a bad value throws and keeps the position', () => {
  const m = new NetMap({ container: fakeContainer(), controlsPosition: 'top-right' });
  assert.throws(() => m.setControlsPosition('left'), TypeError);
  assert.equal(m.getControlsPosition(), 'top-right');
});

test('NetMap: setControlsPosition moves the bar of the view', () => {
  const m = new NetMap({ container: fakeContainer() });
  const moved = [];
  m.view = { setControlsPosition: (p) => moved.push(p), destroy() {} };
  m.setControlsPosition('bottom-left');
  assert.deepEqual(moved, ['bottom-left']);
});

test('ControlBar: data-position from the option, top-left without it', () => withDocument((doc) => {
  const c1 = doc.createElement('div');
  const bar = new ControlBar(c1, fakeNetmap, { position: 'bottom-right' });
  assert.equal(bar.element.getAttribute('data-position'), 'bottom-right');
  assert.equal(bar.element.parentNode, c1);
  const bar2 = new ControlBar(doc.createElement('div'), fakeNetmap, {});
  assert.equal(bar2.element.getAttribute('data-position'), 'top-left');
}));

test('ControlBar: setPosition moves it, a bad value throws and keeps it', () => withDocument((doc) => {
  const bar = new ControlBar(doc.createElement('div'), fakeNetmap, { position: 'top-right' });
  bar.setPosition('bottom-left');
  assert.equal(bar.element.getAttribute('data-position'), 'bottom-left');
  assert.throws(() => bar.setPosition('nowhere'), TypeError);
  assert.equal(bar.element.getAttribute('data-position'), 'bottom-left');
  assert.throws(() => new ControlBar(doc.createElement('div'), fakeNetmap, { position: 'x' }), TypeError);
}));

test('ControlBar: destroy removes the bar and its document click listener', () => withDocument((doc) => {
  const container = doc.createElement('div');
  const bar = new ControlBar(container, fakeNetmap, {});
  assert.equal(doc.listeners.size, 1);
  bar.destroy();
  assert.equal(doc.listeners.size, 0);
  assert.equal(container.children.length, 0);
}));
