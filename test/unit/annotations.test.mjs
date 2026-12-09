import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAnnotation, normalizeAnnotations, annotationSize, deviceCandidates, linkCandidates,
  curvePoint, centeredRect, overlapArea, placeAnnotations, deviceObstacles, metricObstacles,
  linkLabelObstacles, interfaceLabelObstacles, groupLabelObstacles, groupIconObstacles, stateMarkObstacles,
  ANNOTATION_ICONS, ANNOTATION_HEIGHT, DEVICE_HALF, SEARCH_HEIGHTS,
  ANNOTATION_MIN_SCALE, ANNOTATION_FONT_SIZE, ANNOTATION_MIN_TEXT_PX, minScaleForFont,
  attributable, softObstacle, targetGap, rectGap, hugCandidates, segmentHitsRect, leaderLine, DEVICE_ICON_HALF,
  annotationUnit, annotationMinScaleOption, overlayObstacles,
  legibleObstacles, legibilityChanged, LEGIBLE_TEXT_PX,
} from '../../src/utils/annotations.js';
import { Annotations } from '../../src/core/Annotations.js';
import { LabelPositioner } from '../../src/utils/LabelPositioner.js';
import { NetMap } from '../../src/core/NetMap.js';

const line = (x1, y1, x2, y2) => ({ x1, y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, x2, y2 });
const rectOf = (p) => centeredRect(p.x, p.y, p.w, p.h);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// --- Validation ---

test('normalizeAnnotation: device and link targets, defaults', () => {
  assert.deepEqual(normalizeAnnotation({ id: 'a', on: { device: 'r1' }, text: 'S1' }),
    { id: 'a', on: { device: 'r1' }, text: 'S1', color: null, textColor: null, icon: null, offset: null });
  assert.deepEqual(normalizeAnnotation({ id: 'b', on: { link: 'l1' }, text: 'WP2' }).on, { link: 'l1', at: 0.5 });
  assert.deepEqual(normalizeAnnotation({ id: 'c', on: { link: 'l1', at: 0 }, text: 'x' }).on, { link: 'l1', at: 0 });
  const full = normalizeAnnotation({ id: 'd', on: { device: 'r1' }, text: 'WP1', color: '#111', textColor: '#fff', icon: 'pin', offset: { x: 3, y: -4 } });
  assert.deepEqual(full, { id: 'd', on: { device: 'r1' }, text: 'WP1', color: '#111', textColor: '#fff', icon: 'pin', offset: { x: 3, y: -4 } });
  assert.equal(normalizeAnnotation({ id: 'e', on: { device: 'r1' }, icon: 'cross' }).text, '', 'an icon alone is enough');
});

test('normalizeAnnotation: malformed input throws a TypeError', () => {
  const bad = [
    null, 'x', [], {},
    { id: '', on: { device: 'r1' }, text: 'a' },
    { id: 1, on: { device: 'r1' }, text: 'a' },
    { id: 'a', text: 'a' },
    { id: 'a', on: {}, text: 'a' },
    { id: 'a', on: { device: 'r1', link: 'l1' }, text: 'a' },
    { id: 'a', on: { device: 'r1', at: 0.5 }, text: 'a' },
    { id: 'a', on: { device: '' }, text: 'a' },
    { id: 'a', on: { link: 'l1', at: 1.5 }, text: 'a' },
    { id: 'a', on: { link: 'l1', at: -0.1 }, text: 'a' },
    { id: 'a', on: { link: 'l1', at: '0.5' }, text: 'a' },
    { id: 'a', on: { link: 'l1', at: NaN }, text: 'a' },
    { id: 'a', on: { link: 'l1', side: 'x' }, text: 'a' },
    { id: 'a', on: { device: 'r1' } },
    { id: 'a', on: { device: 'r1' }, text: 3 },
    { id: 'a', on: { device: 'r1' }, text: 'a', icon: 'star' },
    { id: 'a', on: { device: 'r1' }, text: 'a', color: 5 },
    { id: 'a', on: { device: 'r1' }, text: 'a', textColor: '' },
    { id: 'a', on: { device: 'r1' }, text: 'a', offset: { x: 1 } },
    { id: 'a', on: { device: 'r1' }, text: 'a', offset: { x: 1, y: Infinity } },
    { id: 'a', on: { device: 'r1' }, text: 'a', colour: 'red' },
  ];
  for (const b of bad) assert.throws(() => normalizeAnnotation(b), TypeError, JSON.stringify(b));
});

test('normalizeAnnotations: an array with unique ids', () => {
  assert.deepEqual(normalizeAnnotations([]), []);
  assert.throws(() => normalizeAnnotations({}), TypeError);
  assert.throws(() => normalizeAnnotations(null), TypeError);
  assert.throws(() => normalizeAnnotations([
    { id: 'a', on: { device: 'r1' }, text: 'x' },
    { id: 'a', on: { device: 'r2' }, text: 'y' },
  ]), /duplicate id/);
});

test('icons: pin and cross for the waypoint and failure badges', () => {
  assert.ok(ANNOTATION_ICONS.pin && ANNOTATION_ICONS.cross);
});

test('Annotations store: set keeps the old list on bad input, remove, clear, copies', () => {
  const s = new Annotations();
  s.set([{ id: 'a', on: { device: 'r1' }, text: 'S1', offset: { x: 1, y: 2 } }, { id: 'b', on: { link: 'l1' }, text: 'S2' }]);
  assert.throws(() => s.set([{ id: 'c' }]), TypeError);
  assert.deepEqual(s.toJSON().map(a => a.id), ['a', 'b']);
  const copy = s.toJSON();
  copy[0].on.device = 'zz';
  copy[0].offset.x = 99;
  assert.equal(s.items[0].on.device, 'r1');
  assert.equal(s.items[0].offset.x, 1);
  assert.equal(s.remove('zz'), false);
  assert.equal(s.remove('a'), true);
  assert.deepEqual(s.toJSON().map(a => a.id), ['b']);
  assert.equal(s.clear(), true);
  assert.equal(s.clear(), false);
});

// --- Geometry ---

