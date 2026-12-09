import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NetworkModel } from '../../src/core/NetworkModel.js';
import { statusColor } from '../../src/utils/status.js';

function model() {
  const m = new NetworkModel();
  m.load({
    devices: [
      { id: 'r1', name: 'R1', type: 'router', position: { x: 0, y: 0 } },
      { id: 'r2', name: 'R2', type: 'router', position: { x: 300, y: 0 } },
      { id: 'sw1', name: 'SW1', type: 'switch', position: { x: 150, y: 200 } },
    ],
    groups: [
      { id: 'g1', name: 'Core', devices: ['r1', 'r2'], collapsible: true, collapsed: true, status: 'booting' },
      { id: 'g2', name: 'Access', devices: ['sw1'], collapsible: true },
    ],
  });
  return m;
}

test('a group keeps the status given in the data, absent means none', () => {
  const m = model();
  assert.equal(m.getGroup('g1').status, 'booting');
  assert.equal(m.getGroup('g2').status, undefined);
  assert.equal(m.export().groups.find(g => g.id === 'g1').status, 'booting');
});

test('updateGroup changes the status and returns the old and new values', () => {
  const m = model();
  const result = m.updateGroup('g1', { status: 'up' });
  assert.equal(result.group, m.getGroup('g1'));
  assert.deepEqual(result.oldValues, { status: 'booting' });
  assert.deepEqual(result.newValues, { status: 'up' });
  assert.equal(m.getGroup('g1').status, 'up');
  assert.equal(m.export().groups.find(g => g.id === 'g1').status, 'up');
});

test('updateGroup with a null status clears it', () => {
  const m = model();
  m.updateGroup('g1', { status: null });
  assert.equal(m.getGroup('g1').status, null);
});

test('updateGroup does not touch the collapsed state', () => {
  const m = model();
  m.updateGroup('g1', { status: 'down' });
  assert.equal(m.isGroupCollapsed('g1'), true);
  m.updateGroup('g2', { status: 'down' });
  assert.equal(m.isGroupCollapsed('g2'), false);
});

test('updateGroup resolves a new devices list', () => {
  const m = model();
  m.updateGroup('g2', { devices: ['sw1', 'r2', 'nope'] });
  assert.deepEqual(m.getGroup('g2').resolvedDevices.map(d => d.id), ['sw1', 'r2']);
});

test('updateGroup rejects an unknown group and an id change', () => {
  const m = model();
  assert.throws(() => m.updateGroup('nope', { status: 'up' }), /Group not found: nope/);
  assert.throws(() => m.updateGroup('g1', { id: 'g9' }), /Group id cannot change: g1/);
  assert.equal(m.getGroup('g1').status, 'booting');
});

test('statusColor is the device status color, custom statuses included', () => {
  assert.equal(statusColor('up'), 'var(--netmap-status-up, var(--netmap-status-default, #808080))');
  assert.equal(statusColor('booting'), 'var(--netmap-status-booting, var(--netmap-status-default, #808080))');
  assert.equal(statusColor(null), null);
  assert.equal(statusColor(undefined), null);
  assert.equal(statusColor(''), null);
});
