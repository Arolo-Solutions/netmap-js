#!/usr/bin/env bash
# Browser test of examples/canvas-events.html: screenToGraph / graphToScreen
# against the rendered SVG, canvas:click and canvas:contextmenu, through pan and zoom.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example canvas-events.html

# Helpers in the page: device origin on screen from the SVG itself, and an empty point.
js "window.t = {
  ctm(id) { const m = document.querySelector('.netmap-device[data-id=\"' + id + '\"]').getScreenCTM(); return { x: m.e, y: m.f }; },
  near(a, b, eps) { return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps; },
  svg() { return document.querySelector('#topology svg.netmap-topology'); },
  emptyAt(p) { return document.elementFromPoint(p.x, p.y) === this.svg(); },
  last() { return window.canvasLog[window.canvasLog.length - 1]; },
  count(type) { return window.canvasLog.filter(e => e.type === type).length; },
  k() { return d3.zoomTransform(this.svg()).k; },
  xy(p) { return Math.round(p.x) + ' ' + Math.round(p.y); }
}; true" >/dev/null

check "screenToGraph and graphToScreen return null before load" \
  "(() => { const d = document.createElement('div'); document.body.appendChild(d); const m = new topo.constructor({ container: d }); const r = m.screenToGraph({x: 1, y: 1}) === null && m.graphToScreen({x: 1, y: 1}) === null; d.remove(); return r; })()"
check "graphToScreen matches the rendered device (identity zoom)" "t.near(topo.graphToScreen({x: 300, y: 0}), t.ctm('r2'), 0.5)"

ab click "#btn-fit" >/dev/null
ab wait 900 >/dev/null
check "fit changed the zoom" "Math.abs(t.k() - 1) > 0.01"
check "graphToScreen matches every device after fit" "['r1', 'r2', 'sw1'].every(id => { const d = topo.exportJSON().devices.find(x => x.id === id); return t.near(topo.graphToScreen(d.position), t.ctm(id), 0.5); })"
check "screenToGraph inverts graphToScreen" "t.near(topo.screenToGraph(topo.graphToScreen({x: 123.25, y: -45.5})), {x: 123.25, y: -45.5}, 1e-6)"
check "screenToGraph rejects a bad point" "(() => { try { topo.screenToGraph({x: 'a'}); return false; } catch (e) { return e instanceof TypeError; } })()"

# Empty canvas point: graph (0, 200), left of Switch-1, below Router-1.
read -r X Y < <(js "t.xy(topo.graphToScreen({x: 0, y: 200}))" | tr -d '"')
check "graph (0, 200) is empty canvas" "t.emptyAt({x: $X, y: $Y})"

click_at "$X" "$Y"
check "click on empty canvas emits canvas:click" "t.count('canvas:click') === 1 && t.last().type === 'canvas:click'"
check "canvas:click point is the graph point under the pointer" "t.near(t.last().point, topo.screenToGraph({x: $X, y: $Y}), 1e-6) && t.near(t.last().point, {x: 0, y: 200}, 1 / t.k())"
check "canvas:click carries the DOM event" "t.last().client.x === $X && t.last().client.y === $Y"

# The device on top of the DOM: Drag raises a device on mousedown, which drops the
# first click on any other device (follow-up for the drag control sub-task).
TOP=$(js "[...document.querySelectorAll('.netmap-device')].pop().dataset.id" | tr -d '"')
read -r DX DY < <(js "t.xy(t.ctm('$TOP'))" | tr -d '"')
click_at "$DX" "$DY"
check "click on a device is not a canvas click" "t.count('canvas:click') === 1 && t.last().type === 'device:click' && t.last().id === '$TOP'"

click_at "$X" "$Y" right
check "right-click on empty canvas emits canvas:contextmenu" "t.count('canvas:contextmenu') === 1 && t.last().type === 'canvas:contextmenu'"
check "canvas:contextmenu point is the graph point" "t.near(t.last().point, {x: 0, y: 200}, 1 / t.k())"
check "native menu suppressed when a handler is registered" "t.last().prevented === true"

# Pan: drag the canvas by (120, 80). The drag must not end with a canvas:click.
ab mouse move "$X" "$Y" >/dev/null
ab mouse down >/dev/null
ab mouse move $((X + 40)) $((Y + 30)) >/dev/null
ab mouse move $((X + 120)) $((Y + 80)) >/dev/null
ab mouse up >/dev/null
check "a pan does not emit canvas:click" "t.count('canvas:click') === 1"
check "pan moved the graph: graph (0, 200) is now 120, 80 further" "t.near(topo.graphToScreen({x: 0, y: 200}), {x: $X + 120, y: $Y + 80}, 1)"
check "graphToScreen matches the devices after pan" "['r1', 'r2', 'sw1'].every(id => { const d = topo.exportJSON().devices.find(x => x.id === id); return t.near(topo.graphToScreen(d.position), t.ctm(id), 0.5); })"
check "markers follow the pan" "window.canvasMarkers.every(m => { const r = m.el.getBoundingClientRect(); return t.near({x: r.left + r.width / 2, y: r.top + r.height / 2}, topo.graphToScreen(m.point), 1); })"

# Zoom with the wheel around the point. agent-browser's "mouse wheel" does not reach
# d3-zoom, so the wheel event is dispatched on the SVG (d3 reads clientX/Y from it).
K0=$(js "t.k()")
read -r PX PY < <(js "t.xy(topo.graphToScreen({x: 0, y: 200}))" | tr -d '"')
js "t.svg().dispatchEvent(new WheelEvent('wheel', {clientX: $PX, clientY: $PY, deltaY: -300, bubbles: true, cancelable: true}))" >/dev/null
ab wait 400 >/dev/null
check "wheel zoomed in" "t.k() > $K0 * 1.05"
check "graphToScreen matches the devices after zoom" "['r1', 'r2', 'sw1'].every(id => { const d = topo.exportJSON().devices.find(x => x.id === id); return t.near(topo.graphToScreen(d.position), t.ctm(id), 0.5); })"
read -r ZX ZY < <(js "t.xy(topo.graphToScreen({x: 0, y: 200}))" | tr -d '"')
check "graph (0, 200) is still empty canvas after zoom" "t.emptyAt({x: $ZX, y: $ZY})"
click_at "$ZX" "$ZY"
check "canvas:click after pan and zoom gives the same graph point" "t.count('canvas:click') === 2 && t.near(t.last().point, {x: 0, y: 200}, 1 / t.k())"
check "markers follow the zoom" "window.canvasMarkers.every(m => { const r = m.el.getBoundingClientRect(); return t.near({x: r.left + r.width / 2, y: r.top + r.height / 2}, topo.graphToScreen(m.point), 1); })"

ab click "#btn-fit" >/dev/null
ab wait 900 >/dev/null
check "markers follow fitToView" "window.canvasMarkers.every(m => { const r = m.el.getBoundingClientRect(); return t.near({x: r.left + r.width / 2, y: r.top + r.height / 2}, topo.graphToScreen(m.point), 1); })"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then ab screenshot "$NETMAP_SCREENSHOT" >/dev/null; echo "  screenshot: $NETMAP_SCREENSHOT"; fi
