/**
 * Annotations - small labelled markers attached to a device or to a point along
 * a link, drawn in the zoomed SVG. This module is pure (no DOM): it checks the
 * annotations given to setAnnotations(), builds the candidate positions around a
 * device or along a link, the rectangles of the labels already on the map
 * (obstacles), and places each annotation on the first candidate that overlaps
 * no obstacle and no annotation placed before it.
 *
 * Badges are sized in pixels at zoom 1 (ANNOTATION_HEIGHT...). Zoomed out, they
 * follow the map down to a readable minimum (annotationUnit: drawn at scale
 * max(k, minScale)); zoomed in, they keep their size on screen. Placement works
 * in graph units: a badge of w x h pixels takes w x h * unit graph units, so it
 * is computed again whenever the unit changes (below the minimum or above 1).
 */

import { LabelPositioner } from './LabelPositioner.js';

/** Built-in icons (24 x 24 viewBox, stroked with the text colour). */
export const ANNOTATION_ICONS = {
  pin: 'M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z',
  cross: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7',
  warning: 'M12 3L2 20h20zM12 10v4.5M12 17.5v.5',
};

/** Badge metrics, pixels at zoom 1 (see annotationUnit for other zooms). */
export const ANNOTATION_HEIGHT = 18;
export const ANNOTATION_PADDING_X = 7;
export const ANNOTATION_ICON_SIZE = 11;
export const ANNOTATION_ICON_GAP = 3;
export const ANNOTATION_CHAR_WIDTH = 7;  // estimate, 11px bold (ANNOTATION_FONT_SIZE); the renderer measures the text
export const DEFAULT_LINK_AT = 0.5;

/** Font size of the badge text at zoom 1 (pixels, .netmap-annotation-text in netmap.css). */
export const ANNOTATION_FONT_SIZE = 11;
/** The badge text is never drawn smaller than this on screen by default (pixels). */
export const ANNOTATION_MIN_TEXT_PX = 9;
/**
 * Smallest scale a badge is drawn at on screen, by default: the scale at which
 * its text is ANNOTATION_MIN_TEXT_PX (9 / 11, about 0.82: an 18 px badge is
 * 14.7 px high, its text 9 px). A map fitted on a phone (zoom 0.25 to 0.5) is
 * then not covered by badges three times the size of its routers, and the text
 * stays readable (decision N4-2, C2-B-2).
 */
export const ANNOTATION_MIN_SCALE = ANNOTATION_MIN_TEXT_PX / ANNOTATION_FONT_SIZE;

/**
 * The annotationMinScale option: a number in (0, 1], or null when absent (the
 * scale that keeps the badge text at ANNOTATION_MIN_TEXT_PX, minScaleForFont).
 */
export function annotationMinScaleOption(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1) {
    throw new TypeError(`Invalid annotationMinScale: ${String(value)} (expected a number in (0, 1])`);
  }
  return value;
}

/**
 * The default minimum scale for a badge text of `fontSize` pixels at zoom 1 (as
 * drawn, netmap.css or the page's own CSS): the text is never drawn under
 * ANNOTATION_MIN_TEXT_PX on screen. A font smaller than that gives a scale
 * above 1: the badges are then drawn larger than their CSS size at any zoom.
 */
export function minScaleForFont(fontSize) {
  if (!(fontSize > 0)) return ANNOTATION_MIN_SCALE;
  return ANNOTATION_MIN_TEXT_PX / fontSize;
}

/**
 * Size, in graph units, of one badge pixel at zoom `k`. A badge is drawn at the
 * screen scale max(min(k, 1), minScale): from minScale to 1 it scales with the
 * map (unit 1, the same size in graph units as at zoom 1); zoomed out further it
 * stops shrinking at minScale; zoomed in it keeps its size on screen. A
 * minScale above 1 (a badge font under 9 px, minScaleForFont) draws the badges
 * at that scale at every zoom.
 */
export function annotationUnit(k, minScale = ANNOTATION_MIN_SCALE) {
  if (!(k > 0)) return 1;
  return Math.max(Math.min(k, 1), minScale) / k;
}

/**
 * The HTML overlays drawn over the map (control bar, legend) as obstacles in
 * graph units. `rects`: their client rectangles {left, top, right, bottom};
 * `origin`: the client position {left, top} of the SVG; `transform`: the zoom
 * {x, y, k}. Empty rectangles (hidden overlays) are left out.
 */
export function overlayObstacles(rects, origin, transform) {
  const { x, y, k } = transform;
  const out = [];
  for (const r of rects) {
    if (!(r.right > r.left) || !(r.bottom > r.top)) continue;
    out.push({
      kind: 'overlay',
      left: (r.left - origin.left - x) / k,
      top: (r.top - origin.top - y) / k,
      right: (r.right - origin.left - x) / k,
      bottom: (r.bottom - origin.top - y) / k,
    });
  }
  return out;
}

