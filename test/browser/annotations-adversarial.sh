#!/usr/bin/env bash
# Adversarial browser test of the annotations (N4), written by the verifier, on
# examples/annotations.html: a dense map (100 devices, metrics on every link,
# parallel links, four highlighted groups, 56 badges), placement accuracy against
# the drawn boxes, speed of the placement, re-placement after highlightGroup,
# load() of new data, and readability at the zoom the PCE mockup map is fitted at.
# Every check sets the exit status (the first pass let some fail silently).
# Run through test/browser/run.sh.
set -uo pipefail
failed=0
source "$(dirname "$0")/lib.sh"

open_example annotations.html
ab wait 900 >/dev/null

js "$(cat <<'JS'
window.dense = () => {
  const devices = [], links = [], groups = [];
  const N = 10;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const id = `R${i}-${j}`;
    devices.push({ id, name: `router-${i}-${j}.pe`, type: 'router', status: 'up', position: { x: j * 110 + (i % 2) * 30, y: i * 90 } });
  }
  const L = (id, a, b, m) => ({ id, source: { device: a, interface: 'e-' + b, metrics: { te: m, igp: m * 10 } }, target: { device: b, interface: 'e-' + a, metrics: { te: m + 1, igp: m * 10 } }, status: 'up' });
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    if (j + 1 < N) links.push(L(`h${i}-${j}`, `R${i}-${j}`, `R${i}-${j + 1}`, 10 + j));
    if (i + 1 < N) links.push(L(`v${i}-${j}`, `R${i}-${j}`, `R${i + 1}-${j}`, 20 + i));
    if (i + 1 < N && j + 1 < N && (i + j) % 3 === 0) links.push(L(`d${i}-${j}`, `R${i}-${j}`, `R${i + 1}-${j + 1}`, 30));
  }
  // parallel links
  links.push(L('par1', 'R0-0', 'R0-1', 5), L('par2', 'R0-0', 'R0-1', 6));
  for (let g = 0; g < 4; g++) {
    const devs = devices.filter(d => { const [i, j] = d.id.slice(1).split('-').map(Number); return Math.floor(i / 5) * 2 + Math.floor(j / 5) === g; }).map(d => d.id);
    groups.push({ id: 'g' + g, name: 'ISIS area 49.000' + g, devices: devs, collapsible: true, highlighted: true, color: 'rgba(47,111,222,0.06)' });
  }
  topo.load({ devices, links, paths: [], groups });
  const anns = [];
  for (let k = 0; k < 50; k++) {
    const i = (k * 7) % N, j = (k * 3) % N;
    if (k % 3 === 2) anns.push({ id: 'a' + k, on: { link: `h${i}-${Math.min(j, N - 2)}`, at: 0.5 }, text: 'S' + k, color: '#0d9488' });
    else anns.push({ id: 'a' + k, on: { device: `R${i}-${j}` }, text: k % 2 ? 'WP' + k : 'S' + k, icon: k % 5 === 0 ? 'pin' : undefined });
  }
  // a crowd on one device
  for (const t of ['SRC', 'S1', 'WP1', 'HEAD', 'S2', 'WP2']) anns.push({ id: 'c' + t, on: { device: 'R4-4' }, text: t, icon: t.startsWith('WP') ? 'pin' : undefined });
  topo.setAnnotations(anns);
  topo.fitToView({ animate: false });
  return anns.length;
};
window.drawnOverlaps = () => {
  const inter = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const shown = e => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0';
  const badges = [...document.querySelectorAll('.netmap-annotation')];
  const labels = [...document.querySelectorAll('.netmap-device-label, .netmap-group-label-text, .netmap-link-metric, .netmap-link-metrics text, .netmap-group-icon-name, .netmap-group-icon-bg, .netmap-device-status, .netmap-group-toggle-bg, .netmap-link-label-custom')].filter(shown);
  const out = [];
  badges.forEach((g, i) => {
    const r = g.querySelector('.netmap-annotation-bg').getBoundingClientRect();
    for (const l of labels) if (inter(r, l.getBoundingClientRect())) out.push(g.dataset.id + '/' + (l.getAttribute('class')) + ':' + (l.textContent || '').slice(0, 20));
    badges.slice(i + 1).forEach(h => { if (inter(r, h.querySelector('.netmap-annotation-bg').getBoundingClientRect())) out.push(g.dataset.id + '/' + h.dataset.id); });
  });
  return out;
};
true
JS
)" >/dev/null