test('annotationSize: text, icon, minimum a circle', () => {
  // Screen pixels: 18 high, 7 padding, an 11 px icon 3 px before the text.
  assert.equal(ANNOTATION_HEIGHT, 18);
  const t = annotationSize({ text: 'S1', icon: null }, 12);
  assert.deepEqual(t, { w: 26, h: ANNOTATION_HEIGHT });
  assert.equal(annotationSize({ text: 'WP1', icon: 'pin' }, 20).w, 20 + 11 + 3 + 14);
  assert.equal(annotationSize({ text: '', icon: 'cross' }).w, ANNOTATION_HEIGHT);
  assert.ok(annotationSize({ text: 'HEAD', icon: null }).w > annotationSize({ text: 'S1', icon: null }).w, 'estimated without a measure');
});

test('deviceCandidates: top-right first, never over the device box', () => {
  const c = deviceCandidates(100, 100, 30, 14);
  assert.equal(c[0].name, 'top-right-0');
  assert.ok(c[0].x > 100 && c[0].y < 100);
  assert.deepEqual(c.slice(0, 8).map(p => p.name),
    ['top-right-0', 'top-left-0', 'right-0', 'left-0', 'bottom-right-0', 'bottom-left-0', 'top-0', 'bottom-0']);
  const box = centeredRect(100, 100, DEVICE_HALF * 2, DEVICE_HALF * 2);
  for (const p of c) assert.equal(overlapArea(centeredRect(p.x, p.y, 30, 14), box), 0, p.name);
  // Then a grid, nearest first, up to SEARCH_HEIGHTS badge heights from the device box.
  const gap = (p) => Math.hypot(Math.max(Math.abs(p.x - 100) - 15 - DEVICE_HALF, 0), Math.max(Math.abs(p.y - 100) - 7 - DEVICE_HALF, 0));
  const grid = c.slice(8);
  assert.ok(grid.length > 50);
  assert.ok(grid.every((p, i) => i === 0 || gap(p) >= gap(grid[i - 1]) - 1e-9), 'nearest first');
  assert.ok(Math.max(...grid.map(gap)) <= SEARCH_HEIGHTS * 14 + 1e-9, 'bounded');
  assert.ok(Math.max(...grid.map(gap)) > 2 * 14, 'reaches past the first ring');
  assert.ok(grid[0].name.startsWith('around'));
});

test('placement: the grid finds a gap a little further away when the device is boxed in', () => {
  // Labels all around the device but a gap 40 to the right, 30 above.
  const obstacles = [
    { left: -60, top: -50, right: 60, bottom: -20 }, { left: -60, top: 20, right: 60, bottom: 50 },
    { left: -60, top: -20, right: -20, bottom: 20 }, { left: 20, top: -20, right: 60, bottom: 20 },
  ];
  const it = { id: 'a', w: 20, h: 14, candidates: deviceCandidates(0, 0, 20, 14) };
  const p = placeAnnotations([it], obstacles).get('a');
  assert.equal(p.free, true);
  for (const o of obstacles) assert.equal(overlapArea(rectOf(p), o), 0);
  assert.ok(p.name.startsWith('around'));
});

test('placement: a crowded badge stays at a preferred position, off the other badges', () => {
  const all = centeredRect(0, 0, 1000, 1000);
  const it = (id) => ({ id, w: 20, h: 14, preferred: 8, candidates: deviceCandidates(0, 0, 20, 14) });
  const placed = placeAnnotations([it('a'), it('b')], [all]);
  assert.equal(placed.get('a').name, 'top-right-0');
  assert.equal(placed.get('b').name, 'top-left-0', 'not on top of a, even though the label area is the same');
  assert.equal(placed.get('b').free, false);
});

test('curvePoint: straight and curved links', () => {
  const p = curvePoint(line(0, 0, 100, 0), 0.25);
  assert.deepEqual([p.x, p.y, p.tx, p.ty], [25, 0, 1, 0]);
  const q = curvePoint({ x1: 0, y1: 0, cx: 50, cy: 50, x2: 100, y2: 0 }, 0.5);
  assert.deepEqual([q.x, q.y], [50, 25]);
  assert.ok(near(q.tx, 1) && near(q.ty, 0));
  assert.deepEqual(curvePoint(line(5, 5, 5, 5), 0.5), { x: 5, y: 5, tx: 1, ty: 0 }, 'zero-length link');
});

test('linkCandidates: beside the line, upper side first, clearing it, then sliding along', () => {
  const c = linkCandidates(line(0, 0, 200, 0), 0.5, 20, 14);
  assert.deepEqual([c[0].x, c[0].y], [100, -(7 + 3)], 'above the middle, just clear of the line');
  assert.deepEqual([c[1].x, c[1].y], [100, 10], 'then below');
  assert.equal(c[2].x, 116, 'then 0.08 further along');
  // A vertical link: right side first, clearing half the width.
  const v = linkCandidates(line(0, 0, 0, 200), 0.5, 20, 14);
  assert.deepEqual([v[0].x, v[0].y], [13, 100]);
  // Near the end: shifts are kept within the link, without duplicates.
  const e = linkCandidates(line(0, 0, 200, 0), 1, 20, 14);
  const ts = new Set(e.map(p => p.name.split('@')[1]));
  assert.deepEqual([...ts].map(t => Math.round(Number(t) * 100) / 100).sort((a, b) => a - b), [0.6, 0.68, 0.76, 0.84, 0.92, 1]);
  // The same direction gives the same side whatever the link orientation.
  const r = linkCandidates(line(200, 0, 0, 0), 0.5, 20, 14);
  assert.deepEqual([r[0].x, r[0].y], [100, -10]);
});

test('candidates at another zoom: gaps follow the pixel size (unit)', () => {
  // At zoom 0.5 a pixel is 2 graph units: an 18 px badge is 36 high, the gap 4.
  const unit = 2, w = 40 * unit, h = 18 * unit;
  const c = deviceCandidates(0, 0, w, h, DEVICE_HALF, unit);
  assert.equal(c[2].name, 'right-0');
  assert.equal(c[2].x, DEVICE_HALF + 2 * unit + w / 2);
  assert.equal(c[6].y, -(DEVICE_HALF + 2 * unit + h / 2), 'top: 2 px above the device');
  const l = linkCandidates(line(0, 0, 200, 0), 0.5, w, h, unit);
  assert.equal(l[0].y, -(h / 2 + 3 * unit));
});