/** Half size of the box a candidate keeps clear around a device icon. */
export const DEVICE_HALF = 20;
/** Half size of the drawn part of a device icon (28 x 28 in its 40 x 40 box, icons/devices.js). */
export const DEVICE_ICON_HALF = 14;
/** Half size of a collapsed group icon (circle r=24). */
export const GROUP_ICON_HALF = 24;
/** Space (pixels) between the anchor's box and an annotation. */
const GAP = 2;
/** Distances from a link line. */
export const LINK_RINGS = 4;

const ON_KEYS = new Set(['device', 'link', 'at']);
const KEYS = new Set(['id', 'on', 'text', 'color', 'textColor', 'icon', 'offset']);

function fail(id, message) {
  throw new TypeError(`Invalid annotation${id !== undefined ? ` '${id}'` : ''}: ${message}`);
}

function optionalString(a, key) {
  const v = a[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v === '') fail(a.id, `${key} must be a non-empty string`);
  return v;
}

/**
 * Checks one annotation and returns its normalized copy:
 * {id, on: {device} | {link, at}, text, color, textColor, icon, offset}
 * (color, textColor, icon and offset are null when not given; at defaults to
 * 0.5). Anything malformed throws a TypeError.
 */
export function normalizeAnnotation(a) {
  if (a === null || typeof a !== 'object' || Array.isArray(a)) fail(undefined, 'expected an object');
  if (typeof a.id !== 'string' || a.id === '') fail(undefined, 'id must be a non-empty string');
  for (const k of Object.keys(a)) if (!KEYS.has(k)) fail(a.id, `unknown key '${k}'`);

  const on = a.on;
  if (on === null || typeof on !== 'object' || Array.isArray(on)) fail(a.id, 'on must be {device} or {link, at}');
  for (const k of Object.keys(on)) if (!ON_KEYS.has(k)) fail(a.id, `unknown key 'on.${k}'`);
  const hasDevice = on.device !== undefined;
  const hasLink = on.link !== undefined;
  if (hasDevice === hasLink) fail(a.id, 'on must name exactly one device or one link');
  let target;
  if (hasDevice) {
    if (typeof on.device !== 'string' || on.device === '') fail(a.id, 'on.device must be a non-empty string');
    if (on.at !== undefined) fail(a.id, 'on.at only applies to a link');
    target = { device: on.device };
  } else {
    if (typeof on.link !== 'string' || on.link === '') fail(a.id, 'on.link must be a non-empty string');
    const at = on.at === undefined ? DEFAULT_LINK_AT : on.at;
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0 || at > 1) fail(a.id, 'on.at must be a number from 0 to 1');
    target = { link: on.link, at };
  }

  const text = a.text === undefined || a.text === null ? '' : a.text;
  if (typeof text !== 'string') fail(a.id, 'text must be a string');
  const icon = optionalString(a, 'icon');
  if (icon !== null && !Object.hasOwn(ANNOTATION_ICONS, icon)) {
    fail(a.id, `unknown icon '${icon}' (expected ${Object.keys(ANNOTATION_ICONS).join(', ')})`);
  }
  if (text === '' && icon === null) fail(a.id, 'needs a text or an icon');

  let offset = null;
  if (a.offset !== undefined && a.offset !== null) {
    const o = a.offset;
    if (typeof o !== 'object' || !Number.isFinite(o.x) || !Number.isFinite(o.y)) {
      fail(a.id, 'offset must be {x, y} with finite numbers');
    }
    offset = { x: o.x, y: o.y };
  }

  return {
    id: a.id,
    on: target,
    text,
    color: optionalString(a, 'color'),
    textColor: optionalString(a, 'textColor'),
    icon,
    offset,
  };
}

/** Checks a list for setAnnotations(): an array of annotations with unique ids. */
export function normalizeAnnotations(list) {
  if (!Array.isArray(list)) throw new TypeError('Invalid annotations: expected an array');
  const seen = new Set();
  return list.map((a) => {
    const n = normalizeAnnotation(a);
    if (seen.has(n.id)) fail(n.id, 'duplicate id');
    seen.add(n.id);
    return n;
  });
}

/** A deep copy of a normalized annotation (what getAnnotations() hands out). */
export function copyAnnotation(a) {
  return { ...a, on: { ...a.on }, offset: a.offset ? { ...a.offset } : null };
}

/**
 * Badge size {w, h} in pixels. `textWidth` is the measured text width; without
 * it, the width is estimated from the number of characters.
 */
