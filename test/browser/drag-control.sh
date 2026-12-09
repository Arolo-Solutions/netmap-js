#!/usr/bin/env bash
# Browser test of examples/drag-control.html: real mouse drags move a device and a
# group; setDraggable(false) (the Lock button) stops both, a press on a device then pans
# the canvas, clicks still reach the devices; setDraggable(true) restores dragging; the
# first click on a device that is not last in the DOM is not lost; option draggable.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example drag-control.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  ctm(id) { const m = this.dev(id).getScreenCTM(); return { x: m.e, y: m.f }; },
  pos(id) { return topo.exportJSON().devices.find(d => d.id === id).position; },
  near(a, b, eps) { return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps; },
  svg() { return document.querySelector('#topology svg.netmap-topology'); },
  zoom() { const z = d3.zoomTransform(this.svg()); return z.k + ',' + z.x + ',' + z.y; },
  linkStart(id) { const p = document.querySelector('.netmap-link[data-id=\"' + id + '\"] .netmap-link-hover').getAttribute('d'); const m = p.match(/^M\\s*(-?[\\d.]+)[ ,]+(-?[\\d.]+)/); return { x: +m[1], y: +m[2] }; },
  types() { return dragLog.map(e => e.type + ':' + e.id).join(' '); },
  groupPoint() {
    const a = topo.graphToScreen({ x: 150, y: 0 });
    for (let dy = -10; dy >= -80; dy -= 2) {
      const el = document.elementFromPoint(a.x, a.y + dy);
      if (el && el.classList.contains('netmap-group')) return { x: Math.round(a.x), y: Math.round(a.y + dy) };
    }
    return null;
  }
}; true" >/dev/null

# xy <js point expression>: prints 'x y' rounded, for the mouse commands.
xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

# drag_from <x> <y> <dx> <dy>: a real mouse drag in a few steps.
drag_from() {
  local x=$1 y=$2 dx=$3 dy=$4
  ab mouse move "$x" "$y" >/dev/null
  ab mouse down left >/dev/null
  for i in 1 2 3 4; do
    ab mouse move $((x + dx * i / 4)) $((y + dy * i / 4)) >/dev/null
  done
  ab mouse up left >/dev/null
}

check "dragging is on by default" "topo.isDraggable() === true && !document.getElementById('topology').classList.contains('netmap-drag-off')"
check "Router-1 is not last in the DOM" "t.dev('r1').nextElementSibling !== null"

# First click on a device that is not last in the DOM (the old raise on mousedown dropped it).
read -r x y <<<"$(xy "t.ctm('r1')")"
click_at "$x" "$y"
check "first click on Router-1 emits device:click" "dragLog.some(e => e.type === 'device:click' && e.id === 'r1')"
check "a click without move does not raise the device" "t.dev('r1').nextElementSibling !== null"

# Drag Router-2 by (80, 60) screen pixels.
js "dragLog.splice(0); t.zoom0 = t.zoom(); t.k = d3.zoomTransform(t.svg()).k; t.r2 = t.pos('r2'); true" >/dev/null
read -r x y <<<"$(xy "t.ctm('r2')")"
drag_from "$x" "$y" 80 60
check "drag moves Router-2 by the mouse delta (graph units)" "t.near(t.pos('r2'), { x: t.r2.x + 80 / t.k, y: t.r2.y + 60 / t.k }, 1)"
check "the device is drawn under the pointer" "t.near(t.ctm('r2'), { x: $x + 80, y: $y + 60 }, 1)"
check "the dragged device is raised (last in the DOM)" "t.dev('r2').nextElementSibling === null"
check "its link follows" "t.near(t.linkStart('l3'), t.pos('r2'), 0.5)"
check "dragstart then dragend, dragend at the new position" "t.types() === 'device:dragstart:r2 device:dragend:r2' && t.near(dragLog[1], t.pos('r2'), 0.01)"
check "a device drag does not pan" "t.zoom() === t.zoom0"

