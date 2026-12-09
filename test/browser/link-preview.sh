#!/usr/bin/env bash
# Browser test of examples/link-preview.html: in link mode a real click on a device starts
# the preview, the line follows the real pointer (dashed, in graph coordinates), snaps solid
# on the device under it, turns red on the source itself or a refused device, never takes the
# pointer (the click on the target device still adds the link), sits above the links and under
# the devices, follows zoom, re-renders and moves, hides when the pointer leaves the map, and
# stops on Escape, a canvas click, or the removal of its source device.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example link-preview.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  svg() { return document.querySelector('#topology svg'); },
  line() { return document.querySelector('.netmap-link-preview'); },
  shown() { return getComputedStyle(this.line()).display !== 'none'; },
  style() { return getComputedStyle(this.line()); },
  attr(a) { return +this.line().getAttribute(a); },
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  ctm(id) { const m = this.dev(id).getScreenCTM(); return { x: m.e, y: m.f }; },
  // A graph point of the line, in screen coordinates (through the line's own CTM).
  lineScreen(end) {
    const l = this.line(), p = this.svg().createSVGPoint();
    p.x = this.attr(end === 1 ? 'x1' : 'x2'); p.y = this.attr(end === 1 ? 'y1' : 'y2');
    return p.matrixTransform(l.getScreenCTM());
  },
  near(a, b, tol) { return Math.abs(a.x - b.x) <= (tol || 1) && Math.abs(a.y - b.y) <= (tol || 1); },
  preview() { return JSON.stringify(topo.getLinkPreview()); },
  types() { return previewLog.map(e => e.type).join(' '); },
  layerIndex(sel) { return [...document.querySelector('.netmap-content').children].findIndex(c => c.matches(sel)); }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }
move() { ab mouse move "$1" "$2" >/dev/null; }

BLUE='rgb(47, 111, 222)'
RED='rgb(217, 48, 37)'
DARK_BLUE='rgb(110, 162, 255)'
DARK_RED='rgb(255, 107, 94)'

check "no preview and no line at start" "topo.getLinkPreview() === null && t.line() && !t.shown()"
check "the preview layer is above the links and under the devices" \
  "t.layerIndex('.netmap-links') < t.layerIndex('.netmap-link-preview-layer') && t.layerIndex('.netmap-link-preview-layer') < t.layerIndex('.netmap-devices')"

ab click "#btn-link" >/dev/null
check "link mode turns dragging off" "topo.isDraggable() === false"

# Real click on Router-1 starts the preview; no target yet, so nothing drawn.
read -r x y <<<"$(xy "t.ctm('r1')")"
click_at "$x" "$y"
check "click on Router-1 starts the preview from it" "t.preview() === '{\"from\":\"r1\",\"to\":null,\"point\":null,\"valid\":true}' && !t.shown()"

# Pointer on an empty point: dashed line from Router-1's center to the pointer.
read -r px py <<<"$(xy "topo.graphToScreen({ x: 160, y: 330 })")"
check "the canvas point is empty" "document.elementFromPoint($px, $py).tagName === 'svg'"
move "$px" "$py"
check "the line is drawn to the pointer" "t.shown() && !t.line().classList.contains('netmap-link-preview-snap') && !t.line().classList.contains('netmap-link-preview-invalid')"
check "it starts at Router-1's center" "t.attr('x1') === 0 && t.attr('y1') === 0 && t.near(t.lineScreen(1), t.ctm('r1'))"
check "it ends under the pointer (graph point through screenToGraph)" "t.near(t.lineScreen(2), { x: $px, y: $py }) && Math.abs(t.attr('x2') - 160) < 1.5 && Math.abs(t.attr('y2') - 330) < 1.5"
check "dashed, in the theme color" "t.style().stroke === '$BLUE' && t.style().strokeDasharray !== 'none'"
check "getLinkPreview gives the point" "topo.getLinkPreview().to === null && Math.abs(topo.getLinkPreview().point.x - 160) < 1.5"
check "the line never takes the pointer" "t.style().pointerEvents === 'none' && (() => {
  const m = t.lineScreen(1), n = t.lineScreen(2);
  const el = document.elementFromPoint((m.x + 3 * n.x) / 4, (m.y + 3 * n.y) / 4);
  return !el.closest('.netmap-link-preview-layer');
})()"

