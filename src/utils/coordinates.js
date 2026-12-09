/**
 * Coordinates - conversion between screen and graph coordinates.
 *
 * Screen coordinates are viewport (client) coordinates, the same space as
 * `MouseEvent.clientX/clientY` and `getBoundingClientRect()`.
 * Graph coordinates are the coordinates of devices (`device.x/y`, `position`),
 * before the zoom/pan transform is applied.
 *
 * Pure functions: no DOM, no d3. `origin` is the top-left corner of the SVG in
 * screen coordinates (`{left, top}`), `transform` is a zoom transform
 * (`{x, y, k}`, as a d3 ZoomTransform).
 */

function checkPoint(point, name) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new TypeError(`NetMap: ${name} expects a point {x, y} with finite numbers`);
  }
}

function checkFrame(origin, transform) {
  if (!origin || !Number.isFinite(origin.left) || !Number.isFinite(origin.top)) {
    throw new TypeError('NetMap: origin must be {left, top} with finite numbers');
  }
  if (!transform || !Number.isFinite(transform.x) || !Number.isFinite(transform.y)
      || !Number.isFinite(transform.k) || transform.k <= 0) {
    throw new TypeError('NetMap: transform must be {x, y, k} with finite numbers and k > 0');
  }
}

export function screenToGraph(point, origin, transform) {
  checkPoint(point, 'screenToGraph');
  checkFrame(origin, transform);
  return {
    x: (point.x - origin.left - transform.x) / transform.k,
    y: (point.y - origin.top - transform.y) / transform.k,
  };
}

export function graphToScreen(point, origin, transform) {
  checkPoint(point, 'graphToScreen');
  checkFrame(origin, transform);
  return {
    x: point.x * transform.k + transform.x + origin.left,
    y: point.y * transform.k + transform.y + origin.top,
  };
}
