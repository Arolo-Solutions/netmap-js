import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PathHighlights } from '../../src/core/PathHighlights.js';
import { NetMap } from '../../src/core/NetMap.js';

const DATA = {
  devices: ['r1', 'r2', 'r3'].map((id, i) => ({ id, name: id, type: 'router', position: { x: i * 100, y: 0 } })),
  links: [
    { id: 'l12', source: { device: 'r1', interface: 'e1' }, target: { device: 'r2', interface: 'e1' } },
    { id: 'l23', source: { device: 'r2', interface: 'e2' }, target: { device: 'r3', interface: 'e1' } },
  ],
  paths: [{ id: 'a', links: ['l12'] }, { id: 'b', links: ['l23'] }, { id: 'c', links: ['l12', 'l23'] }],
};

function netmap() {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container });
  m.model.load(structuredClone(DATA));
  const events = [];
  for (const e of ['path:hover', 'path:hoverout', 'path:highlight']) m.on(e, () => events.push(e));
  return { m, events };
}

test('PathHighlights.hover replaces the hovered set and reports changes', () => {
  const h = new PathHighlights();
  assert.equal(h.hover(['a']), true);
  assert.equal(h.hover(['a']), false);
  assert.equal(h.hover(['b', 'c']), true);
  assert.equal(h.isHovered('a'), false);
  assert.equal(h.isHovered('c'), true);
  assert.equal(h.clearHover(), true);
  assert.equal(h.clearHover(), false);
});

test('hoverPath hovers one path, then another one replaces it', () => {
  const { m } = netmap();
  m.hoverPath('a');
  assert.deepEqual(m.getHoveredPaths(), ['a']);
  m.hoverPath('b');
  assert.deepEqual(m.getHoveredPaths(), ['b']);
});

test('hoverPath takes several ids (ECMP branches of one segment)', () => {
  const { m } = netmap();
  m.hoverPath(['a', 'c']);
  assert.deepEqual(m.getHoveredPaths(), ['a', 'c']);
});

test('clearHoverPath ends the hover; unknown ids are ignored', () => {
  const { m } = netmap();
  m.hoverPath(['ghost', 'b']);
  assert.deepEqual(m.getHoveredPaths(), ['b']);
  m.clearHoverPath();
  assert.deepEqual(m.getHoveredPaths(), []);
  m.hoverPath('ghost');
  assert.deepEqual(m.getHoveredPaths(), []);
});

test('hoverPath emits no event and leaves the highlights alone', () => {
  const { m, events } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }]);
  events.splice(0);
  m.hoverPath('a');
  m.clearHoverPath();
  assert.deepEqual(events, []);
  assert.deepEqual(m.getPathHighlights(), [{ id: 'a', color: 'red' }]);
});

test('a path gone after a reload leaves the hover', () => {
  const { m } = netmap();
  m.hoverPath(['a', 'b']);
  m.model.load({ ...structuredClone(DATA), paths: [DATA.paths[1]] });
  m.refreshPathHighlights();
  assert.deepEqual(m.getHoveredPaths(), ['b']);
});
