#!/usr/bin/env bash
# Browser test of examples/incremental-edits.html: addDevice, removeDevice, addLink,
# removeLink and updateDevice change the rendered map without reloading it (same zoom,
# same DOM nodes for the untouched devices), and the page's canvas-click flow.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example incremental-edits.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  link(id) { return document.querySelector('.netmap-link[data-id=\"' + id + '\"]'); },
  ifaceLabels(id) { return document.querySelectorAll('.netmap-link-label-group[data-link=\"' + id + '\"]').length; },
  ctm(id) { const m = this.dev(id).getScreenCTM(); return { x: m.e, y: m.f }; },
  near(a, b, eps) { return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps; },
  svg() { return document.querySelector('#topology svg.netmap-topology'); },
  zoom() { const z = d3.zoomTransform(this.svg()); return z.k + ',' + z.x + ',' + z.y; },
  json() { return topo.exportJSON(); },
  pos(id) { return this.json().devices.find(d => d.id === id).position; },
  ids(sel) { return [...document.querySelectorAll(sel)].map(e => e.dataset.id).sort().join(','); },
  last() { return window.editLog[window.editLog.length - 1]; },
  events: [],
  xy(p) { return Math.round(p.x) + ' ' + Math.round(p.y); },
  linkStart(id) { const p = this.link(id).querySelector('.netmap-link-hover').getAttribute('d'); const m = p.match(/^M\\s*(-?[\\d.]+)[ ,]+(-?[\\d.]+)/); return { x: +m[1], y: +m[2] }; }
};
topo.on('data:add', (d) => t.events.push(['add', d]));
topo.on('data:remove', (d) => t.events.push(['remove', d]));
t.zoom0 = t.zoom(); t.r1 = t.dev('r1'); t.sw1 = t.dev('sw1'); true" >/dev/null

check "initial map: 3 devices, 2 links" "t.ids('.netmap-device') === 'r1,r2,sw1' && t.ids('.netmap-link') === 'l1,l2'"

# addDevice with a position.
js "topo.addDevice({ id: 'r3', name: 'Router-3', type: 'router', status: 'up', position: { x: 450, y: 200 } }); true" >/dev/null
check "addDevice renders the new device" "t.ids('.netmap-device') === 'r1,r2,r3,sw1' && t.dev('r3').querySelector('.netmap-device-label').textContent === 'Router-3'"
check "the new device is at its graph position" "t.near(topo.graphToScreen({x: 450, y: 200}), t.ctm('r3'), 0.5)"
check "no reload: same zoom, same DOM nodes for the other devices" "t.zoom() === t.zoom0 && t.dev('r1') === t.r1 && t.dev('sw1') === t.sw1"
check "addDevice emits data:add with the device" "t.events.length === 1 && t.events[0][0] === 'add' && t.events[0][1].type === 'device' && t.events[0][1].device.id === 'r3'"
check "exportJSON has the new device and its position" "t.pos('r3').x === 450 && t.pos('r3').y === 200"

# addDevice without a position: center of the visible area.
js "topo.addDevice({ id: 's1', name: 'Server-1', type: 'server' }); true" >/dev/null
check "addDevice without position places it at the center of the view" "(() => { const r = t.svg().getBoundingClientRect(); return t.near(t.ctm('s1'), {x: r.left + r.width / 2, y: r.top + r.height / 2}, 0.5); })()"
check "the server icon is drawn" "t.dev('s1').querySelector('.netmap-device-icon').dataset.type === 'server' && t.dev('s1').querySelector('.netmap-device-icon svg, .netmap-device-icon *') !== null"

# addLink.
js "topo.addLink({ id: 'l3', source: { device: 'sw1', interface: 'Et2' }, target: { device: 'r3', interface: 'eth1' }, status: 'up' }); true" >/dev/null
check "addLink renders the link and its interface labels" "t.link('l3') !== null && t.ifaceLabels('l3') === 2"
check "the new link starts at its source device" "t.near(t.linkStart('l3'), t.pos('sw1'), 0.5)"
check "addLink emits data:add with the link" "t.events.length === 3 && t.events[2][1].type === 'link' && t.events[2][1].link.id === 'l3'"
check "no reload after addLink" "t.zoom() === t.zoom0 && t.dev('r1') === t.r1"

# Errors change nothing.
check "duplicate device id throws" "(() => { try { topo.addDevice({ id: 'r1', name: 'x', type: 'router' }); return false; } catch (e) { return /already exists/.test(e.message); } })()"
check "link to an unknown device throws" "(() => { try { topo.addLink({ id: 'l9', source: { device: 'r1' }, target: { device: 'nope' } }); return false; } catch (e) { return /not found/.test(e.message); } })()"
check "failed calls left the map and the events alone" "t.ids('.netmap-device') === 'r1,r2,r3,s1,sw1' && t.ids('.netmap-link') === 'l1,l2,l3' && t.events.length === 3"

