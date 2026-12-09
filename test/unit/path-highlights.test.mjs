import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PathHighlights, LINK_HIGHLIGHT, highlightEntry } from '../../src/core/PathHighlights.js';
import { NetMap } from '../../src/core/NetMap.js';

// r1 - r2 - r3 square with r4: two equal branches r1-r2-r3 and r1-r4-r3.
const DATA = {
  devices: ['r1', 'r2', 'r3', 'r4'].map((id, i) => ({ id, name: id, type: 'router', position: { x: i * 100, y: 0 } })),
  links: [
    { id: 'l12', source: { device: 'r1', interface: 'e1' }, target: { device: 'r2', interface: 'e1' } },
    { id: 'l23', source: { device: 'r2', interface: 'e2' }, target: { device: 'r3', interface: 'e1' } },
    { id: 'l14', source: { device: 'r1', interface: 'e2' }, target: { device: 'r4', interface: 'e1' } },
    { id: 'l43', source: { device: 'r4', interface: 'e2' }, target: { device: 'r3', interface: 'e2' } },
  ],
  paths: [
    { id: 'a', links: ['l12', 'l23'] },
    { id: 'b', links: ['l14', 'l43'] },
    { id: 'c', links: ['l12'] },
    { id: 'rev', links: ['-l23', '-l12'] },
  ],
};

// NetMap without a view (no DOM): the model loaded directly, state and events only.
function netmap() {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container });
  m.model.load(structuredClone(DATA));
  const events = [];
  m.on('path:highlight', ({ path }) => events.push(path.id));
  return { m, events };
}

test('highlightEntry reads an id string or {id, color}', () => {
  assert.deepEqual(highlightEntry('a'), { id: 'a', color: null });
  assert.deepEqual(highlightEntry({ id: 'a', color: 'red' }), { id: 'a', color: 'red' });
  assert.equal(highlightEntry({ color: 'red' }), null);
  assert.equal(highlightEntry(null), null);
});

test('PathHighlights: the last highlight is on top for a shared link', () => {
  const h = new PathHighlights();
  h.set('a', { color: 'red', links: ['l12', 'l23'], devices: ['r1', 'r2', 'r3'] });
  h.set('c', { color: 'blue', links: ['l12'], devices: ['r1', 'r2'] });
  assert.equal(h.linkColor('l12'), 'blue');
  assert.equal(h.linkColor('l23'), 'red');
  assert.equal(h.linkColor('l14'), null);
  h.set('a', { color: 'red', links: ['l12', 'l23'] });
  assert.equal(h.linkColor('l12'), 'red', 'highlighting again puts it on top');
  assert.deepEqual(h.toJSON(), [{ id: 'c', color: 'blue' }, { id: 'a', color: 'red' }]);
});

test('PathHighlights: delete and clear report a change', () => {
  const h = new PathHighlights();
  assert.equal(h.clear(), false);
  h.set('a', { links: ['l12'] });
  assert.equal(h.linkColor('l12'), '#ff6600', 'default color');
  assert.equal(h.delete('x'), false);
  assert.equal(h.delete('a'), true);
  assert.equal(h.hasLink('l12'), false);
});

test('highlightPaths highlights several paths, each in its own color', () => {
  const { m, events } = netmap();
  m.highlightPaths([{ id: 'a', color: '#e53' }, { id: 'b', color: '#3a5' }]);
  assert.deepEqual(m.getPathHighlights(), [{ id: 'a', color: '#e53' }, { id: 'b', color: '#3a5' }]);
  assert.equal(m.pathHighlights.linkColor('l23'), '#e53');
  assert.equal(m.pathHighlights.linkColor('l43'), '#3a5');
  assert.equal(m.pathHighlights.hasDevice('r4'), true);
  assert.deepEqual(events, ['a', 'b']);
});

