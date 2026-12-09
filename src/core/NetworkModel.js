/**
 * NetworkModel - Data model and state management
 */

import { validateTopology, validateDevice, validateLink } from './validators.js';
import { stateErrors, normalizeStateEntry, stateOf } from '../utils/elementState.js';

/** Throws when a change set carries an invalid `state` or `stateReason`. */
function checkStateChanges(changes, what, id) {
  const errors = stateErrors(changes, `${what} ${id}`);
  if (errors.length) throw new Error(`Invalid ${what}:\n${errors.join('\n')}`);
}

export class NetworkModel {
  constructor() {
    this.devices = new Map();
    this.links = new Map();
    this.paths = new Map();
    this.groups = new Map();
    this.collapsedGroups = new Set();
    this.metadata = null;
    this.customStatuses = null;
  }

  load(data) {
    const errors = validateTopology(data);
    if (errors.length > 0) {
      throw new Error(`Invalid topology data:\n${errors.join('\n')}`);
    }

    this.clear();
    this.metadata = data.metadata || null;
    this.customStatuses = data.statuses || null;

    // Index devices
    for (const device of data.devices || []) {
      this.devices.set(device.id, this.indexDevice(device));
    }

    // Index links
    for (const link of data.links || []) {
      if (!this.devices.has(link.source.device) || !this.devices.has(link.target.device)) continue;
      this.links.set(link.id, this.indexLink(link));
    }

    // Index paths
    for (const path of data.paths || []) {
      this.paths.set(path.id, { ...path });
    }

    // Index groups (a device may be in several groups, a group may have a parent)
    for (const group of data.groups || []) {
      this.groups.set(group.id, {
        ...group,
        devices: Array.isArray(group.devices) ? [...group.devices] : [],
      });
    }
    this.indexGroups();
    // Initial collapsed state from config; refused for groups that overlap others
    for (const group of this.groups.values()) {
      if (group.collapsed && this.canCollapseGroup(group.id)) {
        this.collapsedGroups.add(group.id);
      }
    }
  }

  /**
   * Recomputes what is derived from the groups: children, depth, height (levels of
   * child groups below) and resolvedDevices, every device of the group and of its
   * descendants, each once.
   */
  indexGroups() {
    for (const group of this.groups.values()) group._children = [];
    for (const group of this.groups.values()) {
      if (group.parent != null) this.groups.get(group.parent)?._children.push(group.id);
    }
    for (const group of this.groups.values()) {
      group._depth = this.getGroupAncestors(group.id).length;
    }
    for (const group of this.groups.values()) {
      const nested = this.getGroupDescendants(group.id);
      group._height = Math.max(0, ...nested.map(g => g._depth - group._depth));
      const seen = new Set();
      group.resolvedDevices = [];
      for (const sub of [group, ...nested]) {
        for (const id of sub.devices) {
          const device = this.devices.get(id);
          if (device && !seen.has(id)) {
            seen.add(id);
            group.resolvedDevices.push(device);
          }
        }
      }
    }
  }

  indexDevice(device) {
    return {
      ...device,
      x: device.position?.x ?? 0,
      y: device.position?.y ?? 0,
    };
  }

  indexLink(link) {
    const utilization = link.utilization ? { ...link.utilization } : null;
    if (utilization && link.capacity) {
      if (utilization.in !== undefined && utilization.in_pct === undefined) {
        utilization.in_pct = Math.round((utilization.in / link.capacity) * 100);
      }
      if (utilization.out !== undefined && utilization.out_pct === undefined) {
        utilization.out_pct = Math.round((utilization.out / link.capacity) * 100);
      }
    }
    return {
      ...link,
      utilization,
      sourceDevice: this.devices.get(link.source.device),
      targetDevice: this.devices.get(link.target.device),
    };
  }

  /**
   * Adds one device. Same fields as in load(); throws on invalid data or a
   * duplicate id. Returns the stored device.
   */
  addDevice(device) {
    const errors = device && typeof device === 'object'
      ? validateDevice(device, 0).map(e => e.replace('devices[0]', 'device'))
      : ['device must be an object'];
    if (errors.length > 0) throw new Error(`Invalid device:\n${errors.join('\n')}`);
    if (this.devices.has(device.id)) throw new Error(`Device already exists: ${device.id}`);

    const stored = this.indexDevice(device);
    this.devices.set(device.id, stored);
    return stored;
  }