test('overlapArea: touching is not overlapping', () => {
  const a = { left: 0, top: 0, right: 10, bottom: 10 };
  assert.equal(overlapArea(a, { left: 10, top: 0, right: 20, bottom: 10 }), 0);
  assert.equal(overlapArea(a, { left: 5, top: 5, right: 20, bottom: 20 }), 25);
});

// --- Placement ---

const item = (id, x, y, extra = {}) => ({ id, w: 20, h: 14, candidates: deviceCandidates(x, y, 20, 14), ...extra });

test('placement: the first candidate when nothing is in the way', () => {
  const p = placeAnnotations([item('a', 0, 0)]).get('a');
  assert.equal(p.name, 'top-right-0');
  assert.equal(p.free, true);
});

test('placement: skips candidates that overlap an obstacle', () => {
  const first = deviceCandidates(0, 0, 20, 14)[0];
  const obstacle = centeredRect(first.x, first.y, 4, 4);
  const p = placeAnnotations([item('a', 0, 0)], [obstacle]).get('a');
  assert.equal(p.name, 'top-left-0');
  assert.equal(overlapArea(rectOf(p), obstacle), 0);
});

test('placement: avoids device labels, as placed by the device LabelPositioner', () => {
  // A long name on top of the device covers both top corners.
  const positioner = new LabelPositioner();
  const devices = [{ id: 'r1', name: 'Router-Long-Name', x: 0, y: 0, _labelPos: { dx: 0, dy: -22, anchor: 'middle' } }];
  const obstacles = deviceObstacles(devices, positioner);
  const p = placeAnnotations([item('a', 0, 0)], obstacles).get('a');
  assert.equal(p.name, 'right-0');
  for (const o of obstacles) assert.equal(overlapArea(rectOf(p), o), 0, o.kind);
});

test('placement: annotations on the same device do not overlap each other', () => {
  const items = ['a', 'b', 'c', 'd', 'e'].map(id => item(id, 0, 0));
  const placed = placeAnnotations(items);
  const rects = [...placed.values()].map(rectOf);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) assert.equal(overlapArea(rects[i], rects[j]), 0, `${i} ${j}`);
  }
  assert.deepEqual([...placed.values()].map(p => p.name),
    ['top-right-0', 'top-left-0', 'right-0', 'left-0', 'bottom-right-0']);
});

test('placement: avoids link metric labels on the link', () => {
  const curve = line(0, 0, 200, 0);
  const metrics = metricObstacles([{ id: 'l1', midX: 100, midY: 0, labels: [{ label: 'TE: 10' }] }]);
  const it = { id: 'a', w: 20, h: 14, candidates: linkCandidates(curve, 0.5, 20, 14) };
  assert.equal(placeAnnotations([it]).get('a').name, 'side-a-0@0.5', 'free without the metric');
  const p = placeAnnotations([it], metrics).get('a');
  assert.notEqual(p.name, 'side-a-0@0.5');
  assert.equal(overlapArea(rectOf(p), metrics[0]), 0);
  assert.equal(p.free, true);
});

test('placement: avoids group labels and collapsed group icons', () => {
  const groups = groupLabelObstacles([{ id: 'g', name: 'Area 1', x: 0, y: -30, collapsible: true }]);
  assert.equal(groups.length, 2, 'name and collapse button');
  const icons = groupIconObstacles([{ id: 'g2', x: 60, y: 0, label: { text: 'DC', dx: 0, dy: 30, anchor: 'middle' } }]);
  assert.equal(icons.length, 2, 'icon and name');
  const obstacles = [...groups, ...icons];
  const p = placeAnnotations([item('a', 0, 0)], obstacles).get('a');
  for (const o of obstacles) assert.equal(overlapArea(rectOf(p), o), 0, o.kind);
});

test('placement: offset forces the position, and the others avoid it', () => {
  const first = deviceCandidates(0, 0, 20, 14)[0];
  const items = [item('a', 0, 0), item('b', 0, 0, { forced: { x: first.x, y: first.y } })];
  const placed = placeAnnotations(items, [centeredRect(first.x, first.y, 100, 100)]);
  assert.deepEqual(placed.get('b'), { x: first.x, y: first.y, w: 20, h: 14, name: 'offset', free: true },
    'forced even over an obstacle');
  assert.notEqual(placed.get('a').name, 'top-right-0');
  assert.equal(overlapArea(rectOf(placed.get('a')), rectOf(placed.get('b'))), 0);
});

test('placement: when every candidate overlaps, the least overlapping one, marked not free', () => {
  const it = item('a', 0, 0);
  const all = centeredRect(0, 0, 1000, 1000);
  const p = placeAnnotations([it], [all]).get('a');
  assert.equal(p.free, false);
  assert.equal(p.name, 'top-right-0', 'all equal: the first');
  // Two candidates both overlapped: the one with the smaller overlap wins.
  const two = { id: 'b', w: 20, h: 14, candidates: [{ name: 'p', x: 0, y: 0 }, { name: 'q', x: 100, y: 0 }] };
  const q = placeAnnotations([two], [centeredRect(0, 0, 40, 40), centeredRect(100, 0, 4, 4)]).get('b');
  assert.deepEqual([q.name, q.free], ['q', false]);
});

test('placement is deterministic and in input order', () => {
  const items = () => [item('a', 0, 0), item('b', 0, 0), item('c', 30, 0)];
  const one = [...placeAnnotations(items()).entries()];
  const two = [...placeAnnotations(items()).entries()];
  assert.deepEqual(one, two);
  assert.equal(placeAnnotations(items()).get('a').name, 'top-right-0');
  const reversed = placeAnnotations(items().reverse());
  assert.equal(reversed.get('b').name, 'top-right-0', 'the first one in the list takes the first free candidate');
  assert.equal(reversed.get('a').name, 'top-left-0');
});

