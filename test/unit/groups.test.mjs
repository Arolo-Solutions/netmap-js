import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NetworkModel } from '../../src/core/NetworkModel.js';
import { validateGroups, validateTopology } from '../../src/core/validators.js';
import { groupPadding, labelBox, boxesOverlap, placeGroupLabels, GROUP_PADDING, GROUP_NEST_MARGIN } from '../../src/utils/groupLayout.js';

const dev = (id, x = 0, y = 0) => ({ id, name: id.toUpperCase(), type: 'router', position: { x, y } });

// One ISIS domain (L2 + two L1 areas, L1/L2 routers shared), an OSPF domain sharing
// a border node with it, and a DC domain with two non-overlapping children.
function model() {
  const m = new NetworkModel();
  m.load({
    devices: [
      dev('p1', 0, 0), dev('p2', 100, 0),          // L2 only
      dev('abr1', 0, 100), dev('abr2', 100, 100),  // L1/L2 routers
      dev('pe1', 0, 200), dev('pe2', 100, 200),    // L1 only
      dev('bn', 200, 0),                            // border node of isis and ospf
      dev('a1', 300, 0),                            // OSPF only
      dev('sp1', 500, 0), dev('lf1', 500, 100), dev('lf2', 600, 100),
      dev('lone', 800, 0),
    ],
    links: [],
    groups: [
      { id: 'isis', name: 'Core', collapsible: true },
      { id: 'l2', name: 'L2', parent: 'isis', devices: ['p1', 'p2', 'abr1', 'abr2', 'bn'], collapsible: true },
      { id: 'area1', name: 'Area 1', parent: 'isis', devices: ['abr1', 'pe1'], collapsible: true },
      { id: 'area2', name: 'Area 2', parent: 'isis', devices: ['abr2', 'pe2'], collapsible: true },
      { id: 'ospf', name: 'Access', devices: ['bn', 'a1'], collapsible: true },
      { id: 'dc', name: 'DC', collapsible: true },
      { id: 'spine', name: 'Spine', parent: 'dc', devices: ['sp1'], collapsible: true },
      { id: 'leaf', name: 'Leaf', parent: 'dc', devices: ['lf1', 'lf2'], collapsible: true },
      { id: 'flat', name: 'Flat', devices: ['lone'], collapsible: true },
    ],
  });
  return m;
}
const ids = (list) => list.map(x => x.id).sort();

test('a group without devices is accepted (it holds child groups)', () => {
  const m = model();
  assert.deepEqual(m.getGroup('isis').devices, []);
  assert.deepEqual(m.export().groups.find(g => g.id === 'isis').devices, []);
});

test('resolvedDevices of a parent: its devices and its descendants, each once', () => {
  const m = model();
  assert.deepEqual(ids(m.getGroup('isis').resolvedDevices), ['abr1', 'abr2', 'bn', 'p1', 'p2', 'pe1', 'pe2']);
  assert.deepEqual(ids(m.getGroup('dc').resolvedDevices), ['lf1', 'lf2', 'sp1']);
  assert.deepEqual(ids(m.getGroup('area1').resolvedDevices), ['abr1', 'pe1']);
});

test('depth and height of nested groups', () => {
  const m = model();
  assert.equal(m.getGroup('isis')._depth, 0);
  assert.equal(m.getGroup('l2')._depth, 1);
  assert.equal(m.getGroup('isis')._height, 1);
  assert.equal(m.getGroup('l2')._height, 0);
  assert.equal(m.getGroup('flat')._height, 0);
  assert.deepEqual(m.getGroupAncestors('area1').map(g => g.id), ['isis']);
  assert.deepEqual(ids(m.getGroupDescendants('isis')), ['area1', 'area2', 'l2']);
});

test('three levels: the height counts every level below', () => {
  const m = new NetworkModel();
  m.load({
    devices: [dev('a'), dev('b', 50)],
    groups: [
      { id: 'top', devices: [] },
      { id: 'mid', parent: 'top' },
      { id: 'leaf', parent: 'mid', devices: ['a'] },
      { id: 'side', parent: 'top', devices: ['b'] },
    ],
  });
  assert.equal(m.getGroup('top')._height, 2);
  assert.equal(m.getGroup('mid')._height, 1);
  assert.equal(m.getGroup('leaf')._depth, 2);
  assert.deepEqual(ids(m.getGroup('top').resolvedDevices), ['a', 'b']);
});

test('getGroupsForDevice: every group at every level, or the direct ones', () => {
  const m = model();
  assert.deepEqual(ids(m.getGroupsForDevice('abr1')), ['area1', 'isis', 'l2']);
  assert.deepEqual(ids(m.getGroupsForDevice('abr1', { direct: true })), ['area1', 'l2']);
  assert.deepEqual(ids(m.getGroupsForDevice('bn')), ['isis', 'l2', 'ospf']);
  assert.deepEqual(ids(m.getGroupsForDevice('lone')), ['flat']);
  assert.deepEqual(m.getGroupsForDevice('nope'), []);
});

