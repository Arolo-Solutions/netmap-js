#!/usr/bin/env bash
# Adversarial browser test of the annotations (N4), third verification, on
# examples/annotations.html: the initial zoom (zoom option, applyInitialZoom) and
# autoFit ignore the badges like fitToView; the badge layer is shown again after a
# fit; an excluded link given in load() data (not through updateLink) keeps its
# cross clear, at several zooms and with several badges around it; a zoom step on
# the page (zoom transform + placement) stays within one frame.
# Run through test/browser/run.sh.
set -uo pipefail
failed=0
source "$(dirname "$0")/lib.sh"

open_example annotations.html
ab wait 900 >/dev/null

js "$(cat <<'JS'
window.v3 = {
  data() {
    const d = (id, x, y) => ({ id, name: id, type: 'router', status: 'up', position: { x, y } });
    const l = (id, a, b, extra = {}) => ({ id, source: { device: a, interface: 'e-' + b, metrics: { te: 10 } }, target: { device: b, interface: 'e-' + a, metrics: { te: 10 } }, status: 'up', ...extra });
    return {
      devices: [d('A', 0, 0), d('B', 400, 0), d('C', 0, 300), d('D', 400, 300)],
      links: [l('A-B', 'A', 'B', { state: 'excluded' }), l('A-C', 'A', 'C'), l('B-D', 'B', 'D'), l('C-D', 'C', 'D', { state: 'excluded' })],
      paths: [], groups: []
    };
  },
  mount(id, opts) {
    const el = document.createElement('div');
    el.id = id; el.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px;';
    document.body.append(el);
    return new NetMap.NetMap({ container: '#' + id, layout: 'manual', ...opts });
  },
  overlap(a, b) { return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5; },
  crossClear() {
    const marks = [...document.querySelectorAll('#topology .netmap-link-excluded .netmap-link-state-mark')].map(m => m.getBoundingClientRect());
    const badges = [...document.querySelectorAll('#topology .netmap-annotation rect')].map(r => r.getBoundingClientRect());
    return marks.length === 2 && marks.every(m => m.width > 0 && badges.every(b => !v3.overlap(m, b)));
  }
};
true
JS
)" >/dev/null
js "import('../src/index.js').then(m => { window.NetMap = m; return true; })" >/dev/null
ab wait 300 >/dev/null

check "initial zoom (zoom option): same transform with badges set before load as without" "(() => {
  const a = v3.mount('m1', { zoom: 2 }); a.setAnnotations([{ id: 'x', on: { device: 'A' }, text: 'SRC' }, { id: 'y', on: { device: 'D' }, text: 'DST' }]); a.load(v3.data());
  const b = v3.mount('m2', { zoom: 2 }); b.load(v3.data());
  const ta = a.view.zoomPan.getTransform(), tb = b.view.zoomPan.getTransform();
  const ok = a.view.zoomPan.contentBBox && Math.abs(ta.k - tb.k) < tb.k * 1e-3 && Math.abs(ta.x - tb.x) < 1 && Math.abs(ta.y - tb.y) < 1;
  a.destroy(); b.destroy(); document.getElementById('m1').remove(); document.getElementById('m2').remove();
  return ok;
})()" || failed=1

check "autoFit after a resize: same scale from k = 4 with badges as without" "(async () => {
  const a = v3.mount('m3', { autoFit: true }); a.load(v3.data());
  a.setAnnotations([{ id: 'x', on: { device: 'A' }, text: 'SRC' }, { id: 'y', on: { device: 'B' }, text: 'WP1', icon: 'pin' }]);
  const svg = document.querySelector('#m3 svg');
  d3.select(svg).call(a.view.zoomPan.zoom.transform, d3.zoomIdentity.scale(4));
  document.getElementById('m3').style.width = '700px';
  await new Promise(r => setTimeout(r, 400));
  const k1 = a.view.zoomPan.getTransform().k;
  a.clearAnnotations(); a.fitToView({ animate: false }); const k0 = a.view.zoomPan.getTransform().k;
  a.destroy(); document.getElementById('m3').remove();
  return Math.abs(k1 - k0) < k0 * 1e-3;
})()" || failed=1

check "after fitToView the badge layer is shown again and every badge is drawn" "(() => {
  topo.fitToView({ animate: false });
  const layer = document.querySelector('#topology .netmap-annotations');
  return layer.style.display === '' && getComputedStyle(layer).display !== 'none'
    && [...layer.querySelectorAll('.netmap-annotation rect')].every(r => r.getBoundingClientRect().width > 0);
})()" || failed=1

# Excluded links given in the data, badges at their crosses.
js "topo.load(v3.data()); topo.setAnnotations([
  { id: 'a1', on: { link: 'A-B', at: 0.45 }, text: 'S1' }, { id: 'a2', on: { link: 'A-B', at: 0.5 }, text: 'WP1', icon: 'pin' },
  { id: 'a3', on: { link: 'A-B', at: 0.4 }, text: 'S2' }, { id: 'c1', on: { link: 'C-D', at: 0.45 }, text: 'S3' },
  { id: 'c2', on: { link: 'C-D', at: 0.45 }, text: 'WP2' }]); topo.fitToView({ animate: false }); true" >/dev/null
for k in 0.3 1 3; do
  check "excluded links from load(), k = $k: no badge on a cross, every badge free" "(() => {
    d3.select(document.querySelector('#topology svg')).call(topo.view.zoomPan.zoom.transform, d3.zoomIdentity.translate(200, 150).scale($k));
    return v3.crossClear() && topo.getAnnotations().every(a => topo.getAnnotationPlacement(a.id).free);
  })()" || failed=1
done

check "a zoom step (transform + placement of the page's badges) takes under 16 ms" "(() => {
  location.hash = '';
  const svg = d3.select(document.querySelector('#topology svg')), z = topo.view.zoomPan.zoom;
  const t0 = performance.now();
  for (let i = 0; i < 40; i++) svg.call(z.transform, d3.zoomIdentity.translate(100, 100).scale(0.3 + i * 0.1));
  return (performance.now() - t0) / 40 < 16;
})()" || failed=1
exit $failed
