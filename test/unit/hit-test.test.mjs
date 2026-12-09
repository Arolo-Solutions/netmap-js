import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hitTestGraph, distanceToCurve, collectPositions,
  DEVICE_HALF_SIZE, GROUP_ICON_RADIUS, LINK_TOLERANCE,
} from '../../src/utils/hitTest.js';
import { LinkRenderer } from '../../src/renderers/LinkRenderer.js';
import { NetMap } from '../../src/core/NetMap.js';

const line = (x1, y1, x2, y2) => ({ x1, y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, x2, y2 });

const SCENE = {
  devices: [
    { id: 'r1', x: 0, y: 0 },
    { id: 'r2', x: 300, y: 0 },
  ],
  links: [{ id: 'l1', curve: line(0, 0, 300, 0) }],
};

test('a point on a device gives the device, up to the edge of its frame', () => {
  assert.deepEqual(hitTestGraph({ x: 0, y: 0 }, SCENE), { type: 'device', id: 'r1' });
  assert.deepEqual(hitTestGraph({ x: DEVICE_HALF_SIZE, y: -DEVICE_HALF_SIZE }, SCENE), { type: 'device', id: 'r1' });
  assert.deepEqual(hitTestGraph({ x: 290, y: 20 }, SCENE), { type: 'device', id: 'r2' });
  assert.equal(hitTestGraph({ x: -DEVICE_HALF_SIZE - 0.5, y: 0 }, SCENE), null);
  assert.equal(hitTestGraph({ x: 0, y: DEVICE_HALF_SIZE + 0.5 }, SCENE), null);
});

test('a point on a link gives the link, within the tolerance', () => {
  assert.deepEqual(hitTestGraph({ x: 150, y: 0 }, SCENE), { type: 'link', id: 'l1' });
  assert.deepEqual(hitTestGraph({ x: 150, y: LINK_TOLERANCE }, SCENE), { type: 'link', id: 'l1' });
  assert.equal(hitTestGraph({ x: 150, y: LINK_TOLERANCE + 0.5 }, SCENE), null);
  assert.equal(hitTestGraph({ x: 400, y: 0 }, SCENE), null, 'not past the end of the link');
});

test('the empty canvas and an empty scene give null', () => {
  assert.equal(hitTestGraph({ x: 150, y: 100 }, SCENE), null);
  assert.equal(hitTestGraph({ x: 0, y: 0 }, {}), null);
  assert.equal(hitTestGraph({ x: 0, y: 0 }), null);
});

test('a device is above the links under it', () => {
  // On r1, the link l1 also starts at its center.
  assert.deepEqual(hitTestGraph({ x: 10, y: 1 }, SCENE), { type: 'device', id: 'r1' });
});

test('the device drawn last wins where devices overlap', () => {
  const devices = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 20, y: 0 }];
  assert.equal(hitTestGraph({ x: 10, y: 0 }, { devices }).id, 'b');
  assert.equal(hitTestGraph({ x: 10, y: 0 }, { devices: [...devices].reverse() }).id, 'a');
  assert.equal(hitTestGraph({ x: -15, y: 0 }, { devices }).id, 'a', 'outside b, still a');
});

test('the link drawn last wins where links overlap', () => {
  const links = [{ id: 'x', curve: line(0, 0, 100, 0) }, { id: 'y', curve: line(0, 2, 100, 2) }];
  assert.equal(hitTestGraph({ x: 50, y: 1 }, { links }).id, 'y');
});

test('a collapsed group icon is above devices and links', () => {
  const scene = { ...SCENE, groups: [{ id: 'g1', x: 150, y: 0 }] };
  assert.deepEqual(hitTestGraph({ x: 150, y: GROUP_ICON_RADIUS }, scene), { type: 'group', id: 'g1' });
  assert.deepEqual(hitTestGraph({ x: 150 + GROUP_ICON_RADIUS + 1, y: 0 }, scene), { type: 'link', id: 'l1' });
});

