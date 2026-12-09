#!/usr/bin/env bash
# Browser test of the annotation fixes of the second PCE journeys (C2-B-2, C1-B-14,
# C1-B-13) on examples/annotations.html: the badges follow the map scale below zoom 1
# down to a readable minimum (text drawn at 9 px: annotationMinScale 9/11 by default) and keep their size on screen
# past either end; on a phone-width map they stay next to their device (one of the
# eight preferred positions, labels too small to read may be covered); a badge never
# sits under the control bar or the legend, right after the pan or the legend change
# that put it there; a link tooltip is drawn above the control bar.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example annotations.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.s = {
  svg() { return document.querySelector('#topology svg'); },
  k() { return d3.zoomTransform(this.svg()).k; },
  zoom(k, x = 200, y = 150) { d3.select(this.svg()).call(topo.view.zoomPan.zoom.transform, d3.zoomIdentity.translate(x, y).scale(k)); },
  // Pans so that graph point p is at client point (cx, cy), at zoom k.
  put(p, cx, cy, k = this.k()) {
    const r = this.svg().getBoundingClientRect();
    this.zoom(k, cx - r.left - p.x * k, cy - r.top - p.y * k);
  },
  ann(id) { return document.querySelector('.netmap-annotation[data-id=\"' + id + '\"]'); },
  rect(id) { return this.ann(id).querySelector('.netmap-annotation-bg').getBoundingClientRect(); },
  inter(a, b) { return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5; },
  bar() { return document.querySelector('#topology .netmap-controls').getBoundingClientRect(); },
  // The drawn font size of a badge text on screen: its font size x the screen scale.
  fontPx(id) { const t = this.ann(id).querySelector('text'); return parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a; },
  // Screen gap (px) between a device badge's box and its device center.
  gap(id, dev) {
    const p = topo.getAnnotationPlacement(id), d = topo.getPositions()[dev], k = this.k();
    return Math.hypot(Math.max(Math.abs(p.x - d.x) - p.w / 2, 0), Math.max(Math.abs(p.y - d.y) - p.h / 2, 0)) * k;
  },
  devices: { src: 'PE1', dst: 'PE9', s1: 'P3', s3: 'PE9', wp1: 'P1' }
}; true" >/dev/null

# --- C2-B-2: the badges follow the map scale, down to a readable minimum ---
# 18 px x clamp(k, 9/11, 1): 14.73 px at the minimum, text 11 px x the same scale.
for pair in "2 18 11" "1 18 11" "0.9 16.2 9.9" "0.8 14.73 9" "0.5 14.73 9" "0.2 14.73 9"; do
  read -r k h px <<<"$pair"
  js "s.zoom($k); true" >/dev/null
  check "zoom $k: a badge is $h px high on screen, its text drawn at $px px" \
    "Math.abs(s.rect('s1').height - $h) < 0.3 && Math.abs(s.fontPx('s1') - $px) < 0.02"
done
check "at any zoom out the badge text is never drawn under 9 px" \
  "[0.1, 0.3, 0.69, 0.81, 0.82].every(k => { s.zoom(k); return ['src', 's1', 'wp1'].every(id => s.fontPx(id) >= 9 - 1e-6); })"