test('getGroupForDevice still returns the first group that lists the device', () => {
  const m = model();
  assert.equal(m.getGroupForDevice('abr1').id, 'l2');
  assert.equal(m.getGroupForDevice('lone').id, 'flat');
  assert.equal(m.getGroupForDevice('nope'), null);
});

test('drag of an area moves its L1 routers, not the L1/L2 router shared with L2', () => {
  const m = model();
  assert.deepEqual(ids(m.getGroupDragDevices('area1')), ['pe1']);
  assert.deepEqual(ids(m.getGroupDragDevices('l2')), ['p1', 'p2']);
});

test('drag of a domain moves its children, not the border node shared with another domain', () => {
  const m = model();
  assert.deepEqual(ids(m.getGroupDragDevices('isis')), ['abr1', 'abr2', 'p1', 'p2', 'pe1', 'pe2']);
  assert.deepEqual(ids(m.getGroupDragDevices('ospf')), ['a1']);
  assert.deepEqual(ids(m.getGroupDragDevices('dc')), ['lf1', 'lf2', 'sp1']);
});

test('a device listed by a child and by its parent belongs to the child alone', () => {
  const m = new NetworkModel();
  m.load({
    devices: [dev('a'), dev('b', 50)],
    groups: [{ id: 'p', devices: ['a'], collapsible: true }, { id: 'c', parent: 'p', devices: ['a', 'b'], collapsible: true }],
  });
  assert.deepEqual(ids(m.getGroupDragDevices('c')), ['a', 'b']);
  assert.deepEqual(m.getOverlappingGroups('c'), []);
  assert.equal(m.canCollapseGroup('c'), true);
});

test('overlapping groups: shared device, neither nested in the other', () => {
  const m = model();
  assert.deepEqual(ids(m.getOverlappingGroups('area1')), ['l2']);
  assert.deepEqual(ids(m.getOverlappingGroups('l2')), ['area1', 'area2', 'ospf']);
  // The domain overlaps the other domain (border node), reported as the outermost group.
  assert.deepEqual(ids(m.getOverlappingGroups('ospf')), ['isis']);
  assert.deepEqual(ids(m.getOverlappingGroups('isis')), ['ospf']);
  assert.deepEqual(m.getOverlappingGroups('dc'), []);
  assert.deepEqual(m.getOverlappingGroups('spine'), []);
});

test('collapse is refused for overlapping groups', () => {
  const m = model();
  for (const id of ['area1', 'l2', 'isis', 'ospf']) {
    assert.equal(m.canCollapseGroup(id), false, id);
    assert.equal(m.collapseGroup(id), false, id);
    assert.equal(m.isGroupCollapsed(id), false, id);
  }
  assert.equal(m.getCollapsedGroupForDevice('abr1'), null);
});

test('a single-membership group collapses as before', () => {
  const m = model();
  assert.equal(m.collapseGroup('flat'), true);
  assert.equal(m.getCollapsedGroupForDevice('lone').id, 'flat');
  m.expandGroup('flat');
  assert.equal(m.getCollapsedGroupForDevice('lone'), null);
});

test('a not collapsible group is still refused', () => {
  const m = new NetworkModel();
  m.load({ devices: [dev('a')], groups: [{ id: 'g', devices: ['a'] }] });
  assert.equal(m.canCollapseGroup('g'), false);
  assert.equal(m.collapseGroup('g'), false);
  assert.equal(m.canCollapseGroup('unknown'), false);
});

test('collapsing a parent hides its children in its icon', () => {
  const m = model();
  assert.equal(m.collapseGroup('dc'), true);
  assert.equal(m.isGroupHidden('spine'), true);
  assert.equal(m.isGroupHidden('dc'), false);
  for (const id of ['sp1', 'lf1', 'lf2']) assert.equal(m.getCollapsedGroupForDevice(id).id, 'dc');
  m.expandGroup('dc');
  assert.equal(m.isGroupHidden('spine'), false);
  assert.equal(m.getCollapsedGroupForDevice('sp1'), null);
});

test('a collapsed child under a collapsed parent: the parent icon wins, the child stays collapsed', () => {
  const m = model();
  m.collapseGroup('leaf');
  assert.equal(m.getCollapsedGroupForDevice('lf1').id, 'leaf');
  m.collapseGroup('dc');
  assert.equal(m.getCollapsedGroupForDevice('lf1').id, 'dc');
  m.expandGroup('dc');
  assert.equal(m.getCollapsedGroupForDevice('lf1').id, 'leaf');
  assert.equal(m.getCollapsedGroupForDevice('sp1'), null);
});

test('collapsed: true in the data is ignored for an overlapping group', () => {
  const m = new NetworkModel();
  m.load({
    devices: [dev('a'), dev('b', 50), dev('c', 100)],
    groups: [
      { id: 'g1', devices: ['a', 'b'], collapsible: true, collapsed: true },
      { id: 'g2', devices: ['b', 'c'], collapsible: true },
      { id: 'g3', devices: ['c'], collapsible: true, collapsed: true, parent: 'g2' },
    ],
  });
  assert.equal(m.isGroupCollapsed('g1'), false);
  assert.equal(m.isGroupCollapsed('g3'), true);
});