check "dense map loaded with 56 badges, all drawn" "dense() === 56 && document.querySelectorAll('.netmap-annotation').length === 56" || failed=1
check "a badge placed free overlaps nothing drawn (obstacle boxes match the drawn labels)" "(() => {
  const free = new Set(topo.getAnnotations().filter(a => topo.getAnnotationPlacement(a.id).free).map(a => a.id));
  // 'badge/label:text' or 'badge/badge': a free badge may only be overlapped by a later, crowded one.
  return drawnOverlaps().every(o => { const [a, b] = o.split('/'); return !free.has(a) || (!b.includes(':') && !free.has(b)); });
})()" || failed=1
# Badges stay off device and metric labels as far as they can, but 56 badges of a
# constant 18 px among 100 devices at k ~ 0.7 cannot all be free (a PCE map carries about
# a dozen: annotations-realistic.sh requires those all free). The dense map only requires
# that no badge hides another and that each stays by its target.
check "dense map at fit zoom: no badge overlaps another badge" "(() => {
  topo.fitToView({ animate: false });
  return drawnOverlaps().filter(o => !o.split('/')[1].includes(':')).length === 0;
})()" || failed=1
check "dense map at fit zoom: every badge stays by its target (box within 20k + 60 px, 3 badge heights), or has a leader line to it" "(() => {
  const k = topo.view.zoomPan.getTransform().k;
  const curves = new Map(topo.view.linkRenderer.linkGroup.selectAll('.netmap-link').data().map(l => [l.id, l._paths.curve]));
  return topo.getAnnotations().every(a => {
    const p = topo.getAnnotationPlacement(a.id); let ax, ay;
    if (a.on.device) ({ x: ax, y: ay } = topo.getPositions()[a.on.device]);
    else { const c = curves.get(a.on.link), t = a.on.at, u = 1 - t; ax = u * u * c.x1 + 2 * u * t * c.cx + t * t * c.x2; ay = u * u * c.y1 + 2 * u * t * c.cy + t * t * c.y2; }
    // A badge placed further (no free spot around a crowded device, decision
    // N4-2b) has a leader line that ends on its device icon or link point.
    if (p.leader) return Math.hypot(p.leader.x2 - ax, p.leader.y2 - ay) <= 20 * Math.SQRT2 + 1e-6;
    return Math.hypot(Math.max(Math.abs(p.x - ax) - p.w / 2, 0), Math.max(Math.abs(p.y - ay) - p.h / 2, 0)) * k <= 20 * k + 60;
  });
})()" || failed=1
check "placing 56 badges among 100 devices takes under 16 ms (one frame, done on every zoom event; best of 5 batches)" "(() => {
  // Best of 5 batches of 5: other processes on the machine only add time.
  const r = topo.view.annotationRenderer; r.render();
  let best = Infinity;
  for (let b = 0; b < 5; b++) { const t0 = performance.now(); for (let i = 0; i < 5; i++) r.render(); best = Math.min(best, (performance.now() - t0) / 5); }
  return best < 16;
})()" || failed=1
check "load() of new data: badges on devices still present are drawn, the others are not" "(() => {
  topo.load({ devices: [{ id: 'R4-4', name: 'R4-4', type: 'router', status: 'up', position: { x: 0, y: 0 } }, { id: 'X', name: 'X', type: 'router', status: 'up', position: { x: 200, y: 0 } }], links: [], paths: [], groups: [] });
  const drawn = [...document.querySelectorAll('.netmap-annotation')].map(g => g.dataset.id).sort().join(',');
  return drawn === 'cHEAD,cS1,cS2,cSRC,cWP1,cWP2' && topo.getAnnotations().length === 56;
})()" || failed=1

# highlightGroup shows the group label: the badges must be placed again.
js "location.reload(); true" >/dev/null
ab wait --fn "window.exampleReady === true" >/dev/null
ab wait 900 >/dev/null
check "a badge next to the group label position, group not highlighted: placed top-right" "(() => {
  const m = /translate\(([-\d.]+),\s*([-\d.]+)/.exec(document.querySelector('.netmap-group-label').getAttribute('transform'));
  topo.addDevice({ id: 'Q', name: 'Q', type: 'router', status: 'up', position: { x: +m[1] - 40, y: +m[2] + 30 } });
  topo.unhighlightGroup('area1');
  topo.setAnnotations([{ id: 'x', on: { device: 'Q' }, text: 'S1' }]);
  return topo.getAnnotationPlacement('x').placement === 'top-right-0';
})()" || failed=1
check "highlightGroup: the badge moves off the group label it would now overlap" "(() => {
  topo.highlightGroup('area1');
  const l = document.querySelector('.netmap-group-label-text').getBoundingClientRect();
  const r = document.querySelector('.netmap-annotation[data-id=x] rect').getBoundingClientRect();
  return !(Math.min(r.right, l.right) - Math.max(r.left, l.left) > 1 && Math.min(r.bottom, l.bottom) - Math.max(r.top, l.top) > 1);
})()" || failed=1

# Readability: the PCE mockup map (13 devices) is fitted at k = 0.49; its HTML badges
# are 20 px high with 11 px text. The badges must stay readable there (9.3, 9.7 N4).
check "at the mockup's fit zoom (k = 0.49) a badge text is drawn at 9 px at least (font size x screen scale)" "(() => {
  topo.fitToView({ animate: false });
  const svg = document.querySelector('#topology svg');
  d3.select(svg).call(topo.view.zoomPan.zoom.transform, d3.zoomIdentity.translate(150, 200).scale(0.49));
  const t = document.querySelector('.netmap-annotation text');
  return parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a >= 9 - 1e-6;
})()" || failed=1
exit $failed
