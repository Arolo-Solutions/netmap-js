// Verifier tests for N1 / N8: stacked highlights removed out of order, data changes,
// load(), hidden paths, hover state following the model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NetMap } from '../../src/core/NetMap.js';

const dev = (id, i) => ({ id, name: id, type: 'router', position: { x: i * 100, y: 0 } });
const link = (id, a, b) => ({ id, source: { device: a, interface: 'to-' + b }, target: { device: b, interface: 'to-' + a } });

const DATA = {
  devices: ['r1', 'r2', 'r3', 'r4'].map(dev),
  links: [link('l12', 'r1', 'r2'), link('l23', 'r2', 'r3'), link('l34', 'r3', 'r4')],
  paths: [
    { id: 'a', links: ['l12', 'l23'] },
    { id: 'b', links: ['l23', 'l34'] },
    { id: 'c', links: ['l23'] },
    { id: 'hid', links: ['l34'], hidden: true },
    { id: 'future', links: ['l12', 'l99'] },
  ],
};

function netmap() {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container });
  m.model.load(structuredClone(DATA));
  const events = [];
  m.on('path:highlight', ({ path }) => events.push(path.id));
  return { m, events };
}

test('three highlights on one link, removed in any order, give the right color back', () => {
  for (const order of [['b', 'c', 'a'], ['c', 'a', 'b'], ['a', 'b', 'c'], ['b', 'a', 'c']]) {
    const { m } = netmap();
    m.highlightPaths([{ id: 'a', color: 'red' }, { id: 'b', color: 'green' }, { id: 'c', color: 'blue' }]);
    const left = ['a', 'b', 'c'];
    const colors = { a: 'red', b: 'green', c: 'blue' };
    for (const id of order) {
      m.unhighlightPath(id);
      left.splice(left.indexOf(id), 1);
      const expected = left.length ? colors[left[left.length - 1]] : null;
      assert.equal(m.pathHighlights.linkColor('l23'), expected, `order ${order}, after removing ${id}`);
      assert.equal(m.pathHighlights.hasDevice('r2'), left.length > 0);
    }
    assert.deepEqual(m.getPathHighlights(), []);
  }
});

test('highlighting a path again with a new color moves it on top, listed once', () => {
  const { m, events } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }, { id: 'b', color: 'green' }]);
  m.highlightPaths([{ id: 'a', color: 'pink' }]);
  assert.deepEqual(m.getPathHighlights(), [{ id: 'b', color: 'green' }, { id: 'a', color: 'pink' }]);
  assert.equal(m.pathHighlights.linkColor('l23'), 'pink');
  m.unhighlightPath('a');
  assert.equal(m.pathHighlights.linkColor('l23'), 'green');
  assert.deepEqual(events, ['a', 'b', 'a']);
});

test('a hidden path can be highlighted: its links are colored', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'hid', color: 'red' }]);
  assert.equal(m.pathHighlights.linkColor('l34'), 'red');
});

test('a path with a link not on the map yet gets it when the link is added', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'future', color: 'red' }]);
  assert.equal(m.pathHighlights.hasLink('l12'), true);
  assert.equal(m.pathHighlights.hasLink('l99'), false);
  m.addLink(link('l99', 'r4', 'r1'));
  assert.equal(m.pathHighlights.linkColor('l99'), 'red');
  assert.equal(m.pathHighlights.hasDevice('r4'), true);
});

test('a removed device drops its links from every highlight, the paths stay listed', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }, { id: 'b', color: 'green' }]);
  m.removeDevice('r2');
  assert.equal(m.pathHighlights.hasLink('l12'), false);
  assert.equal(m.pathHighlights.hasLink('l23'), false);
  assert.equal(m.pathHighlights.linkColor('l34'), 'green');
  assert.equal(m.pathHighlights.hasDevice('r1'), false);
  assert.deepEqual(m.getPathHighlights().map(h => h.id), ['a', 'b']);
});

test('highlightLink on an unknown link does nothing; its link removed, the paths stay', () => {
  const { m } = netmap();
  m.highlightLink('ghost');
  assert.equal(m.pathHighlights.entries.size, 0);
  m.highlightPaths([{ id: 'a', color: 'red' }]);
  m.highlightLink('l12', { color: 'cyan' });
  m.removeLink('l12');
  assert.equal(m.pathHighlights.hasLink('l12'), false);
  assert.equal(m.pathHighlights.linkColor('l23'), 'red');
  assert.deepEqual(m.getPathHighlights(), [{ id: 'a', color: 'red' }]);
});

test('highlightPath before any data does nothing and emits nothing', () => {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container });
  const events = [];
  m.on('path:highlight', () => events.push(1));
  m.highlightPath('a');
  m.highlightPaths(['a', { id: 'b' }]);
  m.hoverPath('a');
  assert.deepEqual(m.getPathHighlights(), []);
  assert.deepEqual(m.getHoveredPaths(), []);
  assert.deepEqual(events, []);
});

test('a reload follows the new links of a path and drops gone paths from highlight and hover', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }, { id: 'c', color: 'blue' }]);
  m.hoverPath(['a', 'c']);
  const next = structuredClone(DATA);
  next.paths = [{ id: 'a', links: ['l34'] }];
  m.model.load(next);
  m.refreshPathHighlights();
  assert.deepEqual(m.getPathHighlights(), [{ id: 'a', color: 'red' }]);
  assert.equal(m.pathHighlights.hasLink('l12'), false);
  assert.equal(m.pathHighlights.linkColor('l34'), 'red');
  assert.equal(m.pathHighlights.hasDevice('r1'), false);
  assert.deepEqual(m.getHoveredPaths(), ['a']);
});

test('hoverPath and highlights are independent', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }]);
  m.hoverPath(new Set(['a', 'b']));
  m.clearPathHighlights();
  assert.deepEqual(m.getHoveredPaths().sort(), ['a', 'b']);
  m.highlightPaths([{ id: 'b', color: 'green' }]);
  m.clearHoverPath();
  assert.deepEqual(m.getPathHighlights(), [{ id: 'b', color: 'green' }]);
  m.hoverPath([]);
  assert.deepEqual(m.getHoveredPaths(), []);
});
