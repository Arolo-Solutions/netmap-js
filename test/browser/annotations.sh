#!/usr/bin/env bash
# Browser test of examples/annotations.html: setAnnotations() draws badges on devices and
# along links inside the zoomed content, on top of everything, that never take the pointer
# (a real drag through a badge moves the device under it); the badges overlap no device,
# group or metric label nor each other (drawn boxes, as the browser lays them out); they
# keep their size on screen and are placed again on each zoom, follow a real drag and re-renders (metric shown or not,
# group collapsed), `offset` forces the position, a badge on a device not on the map shows
# once it is added; icons and colours; removeAnnotation, clearAnnotations, bad input, theme,
# exportSVG.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example annotations.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  svg() { return document.querySelector('#topology svg'); },
  k() { return d3.zoomTransform(this.svg()).k; },
  ann(id) { return document.querySelector('.netmap-annotation[data-id=\"' + id + '\"]'); },
  ids() { return [...document.querySelectorAll('.netmap-annotation')].map(g => g.dataset.id).sort().join(','); },
  box(el) { return el.getBoundingClientRect(); },
  center(el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  ctm(el) { const m = el.getScreenCTM(); return { x: m.e, y: m.f }; },
  inter(a, b) { return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.5; },
  shown(el) { return el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).opacity !== '0'; },
  // Every drawn overlap of a badge with a label or another badge, as 'badge/what'.
  overlaps() {
    const badges = [...document.querySelectorAll('.netmap-annotation')];
    const labels = [...document.querySelectorAll('.netmap-device-label, .netmap-group-label-text, .netmap-link-metric, .netmap-group-icon-name, .netmap-group-icon-bg')].filter(e => this.shown(e) && e.textContent !== undefined);
    const out = [];
    badges.forEach((g, i) => {
      const r = this.box(g.querySelector('.netmap-annotation-bg'));
      for (const l of labels) if (this.inter(r, this.box(l))) out.push(g.dataset.id + '/' + (l.textContent || l.getAttribute('class')));
      badges.slice(i + 1).forEach(h => { if (this.inter(r, this.box(h.querySelector('.netmap-annotation-bg')))) out.push(g.dataset.id + '/' + h.dataset.id); });
    });
    return out.join(' ');
  },
  // Badge center relative to its device center, in graph units.
  rel(id, dev) { const a = this.center(this.ann(id).querySelector('.netmap-annotation-bg')), d = this.ctm(this.dev(dev)), k = this.k(); return { x: (a.x - d.x) / k, y: (a.y - d.y) / k }; },
  near(a, b, tol) { return Math.abs(a.x - b.x) <= (tol || 1) && Math.abs(a.y - b.y) <= (tol || 1); },
  fill(id) { return getComputedStyle(this.ann(id).querySelector('.netmap-annotation-bg')).fill; },
  renders: 0
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

# Drawn in the zoomed content, on top, with their texts, icons and colours.
check "seven badges drawn; the one on PE10 (not on the map) is not" "t.ids() === 'dst,s1,s2,s3,src,wp1,wp2'"
check "the badges are inside the zoomed content, in the last layer" "(() => {
  const layer = document.querySelector('.netmap-annotations');
  return layer.parentNode.classList.contains('netmap-content') && layer === layer.parentNode.lastElementChild;
})()"
check "texts as given" "t.ann('s1').textContent === 'S1' && t.ann('wp1').textContent === 'WP1' && t.ann('src').textContent === 'SRC'"
check "the pin icon of WP1 is drawn, S1 has none" \
  "t.shown(t.ann('wp1').querySelector('.netmap-annotation-icon')) && !t.shown(t.ann('s1').querySelector('.netmap-annotation-icon'))"
check "colour and text colour: S1 purple with white text, SRC green on green" \
  "t.fill('s1') === 'rgb(124, 58, 237)' && getComputedStyle(t.ann('s1').querySelector('text')).fill === 'rgb(255, 255, 255)' && getComputedStyle(t.ann('src').querySelector('text')).fill === 'rgb(22, 101, 52)'"
