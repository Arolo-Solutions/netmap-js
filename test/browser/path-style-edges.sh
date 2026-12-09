#!/usr/bin/env bash
# Verifier's edge cases for the path style (examples/path-style.html): a path loaded without
# style keeps the old drawing (3px, opaque, arrow), the style is untouched by highlightPath,
# zoom and fit, hover of a styled path with an arrow, a rejected updatePath leaves the model
# and the DOM as they were, load() again resets to the new data. Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example path-style.html
ab wait 900 >/dev/null

js "window.t = {
  el(id) { return [...document.querySelectorAll('.netmap-path')].find(e => e.__data__.id === id); },
  snap(id) { const e = this.el(id), s = getComputedStyle(e); return [s.strokeWidth, s.opacity, e.getAttribute('marker-end'), e.getAttribute('stroke')].join('|'); },
  arrow(id) { const m = this.el(id).getAttribute('marker-end'); return !!m && !!document.querySelector(m.slice(4, -1)); },
  mid(id) {
    const p = this.el(id);
    const q = p.getPointAtLength(p.getTotalLength() / 4).matrixTransform(p.getScreenCTM());
    return Math.round(q.x) + ' ' + Math.round(q.y);
  }
}; true" >/dev/null

check "the arrow marker scales with the stroke width (markerUnits strokeWidth)" \
  "(() => { const m = document.querySelector(t.el('s2').getAttribute('marker-end').slice(4, -1)); return (m.getAttribute('markerUnits') || 'strokeWidth') === 'strokeWidth'; })()"

js "window.before = { b1: t.snap('s1-b1'), s2: t.snap('s2') }; true" >/dev/null
js "topo.highlightPath('s1-b1', { color: '#ff0000' }); true" >/dev/null
check "highlightPath leaves the path style alone" "t.snap('s1-b1') === before.b1 && t.snap('s2') === before.s2"
js "topo.clearPathHighlights(); topo.fitToView({ animate: false }); true" >/dev/null
check "clearing the highlight and fitting leave it alone" "t.snap('s1-b1') === before.b1 && t.snap('s2') === before.s2"

js "topo.updatePath('s2', { width: 6, opacity: 0.5 }); true" >/dev/null
read -r x y <<<"$(js "t.mid('s2')" | tr -d '"')"
ab mouse move "$x" "$y" >/dev/null
check "hovering a 6px path draws it 8px, opacity and arrow kept" \
  "t.el('s2').classList.contains('netmap-path-hovered') && getComputedStyle(t.el('s2')).strokeWidth === '8px' && getComputedStyle(t.el('s2')).opacity === '0.5' && t.arrow('s2')"
ab mouse move 5 5 >/dev/null

js "window.m0 = JSON.stringify(topo.model.getPath('s2')); window.d0 = t.snap('s2'); window.n0 = styleLog.length; true" >/dev/null
check "updatePath with one good and one bad field throws" \
  "(() => { try { topo.updatePath('s2', { width: 2, arrow: 'yes' }); return false; } catch (e) { return /arrow must be a boolean/.test(e.message); } })()"
check "and changes neither the model, the drawing nor emits data:update" \
  "JSON.stringify(topo.model.getPath('s2')) === m0 && t.snap('s2') === d0 && styleLog.length === n0"

js "topo.load({
  devices: [{ id: 'a', name: 'A', type: 'router', position: { x: 0, y: 0 } }, { id: 'b', name: 'B', type: 'router', position: { x: 300, y: 0 } }],
  links: [{ id: 'l', source: { device: 'a', interface: 'e' }, target: { device: 'b', interface: 'e' } }],
  paths: [{ id: 's2', links: ['l'] }, { id: 'q', links: ['l'], color: '#0d9488', width: 2, arrow: false }]
}); true" >/dev/null
check "load() again: a path without style is drawn 3px, opaque, default color, with an arrow" \
  "t.snap('s2') === '3px|1|url(#netmap-path-arrow-ff6600)|#ff6600' && t.arrow('s2')"
check "load() again: the styled path takes its new style" "t.snap('q') === '2px|1||#0d9488'"
