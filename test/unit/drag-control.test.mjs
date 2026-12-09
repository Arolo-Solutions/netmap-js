import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Drag, dragFilter } from '../../src/interactions/Drag.js';
import { EventBus } from '../../src/core/EventBus.js';

// Minimal stand-in for d3.drag / d3.select: records the filter and the handlers, and
// what is done to the dragged element (raise, transform, class).
function installFakeD3() {
  const behaviour = { handlers: {}, filterFn: null };
  const drag = {
    filter(fn) { behaviour.filterFn = fn; return drag; },
    on(name, fn) { behaviour.handlers[name] = fn; return drag; },
  };
  const ops = [];
  globalThis.d3 = {
    drag: () => drag,
    select: (el) => {
      const sel = {
        raise() { ops.push(['raise', el.id]); return sel; },
        classed(c, on) { ops.push(['classed', el.id, c, on]); return sel; },
        attr(a, v) { ops.push(['attr', el.id, a, v]); return sel; },
      };
      return sel;
    },
  };
  return { behaviour, ops };
}

function setup(options) {
  const { behaviour, ops } = installFakeD3();
  const renderer = { getDeviceGroup: () => ({ selectAll: () => ({ call() {} }) }) };
  const bus = new EventBus();
  const seen = [];
  for (const ev of ['device:dragstart', 'device:drag', 'device:dragend']) {
    bus.on(ev, (d) => seen.push([ev, d]));
  }
  const drag = new Drag(renderer, bus, options);
  const el = { id: 'r1' };
  const device = { id: 'r1', x: 10, y: 20 };
  const fire = (name, x, y) => behaviour.handlers[name].call(el, { x, y }, device);
  const pass = (event) => behaviour.filterFn(event);
  return { drag, ops, seen, device, fire, pass };
}

test('dragFilter: main button only, no ctrl, and only while enabled', () => {
  let on = true;
  const f = dragFilter(() => on);
  assert.equal(f({ button: 0, ctrlKey: false }), true);
  assert.equal(f({ button: 2, ctrlKey: false }), false);
  assert.equal(f({ button: 0, ctrlKey: true }), false);
  on = false;
  assert.equal(f({ button: 0, ctrlKey: false }), false);
});

test('dragging is on by default and setEnabled switches the d3 filter', () => {
  const { drag, pass } = setup();
  assert.equal(drag.enabled, true);
  assert.equal(pass({ button: 0 }), true);
  drag.setEnabled(false);
  assert.equal(pass({ button: 0 }), false);
  drag.setEnabled(true);
  assert.equal(pass({ button: 0 }), true);
});

test('option enabled: false starts with dragging off', () => {
  const { drag, pass } = setup({ enabled: false });
  assert.equal(drag.enabled, false);
  assert.equal(pass({ button: 0 }), false);
});

test('mousedown does not raise the device (the click would be lost)', () => {
  const { ops, fire } = setup();
  fire('start', 10, 20);
  assert.equal(ops.some(o => o[0] === 'raise'), false);
});

test('the first move raises the device once, then moves it and its position', () => {
  const { ops, seen, device, fire } = setup();
  fire('start', 10, 20);
  fire('drag', 15, 25);
  fire('drag', 40, 60);
  assert.equal(ops.filter(o => o[0] === 'raise').length, 1);
  assert.deepEqual([device.x, device.y, device.fx, device.fy], [40, 60, 40, 60]);
  assert.deepEqual(ops.at(-1), ['attr', 'r1', 'transform', 'translate(40, 60)']);
  fire('end', 40, 60);
  assert.deepEqual(seen.map(s => s[0]),
    ['device:dragstart', 'device:drag', 'device:drag', 'device:dragend']);
  assert.deepEqual([seen.at(-1)[1].x, seen.at(-1)[1].y], [40, 60]);
  assert.equal('_dragMoved' in device, false);
});

test('switched off during a gesture: later moves are ignored, dragend gives the last position', () => {
  const { drag, seen, device, fire } = setup();
  fire('start', 10, 20);
  fire('drag', 30, 30);
  drag.setEnabled(false);
  fire('drag', 90, 90);
  fire('end', 90, 90);
  assert.deepEqual([device.x, device.y, device.fx, device.fy], [30, 30, 30, 30]);
  assert.equal(seen.filter(s => s[0] === 'device:drag').length, 1);
  assert.deepEqual([seen.at(-1)[1].x, seen.at(-1)[1].y], [30, 30]);
});