test('highlightPaths adds without touching the other highlights', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }]);
  m.highlightPaths([{ id: 'b', color: 'green' }]);
  m.highlightPaths({ id: 'c', color: 'blue' });
  assert.deepEqual(m.getPathHighlights().map(h => h.id), ['a', 'b', 'c']);
  assert.equal(m.pathHighlights.linkColor('l12'), 'blue');
  assert.equal(m.pathHighlights.linkColor('l23'), 'red');
});

test('unhighlightPath removes one, the others keep their links and colors', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }, { id: 'b', color: 'green' }, { id: 'c', color: 'blue' }]);
  m.unhighlightPath('c');
  assert.equal(m.pathHighlights.linkColor('l12'), 'red', 'the shared link falls back to path a');
  m.unhighlightPath('a');
  assert.deepEqual(m.getPathHighlights(), [{ id: 'b', color: 'green' }]);
  assert.equal(m.pathHighlights.hasLink('l12'), false);
  assert.equal(m.pathHighlights.hasDevice('r2'), false);
  assert.equal(m.pathHighlights.hasDevice('r1'), true, 'r1 is still on path b');
  m.unhighlightPath('nope');
  assert.equal(m.getPathHighlights().length, 1);
});

test('highlightPath stays compatible: one highlight, replacing the others', () => {
  const { m, events } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }, { id: 'b', color: 'green' }]);
  m.highlightPath('c');
  assert.deepEqual(m.getPathHighlights(), [{ id: 'c', color: '#ff6600' }]);
  m.highlightPath('ghost');
  assert.deepEqual(m.getPathHighlights(), [{ id: 'c', color: '#ff6600' }], 'unknown id: nothing changes');
  assert.deepEqual(events.slice(-1), ['c']);
  m.clearPathHighlights();
  assert.deepEqual(m.getPathHighlights(), []);
});

test('unknown ids and malformed entries are ignored', () => {
  const { m, events } = netmap();
  m.highlightPaths([{ id: 'ghost' }, null, { color: 'red' }, 'a']);
  assert.deepEqual(m.getPathHighlights(), [{ id: 'a', color: '#ff6600' }]);
  assert.deepEqual(events, ['a']);
});

test('reversed links (-id) are highlighted too', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'rev', color: 'red' }]);
  assert.equal(m.pathHighlights.linkColor('l12'), 'red');
  assert.equal(m.pathHighlights.linkColor('l23'), 'red');
});

test('highlightLink sits on top of the paths and is cleared on its own', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }]);
  m.highlightLink('l12', { color: 'cyan' });
  assert.equal(m.pathHighlights.linkColor('l12'), 'cyan');
  assert.equal(m.pathHighlights.has(LINK_HIGHLIGHT), true);
  assert.deepEqual(m.getPathHighlights(), [{ id: 'a', color: 'red' }], 'not listed as a path');
  m.clearLinkHighlights();
  assert.equal(m.pathHighlights.linkColor('l12'), 'red');
  m.highlightLink('l12');
  m.clearPathHighlights();
  assert.equal(m.pathHighlights.hasLink('l12'), false, 'clearPathHighlights clears everything');
});

test('highlights follow removed links and a reload', () => {
  const { m } = netmap();
  m.highlightPaths([{ id: 'a', color: 'red' }, { id: 'b', color: 'green' }]);
  m.highlightLink('l43');
  m.removeLink('l23');
  assert.equal(m.pathHighlights.hasLink('l23'), false);
  assert.equal(m.pathHighlights.hasDevice('r3'), true, 'r3 is still on path b');
  m.removeDevice('r4');
  assert.equal(m.pathHighlights.hasDevice('r3'), false);
  assert.equal(m.pathHighlights.hasLink('l43'), false);
  m.model.load({ devices: DATA.devices, links: DATA.links, paths: [DATA.paths[1]] });
  m.refreshPathHighlights();
  assert.deepEqual(m.getPathHighlights(), [{ id: 'b', color: 'green' }], 'path a is gone');
  assert.equal(m.pathHighlights.hasLink('l14'), true, 'path b is on the map again');
});
