#!/usr/bin/env bash
# Adversarial browser test of the badge attribution on a phone (spec 9.3: a segment
# badge sits on the device where the segment ends; C2-A-2, C1-B-14, C2-B-2), second
# verification of fix-c2-netmap. test/browser/fixtures/pce-demo-390.json is the map
# a path computation page draws at 390 px (map 292 x 437, its zoom, its
# options: curveFactor 10, metricBox, IGP metric, controls top-right, no legend):
# - j409: SR-MPLS PE1 -> PE4, P1 excluded, SRLG 100 (journey J4-09): S1 ends on AG2;
# - epe: SR-MPLS PE1 -> PE6 across the EPE link (journey J6): S1 ends on AG2.
# For every device badge, no other device icon is nearer to the badge than its own
# device (gap between the badge box and the icon box, 1 px of tolerance): otherwise
# the badge reads as the badge of that other device.
# A badge with a leader line is attributed by the line instead: the line ends on its
# own icon and crosses no other badge.
# Run through test/browser/run.sh.
set -uo pipefail
source "$(dirname "$0")/lib.sh"
failed=0

open_example annotations.html

js "$(cat <<'JS'
window.attr = async (name) => {
  const all = await (await fetch('../test/browser/fixtures/pce-demo-390.json')).json();
  const f = all[name];
  const { NetMap } = await import('../src/index.js');
  if (window.attrMap) { window.attrMap.destroy(); document.getElementById('attr-map').remove(); }
  const div = document.createElement('div');
  div.id = 'attr-map';
  div.style.cssText = `position:relative;width:${f.size[0]}px;height:${f.size[1]}px`;
  document.body.prepend(div);
  const nm = window.attrMap = new NetMap({ container: '#attr-map', layout: 'manual', curveFactor: 10, metricBox: true,
    defaultMetric: 'igp', controlsPosition: 'top-right', legend: false });
  nm.load({ devices: f.devices, links: f.links, groups: f.groups });
  nm.setAnnotations(f.annotations);
  const zp = nm.view.zoomPan, t = f.transform;
  d3.select(zp.svg.node()).call(zp.zoom.transform, d3.zoomIdentity.translate(t.x, t.y).scale(t.k));
  await new Promise(r => setTimeout(r, 300));
  const gap = (a, b) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));
  const icons = [...div.querySelectorAll('.netmap-device')].filter(g => g.getClientRects().length)
    .map(g => ({ id: g.dataset.id, name: g.querySelector('.netmap-device-label')?.textContent || g.dataset.id, r: g.querySelector('.netmap-device-icon').getBoundingClientRect() }));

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
  for (const g of div.querySelectorAll('.netmap-annotation')) {
    const target = (g.dataset.target || '').replace(/^device:/, '');
    const own = icons.find(i => i.id === target);
    if (!own) continue;
    const lp = leaderProblem(g, own);
    if (lp) { if (lp !== 'ok') out.push(lp); continue; }
    const b = g.querySelector('.netmap-annotation-bg').getBoundingClientRect();
    const mine = gap(b, own.r);
    const closer = icons.filter(i => i !== own && gap(b, i.r) + 1 < mine);
    if (closer.length) out.push(`${g.textContent.trim()} (${own.name}, ${mine.toFixed(0)} px) nearer ${closer.map(i => i.name + ' ' + gap(b, i.r).toFixed(0) + ' px').join(', ')}`);
  }
  return out.length ? out.join('; ') : 'ok';
};
JS
)" >/dev/null

for name in j409 epe; do
  out=$(ab eval "window.attr('$name')" 2>&1 | tail -1 | tr -d '"')
  if [ "$out" = "ok" ]; then
    echo "  pass: $name at 390 px: every device badge is nearer its own device than any other"
  else
    echo "  FAIL: $name at 390 px: a badge is nearer another device than its own: $out" >&2
    failed=1
  fi
done

exit $failed
