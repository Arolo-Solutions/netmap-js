#!/usr/bin/env bash
# Browser test of examples/group-status.html: a collapsed group draws its status as a
# dot at the top right of its icon, with the device status colors (custom statuses included), and
# updateGroup(id, {status}) redraws only that dot, without reloading the map.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example group-status.html

js "window.t = {
  icon(id) { return document.querySelector('.netmap-group-icon[data-id=\"' + id + '\"]'); },
  dot(id) { return this.icon(id).querySelector('.netmap-group-icon-status'); },
  fill(id) { return getComputedStyle(this.dot(id)).fill; },
  shown(id) { return getComputedStyle(this.dot(id)).display !== 'none'; },
  color(css) { const e = document.createElement('div'); e.style.color = css; document.body.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c; },
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  devFill(id) { return getComputedStyle(this.dev(id).querySelector('.netmap-device-status')).fill; },
  events: []
};
topo.on('data:update', (d) => t.events.push(d));
t.core = t.icon('core'); t.access = t.icon('access'); true" >/dev/null

check "three collapsed group icons" "document.querySelectorAll('.netmap-group-icon').length === 3"
check "core: up dot, data-status up" "t.icon('core').dataset.status === 'up' && t.shown('core') && t.fill('core') === t.color('#00cc00')"
check "access (icon group): custom booting dot, same color as a booting device" "t.icon('access').dataset.status === 'booting' && t.shown('access') && t.fill('access') === t.color('#8a2be2') && t.devFill('h1') === t.fill('access')"
check "servers: no status, no dot, no data-status" "!t.icon('servers').hasAttribute('data-status') && !t.shown('servers')"
check "the dot does not take clicks" "getComputedStyle(t.dot('core')).pointerEvents === 'none'"

js "topo.updateGroup('core', { status: 'down' }); true" >/dev/null
check "updateGroup status down: red dot, data-status down" "t.icon('core').dataset.status === 'down' && t.fill('core') === t.color('#ff0000')"
check "no reload: same DOM nodes" "t.icon('core') === t.core && t.icon('access') === t.access"
check "updateGroup emits data:update for the group" "t.events.length === 1 && t.events[0].type === 'group' && t.events[0].group.id === 'core' && t.events[0].oldValues.status === 'up' && t.events[0].newValues.status === 'down'"
check "exportJSON has the new group status" "topo.exportJSON().groups.find(g => g.id === 'core').status === 'down'"

js "topo.updateGroup('core', { status: 'booting' }); true" >/dev/null
check "a custom status on updateGroup uses its color" "t.fill('core') === t.color('#8a2be2')"

js "topo.updateGroup('core', { status: 'nope' }); true" >/dev/null
check "an unknown status uses the default status color" "t.shown('core') && t.fill('core') === t.color('#808080')"

js "topo.updateGroup('core', { status: null }); true" >/dev/null
check "a null status removes the dot and data-status" "!t.icon('core').hasAttribute('data-status') && !t.shown('core')"

js "topo.updateGroup('servers', { status: 'degraded' }); true" >/dev/null
check "a group without status at load can get one" "t.icon('servers').dataset.status === 'degraded' && t.shown('servers') && t.fill('servers') === t.color('#ff9900')"

js "topo.expandGroup('access'); true" >/dev/null
check "an expanded group has no icon, so no dot" "t.icon('access') === null && document.querySelectorAll('.netmap-group-icon-status').length === 2"
js "topo.updateGroup('access', { status: 'down' }); true" >/dev/null
check "updateGroup on an expanded group draws nothing" "t.icon('access') === null"
js "topo.collapseGroup('access'); true" >/dev/null
check "collapsed again, the icon shows the status set while expanded" "t.icon('access').dataset.status === 'down' && t.fill('access') === t.color('#ff0000')"

check "updateGroup on an unknown group throws" "(() => { try { topo.updateGroup('nope', { status: 'up' }); return false; } catch (e) { return /Group not found/.test(e.message); } })()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then ab screenshot "$NETMAP_SCREENSHOT" >/dev/null; fi
