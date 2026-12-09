/**
 * Selection - The devices and links the application has selected, and the color
 * they are drawn with. Pure state (no DOM): the renderers read it.
 */

function ids(value) {
  if (value === undefined || value === null) return [];
  if (typeof value === 'string') return [value];
  return Array.from(value);
}

function sameSet(a, b) {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

export class Selection {
  constructor() {
    this.devices = new Set();
    this.links = new Set();
    this.color = null;
  }

  /**
   * Replaces the selection. `exists` = { device(id), link(id) } tells which ids
   * are on the map; the others are ignored. Returns true when something changed.
   */
  set({ devices, links } = {}, { color } = {}, exists = null) {
    const keepDevice = exists ? (id) => exists.device(id) : () => true;
    const keepLink = exists ? (id) => exists.link(id) : () => true;
    const nextDevices = new Set(ids(devices).filter(keepDevice));
    const nextLinks = new Set(ids(links).filter(keepLink));
    const nextColor = color || null;
    const changed = !sameSet(nextDevices, this.devices) || !sameSet(nextLinks, this.links)
      || nextColor !== this.color;
    this.devices = nextDevices;
    this.links = nextLinks;
    this.color = nextColor;
    return changed;
  }

  /** Empties the selection. Returns true when something was selected. */
  clear() {
    const changed = this.devices.size > 0 || this.links.size > 0;
    this.devices = new Set();
    this.links = new Set();
    this.color = null;
    return changed;
  }

  /** Drops the ids no longer on the map. Returns true when one was dropped. */
  prune(exists) {
    let changed = false;
    for (const id of [...this.devices]) {
      if (!exists.device(id)) { this.devices.delete(id); changed = true; }
    }
    for (const id of [...this.links]) {
      if (!exists.link(id)) { this.links.delete(id); changed = true; }
    }
    return changed;
  }

  hasDevice(id) { return this.devices.has(id); }

  hasLink(id) { return this.links.has(id); }

  isEmpty() { return this.devices.size === 0 && this.links.size === 0; }

  /** Plain copy: { devices: [ids], links: [ids] }, in selection order. */
  toJSON() {
    return { devices: [...this.devices], links: [...this.links] };
  }
}
