/**
 * Pan - the move of the view that brings a device, a link, a group or a graph
 * point into the part of the container left visible by overlays (panTo), the
 * checks of its options and target, and the box of each kind of target.
 *
 * Pure functions: no DOM, no d3.
 */

import { DEVICE_HALF_SIZE, GROUP_ICON_RADIUS } from './hitTest.js';

export const DEFAULT_PAN_DURATION = 300;
export const DEFAULT_PAN_MARGIN = 24;

const SIDES = ['top', 'right', 'bottom', 'left'];

/**
 * Checks the options of panTo: {animate = true, duration = 300, insets = {},
 * margin = 24, onlyIfHidden = true}. `animate` and `onlyIfHidden` must be
 * booleans, `duration` and `margin` numbers >= 0, `insets` an object whose
 * sides (top, right, bottom, left; missing ones are 0) are numbers >= 0.
 * Anything else throws a TypeError.
 */
export function panOptions(options = {}) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError(`Invalid panTo options '${options}': expected an object`);
  }
  const {
    animate = true,
    duration = DEFAULT_PAN_DURATION,
    insets = {},
    margin = DEFAULT_PAN_MARGIN,
    onlyIfHidden = true,
  } = options;
  for (const [name, value] of [['animate', animate], ['onlyIfHidden', onlyIfHidden]]) {
    if (typeof value !== 'boolean') {
      throw new TypeError(`Invalid panTo ${name} '${value}': expected true or false`);
    }
  }
  for (const [name, value] of [['duration', duration], ['margin', margin]]) {
    if (!isLength(value)) {
      throw new TypeError(`Invalid panTo ${name} '${value}': expected a number >= 0`);
    }
  }
  if (insets === null || typeof insets !== 'object' || Array.isArray(insets)) {
    throw new TypeError(`Invalid panTo insets '${insets}': expected an object {top, right, bottom, left}`);
  }
  const checked = {};
  for (const side of SIDES) {
    const value = insets[side] === undefined ? 0 : insets[side];
    if (!isLength(value)) {
      throw new TypeError(`Invalid panTo insets.${side} '${value}': expected a number >= 0`);
    }
    checked[side] = value;
  }
  return { animate, duration, insets: checked, margin, onlyIfHidden };
}

function isLength(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Checks the target of panTo: a non-empty id (string) or a graph point {x, y}
 * with finite numbers. Anything else throws a TypeError.
 */
export function checkPanTarget(target) {
  if (typeof target === 'string' && target !== '') return;
  if (target && typeof target === 'object' && Number.isFinite(target.x) && Number.isFinite(target.y)) return;
  throw new TypeError(`Invalid panTo target '${target}': expected a device, link or group id, or a graph point {x, y}`);
}

/**
 * The box to bring into view for a target, in graph units: {x1, y1, x2, y2}.
 * Null when the target has no position yet (the layout has not placed it).
 *
 * - {x, y}: that point;
 * - device id: its 46 x 46 frame, or the icon of the collapsed group hiding it;
 * - link id: the middle of the line between its drawn ends (a device, or the
 *   icon of the collapsed group hiding it); the whole link may be too long to fit;
 * - group id: the icon of a collapsed group, the center of an expanded one.
 *
 * An id is looked up as a device, then a link, then a group; an unknown id
 * throws an Error, like the other methods given an id not on the map.
 * `endpoint(device)` gives where a device is drawn ({type: 'device' | 'group',
 * x, y}), `centroid(group)` the center of a group's icon.
 */
export function panTargetBox(target, { model, endpoint, centroid }) {
  if (typeof target !== 'string') return box(target, 0);
  const device = model.devices.get(target);
  if (device) {
    const at = endpoint(device);
    return box(at, at.type === 'group' ? GROUP_ICON_RADIUS : DEVICE_HALF_SIZE);
  }
  const link = model.links.get(target);
  if (link) {
    const a = endpoint(link.sourceDevice);
    const b = endpoint(link.targetDevice);
    return box({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 0);
  }
  const group = model.groups.get(target);
  if (group) {
    const collapsed = model.collapsedGroups.has(group.id);
    return box(centroid(group), collapsed ? GROUP_ICON_RADIUS : 0);
  }
  throw new Error(`Invalid panTo target '${target}': no device, link or group with this id`);
}

function box(point, half) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  return { x1: point.x - half, y1: point.y - half, x2: point.x + half, y2: point.y + half };
}

/**
 * The zoom transform {x, y, k} that brings `box` (graph units) inside the
 * visible area of a `width` x `height` view: the view minus `insets` (px on
 * each side), with `margin` px kept between the box and the edges of that area.
 * The zoom (k) never changes. With onlyIfHidden, each axis moves by the
 * smallest amount that brings the box in, and not at all when it is already
 * in; without it, the box is centered in the visible area. On an axis where
 * the box and its margins do not fit, the box is centered.
 * Null when there is no move to make, or no visible area (a zero-size view,
 * insets covering it all).
 */
export function panTransform(box, transform, width, height, { insets, margin = DEFAULT_PAN_MARGIN, onlyIfHidden = true }) {
  if (!box || !transform || !(width > 0) || !(height > 0)) return null;
  const { k } = transform;
  const dx = axisMove(box.x1 * k + transform.x, box.x2 * k + transform.x,
    insets.left, width - insets.right, margin, onlyIfHidden);
  const dy = axisMove(box.y1 * k + transform.y, box.y2 * k + transform.y,
    insets.top, height - insets.bottom, margin, onlyIfHidden);
  if (dx === null || dy === null) return null;
  // Below half a pixel the move would not show: no zoom event for nothing.
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
  return { x: transform.x + dx, y: transform.y + dy, k };
}

/**
 * The move along one axis that brings [start, end] (view px) inside
 * [low + margin, high - margin]. Null when [low, high] is empty.
 */
function axisMove(start, end, low, high, margin, onlyIfHidden) {
  if (!(high > low)) return null;
  const center = () => (low + high) / 2 - (start + end) / 2;
  if (!onlyIfHidden) return center();
  if (end - start + margin * 2 > high - low) return center();
  if (start < low + margin) return low + margin - start;
  if (end > high - margin) return high - margin - end;
  return 0;
}