// --- Obstacles ---

test('deviceObstacles: icon box and the label box of the device LabelPositioner', () => {
  const positioner = new LabelPositioner();
  const o = deviceObstacles([
    { id: 'r1', name: 'PE1', x: 10, y: 20, _labelPos: { dx: 24, dy: 4, anchor: 'start' } },
    { id: 'r2', name: 'P2', x: 0, y: 0 },
    { id: 'r3', name: 'P3' },
  ], positioner);
  assert.deepEqual(o[0], { kind: 'device', id: 'r1', left: -10, top: 0, right: 30, bottom: 40 });
  const lbl = o[1];
  assert.equal(lbl.kind, 'device-label');
  assert.deepEqual([lbl.left, lbl.right], [34, 34 + 3 * positioner.charWidth]);
  assert.ok(near(lbl.top, 24 - 14 * 0.8) && near(lbl.bottom, 24 + 14 * 0.2));
  assert.equal(o.length, 3, 'r2 without label position: icon only; r3 without position: nothing');
});

test('metric, link label and interface label obstacles', () => {
  const m = metricObstacles([{ id: 'l1', midX: 0, midY: 0, labels: [{ label: 'TE: 10' }, { label: 'IGP: 5' }] }, { id: 'l2', labels: [] }]);
  assert.equal(m.length, 1);
  assert.deepEqual(m[0], { kind: 'metric', id: 'l1', font: 8, left: -16, top: -12, right: 16, bottom: 12 });
  assert.deepEqual(linkLabelObstacles([{ id: 'l1', x: 0, y: 0, width: 20 }])[0], { kind: 'link-label', id: 'l1', font: 8, left: -10, top: -7.5, right: 10, bottom: 7.5 });
  assert.deepEqual(interfaceLabelObstacles([{ id: 'l1-src', x: 0, y: 0, width: 10 }])[0], { kind: 'interface-label', id: 'l1-src', font: 7, left: -5, top: -5, right: 5, bottom: 5 });
});

// --- NetMap API (no DOM: before load) ---

function fakeContainer() {
  const classes = new Set();
  return {
    innerHTML: '',
    style: { setProperty() {} },
    classList: {
      add(...c) { c.forEach(x => classes.add(x)); },
      remove(...c) { c.forEach(x => classes.delete(x)); },
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); return on; },
      contains(c) { return classes.has(c); },
    },
  };
}

test('NetMap: setAnnotations, getAnnotations, removeAnnotation, clearAnnotations before load', () => {
  const m = new NetMap({ container: fakeContainer() });
  assert.deepEqual(m.getAnnotations(), []);
  assert.equal(m.setAnnotations([
    { id: 'src', on: { device: 'PE1' }, text: 'SRC' },
    { id: 'wp2', on: { link: 'l1', at: 0.3 }, text: 'WP2', icon: 'pin' },
  ]), m, 'chainable');
  assert.deepEqual(m.getAnnotations().map(a => a.id), ['src', 'wp2']);
  assert.equal(m.getAnnotations()[1].on.at, 0.3);
  assert.equal(m.getAnnotationPlacement('src'), null, 'not drawn before load');
  assert.throws(() => m.setAnnotations([{ id: 'x', on: { device: 'PE1' }, text: 'a', icon: 'star' }]), TypeError);
  assert.deepEqual(m.getAnnotations().map(a => a.id), ['src', 'wp2'], 'kept on error');
  assert.equal(m.removeAnnotation('src'), m);
  assert.deepEqual(m.getAnnotations().map(a => a.id), ['wp2']);
  m.removeAnnotation('nope');
  assert.equal(m.clearAnnotations(), m);
  assert.deepEqual(m.getAnnotations(), []);
});

test('stateMarkObstacles: the cross of an excluded link, kept clear', () => {
  assert.deepEqual(stateMarkObstacles([{ id: 'l1', x: 10, y: 20 }])[0], { kind: 'state-mark', id: 'l1', left: 3, top: 13, right: 17, bottom: 27 });
  const curve = line(0, 0, 200, 0);
  const it = { id: 'a', w: 20, h: 14, candidates: linkCandidates(curve, 0.5, 20, 14) };
  const cross = stateMarkObstacles([{ id: 'l', x: 100, y: 0 }]);
  const p = placeAnnotations([it], cross).get('a');
  assert.notEqual(p.name, 'side-a-0@0.5');
  assert.equal(overlapArea(rectOf(p), cross[0]), 0);
});

test('fallback: a crowded badge never goes on another badge when a candidate touching none exists', () => {
  // Labels everywhere: nothing is free; two badges on the same device must not stack.
  const all = centeredRect(0, 0, 2000, 2000);
  const it = (id) => ({ id, w: 20, h: 14, candidates: deviceCandidates(0, 0, 20, 14) });
  const placed = placeAnnotations([it('a'), it('b'), it('c')], [all]);
  const r = ['a', 'b', 'c'].map(id => rectOf(placed.get(id)));
  assert.ok(['a', 'b', 'c'].every(id => !placed.get(id).free));
  assert.equal(overlapArea(r[0], r[1]) + overlapArea(r[0], r[2]) + overlapArea(r[1], r[2]), 0);
});

test('fallback: off the badges, the least label overlap, even past the preferred positions', () => {
  const it = { id: 'b', w: 20, h: 14, candidates: [{ name: 'p', x: 0, y: 0 }, { name: 'q', x: 100, y: 0 }, { name: 'r', x: 200, y: 0 }] };
  const badgeOnP = { id: 'a', w: 20, h: 14, candidates: [{ name: 'p', x: 0, y: 0 }] };
  // q and r both overlap a label, r less; p is free of labels but holds badge a.
  const labels = [centeredRect(100, 0, 20, 14), centeredRect(200, 0, 4, 4), centeredRect(-1000, 0, 1, 1)];
  const placed = placeAnnotations([badgeOnP, it], labels);
  assert.equal(placed.get('b').name, 'r');
  assert.equal(placed.get('b').free, false);
});