check "every badge is placed free (no overlap left)" \
  "topo.getAnnotations().every(a => a.id === 'pe10' ? topo.getAnnotationPlacement(a.id) === null : topo.getAnnotationPlacement(a.id).free)"
check "no badge overlaps a device, group or metric label, or another badge" "t.overlaps() === ''"
check "S2 sits beside its link, not on it, close to its at" "(() => {
  const p = topo.getAnnotationPlacement('s2'), a = topo.getPositions().P3, b = topo.getPositions().P4;
  return p.placement.startsWith('side-') && Math.abs(p.x - a.x) > p.w / 2 - 1 && Math.abs(p.y - (a.y + b.y) / 2) < 0.3 * (b.y - a.y);
})()"

# Never under the pointer.
check "the badges take no pointer events" \
  "[...document.querySelectorAll('.netmap-annotation, .netmap-annotation *')].every(e => getComputedStyle(e).pointerEvents === 'none')"
check "the element at each badge center is not the badge" \
  "[...document.querySelectorAll('.netmap-annotation')].every(g => !document.elementFromPoint(t.center(g).x, t.center(g).y).closest('.netmap-annotations'))"

# A badge forced over P2 with offset {0, 0}: a real drag from P2's center goes through it.
js "topo.setAnnotations(annotationList(annotationState).concat([{ id: 'over', on: { device: 'P2' }, text: 'OVER', offset: { x: 0, y: 0 } }])); true" >/dev/null
check "offset {0, 0} puts the badge on the device center" \
  "topo.getAnnotationPlacement('over').placement === 'offset' && t.near(t.center(t.ann('over')), t.ctm(t.dev('P2')), 1)"
read -r x y <<<"$(xy "t.ctm(t.dev('P2'))")"
P2X=$(js "topo.getPositions().P2.x")
ab mouse move "$x" "$y" >/dev/null
ab mouse down left >/dev/null
for i in 1 2 3 4; do ab mouse move $((x + 10 * i)) $((y + 6 * i)) >/dev/null; done
ab mouse up left >/dev/null
check "the drag through the badge moved P2, and the badge followed" \
  "topo.getPositions().P2.x > $P2X + 20 && t.near(t.center(t.ann('over')), t.ctm(t.dev('P2')), 1)"
check "after the drag, the placed badges still overlap nothing" \
  "t.overlaps().split(' ').filter(s => s && !s.startsWith('over') && !s.endsWith('/over')).length === 0"
js "topo.updateDevice('P2', { position: { x: 170, y: 260 } }); topo.setAnnotations(annotationList(annotationState)); true" >/dev/null

# A real drag of P2 (P3 is under the drawn path): the badge WP2 on the link P2-P4 follows.
js "t.at3 = () => { const a = topo.getPositions().P2, b = topo.getPositions().P4; return { x: a.x + (b.x - a.x) * 0.3, y: a.y + (b.y - a.y) * 0.3 }; };
    t.off = () => { const p = topo.getAnnotationPlacement('wp2'), q = t.at3(); return { x: p.x - q.x, y: p.y - q.y }; }; true" >/dev/null
OFF=$(js "t.off()" | tr -d "\n ")
read -r x y <<<"$(xy "t.ctm(t.dev('P2'))")"
ab mouse move "$x" "$y" >/dev/null
ab mouse down left >/dev/null
for i in 1 2 3; do ab mouse move $((x - 8 * i)) $((y - 20 * i)) >/dev/null; done
check "mid-drag, WP2 is placed again beside the moved link, at 0.3 of it" \
  "topo.getPositions().P2.y < 230 && Math.hypot(t.off().x, t.off().y) < 20 && t.near(t.center(t.ann('wp2')), topo.graphToScreen(topo.getAnnotationPlacement('wp2')), 1)"
