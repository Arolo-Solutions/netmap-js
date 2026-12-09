/**
 * Interface labels - when the interface names at each end of a link are shown.
 *
 * 'hover' (default): only while the pointer is on the link.
 * 'always': on every link, all the time.
 */

export const INTERFACE_LABEL_MODES = ['hover', 'always'];

/** Container class set in 'always' mode (the CSS shows every label). */
export const INTERFACE_LABELS_ALWAYS_CLASS = 'netmap-interface-labels-always';

/**
 * Checks an interfaceLabels value: undefined or null gives 'hover', any other
 * value than 'hover' or 'always' throws a TypeError.
 */
export function interfaceLabelsMode(value) {
  if (value === undefined || value === null) return 'hover';
  if (!INTERFACE_LABEL_MODES.includes(value)) {
    throw new TypeError(`Invalid interfaceLabels '${value}': expected 'hover' or 'always'`);
  }
  return value;
}

/** Sets the container class for a (checked) mode. */
export function applyInterfaceLabels(container, mode) {
  container.classList.toggle(INTERFACE_LABELS_ALWAYS_CLASS, mode === 'always');
}