export function annotationSize(a, textWidth) {
  const tw = a.text ? (textWidth > 0 ? textWidth : a.text.length * ANNOTATION_CHAR_WIDTH) : 0;
  const iw = a.icon ? ANNOTATION_ICON_SIZE : 0;
  const gap = tw && iw ? ANNOTATION_ICON_GAP : 0;
  // An icon alone sits in a circle.
  const padding = tw ? ANNOTATION_PADDING_X : (ANNOTATION_HEIGHT - ANNOTATION_ICON_SIZE) / 2;
  const w = Math.max(ANNOTATION_HEIGHT, tw + iw + gap + padding * 2);
  return { w, h: ANNOTATION_HEIGHT };
}

/** How far (in badge heights) the search goes from the anchor before giving up. */
export const SEARCH_HEIGHTS = 3;

/**
 * Candidate centers around a device (or a collapsed group icon) at (x, y), for a
 * w x h badge (graph units). First the eight preferred positions next to the
 * device: top-right, top-left, right, left, bottom-right, bottom-left, top,
 * bottom. Then a grid around it (steps of half the badge size), nearest first,
 * up to SEARCH_HEIGHTS badge heights from the device, so a gap between labels a
 * little further away is found. Each one keeps the box of half size `half`
 * (graph units) around the anchor clear, like the device label positions of
 * LabelPositioner keep the icon clear. `unit` is the size of a screen pixel in
 * graph units; the grid candidates are named by their offset in pixels.
 * `withGrid` false gives the eight preferred positions only; `heights` sets how
 * far the grid goes (SEARCH_HEIGHTS badge heights by default), `fromHeights`
 * where it starts (the ring beyond an earlier search).
 */
export function deviceCandidates(x, y, w, h, half = DEVICE_HALF, unit = 1, withGrid = true, heights = SEARCH_HEIGHTS, fromHeights = 0) {
  const e = half + GAP * unit;   // distance from the anchor to the badge's near edge
  const c = half * 0.6;          // corner: the near side edge, past the label center
  const out = [
    { name: 'top-right-0', x: x + c + w / 2, y: y - e - h / 2 },
    { name: 'top-left-0', x: x - c - w / 2, y: y - e - h / 2 },
    { name: 'right-0', x: x + e + w / 2, y },
    { name: 'left-0', x: x - e - w / 2, y },
    { name: 'bottom-right-0', x: x + c + w / 2, y: y + e + h / 2 },
    { name: 'bottom-left-0', x: x - c - w / 2, y: y + e + h / 2 },
    { name: 'top-0', x, y: y - e - h / 2 },
    { name: 'bottom-0', x, y: y + e + h / 2 },
  ];
  if (!withGrid) return out;
  const reach = heights * h;
  const sx = w / 2, sy = h / 2;
  const nx = Math.ceil((e + w / 2 + reach) / sx), ny = Math.ceil((e + h / 2 + reach) / sy);
  const grid = [];
  for (let i = -nx; i <= nx; i++) {
    for (let j = -ny; j <= ny; j++) {
      const dx = i * sx, dy = j * sy;
      // Gap between the badge and the anchor's box, along each axis.
      const gx = Math.abs(dx) - w / 2 - half, gy = Math.abs(dy) - h / 2 - half;
      if (gx < GAP * unit && gy < GAP * unit) continue;          // over the device
      const d = Math.hypot(Math.max(gx, 0), Math.max(gy, 0));
      if (d > reach || (fromHeights && d <= fromHeights * h)) continue;
      grid.push({ d, up: dy, name: `around${Math.round(dx / unit)},${Math.round(dy / unit)}`, x: x + dx, y: y + dy });
    }
  }
  grid.sort((a, b) => a.d - b.d || a.up - b.up);
  for (const g of grid) out.push({ name: g.name, x: g.x, y: g.y });
  return out;
}

/**
 * The eight preferred positions around a device, pulled in so that the badge
 * overlaps the edge of the device icon (a quarter of its box): the last resort
 * that keeps a badge on its device when everything around is taken.
 */
export function hugCandidates(x, y, w, h, half = DEVICE_HALF, unit = 1) {
  return deviceCandidates(x, y, w, h, half / 2, unit, false).map(c => ({ ...c, name: c.name.replace(/-0$/, '-hug') }));
}

/** Point and unit tangent at parameter t of a drawn link curve {x1, y1, cx, cy, x2, y2}. */
export function curvePoint(curve, t) {
  const { x1, y1, cx, cy, x2, y2 } = curve;
  const u = 1 - t;
  const x = u * u * x1 + 2 * u * t * cx + t * t * x2;
  const y = u * u * y1 + 2 * u * t * cy + t * t * y2;
  let tx = 2 * u * (cx - x1) + 2 * t * (x2 - cx);
  let ty = 2 * u * (cy - y1) + 2 * t * (y2 - cy);
  let len = Math.hypot(tx, ty);
  if (len === 0) { tx = x2 - x1; ty = y2 - y1; len = Math.hypot(tx, ty); }
  if (len === 0) return { x, y, tx: 1, ty: 0 };
  return { x, y, tx: tx / len, ty: ty / len };
}

