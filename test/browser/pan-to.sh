#!/usr/bin/env bash
# Browser test of examples/pan-to.html: a click on a device under the left panel pans the
# view, at the same zoom, by the smallest move that brings the device beside the panel; a
# visible device does not move the view; right and top insets; a link, a collapsed group, a
# device hidden in it and a graph point as targets; onlyIfHidden false centers; animated and
# not animated; a press on the map stops the transition; bad options and an unknown id
# throw; nothing before load().
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example pan-to.html

js "window.t = {
  svg() { return document.querySelector('#topology svg.netmap-topology'); },
  tr() { return d3.zoomTransform(this.svg()); },
  box() { return this.svg().getBoundingClientRect(); },
  // Screen point of a device, relative to the map's top-left corner.
  at(id) { const p = topo.graphToScreen(topo.getPositions()[id]), b = this.box(); return { x: p.x - b.left, y: p.y - b.top }; },
  // The device's frame (46 graph units) left edge, relative to the map.
  left(id) { return this.at(id).x - 23 * this.tr().k; },
  same(a, b) { return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.k - b.k) < 1e-9; },
  frames(n) { return new Promise(r => { const f = () => (--n <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); }); },
  wait(ms) { return new Promise(r => setTimeout(r, ms)); },
  fit() { topo.fitToView({ animate: false }); document.getElementById('panel').hidden = true; zooms.length = 0; return true; },
  throws(fn, type) { try { fn(); return false; } catch (e) { return e instanceof type; } }
}; true" >/dev/null
check "the map is fitted by autoFit" "(async () => { await t.frames(3); return t.tr().k > 0; })()"

# A real click on Router-1, under the panel once it opens: animated pan to its right.
js "t.fit()" >/dev/null
check "Router-1 sits where the panel will open" "t.left('r1') < PANEL_COVER"
point=$(js "(() => { const p = topo.graphToScreen(topo.getPositions().r1); return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"')
js "window.before = { ...t.tr() }; true" >/dev/null
click_at ${point}
check "the click opened the panel and called panTo" "!document.getElementById('panel').hidden && panLog.at(-1).startsWith(\"panTo('r1'\")"
check "animated: not at the end in the first frames" "(async () => {
  await t.frames(2);
  return t.left('r1') < PANEL_COVER + 24 - 1;
})()"
check "after the transition: the frame is 24 px beside the panel, the zoom kept, no vertical move" "(async () => {
  await t.wait(450);
  return Math.abs(t.left('r1') - (PANEL_COVER + 24)) < 0.5 && t.tr().k === before.k && Math.abs(t.tr().y - before.y) < 0.01
    && zooms.length > 2;
})()"

# Visible target: no move, no event.
check "a device already visible: no move and no view:zoom" "(async () => {
  t.fit();
  const now = { ...t.tr() };
  topo.panTo('sw1', { insets: { left: PANEL_COVER } });
  await t.wait(400);
  return t.same(now, t.tr()) && zooms.length === 0;
})()"

# Not animated: applied at once, one event.
check "animate false: Server-1 beside the panel at once, a single view:zoom" "(() => {
  t.fit();
  const k = t.tr().k;
  topo.panTo('s1', { insets: { left: PANEL_COVER }, animate: false });
  return Math.abs(t.left('s1') - (PANEL_COVER + 24)) < 0.5 && t.tr().k === k && zooms.length === 1;
})()"

# Right and top insets.
check "a right inset moves Router-2 left of it" "(() => {
  t.fit();
  const w = t.box().width;
  topo.panTo('r2', { insets: { right: 400 }, animate: false, margin: 10 });
  return Math.abs(t.at('r2').x + 23 * t.tr().k - (w - 410)) < 0.5;
})()"
check "a top inset moves Router-1 under it" "(() => {
  t.fit();
  topo.panTo('r1', { insets: { top: 200 }, animate: false, margin: 0 });
  return Math.abs(t.at('r1').y - 23 * t.tr().k - 200) < 0.5;
})()"

# Other targets.
check "a link: its middle comes beside the panel" "(() => {
  t.fit();
  topo.panTo('l4', { insets: { left: PANEL_COVER }, animate: false, margin: 0 });
  const a = t.at('sw1'), b = t.at('s1');
  return Math.abs((a.x + b.x) / 2 - PANEL_COVER) < 0.5;
})()"
check "a device hidden in the collapsed group: the group icon comes into view" "(() => {
  t.fit();
  topo.panTo('h2', { insets: { right: 700 }, animate: false, margin: 0 });
  const icon = document.querySelector('#topology .netmap-group-icon[data-id=\"hosts\"] circle').getBoundingClientRect();
  return Math.abs(icon.right - t.box().left - (t.box().width - 700)) < 1;
})()"
check "a graph point, centered with onlyIfHidden false" "(() => {
  t.fit();
  topo.panTo({ x: 350, y: 220 }, { insets: { left: PANEL_COVER }, onlyIfHidden: false, animate: false });
  const b = t.box(), p = topo.graphToScreen({ x: 350, y: 220 });
  return Math.abs(p.x - b.left - (PANEL_COVER + b.width) / 2) < 0.5 && Math.abs(p.y - b.top - b.height / 2) < 0.5;
})()"

# A press on the map stops an animated pan, as for fitToView.
t_press=$(js "(() => { t.fit(); const b = t.box(); return Math.round(b.left + b.width / 2) + ' ' + Math.round(b.top + b.height - 20); })()" | tr -d '"')
js "topo.panTo('r1', { insets: { left: PANEL_COVER }, duration: 3000 }); true" >/dev/null
# shellcheck disable=SC2086
ab mouse move ${t_press} >/dev/null
ab mouse down left >/dev/null
ab mouse up left >/dev/null
check "a press on the empty canvas stops the transition" "(async () => {
  const now = { ...t.tr() };
  await t.wait(400);
  return t.same(now, t.tr()) && t.left('r1') < PANEL_COVER + 23;
})()"

# Errors and before load().
check "an unknown id throws an Error, not a TypeError" \
  "(() => { try { topo.panTo('nope'); return false; } catch (e) { return !(e instanceof TypeError) && /nope/.test(e.message); } })()"
check "bad options and targets throw a TypeError" "t.throws(() => topo.panTo('r1', { animate: 'no' }), TypeError)
  && t.throws(() => topo.panTo('r1', { insets: { left: -1 } }), TypeError)
  && t.throws(() => topo.panTo('r1', { insets: 336 }), TypeError)
  && t.throws(() => topo.panTo(42), TypeError)"
check "before load(): no throw, nothing drawn" "(() => {
  const a = document.createElement('div'); a.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:200px'; document.body.append(a);
  const m = new NetMap({ container: a, controls: false });
  m.panTo('r1', { insets: { left: 100 } });
  m.panTo({ x: 0, y: 0 });
  const ok = !a.querySelector('svg');
  m.destroy(); a.remove();
  return ok;
})()"
check "autoFit does not undo panTo while the size stays" "(async () => {
  t.fit();
  topo.panTo('s1', { insets: { left: PANEL_COVER }, animate: false });
  const now = { ...t.tr() };
  await t.frames(5);
  return t.same(now, t.tr());
})()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  js "t.fit(); document.getElementById('panel').hidden = false; topo.panTo('r1', { insets: { left: PANEL_COVER }, animate: false }); true" >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