test('a curved link is hit on its curve, not on the straight chord', () => {
  // Control point 100 above the chord: the curve passes 50 above the chord's middle.
  const curve = { x1: 0, y1: 0, cx: 100, cy: -100, x2: 200, y2: 0 };
  assert.ok(distanceToCurve({ x: 100, y: -50 }, curve) < 0.01);
  assert.deepEqual(hitTestGraph({ x: 100, y: -48 }, { links: [{ id: 'c', curve }] }), { type: 'link', id: 'c' });
  assert.equal(hitTestGraph({ x: 100, y: 0 }, { links: [{ id: 'c', curve }] }), null);
});

test('shapes without a position or a curve are skipped', () => {
  const scene = {
    groups: [{ id: 'g', x: undefined, y: 0 }],
    devices: [{ id: 'd', x: NaN, y: 0 }],
    links: [{ id: 'l' }, { id: 'm', curve: { x1: 0, y1: 0, cx: 0, cy: 0, x2: null, y2: 0 } }],
  };
  assert.equal(hitTestGraph({ x: 0, y: 0 }, scene), null);
});

test('hitTestGraph refuses a point that is not {x, y} with finite numbers', () => {
  for (const p of [null, {}, { x: 1 }, { x: 'a', y: 1 }, { x: Infinity, y: 0 }]) {
    assert.throws(() => hitTestGraph(p, SCENE), TypeError);
  }
});

test('LinkRenderer curves match the drawn paths', () => {
  const calc = (factor, ...args) => LinkRenderer.prototype.calcCurvePaths.call({ curveFactor: factor }, ...args);
  // Curved (parallel link): the curve's middle is the split point of the two halves.
  const p = calc(5, 0, 0, 200, 0, 10);
  assert.deepEqual([p.curve.x1, p.curve.y1, p.curve.x2, p.curve.y2], [0, 0, 200, 0]);
  assert.match(p.full, new RegExp(`Q ${p.curve.cx} ${p.curve.cy} `));
  assert.ok(distanceToCurve({ x: p.midX, y: p.midY }, p.curve) < 1e-9);
  // Straight with a parallel offset (curveFactor 0): moved sideways like the path.
  const s = calc(0, 0, 0, 200, 0, 10);
  assert.equal(s.full, `M ${s.curve.x1} ${s.curve.y1} L ${s.curve.x2} ${s.curve.y2}`);
  assert.equal(s.curve.y1, 10);
  // Straight, no offset; and zero length.
  assert.deepEqual(calc(5, 0, 0, 100, 50, 0).curve, line(0, 0, 100, 50));
  assert.deepEqual(calc(5, 7, 7, 7, 7, 3).curve, line(7, 7, 7, 7));
});

test('collectPositions copies every finite position', () => {
  const devices = [{ id: 'a', x: 1, y: 2, name: 'A' }, { id: 'b', x: undefined, y: 3 }, { id: 'c', x: -4.5, y: 0 }];
  const pos = collectPositions(devices);
  assert.deepEqual(pos, { a: { x: 1, y: 2 }, c: { x: -4.5, y: 0 } });
  pos.a.x = 99;
  assert.equal(devices[0].x, 1, 'a copy, not the device');
});

// NetMap without a view (no DOM).
function netmap() {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  return new NetMap({ container });
}

test('getPositions gives every device of the model, collapsed groups included', () => {
  const m = netmap();
  assert.deepEqual(m.getPositions(), {}, 'nothing before load');
  m.model.load({
    devices: [
      { id: 'r1', name: 'R1', type: 'router', position: { x: 10, y: 20 } },
      { id: 'r2', name: 'R2', type: 'router', position: { x: 300, y: -5 } },
      { id: 'r3', name: 'R3', type: 'router' },
    ],
    links: [],
    groups: [{ id: 'g', name: 'G', devices: ['r1', 'r2'], collapsible: true }],
  });
  m.model.collapseGroup('g');
  assert.deepEqual(m.getPositions(), { r1: { x: 10, y: 20 }, r2: { x: 300, y: -5 }, r3: { x: 0, y: 0 } });
  m.model.updateDevice('r2', { position: { x: 1, y: 2 } });
  assert.deepEqual(m.getPositions().r2, { x: 1, y: 2 });
});

test('hitTest before load() gives null', () => {
  assert.equal(netmap().hitTest({ x: 0, y: 0 }), null);
});
