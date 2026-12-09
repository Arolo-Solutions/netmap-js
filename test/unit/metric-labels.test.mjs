import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  metricLabelSize, metricCandidates, placeMetricLabels, RectIndex, METRIC_SLIDES, METRIC_SIDE_RINGS,
  METRIC_CHAR_WIDTH, METRIC_LINE_HEIGHT,
} from '../../src/utils/metricLabels.js';
import {
  curvePoint, centeredRect, overlapArea, deviceObstacles, metricObstacles, linkLabelObstacles,
  groupLabelObstacles, DEVICE_HALF,
} from '../../src/utils/annotations.js';
import { LabelPositioner } from '../../src/utils/LabelPositioner.js';

const line = (x1, y1, x2, y2) => ({ x1, y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, x2, y2 });
const label = (text) => [{ label: text }];
const SIZE = metricLabelSize(label('TE: 30'));
const item = (id, curve, size = SIZE) => ({ id, w: size.w, h: size.h, candidates: metricCandidates(curve, size.w, size.h) });
const rectOf = (p) => centeredRect(p.x, p.y, p.w, p.h);

/** Every pair of placed labels that overlap, as 'a/b'. */
function overlaps(placed) {
  const list = [...placed.entries()];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (overlapArea(rectOf(list[i][1]), rectOf(list[j][1])) > 0) out.push(`${list[i][0]}/${list[j][0]}`);
    }
  }
  return out;
}

// --- Size and candidates ---

test('metricLabelSize: 5 per character estimated, or the measured width, 11 per line, padding 1', () => {
  assert.deepEqual(metricLabelSize(label('TE: 30')), { w: 6 * METRIC_CHAR_WIDTH + 2, h: METRIC_LINE_HEIGHT + 2 });
  assert.deepEqual(metricLabelSize(label('TE: 30'), () => 21), { w: 23, h: 13 });
  assert.deepEqual(metricLabelSize(label('TE: 30'), () => 0), { w: 32, h: 13 }, 'not measured: estimated');
  assert.deepEqual(metricLabelSize([{ label: 'A' }, { label: 'LONGER' }]), { w: 32, h: 24 }, 'widest line, one line each');
});

test('metricCandidates: the middle first, then sliding one label length at a time, towards the source first, then beside it', () => {
  const curve = line(0, 0, 500, 0);
  const c = metricCandidates(curve, 32, 13);
  assert.deepEqual(c[0], { name: 'middle', x: 250, y: 0 });
  // Steps of the label length along the link plus 4: 36.
  const slides = c.filter(p => p.name.startsWith('slide@'));
  assert.equal(slides.length, METRIC_SLIDES * 2);
  assert.deepEqual(slides.map(p => Math.round(p.x)), [214, 286, 178, 322, 142, 358, 106, 394]);
  assert.ok(slides.every(p => p.y === 0), 'on the line');
  assert.equal(slides[0].name, 'slide@0.43');
  // Then beside the line at the same points: upper side first, just clearing the line.
  assert.equal(c.length, (METRIC_SLIDES * 2 + 1) * (1 + 2 * METRIC_SIDE_RINGS));
  const side = c[METRIC_SLIDES * 2 + 1];
  assert.equal(side.name, 'side-a@0.5');
  assert.equal(side.x, 250);
  assert.ok(side.y < 0 && side.y > -13, 'upper side, one label height at most');
  assert.equal(overlapArea(centeredRect(side.x, side.y, 32, 13), { left: 0, right: 500, top: -0.5, bottom: 0.5 }), 0);
  assert.equal(c[METRIC_SLIDES * 2 + 2].name, 'side-b@0.5');
  assert.ok(c[METRIC_SLIDES * 2 + 2].y > 0);
  // Then one label height (and the gap) further from the line.
  const far = c.find(p => p.name === 'side-a2@0.5');
  assert.equal(c.indexOf(far), (METRIC_SLIDES * 2 + 1) * 3);
  assert.ok(Math.abs(far.y - (side.y - 15)) < 1e-9);
});

test('metricCandidates: on a long link the slides stay near the middle (4 steps at most)', () => {
  const c = metricCandidates(line(0, 0, 2000, 0), 32, 13).filter(p => p.name.startsWith('slide@'));
  assert.equal(c.length, 8);
  assert.equal(metricCandidates(line(0, 0, 400, 0), 32, 13).filter(p => p.name.startsWith('slide@')).length, 6,
    'within 0.35 of the link from the middle');
  assert.ok(c.every(p => Math.abs(p.x - 1000) <= 4 * 36 + 1e-9));
});

