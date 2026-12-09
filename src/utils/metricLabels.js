/**
 * Metric labels - placement of the link metric labels (setActiveMetric) so that
 * they overlap neither each other nor the other labels of the map. Pure (no DOM).
 *
 * A metric label is drawn at the middle of its link. When that spot overlaps an
 * obstacle (device icon or label, group label or icon, custom link label,
 * interface label shown at all times, cross of an excluded link) or a metric
 * label placed before it, the label slides along its link, then goes beside
 * it, and takes the first free candidate. Links are placed in drawing order, so
 * of two colliding labels the first one stays at the middle. Without any
 * collision, every label stays at the middle of its link, as before.
 *
 * Everything is in graph units: the labels and their obstacles scale with the
 * map, so a zoom does not change the placement.
 */

import { curvePoint, centeredRect, DEVICE_HALF } from './annotations.js';

/** Metric label metrics, graph units (as LinkRenderer.renderAllMetrics draws them). */
export const METRIC_LINE_HEIGHT = 11;
export const METRIC_PADDING = 1;
export const METRIC_CHAR_WIDTH = 5;  // estimate (8px text); the renderer measures the text

/**
 * Slides along the link: up to METRIC_SLIDES steps each way, towards the
 * source first, each step one label length (along the link) plus a gap, and
 * never further than METRIC_MAX_SHIFT of the link from its middle.
 */
export const METRIC_SLIDES = 4;
export const METRIC_MAX_SHIFT = 0.35;
const SLIDE_GAP = 4;

/** Space kept between a sliding label and the device icon at the end of its link. */
const END_GAP = 4;
/** Space between a label beside its link and the line (half a stroke and a bit). */
const SIDE_GAP = 2;
/** Distances beside the line: just clear of it, then one label height further. */
export const METRIC_SIDE_RINGS = 2;
/** Space kept around a label (graph units), so that labels do not touch. */
export const METRIC_MARGIN = 1;
/** An overlap with another metric label counts ten times: text on text is unreadable. */
const METRIC_WEIGHT = 10;

/**
 * Size {w, h} of a metric label box: `labels` [{label}] one per line; `measure(text)`
 * gives the drawn text width (0 or missing: estimated from the characters).
 */
export function metricLabelSize(labels, measure = null) {
  let tw = 0;
  for (const l of labels) {
    const w = (measure && measure(l.label)) || l.label.length * METRIC_CHAR_WIDTH;
    if (w > tw) tw = w;
  }
  return { w: tw + METRIC_PADDING * 2, h: labels.length * METRIC_LINE_HEIGHT + METRIC_PADDING * 2 };
}

/**
 * Candidate centers of a w x h metric label on a drawn link curve
 * {x1, y1, cx, cy, x2, y2}: the middle of the link first ('middle'), then
 * sliding along the line, one label length at a time, towards the source
 * first ('slide@t', t from 0 at the source), as long as the label stays clear
 * of the device icons at both ends, then beside the line at each of these
 * points, the upper side first ('side-a@t', 'side-b@t'; for a steep link the
 * right side first), then the same one label height further from the line
 * ('side-a2@t', 'side-b2@t').
 */
export function metricCandidates(curve, w, h) {
  const len = Math.hypot(curve.x2 - curve.x1, curve.y2 - curve.y1);
  const mid = curvePoint(curve, 0.5);
  const points = [{ t: 0.5, p: mid }];
  if (len > 0) {
    // One step: the label's length along the link (at the middle) and a gap.
    const step = (Math.abs(mid.tx) * w + Math.abs(mid.ty) * h + SLIDE_GAP) / len;
    for (let k = 1; k <= METRIC_SLIDES && k * step <= METRIC_MAX_SHIFT; k++) {
      for (const t of [0.5 - k * step, 0.5 + k * step]) {
        const p = curvePoint(curve, t);
        // Half the label's extent along the link: the label must not reach the end icons.
        const along = Math.abs(p.tx) * w / 2 + Math.abs(p.ty) * h / 2;
        if (Math.min(t, 1 - t) * len - along < DEVICE_HALF + END_GAP) continue;
        points.push({ t, p });
      }
    }
  }
  const tag = t => Math.round(t * 100) / 100;
  const out = points.map(({ t, p }) => ({ name: t === 0.5 ? 'middle' : `slide@${tag(t)}`, x: p.x, y: p.y }));
  for (let r = 0; r < METRIC_SIDE_RINGS; r++) {
    const ring = r ? String(r + 1) : '';
    for (const { t, p } of points) {
      let nx = -p.ty, ny = p.tx;
      if (Math.abs(ny) >= 0.3 ? ny > 0 : nx < 0) { nx = -nx; ny = -ny; }
      const clear = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + SIDE_GAP + r * (h + SIDE_GAP);
      out.push({ name: `side-a${ring}@${tag(t)}`, x: p.x + nx * clear, y: p.y + ny * clear });
      out.push({ name: `side-b${ring}@${tag(t)}`, x: p.x - nx * clear, y: p.y - ny * clear });
    }
  }
  return out;
}

