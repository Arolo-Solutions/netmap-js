/**
 * Control bar position - the corner of the container where the built-in
 * control bar sits (option controlsPosition).
 */

export const CONTROLS_POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

export const DEFAULT_CONTROLS_POSITION = 'top-left';

/**
 * Checks a controlsPosition value: undefined or null gives 'top-left', any
 * other value than the four corners throws a TypeError.
 */
export function controlsPosition(value) {
  if (value === undefined || value === null) return DEFAULT_CONTROLS_POSITION;
  if (!CONTROLS_POSITIONS.includes(value)) {
    throw new TypeError(
      `Invalid controlsPosition '${value}': expected ${CONTROLS_POSITIONS.map(p => `'${p}'`).join(', ')}`
    );
  }
  return value;
}
