#!/usr/bin/env bash
# Adversarial browser test of the metric label placement (N11), written by the
# verifier: dense crossings (K8 with both directions of its diameters), a bundle
# of parallel curves crossed by another, very short links, a topology viewer
# setup (curveFactor 10, crossing diagonals, one link per direction), annotations
# at several zoom levels, and the interplay with highlights, path style, states,
# nested groups and link kinds. Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example metric-labels.html

js '
window.adv = {
  shown(el) { const s = getComputedStyle(el); return el.getClientRects().length > 0 && s.display !== "none" && s.visibility !== "hidden" && s.opacity !== "0"; },
  inter(a, b) { return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5; },
  others: ".netmap-device-label, .netmap-device-icon, .netmap-group-label-text, .netmap-group-icon-name, .netmap-link-label-custom-text, .netmap-link-state-mark, .netmap-annotation-bg",
  // Drawn overlaps of the metric texts (free ones only when onlyFree), as "a/b" strings.
  overlaps(onlyFree) {
    let texts = [...document.querySelectorAll(".netmap-link-metric")].filter(e => this.shown(e));
    if (onlyFree) texts = texts.filter(e => !e.parentNode.classList.contains("netmap-link-metrics-crowded"));
    const others = [...document.querySelectorAll(this.others)].filter(e => this.shown(e)).map(e => [e, e.getBoundingClientRect()]);
    const boxes = texts.map(e => e.getBoundingClientRect());
    const out = [];
    texts.forEach((a, i) => {
      const id = a.parentNode.dataset.link;
      for (let j = i + 1; j < texts.length; j++) if (this.inter(boxes[i], boxes[j])) out.push(id + "/" + texts[j].parentNode.dataset.link);
      for (const [o, r] of others) if (this.inter(boxes[i], r)) out.push(id + "/" + (o.getAttribute("class") || ""));
    });
    return out.join(" ");
  },
  placements() { return [...topo.model.links.keys()].map(id => id + ":" + (topo.getMetricLabelPlacement(id) || {}).placement).join(" "); },
  all() { return [...topo.model.links.keys()].map(id => topo.getMetricLabelPlacement(id)).filter(Boolean); },
  crowded() { return document.querySelectorAll(".netmap-link-metrics-crowded").length; },
  R(id, x, y) { return { id, name: id, type: "router", status: "up", position: { x, y } }; },
  L(id, a, b, ta, tb) { return { id, status: "up", source: { device: a, interface: "e" + id, metrics: { te: ta, delay: ta * 13 } }, target: { device: b, interface: "f" + id, metrics: { te: tb, delay: tb * 7 } } }; },
  k8() {
    const d = [], l = [];
    for (let i = 0; i < 8; i++) d.push(this.R("C" + i, 300 + 220 * Math.cos(i * Math.PI / 4), 300 + 220 * Math.sin(i * Math.PI / 4)));
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
      l.push(this.L("C" + i + "-C" + j, "C" + i, "C" + j, 10 * i + j, j - i === 4 ? 999 : 10 * i + j));
      if (j - i === 4) l.push(this.L("C" + j + "-C" + i, "C" + j, "C" + i, 7, 8));
    }
    return { devices: d, links: l };
  },
  bundle() {
    const d = [this.R("A", 100, 300), this.R("B", 500, 300), this.R("C", 300, 100), this.R("D", 300, 500)], l = [];
    for (let k = 0; k < 6; k++) l.push(this.L("AB" + k, k % 2 ? "B" : "A", k % 2 ? "A" : "B", 100 + k, 200 + k));
    for (let k = 0; k < 4; k++) l.push(this.L("CD" + k, "C", "D", 300 + k, 300 + k));
    return { devices: d, links: l };
  },
  short() {
    const d = [], l = [];
    for (let i = 0; i < 6; i++) d.push(this.R("S" + i, 100 + i * 45, 200 + (i % 2) * 30));
    for (let i = 0; i < 5; i++) { l.push(this.L("S" + i + "a", "S" + i, "S" + (i + 1), 1000 + i, 2000 + i)); l.push(this.L("S" + i + "b", "S" + (i + 1), "S" + i, 30, 40)); }
    return { devices: d, links: l };
  },
  // A lab capture: crossing diagonals, one link per direction, curveFactor 10.
  lab() {
    const pos = { R4: [0, 0], R3: [300, 85], R2: [-55, 300], R1: [255, 330] }, l = [];
    const both = (a, b, m) => { l.push(this.L(a + "-" + b, a, b, m, m)); l.push(this.L(b + "-" + a, b, a, m, m)); };
    both("R4", "R3", 30); both("R4", "R1", 20); both("R2", "R3", 50); both("R2", "R1", 100);
    return { devices: Object.keys(pos).map(id => this.R(id, pos[id][0], pos[id][1])), links: l };
  },
  show(name, metric) {
    topo.load(this[name]()); topo.setActiveMetric(metric || "te"); topo.fitToView({ animate: false });
    return true;
  }
}; true' >/dev/null

