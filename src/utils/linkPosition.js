/**
 * Link position - where a graph point falls along a drawn link.
 *
 * Pure geometry (no DOM, no d3). A link is drawn as the quadratic curve
 * `{x1, y1, cx, cy, x2, y2}` from its source to its target (a straight line
 * when the control point is on the segment, a curve for parallel links). The
 * point is projected on the curve; `at` is the length of the curve from the
 * source to that projection divided by the whole length, so 0.5 is the middle
 * of the drawn link whatever its bend.
 */

const STEPS = 64;

function samples(curve) {
  const { x1, y1, cx, cy, x2, y2 } = curve;
  const pts = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const u = 1 - t;
    pts.push({ x: u * u * x1 + 2 * u * t * cx + t * t * x2, y: u * u * y1 + 2 * u * t * cy + t * t * y2 });
  }
  return pts;
}

/**
 * Projects graph point `point` on `curve`. Returns `{at, nearest, distance}`:
 * `at` in [0, 1] from the source, `nearest` 'source' when at <= 0.5 else
 * 'target', `distance` from the point to the curve. Returns null when the
 * point or the curve is not finite. A zero-length link gives at 0.
 */
export function linkPosition(point, curve) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  if (!curve || ![curve.x1, curve.y1, curve.cx, curve.cy, curve.x2, curve.y2].every(Number.isFinite)) return null;

  const pts = samples(curve);
  let total = 0;
  let best = { distance: Infinity, length: 0 };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const len = Math.sqrt(len2);
    let t = len2 === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const distance = Math.hypot(a.x + t * dx - point.x, a.y + t * dy - point.y);
    if (distance < best.distance) best = { distance, length: total + t * len };
    total += len;
  }
  const at = total === 0 ? 0 : Math.max(0, Math.min(1, best.length / total));
  return { at, nearest: at <= 0.5 ? 'source' : 'target', distance: best.distance };
}
