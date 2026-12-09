/**
 * Link kinds - a `kind` on a link styles it through theme variables instead of
 * one by one: --netmap-link-<kind>-color, -width, -gap (a gap > 0 draws a double
 * stroke), -dash and -target-dash (the target half of the line). Built in:
 * 'inter-as' (double stroke, own color) and 'exit' (single stroke, the half on
 * the external-AS device, the target, dashed). Any other kind uses the same
 * variables, defined by the page. A link without a kind is drawn as before.
 */

import { CONTROLS_POSITIONS, DEFAULT_CONTROLS_POSITION } from './controlsPosition.js';

/** Lower-case words joined by dashes: the kind is used in CSS variable names. */
export const LINK_KIND_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The kinds the themes define, in legend order, with their default legend labels. */
export const BUILTIN_LINK_KINDS = {
  'inter-as': 'Inter-AS link',
  exit: 'Exit link',
};

/** Error of a link kind as a string prefixed with `prefix`, or null. Unset (undefined or null) is valid. */
export function linkKindError(kind, prefix = 'link') {
  if (kind === undefined || kind === null) return null;
  if (typeof kind !== 'string' || !LINK_KIND_PATTERN.test(kind)) {
    return `${prefix}: kind must be lower-case words joined by dashes (e.g. 'inter-as')`;
  }
  return null;
}

/**
 * The custom properties a link of this kind is drawn with, as {name: value}; null
 * without a kind. Each one points at the theme variable of the kind, with the plain
 * link style as fallback, so a kind no theme defines is drawn as a plain link.
 */
export function linkKindStyle(kind) {
  if (kind === undefined || kind === null || kind === '') return null;
  const v = (name, fallback) => `var(--netmap-link-${kind}-${name}, ${fallback})`;
  return {
    '--netmap-kind-color': v('color', 'var(--netmap-link)'),
    '--netmap-kind-width': v('width', '2px'),
    '--netmap-kind-gap': v('gap', '0px'),
    '--netmap-kind-dash': v('dash', 'none'),
    '--netmap-kind-target-dash': v('target-dash', v('dash', 'none')),
  };
}

/** Names of the custom properties set by linkKindStyle (to clear them). */
export const LINK_KIND_PROPERTIES = Object.keys(linkKindStyle('x'));

/**
 * The legend entries of a set of links: one {kind, label} per kind on the map, the
 * built-in kinds first, then the others in alphabetical order. `labels` maps a kind
 * to its label ({kind: 'Label'} or {kind: {label}}), over the built-in labels; a kind
 * without a label shows its name.
 */
export function linkKindLegend(links, labels = {}) {
  const kinds = new Set();
  for (const link of links) {
    if (link?.kind) kinds.add(link.kind);
  }
  const builtin = Object.keys(BUILTIN_LINK_KINDS);
  const order = [
    ...builtin.filter(k => kinds.has(k)),
    ...[...kinds].filter(k => !builtin.includes(k)).sort(),
  ];
  return order.map(kind => {
    const custom = labels?.[kind];
    const label = typeof custom === 'string' ? custom : custom?.label;
    return { kind, label: label || BUILTIN_LINK_KINDS[kind] || kind };
  });
}

/**
 * Checks the legend option: true / undefined (shown when a link has a kind),
 * false (never shown), or {position, labels}: a corner of the container and the
 * labels of the kinds ({kind: 'Label'}). The default corner is 'bottom-left',
 * 'bottom-right' when the control bar is there. Any other value throws a
 * TypeError. Returns {show, position, auto, labels}; auto: the position is the
 * default one and follows the control bar (setControlsPosition).
 */
export function legendOption(value, controls = DEFAULT_CONTROLS_POSITION) {
  const position = defaultLegendPosition(controls);
  if (value === undefined || value === null || value === true) return { show: true, position, auto: true, labels: {} };
  if (value === false) return { show: false, position, auto: true, labels: {} };
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`Invalid legend '${value}': expected true, false or {position, labels}`);
  }
  if (value.position !== undefined && value.position !== null && !CONTROLS_POSITIONS.includes(value.position)) {
    throw new TypeError(
      `Invalid legend position '${value.position}': expected ${CONTROLS_POSITIONS.map(p => `'${p}'`).join(', ')}`
    );
  }
  if (value.labels !== undefined && value.labels !== null && (typeof value.labels !== 'object' || Array.isArray(value.labels))) {
    throw new TypeError('Invalid legend labels: expected an object {kind: label}');
  }
  const auto = value.position === undefined || value.position === null;
  return { show: true, position: auto ? position : value.position, auto, labels: value.labels ?? {} };
}

/**
 * The corner of a legend without an explicit position: 'bottom-left', or
 * 'bottom-right' when the control bar is at bottom-left. It follows the bar.
 */
export function defaultLegendPosition(controls = DEFAULT_CONTROLS_POSITION) {
  return controls === 'bottom-left' ? 'bottom-right' : 'bottom-left';
}