test('removeDevice takes the device out of every group and recomputes the parents', () => {
  const m = model();
  m.removeDevice('abr1');
  assert.deepEqual(m.getGroup('l2').devices, ['p1', 'p2', 'abr2', 'bn']);
  assert.deepEqual(m.getGroup('area1').devices, ['pe1']);
  assert.equal(m.getGroup('isis').resolvedDevices.some(d => d.id === 'abr1'), false);
  // area1 no longer shares a device with l2.
  assert.equal(m.canCollapseGroup('area1'), true);
});

test('export keeps parent and devices, drops the derived fields', () => {
  const m = model();
  const g = m.export().groups.find(x => x.id === 'area1');
  assert.deepEqual(g, { id: 'area1', name: 'Area 1', parent: 'isis', devices: ['abr1', 'pe1'], collapsible: true });
});

test('load does not keep a reference to the caller devices array', () => {
  const input = ['a'];
  const m = new NetworkModel();
  m.load({ devices: [dev('a'), dev('b')], groups: [{ id: 'g', devices: input }] });
  input.push('b');
  assert.deepEqual(m.getGroup('g').devices, ['a']);
});

test('validateGroups: ids, devices, parent and cycles', () => {
  assert.deepEqual(validateGroups([{ id: 'a', devices: [] }, { id: 'b', parent: 'a' }]), []);
  assert.deepEqual(validateGroups('x'), ["'groups' must be an array"]);
  assert.deepEqual(validateGroups([{ devices: [] }]), ["groups[0]: missing 'id'"]);
  assert.deepEqual(validateGroups([{ id: 'a' }, { id: 'a' }]), ["groups[1]: duplicate id 'a'"]);
  assert.deepEqual(validateGroups([{ id: 'a', devices: 'r1' }]), ['groups[0]: devices must be an array']);
  assert.deepEqual(validateGroups([{ id: 'a', parent: 'zz' }]), ["groups[0]: parent group 'zz' not found"]);
  assert.deepEqual(validateGroups([{ id: 'a', parent: 'a' }]), ["groups[0]: parent cycle through 'a'"]);
  assert.equal(validateGroups([{ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' }]).length, 2);
});

test('load throws on an invalid group and keeps unknown device ids silent', () => {
  const m = new NetworkModel();
  assert.throws(() => m.load({ devices: [dev('a')], groups: [{ id: 'g', parent: 'x', devices: ['a'] }] }), /parent group 'x' not found/);
  m.load({ devices: [dev('a')], groups: [{ id: 'g', devices: ['a', 'ghost'] }] });
  assert.deepEqual(ids(m.getGroup('g').resolvedDevices), ['a']);
  assert.deepEqual(validateTopology({ devices: [dev('a')] }), []);
});

test('groupPadding: one nest margin per level of child groups', () => {
  assert.equal(groupPadding({ _height: 0 }), GROUP_PADDING);
  assert.equal(groupPadding({}), GROUP_PADDING);
  assert.equal(groupPadding({ _height: 2 }), GROUP_PADDING + 2 * GROUP_NEST_MARGIN);
  assert.equal(groupPadding({ _height: 1 }, 10, 5), 15);
});

test('placeGroupLabels: parent and child labels above the same device do not overlap', () => {
  const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  const pos = placeGroupLabels([
    { id: 'parent', text: 'Domain', bounds, padding: groupPadding({ _height: 1 }), cx: 50 },
    { id: 'child', text: 'Area 1', bounds, padding: groupPadding({ _height: 0 }), cx: 50, toggle: true },
  ]);
  assert.equal(pos.parent.x, 50);
  assert.equal(pos.child.x, 50);
  assert.ok(pos.parent.y < pos.child.y);
  assert.equal(boxesOverlap(pos.parent.box, pos.child.box), false);
  // The child label sits between the child hull and the parent hull.
  assert.ok(pos.child.box.maxY < bounds.minY - GROUP_PADDING);
  assert.ok(pos.child.box.minY > bounds.minY - GROUP_PADDING - GROUP_NEST_MARGIN);
});

test('placeGroupLabels: siblings with the same top are moved apart', () => {
  const pos = placeGroupLabels([
    { id: 'a', text: 'Level 2', bounds: { minX: 0, minY: 0, maxX: 100, maxY: 0 }, padding: 30, cx: 50 },
    { id: 'b', text: 'Area 1', bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, padding: 30, cx: 50 },
  ]);
  assert.equal(boxesOverlap(pos.a.box, pos.b.box), false);
  assert.equal(pos.a.x, 50);
});

test('placeGroupLabels: obstacles push the label away, all blocked keeps the first candidate', () => {
  const bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const top = labelBox(0, -44, 'Group');
  const pos = placeGroupLabels([{ id: 'g', text: 'Group', bounds, padding: 30, cx: 0 }], [top]);
  assert.notDeepEqual([pos.g.x, pos.g.y], [0, -44]);
  const all = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
  const pos2 = placeGroupLabels([{ id: 'g', text: 'Group', bounds, padding: 30, cx: 0 }], [all]);
  assert.deepEqual([pos2.g.x, pos2.g.y], [0, -44]);
});