check "a page CSS with 12 px badge text: still drawn at 9 px at the minimum (scale read from the font)" "(() => {
  const st = document.createElement('style'); st.textContent = '#topology .netmap-annotation-text { font-size: 12px; }';
  document.head.append(st); topo.setAnnotations(topo.getAnnotations()); s.zoom(0.2);
  const px = s.fontPx('s1'), scale = topo.view.annotationRenderer.minScale;
  st.remove(); topo.setAnnotations(topo.getAnnotations());
  return Math.abs(px - 9) < 0.02 && Math.abs(scale - 0.75) < 1e-9 && Math.abs(topo.view.annotationRenderer.minScale - 9 / 11) < 1e-9;
})()"
check "zoom 0.9: a badge has the same size in graph units as at zoom 1 (it scales with the map)" "(() => {
  s.zoom(1); const a = topo.getAnnotationPlacement('s1').h; s.zoom(0.9); const b = topo.getAnnotationPlacement('s1').h;
  return Math.abs(a - 18) < 1e-9 && Math.abs(b - 18) < 1e-9;
})()"
check "annotationMinScale: 1 keeps the badges constant on screen, a bad value throws" "(() => {
  const el = document.createElement('div');
  el.style.cssText = 'position: fixed; left: 0; top: 0; width: 300px; height: 200px';
  document.body.append(el);
  const m = new NetMap({ container: el, layout: 'manual', annotationMinScale: 1, controls: false });
  m.load({ devices: [{ id: 'A', name: 'A', type: 'router', position: { x: 0, y: 0 } }, { id: 'B', name: 'B', type: 'router', position: { x: 100, y: 0 } }], links: [] });
  m.setAnnotations([{ id: 'x', on: { device: 'A' }, text: 'S1' }]);
  d3.select(el.querySelector('svg')).call(m.view.zoomPan.zoom.transform, d3.zoomIdentity.scale(0.3));
  const h = el.querySelector('.netmap-annotation-bg').getBoundingClientRect().height;
  let threw = false;
  try { new NetMap({ container: el, annotationMinScale: 0 }); } catch (e) { threw = e instanceof TypeError; }
  m.destroy(); el.remove();
  return Math.abs(h - 18) < 0.3 && threw;
})()"

# --- C2-B-2 / C1-B-14: on a phone-width map the badges stay by their device ---
js "document.querySelector('.sidebar').style.display = 'none'; true" >/dev/null
ab set viewport 390 700 >/dev/null
ab wait 300 >/dev/null
for k in 0.3 0.45; do
  js "s.zoom($k, 40, 200); true" >/dev/null
  check "390 px, zoom $k: every device badge at one of the eight positions next to its device, free" \
    "Object.keys(s.devices).every(id => { const p = topo.getAnnotationPlacement(id); return p.free && !p.placement.startsWith('around'); })"
  check "390 px, zoom $k: every device badge within 4 px of its device box" \
    "Object.entries(s.devices).every(([id, dev]) => s.gap(id, dev) <= 20 * $k + 4)"
done
check "390 px, zoom 0.3: no badge on another badge" "(() => {
  const ids = topo.getAnnotations().map(a => a.id).filter(id => s.ann(id));
  return ids.every((a, i) => ids.slice(i + 1).every(b => !s.inter(s.rect(a), s.rect(b))));
})()"
ab set viewport 1280 800 >/dev/null
js "document.querySelector('.sidebar').style.display = ''; true" >/dev/null
ab wait 300 >/dev/null

# --- A badge never under the control bar, right after the pan that moves it there ---
js "s.zoom(1); true" >/dev/null
S1_FREE=$(js "topo.getAnnotationPlacement('s1').placement")
# P3 just left of the bar's bottom-left corner: S1's spot (top-right of P3) is under the bar.
js "(() => { const b = s.bar(); s.put(topo.getPositions().P3, b.left - 6, b.bottom + 10, 1); return true; })()" >/dev/null
check "panned under the bar: the preferred spot of S1 would be under it" "(() => {
  const p = topo.getPositions().P3, b = s.bar(), q = topo.graphToScreen({ x: p.x + 12 + 15, y: p.y - 22 - 9 });
  return q.x > b.left && q.y < b.bottom;
})()"
check "right after the pan, S1 is not under the control bar" "!s.inter(s.rect('s1'), s.bar()) && topo.getAnnotationPlacement('s1').free"
check "and it stays next to P3" "s.gap('s1', 'P3') <= 20 + 6"
js "s.zoom(1, 200, 250); true" >/dev/null
check "panned away from the bar: S1 back at its first spot" "topo.getAnnotationPlacement('s1').placement === $S1_FREE"
check "setControlsPosition: the badges are placed again at once, clear of the moved bar" "(() => {
  // Where the bar goes (top-left, same size and margin), and P3 so that S1 is under it then.
  const b = s.bar(), r = s.svg().getBoundingClientRect(), left = r.left + (r.right - b.right);
  s.put(topo.getPositions().P3, left - 6, b.bottom + 10, 1);
  const before = s.inter(s.rect('s1'), { left, right: left + b.width, top: b.top, bottom: b.bottom });
  topo.setControlsPosition('top-left');
  const ok = before && Math.abs(s.bar().left - left) < 1 && !s.inter(s.rect('s1'), s.bar());
  topo.setControlsPosition('top-right');
  return ok;
})()"