# Pointer on Switch-1: snaps on its center, solid.
read -r x y <<<"$(xy "t.ctm('sw1')")"
move "$((x + 6))" "$((y + 6))"
check "on Switch-1 the line snaps on its center" "t.line().classList.contains('netmap-link-preview-snap') && t.attr('x2') === 150 && t.attr('y2') === 200 && t.line().dataset.to === 'sw1'"
check "snapped: solid line" "t.style().strokeDasharray === 'none' && t.style().stroke === '$BLUE'"

# Pointer on a refused device (mgmt) and on the source itself: red.
read -r x y <<<"$(xy "t.ctm('mgmt')")"
move "$x" "$y"
check "on the refused mgmt device the line is red" "t.line().classList.contains('netmap-link-preview-invalid') && t.style().stroke === '$RED' && topo.getLinkPreview().valid === false"
read -r x y <<<"$(xy "t.ctm('r1')")"
move "$((x + 5))" "$y"
check "on the source device itself the line is red" "t.line().classList.contains('netmap-link-preview-invalid') && topo.getLinkPreview().to === 'r1' && topo.getLinkPreview().valid === false"

# A click on the refused device adds nothing and keeps the preview.
read -r x y <<<"$(xy "t.ctm('mgmt')")"
click_at "$x" "$y"
check "a click on mgmt adds no link and keeps the preview" "topo.exportJSON().links.length === 2 && topo.getLinkPreview().from === 'r1'"

# A real click on Server-1, under the end of the snapped line, adds the link.
read -r x y <<<"$(xy "t.ctm('s1')")"
move "$x" "$y"
check "snapped on Server-1" "t.line().dataset.to === 's1'"
click_at "$x" "$y"
check "the click reaches Server-1 and adds the link r1 to s1" "topo.exportJSON().links.some(l => l.id === 'new1' && l.source.device === 'r1' && l.target.device === 's1')"
check "the preview stopped, the line is hidden" "topo.getLinkPreview() === null && !t.shown()"

# Zoom: the line lives in the zoomed content and follows it.
read -r x y <<<"$(xy "t.ctm('r2')")"
click_at "$x" "$y"
read -r px py <<<"$(xy "topo.graphToScreen({ x: 160, y: 330 })")"
move "$px" "$py"
js "t.k0 = d3.zoomTransform(t.svg()).k; true" >/dev/null
# agent-browser's "mouse wheel" does not reach d3-zoom (see canvas-events.sh): dispatch it.
js "t.svg().dispatchEvent(new WheelEvent('wheel', {clientX: $px, clientY: $py, deltaY: -300, bubbles: true, cancelable: true}))" >/dev/null
ab wait 400 >/dev/null
check "the wheel zoomed the map" "d3.zoomTransform(t.svg()).k > t.k0"
check "after zoom the line still starts at Router-2's center" "t.near(t.lineScreen(1), t.ctm('r2'))"

# The source moves (re-render through updateDevice): the line follows.
js "topo.updateDevice('r2', { position: { x: 320, y: 40 } }); true" >/dev/null
check "the line follows its source device" "t.attr('x1') === 320 && t.attr('y1') === 40 && t.near(t.lineScreen(1), t.ctm('r2')) && t.shown()"
js "topo.updateDevice('r2', { name: 'Router-2b' }); true" >/dev/null
check "a re-render keeps the line" "t.shown() && topo.getLinkPreview().from === 'r2'"

# Pointer off the map: hidden, still active; back on: drawn again.
move 1270 400
check "pointer off the map hides the line, the preview stays" "!t.shown() && topo.getLinkPreview().from === 'r2' && topo.getLinkPreview().point === null"
read -r px py <<<"$(xy "topo.graphToScreen({ x: 160, y: 330 })")"
move "$px" "$py"
check "back on the map, the line is drawn again" "t.shown()"