// --- Scale with the map (C2-B-2), overlays (control bar, legend) ---

test('annotationUnit: badges follow the map from the minimum scale to zoom 1, constant on screen past either end', () => {
  // Default minimum: the 11 px text drawn at 9 px (decision N4-2, C2-B-2).
  assert.ok(near(ANNOTATION_MIN_SCALE, 9 / 11));
  assert.ok(near(ANNOTATION_FONT_SIZE * ANNOTATION_MIN_SCALE, ANNOTATION_MIN_TEXT_PX));
  assert.equal(ANNOTATION_MIN_TEXT_PX, 9);
  // From the minimum to 1: one badge pixel is one graph unit (the badge scales with the map).
  for (const k of [9 / 11, 0.9, 0.95, 1]) assert.ok(near(annotationUnit(k), 1), `k = ${k}`);
  // Zoomed in: constant on screen (1 / k).
  assert.equal(annotationUnit(2), 0.5);
  assert.equal(annotationUnit(4), 0.25);
  // Zoomed out past the minimum: drawn at the minimum scale, the text at 9 px.
  for (const k of [0.1, 0.265, 0.5, 0.69, 0.8]) {
    assert.ok(near(ANNOTATION_FONT_SIZE * annotationUnit(k) * k, 9), `k = ${k}: text at 9 px`);
  }
  // An 18 px badge on a phone (k = 0.265) is 14.7 px high, not 18.
  assert.ok(near(ANNOTATION_HEIGHT * annotationUnit(0.265) * 0.265, 18 * 9 / 11));
  // Another minimum; 1 keeps the badges constant on screen at any zoom out.
  assert.ok(near(annotationUnit(0.25, 0.5) * 0.25, 0.5));
  assert.equal(annotationUnit(0.25, 1), 4);
  assert.equal(annotationUnit(0), 1, 'no zoom yet');
});

test('minScaleForFont: the scale that keeps the drawn badge text at 9 px, from its font size', () => {
  assert.ok(near(minScaleForFont(11), 9 / 11));
  assert.ok(near(minScaleForFont(12), 0.75), 'a page CSS with 12 px badges');
  assert.equal(minScaleForFont(9), 1, 'a 9 px font never shrinks');
  // A font under 9 px: drawn larger than its CSS size, at every zoom, so the text is 9 px.
  assert.equal(minScaleForFont(8), 9 / 8);
  for (const k of [0.2, 1, 3]) assert.ok(near(8 * annotationUnit(k, 9 / 8) * k, 9), `k = ${k}`);
  assert.equal(minScaleForFont(NaN), ANNOTATION_MIN_SCALE, 'not measurable (hidden map): 9 / 11');
  assert.equal(minScaleForFont(0), ANNOTATION_MIN_SCALE);
});

test('annotationMinScaleOption: a number in (0, 1], null (the 9 px text) by default', () => {
  assert.equal(annotationMinScaleOption(undefined), null);
  assert.equal(annotationMinScaleOption(null), null);
  assert.equal(annotationMinScaleOption(1), 1);
  assert.equal(annotationMinScaleOption(0.4), 0.4);
  for (const bad of [0, -0.5, 1.2, NaN, Infinity, '0.5', true]) {
    assert.throws(() => annotationMinScaleOption(bad), TypeError, String(bad));
  }
});

test('NetMap: annotationMinScale is checked at construction', () => {
  const container = () => ({
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  });
  assert.equal(new NetMap({ container: container() }).options.annotationMinScale, null);
  assert.equal(new NetMap({ container: container(), annotationMinScale: 0.5 }).options.annotationMinScale, 0.5);
  assert.throws(() => new NetMap({ container: container(), annotationMinScale: 2 }), TypeError);
});

test('overlayObstacles: client rectangles to graph units through the zoom, hidden ones left out', () => {
  const origin = { left: 100, top: 50 };
  const t = { x: 20, y: 10, k: 0.5 };
  const [o] = overlayObstacles([{ left: 300, top: 60, right: 340, bottom: 200 }], origin, t);
  // (300 - 100 - 20) / 0.5 = 360 ...
  assert.deepEqual(o, { kind: 'overlay', left: 360, top: 0, right: 440, bottom: 280 });
  assert.deepEqual(overlayObstacles([{ left: 0, top: 0, right: 0, bottom: 0 }], origin, t), []);
});

test('placement: a badge does not go under an overlay over the map, it takes the next free candidate', () => {
  // A control bar over the top-right of a device: the badge goes top-left.
  const overlay = overlayObstacles([{ left: 110, top: 0, right: 200, bottom: 100 }], { left: 0, top: 0 }, { x: 0, y: 0, k: 1 });
  const free = placeAnnotations([item('a', 100, 100)], []);
  assert.equal(free.get('a').name, 'top-right-0');
  const p = placeAnnotations([item('a', 100, 100)], overlay);
  assert.equal(p.get('a').name, 'top-left-0');
  assert.equal(overlapArea(rectOf(p.get('a')), overlay[0]), 0);
});

test('placement on a crowded device at a phone zoom: the scaled badge stays next to it (C1-B-14)', () => {
  // AG2 of the PCE demo at the fit zoom (k = 0.69): a group label above, an
  // excluded-link cross on the right, metric labels left and below. The badge
  // drawn at constant size (unit 1 / k) finds no room before the grid, 60 px
  // away; following the map (annotationUnit) it fits right of the device.
  const k = 0.69;
  const obstacles = [
    ...deviceObstacles([{ id: 'AG2', name: 'AG2', x: -194, y: -18, _labelPos: { dx: 0, dy: -22, anchor: 'middle' } }]),
    { kind: 'group-label', left: -345, top: -78, right: -158, bottom: -58 },
    { kind: 'state-mark', left: -129, top: -7, right: -115, bottom: 7 },
    { kind: 'metric', left: -270, top: -17, right: -239, bottom: -4 },
    { kind: 'metric', left: -218, top: 24, right: -188, bottom: 37 },
    { kind: 'metric', left: -178, top: 23, right: -147, bottom: 36 },
  ];
  const placeAt = (unit) => {
    const w = 30 * unit, h = 18 * unit;
    return placeAnnotations([{ id: 's1', w, h, candidates: deviceCandidates(-194, -18, w, h, DEVICE_HALF, unit) }], obstacles, unit).get('s1');
  };
  const constant = placeAt(1 / k);
  assert.ok(constant.name.startsWith('around'), `constant size: ${constant.name}`);
  const scaled = placeAt(annotationUnit(k));
  assert.ok(!scaled.name.startsWith('around') && scaled.free, `scaled: ${scaled.name}`);
  const dist = (p) => Math.hypot(p.x + 194, p.y + 18) * k;   // screen pixels
  assert.ok(dist(scaled) < 30 && dist(constant) > 45, `${dist(scaled)} vs ${dist(constant)}`);
});