ab mouse up left >/dev/null
check "after the drag, nothing overlaps" "t.overlaps() === ''"
js "topo.updateDevice('P2', { position: { x: 170, y: 260 } }); true" >/dev/null
check "a re-render (updateDevice) places WP2 back where it was" "t.near(t.off(), $OFF, 0.01) && t.overlaps() === ''"

# Zoom: the badges keep their screen size and are placed again at each zoom step.
js "(() => { const r = topo.view.annotationRenderer, f = r.place.bind(r); r.place = () => { t.renders++; f(); }; })(); true" >/dev/null
K0=$(js "t.k()")
W0=$(js "t.box(t.ann('wp1')).width")
read -r px py <<<"$(xy "t.ctm(t.dev('P3'))")"
js "t.svg().dispatchEvent(new WheelEvent('wheel', {clientX: $px, clientY: $py, deltaY: -400, bubbles: true, cancelable: true}))" >/dev/null
ab wait 400 >/dev/null
check "wheel zoomed in" "t.k() > $K0 * 1.3"
check "the zoom placed the badges again" "t.renders > 0"
check "after zoom, S1 is still next to P3" "Math.hypot(t.rel('s1', 'P3').x, t.rel('s1', 'P3').y) < 60"
check "after zoom, the badge keeps its size on screen" "Math.abs(t.box(t.ann('wp1')).width - $W0) < 0.5"
check "the badges are 18 px high on screen, with text at least 9 px high" \
  "Math.abs(t.box(t.ann('wp1').querySelector('rect')).height - 18) < 0.5 && t.box(t.ann('wp1').querySelector('text')).height >= 9"
check "after zoom, still no overlap" "t.overlaps() === ''"
js "topo.fitToView({ animate: false }); true" >/dev/null

# Re-render: hiding the metric labels frees the spot on S2's link.
S2_WITH=$(js "topo.getAnnotationPlacement('s2').placement")
ab click "#btn-metric" >/dev/null
check "without the TE metric, S2 takes the first candidate at its at" \
  "topo.getActiveMetric() === null && topo.getAnnotationPlacement('s2').placement === 'side-a-0@0.5' && $S2_WITH !== 'side-a-0@0.5'"
ab click "#btn-metric" >/dev/null
check "with the metric back, S2 moves off the metric label again" \
  "topo.getAnnotationPlacement('s2').placement === $S2_WITH && t.overlaps() === ''"

# offset forces the position.
ab click "#btn-offset" >/dev/null
check "DST forced 40 px below PE9 (offset in screen pixels)" "(() => {
  const p = topo.getAnnotationPlacement('dst'), d = topo.getPositions().PE9;
  return p.placement === 'offset' && p.x === d.x && Math.abs(p.y - (d.y + 40 / t.k())) < 1e-9
    && Math.abs(t.center(t.ann('dst')).y - t.ctm(t.dev('PE9')).y - 40) < 0.5;
})()"
ab click "#btn-offset" >/dev/null

# Collapsed group: the badges of its devices go around the group icon.
ab click "#btn-collapse" >/dev/null
check "Area 1 collapsed: SRC and WP1 still drawn, around the group icon" "(() => {
  const icon = document.querySelector('.netmap-group-icon[data-id=area1]');
  const c = t.ctm(icon), k = t.k();
  return topo.isGroupCollapsed('area1') && ['src', 'wp1'].every(id => {
    const a = t.center(t.ann(id));
    return Math.hypot(a.x - c.x, a.y - c.y) / k < 70;
  });
})()"
check "collapsed: no badge overlaps the group icon, its name or another badge" "t.overlaps() === ''"
ab click "#btn-collapse" >/dev/null