for metric in te delay; do
  js "adv.show('k8', '$metric')" >/dev/null
  check "K8 ($metric): every label free, no drawn overlap with labels, icons or other metrics" \
    "adv.all().length === 32 && adv.all().every(p => p.free) && adv.overlaps(false) === ''"
  js "adv.show('bundle', '$metric')" >/dev/null
  check "bundle of 6 parallel curves crossed by 4 ($metric): every label free, no drawn overlap" \
    "adv.all().length === 10 && adv.all().every(p => p.free) && adv.overlaps(false) === ''"
  js "adv.show('short', '$metric')" >/dev/null
  check "very short links ($metric): crowded labels flagged, the free ones overlap nothing" \
    "adv.crowded() === adv.all().filter(p => !p.free).length && adv.overlaps(true) === ''"
  check "very short links ($metric): every position finite" \
    "adv.all().every(p => [p.x, p.y, p.w, p.h].every(Number.isFinite))"
done

# A topology viewer setup (curveFactor 10): the case of the lab capture.
js "(() => { topo.destroy(); document.querySelector('#topology').innerHTML = ''; window.topo = new NetMap({ container: '#topology', layout: 'manual', curveFactor: 10 }); return adv.show('lab', 'te'); })()" >/dev/null
check "lab, curveFactor 10: the 8 labels free, no drawn overlap" \
  "adv.all().length === 8 && adv.all().every(p => p.free) && adv.overlaps(false) === ''"
check "lab: a label left at the middle is drawn at the middle of its link" \
  "[...topo.model.links.keys()].filter(id => topo.getMetricLabelPlacement(id).placement === 'middle').every(id => { const p = topo.model.links.get(id)._paths, t = document.querySelector('.netmap-link-metrics[data-link=\"' + id + '\"] text'); return Math.abs(+t.getAttribute('x') - p.midX) < 1e-6; })"

