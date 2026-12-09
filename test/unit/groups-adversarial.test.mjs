// Adversarial tests of devices in several groups and nested groups (N5 + N9):
// three levels, a device in three groups across two domains, parent cycles that do
// not involve the first group, collapsed states from the data, export round trip,
// a failed load keeping the previous model, and the label position of flat groups.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NetworkModel } from '../../src/core/NetworkModel.js';
import { validateGroups } from '../../src/core/validators.js';
import { placeGroupLabels, GROUP_PADDING, GROUP_NEST_MARGIN } from '../../src/utils/groupLayout.js';

const dev = (id, x = 0, y = 0) => ({ id, name: id, type: 'router', position: { x, y } });
const ids = (list) => list.map(x => x.id).sort();

// world > domA > {areaA1, l2A}, world > domB > area0B. x is in areaA1, l2A and area0B
// (an L1/L2 router of domain A that is also a border node of domain B). g is listed
// by world itself. p is listed by domA itself and by its child l2A.
function threeLevels(extra = {}) {
  const m = new NetworkModel();
  m.load({
    devices: ['x', 'a1', 'a2', 'l1', 'l2', 'b1', 'b2', 'g', 'p'].map((id, i) => dev(id, i * 50, i * 30)),
    links: [],
    groups: [
      { id: 'world', devices: ['g'], collapsible: true, ...extra.world },
      { id: 'domA', parent: 'world', devices: ['p'], collapsible: true, ...extra.domA },
      { id: 'areaA1', parent: 'domA', devices: ['x', 'a1', 'a2'], collapsible: true, ...extra.areaA1 },
      { id: 'l2A', parent: 'domA', devices: ['x', 'l1', 'l2', 'p'], collapsible: true, ...extra.l2A },
      { id: 'domB', parent: 'world', collapsible: true, ...extra.domB },
      { id: 'area0B', parent: 'domB', devices: ['x', 'b1', 'b2'], collapsible: true, ...extra.area0B },
    ],
  });
  return m;
}

test('three levels: depth, height and padding grow with every level', () => {
  const m = threeLevels();
  assert.deepEqual(['world', 'domA', 'areaA1'].map(id => m.getGroup(id)._depth), [0, 1, 2]);
  assert.deepEqual(['world', 'domA', 'areaA1'].map(id => m.getGroup(id)._height), [2, 1, 0]);
  assert.deepEqual(m.getGroupAncestors('area0B').map(g => g.id), ['domB', 'world']);
  assert.deepEqual(ids(m.getGroupDescendants('world')), ['area0B', 'areaA1', 'domA', 'domB', 'l2A']);
  assert.ok(GROUP_NEST_MARGIN > 0 && GROUP_PADDING > 0);
});

test('a device in three groups of two domains: every level lists it', () => {
  const m = threeLevels();
  assert.deepEqual(m.getGroupsForDevice('x').map(g => g.id), ['world', 'domA', 'areaA1', 'l2A', 'domB', 'area0B']);
  assert.deepEqual(m.getGroupsForDevice('x', { direct: true }).map(g => g.id), ['areaA1', 'l2A', 'area0B']);
  assert.equal(m.getGroupForDevice('x').id, 'areaA1');
});

test('drag at each level: the shared device moves only with the common ancestor', () => {
  const m = threeLevels();
  const drag = (id) => ids(m.getGroupDragDevices(id));
  assert.deepEqual(drag('world'), ['a1', 'a2', 'b1', 'b2', 'g', 'l1', 'l2', 'p', 'x']);
  assert.deepEqual(drag('domA'), ['a1', 'a2', 'l1', 'l2', 'p']);
  assert.deepEqual(drag('domB'), ['b1', 'b2']);
  assert.deepEqual(drag('areaA1'), ['a1', 'a2']);
  // p is listed by l2A and by its parent domA: it belongs to l2A alone.
  assert.deepEqual(drag('l2A'), ['l1', 'l2', 'p']);
  assert.deepEqual(drag('area0B'), ['b1', 'b2']);
});

test('collapse: only the common ancestor of the shared device can collapse', () => {
  const m = threeLevels();
  for (const id of ['domA', 'domB', 'areaA1', 'l2A', 'area0B']) {
    assert.equal(m.canCollapseGroup(id), false, id);
    assert.equal(m.collapseGroup(id), false, id);
  }
  assert.ok(m.getOverlappingGroups('domA').some(g => g.id === 'domB'));
  assert.equal(m.collapseGroup('world'), true);
  for (const id of ['x', 'a1', 'b2', 'g', 'p']) assert.equal(m.getCollapsedGroupForDevice(id).id, 'world', id);
  assert.equal(m.isGroupHidden('area0B'), true);
});

