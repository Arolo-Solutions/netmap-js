import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NetworkModel } from '../../src/core/NetworkModel.js';
import { NetMap } from '../../src/core/NetMap.js';
import { validateTopology } from '../../src/core/validators.js';
import { normalizeStateEntry, stateTooltipRows, stateErrors, ELEMENT_STATES } from '../../src/utils/elementState.js';

function model() {
  const m = new NetworkModel();
  m.load({
    devices: [
      { id: 'r1', name: 'R1', type: 'router', status: 'up' },
      { id: 'r2', name: 'R2', type: 'router', state: 'pruned', stateReason: 'not in algo 128' },
      { id: 'r3', name: 'R3', type: 'router' },
    ],
    links: [
      { id: 'l1', source: { device: 'r1' }, target: { device: 'r2' }, state: 'excluded' },
      { id: 'l2', source: { device: 'r2' }, target: { device: 'r3' } },
    ],
  });
  return m;
}

test('the two states are pruned and excluded', () => {
  assert.deepEqual(ELEMENT_STATES, ['pruned', 'excluded']);
});

test('load keeps state and stateReason on devices and links', () => {
  const m = model();
  assert.equal(m.getDevice('r2').state, 'pruned');
  assert.equal(m.getDevice('r2').stateReason, 'not in algo 128');
  assert.equal(m.getLink('l1').state, 'excluded');
  assert.deepEqual(m.getStates(), {
    devices: { r2: { state: 'pruned', reason: 'not in algo 128' } },
    links: { l1: { state: 'excluded', reason: null } },
  });
});

test('load rejects an unknown state or a non-string reason', () => {
  const errors = validateTopology({
    devices: [
      { id: 'a', name: 'A', type: 'router', state: 'down' },
      { id: 'b', name: 'B', type: 'router', stateReason: 3 },
    ],
    links: [{ id: 'l', source: { device: 'a' }, target: { device: 'b' }, state: true }],
  });
  assert.equal(errors.length, 3);
  assert.match(errors[0], /devices\[0\]: invalid state 'down'/);
  assert.match(errors[1], /devices\[1\]: stateReason must be a string/);
  assert.match(errors[2], /links\[0\]: invalid state 'true'/);
  assert.deepEqual(stateErrors({ state: null, stateReason: null }, 'x'), []);
});

test('state is independent from status', () => {
  const m = model();
  m.updateDevice('r1', { state: 'excluded' });
  assert.equal(m.getDevice('r1').status, 'up');
  m.updateDevice('r1', { status: 'down' });
  assert.equal(m.getDevice('r1').state, 'excluded');
});

test('updateDevice and updateLink set and clear a state, and reject a bad one', () => {
  const m = model();
  m.updateLink('l2', { state: 'pruned', stateReason: 'no TE metric' });
  assert.deepEqual(m.getStates().links.l2, { state: 'pruned', reason: 'no TE metric' });
  m.updateLink('l2', { state: null, stateReason: null });
  assert.equal(m.getStates().links.l2, undefined);
  assert.throws(() => m.updateDevice('r1', { state: 'gone' }), /Invalid device:\ndevice r1: invalid state 'gone'/);
  assert.throws(() => m.updateLink('l1', { stateReason: {} }), /Invalid link:\nlink l1: stateReason must be a string/);
  assert.equal(m.getDevice('r1').state, undefined);
  assert.equal(m.getLink('l1').state, 'excluded');
});

test('setStates replaces every state by default', () => {
  const m = model();
  const changed = m.setStates({ devices: { r3: 'excluded' }, links: { l2: { state: 'pruned', reason: 'exclude-any bit 2' } } });
  assert.equal(changed, true);
  assert.deepEqual(m.getStates(), {
    devices: { r3: { state: 'excluded', reason: null } },
    links: { l2: { state: 'pruned', reason: 'exclude-any bit 2' } },
  });
  assert.equal('state' in m.getDevice('r2'), false);
  assert.equal('stateReason' in m.getDevice('r2'), false);
});

test('setStates with merge keeps the states not listed; null clears one', () => {
  const m = model();
  m.setStates({ devices: { r1: 'pruned', r2: null } }, { merge: true });
  assert.deepEqual(m.getStates(), {
    devices: { r1: { state: 'pruned', reason: null } },
    links: { l1: { state: 'excluded', reason: null } },
  });
});

test('setStates reports no change when nothing changed', () => {
  const m = model();
  const same = { devices: { r2: { state: 'pruned', reason: 'not in algo 128' } }, links: { l1: 'excluded' } };
  assert.equal(m.setStates(same), false);
  assert.equal(m.setStates({ devices: { r2: { state: 'pruned', reason: 'other' } } }, { merge: true }), true);
  assert.equal(m.setStates({}), true);
  assert.equal(m.setStates({}), false);
});

