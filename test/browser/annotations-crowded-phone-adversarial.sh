#!/usr/bin/env bash
# Adversarial browser test of the badges of a crowded PCE result on a phone (decision
# N4-2b: a badge is strictly nearer its own device than any other, and never on
# another badge), third verification of fix-c2-netmap.
# test/browser/fixtures/pce-demo-390-wp5.json is the map a path computation
# page draws at 390 px (map 292 x 437, its zoom, its options) for SR-MPLS PE2 -> PE4
# with the waypoints AG1, P2, P4, AG3, PE3: 11 badges (SRC, DST, WP1-WP5, S1-S4).
# Checks, on the drawn badge boxes:
# - no badge overlaps another badge (more than 1 px²);
# - every device badge is nearer its own device icon than any other icon, with
#   1 px of tolerance (the rule of annotations-attribution-adversarial.sh).
# A badge with a leader line is attributed by the line instead: the line ends on its
# own icon and crosses no other badge.
# Run through test/browser/run.sh.
set -uo pipefail
source "$(dirname "$0")/lib.sh"
failed=0

open_example annotations.html

js "$(cat <<'JS'
window.crowd = async (name, mode) => {
  const all = await (await fetch('../test/browser/fixtures/pce-demo-390-wp5.json')).json();
  const f = all[name];
  const { NetMap } = await import('../src/index.js');
  if (window.crowdMap) { window.crowdMap.destroy(); document.getElementById('crowd-map').remove(); }
  const div = document.createElement('div');
  div.id = 'crowd-map';
  div.style.cssText = `position:relative;width:${f.size[0]}px;height:${f.size[1]}px`;
  document.body.prepend(div);
  const nm = window.crowdMap = new NetMap({ container: '#crowd-map', layout: 'manual', curveFactor: 10, metricBox: true,
    defaultMetric: 'igp', controlsPosition: 'top-right', legend: false });
  nm.load({ devices: f.devices, links: f.links, groups: f.groups });
  nm.setAnnotations(f.annotations);
  const zp = nm.view.zoomPan, t = f.transform;
  d3.select(zp.svg.node()).call(zp.zoom.transform, d3.zoomIdentity.translate(t.x, t.y).scale(t.k));
  await new Promise(r => setTimeout(r, 300));
  const gap = (a, b) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));
  const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const icons = [...div.querySelectorAll('.netmap-device')].filter(g => g.getClientRects().length)
    .map(g => ({ id: g.dataset.id, name: g.querySelector('.netmap-device-label')?.textContent || g.dataset.id, r: g.querySelector('.netmap-device-icon').getBoundingClientRect() }));
  const badges = [...div.querySelectorAll('.netmap-annotation')].map(g => ({ g, text: g.textContent.trim(), r: g.querySelector('.netmap-annotation-bg').getBoundingClientRect() }));

  // A badge placed away from its device has a leader line (decision N4-2b): it is
  // attributed by the line, which must end on its own icon and cross no other badge.
  const leaderProblem = (g, own) => {
    const line = div.querySelector('.netmap-annotation-leader[data-id="' + g.dataset.id + '"]');
    if (!line) return null;
    const m = line.getScreenCTM(), pt = (x, y) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
    const a = pt(+line.getAttribute('x1'), +line.getAttribute('y1')), b = pt(+line.getAttribute('x2'), +line.getAttribute('y2'));
    const toOwn = Math.hypot(Math.max(0, own.r.left - b.x, b.x - own.r.right), Math.max(0, own.r.top - b.y, b.y - own.r.bottom));
    if (toOwn > 1.5) return `${g.textContent.trim()}: leader ends ${toOwn.toFixed(1)} px from its icon`;
    for (const o of div.querySelectorAll('.netmap-annotation')) {
      if (o === g) continue;
      const r = o.querySelector('.netmap-annotation-bg').getBoundingClientRect();
      for (let i = 1; i < 40; i++) {
        const x = a.x + (b.x - a.x) * i / 40, y = a.y + (b.y - a.y) * i / 40;
        if (x > r.left + 0.5 && x < r.right - 0.5 && y > r.top + 0.5 && y < r.bottom - 0.5) return `${g.textContent.trim()}: leader crosses ${o.textContent.trim()}`;
      }
    }
    return 'ok';
  };
  const out = [];
  badges.forEach((b, i) => {
    if (mode === 'overlap') {
      badges.forEach((o, j) => { if (j > i && inter(b.r, o.r) > 1) out.push(`${b.text} on ${o.text} (${inter(b.r, o.r).toFixed(0)} px²)`); });
      return;
    }
    const target = (b.g.dataset.target || '').replace(/^device:/, '');
    const own = icons.find(i => i.id === target);
    if (!own) return;
    const lp = leaderProblem(b.g, own);
    if (lp) { if (lp !== 'ok') out.push(lp); return; }
    const mine = gap(b.r, own.r);
    const closer = icons.filter(i => i !== own && gap(b.r, i.r) + 1 < mine);
    if (closer.length) out.push(`${b.text} (${own.name}, ${mine.toFixed(2)} px) vs ${closer.map(i => i.name + ' ' + gap(b.r, i.r).toFixed(2) + ' px').join(', ')}`);
  });
  return out.length ? out.join('; ') : 'ok';
};
JS
)" >/dev/null

run() {
  local mode=$1 desc=$2 out
  out=$(ab eval "window.crowd('wp5', '$mode')" 2>&1 | tail -1 | tr -d '"')
  if [ "$out" = "ok" ]; then
    echo "  pass: wp5 at 390 px: $desc"
  else
    echo "  FAIL: wp5 at 390 px: $desc: $out" >&2
    failed=1
  fi
}

run overlap "no badge on another badge"
run nearer "every device badge is nearer its own device than any other (1 px tolerance)"

exit $failed
