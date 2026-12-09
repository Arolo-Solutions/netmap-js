#!/usr/bin/env bash
# Browser test of examples/metric-labels.html: with a metric shown, the metric labels of
# crossing links and of the two directions of a link no longer overlap (drawn boxes, as
# the browser lays them out): a label that would overlap slides along its own link, the
# others stay at the middle as before; they avoid custom link labels, device, group and
# interface labels; they are placed again on a metric switch, a real drag, a re-render,
# and stay put on zoom; annotations avoid them where they are drawn; about 3000 links.
# Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example metric-labels.html

js "window.t = {
  svg() { return document.querySelector('#topology svg'); },
  k() { return d3.zoomTransform(this.svg()).k; },
  box(el) { return el.getBoundingClientRect(); },
  inter(a, b) { return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5; },
  shown(el) { return el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).opacity !== '0'; },
  metric(id) { return document.querySelector('.netmap-link-metrics[data-link=\"' + id + '\"]'); },
  texts() { return [...document.querySelectorAll('.netmap-link-metric')].filter(e => this.shown(e)); },
  ids() { return [...document.querySelectorAll('.netmap-link-metrics')].map(g => g.dataset.link).sort().join(','); },
  // Every drawn overlap of a metric text with another one or with the given labels, as 'link/what'.
  overlaps(sel) {
    const texts = this.texts();
    const others = sel ? [...document.querySelectorAll(sel)].filter(e => this.shown(e)) : [];
    const out = [];
    texts.forEach((a, i) => {
      const r = this.box(a), id = a.parentNode.dataset.link;
      texts.slice(i + 1).forEach(b => { if (this.inter(r, this.box(b))) out.push(id + '/' + b.parentNode.dataset.link); });
      for (const o of others) if (this.inter(r, this.box(o))) out.push(id + '/' + (o.textContent || o.getAttribute('class')));
    });
    return out.join(' ');
  },
  labels: '.netmap-device-label, .netmap-group-label-text, .netmap-link-label-custom-text, .netmap-group-icon-name',
  // Placements of every link, as 'id:name'.
  placements() { return [...topo.model.links.keys()].map(id => id + ':' + (topo.getMetricLabelPlacement(id) || {}).placement).join(' '); },
  name(id) { return topo.getMetricLabelPlacement(id).placement; },
  // Distance (graph units) from the placed label to the drawn curve of its link.
  offCurve(id) {
    const p = topo.getMetricLabelPlacement(id), c = topo.model.links.get(id)._paths.curve;
    let best = Infinity;
    for (let i = 0; i <= 4000; i++) {
      const s = i / 4000, u = 1 - s;
      const x = u * u * c.x1 + 2 * u * s * c.cx + s * s * c.x2, y = u * u * c.y1 + 2 * u * s * c.cy + s * s * c.y2;
      best = Math.min(best, Math.hypot(x - p.x, y - p.y));
    }
    return best;
  },
  // Drawn center of the label against the middle of its link (graph units).
  atMiddle(id) {
    const g = this.metric(id), text = g.querySelector('text'), paths = topo.model.links.get(id)._paths;
    return Math.abs(+text.getAttribute('x') - paths.midX) < 1e-6 && Math.abs(topo.getMetricLabelPlacement(id).y - paths.midY) < 1e-6;
  }
}; true" >/dev/null

check "TE shown: one metric label per link" \
  "topo.getActiveMetric() === 'te' && t.ids() === [...topo.model.links.keys()].sort().join(',')"
check "no two metric labels overlap, nor a device, group or custom link label" "t.overlaps(t.labels) === ''"
check "every label found a free position" "[...topo.model.links.keys()].every(id => topo.getMetricLabelPlacement(id).free)"

# The lab case: two crossing diagonals, each direction its own link.
check "the first link of each crossing pair keeps the middle, drawn exactly as before" \
  "['R4-R3', 'R4-R1', 'R2-R3', 'R2-R1'].every(id => t.name(id) === 'middle' && t.atMiddle(id))"
check "their twin slides along its own link, off the middle" \
  "['R3-R4', 'R1-R4', 'R3-R2', 'R1-R2'].every(id => t.name(id).startsWith('slide@') && t.offCurve(id) < 0.2 && !t.atMiddle(id))"