# Escape cancels.
ab press Escape >/dev/null
check "Escape stops the preview" "topo.getLinkPreview() === null && !t.shown() && t.types().split(' ').pop() === 'cancel'"

# A canvas click cancels.
read -r x y <<<"$(xy "t.ctm('sw1')")"
click_at "$x" "$y"
read -r px py <<<"$(xy "topo.graphToScreen({ x: 160, y: 330 })")"
move "$px" "$py"
check "a new preview from Switch-1" "topo.getLinkPreview().from === 'sw1' && t.shown()"
click_at "$px" "$py"
check "a canvas click stops it" "topo.getLinkPreview() === null && !t.shown()"

# Dark theme colors.
read -r x y <<<"$(xy "t.ctm('sw1')")"
click_at "$x" "$y"
read -r px py <<<"$(xy "topo.graphToScreen({ x: 160, y: 330 })")"
move "$px" "$py"
ab click "#btn-theme" >/dev/null
check "dark theme: the line follows the theme color" "t.style().stroke === '$DARK_BLUE'"
js "topo.updateLinkPreview('mgmt', { valid: false }); true" >/dev/null
check "dark theme: refused in the dark red" "t.style().stroke === '$DARK_RED'"
ab click "#btn-theme" >/dev/null

# Removing the snapped target drops it; removing the source stops the preview.
js "topo.updateLinkPreview('s1'); topo.removeDevice('s1'); true" >/dev/null
check "removing the snapped target hides the line, the preview stays" "!t.shown() && t.preview() === '{\"from\":\"sw1\",\"to\":null,\"point\":null,\"valid\":true}'"
js "topo.updateLinkPreview({ x: 10, y: 10 }); topo.removeDevice('sw1'); true" >/dev/null
check "removing the source device stops the preview" "topo.getLinkPreview() === null && !t.shown()"

# API checks on a fresh map: errors, before load(), load() pruning.
check "startLinkPreview throws for an unknown device, update ignores calls when inactive" "(() => {
  let a = false; try { topo.startLinkPreview('ghost'); } catch (e) { a = /not found/.test(e.message); }
  topo.updateLinkPreview('r1');
  return a && topo.getLinkPreview() === null;
})()"
check "load() without the source stops the preview" "(() => {
  const box = document.createElement('div'); box.style.cssText = 'width:200px;height:200px'; document.body.appendChild(box);
  const m = new NetMap({ container: box, layout: 'manual', controls: false });
  const dev = (id, x) => ({ id, name: id, type: 'router', position: { x, y: 0 } });
  m.load({ devices: [dev('x', 0), dev('y', 100)], links: [] });
  m.startLinkPreview('x').updateLinkPreview('y');
  const line = box.querySelector('.netmap-link-preview');
  const a = getComputedStyle(line).display !== 'none' && line.getAttribute('x2') === '100';
  m.load({ devices: [dev('y', 100)], links: [] });
  const b = m.getLinkPreview() === null && getComputedStyle(line).display === 'none';
  m.destroy(); box.remove();
  return a && b;
})()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  # A fresh session: in the reused one the reopened page never ran its fitToView animation.
  agent-browser close >/dev/null 2>&1 || true
  export AGENT_BROWSER_SESSION="$AGENT_BROWSER_SESSION-shot"
  open_example link-preview.html >/dev/null
  ab wait 900 >/dev/null   # initial fitToView animation
  ab click "#btn-link" >/dev/null
  read -r x y <<<"$(xy "(() => { const m = document.querySelector('.netmap-device[data-id=r1]').getScreenCTM(); return { x: m.e, y: m.f }; })()")"
  click_at "$x" "$y"
  read -r px py <<<"$(xy "topo.graphToScreen({ x: 175, y: 330 })")"
  move "$px" "$py"
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
  agent-browser close >/dev/null 2>&1 || true
fi
