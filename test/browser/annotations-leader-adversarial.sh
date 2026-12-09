#!/usr/bin/env bash
# Adversarial browser test of the final badge rules (decision N4-2b) on the maps
# a path computation page draws at 390 px (fixtures pce-demo-390.json:
# j409, epe; pce-demo-390-wp5.json: wp5), fourth verification of fix-c2-netmap.
# At the page's zoom, then zooming in by steps of 1.1 up to 2.5 (each zoom step places
# the badges again), measured on the drawn boxes (screen pixels):
# (a) the badge text is drawn at 9 px at least;
# (b) no badge overlaps another badge (more than 1 px²);
# (c) a device badge without a leader line is nearer its own icon than any other icon
#     by 2 px at least (0.25 px of rounding tolerance), its link ends excepted;
# (d) a leader line starts on the edge of its badge, ends on the edge of its own icon
#     (1.5 px), crosses no other badge, and is 1 px in the badge colour.
# The existing attribution checks (annotations-attribution-adversarial.sh,
# annotations-crowded-phone-adversarial.sh) use 1 px of tolerance the other way and
# do not check where a leader line starts.
# Run through test/browser/run.sh.
set -uo pipefail
source "$(dirname "$0")/lib.sh"
failed=0

open_example annotations.html

js "$(cat <<'JS'
window.lead = async (file, name) => {
  const all = await (await fetch('../test/browser/fixtures/' + file)).json();
  const f = all[name];
  const { NetMap } = await import('../src/index.js');
  if (window.leadMap) { window.leadMap.destroy(); document.getElementById('lead-map').remove(); }
  const div = document.createElement('div');
  div.id = 'lead-map';
  div.style.cssText = `position:relative;width:${f.size[0]}px;height:${f.size[1]}px`;
  document.body.prepend(div);
  const nm = window.leadMap = new NetMap({ container: '#lead-map', layout: 'manual', curveFactor: 10, metricBox: true,
    defaultMetric: 'igp', controlsPosition: 'top-right', legend: false });
  nm.load({ devices: f.devices, links: f.links, groups: f.groups });
  nm.setAnnotations(f.annotations);
  const zp = nm.view.zoomPan, t = f.transform;
  const svg = d3.select(zp.svg.node());
  svg.call(zp.zoom.transform, d3.zoomIdentity.translate(t.x, t.y).scale(t.k));
  await new Promise(r => setTimeout(r, 200));
  const gap = (a, b) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));
  const pgap = (x, y, r) => Math.hypot(Math.max(0, r.left - x, x - r.right), Math.max(0, r.top - y, y - r.bottom));
  const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const check = () => {
    const out = [];
    const icons = [...div.querySelectorAll('.netmap-device')].filter(g => g.getClientRects().length)
      .map(g => ({ id: g.dataset.id, r: g.querySelector('.netmap-device-icon').getBoundingClientRect() }));
    const badges = [...div.querySelectorAll('.netmap-annotation')].map(g => ({ g, text: g.textContent.trim(), r: g.querySelector('.netmap-annotation-bg').getBoundingClientRect() }));
    badges.forEach((b, i) => {
      const tx = b.g.querySelector('.netmap-annotation-text');
      if (tx && tx.style.display !== 'none') {
        const px = parseFloat(getComputedStyle(tx).fontSize) * tx.getScreenCTM().a;
        if (px < 9 - 1e-3) out.push(`(a) ${b.text} text ${px.toFixed(2)} px`);
      }
      badges.forEach((o, j) => { if (j > i && inter(b.r, o.r) > 1) out.push(`(b) ${b.text} on ${o.text}`); });
      const line = div.querySelector('.netmap-annotation-leader[data-id="' + b.g.dataset.id + '"]');
      const target = b.g.dataset.target || '';
      const own = target.startsWith('device:') ? icons.find(c => c.id === target.slice(7)) : null;
      if (line) {
        const m = line.getScreenCTM(), pt = (x, y) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
        const A = pt(+line.getAttribute('x1'), +line.getAttribute('y1')), B = pt(+line.getAttribute('x2'), +line.getAttribute('y2'));
        if (pgap(A.x, A.y, b.r) > 1) out.push(`(d) ${b.text} line starts ${pgap(A.x, A.y, b.r).toFixed(1)} px from its badge`);
        if (own && pgap(B.x, B.y, own.r) > 1.5) out.push(`(d) ${b.text} line ends ${pgap(B.x, B.y, own.r).toFixed(1)} px from its icon`);
        for (const o of badges) {
          if (o === b) continue;
          for (let s = 1; s < 60; s++) {
            const x = A.x + (B.x - A.x) * s / 60, y = A.y + (B.y - A.y) * s / 60;
            if (x > o.r.left + 0.5 && x < o.r.right - 0.5 && y > o.r.top + 0.5 && y < o.r.bottom - 0.5) { out.push(`(d) ${b.text} line crosses ${o.text}`); break; }
          }
        }
        const cs = getComputedStyle(line), bg = getComputedStyle(b.g.querySelector('.netmap-annotation-bg')).fill;
        if (cs.stroke !== bg) out.push(`(d) ${b.text} line ${cs.stroke}, badge ${bg}`);
        if (Math.abs(parseFloat(cs.strokeWidth) - 1) > 1e-6) out.push(`(d) ${b.text} line ${cs.strokeWidth} wide`);
        return;
      }
      if (!own) return;
      const mine = gap(b.r, own.r);
      const closer = icons.filter(c => c !== own && gap(b.r, c.r) < mine + 2 - 0.25);
      if (closer.length) out.push(`(c) ${b.text} ${mine.toFixed(2)} px from its device, ${closer.map(c => c.id + ' ' + gap(b.r, c.r).toFixed(2)).join(', ')}`);
    });
    return out;
  };
  const bad = [];
  let k = t.k;
  for (let step = 0; k <= 2.5; step++) {
    if (step) {
      k = t.k * Math.pow(1.1, step);
      // Zoom about the center of the map, as a wheel step does
      svg.call(zp.zoom.scaleTo, k, [f.size[0] / 2, f.size[1] / 2]);
    }
    const p = check();
    if (p.length) bad.push('k=' + k.toFixed(3) + ': ' + p.join('; '));
  }
  return bad.length ? bad.join(' | ') : 'ok';
};
JS
)" >/dev/null

run() {
  local file=$1 name=$2 out
  out=$(ab eval "window.lead('$file', '$name')" 2>&1 | tail -1 | tr -d '"')
  if [ "$out" = "ok" ]; then
    echo "  pass: $name at 390 px, from the page zoom to 2.5: rules (a)-(d) at every step"
  else
    echo "  FAIL: $name at 390 px: $out" >&2
    failed=1
  fi
}

run pce-demo-390.json j409
run pce-demo-390.json epe
run pce-demo-390-wp5.json wp5

exit $failed
