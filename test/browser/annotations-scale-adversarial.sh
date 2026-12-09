#!/usr/bin/env bash
# Adversarial browser test of the badge scale and overlay fixes (C2-B-2, C1-B-14) on
# examples/annotations.html:
# - the badge text is drawn at 11 px x clamp(zoom, annotationMinScale, 1) on screen
#   (its real font size, not the height of its line box), never under 9 px by default;
# - zooming in small steps across the zooms where the labels turn readable (4 px:
#   device labels at k = 4/11, metric labels at 0.5, interface labels at 4/7), every
#   step leaves the badges where a fresh placement puts them (no stale placement), on
#   no readable device label and on no other badge, with the default minimum scale and
#   with annotationMinScale 0.3 (where only the label readability changes the placement);
# - a pan by small steps that drags a device under the control bar never leaves its
#   badge under the bar, at any step.
# Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"
failed=0

open_example annotations.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.adv = {
  svg() { return document.querySelector('#topology svg'); },
  k() { return d3.zoomTransform(this.svg()).k; },
  zoom(k, x = 200, y = 150) { d3.select(this.svg()).call(topo.view.zoomPan.zoom.transform, d3.zoomIdentity.translate(x, y).scale(k)); },
  put(p, cx, cy, k = this.k()) {
    const r = this.svg().getBoundingClientRect();
    this.zoom(k, cx - r.left - p.x * k, cy - r.top - p.y * k);
  },
  inter(a, b) { return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5; },
  badges() { return [...document.querySelectorAll('#topology .netmap-annotation')].filter(g => g.getClientRects().length); },
  box(g) { return g.querySelector('.netmap-annotation-bg').getBoundingClientRect(); },
  fontPx(g) { const t = g.querySelector('text'); return parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a; },
  // Problems at the current zoom: a badge on a device label drawn at 4 px or more, or on another badge.
  problems() {
    const k = this.k(), out = [];
    const labels = [...document.querySelectorAll('#topology .netmap-device-label')]
      .filter(e => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) * k >= 4);
    const bs = this.badges(), boxes = bs.map(g => this.box(g));
    bs.forEach((g, i) => {
      labels.forEach(l => { if (this.inter(boxes[i], l.getBoundingClientRect())) out.push(g.dataset.id + '/' + l.textContent); });
      for (let j = i + 1; j < bs.length; j++) if (this.inter(boxes[i], boxes[j])) out.push(g.dataset.id + '/' + bs[j].dataset.id);
    });
    return out;
  },
  placements() { return JSON.stringify(topo.getAnnotations().map(a => { const p = topo.getAnnotationPlacement(a.id); return p && [a.id, p.placement, +p.x.toFixed(3), +p.y.toFixed(3)]; })); }
}; true" >/dev/null

# --- The real font size of the badge text on screen ---
for pair in "0.2 9" "0.5 9" "0.69 9" "0.8 9" "0.9 9.9" "1 11" "3 11"; do
  read -r k px <<<"$pair"
  js "adv.zoom($k); true" >/dev/null
  check "zoom $k: badge text drawn at $px px (11 px x clamp(k, 9/11, 1)), never under 9 px" \
    "adv.badges().length > 0 && adv.badges().every(g => Math.abs(adv.fontPx(g) - $px) < 0.05 && adv.fontPx(g) >= 9 - 1e-6)"
done

# --- Small zoom steps across the readability thresholds: no stale placement ---
check "zoom 0.30 to 0.62 by 0.005: each step equals a fresh placement, no badge on a readable device label or a badge" "(() => {
  const r = topo.view.annotationRenderer, bad = [];
  for (let i = 0; i <= 64; i++) {
    const k = 0.30 + i * 0.005;
    adv.zoom(k, 120, 120);
    const kept = adv.placements();
    r.placedScale = null; r.placedUnit = null; r.place();
    if (adv.placements() !== kept) bad.push('stale@' + k.toFixed(3));
    const p = adv.problems();
    if (p.length) bad.push(k.toFixed(3) + ':' + p.join(','));
  }
  window.advBad = bad;
  return bad.length === 0;
})()" || { js "advBad" >&2; failed=1; }
check "and back down from 0.62 to 0.30: same" "(() => {
  const r = topo.view.annotationRenderer, bad = [];
  for (let i = 64; i >= 0; i--) {
    const k = 0.30 + i * 0.005;
    adv.zoom(k, 120, 120);
    const kept = adv.placements();
    r.placedScale = null; r.placedUnit = null; r.place();
    if (adv.placements() !== kept) bad.push('stale@' + k.toFixed(3));
    if (adv.problems().length) bad.push(k.toFixed(3));
  }
  window.advBad = bad;
  return bad.length === 0;
})()" || { js "advBad" >&2; failed=1; }

# --- Same with annotationMinScale 0.3: the badges keep their graph size from 0.3 to 1, so
# only the readability of the labels can make a zoom step place them again ---
check "annotationMinScale 0.3, zoom 0.30 to 0.62 by 0.005: no stale placement, no badge on a readable device label" "(() => {
  const r = topo.view.annotationRenderer, bad = [], min = r.minScale;
  r.minScale = 0.3; r.placedScale = null; r.place();
  for (let i = 0; i <= 64; i++) {
    const k = 0.30 + i * 0.005;
    adv.zoom(k, 120, 120);
    const kept = adv.placements();
    r.placedScale = null; r.placedUnit = null; r.place();
    if (adv.placements() !== kept) bad.push('stale@' + k.toFixed(3));
    if (adv.problems().length) bad.push(k.toFixed(3));
  }
  r.minScale = min; r.placedScale = null; r.place();
  window.advBad = bad;
  return bad.length === 0;
})()" || { js "advBad" >&2; failed=1; }

# --- A pan by 2 px steps that drags P3 under the control bar ---
check "pan by 2 px steps under the bar: S1 is never under the control bar" "(() => {
  adv.zoom(1, 200, 250);
  const bar = () => document.querySelector('#topology .netmap-controls').getBoundingClientRect();
  const b = bar(), p = topo.getPositions().P3, bad = [];
  const s1 = () => adv.box(document.querySelector('#topology .netmap-annotation[data-id=\"s1\"]'));
  for (let i = 0; i <= 60; i++) {
    adv.put(p, b.left - 70 + i * 2, b.bottom + 40 - i, 1);
    if (adv.inter(s1(), bar())) bad.push(i);
  }
  window.advBad = bad;
  return bad.length === 0;
})()" || { js "advBad" >&2; failed=1; }
exit $failed