# Group drag moves both group devices.
js "dragLog.splice(0); t.r1 = t.pos('r1'); t.r2 = t.pos('r2'); t.sw1 = t.pos('sw1'); true" >/dev/null
check "a point on the Core group background was found" "t.groupPoint() !== null"
read -r x y <<<"$(xy "t.groupPoint()")"
drag_from "$x" "$y" 0 -40
check "group drag moves Router-1 and Router-2" "t.near(t.pos('r1'), { x: t.r1.x, y: t.r1.y - 40 / t.k }, 1) && t.near(t.pos('r2'), { x: t.r2.x, y: t.r2.y - 40 / t.k }, 1)"
check "group drag leaves Switch-1 alone" "t.near(t.pos('sw1'), t.sw1, 0.01)"

# Lock: setDraggable(false) through the page button.
ab click "#btn-lock" >/dev/null
check "Lock calls setDraggable(false)" "topo.isDraggable() === false && document.getElementById('topology').classList.contains('netmap-drag-off')"
check "the group no longer shows a grab cursor" "getComputedStyle(document.querySelector('.netmap-group')).cursor === 'default'"

js "dragLog.splice(0); t.zoom0 = t.zoom(); t.r1 = t.pos('r1'); t.r2 = t.pos('r2'); t.sw1 = t.pos('sw1'); t.s1 = t.pos('s1'); true" >/dev/null
read -r x y <<<"$(xy "t.ctm('sw1')")"
drag_from "$x" "$y" 80 60
check "locked: Switch-1 keeps its graph position" "t.near(t.pos('sw1'), t.sw1, 0.01)"
check "locked: no drag events" "dragLog.length === 0"
check "locked: the press on a device panned the canvas by the mouse delta" "(() => { const z = d3.zoomTransform(t.svg()); const z0 = t.zoom0.split(',').map(Number); return Math.abs(z.x - z0[1] - 80) <= 1 && Math.abs(z.y - z0[2] - 60) <= 1; })()"
check "locked: Switch-1 moved on screen with the pan" "t.near(t.ctm('sw1'), { x: $x + 80, y: $y + 60 }, 1)"

read -r x y <<<"$(xy "t.groupPoint()")"
drag_from "$x" "$y" 0 -40
check "locked: a group drag moves no device" "t.near(t.pos('r1'), t.r1, 0.01) && t.near(t.pos('r2'), t.r2, 0.01) && dragLog.length === 0"

read -r x y <<<"$(xy "t.ctm('s1')")"
click_at "$x" "$y"
check "locked: a click on a device still emits device:click" "t.types() === 'device:click:s1'"

# Unlock: dragging works again.
ab click "#btn-lock" >/dev/null
check "Unlock calls setDraggable(true)" "topo.isDraggable() === true && !document.getElementById('topology').classList.contains('netmap-drag-off')"
js "dragLog.splice(0); t.zoom0 = t.zoom(); t.s1 = t.pos('s1'); true" >/dev/null
read -r x y <<<"$(xy "t.ctm('s1')")"
drag_from "$x" "$y" -60 0
check "unlocked: Server-1 is dragged again" "t.near(t.pos('s1'), { x: t.s1.x - 60 / t.k, y: t.s1.y }, 1) && t.zoom() === t.zoom0"

# setDraggable before load and option draggable: false.
check "option draggable: false starts locked, setDraggable works before load()" "(() => {
  const box = document.createElement('div'); document.body.appendChild(box);
  const m = new NetMap({ container: box, layout: 'manual', draggable: false, controls: false });
  const a = m.isDraggable() === false;
  m.setDraggable(true); m.setDraggable(false);
  m.load({ devices: [{ id: 'x', name: 'X', type: 'router', position: { x: 0, y: 0 } }], links: [] });
  const b = m.isDraggable() === false && box.classList.contains('netmap-drag-off');
  m.setDraggable(true);
  const c = !box.classList.contains('netmap-drag-off');
  m.destroy(); box.remove();
  return a && b && c;
})()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab click "#btn-lock" >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