check "links with no collision keep the middle (R3-P5, P6-P7, P8-P7)" \
  "['R3-P5', 'P6-P7', 'P8-P7'].every(id => t.name(id) === 'middle' && t.atMiddle(id))"
check "data-placement on each label, no crowded class" \
  "[...document.querySelectorAll('.netmap-link-metrics')].every(g => g.dataset.placement === t.name(g.dataset.link)) && !document.querySelector('.netmap-link-metrics-crowded')"
check "the metric of P5-P6 moved off the custom link label LAG-1" \
  "t.name('P5-P6') !== 'middle' && !t.inter(t.box(t.metric('P5-P6').querySelector('text')), t.box(document.querySelector('.netmap-link-label-custom-text')))"

# Metric switch: the labels change and are placed again.
js "document.getElementById('metric').value = 'delay'; document.getElementById('metric').dispatchEvent(new Event('change')); true" >/dev/null
check "Delay shown: the labels are the delay values (source/target when they differ)" \
  "t.metric('R4-R3').textContent === 'DELAY: 180' && t.metric('P5-P6').textContent === 'DELAY: 400/410'"
check "Delay: no overlap" "t.overlaps(t.labels) === ''"
check "Delay: the wider labels slid further or went beside their link" \
  "t.name('R1-R2') !== 'middle' && [...topo.model.links.keys()].every(id => topo.getMetricLabelPlacement(id).free)"
js "document.getElementById('metric').value = ''; document.getElementById('metric').dispatchEvent(new Event('change')); true" >/dev/null
check "None: no metric label, no placement" \
  "t.ids() === '' && topo.getMetricLabelPlacement('R4-R3') === null"
js "document.getElementById('metric').value = 'te'; document.getElementById('metric').dispatchEvent(new Event('change')); true" >/dev/null
TE=$(js "t.placements()")
check "TE again: the same placements as at load" "t.placements() === $TE && t.overlaps(t.labels) === ''"

# Zoom: the labels and their obstacles scale with the map, nothing moves.
K0=$(js "t.k()")
read -r px py <<<"$(js "(() => { const r = t.box(t.metric('R4-R1')); return Math.round(r.left + r.width / 2) + ' ' + Math.round(r.top + r.height / 2); })()" | tr -d '"')"
js "t.svg().dispatchEvent(new WheelEvent('wheel', {clientX: $px, clientY: $py, deltaY: -500, bubbles: true, cancelable: true}))" >/dev/null
ab wait 400 >/dev/null
check "wheel zoomed in" "t.k() > $K0 * 1.3"
check "after zoom: same placements, still no overlap" "t.placements() === $TE && t.overlaps(t.labels) === ''"
js "topo.fitToView({ animate: false }); true" >/dev/null

# A real drag of R2 downwards: the diagonals no longer cross at their middle, R3-R2 is
# placed again (it only meets its twin R2-R3 now) while the drag goes on.
check "before the drag, R3-R2 slides away from the crossing (past the middle)" "t.name('R3-R2') === 'slide@0.58'"
read -r x y <<<"$(js "(() => { const m = document.querySelector('.netmap-device[data-id=\"R2\"]').getScreenCTM(); return Math.round(m.e) + ' ' + Math.round(m.f); })()" | tr -d '"')"
STEP=$(js "Math.round(25 * t.k())")
ab mouse move "$x" "$y" >/dev/null
ab mouse down left >/dev/null
for i in 1 2 3 4; do ab mouse move "$x" $((y + STEP * i)) >/dev/null; done
check "mid-drag: R2 moved down, R3-R2 placed again on its link, no overlap" \
  "topo.getPositions().R2.y > 380 && t.name('R3-R2') === 'slide@0.43' && t.offCurve('R3-R2') < 0.2 && t.overlaps(t.labels) === ''"
ab mouse up left >/dev/null
check "after the drag, still no overlap" "t.overlaps(t.labels) === ''"
js "topo.updateDevice('R2', { position: { x: -55, y: 300 } }); true" >/dev/null
check "a re-render (updateDevice) puts every label back where it was" "t.placements() === $TE"
js "topo.view.render(); true" >/dev/null
check "a full re-render places them the same way (deterministic)" "t.placements() === $TE && t.overlaps(t.labels) === ''"