# updateDevice: name, type, position.
js "topo.updateDevice('r2', { name: 'Core-2' }); true" >/dev/null
check "updateDevice re-renders the label" "t.dev('r2').querySelector('.netmap-device-label').textContent === 'Core-2' && t.dev('r1').querySelector('.netmap-device-label').textContent === 'Router-1'"
js "topo.updateDevice('s1', { type: 'firewall' }); true" >/dev/null
check "updateDevice with a new type redraws the icon" "t.dev('s1').querySelector('.netmap-device-icon').dataset.type === 'firewall'"
js "topo.updateDevice('r3', { position: { x: 500, y: 300 } }); true" >/dev/null
check "updateDevice with a position moves the device" "t.near(topo.graphToScreen({x: 500, y: 300}), t.ctm('r3'), 0.5)"
check "its links follow" "(() => { const d = t.link('l3').querySelector('.netmap-link-hover').getAttribute('d'); return /500[ ,]+300\$/.test(d.trim()); })()"
check "updateDevice status still works" "(topo.updateDevice('r1', { status: 'down' }), t.dev('r1').querySelector('.netmap-device-status').style.fill.includes('down'))"

# removeLink.
js "topo.highlightLink('l1'); topo.removeLink('l1'); true" >/dev/null
check "removeLink removes the link and its labels" "t.link('l1') === null && t.ifaceLabels('l1') === 0 && t.ids('.netmap-link') === 'l2,l3'"
check "removeLink emits data:remove" "t.last().type === 'data:remove' && t.events.at(-1)[1].link.id === 'l1'"
js "topo.addLink({ id: 'l1', source: { device: 'r1', interface: 'eth1' }, target: { device: 'r2', interface: 'eth1' } }); true" >/dev/null
check "a re-added link does not keep the old highlight" "!t.link('l1').classList.contains('netmap-link-highlighted')"

# removeDevice: its links go with it.
js "topo.removeDevice('sw1'); true" >/dev/null
check "removeDevice removes the device" "t.dev('sw1') === null && t.ids('.netmap-device') === 'r1,r2,r3,s1'"
check "and every link attached to it, with their labels" "t.ids('.netmap-link') === 'l1' && t.ifaceLabels('l2') === 0 && t.ifaceLabels('l3') === 0"
check "data:remove lists the removed links" "(() => { const d = t.events.at(-1)[1]; return d.type === 'device' && d.device.id === 'sw1' && d.links.map(l => l.id).sort().join() === 'l2,l3'; })()"
check "exportJSON matches the map" "t.json().devices.map(d => d.id).sort().join() === 'r1,r2,r3,s1' && t.json().links.map(l => l.id).join() === 'l1'"
check "no reload after the removals" "t.zoom() === t.zoom0 && t.dev('r1') === t.r1"
check "removing an unknown device throws" "(() => { try { topo.removeDevice('sw1'); return false; } catch (e) { return /not found/.test(e.message); } })()"

# Page flow: click the empty canvas adds a device at that point; it can be dragged.
read -r X Y < <(js "t.xy(topo.graphToScreen({x: 30, y: 200}))" | tr -d '"')
check "graph (30, 200) is empty canvas" "document.elementFromPoint($X, $Y) === t.svg()"
click_at "$X" "$Y"
NEW=$(js "t.events.at(-1)[1].device.id" | tr -d '"')
check "canvas click added device $NEW at the click point" "t.ids('.netmap-device').split(',').length === 5 && t.near(t.ctm('$NEW'), {x: $X, y: $Y}, 0.5)"
check "the page logged data:add" "t.last().type === 'data:add'"

ab mouse move "$X" "$Y" >/dev/null
ab mouse down >/dev/null
ab mouse move $((X + 30)) $((Y + 10)) >/dev/null
ab mouse move $((X + 80)) $((Y + 40)) >/dev/null
ab mouse up >/dev/null
check "a device added after load can be dragged" "t.near(t.ctm('$NEW'), {x: $X + 80, y: $Y + 40}, 1)"

# Select it (top of the DOM after the drag), rename and remove through the page.
read -r NX NY < <(js "t.xy(t.ctm('$NEW'))" | tr -d '"')
click_at "$NX" "$NY"
check "click selects the new device" "document.getElementById('selection').textContent === 'device $NEW'"
ab fill "#rename" "Edge-9" >/dev/null
ab click "#btn-rename" >/dev/null
check "rename through the page" "t.dev('$NEW').querySelector('.netmap-device-label').textContent === 'Edge-9'"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then ab screenshot "$NETMAP_SCREENSHOT" >/dev/null; echo "  screenshot: $NETMAP_SCREENSHOT"; fi

ab click "#btn-remove" >/dev/null
check "remove through the page" "t.dev('$NEW') === null && t.last().type === 'data:remove'"