# --- ... nor under the legend, right after the legend shows up ---
js "s.zoom(1, 200, 250); true" >/dev/null
# The legend's box with one kind (bottom-left), then no kind again.
js "topo.updateLink('PE1-P2', { kind: 'inter-as' }); s.legend = document.querySelector('#topology .netmap-legend').getBoundingClientRect().toJSON();
    topo.updateLink('PE1-P2', { kind: null }); true" >/dev/null
check "no link kind: the legend is hidden" "getComputedStyle(document.querySelector('#topology .netmap-legend')).display === 'none'"
# PE1 under the legend, near its bottom: every spot next to PE1 but the ones above is under it.
js "s.put(topo.getPositions().PE1, s.legend.left + s.legend.width / 2, s.legend.bottom - 4, 1); true" >/dev/null
check "without the legend, SRC sits where the legend will be" "s.inter(s.rect('src'), s.legend)"
check "the legend shows with the first link kind, and SRC is placed clear of it at once" "(() => {
  topo.updateLink('PE1-P2', { kind: 'inter-as' });
  const l = document.querySelector('#topology .netmap-legend');
  return getComputedStyle(l).display !== 'none' && !s.inter(s.rect('src'), l.getBoundingClientRect());
})()"
js "topo.updateLink('PE1-P2', { kind: null }); true" >/dev/null
check "load() with a kind from the start: SRC clear of the legend after the first render" "(() => {
  const d = topo.exportJSON(); d.links.find(l => l.id === 'P1-P2').kind = 'exit';
  topo.load(d);
  const l = document.querySelector('#topology .netmap-legend').getBoundingClientRect();
  return getComputedStyle(document.querySelector('#topology .netmap-legend')).display !== 'none' && !s.inter(s.rect('src'), l);
})()"
js "topo.updateLink('P1-P2', { kind: null }); true" >/dev/null

# --- C1-B-13: the link tooltip is drawn above the control bar ---
js "s.zoom(4, -400, -100); true" >/dev/null
check "a link tooltip over the control bar is painted above it" "(() => {
  const tip = topo.view.tooltip, b = s.bar();
  // Its right edge 35 px past the bar's left edge (the tooltip opens 15 px right of the point).
  const html = tip.linkContent(topo.model.links.get('P3-PE9'));
  tip.show(html, b.left - 300, b.top + 5);
  tip.show(html, b.left + 20 - tip.element.getBoundingClientRect().width, b.top + 5);
  const t = tip.element.getBoundingClientRect();
  if (!s.inter(t, b)) return false;
  // Paint order in the middle of a button under the tooltip: the tooltip (made
  // hit-testable for the check) wins.
  const btn = [...document.querySelectorAll('#topology .netmap-control-btn')].map(e => e.getBoundingClientRect()).find(r => s.inter(r, t));
  if (!btn) return false;
  tip.element.style.pointerEvents = 'auto';
  const x = (Math.max(t.left, btn.left) + Math.min(t.right, btn.right)) / 2, y = (Math.max(t.top, btn.top) + Math.min(t.bottom, btn.bottom)) / 2;
  const top = document.elementFromPoint(x, y);
  tip.element.style.pointerEvents = '';
  tip.hide();
  return tip.element.contains(top);
})()"
check "the tooltip stacks above the control bar and the legend, under the context menu" "(() => {
  const z = (sel) => +getComputedStyle(document.querySelector(sel)).zIndex;
  return z('#topology .netmap-tooltip') > z('#topology .netmap-controls') && z('#topology .netmap-tooltip') > z('#topology .netmap-legend') && z('#topology .netmap-tooltip') < 1010;
})()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