# Interface labels shown at all times are obstacles too.
ab click "#btn-interfaces" >/dev/null
check "interface labels always: no metric label overlaps one" \
  "topo.getInterfaceLabels() === 'always' && t.overlaps(t.labels + ', .netmap-link-label') === ''"
ab click "#btn-interfaces" >/dev/null

# Annotations avoid the metric labels where they are drawn now.
ab click "#btn-annotations" >/dev/null
check "S1 and WP1 drawn on the crossing links, free" \
  "topo.getAnnotationPlacement('s1').free && topo.getAnnotationPlacement('wp1').free"
check "no annotation overlaps a metric label at its new position" "(() => {
  const badges = [...document.querySelectorAll('.netmap-annotation-bg')].map(b => t.box(b));
  return badges.length === 2 && t.texts().every(m => badges.every(b => !t.inter(t.box(m), b)));
})()"
js "document.getElementById('metric').value = 'delay'; document.getElementById('metric').dispatchEvent(new Event('change')); true" >/dev/null
check "after a metric switch too" "(() => {
  const badges = [...document.querySelectorAll('.netmap-annotation-bg')].map(b => t.box(b));
  return t.texts().every(m => badges.every(b => !t.inter(t.box(m), b)));
})()"
js "document.getElementById('metric').value = 'te'; document.getElementById('metric').dispatchEvent(new Event('change')); true" >/dev/null
ab click "#btn-annotations" >/dev/null

# Metric box shown: the box is drawn around the label where it was placed.
js "topo.setMetricBox(true); true" >/dev/null
check "metric box: drawn centered on the placed label" "(() => {
  const g = t.metric('R1-R4'), r = g.querySelector('rect'), p = topo.getMetricLabelPlacement('R1-R4');
  return Math.abs(+r.getAttribute('x') + +r.getAttribute('width') / 2 - p.x) < 1e-6 && +r.getAttribute('width') === p.w;
})()"
check "metric box: no two boxes overlap" "(() => {
  const boxes = [...document.querySelectorAll('.netmap-link-metric-bg-visible')].map(b => t.box(b));
  return boxes.length === 12 && boxes.every((a, i) => boxes.slice(i + 1).every(b => !t.inter(a, b)));
})()"
js "topo.setMetricBox(false); true" >/dev/null

# Theme: the labels keep the theme colour.
ab click "#btn-theme" >/dev/null
check "dark theme: metric text in the dark secondary text colour, placements unchanged" \
  "getComputedStyle(t.metric('R4-R3').querySelector('text')).fill !== 'rgb(0, 0, 0)' && t.placements() === $TE"
ab click "#btn-theme" >/dev/null

# About 3000 links whose diagonals cross at every cell center.
js "(() => { topo.load(stressData()); topo.setActiveMetric('te'); return true; })()" >/dev/null
check "3000 links loaded, a metric label on each" \
  "topo.model.links.size > 3000 && document.querySelectorAll('.netmap-link-metrics').length === topo.model.links.size"
check "placing them takes less than 150 ms" "(() => {
  const lr = topo.view.linkRenderer, t0 = performance.now(); lr.placeMetrics(); lr.placeMetrics(); lr.placeMetrics();
  window.placeMs = (performance.now() - t0) / 3; return window.placeMs < 150;
})()"
echo "  info: placeMetrics on $(js "topo.model.links.size") links: $(js "window.placeMs.toFixed(1)") ms"
check "no two placed labels overlap, all free" "(() => {
  const r = [...topo.model.links.keys()].map(id => topo.getMetricLabelPlacement(id));
  if (!r.every(p => p.free)) return false;
  const cells = new Map();
  for (const p of r) {
    const k = Math.floor(p.x / 60) + ',' + Math.floor(p.y / 60);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const q of cells.get((Math.floor(p.x / 60) + i) + ',' + (Math.floor(p.y / 60) + j)) || []) {
        if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.y - q.y) < (p.h + q.h) / 2) return false;
      }
    }
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(p);
  }
  return true;
})()"