# Annotations on the crossing links and the routers, at several zoom levels: the
# metric labels stay put, the badges (constant size on screen) avoid them.
js "topo.setAnnotations([{ id: 's1', on: { link: 'R4-R1', at: 0.5 }, text: 'S1' }, { id: 's2', on: { link: 'R3-R2', at: 0.5 }, text: 'S2' }, { id: 'wp', on: { link: 'R1-R4', at: 0.45 }, text: 'WP1', icon: 'pin' }, { id: 'src', on: { device: 'R4' }, text: 'SRC' }, { id: 'dst', on: { device: 'R1' }, text: 'DST' }]); window.labP = adv.placements(); true" >/dev/null
for k in 0.3 0.6 1 2 4; do
  js "(() => { const zp = topo.view.zoomPan; zp.svg.call(zp.zoom.transform, d3.zoomIdentity.translate(300, 200).scale($k)); return true; })()" >/dev/null
  if awk "BEGIN { exit !(8 * $k >= 4) }"; then
    check "zoom $k: metric placements unchanged, every badge free and clear of the metric labels" \
      "adv.placements() === labP && ['s1', 's2', 'wp', 'src', 'dst'].every(id => topo.getAnnotationPlacement(id).free) && adv.overlaps(false) === ''"
  else
    # Metric labels drawn under 4 px (8 px x $k) cannot be read: a badge may cover them (C2-B-2).
    check "zoom $k: metric placements unchanged, every badge free, the metric labels clear of everything but the badges" \
      "adv.placements() === labP && ['s1', 's2', 'wp', 'src', 'dst'].every(id => topo.getAnnotationPlacement(id).free) && adv.overlaps(false).split(' ').filter(s => s && !s.includes('netmap-annotation')).length === 0"
  fi
done
js "topo.clearAnnotations(); topo.fitToView({ animate: false }); true" >/dev/null

# Interplay with the other NetMap features of the plan.
js "(() => {
  const d = JSON.parse(JSON.stringify(window.exampleData));
  d.paths = [{ id: 'p1', links: ['R4-R1', 'R1-R2'] }, { id: 'p2', links: ['R2-R3', 'R3-P5'] }];
  d.groups.push({ id: 'west', name: 'West area', devices: ['R1', 'R2', 'R3', 'R4'], collapsible: true, highlighted: true, parent: 'all' });
  d.groups.push({ id: 'all', name: 'Domain', collapsible: true });
  Object.assign(d.groups.find(g => g.id === 'area2'), { parent: 'all', collapsible: true });
  topo.load(d); topo.setActiveMetric('te'); topo.fitToView({ animate: false });
  window.baseP = adv.placements();
  return true;
})()" >/dev/null
check "nested groups: no drawn overlap" "adv.all().every(p => p.free) && adv.overlaps(false) === ''"
check "N1 highlights and N3 style leave the placements" \
  "(() => { topo.highlightPaths([{ id: 'p1', color: '#e8590c' }, { id: 'p2', color: '#2f9e44' }]); topo.updatePath('p1', { width: 6, opacity: 0.5, arrow: false }); topo.hoverPath('p2'); topo.clearHoverPath(); topo.unhighlightPath('p1'); return adv.placements() === baseP; })()"
check "N6 states: no metric label on the cross of an excluded link, back after clearStates" \
  "(() => { topo.setStates({ links: { 'R4-R1': { state: 'excluded' }, 'R1-R4': { state: 'excluded' }, 'R2-R3': { state: 'pruned', reason: 'x' } } }); const ok = adv.overlaps(false) === ''; topo.clearStates(); return ok && adv.placements() === baseP; })()"
check "N5/N9 collapsing a child group: no overlap with the group icon; expanding restores" \
  "(() => { topo.collapseGroup('area2'); const ok = adv.overlaps(false) === ''; topo.expandGroup('area2'); return ok && adv.placements() === baseP; })()"
check "collapsing the parent: no overlap; expanding restores" \
  "(() => { topo.collapseGroup('all'); const ok = adv.overlaps(false) === ''; topo.expandGroup('all'); return ok && adv.placements() === baseP; })()"
check "N10 kinds: no drawn overlap" \
  "(() => { topo.updateLink('R3-P5', { kind: 'inter-as' }); topo.updateLink('P8-P7', { kind: 'exit' }); return adv.overlaps(false) === ''; })()"
check "updateLink with a much wider metric: placed again, no drawn overlap" \
  "(() => { topo.updateLink('R4-R3', { source: { device: 'R4', interface: 'x', metrics: { te: 123456 } } }); return document.querySelector('.netmap-link-metrics[data-link=\"R4-R3\"]').textContent === 'TE: 123456/30' && adv.overlaps(false) === ''; })()"
