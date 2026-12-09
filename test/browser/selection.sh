#!/usr/bin/env bash
# Browser test of examples/selection.html: real clicks select a device or a link through
# select(), a canvas click clears it; the selection is drawn with the theme color or the
# given color (frame on devices, line and arrow on links, also on a down link); it follows
# the theme, survives a re-render, ignores unknown ids, and drops removed devices and links.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example selection.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  link(id) { return document.querySelector('.netmap-link[data-id=\"' + id + '\"]'); },
  ctm(id) { const m = this.dev(id).getScreenCTM(); return { x: m.e, y: m.f }; },
  linkMid(id) {
    const p = this.link(id).querySelector('.netmap-link-hover');
    const q = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM());
    return { x: q.x, y: q.y };
  },
  frame(id) { return getComputedStyle(this.dev(id).querySelector('.netmap-device-selection')); },
  frameShown(id) { return this.frame(id).display !== 'none'; },
  line(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-source')); },
  lineT(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-target')); },
  arrow(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-arrow')).fill; },
  sel() { return JSON.stringify(topo.getSelection()); },
  selClasses() {
    const d = [...document.querySelectorAll('.netmap-device-selected')].map(e => e.dataset.id).sort();
    const l = [...document.querySelectorAll('.netmap-link-selected')].map(e => e.dataset.id).sort();
    return d.join(',') + '|' + l.join(',');
  },
  events() { return selLog.filter(e => e.type === 'selection:change').length; },
  types() { return selLog.map(e => e.type).join(' '); },
  zoom() { const z = d3.zoomTransform(document.querySelector('#topology svg')); return z.k + ',' + z.x + ',' + z.y; }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

BLUE='rgb(47, 111, 222)'
DARK='rgb(110, 162, 255)'
RED='rgb(255, 0, 0)'
GREEN='rgb(0, 160, 0)'

check "nothing selected at start" "t.sel() === '{\"devices\":[],\"links\":[]}' && t.selClasses() === '|' && !t.frameShown('r1')"

# Real click on a device: the page calls select({devices: [id]}).
read -r x y <<<"$(xy "t.ctm('r1')")"
click_at "$x" "$y"
check "click on Router-1 selects it" "t.sel() === '{\"devices\":[\"r1\"],\"links\":[]}' && t.selClasses() === 'r1|'"
check "selection:change emitted once" "t.events() === 1"
check "Router-1 shows its selection frame in the theme color" "t.frameShown('r1') && t.frame('r1').stroke === '$BLUE' && !t.frameShown('r2')"
check "the label takes the selection color" "getComputedStyle(t.dev('r1').querySelector('.netmap-device-label')).fill === '$BLUE'"

# Real click on a link replaces the selection.
read -r x y <<<"$(xy "t.linkMid('l2')")"
click_at "$x" "$y"
check "click on link l2 selects it alone" "t.sel() === '{\"devices\":[],\"links\":[\"l2\"]}' && t.selClasses() === '|l2' && !t.frameShown('r1')"
check "l2 is drawn in the theme color, 4px wide" "t.line('l2').stroke === '$BLUE' && t.lineT('l2').stroke === '$BLUE' && t.line('l2').strokeWidth === '4px'"
check "other links keep their color" "t.line('l1').stroke !== '$BLUE' && t.line('l1').strokeWidth === '2px'"

# Real click on the empty canvas: the page calls clearSelection().
js "t.n = t.events(); true" >/dev/null
read -r x y <<<"$(xy "topo.graphToScreen({ x: 330, y: 330 })")"
check "the canvas point is empty" "document.elementFromPoint($x, $y).tagName === 'svg'"
click_at "$x" "$y"
check "canvas click clears the selection" "t.sel() === '{\"devices\":[],\"links\":[]}' && t.selClasses() === '|' && t.line('l2').strokeWidth === '2px'"
check "clearing emitted selection:change" "t.events() === t.n + 1"
js "topo.clearSelection(); true" >/dev/null
check "clearSelection on an empty selection emits nothing" "t.events() === t.n + 1"

# API: several devices and links with a color, the arrow of a directional link.
js "topo.select({ devices: ['r1', 'sw1', 's1'], links: ['l2', 'l4'] }, { color: '#ff0000' }); true" >/dev/null
check "select with several devices and links" "t.selClasses() === 'r1,s1,sw1|l2,l4'"
check "custom color on device frames, link lines and the arrow" "t.frame('sw1').stroke === '$RED' && t.line('l4').stroke === '$RED' && t.lineT('l4').stroke === '$RED' && t.arrow('l4') === '$RED'"
js "t.n = t.events(); topo.select({ links: ['l4', 'l2'], devices: ['s1', 'sw1', 'r1'] }, { color: '#ff0000' }); true" >/dev/null
check "the same selection again emits nothing" "t.events() === t.n"

# A down link (red dashed by status) still shows the selection color.
js "topo.select({ links: ['l3'] }, { color: 'rgb(0, 160, 0)' }); true" >/dev/null
check "a selected down link is drawn in the selection color" "t.line('l3').stroke === '$GREEN' && t.lineT('l3').stroke === '$GREEN'"
check "the previous selection is gone" "t.selClasses() === '|l3' && t.line('l4').stroke !== '$RED' && t.arrow('l4') !== '$RED'"

# Theme color and dark theme.
js "topo.select({ devices: ['r2'], links: ['l1'] }); true" >/dev/null
check "no color: back to the theme color" "t.frame('r2').stroke === '$BLUE' && t.line('l1').stroke === '$BLUE'"
ab click "#btn-theme" >/dev/null
check "dark theme: the selection follows the theme color" "t.frame('r2').stroke === '$DARK' && t.line('l1').stroke === '$DARK'"
ab click "#btn-theme" >/dev/null

# Unknown ids, re-render, link highlights.
js "topo.select({ devices: ['r2', 'ghost'], links: ['l404', 'l1'] }); true" >/dev/null
check "unknown ids are ignored" "t.sel() === '{\"devices\":[\"r2\"],\"links\":[\"l1\"]}'"
js "t.zoom0 = t.zoom(); topo.updateDevice('r2', { name: 'Router-2b' }); true" >/dev/null
check "the selection survives a re-render" "t.selClasses() === 'r2|l1' && t.frameShown('r2') && t.line('l1').stroke === '$BLUE' && t.zoom() === t.zoom0"
js "topo.highlightLink('l1', { color: '#ff9900' }); topo.clearLinkHighlights(); true" >/dev/null
check "clearing link highlights keeps the selection" "t.selClasses() === 'r2|l1' && t.line('l1').stroke === '$BLUE'"

# Remove selected (removeLink then removeDevice through the page): the selection is pruned.
js "topo.select({ devices: ['r2'], links: ['l2'] }); selLog.splice(0); true" >/dev/null
ab click "#btn-remove" >/dev/null
check "removed device and link leave the selection" "t.sel() === '{\"devices\":[],\"links\":[]}' && t.selClasses() === '|'"
check "selection:change comes after each data:remove" "t.types() === 'data:remove selection:change data:remove selection:change'"
check "removing a device drops its selected links (l4 goes with Server-1)" "(() => {
  topo.select({ devices: ['sw1'], links: ['l4'] });
  topo.removeDevice('s1');
  return t.sel() === '{\"devices\":[\"sw1\"],\"links\":[]}';
})()"

# select before load, and load() pruning ids that are gone.
check "select before load ignores ids, load() prunes the selection" "(() => {
  const box = document.createElement('div'); box.style.cssText = 'width:200px;height:200px'; document.body.appendChild(box);
  const m = new NetMap({ container: box, layout: 'manual', controls: false });
  m.select({ devices: ['x'] });
  const a = m.getSelection().devices.length === 0;
  const dev = (id) => ({ id, name: id, type: 'router', position: { x: 0, y: 0 } });
  m.load({ devices: [dev('x'), dev('y')], links: [] });
  m.select({ devices: ['x', 'y'] });
  const seen = []; m.on('selection:change', (s) => seen.push(s.devices.join()));
  m.load({ devices: [dev('y')], links: [] });
  const b = m.getSelection().devices.join() === 'y' && seen.join('|') === 'y';
  const c = box.querySelectorAll('.netmap-device-selected').length === 1;
  m.destroy(); box.remove();
  return a && b && c;
})()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab open "$NETMAP_TEST_URL/examples/selection.html" >/dev/null
  ab wait --fn "window.exampleReady === true" >/dev/null
  ab wait 900 >/dev/null
  js "topo.select({ devices: ['r1', 'sw1'], links: ['l2'] }); true" >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