  /**
   * Removes a device and every link attached to it; the device leaves its
   * groups and the removed links leave their paths. Returns the removed device
   * and links.
   */
  removeDevice(id) {
    const device = this.devices.get(id);
    if (!device) throw new Error(`Device not found: ${id}`);

    const links = [];
    for (const link of Array.from(this.links.values())) {
      if (link.source.device === id || link.target.device === id) {
        links.push(this.removeLink(link.id));
      }
    }

    this.devices.delete(id);
    for (const group of this.groups.values()) {
      if (group.devices.includes(id)) group.devices = group.devices.filter(d => d !== id);
    }
    this.indexGroups();
    return { device, links };
  }

  /**
   * Adds one link between two existing devices. Same fields as in load();
   * throws on invalid data, a missing device or a duplicate id. Returns the
   * stored link.
   */
  addLink(link) {
    const errors = link && typeof link === 'object'
      ? validateLink(link, 0, new Set(this.devices.keys())).map(e => e.replace('links[0]', 'link'))
      : ['link must be an object'];
    if (errors.length > 0) throw new Error(`Invalid link:\n${errors.join('\n')}`);
    if (this.links.has(link.id)) throw new Error(`Link already exists: ${link.id}`);

    const stored = this.indexLink(link);
    this.links.set(link.id, stored);
    return stored;
  }

  /** Removes a link; it leaves the paths that use it. Returns the removed link. */
  removeLink(id) {
    const link = this.links.get(id);
    if (!link) throw new Error(`Link not found: ${id}`);

    this.links.delete(id);
    for (const path of this.paths.values()) {
      if (path.links?.includes(id)) path.links = path.links.filter(l => l !== id);
    }
    return link;
  }

  clear() {
    this.devices.clear();
    this.links.clear();
    this.paths.clear();
    this.groups.clear();
    this.collapsedGroups.clear();
    this.metadata = null;
    this.customStatuses = null;
  }

  getCustomStatuses() {
    return this.customStatuses;
  }

  getDevice(id) { return this.devices.get(id); }
  getLink(id) { return this.links.get(id); }
  getPath(id) { return this.paths.get(id); }
  getGroup(id) { return this.groups.get(id); }

  /** The parent chain of a group, nearest first: [parent, grandparent, ...]. */
  getGroupAncestors(id) {
    const out = [];
    const seen = new Set([id]);
    for (let g = this.groups.get(this.groups.get(id)?.parent); g && !seen.has(g.id); g = this.groups.get(g.parent)) {
      seen.add(g.id);
      out.push(g);
    }
    return out;
  }

  /** Every group nested in a group, at any level (children first, then theirs). */
  getGroupDescendants(id) {
    const out = [];
    const seen = new Set([id]);
    const queue = [id];
    while (queue.length) {
      const g = this.groups.get(queue.shift());
      for (const childId of g?._children || []) {
        if (seen.has(childId)) continue;
        seen.add(childId);
        out.push(this.groups.get(childId));
        queue.push(childId);
      }
    }
    return out;
  }

  /** The groups that list a device in their own `devices`, in load order. */
  getDirectGroupsForDevice(deviceId) {
    return Array.from(this.groups.values()).filter(g => g.devices.includes(deviceId));
  }

  /**
   * Every group that holds a device, directly or through a child group, in load
   * order. With {direct: true}, only the groups that list it themselves.
   */
  getGroupsForDevice(deviceId, options = {}) {
    if (options.direct) return this.getDirectGroupsForDevice(deviceId);
    return Array.from(this.groups.values()).filter(g => g.resolvedDevices.some(d => d.id === deviceId));
  }

  /**
   * The groups related to a group by nesting: itself, its descendants and its
   * ancestors. A device whose groups are all in this set belongs to the group alone.
   */
  groupFamily(id) {
    return new Set([id, ...this.getGroupDescendants(id).map(g => g.id), ...this.getGroupAncestors(id).map(g => g.id)]);
  }