test('metricCandidates: on a curved link the candidates follow the curve', () => {
  const curve = { x1: 0, y1: 0, cx: 200, cy: 60, x2: 400, y2: 0 };
  const c = metricCandidates(curve, 32, 13);
  const mid = curvePoint(curve, 0.5);
  assert.deepEqual([c[0].x, c[0].y], [mid.x, mid.y]);
  for (const got of c.filter(p => p.name.startsWith('slide@'))) {
    // On the curve: the curve point at the same x (symmetric curve, x monotonic).
    let lo = 0, hi = 1;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (curvePoint(curve, m).x < got.x) lo = m; else hi = m; }
    assert.ok(Math.abs(curvePoint(curve, lo).y - got.y) < 1e-6, got.name);
  }
});

test('metricCandidates: a sliding label stays clear of the device icons at both ends', () => {
  const curve = line(0, 0, 160, 0);
  const c = metricCandidates(curve, 32, 13);
  const names = c.filter(p => !p.name.startsWith('side')).map(p => p.name);
  assert.deepEqual(names, ['middle', 'slide@0.28', 'slide@0.73'], 'a short link slides one step only');
  for (const p of c) {
    if (p.name === 'middle' || p.name.endsWith('@0.5')) continue;
    const box = centeredRect(p.x, p.y, 32, 13);
    assert.equal(overlapArea(box, centeredRect(0, 0, DEVICE_HALF * 2, DEVICE_HALF * 2)), 0, p.name);
    assert.equal(overlapArea(box, centeredRect(160, 0, DEVICE_HALF * 2, DEVICE_HALF * 2)), 0, p.name);
  }
  for (const len of [50, 120]) {
    const tiny = metricCandidates(line(0, 0, len, 0), 32, 13);
    assert.deepEqual(tiny.map(p => p.name), ['middle', 'side-a@0.5', 'side-b@0.5', 'side-a2@0.5', 'side-b2@0.5'], `${len}: too short to slide`);
  }
  assert.deepEqual(metricCandidates(line(5, 5, 5, 5), 32, 13).map(p => [p.name, p.x, p.y]),
    [['middle', 5, 5], ['side-a@0.5', 5, 5 - 8.5], ['side-b@0.5', 5, 5 + 8.5], ['side-a2@0.5', 5, 5 - 23.5], ['side-b2@0.5', 5, 5 + 23.5]],
    'zero length: no slide, no NaN');
});

test('metricCandidates: a steep link puts the right side first', () => {
  const c = metricCandidates(line(0, 0, 0, 400), 32, 13);
  const a = c.find(p => p.name === 'side-a@0.5'), b = c.find(p => p.name === 'side-b@0.5');
  assert.ok(a.x > 0 && b.x < 0);
  assert.equal(a.y, 200);
});

// --- Placement ---

test('placement: without any collision every label stays at the middle of its link (unchanged)', () => {
  const items = [
    item('a', line(0, 0, 300, 0)),
    item('b', line(0, 100, 300, 100)),
    item('c', line(400, 0, 400, 300)),
  ];
  const placed = placeMetricLabels(items, []);
  assert.deepEqual([...placed.values()].map(p => [p.name, p.free]), [['middle', true], ['middle', true], ['middle', true]]);
  assert.deepEqual([placed.get('a').x, placed.get('a').y], [150, 0]);
  assert.deepEqual([placed.get('c').x, placed.get('c').y], [400, 150]);
});

test('placement: two links crossing at their middle, the second one slides along its link', () => {
  const placed = placeMetricLabels([
    item('R4-R1', line(0, 0, 300, 330)),
    item('R2-R3', line(-50, 300, 350, 30)),
  ]);
  assert.equal(placed.get('R4-R1').name, 'middle');
  assert.match(placed.get('R2-R3').name, /^slide@/);
  assert.ok(placed.get('R2-R3').free);
  assert.deepEqual(overlaps(placed), []);
});

test('placement: the two directions of a nearly straight link, side by side, do not overlap', () => {
  // Parallel links are drawn as curves 2 units each side of the chord (LinkRenderer).
  const ab = { x1: 0, y1: 0, cx: 150, cy: -10, x2: 300, y2: 0 };
  const ba = { x1: 300, y1: 0, cx: 150, cy: 10, x2: 0, y2: 0 };
  const placed = placeMetricLabels([item('A-B', ab), item('B-A', ba)]);
  assert.equal(placed.get('A-B').name, 'middle');
  assert.match(placed.get('B-A').name, /^slide@0\.[0-4]/, 'one step towards its own source');
  assert.ok(placed.get('B-A').x > 150, 'B-A goes from x 300 to 0: its source is on the right');
  assert.deepEqual(overlaps(placed), []);
});

