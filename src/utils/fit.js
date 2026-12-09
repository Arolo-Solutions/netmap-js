/**
 * Fit - the zoom transform that shows the whole map in the view (fitToView),
 * and the checks of its options and of the autoFit option.
 */

export const DEFAULT_FIT_PADDING = 50;
export const DEFAULT_FIT_DURATION = 500;

/**
 * The transform {x, y, k} that centers `bounds` (the content's bounding box, in
 * graph units) in a `width` x `height` view with `padding` on each side, the
 * scale capped at `maxScale`. Null when there is nothing to fit (empty content)
 * or no room to fit it in (a hidden or zero-size view).
 */
export function fitTransform(bounds, width, height, { padding = DEFAULT_FIT_PADDING, maxScale = 4 } = {}) {
  if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) return null;
  if (!(width > 0) || !(height > 0)) return null;
  const room = Math.min(width - padding * 2, height - padding * 2);
  if (!(room > 0)) return null;
  const k = Math.min((width - padding * 2) / bounds.width, (height - padding * 2) / bounds.height, maxScale);
  return {
    x: width / 2 - (bounds.x + bounds.width / 2) * k,
    y: height / 2 - (bounds.y + bounds.height / 2) * k,
    k,
  };
}

/**
 * Checks the options of fitToView: {animate = true, padding = 50, duration = 500}.
 * `animate` must be a boolean, `padding` and `duration` numbers >= 0; anything
 * else throws a TypeError.
 */
export function fitOptions(options = {}) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError(`Invalid fitToView options '${options}': expected an object`);
  }
  const { animate = true, padding = DEFAULT_FIT_PADDING, duration = DEFAULT_FIT_DURATION } = options;
  if (typeof animate !== 'boolean') {
    throw new TypeError(`Invalid fitToView animate '${animate}': expected true or false`);
  }
  for (const [name, value] of [['padding', padding], ['duration', duration]]) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new TypeError(`Invalid fitToView ${name} '${value}': expected a number >= 0`);
    }
  }
  return { animate, padding, duration };
}

/**
 * Checks the autoFit option: undefined or null gives false, a boolean passes,
 * anything else throws a TypeError.
 */
export function autoFitOption(value) {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') {
    throw new TypeError(`Invalid autoFit '${value}': expected true or false`);
  }
  return value;
}