  /**
   * The devices a drag of the group moves: those of the group and of its descendants
   * that are in no other group (their only other groups are its ancestors). A device
   * shared with a group outside (an L1/L2 router in its area and in L2 when the area
   * is dragged, a border node of two domains) stays.
   */
  getGroupDragDevices(id) {
    const group = this.groups.get(id);
    if (!group) return [];
    const family = this.groupFamily(id);
    return group.resolvedDevices.filter(d => this.getDirectGroupsForDevice(d.id).every(g => family.has(g.id)));
  }

  /**
   * Groups overlap when they share a device and neither is nested in the other.
   * Returns the groups that overlap this one.
   */
  getOverlappingGroups(id) {
    const group = this.groups.get(id);
    if (!group) return [];
    const family = this.groupFamily(id);
    const out = new Map();
    for (const device of group.resolvedDevices) {
      for (const g of this.getDirectGroupsForDevice(device.id)) {
        if (family.has(g.id)) continue;
        // Report the outermost group outside the family that holds the device.
        let top = g;
        for (const a of this.getGroupAncestors(g.id)) if (!family.has(a.id)) top = a;
        out.set(top.id, top);
      }
    }
    return Array.from(out.values());
  }

  /** A group can collapse when it is collapsible and overlaps no other group. */
  canCollapseGroup(id) {
    const group = this.groups.get(id);
    return !!group?.collapsible && this.getOverlappingGroups(id).length === 0;
  }

  /**
   * Collapses a group, with its child groups, into one icon. Refused (false) for a
   * group that is not collapsible or that overlaps another group.
   */
  collapseGroup(id) {
    if (!this.canCollapseGroup(id)) return false;
    this.collapsedGroups.add(id);
    return true;
  }

  expandGroup(id) {
    this.collapsedGroups.delete(id);
  }

  isGroupCollapsed(id) {
    return this.collapsedGroups.has(id);
  }

  /** True when the group is drawn inside the icon of a collapsed ancestor. */
  isGroupHidden(id) {
    return this.getGroupAncestors(id).some(g => this.collapsedGroups.has(g.id));
  }

  /**
   * The first group that lists the device itself, or null. Kept for a device in a
   * single group; see getGroupsForDevice for several groups and nesting.
   */
  getGroupForDevice(deviceId) {
    for (const group of this.groups.values()) {
      if (group.devices.includes(deviceId)) {
        return group;
      }
    }
    return null;
  }

  /**
   * The collapsed group whose icon stands for the device, or null: the outermost
   * collapsed group that holds it (a collapsed parent hides its collapsed children).
   */
  getCollapsedGroupForDevice(deviceId) {
    if (this.collapsedGroups.size === 0) return null;
    for (const id of this.collapsedGroups) {
      const group = this.groups.get(id);
      if (!group || this.isGroupHidden(id)) continue;
      if (group.resolvedDevices.some(d => d.id === deviceId)) return group;
    }
    return null;
  }

  updateDevice(id, changes) {
    const device = this.devices.get(id);
    if (!device) throw new Error(`Device not found: ${id}`);
    if ('id' in changes && changes.id !== id) throw new Error(`Device id cannot change: ${id}`);
    checkStateChanges(changes, 'device', id);

    const oldValues = {};
    for (const key of Object.keys(changes)) {
      oldValues[key] = device[key];
      device[key] = changes[key];
    }
    // A new position moves the device (and pins it if the force layout had pinned it).
    if (changes.position) {
      device.x = changes.position.x ?? device.x;
      device.y = changes.position.y ?? device.y;
      if (device.fx != null) device.fx = device.x;
      if (device.fy != null) device.fy = device.y;
    }
    return { device, oldValues, newValues: changes };
  }

  /**
   * Changes fields of a group (status, name, color, icon...). A new `devices`
   * list is resolved again. The `id` cannot change; the collapsed state is
   * changed with collapseGroup / expandGroup, not here.
   */
  updateGroup(id, changes) {
    const group = this.groups.get(id);
    if (!group) throw new Error(`Group not found: ${id}`);
    if ('id' in changes && changes.id !== id) throw new Error(`Group id cannot change: ${id}`);

    const oldValues = {};
    for (const key of Object.keys(changes)) {
      oldValues[key] = group[key];
      group[key] = changes[key];
    }
    if ('devices' in changes) {
      group.resolvedDevices = (group.devices || []).map(d => this.devices.get(d)).filter(Boolean);
    }
    return { group, oldValues, newValues: changes };
  }