test('placement: four labels at one crossing (two links, both directions) all find a free spot', () => {
  const items = [
    item('R4-R1', { x1: 0, y1: 0, cx: 125, cy: 170, x2: 255, y2: 330 }),
    item('R1-R4', { x1: 255, y1: 330, cx: 130, cy: 160, x2: 0, y2: 0 }),
    item('R2-R3', { x1: -55, y1: 300, cx: 120, cy: 190, x2: 300, y2: 85 }),
    item('R3-R2', { x1: 300, y1: 85, cx: 125, cy: 196, x2: -55, y2: 300 }),
  ];
  const placed = placeMetricLabels(items);
  assert.ok([...placed.values()].every(p => p.free));
  assert.deepEqual(overlaps(placed), []);
});

test('placement: avoids device labels, as placed by the device LabelPositioner', () => {
  const positioner = new LabelPositioner();
  const devices = [{ id: 'P8', name: 'P8-LONG-NAME', x: 150, y: 22, _labelPos: { dx: 0, dy: -22, anchor: 'middle' } }];
  const obstacles = deviceObstacles(devices, positioner);
  const placed = placeMetricLabels([item('a', line(0, 0, 300, 0))], obstacles);
  const p = placed.get('a');
  assert.notEqual(p.name, 'middle');
  assert.ok(p.free);
  for (const o of obstacles) assert.equal(overlapArea(rectOf(p), o), 0, o.kind);
});

test('placement: avoids group labels and custom link labels', () => {
  const groups = groupLabelObstacles([{ id: 'g', name: 'Area 2', x: 150, y: 4 }]);
  const placedG = placeMetricLabels([item('a', line(0, 0, 300, 0))], groups).get('a');
  assert.ok(placedG.free && placedG.name !== 'middle');
  assert.equal(overlapArea(rectOf(placedG), groups[0]), 0);

  // A link with a custom label (drawn at its middle) and a metric: the metric moves off it.
  const custom = linkLabelObstacles([{ id: 'a', x: 150, y: 0, width: 29 }]);
  const placedL = placeMetricLabels([item('a', line(0, 0, 300, 0))], custom).get('a');
  assert.match(placedL.name, /^slide@0\.[0-4]/, 'one step towards the source');
  assert.equal(overlapArea(rectOf(placedL), custom[0]), 0);
});

test('placement: a wide label that cannot slide goes beside the line, further when a label sits on the line', () => {
  const wide = metricLabelSize(label('DELAY: 400/410'));
  const custom = linkLabelObstacles([{ id: 'a', x: 120, y: 0, width: 29 }]);
  const p = placeMetricLabels([item('a', line(0, 0, 240, 0), wide)], custom).get('a');
  assert.equal(p.name, 'side-a2@0.5');
  assert.ok(p.free);
  assert.equal(overlapArea(rectOf(p), custom[0]), 0);
});

test('placement: a margin of 1 is kept around each label, no more', () => {
  const at = (left) => placeMetricLabels([item('a', line(0, 0, 300, 0))], [{ left, right: 250, top: -20, bottom: 20 }]).get('a').name;
  assert.equal(at(150 + SIZE.w / 2 + 1), 'middle', 'one unit away: free');
  assert.notEqual(at(150 + SIZE.w / 2 + 0.5), 'middle', 'closer: moved');
  assert.equal(placeMetricLabels([item('a', line(0, 0, 300, 0))], [{ left: 150 + SIZE.w / 2, right: 250, top: -20, bottom: 20 }], 0).get('a').name,
    'middle', 'margin 0: touching is not overlapping');
});

test('placement: when every candidate overlaps, the least overlap, another metric label weighing more', () => {
  // A wall over the whole link: every candidate overlaps it.
  const wall = { left: -100, right: 400, top: -50, bottom: 50 };
  const placed = placeMetricLabels([item('a', line(0, 0, 300, 0)), item('b', line(0, 0, 300, 0))], [wall]);
  assert.equal(placed.get('a').name, 'middle', 'all equal: the first one');
  assert.equal(placed.get('a').free, false);
  assert.notEqual(placed.get('b').name, 'middle', 'not on top of the other metric label');
  assert.equal(placed.get('b').free, false);
  assert.equal(overlapArea(rectOf(placed.get('a')), rectOf(placed.get('b'))), 0);
});

test('placement is deterministic and follows the input order', () => {
  const items = [item('x', line(0, 0, 300, 300)), item('y', line(0, 300, 300, 0))];
  const one = placeMetricLabels(items), two = placeMetricLabels(items);
  assert.deepEqual([...one.entries()], [...two.entries()]);
  const rev = placeMetricLabels([...items].reverse());
  assert.equal(rev.get('y').name, 'middle');
  assert.notEqual(rev.get('x').name, 'middle');
});