test('legibleObstacles: small labels drawn under 4 px on screen may be covered, icons, group labels and overlays never', () => {
  assert.equal(LEGIBLE_TEXT_PX, 4);
  const obstacles = [
    ...deviceObstacles([{ id: 'r1', name: 'R1', x: 0, y: 0, _labelPos: { dx: 0, dy: -22, anchor: 'middle' } }]),
    ...metricObstacles([{ id: 'l1', midX: 50, midY: 0, labels: [{ label: 'IGP: 10' }] }]),
    ...linkLabelObstacles([{ id: 'l1', x: 50, y: 20, width: 20 }]),
    ...interfaceLabelObstacles([{ id: 'l1-src', x: 10, y: 0, width: 10 }]),
    ...groupLabelObstacles([{ id: 'g', name: 'Area 1', x: 0, y: -80 }]),
    ...stateMarkObstacles([{ id: 'l2', x: 0, y: 60 }]),
    { kind: 'overlay', left: 100, top: 0, right: 140, bottom: 40 },
  ];
  const kinds = (k) => legibleObstacles(obstacles, k).map(o => o.kind).join(',');
  assert.equal(kinds(1), 'device,device-label,metric,link-label,interface-label,group-label,state-mark,overlay');
  // 0.5: metric and link labels 4 px (kept), interface labels 3.5 px (covered).
  assert.equal(kinds(0.5), 'device,device-label,metric,link-label,group-label,state-mark,overlay');
  // A phone fit (0.265): device labels 2.9 px, metric labels 2.1 px.
  assert.equal(kinds(0.265), 'device,group-label,state-mark,overlay');
  assert.equal(legibleObstacles(obstacles, 0).length, obstacles.length, 'no zoom yet: all');
});

test('legibilityChanged: a label size crossing 4 px on screen between two zooms', () => {
  assert.equal(legibilityChanged(1, 0.8), false);
  assert.equal(legibilityChanged(0.6, 0.4), true, 'metric labels: 4.8 px to 3.2 px');
  assert.equal(legibilityChanged(0.3, 0.35), false);
  assert.equal(legibilityChanged(0.3, 0.4), true, 'device labels: 3.3 px to 4.4 px');
  assert.equal(legibilityChanged(null, 1), true, 'never placed');
});

test('placement on a phone fit: a badge covers the unreadable labels next to its device rather than stray (C2-B-2)', () => {
  // A device boxed in by its label and metric labels: at k = 0.265 (390 px) the
  // badge (unit 0.82 / k) would go to the grid; those labels are 2-3 px on screen.
  const k = 0.265, unit = annotationUnit(k);
  const w = 21 * unit, h = 18 * unit;
  const obstacles = [
    ...deviceObstacles([{ id: 'r1', name: 'AG2', x: 0, y: 0, _labelPos: { dx: 0, dy: -22, anchor: 'middle' } }]),
    ...metricObstacles([
      { id: 'a', x: 60, y: -30, labels: [{ label: 'IGP: 10' }] }, { id: 'b', x: 60, y: 0, labels: [{ label: 'IGP: 10' }] },
      { id: 'c', x: -60, y: -30, labels: [{ label: 'IGP: 10' }] }, { id: 'd', x: -60, y: 0, labels: [{ label: 'IGP: 10' }] },
      { id: 'e', x: 60, y: 30, labels: [{ label: 'IGP: 10' }] }, { id: 'f', x: -60, y: 30, labels: [{ label: 'IGP: 10' }] },
      { id: 'g', x: 0, y: 40, labels: [{ label: 'IGP: 10' }] }, { id: 'h', x: 0, y: -45, labels: [{ label: 'IGP: 10' }] },
    ]),
  ];
  const it = () => [{ id: 's', w, h, candidates: deviceCandidates(0, 0, w, h, DEVICE_HALF, unit) }];
  const all = placeAnnotations(it(), obstacles, unit).get('s');
  const legible = placeAnnotations(it(), legibleObstacles(obstacles, k), unit).get('s');
  assert.equal(legible.name, 'top-right-0');
  assert.notEqual(all.name, 'top-right-0');
  // Never on the device icon itself.
  assert.equal(overlapArea(rectOf(legible), obstacles[0]), 0);
});

// --- Attribution: a badge is nearer its own device or link than any other device ---

const devBox = (id, x, y) => ({ kind: 'device', id, ...centeredRect(x, y, 2 * DEVICE_HALF, 2 * DEVICE_HALF) });
const devItem = (id, dev, x, y, w = 30, h = 18) => ({
  id, w, h, candidates: deviceCandidates(x, y, w, h), adjacent: 8, hug: hugCandidates(x, y, w, h),
  target: { kind: 'device', id: dev, box: centeredRect(x, y, 2 * DEVICE_HALF, 2 * DEVICE_HALF) },
});

