/**
 * Hit test - which device, collapsed group or link is drawn at a graph point.
 *
 * Pure geometry (no DOM, no d3): the view passes what it draws, in drawing
 * order (first drawn first), and the point in graph coordinates. The topmost
 * shape wins, in the drawing order of the layers: collapsed group icons, then
 * devices, then links.
 *
 * Hit areas, in graph units (they scale with the zoom like the drawing):
 * - device: the 46 x 46 square of the selection frame around its center
 *   (the 40 x 40 icon and its status dot); the label is not part of it;
 * - collapsed group: the 24 radius circle of its icon;
 * - link: within 6 of its line or curve, the invisible 12 wide hover stroke
 *   that takes the link clicks.
 */

export const DEVICE_HALF_SIZE = 23;
export const GROUP_ICON_RADIUS = 24;
export const LINK_TOLERANCE = 6;

const CURVE_STEPS = 32;

function isPoint(p) {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

function distanceToSegment(p, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - ax) * dx + (p.y - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx - p.x;
  const y = ay + t * dy - p.y;
  return Math.sqrt(x * x + y * y);
}

/**
 * Distance from `p` to a link drawn as the quadratic curve
 * `{x1, y1, cx, cy, x2, y2}` (a straight line when the control point is on the
 * segment), measured on the curve cut in CURVE_STEPS straight pieces.
 */
export function distanceToCurve(p, curve) {
  const { x1, y1, cx, cy, x2, y2 } = curve;
  let best = Infinity;
  let px = x1;
  let py = y1;
  for (let i = 1; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS;
    const u = 1 - t;
    const x = u * u * x1 + 2 * u * t * cx + t * t * x2;
    const y = u * u * y1 + 2 * u * t * cy + t * t * y2;
    best = Math.min(best, distanceToSegment(p, px, py, x, y));
    px = x;
    py = y;
  }
  return best;
}

/**
 * Returns `{type: 'group' | 'device' | 'link', id}` for the topmost shape at
 * graph point `point`, or null. `scene` holds the drawn shapes in drawing order:
 * `groups` and `devices` as `{id, x, y}` (centers), `links` as `{id, curve}`.
 * Shapes with non-finite coordinates are skipped.
 */
export function hitTestGraph(point, { groups = [], devices = [], links = [] } = {}) {
  if (!isPoint(point)) {
    throw new TypeError('NetMap: hitTest expects a point {x, y} with finite numbers');
  }
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!isPoint(g)) continue;
    if (Math.hypot(point.x - g.x, point.y - g.y) <= GROUP_ICON_RADIUS) {
      return { type: 'group', id: g.id };
    }
  }
  for (let i = devices.length - 1; i >= 0; i--) {
    const d = devices[i];
    if (!isPoint(d)) continue;
    if (Math.abs(point.x - d.x) <= DEVICE_HALF_SIZE && Math.abs(point.y - d.y) <= DEVICE_HALF_SIZE) {
      return { type: 'device', id: d.id };
    }
  }
  for (let i = links.length - 1; i >= 0; i--) {
    const l = links[i];
    const c = l.curve;
    if (!c || ![c.x1, c.y1, c.cx, c.cy, c.x2, c.y2].every(Number.isFinite)) continue;
    if (distanceToCurve(point, c) <= LINK_TOLERANCE) {
      return { type: 'link', id: l.id };
    }
  }
  return null;
}

/**
 * Every device position, `{id: {x, y}}`, from devices `{id, x, y}`. Devices
 * without a finite position yet (force layout not started) are left out.
 */
export function collectPositions(devices) {
  const positions = {};
  for (const d of devices) {
    if (Number.isFinite(d.x) && Number.isFinite(d.y)) positions[d.id] = { x: d.x, y: d.y };
  }
  return positions;
}