test('placement: items without a candidate are skipped', () => {
  const placed = placeMetricLabels([{ id: 'a', w: 10, h: 10, candidates: [] }]);
  assert.equal(placed.size, 0);
});

// --- Index ---

test('RectIndex: overlaps and areas across cells, a rectangle on several cells counted once', () => {
  const index = new RectIndex(10);
  index.insert({ left: 5, top: 5, right: 35, bottom: 15 });
  index.insert({ left: 100, top: 100, right: 110, bottom: 110, weight: 10 });
  index.insert({ left: 0, top: 0, right: 0, bottom: 10 });   // empty: ignored
  assert.equal(index.rects.length, 2);
  assert.ok(index.overlaps(30, 10, 40, 20));
  assert.ok(!index.overlaps(35, 10, 40, 20), 'touching');
  assert.ok(!index.overlaps(-50, -50, -40, -40), 'negative coordinates, empty cells');
  assert.equal(index.area(0, 0, 40, 20), 300);
  assert.equal(index.area(105, 105, 120, 120), 25 * 10, 'weighted');
  assert.equal(index.area(0, 0, 200, 200), 300 + 1000);
});

// --- Obstacles for the annotations ---

test('metricObstacles: the label where it was placed (x, y), else the middle of its link', () => {
  const [placed] = metricObstacles([{ id: 'a', midX: 100, midY: 0, x: 80, y: 0, labels: label('TE: 30') }]);
  assert.deepEqual([placed.left, placed.right], [80 - 16, 80 + 16]);
  const [middle] = metricObstacles([{ id: 'a', midX: 100, midY: 0, labels: label('TE: 30') }]);
  assert.deepEqual([middle.left, middle.right], [100 - 16, 100 + 16]);
});

// --- Scale ---

test('placement of about 3000 labels on a crossing grid: fast, and no two free labels overlap', () => {
  const items = [];
  const cols = 30, rows = 34, dx = 120, dy = 110;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * dx, y = j * dy;
      if (i + 1 < cols) items.push(item(`h${i},${j}`, line(x, y, x + dx, y)));
      if (j + 1 < rows) items.push(item(`v${i},${j}`, line(x, y, x, y + dy)));
      if (i + 1 < cols && j + 1 < rows) {
        items.push(item(`d${i},${j}`, line(x, y, x + dx, y + dy)));
        if ((i + j) % 3 === 0) items.push(item(`e${i},${j}`, line(x + dx, y, x, y + dy)));
      }
    }
  }
  assert.ok(items.length > 3000);
  const start = performance.now();
  const placed = placeMetricLabels(items);
  const ms = performance.now() - start;
  assert.ok(ms < 500, `placed in ${ms.toFixed(1)} ms`);
  assert.equal(placed.size, items.length);
  // Every crossing pair was separated: no two labels overlap.
  const index = new RectIndex();
  let overlapping = 0;
  for (const p of placed.values()) {
    const r = rectOf(p);
    if (index.overlaps(r.left, r.top, r.right, r.bottom)) overlapping++;
    index.insert(r);
  }
  assert.equal(overlapping, 0);
  assert.ok([...placed.values()].every(p => p.free));
  assert.ok([...placed.values()].some(p => p.name !== 'middle'), 'the crossings moved some labels');
});

test('placement: two links crossing near (not at) their middle never leave overlapping labels', () => {
  // The first link is fixed; the second crosses it at every point from 0.3 to 0.7 of
  // both links, at several angles, with one- and two-line labels, box or measured widths.
  const sizes = [SIZE, metricLabelSize(label('TE: 1000/2000*')), metricLabelSize([{ label: 'TE: 30' }, { label: 'Delay: 1200' }])];
  const failures = [];
  for (const size of sizes) {
    for (let ta = 0.3; ta <= 0.701; ta += 0.05) {
      for (let tb = 0.3; tb <= 0.701; tb += 0.05) {
        for (const angle of [20, 45, 70, 90, 110, 160]) {
          const a = line(0, 0, 300, 120);
          const cx = 300 * ta, cy = 120 * ta;
          const rad = angle * Math.PI / 180, len = 260;
          const dx = Math.cos(rad) * len, dy = Math.sin(rad) * len;
          const b = line(cx - dx * tb, cy - dy * tb, cx + dx * (1 - tb), cy + dy * (1 - tb));
          const placed = placeMetricLabels([item('a', a, size), item('b', b, size)]);
          const bad = overlaps(placed);
          if (bad.length || ![...placed.values()].every(p => p.free)) failures.push(`${size.w}x${size.h} ta=${ta.toFixed(2)} tb=${tb.toFixed(2)} angle=${angle}`);
        }
      }
    }
  }
  assert.deepEqual(failures, []);
});
