import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NetworkModel } from '../../src/core/NetworkModel.js';

function model() {
  const m = new NetworkModel();
  m.load({
    devices: [
      { id: 'r1', name: 'R1', type: 'router', position: { x: 0, y: 0 } },
      { id: 'r2', name: 'R2', type: 'router', position: { x: 300, y: 0 } },
      { id: 'sw1', name: 'SW1', type: 'switch', position: { x: 150, y: 200 } },
    ],
    links: [
      { id: 'l1', source: { device: 'r1', interface: 'e1' }, target: { device: 'r2', interface: 'e1' } },
      { id: 'l2', source: { device: 'r2', interface: 'e2' }, target: { device: 'sw1', interface: 'e1' } },
      { id: 'l3', source: { device: 'r1', interface: 'e2' }, target: { device: 'sw1', interface: 'e2' } },
    ],
    paths: [{ id: 'p1', links: ['l1', 'l2'] }],
    groups: [{ id: 'g1', name: 'Core', devices: ['r1', 'r2'] }],
  });
  return m;
}

test('addDevice stores the device with its position as x, y', () => {
  const m = model();
  const d = m.addDevice({ id: 'r3', name: 'R3', type: 'router', position: { x: 10, y: 20 } });
  assert.equal(m.getDevice('r3'), d);
  assert.equal(d.x, 10);
  assert.equal(d.y, 20);
  assert.equal(m.devices.size, 4);
  assert.deepEqual(m.export().devices.find(x => x.id === 'r3').position, { x: 10, y: 20 });
});

test('addDevice does not keep a reference to the caller object', () => {
  const m = model();
  const input = { id: 'r3', name: 'R3', type: 'router', position: { x: 1, y: 2 } };
  m.addDevice(input);
  input.name = 'changed';
  assert.equal(m.getDevice('r3').name, 'R3');
});

test('addDevice rejects missing fields and a duplicate id, and changes nothing', () => {
  const m = model();
  assert.throws(() => m.addDevice({ id: 'x', type: 'router' }), /Invalid device:\ndevice: missing 'name'/);
  assert.throws(() => m.addDevice(null), /device must be an object/);
  assert.throws(() => m.addDevice({ id: 'r1', name: 'dup', type: 'router' }), /Device already exists: r1/);
  assert.equal(m.devices.size, 3);
  assert.equal(m.getDevice('r1').name, 'R1');
});

test('addLink links two existing devices and resolves them', () => {
  const m = model();
  const l = m.addLink({ id: 'l4', source: { device: 'r2', interface: 'e3' }, target: { device: 'sw1', interface: 'e3' } });
  assert.equal(m.getLink('l4'), l);
  assert.equal(l.sourceDevice, m.getDevice('r2'));
  assert.equal(l.targetDevice, m.getDevice('sw1'));
  const exported = m.export().links.find(x => x.id === 'l4');
  assert.equal(exported.sourceDevice, undefined);
  assert.equal(exported.source.interface, 'e3');
});

test('addLink computes utilization percentages like load()', () => {
  const m = model();
  const l = m.addLink({ id: 'l4', source: { device: 'r1' }, target: { device: 'r2' }, capacity: 1000, utilization: { in: 250, out: 500 } });
  assert.equal(l.utilization.in_pct, 25);
  assert.equal(l.utilization.out_pct, 50);
});

test('addLink rejects an unknown device, a bad type and a duplicate id', () => {
  const m = model();
  assert.throws(() => m.addLink({ id: 'l4', source: { device: 'r1' }, target: { device: 'nope' } }),
    /Invalid link:\nlink: target device 'nope' not found/);
  assert.throws(() => m.addLink({ id: 'l4', source: { device: 'r1' }, target: { device: 'r2' }, type: 'bogus' }),
    /invalid type 'bogus'/);
  assert.throws(() => m.addLink({ id: 'l1', source: { device: 'r1' }, target: { device: 'r2' } }), /Link already exists: l1/);
  assert.throws(() => m.addLink(undefined), /link must be an object/);
  assert.equal(m.links.size, 3);
});

test('removeLink removes the link and takes it out of its paths', () => {
  const m = model();
  const removed = m.removeLink('l1');
  assert.equal(removed.id, 'l1');
  assert.equal(m.getLink('l1'), undefined);
  assert.deepEqual(m.getPath('p1').links, ['l2']);
  assert.deepEqual(m.getPathLinks('p1').map(l => l.id), ['l2']);
  assert.throws(() => m.removeLink('l1'), /Link not found: l1/);
});

test('removeDevice removes the device, its links, and takes it out of its group', () => {
  const m = model();
  const { device, links } = m.removeDevice('r1');
  assert.equal(device.id, 'r1');
  assert.deepEqual(links.map(l => l.id).sort(), ['l1', 'l3']);
  assert.equal(m.getDevice('r1'), undefined);
  assert.deepEqual(Array.from(m.links.keys()), ['l2']);
  assert.deepEqual(m.getGroup('g1').devices, ['r2']);
  assert.deepEqual(m.getGroup('g1').resolvedDevices.map(d => d.id), ['r2']);
  assert.deepEqual(m.getPath('p1').links, ['l2']);
  assert.equal(m.getGroupForDevice('r1'), null);
  assert.throws(() => m.removeDevice('r1'), /Device not found: r1/);
});

test('removeDevice does not modify the data given to load()', () => {
  const data = {
    devices: [{ id: 'a', name: 'A', type: 'router' }, { id: 'b', name: 'B', type: 'router' }],
    links: [{ id: 'l', source: { device: 'a' }, target: { device: 'b' } }],
    paths: [{ id: 'p', links: ['l'] }],
    groups: [{ id: 'g', devices: ['a', 'b'] }],
  };
  const m = new NetworkModel();
  m.load(data);
  m.removeDevice('a');
  assert.deepEqual(data.groups[0].devices, ['a', 'b']);
  assert.deepEqual(data.paths[0].links, ['l']);
});

test('a removed then re-added device and link behave like new ones', () => {
  const m = model();
  m.removeDevice('sw1');
  m.addDevice({ id: 'sw1', name: 'SW1b', type: 'switch', position: { x: 5, y: 6 } });
  m.addLink({ id: 'l2', source: { device: 'r2' }, target: { device: 'sw1' } });
  assert.equal(m.getLink('l2').targetDevice.name, 'SW1b');
  assert.deepEqual(m.export().devices.map(d => d.id), ['r1', 'r2', 'sw1']);
});

test('updateDevice renames, moves with position, and refuses an id change', () => {
  const m = model();
  const { oldValues } = m.updateDevice('r1', { name: 'Edge-1' });
  assert.equal(oldValues.name, 'R1');
  assert.equal(m.getDevice('r1').name, 'Edge-1');

  m.getDevice('r2').fx = 300;
  m.getDevice('r2').fy = 0;
  m.updateDevice('r2', { position: { x: 40, y: 50 } });
  const r2 = m.getDevice('r2');
  assert.deepEqual([r2.x, r2.y, r2.fx, r2.fy], [40, 50, 40, 50]);
  assert.deepEqual(m.export().devices.find(d => d.id === 'r2').position, { x: 40, y: 50 });

  assert.throws(() => m.updateDevice('r1', { id: 'other' }), /Device id cannot change: r1/);
  assert.doesNotThrow(() => m.updateDevice('r1', { id: 'r1' }));
});