test('rectGap, targetGap and attributable: strictly nearer the own device or link than any other device', () => {
  assert.equal(rectGap({ left: 0, top: 0, right: 10, bottom: 10 }, { left: 13, top: 14, right: 20, bottom: 20 }), 5);
  const target = { kind: 'device', id: 'A', box: centeredRect(0, 0, 40, 40) };
  const other = devBox('B', 100, 0);
  assert.equal(attributable(centeredRect(40, 0, 20, 10), target, [other]), true);    // 10 from A, 50 from B
  assert.equal(attributable(centeredRect(50, 0, 20, 10), target, [other]), false);   // 20 from both: a tie is not nearer
  const link = { kind: 'link', curve: line(0, 0, 200, 0) };
  assert.equal(targetGap(centeredRect(100, -20, 20, 10), link), 15);
  assert.equal(attributable(centeredRect(100, -20, 20, 10), link, [devBox('C', 100, -70)]), true);
  assert.equal(attributable(centeredRect(100, -40, 20, 10), link, [devBox('C', 100, -70)]), false);
});

test('softObstacle: the own icon and label, and exclusion crosses', () => {
  const t = { kind: 'device', id: 'A' };
  assert.equal(softObstacle({ kind: 'state-mark', id: 'l1' }, t), true);
  assert.equal(softObstacle({ kind: 'device-label', id: 'A' }, t), true);
  assert.equal(softObstacle({ kind: 'device', id: 'A' }, t), true);
  assert.equal(softObstacle({ kind: 'device-label', id: 'B' }, t), false);
  assert.equal(softObstacle({ kind: 'device', id: 'B' }, t), false);
  assert.equal(softObstacle({ kind: 'metric', id: 'l1' }, t), false);
});

test('attribution: a free spot nearer another device is never taken; the badge stays by its own device', () => {
  // A at (0, 0), B just above-right: every adjacent spot of A but top-right is
  // taken by labels; the grid's first free spot is up by B.
  const obstacles = [devBox('A', 0, 0), devBox('B', 60, -60),
    { kind: 'metric', left: -80, top: -10, right: -22, bottom: 60 },     // left and below
    { kind: 'metric', left: -22, top: 22, right: 80, bottom: 60 },
    { kind: 'metric', left: 22, top: -12, right: 80, bottom: 22 },       // right
    { kind: 'group-label', left: -80, top: -60, right: 20, bottom: -22 }, // top and top-left
  ];
  const plain = devItem('s', 'A', 0, 0); delete plain.target;
  const legacy = placeAnnotations([plain], obstacles).get('s');
  const p = placeAnnotations([devItem('s', 'A', 0, 0)], obstacles).get('s');
  const others = [obstacles[1]];
  const target = { kind: 'device', id: 'A', box: centeredRect(0, 0, 40, 40) };
  assert.equal(attributable(centeredRect(legacy.x, legacy.y, 30, 18), target, others), false, `legacy ${legacy.name} reads as B's`);
  // Nearer A, or away from it with a leader line to A's icon.
  assert.ok(attributable(centeredRect(p.x, p.y, 30, 18), target, others) || (p.leader && Math.abs(p.leader.x2) <= 20 && Math.abs(p.leader.y2) <= 20), p.name);
});

test('attribution: an adjacent spot on an exclusion cross or the own label beats a spot nearer another device', () => {
  // Every adjacent spot of A has a cross or A's own label; the only free spots
  // are toward B and C. The badge stays adjacent, on a soft obstacle, marked not free.
  const obstacles = [devBox('A', 0, 0), devBox('B', 0, -75), devBox('C', 0, 75), devBox('D', -75, 0), devBox('E', 75, 0),
    ...deviceCandidates(0, 0, 30, 18).slice(0, 8).map((c, i) => i % 2
      ? { kind: 'state-mark', id: 'x' + i, ...centeredRect(c.x, c.y, 14, 14) }
      : { kind: 'device-label', id: 'A', ...centeredRect(c.x, c.y, 14, 8) }),
  ];
  const p = placeAnnotations([devItem('s', 'A', 0, 0)], obstacles).get('s');
  assert.ok(/-0$/.test(p.name), p.name);
  assert.equal(p.free, false);
});

test('attribution: when even the adjacent spots are taken, the badge overlaps the edge of its own icon', () => {
  // Readable labels of other devices on the outer part of every adjacent spot;
  // neighbours all around.
  const obstacles = [devBox('A', 0, 0), devBox('B', 0, -70), devBox('C', 0, 70), devBox('D', -80, 0), devBox('E', 80, 0),
    devBox('F', -70, -60), devBox('G', 70, -60), devBox('H', -70, 60), devBox('I', 70, 60),
    ...deviceCandidates(0, 0, 30, 18).slice(0, 8).map((c, i) => ({ kind: 'device-label', id: 'N' + i,
      ...centeredRect(c.x + Math.sign(Math.round(c.x)) * 8, c.y + Math.sign(Math.round(c.y)) * 8, 20, 6) })),
  ];
  const p = placeAnnotations([devItem('s', 'A', 0, 0)], obstacles).get('s');
  const target = { kind: 'device', id: 'A', box: centeredRect(0, 0, 40, 40) };
  assert.equal(attributable(centeredRect(p.x, p.y, 30, 18), target, obstacles.filter(o => o.kind === 'device' && o.id !== 'A')), true, p.name);
  assert.ok(p.name.endsWith('-hug'), p.name);
  // It overlaps A's box but not A's center (the icon edge only).
  assert.ok(overlapArea(centeredRect(p.x, p.y, 30, 18), obstacles[0]) > 0);
  assert.ok(Math.abs(p.x) > 0 || Math.abs(p.y) > 9);
});

test('a free spot more than one badge height away loses to a spot on the own icon edge', () => {
  // Readable labels of other devices on the outer part of every adjacent spot of A
  // (clear of the spots over A's icon edge) and on the grid ring right around
  // them; free room further out, nearer A than any device.
  const obstacles = [devBox('A', 0, 0),
    ...deviceCandidates(0, 0, 30, 18).slice(0, 8).map((c, i) => ({ kind: 'device-label', id: 'N' + i,
      ...centeredRect(c.x + Math.sign(Math.round(c.x)) * 8, c.y + Math.sign(Math.round(c.y)) * 8, 20, 6) })),
    { kind: 'group-label', left: -70, top: -50, right: 70, bottom: -32 }, { kind: 'group-label', left: -70, top: 32, right: 70, bottom: 50 },
    { kind: 'group-label', left: -75, top: -32, right: -48, bottom: 32 }, { kind: 'group-label', left: 48, top: -32, right: 75, bottom: 32 },
  ];
  const it = devItem('s', 'A', 0, 0);
  const plain = { id: 's', w: it.w, h: it.h };
  const far = it.candidates.slice(8).find(c => placeAnnotations([{ ...plain, candidates: [c] }], obstacles).get('s').free);
  assert.ok(far, 'a free spot exists further out');
  const p = placeAnnotations([it], obstacles).get('s');
  assert.ok(p.name.endsWith('-hug'), p.name);
});

