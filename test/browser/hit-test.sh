#!/usr/bin/env bash
# Browser test of examples/hit-test.html: hitTest() names the device, curved or straight link,
# or collapsed group drawn under a screen point, agrees with the DOM, follows zoom (the hit
# areas scale), gives null on the empty canvas, outside the map and on hidden devices, and
# prefers the device raised by a real drag; the page follows the real pointer with it and
# drops palette items on what it hits; getPositions() gives every device position, after a
# real drag and inside a collapsed group.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example hit-test.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  svg() { return document.querySelector('#topology svg'); },
  k() { return d3.zoomTransform(this.svg()).k; },
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  ctm(id) { const m = this.dev(id).getScreenCTM(); return { x: m.e, y: m.f }; },
  // A point of a link's drawn hover path, at fraction f of its length, in screen coordinates.
  linkAt(id, f) {
    const p = document.querySelector('.netmap-link[data-id=\"' + id + '\"] .netmap-link-hover');
    const q = p.getPointAtLength(p.getTotalLength() * f).matrixTransform(p.getScreenCTM());
    return { x: q.x, y: q.y };
  },
  at(p, dx, dy) { return { x: p.x + (dx || 0), y: p.y + (dy || 0) }; },
  scr(x, y) { return topo.graphToScreen({ x, y }); },
  hit(p) { const h = topo.hitTest(p); return h ? h.type + ':' + h.id : 'null'; },
  // What the DOM has at a screen point: the same names as hitTest, or 'none'.
  dom(p) {
    const el = document.elementFromPoint(p.x, p.y);
    const d = el && el.closest('.netmap-device, .netmap-link, .netmap-group-icon');
    if (!d) return el && el.tagName === 'svg' ? 'null' : 'none';
    const type = d.classList.contains('netmap-device') ? 'device' : d.classList.contains('netmap-link') ? 'link' : 'group';
    return type + ':' + d.dataset.id;
  },
  same(p, want) { return this.hit(p) === want && this.dom(p) === want; },
  shown() { return document.getElementById('hit').textContent; },
  near(a, b, tol) { return Math.abs(a.x - b.x) <= (tol || 1) && Math.abs(a.y - b.y) <= (tol || 1); },
  log() { return hitLog.map(e => e.type + ' ' + e.text).join(' | '); }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }
move() { ab mouse move "$1" "$2" >/dev/null; }

# Devices, links (l1 and l2 are the two curves of a parallel pair), the empty canvas.
check "each device center hits that device, like the DOM" \
  "['r1', 'r2', 'sw1', 's1', 's2'].every(id => t.same(t.ctm(id), 'device:' + id))"
check "the two parallel curves are told apart at their middle, like the DOM" \
  "t.same(t.linkAt('l1', 0.5), 'link:l1') && t.same(t.linkAt('l2', 0.5), 'link:l2') && !t.near(t.linkAt('l1', 0.5), t.linkAt('l2', 0.5), 5)"
check "a straight link is hit along its length" \
  "[0.3, 0.5, 0.7].every(f => t.same(t.linkAt('l3', f), 'link:l3'))"
check "the empty canvas gives null, like the DOM" \
  "t.same(t.scr(150, 100), 'null') && t.same(t.scr(75, 290), 'null')"
check "the device frame: 22 left of the center is the device, 24 is not" \
  "t.hit(t.scr(-22, 0)) === 'device:r1' && t.hit(t.scr(-24, 0)) === 'null'"
check "a label is not part of its device, like the DOM (labels do not take the pointer)" "['r1', 'r2', 's2'].every(id => {
  const r = t.dev(id).querySelector('.netmap-device-label').getBoundingClientRect();
  const p = { x: r.left + 3, y: r.top + r.height / 2 };
  return t.same(p, 'null');
})"
check "where a link enters a device, the device wins" \
  "t.hit(t.scr(14, 3)) === 'device:r1'"
check "outside the map's SVG gives null (palette, sidebar)" "(() => {
  const r = t.svg().getBoundingClientRect();
  return t.hit({ x: r.left - 30, y: r.top + 100 }) === 'null' && t.hit({ x: r.right + 30, y: r.top + 100 }) === 'null';
})()"
check "a point that is not {x, y} with finite numbers throws a TypeError" \
  "(() => { try { topo.hitTest({ x: 'a', y: 1 }); return false; } catch (e) { return e instanceof TypeError; } })()"

# Zoom in with the wheel (dispatched on the SVG: agent-browser's wheel does not reach d3-zoom).
K0=$(js "t.k()")
read -r px py <<<"$(xy "t.ctm('sw1')")"
js "t.svg().dispatchEvent(new WheelEvent('wheel', {clientX: $px, clientY: $py, deltaY: -400, bubbles: true, cancelable: true}))" >/dev/null
ab wait 400 >/dev/null
check "wheel zoomed in" "t.k() > $K0 * 1.3"
check "after zoom, centers and links still hit, like the DOM" \
  "t.same(t.ctm('sw1'), 'device:sw1') && t.same(t.linkAt('l3', 0.5), 'link:l3')"
check "the link tolerance follows the zoom: 5 graph units off is in, 7 is out" "(() => {
  const a = t.linkAt('l3', 0.45), b = t.linkAt('l3', 0.55);
  const len = Math.hypot(b.x - a.x, b.y - a.y), n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  const m = t.linkAt('l3', 0.5), k = t.k();
  return t.hit(t.at(m, n.x * 5 * k, n.y * 5 * k)) === 'link:l3' && t.hit(t.at(m, n.x * 7 * k, n.y * 7 * k)) === 'null';
})()"
check "the device frame follows the zoom too" \
  "(() => { const c = t.ctm('sw1'), k = t.k(); return t.hit(t.at(c, 22 * k, 0)) === 'device:sw1' && t.hit(t.at(c, 0, 24 * k)) === 'null'; })()"
