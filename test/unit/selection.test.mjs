import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Selection } from '../../src/core/Selection.js';
import { NetMap } from '../../src/core/NetMap.js';

const DATA = {
  devices: [
    { id: 'r1', name: 'R1', type: 'router', position: { x: 0, y: 0 } },
    { id: 'r2', name: 'R2', type: 'router', position: { x: 300, y: 0 } },
    { id: 'sw1', name: 'SW1', type: 'switch', position: { x: 150, y: 200 } },
  ],
  links: [
    { id: 'l1', source: { device: 'r1', interface: 'e1' }, target: { device: 'r2', interface: 'e1' } },
    { id: 'l2', source: { device: 'r2', interface: 'e2' }, target: { device: 'sw1', interface: 'e1' } },
  ],
};

// NetMap without a view: a container stand-in (no DOM) and the model loaded directly,
// so select / clearSelection / removeDevice run their state and event logic only.
function netmap() {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container });
  m.model.load(structuredClone(DATA));
  const events = [];
  m.on('selection:change', (s) => events.push(s));
  return { m, events };
}

const exists = (devices, links) => ({ device: (id) => devices.includes(id), link: (id) => links.includes(id) });

test('Selection starts empty', () => {
  const s = new Selection();
  assert.deepEqual(s.toJSON(), { devices: [], links: [] });
  assert.equal(s.isEmpty(), true);
  assert.equal(s.color, null);
});

test('set replaces the selection, keeps the order and the color', () => {
  const s = new Selection();
  assert.equal(s.set({ devices: ['r2', 'r1'], links: ['l1'] }, { color: '#f00' }), true);
  assert.deepEqual(s.toJSON(), { devices: ['r2', 'r1'], links: ['l1'] });
  assert.equal(s.color, '#f00');
  assert.equal(s.hasDevice('r1') && s.hasLink('l1') && !s.hasDevice('l1'), true);
  assert.equal(s.set({ links: ['l2'] }), true);
  assert.deepEqual(s.toJSON(), { devices: [], links: ['l2'] });
  assert.equal(s.color, null);
});

test('set reports no change for the same ids and color, a change for a new color', () => {
  const s = new Selection();
  s.set({ devices: ['r1', 'r2'] }, { color: 'red' });
  assert.equal(s.set({ devices: ['r2', 'r1'] }, { color: 'red' }), false);
  assert.equal(s.set({ devices: ['r2', 'r1'] }, { color: 'blue' }), true);
  assert.equal(s.set({ devices: ['r2', 'r1'] }), true);
});

test('set accepts one id as a string, a Set, or nothing', () => {
  const s = new Selection();
  s.set({ devices: 'r1', links: new Set(['l1', 'l2']) });
  assert.deepEqual(s.toJSON(), { devices: ['r1'], links: ['l1', 'l2'] });
  s.set();
  assert.equal(s.isEmpty(), true);
});

test('set ignores ids the exists check rejects, and duplicates', () => {
  const s = new Selection();
  s.set({ devices: ['r1', 'nope', 'r1'], links: ['l9', 'l1'] }, {}, exists(['r1'], ['l1']));
  assert.deepEqual(s.toJSON(), { devices: ['r1'], links: ['l1'] });
});

test('clear empties and reports whether something was selected', () => {
  const s = new Selection();
  assert.equal(s.clear(), false);
  s.set({ links: ['l1'] }, { color: 'red' });
  assert.equal(s.clear(), true);
  assert.equal(s.isEmpty(), true);
  assert.equal(s.color, null);
});

test('prune drops ids no longer on the map', () => {
  const s = new Selection();
  s.set({ devices: ['r1', 'r2'], links: ['l1', 'l2'] }, { color: 'red' });
  assert.equal(s.prune(exists(['r1', 'r2'], ['l1', 'l2'])), false);
  assert.equal(s.prune(exists(['r1'], ['l2'])), true);
  assert.deepEqual(s.toJSON(), { devices: ['r1'], links: ['l2'] });
  assert.equal(s.color, 'red');
});

test('NetMap.select stores the selection and emits selection:change once', () => {
  const { m, events } = netmap();
  m.select({ devices: ['r1'], links: ['l1'] }, { color: '#0a0' });
  assert.deepEqual(m.getSelection(), { devices: ['r1'], links: ['l1'] });
  assert.equal(m.selection.color, '#0a0');
  assert.deepEqual(events, [{ devices: ['r1'], links: ['l1'] }]);
  m.select({ links: ['l1'], devices: ['r1'] }, { color: '#0a0' });
  assert.equal(events.length, 1, 'same selection: no event');
});

test('NetMap.select ignores unknown ids', () => {
  const { m } = netmap();
  m.select({ devices: ['r1', 'ghost'], links: ['l404'] });
  assert.deepEqual(m.getSelection(), { devices: ['r1'], links: [] });
});

test('getSelection returns a copy', () => {
  const { m } = netmap();
  m.select({ devices: ['r1'] });
  m.getSelection().devices.push('r2');
  assert.deepEqual(m.getSelection(), { devices: ['r1'], links: [] });
});

test('NetMap.clearSelection empties and emits only when something was selected', () => {
  const { m, events } = netmap();
  m.clearSelection();
  assert.equal(events.length, 0);
  m.select({ devices: ['r2'] });
  m.clearSelection();
  assert.deepEqual(m.getSelection(), { devices: [], links: [] });
  assert.deepEqual(events.at(-1), { devices: [], links: [] });
  assert.equal(events.length, 2);
});

test('removeDevice drops the device and its links from the selection, after data:remove', () => {
  const { m, events } = netmap();
  const order = [];
  m.on('data:remove', () => order.push('data:remove'));
  m.on('selection:change', () => order.push('selection:change'));
  m.select({ devices: ['r2', 'sw1'], links: ['l1', 'l2'] });
  order.splice(0);
  m.removeDevice('r2');
  assert.deepEqual(m.getSelection(), { devices: ['sw1'], links: [] });
  assert.deepEqual(order, ['data:remove', 'selection:change']);
  assert.deepEqual(events.at(-1), { devices: ['sw1'], links: [] });
});

test('removeLink drops the link from the selection; removing an unselected one emits nothing', () => {
  const { m, events } = netmap();
  m.select({ links: ['l1'] });
  m.removeLink('l2');
  assert.equal(events.length, 1);
  m.removeLink('l1');
  assert.deepEqual(m.getSelection(), { devices: [], links: [] });
  assert.equal(events.length, 2);
});
