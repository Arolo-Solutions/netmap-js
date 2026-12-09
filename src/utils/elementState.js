/**
 * Element states - `state` on devices and links, independent from `status`.
 *
 * - `pruned`: the element is drawn but cannot be used (e.g. a link pruned by an
 *   algorithm or a constraint, a router outside a Flex-Algo): grey, links dashed.
 * - `excluded`: the element was excluded on purpose (e.g. by a request
 *   constraint): grey and crossed out.
 *
 * `stateReason` (optional string) is shown in the tooltip. No DOM, no d3.
 */

export const ELEMENT_STATES = ['pruned', 'excluded'];

const LABELS = { pruned: 'Pruned', excluded: 'Excluded' };

/** True for an absent state (undefined or null) or a known one. */
export function isValidState(state) {
  return state === undefined || state === null || ELEMENT_STATES.includes(state);
}

/**
 * Errors for the `state` and `stateReason` fields of a device or link (or of a
 * change set), each prefixed by `prefix`. Empty when both are valid or absent.
 */
export function stateErrors(element, prefix) {
  const errors = [];
  if (!isValidState(element.state)) {
    errors.push(`${prefix}: invalid state '${element.state}' (expected ${ELEMENT_STATES.map(s => `'${s}'`).join(', ')} or null)`);
  }
  const reason = element.stateReason;
  if (reason !== undefined && reason !== null && typeof reason !== 'string') {
    errors.push(`${prefix}: stateReason must be a string`);
  }
  return errors;
}

/**
 * Normalizes one entry of setStates(): a state name, null (no state), or
 * `{state, reason}`. Returns `{state, reason}` with null for absent values, or
 * throws a TypeError naming `where`.
 */
export function normalizeStateEntry(value, where) {
  let entry;
  if (value === null || value === undefined) entry = { state: null, reason: null };
  else if (typeof value === 'string') entry = { state: value, reason: null };
  else if (typeof value === 'object' && !Array.isArray(value)) {
    entry = { state: value.state ?? null, reason: value.reason ?? null };
  } else {
    throw new TypeError(`NetMap: setStates ${where}: expected a state name, null or {state, reason}`);
  }
  const errors = stateErrors({ state: entry.state, stateReason: entry.reason }, `setStates ${where}`);
  if (errors.length) throw new TypeError(`NetMap: ${errors[0]}`);
  if (entry.state === null) entry.reason = null;
  return entry;
}

/** The state of a stored device or link as `{state, reason}`, or null. */
export function stateOf(element) {
  if (!element?.state) return null;
  return { state: element.state, reason: element.stateReason ?? null };
}

/**
 * Tooltip rows for the state of an element, added after its own rows: a
 * divider, then `Pruned` / `Excluded` with the reason. None without a state.
 */
export function stateTooltipRows(element) {
  if (!element?.state || !LABELS[element.state]) return [];
  return [
    { divider: true },
    { key: LABELS[element.state], value: element.stateReason || '', state: element.state },
  ];
}