# A badge on a device added later; explicit mode with the failure marker.
ab click "#btn-add" >/dev/null
check "PE10 added: its badge shows" "!!t.ann('pe10') && t.ann('pe10').textContent === 'NEW'"
ab click "#btn-explicit" >/dev/null
check "explicit: HEAD and the red S2 failure marker with a cross" \
  "t.ann('src').textContent === 'HEAD' && t.fill('fail') === 'rgb(225, 29, 72)' && t.shown(t.ann('fail').querySelector('.netmap-annotation-icon')) && t.ann('fail').querySelector('.netmap-annotation-icon').getAttribute('d').startsWith('M6 6')"
check "explicit: still no overlap" "t.overlaps() === ''"

# The cross of an excluded link (element states) is an obstacle.
js "topo.setAnnotations(topo.getAnnotations().concat([{ id: 'xs', on: { link: 'P2-P4', at: 0.363 }, text: 'XS' }])); true" >/dev/null
XS0=$(js "topo.getAnnotationPlacement('xs').placement")
js "topo.updateLink('P2-P4', { state: 'excluded' }); true" >/dev/null
check "excluding P2-P4 draws its cross, and the badge beside that point moves off it" "(() => {
  const mark = document.querySelector('.netmap-link[data-id=\"P2-P4\"] .netmap-link-state-mark');
  const m = mark.getBoundingClientRect(), r = t.box(t.ann('xs').querySelector('rect'));
  const off = !(Math.min(r.right, m.right) - Math.max(r.left, m.left) > 0.5 && Math.min(r.bottom, m.bottom) - Math.max(r.top, m.top) > 0.5);
  return t.shown(mark) && m.width > 0 && topo.getAnnotationPlacement('xs').placement !== $XS0 && topo.getAnnotationPlacement('xs').free && off;
})()"
js "topo.updateLink('P2-P4', { state: null }); topo.removeAnnotation('xs'); true" >/dev/null
check "fitToView gives the same scale with badges, whatever the zoom it starts from" "(() => {
  topo.fitToView({ animate: false }); const k0 = t.k();
  d3.select(t.svg()).call(topo.view.zoomPan.zoom.transform, d3.zoomIdentity.scale(0.15)); topo.fitToView({ animate: false }); const k1 = t.k();
  d3.select(t.svg()).call(topo.view.zoomPan.zoom.transform, d3.zoomIdentity.scale(4)); topo.fitToView({ animate: false }); const k2 = t.k();
  const saved = topo.getAnnotations(); topo.clearAnnotations(); topo.fitToView({ animate: false }); const kNone = t.k();
  topo.setAnnotations(saved);
  // Text metrics vary slightly with the zoom (hinting): within 0.1 %.
  return [k1, k2, kNone].every(k => Math.abs(k - k0) < k0 * 1e-3);
})()"

# Removal, bad input, theme, export.
js "topo.removeAnnotation('s3'); true" >/dev/null
check "removeAnnotation removes the badge only" "!t.ann('s3') && !!t.ann('s1') && topo.getAnnotationPlacement('s3') === null"
check "bad input throws a TypeError and keeps the badges" \
  "(() => { const before = t.ids(); try { topo.setAnnotations([{ id: 'x', on: { link: 'P1-P3', at: 2 }, text: 'X' }]); return false; } catch (e) { return e instanceof TypeError && t.ids() === before; } })()"
LIGHT=$(js "t.fill('wp2')")
ab click "#btn-theme" >/dev/null
check "the default badge colour follows the theme" "t.fill('wp2') !== $LIGHT && t.fill('wp2') === 'rgb(229, 231, 235)'"
ab click "#btn-theme" >/dev/null
check "exportSVG contains the badges" "topo.exportSVG().includes('netmap-annotation') && topo.exportSVG().includes('WP1')"
ab click "#btn-annotations" >/dev/null
check "clearAnnotations removes every badge" "t.ids() === '' && topo.getAnnotations().length === 0"
ab click "#btn-annotations" >/dev/null
check "set again: the badges are back" "t.ids().split(',').length === 9"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