topo_fit() { js "topo.fitToView(); true" >/dev/null; ab wait 900 >/dev/null; }
topo_fit

# The page follows the real pointer with hitTest and selects what it hits.
read -r x y <<<"$(xy "t.ctm('sw1')")"
move "$x" "$y"
check "pointer on Switch-1: the page shows and selects it" \
  "t.shown() === '{\"type\":\"device\",\"id\":\"sw1\"}' && topo.getSelection().devices.join() === 'sw1'"
read -r x y <<<"$(xy "t.linkAt('l2', 0.5)")"
move "$x" "$y"
check "pointer on the l2 curve: the page shows and selects l2" \
  "t.shown() === '{\"type\":\"link\",\"id\":\"l2\"}' && topo.getSelection().links.join() === 'l2'"
read -r x y <<<"$(xy "t.scr(150, 100)")"
move "$x" "$y"
check "pointer on the empty canvas: null, selection cleared" \
  "t.shown() === 'null' && topo.getSelection().devices.length === 0 && topo.getSelection().links.length === 0"

# Real drag of Router-2 over Switch-1: the dragged device is raised and wins the overlap.
read -r x y <<<"$(xy "t.ctm('r2')")"
read -r tx ty <<<"$(xy "t.scr(170, 200)")"
ab mouse move "$x" "$y" >/dev/null
ab mouse down left >/dev/null
for i in 1 2 3 4; do ab mouse move $((x + (tx - x) * i / 4)) $((y + (ty - y) * i / 4)) >/dev/null; done
ab mouse up left >/dev/null
check "the drag moved Router-2 and getPositions() gives where it was dropped" "(() => {
  const p = topo.getPositions().r2, end = hitLog.filter(e => e.type === 'device:dragend').pop();
  return t.near(topo.graphToScreen(p), t.ctm('r2'), 0.5) && Math.abs(p.x - 170) < 3 && Math.abs(p.y - 200) < 3 && end && end.text.startsWith('r2 at');
})()"
check "in the overlap the raised Router-2 wins, like the DOM" "t.same(t.scr(160, 200), 'device:r2')"
check "next to the overlap Switch-1 is still hit" "t.hit(t.scr(130, 200)) === 'device:sw1'"
check "getPositions() gives every device" \
  "Object.keys(topo.getPositions()).sort().join() === 'r1,r2,s1,s2,sw1' && topo.getPositions().r1.x === 0 && topo.getPositions().s2.y === 380"
js "topo.updateDevice('r2', { position: { x: 300, y: 0 } }); true" >/dev/null

# Collapsed group: its icon is hit, the hidden devices are not; positions are kept.
ab click "#btn-collapse" >/dev/null
check "DC collapsed" "topo.isGroupCollapsed('dc') && !t.dev('s1')"
check "the group icon is hit as a group, like the DOM" "t.same(t.scr(150, 380), 'group:dc')"
check "where the hidden Server-1 is, nothing is hit" "t.hit(t.scr(50, 380)) === 'null'"
check "getPositions() keeps the hidden devices' own positions" \
  "JSON.stringify(topo.getPositions().s1) === '{\"x\":50,\"y\":380}' && JSON.stringify(topo.getPositions().s2) === '{\"x\":250,\"y\":380}'"
check "a drop on the collapsed group is refused by the page" \
  "dropAt('router', t.scr(150, 380)).type === 'group' && t.log().includes('refused drop on collapsed group dc')"
ab click "#btn-collapse" >/dev/null
check "DC expanded: Server-1 is hit again" "t.same(t.ctm('s1'), 'device:s1')"

# Drops from the palette go where hitTest says.
check "drop on the l3 link inserts the new device in it" "(() => {
  const h = dropAt('switch', t.linkAt('l3', 0.5));
  const links = topo.exportJSON().links.map(l => l.id);
  return h.type === 'link' && h.id === 'l3' && !links.includes('l3') && links.includes('n2-a') && links.includes('n2-b');
})()"
check "the inserted device is where it was dropped, and is hit there" \
  "t.hit(t.ctm('n2')) === 'device:n2' && t.near(topo.getPositions().n2, { x: 225, y: 100 }, 3)"
check "drop on Server-2 adds a device linked to it" \
  "dropAt('router', t.ctm('s2')).id === 's2' && topo.exportJSON().links.some(l => l.id === 'n3-l' && l.source.device === 's2')"
check "drop on the empty canvas adds a device at that graph point" \
  "dropAt('router', t.scr(-60, 200)) === null && t.near(topo.getPositions().n4, { x: -60, y: 200 }, 0.01) && t.same(t.scr(-60, 200), 'device:n4')"
check "the sidebar lists the positions of every device" \
  "document.getElementById('positions').textContent.split('\n').length === 8"
# A real HTML5 drag from the palette (agent-browser drops on the center of the target's box:
# the icon's box is centered on the device).
ab drag ".palette-item[data-type=switch]" ".netmap-device[data-id=sw1] .netmap-device-icon" >/dev/null
check "real drag of the Switch palette item onto Switch-1 links a new device n5 to it" \
  "hitLog[hitLog.length - 1].text === 'n5 linked to device sw1' && topo.exportJSON().links.some(l => l.id === 'n5-l' && l.source.device === 'sw1')"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  read -r x y <<<"$(xy "t.linkAt('n2-a', 0.5)")"
  move "$x" "$y"
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