test('setStates ignores unknown ids', () => {
  const m = model();
  assert.equal(m.setStates({ devices: { nope: 'pruned' }, links: { nope: 'excluded' } }, { merge: true }), false);
  assert.equal(m.getDevice('nope'), undefined);
});

test('setStates checks everything first and changes nothing on an invalid entry', () => {
  const m = model();
  assert.throws(() => m.setStates({ devices: { r1: 'pruned' }, links: { l2: 'bad' } }), TypeError);
  assert.throws(() => m.setStates({ devices: { r1: { state: 'pruned', reason: 5 } } }), /stateReason must be a string/);
  assert.throws(() => m.setStates({ devices: { r1: 42 } }), /expected a state name, null or \{state, reason\}/);
  assert.throws(() => m.setStates({ devices: ['r1'] }), /devices must be an object/);
  assert.equal(m.getDevice('r1').state, undefined);
  assert.equal(m.getDevice('r2').state, 'pruned');
});

test('normalizeStateEntry drops the reason of a cleared state', () => {
  assert.deepEqual(normalizeStateEntry({ state: null, reason: 'x' }, 'w'), { state: null, reason: null });
  assert.deepEqual(normalizeStateEntry('pruned', 'w'), { state: 'pruned', reason: null });
  assert.deepEqual(normalizeStateEntry(undefined, 'w'), { state: null, reason: null });
});

test('exportJSON keeps the states', () => {
  const m = model();
  const exported = m.export();
  assert.equal(exported.devices.find(d => d.id === 'r2').stateReason, 'not in algo 128');
  assert.equal(exported.links.find(l => l.id === 'l1').state, 'excluded');
});

test('stateTooltipRows: a divider then the state with its reason', () => {
  assert.deepEqual(stateTooltipRows({ state: 'pruned', stateReason: 'no TE metric' }), [
    { divider: true },
    { key: 'Pruned', value: 'no TE metric', state: 'pruned' },
  ]);
  assert.deepEqual(stateTooltipRows({ state: 'excluded' }), [
    { divider: true },
    { key: 'Excluded', value: '', state: 'excluded' },
  ]);
  assert.deepEqual(stateTooltipRows({ status: 'down' }), []);
});

// NetMap without a view (container stand-in, model loaded directly): API and events only.
function netmap() {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container });
  m.model.load({
    devices: [{ id: 'a', name: 'A', type: 'router' }, { id: 'b', name: 'B', type: 'router' }],
    links: [{ id: 'l', source: { device: 'a' }, target: { device: 'b' } }],
  });
  const events = [];
  m.on('state:change', (s) => events.push(s));
  return { m, events };
}

test('NetMap.setStates emits state:change with the states, only on a change', () => {
  const { m, events } = netmap();
  assert.equal(m.setStates({ links: { l: { state: 'pruned', reason: 'no TE metric' } } }), m);
  assert.deepEqual(events, [{ devices: {}, links: { l: { state: 'pruned', reason: 'no TE metric' } } }]);
  m.setStates({ links: { l: { state: 'pruned', reason: 'no TE metric' } } });
  assert.equal(events.length, 1);
  m.setStates({ devices: { a: 'excluded' } }, { merge: true });
  assert.deepEqual(m.getStates().devices, { a: { state: 'excluded', reason: null } });
  assert.equal(m.getStates().links.l.state, 'pruned');
  assert.equal(events.length, 2);
});

test('NetMap.clearStates removes every state, and emits only when one was set', () => {
  const { m, events } = netmap();
  m.clearStates();
  assert.equal(events.length, 0);
  m.setStates({ devices: { b: 'pruned' } });
  m.clearStates();
  assert.deepEqual(m.getStates(), { devices: {}, links: {} });
  assert.equal(events.length, 2);
});

test('NetMap.setStates with an invalid entry throws and emits nothing', () => {
  const { m, events } = netmap();
  assert.throws(() => m.setStates({ devices: { a: 'pruned', b: 'gone' } }), TypeError);
  assert.deepEqual(m.getStates(), { devices: {}, links: {} });
  assert.equal(events.length, 0);
});

test('NetMap.getStates returns a copy', () => {
  const { m } = netmap();
  m.setStates({ devices: { a: 'pruned' } });
  m.getStates().devices.a.state = 'excluded';
  assert.equal(m.model.getDevice('a').state, 'pruned');
});