/**
 * Rectangles indexed on a uniform grid, for overlap queries in constant time
 * on large maps. Overlaps are strict: rectangles that only touch do not overlap.
 */
export class RectIndex {
  constructor(cell = 64) {
    this.cell = cell;
    this.cells = new Map();
    this.rects = [];
    this.seen = [];
    this.query = 0;
  }

  key(i, j) {
    return (i + 0x8000) * 0x10000 + (j + 0x8000);
  }

  /** Adds {left, top, right, bottom, weight?}. */
  insert(r) {
    if (!(r.right > r.left && r.bottom > r.top)) return;
    const idx = this.rects.push(r) - 1;
    this.seen.push(0);
    const c = this.cell;
    const i0 = Math.floor(r.left / c), i1 = Math.floor(r.right / c);
    const j0 = Math.floor(r.top / c), j1 = Math.floor(r.bottom / c);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = this.key(i, j);
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, list = []);
        list.push(idx);
      }
    }
  }

  /** Whether the box l, t, r, b overlaps one of the rectangles. */
  overlaps(l, t, r, b) {
    const c = this.cell;
    const i0 = Math.floor(l / c), i1 = Math.floor(r / c);
    const j0 = Math.floor(t / c), j1 = Math.floor(b / c);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.cells.get(this.key(i, j));
        if (!list) continue;
        for (const idx of list) {
          const o = this.rects[idx];
          if (r > o.left && l < o.right && b > o.top && t < o.bottom) return true;
        }
      }
    }
    return false;
  }

  /** Area the box shares with the rectangles, each counted with its weight (default 1). */
  area(l, t, r, b) {
    const q = ++this.query;
    const c = this.cell;
    const i0 = Math.floor(l / c), i1 = Math.floor(r / c);
    const j0 = Math.floor(t / c), j1 = Math.floor(b / c);
    let area = 0;
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.cells.get(this.key(i, j));
        if (!list) continue;
        for (const idx of list) {
          if (this.seen[idx] === q) continue;
          this.seen[idx] = q;
          const o = this.rects[idx];
          const w = Math.min(r, o.right) - Math.max(l, o.left);
          const h = Math.min(b, o.bottom) - Math.max(t, o.top);
          if (w > 0 && h > 0) area += w * h * (o.weight || 1);
        }
      }
    }
    return area;
  }
}

/**
 * Places metric labels. `items`: [{id, w, h, candidates: [{name, x, y}]}] in
 * drawing order; `obstacles`: rectangles {left, top, right, bottom} the labels
 * must not overlap. Each label takes its first candidate whose box, with a
 * `margin` around it, overlaps no obstacle and no label placed before it. When none is free, the candidate
 * with the least overlap, another metric label counting ten times (the first
 * one on ties, so the nearest to the middle). Returns Map id ->
 * {x, y, w, h, name, free} (`free` false when it had to overlap).
 */
export function placeMetricLabels(items, obstacles = [], margin = METRIC_MARGIN) {
  const index = new RectIndex();
  for (const o of obstacles) index.insert({ left: o.left, top: o.top, right: o.right, bottom: o.bottom });
  const placed = new Map();
  for (const it of items) {
    if (!it.candidates.length) continue;
    const hw = it.w / 2 + margin, hh = it.h / 2 + margin;
    let best = null, free = false;
    for (const c of it.candidates) {
      if (!index.overlaps(c.x - hw, c.y - hh, c.x + hw, c.y + hh)) { best = c; free = true; break; }
    }
    if (!best) {
      let bestArea = Infinity;
      for (const c of it.candidates) {
        const area = index.area(c.x - hw, c.y - hh, c.x + hw, c.y + hh);
        // Smaller by more than rounding noise: on ties, the first one
        if (area < bestArea - 1e-6) { best = c; bestArea = area; }
      }
    }
    placed.set(it.id, { x: best.x, y: best.y, w: it.w, h: it.h, name: best.name, free });
    index.insert({ ...centeredRect(best.x, best.y, it.w, it.h), weight: METRIC_WEIGHT });
  }
  return placed;
}