const LINK_SHIFTS = [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32, 0.4, -0.4];

/**
 * Candidate centers along a link curve around `at` (0 = source end), for a
 * w x h badge: beside the line at `at`, first on the upper side (the right side
 * of a steep link), then the other side, then sliding along the link
 * (+-0.08 up to +-0.4, kept within the link), then the same further from the
 * line (LINK_RINGS distances, one badge height apart). A badge beside the line
 * just clears it. Sizes in graph units, `unit` the size of a screen pixel.
 */
export function linkCandidates(curve, at, w, h, unit = 1) {
  const out = [];
  const ts = [];
  for (const s of LINK_SHIFTS) {
    const t = Math.min(1, Math.max(0, at + s));
    if (!ts.includes(t)) ts.push(t);
  }
  for (let r = 0; r < LINK_RINGS; r++) {
    for (const t of ts) {
      const p = curvePoint(curve, t);
      let nx = -p.ty, ny = p.tx;
      // Upper side first; for a steep link (normal within 17 degrees of
      // horizontal), the right side first.
      if (Math.abs(ny) >= 0.3 ? ny > 0 : nx < 0) { nx = -nx; ny = -ny; }
      const clear = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + (GAP + 1) * unit + r * (h + 2 * unit);
      out.push({ name: `side-a-${r}@${t}`, x: p.x + nx * clear, y: p.y + ny * clear });
      out.push({ name: `side-b-${r}@${t}`, x: p.x - nx * clear, y: p.y - ny * clear });
    }
  }
  return out;
}

/** Rectangle {left, top, right, bottom} of a w x h box centered on (x, y). */
export function centeredRect(x, y, w, h) {
  return { left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 };
}

/** Area shared by two rectangles (0 when they only touch). */
export function overlapArea(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

function inflate(r, m) {
  return { left: r.left - m, top: r.top - m, right: r.right + m, bottom: r.bottom + m };
}

/** A badge hidden under another one is unreadable: that overlap counts ten times. */
const BADGE_WEIGHT = 10;

/**
 * Places annotations. `items`: [{id, w, h, candidates: [{name, x, y}], forced}]
 * where forced = {x, y} (an offset) bypasses the search. Forced items are placed
 * first, then the others in order: each takes the first candidate whose box
 * (with a `margin`, graph units) overlaps no obstacle rectangle and no annotation
 * placed before it. When every candidate overlaps something, a badge never goes
 * on another badge if a candidate touching none exists: among those, the one
 * with the least label area (first on ties); else the least overlap, a badge
 * counting ten times. Returns Map id -> {x, y, w, h, name, free}
 * (`name` 'offset' for a forced one, `free` false when it had to overlap).
 */
export function placeAnnotations(items, obstacles = [], margin = 1) {
  const placed = new Map();
  const boxes = [];   // badges placed so far
  for (const it of items) {
    if (!it.forced) continue;
    placed.set(it.id, { x: it.forced.x, y: it.forced.y, w: it.w, h: it.h, name: 'offset', free: true });
    boxes.push(centeredRect(it.forced.x, it.forced.y, it.w, it.h));
  }
  let devices = null;   // device boxes, for the attribution
  const lines = [];     // leader lines drawn so far
  for (const it of items) {
    if (it.forced || !it.candidates.length) continue;
    if (it.target) {
      if (!devices) devices = obstacles.filter(o => o.kind === 'device');
      const best = placeAttributed(it, obstacles, devices, boxes, lines, margin);
      placed.set(it.id, best);
      boxes.push(centeredRect(best.x, best.y, it.w, it.h));
      if (best.leader) lines.push(best.leader);
      continue;
    }
    const hw = it.w / 2 + margin, hh = it.h / 2 + margin;
    // Only the obstacles within reach of the candidates matter: flat arrays.
    let rl = Infinity, rt = Infinity, rr = -Infinity, rb = -Infinity;
    for (const c of it.candidates) {
      if (c.x - hw < rl) rl = c.x - hw;
      if (c.x + hw > rr) rr = c.x + hw;
      if (c.y - hh < rt) rt = c.y - hh;
      if (c.y + hh > rb) rb = c.y + hh;
    }
    const reach = { left: rl, top: rt, right: rr, bottom: rb };
    const labels = flatten(obstacles.filter(o => overlapArea(o, reach) > 0));
    const badges = flatten(boxes.filter(o => overlapArea(o, reach) > 0));

    // First pass: the first free candidate (stops at the first overlap).
    let best = null, bestArea = Infinity;
    for (const c of it.candidates) {
      const l = c.x - hw, r = c.x + hw, t = c.y - hh, b = c.y + hh;
      if (!touches(badges, l, t, r, b) && !touches(labels, l, t, r, b)) { best = c; bestArea = 0; break; }
    }
    // None free: among the candidates that touch no other badge, the one that
    // overlaps the least label area (first on ties, so the nearest); when every
    // candidate touches a badge, the least overlap with badges counting ten times.
    if (!best) {
      let fallback = null, fallbackArea = Infinity;
      for (const c of it.candidates) {
        const l = c.x - hw, r = c.x + hw, t = c.y - hh, b = c.y + hh;
        if (!touches(badges, l, t, r, b)) {
          const area = areaSum(labels, l, t, r, b, bestArea);
          if (area < bestArea) { best = c; bestArea = area; }
        } else if (!best) {
          const area = areaSum(badges, l, t, r, b, Infinity) * BADGE_WEIGHT + areaSum(labels, l, t, r, b, Infinity);
          if (area < fallbackArea) { fallback = c; fallbackArea = area; }
        }
      }
      if (!best) { best = fallback; bestArea = fallbackArea; }
    }
    placed.set(it.id, { x: best.x, y: best.y, w: it.w, h: it.h, name: best.name, free: bestArea === 0 });
    boxes.push(centeredRect(best.x, best.y, it.w, it.h));
  }
  return placed;
}

/** Gap between two rectangles (0 when they touch or overlap). */
export function rectGap(a, b) {
  return Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));
}

