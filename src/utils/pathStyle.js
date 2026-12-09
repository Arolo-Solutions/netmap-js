/**
 * Path style: per-path stroke width, opacity and end arrow (and the color).
 * Defaults: the default color, a 3px solid line, an arrow at the end.
 */

export const DEFAULT_PATH_COLOR = '#ff6600';
export const DEFAULT_PATH_WIDTH = 3;

const isSet = (v) => v !== undefined && v !== null;

/**
 * Whether `color` can be a path color: a non-empty string and, where the CSS API is there
 * (a browser), a value CSS accepts as a color (`var(...)` included). Without it (Node), any
 * non-empty string.
 */
export function isPathColor(color) {
  if (typeof color !== 'string' || color.trim() === '') return false;
  const css = globalThis.CSS;
  if (css && typeof css.supports === 'function') return css.supports('color', color);
  return true;
}

/**
 * The id of the arrow marker drawn in `color`: a valid XML id and CSS selector whatever the
 * color, one per color. A hex color keeps its digits ('#ff6600' -> 'netmap-path-arrow-ff6600');
 * any other value is prefixed with 'c-' and each character other than an ASCII letter or digit
 * is written '_' and its code in hex ('rgb(1, 2, 3)' -> 'netmap-path-arrow-c-rgb_28_1_2c__20_2...').
 */
export function pathMarkerId(color) {
  const c = String(color);
  if (/^#[0-9a-fA-F]+$/.test(c)) return `netmap-path-arrow-${c.slice(1)}`;
  const safe = Array.from(c, (ch) => (/[A-Za-z0-9]/.test(ch) ? ch : `_${ch.codePointAt(0).toString(16)}_`)).join('');
  return `netmap-path-arrow-c-${safe}`;
}

/**
 * Errors of the style fields of a path (or of the changes given to updatePath), as strings
 * prefixed with `prefix`. Unset fields (undefined or null) mean the default and are valid.
 */
export function validatePathStyle(path, prefix = 'path') {
  const errors = [];
  if (!path || typeof path !== 'object') return errors;
  const { color, width, opacity, arrow } = path;
  if (isSet(color) && !isPathColor(color)) {
    errors.push(`${prefix}: color must be a CSS color string`);
  }
  if (isSet(width) && !(typeof width === 'number' && Number.isFinite(width) && width > 0)) {
    errors.push(`${prefix}: width must be a positive number`);
  }
  if (isSet(opacity) && !(typeof opacity === 'number' && opacity >= 0 && opacity <= 1)) {
    errors.push(`${prefix}: opacity must be a number between 0 and 1`);
  }
  if (isSet(arrow) && typeof arrow !== 'boolean') {
    errors.push(`${prefix}: arrow must be a boolean`);
  }
  return errors;
}

/** The style a path is drawn with: { color, width, opacity, arrow }, defaults filled in. */
export function resolvePathStyle(path = {}) {
  return {
    color: path.color || DEFAULT_PATH_COLOR,
    width: isSet(path.width) ? path.width : DEFAULT_PATH_WIDTH,
    opacity: isSet(path.opacity) ? path.opacity : 1,
    arrow: path.arrow !== false,
  };
}
