/**
 * PathHighlights - The highlighted paths, each with its own color, and the paths
 * hovered from outside (hoverPath). Pure state (no DOM): the renderers read it.
 *
 * Highlights are kept in order: the last highlighted is on top, so a link or a
 * device shared by several highlights takes the color of the last one.
 * highlightLink() is kept apart under LINK_HIGHLIGHT, on top of the paths.
 */

export const LINK_HIGHLIGHT = Symbol('link-highlight');

export const DEFAULT_HIGHLIGHT_COLOR = '#ff6600';

/** One highlight request: an id string or {id, color}. Null when there is no id. */
export function highlightEntry(value) {
  if (typeof value === 'string') return { id: value, color: null };
  if (value && typeof value === 'object' && typeof value.id === 'string') {
    return { id: value.id, color: value.color || null };
  }
  return null;
}

/** Ids as an array, from one id string, an array, a Set, or nothing. */
export function pathIds(value) {
  if (value === undefined || value === null) return [];
  if (typeof value === 'string') return [value];
  return Array.from(value);
}

export class PathHighlights {
  constructor() {
    // key (path id or LINK_HIGHLIGHT) -> { color, links: Set, devices: Set }
    this.entries = new Map();
    this.hovered = new Set();
  }

  /** Adds or replaces one highlight and puts it on top. */
  set(key, { color, links = [], devices = [] }) {
    this.entries.delete(key);
    this.entries.set(key, {
      color: color || DEFAULT_HIGHLIGHT_COLOR,
      links: new Set(links),
      devices: new Set(devices),
    });
  }

  /** Removes one highlight. Returns true when it was there. */
  delete(key) {
    return this.entries.delete(key);
  }

  /** Removes every highlight. Returns true when there was one. */
  clear() {
    const changed = this.entries.size > 0;
    this.entries.clear();
    return changed;
  }

  has(key) { return this.entries.has(key); }

  /** The color of the top highlight drawing this link, or null. */
  linkColor(linkId) {
    let color = null;
    for (const entry of this.entries.values()) {
      if (entry.links.has(linkId)) color = entry.color;
    }
    return color;
  }

  hasLink(linkId) { return this.linkColor(linkId) !== null; }

  hasDevice(deviceId) {
    for (const entry of this.entries.values()) {
      if (entry.devices.has(deviceId)) return true;
    }
    return false;
  }

  /**
   * Follows the model: `resolve(pathId)` gives the path's {links, devices}, or null
   * when the path is gone (its highlight and hover are dropped); `linkExists(id)`
   * prunes the highlightLink entry.
   */
  refresh(resolve, linkExists) {
    for (const key of [...this.entries.keys()]) {
      const entry = this.entries.get(key);
      if (key === LINK_HIGHLIGHT) {
        entry.links = new Set([...entry.links].filter(linkExists));
        continue;
      }
      const found = resolve(key);
      if (!found) { this.entries.delete(key); continue; }
      entry.links = new Set(found.links);
      entry.devices = new Set(found.devices);
    }
    for (const id of [...this.hovered]) if (!resolve(id)) this.hovered.delete(id);
  }

  /** The highlighted paths, bottom to top: [{id, color}]. */
  toJSON() {
    const out = [];
    for (const [key, entry] of this.entries) {
      if (typeof key === 'string') out.push({ id: key, color: entry.color });
    }
    return out;
  }

  /** Replaces the paths hovered from outside. Returns true when it changed. */
  hover(ids) {
    const next = new Set(ids);
    const changed = next.size !== this.hovered.size || [...next].some(id => !this.hovered.has(id));
    this.hovered = next;
    return changed;
  }

  /** Ends the hover from outside. Returns true when a path was hovered. */
  clearHover() {
    const changed = this.hovered.size > 0;
    this.hovered = new Set();
    return changed;
  }

  isHovered(pathId) { return this.hovered.has(pathId); }
}