/** Distance from a point to a rectangle (0 inside). */
function pointGap(x, y, r) {
  return Math.hypot(Math.max(0, r.left - x, x - r.right), Math.max(0, r.top - y, y - r.bottom));
}

const CURVE_SAMPLES = 24;

/**
 * Gap from a badge box to its target: the box of its device, or the drawn curve
 * of its link (sampled).
 */
export function targetGap(rect, target) {
  if (target.kind === 'device') return rectGap(rect, target.box);
  if (!target.samples) {
    target.samples = [];
    for (let i = 0; i <= CURVE_SAMPLES; i++) target.samples.push(curvePoint(target.curve, i / CURVE_SAMPLES));
  }
  let best = Infinity;
  for (const p of target.samples) {
    const g = pointGap(p.x, p.y, rect);
    if (g < best) best = g;
  }
  return best;
}

/**
 * Whether a badge box reads as the badge of its target: strictly nearer (box to
 * box) its own device, or its link, than any other device box in `others`.
 */
export function attributable(rect, target, others) {
  const own = targetGap(rect, target);
  for (const o of others) if (rectGap(rect, o) <= own) return false;
  return true;
}

/**
 * Whether an obstacle may be covered by the badge of `target` when no free
 * spot is next to it: the target's own icon and label, and the crosses of
 * excluded links (small marks; the badge stays readable on top of them).
 */
export function softObstacle(o, target) {
  if (o.kind === 'state-mark') return true;
  return target.kind === 'device' && o.id === target.id && (o.kind === 'device' || o.kind === 'device-label');
}

/** How far (badge heights) the search for a spot with a leader line goes. */
export const LEADER_SEARCH_HEIGHTS = 12;

/** Whether the segment {x1, y1, x2, y2} crosses the rectangle (Liang-Barsky). */
export function segmentHitsRect(seg, r) {
  let t0 = 0, t1 = 1;
  const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, seg.x1 - r.left) && clip(dx, r.right - seg.x1) && clip(-dy, seg.y1 - r.top) && clip(dy, r.bottom - seg.y1) && t1 > t0;
}

/** Point where the segment from the center of `r` toward (x, y) leaves `r`. */
function rectExit(r, x, y) {
  const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
  const dx = x - cx, dy = y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const sx = dx ? ((dx > 0 ? r.right : r.left) - cx) / dx : Infinity;
  const sy = dy ? ((dy > 0 ? r.bottom : r.top) - cy) / dy : Infinity;
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}

/**
 * The leader line of a badge at `c` (w x h) to its target: from the edge of the
 * badge to the edge of its drawn device icon, or to its link point. Null when
 * they touch.
 */
export function leaderLine(c, w, h, target, point) {
  const badge = centeredRect(c.x, c.y, w, h);
  let end;
  if (target.kind === 'device') {
    // The edge of the drawn icon, inside the device box
    const b = target.box, cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    end = rectExit(centeredRect(cx, cy, 2 * DEVICE_ICON_HALF, 2 * DEVICE_ICON_HALF), c.x, c.y);
  } else {
    end = { x: point.x, y: point.y };
  }
  const start = rectExit(badge, end.x, end.y);
  if (Math.hypot(end.x - start.x, end.y - start.y) < 1e-9) return null;
  if (end.x >= badge.left && end.x <= badge.right && end.y >= badge.top && end.y <= badge.bottom) return null;
  return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
}