test('collapsed: true on a parent and on its child: the parent icon wins, the child state stays', () => {
  const m = threeLevels({ world: { collapsed: true }, domA: { collapsed: true }, areaA1: { collapsed: true } });
  assert.equal(m.isGroupCollapsed('world'), true);
  // domA and areaA1 overlap domB: their collapsed: true is ignored.
  assert.equal(m.isGroupCollapsed('domA'), false);
  assert.equal(m.isGroupCollapsed('areaA1'), false);
  assert.equal(m.getCollapsedGroupForDevice('a1').id, 'world');

  const n = new NetworkModel();
  n.load({
    devices: [dev('s1'), dev('l1'), dev('l2')],
    groups: [
      { id: 'dc', collapsible: true, collapsed: true },
      { id: 'spine', parent: 'dc', devices: ['s1'], collapsible: true, collapsed: true },
      { id: 'leaf', parent: 'dc', devices: ['l1', 'l2'], collapsible: true },
    ],
  });
  assert.equal(n.getCollapsedGroupForDevice('s1').id, 'dc');
  n.expandGroup('dc');
  assert.equal(n.getCollapsedGroupForDevice('s1').id, 'spine');
  assert.equal(n.getCollapsedGroupForDevice('l1'), null);
});

test('removing the only shared device ends the overlap', () => {
  const m = threeLevels();
  m.removeDevice('x');
  assert.equal(m.canCollapseGroup('areaA1'), true);
  assert.equal(m.canCollapseGroup('domA'), true);
  assert.deepEqual(ids(m.getGroupDragDevices('domA')), ['a1', 'a2', 'l1', 'l2', 'p']);
  assert.deepEqual(ids(m.getGroup('world').resolvedDevices), ['a1', 'a2', 'b1', 'b2', 'g', 'l1', 'l2', 'p']);
});

test('a device listed twice by the same group is counted once', () => {
  const m = new NetworkModel();
  m.load({ devices: [dev('a'), dev('b')], groups: [{ id: 'g', devices: ['a', 'a', 'b'], collapsible: true }] });
  assert.deepEqual(ids(m.getGroup('g').resolvedDevices), ['a', 'b']);
  assert.equal(m.canCollapseGroup('g'), true);
});

test('parent cycles: self, two groups, and a loop above a valid group', () => {
  assert.deepEqual(validateGroups([{ id: 'a', parent: 'a' }]), ["groups[0]: parent cycle through 'a'"]);
  // a -> b -> c -> b: a is not in the loop but its parent chain never ends.
  const errors = validateGroups([{ id: 'a', parent: 'b' }, { id: 'b', parent: 'c' }, { id: 'c', parent: 'b' }]);
  assert.ok(errors.some(e => e.startsWith('groups[0]:') && e.includes('cycle')), errors.join('; '));
  assert.ok(errors.some(e => e.startsWith('groups[1]:')));
  assert.ok(errors.some(e => e.startsWith('groups[2]:')));
  assert.deepEqual(validateGroups([{ id: 'a', parent: null }, { id: 'b', parent: 'a' }, { id: 'c', parent: 'b' }]), []);
});

test('a failed load() keeps the previous model and its collapsed state', () => {
  const m = threeLevels();
  m.collapseGroup('world');
  assert.throws(() => m.load({ devices: [dev('z')], groups: [{ id: 'q', parent: 'r' }, { id: 'r', parent: 'q' }] }), /cycle/);
  assert.throws(() => m.load({ devices: [dev('z')], groups: [{ id: 'q' }, { id: 'q' }] }), /duplicate id 'q'/);
  assert.equal(m.groups.size, 6);
  assert.ok(m.getDevice('x'));
  assert.equal(m.isGroupCollapsed('world'), true);
});

test('load() again replaces groups and collapsed state', () => {
  const m = threeLevels();
  m.collapseGroup('world');
  m.load({ devices: [dev('a')], groups: [{ id: 'g', devices: ['a'], collapsible: true }] });
  assert.deepEqual(Array.from(m.groups.keys()), ['g']);
  assert.equal(m.collapsedGroups.size, 0);
  assert.equal(m.getCollapsedGroupForDevice('a'), null);
});

test('export round trip: same groups, no derived or render fields', () => {
  const m = threeLevels();
  m.collapseGroup('world');
  // Fields the renderer stores on the group objects.
  for (const g of m.groups.values()) Object.assign(g, { _bounds: {}, _centroid: {}, _labelBox: {}, _dragOffsets: [] });
  const out = m.export();
  for (const g of out.groups) {
    assert.equal(Object.keys(g).some(k => k.startsWith('_') || k === 'resolvedDevices'), false, g.id);
  }
  const n = new NetworkModel();
  n.load(JSON.parse(JSON.stringify(out)));
  assert.deepEqual(n.export().groups, out.groups);
  assert.deepEqual(n.getGroupsForDevice('x').map(g => g.id), m.getGroupsForDevice('x').map(g => g.id));
});

test('placeGroupLabels: a lone flat group keeps the former label position', () => {
  const bounds = { minX: 10, minY: 20, maxX: 210, maxY: 120 };
  const pos = placeGroupLabels([{ id: 'g', text: 'Core', bounds, padding: GROUP_PADDING, cx: 110 }]);
  // Former position: centroid x, bounds.minY - padding - 14.
  assert.deepEqual([pos.g.x, pos.g.y], [110, 20 - GROUP_PADDING - 14]);
});
