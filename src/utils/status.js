/**
 * Status - the fill or stroke color of a status. Every status color is a CSS
 * custom property --netmap-status-<status> on the container: the built-in ones
 * come from netmap.css, the `status` option and the `statuses` of the data
 * (custom statuses) set theirs through StyleManager. An unknown status falls
 * back to --netmap-status-default.
 */

/** The CSS color of `status`, or null for no status (absent, null or ''). */
export function statusColor(status) {
  return status ? `var(--netmap-status-${status}, var(--netmap-status-default, #808080))` : null;
}
