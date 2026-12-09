/**
 * Validators - Data validation utilities
 */

import { validatePathStyle } from '../utils/pathStyle.js';
import { stateErrors } from '../utils/elementState.js';
import { linkKindError } from '../utils/linkKinds.js';

const DEVICE_TYPES = ['router', 'switch', 'firewall', 'load-balancer', 'server', 'storage', 'wireless', 'cloud', 'wan', 'office', 'cpe', 'traffic-generator', 'generic', 'unknown'];
const STATUS_VALUES = ['up', 'down', 'degraded', 'maintenance', 'unknown'];
const LINK_TYPES = ['physical', 'logical', 'aggregate', 'tunnel', 'virtual'];

export function validateDevice(device, index) {
  const errors = [];
  const p = `devices[${index}]`;

  if (!device.id) errors.push(`${p}: missing 'id'`);
  if (!device.name) errors.push(`${p}: missing 'name'`);
  if (!device.type) errors.push(`${p}: missing 'type'`);
  errors.push(...stateErrors(device, p));

  return errors;
}

export function validateLink(link, index, deviceIds) {
  const errors = [];
  const p = `links[${index}]`;

  if (!link.id) errors.push(`${p}: missing 'id'`);
  if (!link.source?.device) errors.push(`${p}: missing 'source.device'`);
  else if (!deviceIds.has(link.source.device)) errors.push(`${p}: source device '${link.source.device}' not found`);
  if (!link.target?.device) errors.push(`${p}: missing 'target.device'`);
  else if (!deviceIds.has(link.target.device)) errors.push(`${p}: target device '${link.target.device}' not found`);
  if (link.type && !LINK_TYPES.includes(link.type)) errors.push(`${p}: invalid type '${link.type}'`);
  if (link.directional !== undefined && typeof link.directional !== 'boolean') {
    errors.push(`${p}: directional must be a boolean`);
  }
  if (link.label !== undefined && typeof link.label !== 'string') {
    errors.push(`${p}: label must be a string`);
  }
  if (link.labelVisible !== undefined && typeof link.labelVisible !== 'boolean') {
    errors.push(`${p}: labelVisible must be a boolean`);
  }
  if (link.metricLabel !== undefined && typeof link.metricLabel !== 'boolean') {
    errors.push(`${p}: metricLabel must be a boolean`);
  }
  const kindError = linkKindError(link.kind, p);
  if (kindError) errors.push(kindError);
  errors.push(...stateErrors(link, p));

  return errors;
}

/**
 * Groups: an id each, unique; `devices` an array when given (a group may hold only
 * child groups); `parent` the id of another group, with no cycle. Unknown device ids
 * are not errors: they are left out of the group, as before.
 */
export function validateGroups(groups) {
  const errors = [];
  if (!Array.isArray(groups)) return ["'groups' must be an array"];

  const byId = new Map();
  groups.forEach((group, i) => {
    const p = `groups[${i}]`;
    if (!group || typeof group !== 'object') { errors.push(`${p}: must be an object`); return; }
    if (group.id === undefined || group.id === null || group.id === '') errors.push(`${p}: missing 'id'`);
    else if (byId.has(group.id)) errors.push(`${p}: duplicate id '${group.id}'`);
    else byId.set(group.id, group);
    if (group.devices !== undefined && !Array.isArray(group.devices)) errors.push(`${p}: devices must be an array`);
  });

  groups.forEach((group, i) => {
    if (!group || typeof group !== 'object' || group.parent === undefined || group.parent === null) return;
    const p = `groups[${i}]`;
    if (!byId.has(group.parent)) { errors.push(`${p}: parent group '${group.parent}' not found`); return; }
    // Walk up the parents: coming back to this group is a cycle.
    const seen = new Set([group.id]);
    for (let cur = byId.get(group.parent); cur; cur = byId.get(cur.parent)) {
      if (seen.has(cur.id)) { errors.push(`${p}: parent cycle through '${cur.id}'`); break; }
      seen.add(cur.id);
      if (cur.parent === undefined || cur.parent === null) break;
    }
  });

  return errors;
}

export function validateTopology(data) {
  const errors = [];

  if (!data || typeof data !== 'object') return ['Topology data must be an object'];
  if (!data.devices) return ["Missing required field 'devices'"];
  if (!Array.isArray(data.devices)) return ["'devices' must be an array"];

  const deviceIds = new Set();
  data.devices.forEach((device, i) => {
    if (device.id) deviceIds.add(device.id);
    errors.push(...validateDevice(device, i));
  });

  if (data.links && Array.isArray(data.links)) {
    data.links.forEach((link, i) => errors.push(...validateLink(link, i, deviceIds)));
  }

  if (data.paths && Array.isArray(data.paths)) {
    data.paths.forEach((path, i) => errors.push(...validatePathStyle(path, `paths[${i}]`)));
  }

  if (data.groups !== undefined && data.groups !== null) {
    errors.push(...validateGroups(data.groups));
  }

  return errors;
}