// --- No badge on another badge, attribution gap, leader lines (N4-2b) ---

test('segmentHitsRect and leaderLine', () => {
  const r = { left: 0, top: 0, right: 10, bottom: 10 };
  assert.equal(segmentHitsRect({ x1: -5, y1: 5, x2: 15, y2: 5 }, r), true);
  assert.equal(segmentHitsRect({ x1: -5, y1: -5, x2: -1, y2: 20 }, r), false);
  assert.equal(segmentHitsRect({ x1: 2, y1: 2, x2: 3, y2: 3 }, r), true, 'inside');
  const target = { kind: 'device', id: 'A', box: centeredRect(0, 0, 40, 40) };
  const l = leaderLine({ x: 100, y: 0 }, 30, 18, target);
  assert.ok(near(l.x1, 85) && near(l.y1, 0) && near(l.x2, DEVICE_ICON_HALF) && near(l.y2, 0), 'badge edge to the drawn icon edge');
  assert.equal(leaderLine({ x: 20, y: 0 }, 30, 18, target), null, 'over the icon: no line');
  const link = leaderLine({ x: 50, y: -40 }, 30, 18, { kind: 'link' }, { x: 50, y: 0 });
  assert.deepEqual(link, { x1: 50, y1: -31, x2: 50, y2: 0 });
});

test('attribution gap: a spot nearer its device by less than the gap is not taken', () => {
  // A at 0, B 80 to the right: right-0 of A is 2 from A and 26 from B; with a gap of
  // 30 graph units it is not nearer enough, and the badge goes elsewhere.
  const obstacles = [devBox('A', 0, 0), devBox('B', 80, 0)];
  const it = (gap) => ({ ...devItem('s', 'A', 0, 0), attributionGap: gap });
  const c = deviceCandidates(0, 0, 30, 18)[2];
  assert.equal(c.name, 'right-0');
  const only = { ...it(0), candidates: [c], adjacent: 1, hug: [] };
  assert.equal(placeAnnotations([only], obstacles).get('s').name, 'right-0', 'gap 0: right of A');
  const far = (heights, from) => deviceCandidates(0, 0, 30, 18, DEVICE_HALF, 1, true, heights, from).slice(8);
  const p = placeAnnotations([{ ...only, attributionGap: 30, far }], obstacles).get('s');
  assert.notEqual(p.name, 'right-0');
  assert.ok(p.leader, `gap 30: right-0 is not nearer enough; ${p.name} drawn with a leader line`);
});

test('no badge on another badge: a later badge takes a spot with a leader line rather than overlap', () => {
  // Two devices side by side, the room around B taken by labels of other devices
  // except the spots A's badges fill: B's badge goes further, with a leader line
  // that crosses no badge, and never on a badge.
  const obstacles = [devBox('A', 0, 0), devBox('B', 60, 0), devBox('C', 60, 70), devBox('D', 130, 0), devBox('E', 60, -70),
    ...deviceCandidates(60, 0, 30, 18).slice(0, 8).filter((c, i) => i !== 1 && i !== 3 && i !== 5)
      .map((c, i) => ({ kind: 'device-label', id: 'L' + i, ...centeredRect(c.x, c.y, 30, 18) })),
  ];
  const items = ['a1', 'a2', 'a3'].map(id => ({ ...devItem(id, 'A', 0, 0) }));
  items.push({ ...devItem('b', 'B', 60, 0), far: (heights, from) => deviceCandidates(60, 0, 30, 18, DEVICE_HALF, 1, true, heights, from).slice(8) });
  const placed = placeAnnotations(items, obstacles);
  const rects = [...placed.values()].map(p => centeredRect(p.x, p.y, p.w, p.h));
  rects.forEach((a, i) => rects.slice(i + 1).forEach(b => assert.equal(overlapArea(a, b), 0)));
  for (const p of placed.values()) {
    if (!p.leader) continue;
    rects.forEach(r => { if (!(r.left === p.x - p.w / 2 && r.top === p.y - p.h / 2)) assert.equal(segmentHitsRect(p.leader, r), false); });
  }
});

test('a later badge never sits on a leader line', () => {
  const obstacles = [devBox('A', 0, 0)];
  const line = { x1: -100, y1: -31, x2: 100, y2: -31 };   // across every top spot of A
  const it = devItem('s', 'A', 0, 0);
  // A forced badge with that leader: simulate through a first item whose placement has it.
  const first = { id: 'f', w: 2, h: 2, candidates: [{ name: 'x', x: 500, y: 500 }], adjacent: 1, hug: [],
    target: { kind: 'device', id: 'Z', box: centeredRect(500, 500, 40, 40) } };
  const placed = placeAnnotations([first, it], obstacles);
  assert.equal(placed.get('s').name, 'top-right-0', 'without a line: top-right');
  // With the line in the way (a badge far from its device), the top spots are left.
  const away = { id: 'f', w: 30, h: 18, candidates: [{ name: 'far', x: -100, y: -31 }], adjacent: 0, hug: [],
    target: { kind: 'device', id: 'Z', box: centeredRect(200, -31, 40, 40) }, point: { x: 200, y: -31 } };
  const p2 = placeAnnotations([away, it], obstacles);
  assert.ok(p2.get('f').leader, 'the first badge has a leader line');
  assert.equal(segmentHitsRect(p2.get('f').leader, centeredRect(p2.get('s').x, p2.get('s').y, 30, 18)), false, p2.get('s').name);
});