/**
 * Placement of one badge with a target ({kind: 'device', id, box} or {kind:
 * 'link', curve, ends: [device ids]}, `point` its anchor point). Two rules:
 * a badge never overlaps another badge (nor a leader line); and it reads as
 * the badge of its target, by being nearer it than any other device by at
 * least `it.attributionGap` (graph units; ends of its link excepted), or by a
 * leader line. In order, the first of:
 * 1. an adjacent candidate (the first `adjacent` ones) that is free and nearer;
 * 2. another free and nearer candidate at most one badge height from it;
 * 3. an adjacent candidate touching only soft obstacles (its own label or icon,
 *    an exclusion cross), nearer (not free);
 * 4. a `hug` candidate (over the edge of its own icon), the same (not free);
 * 5. the nearest spot touching no badge, no line and no hard obstacle (soft ones
 *    allowed), up to LEADER_SEARCH_HEIGHTS badge heights away, whose leader line
 *    to its target crosses no badge: drawn with that line (`leader`);
 * 6. overload (no such spot): the least overlapping candidate, a badge counting
 *    ten times, with a leader line when it is not next to its target.
 */
function placeAttributed(it, obstacles, devices, boxes, lines, margin) {
  const target = it.target;
  const hw = it.w / 2 + margin, hh = it.h / 2 + margin;
  // The obstacles, badges and other devices within reach of some candidates.
  const scope = (cands) => {
    let rl = Infinity, rt = Infinity, rr = -Infinity, rb = -Infinity;
    for (const c of cands) {
      if (c.x - hw < rl) rl = c.x - hw;
      if (c.x + hw > rr) rr = c.x + hw;
      if (c.y - hh < rt) rt = c.y - hh;
      if (c.y + hh > rb) rb = c.y + hh;
    }
    const hardList = [], softList = [];
    for (const o of obstacles) {
      if (o.right <= rl || o.left >= rr || o.bottom <= rt || o.top >= rb) continue;
      (softObstacle(o, target) ? softList : hardList).push(o);
    }
    const reach = { left: rl, top: rt, right: rr, bottom: rb };
    const badgeList = boxes.filter(o => overlapArea(o, reach) > 0);
    return { hard: flatten(hardList), soft: flatten(softList), badgeList, badges: flatten(badgeList), reach };
  };
  const near = it.candidates.concat(it.hug || []);
  const nearCtx = scope(near);
  let ctx = nearCtx;
  const ends = new Set(target.kind === 'link' ? target.ends || [] : [target.id]);
  const span = Math.max(ctx.reach.right - ctx.reach.left, ctx.reach.bottom - ctx.reach.top);
  const others = devices.filter(o => !ends.has(o.id) && overlapArea(o, inflate(ctx.reach, span)) > 0);
  const gapMargin = it.attributionGap || 0;

  const rectOf = (c, m) => ({ left: c.x - it.w / 2 - m, top: c.y - it.h / 2 - m, right: c.x + it.w / 2 + m, bottom: c.y + it.h / 2 + m });
  const hits = (flat, r) => touches(flat, r.left, r.top, r.right, r.bottom);
  const onLine = (r) => lines.some(l => segmentHitsRect(l, r));
  const ok = new Map();
  const nearer = (c) => {
    if (!ok.has(c)) {
      const r = rectOf(c, 0), own = targetGap(r, target);
      ok.set(c, others.every(o => rectGap(r, o) >= own + gapMargin));
    }
    return ok.get(c);
  };
  const clearOfBadges = (c) => { const r = rectOf(c, margin); return !hits(ctx.badges, r) && !onLine(r); };
  const free = (c) => { const r = rectOf(c, margin); return !hits(ctx.hard, r) && !hits(ctx.soft, r) && clearOfBadges(c); };
  const softOnly = (c) => !hits(ctx.hard, rectOf(c, 0)) && clearOfBadges(c);
  const done = (c, isFree, leader = null) => ({ x: c.x, y: c.y, w: it.w, h: it.h, name: c.name, free: isFree, leader });
  const close = (c) => targetGap(rectOf(c, 0), target) <= it.h;

  const adjacent = it.candidates.slice(0, it.adjacent ?? 0);
  const rest = it.candidates.slice(it.adjacent ?? 0);
  for (const c of adjacent) if (free(c) && nearer(c)) return done(c, true);
  for (const c of rest) if (free(c) && close(c) && nearer(c)) return done(c, true);
  for (const c of adjacent) if (softOnly(c) && nearer(c)) return done(c, false);
  for (const c of it.hug || []) if (softOnly(c) && nearer(c)) return done(c, false);

  // A spot with a leader line, nearest first, searched out to LEADER_SEARCH_HEIGHTS
  // in two steps (the wider grid includes the nearer one; candidates come
  // nearest first).
  const lineFor = (c) => leaderLine(c, it.w, it.h, target, it.point);
  let far = [];
  const stages = [[0, 0], [SEARCH_HEIGHTS, LEADER_SEARCH_HEIGHTS / 2], [LEADER_SEARCH_HEIGHTS / 2, LEADER_SEARCH_HEIGHTS]];
  for (const [from, heights] of it.far ? stages : [[0, 0]]) {
    // First the near grid (SEARCH_HEIGHTS, already in scope), then the rings beyond
    if (heights) {
      far = it.far(heights, from);
      ctx = scope(far);
    }
    const lineClear = (l) => !l || !ctx.badgeList.some(b => segmentHitsRect(l, b));
    for (const c of heights ? far : rest) {
      if (!softOnly(c)) continue;
      const l = lineFor(c);
      if (lineClear(l)) return done(c, false, l);
    }
  }

  // Overload (no such spot): among the near candidates, the least overlap, a
  // badge counting ten times.
  let best = null, bestArea = Infinity;
  for (const c of near) {
    const r = rectOf(c, margin);
    const area = areaSum(nearCtx.badges, r.left, r.top, r.right, r.bottom, bestArea / BADGE_WEIGHT) * BADGE_WEIGHT;
    if (area >= bestArea) continue;
    const total = area + areaSum(nearCtx.hard, r.left, r.top, r.right, r.bottom, bestArea - area);
    if (total < bestArea) { best = c; bestArea = total; }
  }
  if (best) {
    const nextTo = adjacent.includes(best) || (it.hug || []).includes(best);
    return done(best, false, nextTo ? null : lineFor(best));
  }
  return done(near[0], false);
}