  updateLink(id, changes) {
    const link = this.links.get(id);
    if (!link) throw new Error(`Link not found: ${id}`);
    checkStateChanges(changes, 'link', id);

    const oldValues = {};
    for (const key of Object.keys(changes)) {
      oldValues[key] = link[key];
      link[key] = changes[key];
    }

    if (changes.utilization && link.capacity) {
      const util = link.utilization;
      if (util.in !== undefined) util.in_pct = Math.round((util.in / link.capacity) * 100);
      if (util.out !== undefined) util.out_pct = Math.round((util.out / link.capacity) * 100);
    }

    return { link, oldValues, newValues: changes };
  }

  /**
   * Sets the `state` (and `stateReason`) of many devices and links at once.
   * `devices` and `links` map ids to a state name, null, or {state, reason};
   * unknown ids are ignored. Without `merge`, every device and link not listed
   * loses its state. Everything is checked first: an invalid entry throws a
   * TypeError and changes nothing. Returns true when a state or reason changed.
   */
  setStates({ devices = {}, links = {} } = {}, { merge = false } = {}) {
    const plan = [];
    const collect = (map, entries, what) => {
      if (entries === null || typeof entries !== 'object' || Array.isArray(entries)) {
        throw new TypeError(`NetMap: setStates ${what} must be an object {id: state}`);
      }
      const listed = new Map();
      for (const [id, value] of Object.entries(entries)) {
        const entry = normalizeStateEntry(value, `${what} '${id}'`);
        if (map.has(id)) listed.set(id, entry);
      }
      for (const [id, element] of map) {
        if (listed.has(id)) plan.push([element, listed.get(id)]);
        else if (!merge) plan.push([element, { state: null, reason: null }]);
      }
    };
    collect(this.devices, devices, 'devices');
    collect(this.links, links, 'links');

    let changed = false;
    for (const [element, { state, reason }] of plan) {
      if ((element.state ?? null) === state && (element.stateReason ?? null) === reason) continue;
      changed = true;
      if (state === null) {
        delete element.state;
        delete element.stateReason;
      } else {
        element.state = state;
        if (reason === null) delete element.stateReason;
        else element.stateReason = reason;
      }
    }
    return changed;
  }

  /** Every state: {devices: {id: {state, reason}}, links: {id: {state, reason}}}. */
  getStates() {
    const pick = (map) => {
      const out = {};
      for (const [id, element] of map) {
        const s = stateOf(element);
        if (s) out[id] = s;
      }
      return out;
    };
    return { devices: pick(this.devices), links: pick(this.links) };
  }

  updatePath(id, changes) {
    const path = this.paths.get(id);
    if (!path) throw new Error(`Path not found: ${id}`);

    const oldValues = {};
    for (const key of Object.keys(changes)) {
      oldValues[key] = path[key];
      path[key] = changes[key];
    }
    return { path, oldValues, newValues: changes };
  }

  getPathLinks(pathId) {
    const path = this.paths.get(pathId);
    if (!path || !path.links) return [];

    return path.links
      .map(linkId => this.links.get(linkId))
      .filter(Boolean);
  }

  export() {
    return {
      metadata: this.metadata,
      devices: Array.from(this.devices.values()).map(d => {
        const { x, y, fx, fy, vx, vy, index, _labelPos, ...rest } = d;
        return { ...rest, position: { x, y } };
      }),
      links: Array.from(this.links.values()).map(l => {
        const { sourceDevice, targetDevice, ...rest } = l;
        return rest;
      }),
      paths: Array.from(this.paths.values()),
      groups: Array.from(this.groups.values()).map(g => {
        const { resolvedDevices, ...rest } = g;
        for (const key of Object.keys(rest)) if (key.startsWith('_')) delete rest[key];
        return rest;
      }),
    };
  }
}
