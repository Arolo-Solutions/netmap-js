import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CanvasEvents } from '../../src/interactions/CanvasEvents.js';
import { EventBus } from '../../src/core/EventBus.js';

// Minimal stand-in for a d3 selection of the SVG element.
function fakeSvg() {
  const node = { tagName: 'svg' };
  const listeners = {};
  return {
    node: () => node,
    on(name, fn) { listeners[name] = fn; return this; },
    fire(type, target, x, y) {
      const event = { type, target, clientX: x, clientY: y, defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; } };
      listeners[`${type}.netmap-canvas`]?.(event);
      return event;
    },
    listeners,
  };
}

const toGraph = ({ x, y }) => ({ x: x / 2, y: y / 2 });

function setup() {
  const svg = fakeSvg();
  const bus = new EventBus();
  const seen = [];
  new CanvasEvents(svg, bus, toGraph);
  return { svg, bus, seen };
}

test('click on the SVG itself emits canvas:click with the graph point', () => {
  const { svg, bus, seen } = setup();
  bus.on('canvas:click', (d) => seen.push(d));
  const event = svg.fire('click', svg.node(), 40, 60);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].point, { x: 20, y: 30 });
  assert.equal(seen[0].event, event);
});

test('click on a child element (device, link, group) is not a canvas click', () => {
  const { svg, bus, seen } = setup();
  bus.on('canvas:click', (d) => seen.push(d));
  svg.fire('click', { tagName: 'g' }, 40, 60);
  assert.equal(seen.length, 0);
});

test('contextmenu emits canvas:contextmenu and suppresses the native menu', () => {
  const { svg, bus, seen } = setup();
  bus.on('canvas:contextmenu', (d) => seen.push(d));
  const event = svg.fire('contextmenu', svg.node(), 10, 10);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].point, { x: 5, y: 5 });
  assert.equal(event.defaultPrevented, true);
});

test('native menu stays when nobody listens to canvas:contextmenu', () => {
  const { svg } = setup();
  const event = svg.fire('contextmenu', svg.node(), 10, 10);
  assert.equal(event.defaultPrevented, false);
});

test('a canvas click does not emit canvas:contextmenu and the reverse', () => {
  const { svg, bus } = setup();
  const names = [];
  bus.on('canvas:click', () => names.push('click'));
  bus.on('canvas:contextmenu', () => names.push('contextmenu'));
  svg.fire('click', svg.node(), 0, 0);
  svg.fire('contextmenu', svg.node(), 0, 0);
  assert.deepEqual(names, ['click', 'contextmenu']);
});

test('destroy removes both listeners', () => {
  const svg = fakeSvg();
  const ce = new CanvasEvents(svg, new EventBus(), toGraph);
  ce.destroy();
  assert.equal(svg.listeners['click.netmap-canvas'], null);
  assert.equal(svg.listeners['contextmenu.netmap-canvas'], null);
});