/** Rectangles as one flat array: left, top, right, bottom, ... */
function flatten(rects) {
  const out = new Float64Array(rects.length * 4);
  rects.forEach((o, i) => { out[i * 4] = o.left; out[i * 4 + 1] = o.top; out[i * 4 + 2] = o.right; out[i * 4 + 3] = o.bottom; });
  return out;
}

/** Whether the box l, t, r, b overlaps one of the flat rectangles. */
function touches(flat, l, t, r, b) {
  for (let i = 0; i < flat.length; i += 4) {
    if (r > flat[i] && l < flat[i + 2] && b > flat[i + 1] && t < flat[i + 3]) return true;
  }
  return false;
}

/** Area the box shares with the flat rectangles, summed (stops once past `stop`). */
function areaSum(flat, l, t, r, b, stop) {
  let area = 0;
  for (let i = 0; i < flat.length; i += 4) {
    const w = Math.min(r, flat[i + 2]) - Math.max(l, flat[i]);
    const h = Math.min(b, flat[i + 3]) - Math.max(t, flat[i + 1]);
    if (w > 0 && h > 0) {
      area += w * h;
      if (area >= stop) return area;
    }
  }
  return area;
}

// --- Obstacles: the labels already drawn, as rectangles in graph units. ---

/** Font sizes (graph units, netmap.css) of the small labels: device, metric, custom link and interface labels. */
export const DEVICE_LABEL_FONT = 11;
export const METRIC_FONT = 8;
export const LINK_LABEL_FONT = 8;
export const INTERFACE_LABEL_FONT = 7;
/**
 * A label drawn smaller than this on screen (font size x zoom, pixels) cannot
 * be read: a badge may cover it rather than stray from its device or link
 * (a map fitted on a phone, C2-B-2). Zooming in makes it an obstacle again.
 */
export const LEGIBLE_TEXT_PX = 4;

/**
 * The obstacles that still matter at zoom `k`: those with a `font` (the small
 * labels) only when legible (font x k >= LEGIBLE_TEXT_PX); icons, group labels,
 * crosses and overlays always.
 */
export function legibleObstacles(obstacles, k) {
  if (!(k > 0)) return obstacles;
  return obstacles.filter(o => !o.font || o.font * k >= LEGIBLE_TEXT_PX);
}

const LABEL_FONTS = [DEVICE_LABEL_FONT, METRIC_FONT, LINK_LABEL_FONT, INTERFACE_LABEL_FONT];

/** Whether a label size turns legible or illegible between zooms `k0` and `k1`. */
export function legibilityChanged(k0, k1) {
  if (!(k0 > 0) || !(k1 > 0)) return k0 !== k1;
  return LABEL_FONTS.some(f => (f * k0 >= LEGIBLE_TEXT_PX) !== (f * k1 >= LEGIBLE_TEXT_PX));
}

const defaultPositioner = new LabelPositioner();

/**
 * Device icons and labels. `devices`: drawn devices {id, name, x, y, _labelPos}
 * (the label position chosen by the device LabelPositioner). The label box uses
 * the positioner's own estimate (charWidth per character, labelHeight), so it
 * is the box the device labels were placed with, unless `measure(text)` gives
 * the drawn text width (the renderer measures it: the estimate is generous).
 */
export function deviceObstacles(devices, positioner = defaultPositioner, measure = null) {
  const out = [];
  for (const d of devices) {
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) continue;
    out.push({ kind: 'device', id: d.id, left: d.x - DEVICE_HALF, top: d.y - DEVICE_HALF, right: d.x + DEVICE_HALF, bottom: d.y + DEVICE_HALF });
    const pos = d._labelPos;
    const name = d.name || '';
    if (!pos || !name) continue;
    const cx = d.x + pos.dx, cy = d.y + pos.dy;
    const width = (measure && measure(name)) || name.length * positioner.charWidth;
    const b = positioner.getLabelBounds(cx, cy, width, pos.anchor);
    out.push({ kind: 'device-label', id: d.id, font: DEVICE_LABEL_FONT, left: b.left, right: b.right, top: cy - positioner.labelHeight * 0.8, bottom: cy + positioner.labelHeight * 0.2 });
  }
  return out;
}

/**
 * Link metric labels, as drawn by LinkRenderer.renderAllMetrics: entries
 * {id, x, y, midX, midY, labels: [{label}]}, centered at (x, y) where
 * LinkRenderer.placeMetrics put them (the middle of the link, midX, midY,
 * without x, y), 5 per character (or `measure(text)`), 11 per line, padding 1.
 */
export function metricObstacles(metrics, measure = null) {
  const out = [];
  for (const m of metrics) {
    if (!m.labels?.length) continue;
    const w = Math.max(...m.labels.map(l => (measure && measure(l.label)) || l.label.length * 5)) + 2;
    const h = m.labels.length * 11 + 2;
    const x = Number.isFinite(m.x) ? m.x : m.midX, y = Number.isFinite(m.y) ? m.y : m.midY;
    out.push({ kind: 'metric', id: m.id, font: METRIC_FONT, ...centeredRect(x, y, w, h) });
  }
  return out;
}

/** Half size of the box kept clear around the cross of an excluded link (cross 5 + stroke). */
export const STATE_MARK_CLEAR = 7;

/** Crosses of excluded links (state 'excluded'): entries {id, x, y}, their center. */
export function stateMarkObstacles(marks) {
  return marks.map(m => ({ kind: 'state-mark', id: m.id, ...centeredRect(m.x, m.y, STATE_MARK_CLEAR * 2, STATE_MARK_CLEAR * 2) }));
}

/** Custom link labels (link.label): entries {id, x, y, width}, 15 high. */
export function linkLabelObstacles(labels) {
  return labels.map(l => ({ kind: 'link-label', id: l.id, font: LINK_LABEL_FONT, ...centeredRect(l.x, l.y, l.width, 15) }));
}

/** Interface labels (shown at all times): entries {id, x, y, width}, 10 high. */
export function interfaceLabelObstacles(labels) {
  return labels.map(l => ({ kind: 'interface-label', id: l.id, font: INTERFACE_LABEL_FONT, ...centeredRect(l.x, l.y, l.width, 10) }));
}

/**
 * Labels of expanded (highlighted) groups, as drawn by GroupRenderer: its
 * label box {minX, minY, maxX, maxY} when given (`box`), else the name
 * (18px bold, 11 per character) centered at (x, y), its baseline at y, and the
 * collapse button right of it when the group is collapsible.
 */
export function groupLabelObstacles(labels) {
  const out = [];
  for (const g of labels) {
    if (g.box) {  // the box the group renderer placed the label with (toggle included)
      out.push({ kind: 'group-label', id: g.id, left: g.box.minX, right: g.box.maxX, top: g.box.minY, bottom: g.box.maxY });
      continue;
    }
    const w = (g.name || '').length * 11;
    out.push({ kind: 'group-label', id: g.id, left: g.x - w / 2, right: g.x + w / 2, top: g.y - 15, bottom: g.y + 4 });
    if (g.collapsible) {
      const bx = g.x + w / 2 + 20, by = g.y - 6;
      out.push({ kind: 'group-label', id: g.id, left: bx - 8, right: bx + 8, top: by - 8, bottom: by + 8 });
    }
  }
  return out;
}

/**
 * Collapsed group icons: the circle (r=24) at (x, y) and, when shown, the name
 * label at (x + dx, y + dy) with its anchor (11px, 7 per character).
 */
export function groupIconObstacles(icons) {
  const out = [];
  for (const g of icons) {
    out.push({ kind: 'group-icon', id: g.id, ...centeredRect(g.x, g.y, GROUP_ICON_HALF * 2, GROUP_ICON_HALF * 2) });
    if (!g.label) continue;
    const { text, dx, dy, anchor } = g.label;
    const cx = g.x + dx, cy = g.y + dy;
    const b = defaultPositioner.getLabelBounds(cx, cy, text.length * 7, anchor);
    out.push({ kind: 'group-label', id: g.id, left: b.left, right: b.right, top: cy - 11, bottom: cy + 3 });
  }
  return out;
}
