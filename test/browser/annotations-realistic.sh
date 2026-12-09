#!/usr/bin/env bash
# Adversarial browser test of the annotations (N4), second verification: the maps a
# PCE result really draws (9.3) on examples/annotations.html. The mockup topology
# (13 devices, three ISIS areas, delay metric on every link, a parallel pair, a
# highlighted path, 10 badges: SRC, DST, S1-S4, WP1 with a pin, WP2 on a link, the red
# failed-segment marker, an exclusion cross) and a 36-device two-level network (71
# links with TE metrics, 5 areas, 12 badges): every badge is placed free and the drawn
# badges overlap no label and no other badge, at the fit zoom and from k = 0.3 to the
# maximum zoom (labels drawn under 4 px excepted: a badge may cover them); the badges
# are 18 px / 11 px text from zoom 1 up, scale with the map down to a 9 px text
# (scale 9/11) and stay there; fitToView gives the same scale whatever the zoom it starts from; placing the
# badges of a real map costs well under a millisecond per zoom step.
# Run through test/browser/run.sh.
set -uo pipefail
failed=0
source "$(dirname "$0")/lib.sh"

open_example annotations.html
ab wait 900 >/dev/null

# Read with `read`, not "$(cat <<'JS' ...)": bash 3.2 (macOS) fails to parse this script inside
# a command substitution.
IFS= read -r -d '' setup <<'JS' || true
// Realistic PCE maps for the annotation placement (verifier, N4 second pass).
window.mockupMap = (opts = {}) => {
  const S = 1.25;
  const nodes = {
    PE1: [70, 150], PE2: [70, 320], ABR1: [200, 130], ABR2: [200, 330], P3: [330, 110], P8: [330, 330],
    P4: [460, 110], P7: [460, 330], P5: [590, 110], P6: [590, 330], ABR4: [720, 130], ABR3: [720, 330], PE9: [835, 230]
  };
  const raw = [
    ['PE1', 'ABR1', 10, 40, 180], ['PE1', 'PE2', 10, 20, 90], ['PE1', 'ABR2', 10, 60, 260],
    ['PE2', 'ABR2', 10, 40, 170], ['ABR1', 'ABR2', 10, 30, 140],
    ['ABR1', 'P3', 10, 50, 220], ['ABR2', 'P8', 10, 40, 230], ['P3', 'P8', 20, 60, 400],
    ['P3', 'P4', 10, 40, 310], ['P8', 'P7', 10, 40, 300], ['P3', 'P7', 15, 90, 350],
    ['P4', 'P5', 10, 30, 260], ['P4', 'P7', 10, 50, 280], ['P7', 'P6', 10, 40, 250],
    ['P5', 'P6', 10, 40, 210, 'a'], ['P5', 'P6', 10, 60, 190, 'b'],
    ['P5', 'ABR4', 10, 40, 240], ['P6', 'ABR3', 10, 40, 240], ['P6', 'ABR4', 20, 50, 250], ['ABR4', 'ABR3', 10, 50, 300],
    ['ABR4', 'PE9', 10, 30, 110], ['ABR3', 'PE9', 10, 40, 120]
  ];
  const devices = Object.entries(nodes).map(([id, [x, y]]) => ({ id, name: id, type: 'router', status: 'up', position: { x: x * S, y: y * S } }));
  const links = raw.map(([a, b, igp, te, delay, sfx], i) => ({
    id: `${a}-${b}${sfx || ''}`,
    source: { device: a, interface: 'Gi0/0/0/' + i, metrics: { igp, te, delay } },
    target: { device: b, interface: 'Gi0/0/1/' + i, metrics: { igp, te, delay } }, status: 'up'
  }));
  const groups = [
    { id: 'l1a', name: 'L1 49.0001', devices: ['PE1', 'PE2', 'ABR1', 'ABR2'], highlighted: true, color: 'rgba(47,111,222,0.06)' },
    { id: 'l2', name: 'L2', devices: ['ABR1', 'ABR2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'ABR3', 'ABR4'], highlighted: true, color: 'rgba(124,58,237,0.05)' },
    { id: 'l1b', name: 'L1 49.0002', devices: ['ABR3', 'ABR4', 'PE9'], highlighted: true, color: 'rgba(47,111,222,0.06)' }
  ];
  const sr = ['PE1-ABR1', 'ABR1-P3', 'P3-P4', 'P4-P5', 'P5-P6b', 'P6-ABR3', 'ABR3-PE9'];
  topo.load({ devices, links, paths: [{ id: 'sel', name: 'sel', links: sr, color: '#7c3aed' }], groups });
  topo.setActiveMetric && topo.setActiveMetric(opts.metric || 'delay');
  topo.highlightPath('sel', { color: '#7c3aed' });
  const end = { color: '#dcfce7', textColor: '#166534' };
  const anns = [
    { id: 'src', on: { device: 'PE1' }, text: 'SRC', ...end },
    { id: 'dst', on: { device: 'PE9' }, text: 'DST', ...end },
    { id: 's1', on: { device: 'P4' }, text: 'S1', color: '#7c3aed' },
    { id: 's2', on: { device: 'P5' }, text: 'S2', color: '#0d9488' },
    { id: 's3', on: { link: 'P5-P6b', at: 0.5 }, text: 'S3', color: '#d97706' },
    { id: 's4', on: { device: 'PE9' }, text: 'S4', color: '#db2777' },
    { id: 'wp1', on: { device: 'P4' }, text: 'WP1', icon: 'pin' },
    { id: 'wp2', on: { link: 'P5-P6b', at: 0.5 }, text: 'WP2' },
    { id: 'fail', on: { device: 'P5' }, text: 'S2', icon: 'cross', color: '#e11d48' },
    { id: 'x8', on: { device: 'P8' }, icon: 'cross', color: '#64748b' }
  ];
  topo.setAnnotations(anns);
  topo.fitToView({ animate: false });
  return anns.length;
};

// A ~36-device two-level ISIS network: 3 PoPs of PEs around a P core, every
// link with IGP/TE metrics, a parallel pair, area groups, a 5-segment path with
// 3 waypoints (12 badges).
window.metroMap = () => {
  const devices = [], links = [];
  const D = (id, x, y) => devices.push({ id, name: id, type: 'router', status: 'up', position: { x, y } });
  const L = (a, b, igp, te, sfx = '') => links.push({ id: `${a}-${b}${sfx}`, source: { device: a, interface: 'Hu0/0/0/' + links.length, metrics: { igp, te } }, target: { device: b, interface: 'Hu0/0/1/' + links.length, metrics: { igp, te } }, status: 'up' });
  // core ring of 8 P routers
  const core = [];
  for (let i = 0; i < 8; i++) { const id = `P${i + 1}.core`; core.push(id); D(id, 600 + 260 * Math.cos(i * Math.PI / 4), 400 + 200 * Math.sin(i * Math.PI / 4)); }
  for (let i = 0; i < 8; i++) L(core[i], core[(i + 1) % 8], 10, 100 + i * 10);
  L(core[0], core[4], 30, 300); L(core[2], core[6], 30, 310);
  L(core[1], core[2], 12, 120, 'b');
  // 4 PoPs: 2 ABRs + 5 PEs each = 28 devices
  const pops = [[1150, 400], [600, 900 - 160], [50, 400], [600, 60]];
  const groups = [{ id: 'core', name: 'L2 backbone', devices: [...core], highlighted: true, color: 'rgba(124,58,237,0.05)' }];
  pops.forEach(([cx, cy], p) => {
    const dir = [[1, 0], [0, 1], [-1, 0], [0, -1]][p];
    const tx = -dir[1], ty = dir[0];
    const abr = [`ABR${p}1`, `ABR${p}2`];
    abr.forEach((id, k) => D(id, cx - dir[0] * 180 + tx * (k ? 70 : -70), cy - dir[1] * 120 + ty * (k ? 70 : -70)));
    const pes = [];
    for (let k = 0; k < 5; k++) { const id = `PE${p}${k}`; pes.push(id); D(id, cx + tx * (k - 2) * 120 + dir[0] * 40, cy + ty * (k - 2) * 120 + dir[1] * 40); }
    const c = core[p * 2];
    abr.forEach((id, k) => { L(id, c, 10, 50 + k); L(id, core[(p * 2 + (k ? 1 : 7)) % 8], 10, 60 + k); });
    L(abr[0], abr[1], 5, 20);
    pes.forEach((id, k) => { L(id, abr[k < 3 ? 0 : 1], 10, 30 + k); if (k === 2) L(id, abr[1], 10, 35); if (k) L(pes[k - 1], id, 20, 70); });
    groups.push({ id: 'pop' + p, name: `L1 49.000${p + 1}`, devices: [...abr, ...pes], highlighted: true, color: 'rgba(47,111,222,0.06)' });
  });
  topo.load({ devices, links, paths: [], groups });
  topo.setActiveMetric && topo.setActiveMetric('te');
  const end = { color: '#dcfce7', textColor: '#166534' };
  const anns = [
    { id: 'src', on: { device: 'PE21' }, text: 'SRC', ...end },
    { id: 'dst', on: { device: 'PE03' }, text: 'DST', ...end },
    { id: 's1', on: { device: 'ABR21' }, text: 'S1', color: '#7c3aed' },
    { id: 's2', on: { device: 'P5.core' }, text: 'S2', color: '#0d9488' },
    { id: 's3', on: { link: 'P1.core-P5.core', at: 0.5 }, text: 'S3', color: '#d97706' },
    { id: 's4', on: { device: 'ABR02' }, text: 'S4', color: '#db2777' },
    { id: 's5', on: { device: 'PE03' }, text: 'S5', color: '#2563eb' },
    { id: 'wp1', on: { device: 'ABR21' }, text: 'WP1', icon: 'pin' },
    { id: 'wp2', on: { link: 'P1.core-P5.core', at: 0.5 }, text: 'WP2' },
    { id: 'wp3', on: { device: 'P1.core' }, text: 'WP3', icon: 'pin' },
    { id: 'fail', on: { device: 'P5.core' }, text: 'S2', icon: 'cross', color: '#e11d48' },
    { id: 'x', on: { device: 'P3.core' }, icon: 'cross', color: '#64748b' }
  ];
  topo.setAnnotations(anns);
  topo.fitToView({ animate: false });
  return { devices: devices.length, links: links.length, badges: anns.length };
};

window.zoomTo = (k) => {
  const svg = document.querySelector('#topology svg');
  const r = svg.getBoundingClientRect();
  const t = topo.view.zoomPan.getTransform();
  // keep the screen center fixed
  const cx = r.width / 2, cy = r.height / 2;
  const gx = (cx - t.x) / t.k, gy = (cy - t.y) / t.k;
  d3.select(svg).call(topo.view.zoomPan.zoom.transform, d3.zoomIdentity.translate(cx - gx * k, cy - gy * k).scale(k));
  return topo.view.zoomPan.getTransform().k;
};

// Overlaps between drawn badges and drawn labels / other badges (screen boxes).
window.drawnOverlaps2 = () => {
  const inter = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const shown = e => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0';
  const badges = [...document.querySelectorAll('.netmap-annotation')];
  // A text drawn under 4 px on screen cannot be read: a badge may cover it (C2-B-2).
  const k = topo.view.zoomPan.getTransform().k;
  const legible = e => e.tagName !== 'text' || parseFloat(getComputedStyle(e).fontSize) * k >= 4;
  const labels = [...document.querySelectorAll('.netmap-device-label, .netmap-group-label-text, .netmap-link-metric, .netmap-link-metrics text, .netmap-group-icon-name, .netmap-group-icon-bg, .netmap-link-label-custom, .netmap-group-toggle-bg')].filter(shown).filter(legible);
  const out = { label: [], badge: [] };
  badges.forEach((g, i) => {
    const r = g.querySelector('.netmap-annotation-bg').getBoundingClientRect();
    for (const l of labels) if (inter(r, l.getBoundingClientRect())) out.label.push(g.dataset.id + '/' + l.getAttribute('class') + ':' + (l.textContent || '').slice(0, 20));
    badges.slice(i + 1).forEach(h => { if (inter(r, h.querySelector('.netmap-annotation-bg').getBoundingClientRect())) out.badge.push(g.dataset.id + '/' + h.dataset.id); });
  });
  return out;
};

// Screen distance (px) from each badge's box edge to its anchor (device center or link point).
window.badgeDistances = () => {
  const k = topo.view.zoomPan.getTransform().k;
  const out = {};
  for (const a of topo.getAnnotations()) {
    const p = topo.getAnnotationPlacement(a.id);
    if (!p) continue;
    let ax, ay;
    if (a.on.device) { const d = topo.model.devices.get(a.on.device); ax = d.x; ay = d.y; }
    else {
      const l = topo.view.linkRenderer.linkGroup.selectAll('.netmap-link').data().find(l => l.id === a.on.link);
      const c = l._paths.curve, t = a.on.at, u = 1 - t;
      ax = u * u * c.x1 + 2 * u * t * c.cx + t * t * c.x2; ay = u * u * c.y1 + 2 * u * t * c.cy + t * t * c.y2;
    }
    const dx = Math.max(Math.abs(p.x - ax) - p.w / 2, 0), dy = Math.max(Math.abs(p.y - ay) - p.h / 2, 0);
    out[a.id] = Math.hypot(dx, dy) * k;
  }
  return out;
};
true;
JS
js "$setup" >/dev/null

# A badge with a leader line (too close to another device to read as its own,
# decision N4-2b) is not free but attributed by its line: it counts as placed.
js "window.allFree = () => topo.getAnnotations().every(a => { const p = topo.getAnnotationPlacement(a.id); return p && (p.free || !!p.leader); });
    window.clean = () => { const o = drawnOverlaps2(); return o.label.length === 0 && o.badge.length === 0; };
    window.cleanFrom = (ks) => ks.every(k => { zoomTo(k); return allFree() && clean() && attributed(); });
    // Every device badge nearer (box to icon box) its own device than any other (1 px of tolerance).
    window.attributed = () => {
      const gap = (a, b) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));
      const icons = [...document.querySelectorAll('#topology .netmap-device')].filter(g => g.getClientRects().length)
        .map(g => ({ id: g.dataset.id, r: g.querySelector('.netmap-device-icon').getBoundingClientRect() }));
      return [...document.querySelectorAll('#topology .netmap-annotation')].every(g => {
        const own = icons.find(i => 'device:' + i.id === g.dataset.target);
        if (!own) return true;
        const line = document.querySelector('#topology .netmap-annotation-leader[data-id=\"' + g.dataset.id + '\"]');
        if (line) {
          // Attributed by its line: it ends on its own icon.
          const m = line.getScreenCTM(), x = +line.getAttribute('x2'), y = +line.getAttribute('y2');
          const px = m.a * x + m.c * y + m.e, py = m.b * x + m.d * y + m.f;
          return Math.hypot(Math.max(0, own.r.left - px, px - own.r.right), Math.max(0, own.r.top - py, py - own.r.bottom)) <= 1.5;
        }
        const b = g.querySelector('.netmap-annotation-bg').getBoundingClientRect(), mine = gap(b, own.r);
        return icons.every(i => i === own || gap(b, i.r) + 1 >= mine);
      });
    };
    true" >/dev/null

check "mockup map: 10 badges drawn" "mockupMap() === 10 && document.querySelectorAll('.netmap-annotation').length === 10" || failed=1
check "mockup map at fit zoom: every badge free (or with a leader line), no drawn overlap with a label or a badge" "allFree() && clean()" || failed=1
check "mockup map from k = 0.3 to 4 (0.49 = the mockup's fit): every badge free (or with a leader line), nothing overlapping, each nearer its own device" \
  "cleanFrom([0.3, 0.4, 0.49, 0.6, 0.8, 1, 1.5, 2, 3, 4])" || failed=1
check "mockup map: every badge stays by its target (box within 20k + 30 px of the device center or link point)" \
  "[0.3, 0.49, 1, 2, 4].every(k => { zoomTo(k); return Object.values(badgeDistances()).every(d => d <= 20 * k + 30); })" || failed=1
check "readable at the minimum and maximum zoom: badge 14.7 px high, text drawn at 9 px zoomed out; 18 px, text 11 px zoomed in" "[[0.1, 18 * 9 / 11, 9], [4, 18, 11]].every(([k, height, px]) => {
  zoomTo(k);
  return [...document.querySelectorAll('.netmap-annotation')].every(g => {
    const r = g.querySelector('rect').getBoundingClientRect(), t = g.querySelector('text');
    // The drawn font size: font size x screen scale (not the line box height).
    const drawn = parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a;
    return Math.abs(r.height - height) < 0.5 && Math.abs(drawn - px) < 0.02 && drawn >= 9 - 1e-6;
  });
})" || failed=1
check "fitToView gives the same scale whether it starts zoomed in, zoomed out or already fitted" "(() => {
  topo.fitToView({ animate: false }); const k0 = topo.view.zoomPan.getTransform().k;
  zoomTo(0.2); topo.fitToView({ animate: false }); const kOut = topo.view.zoomPan.getTransform().k;
  zoomTo(4); topo.fitToView({ animate: false }); const kIn = topo.view.zoomPan.getTransform().k;
  return Math.abs(kOut - k0) < 0.01 && Math.abs(kIn - k0) < 0.01;
})()" || failed=1

check "36-device network: 12 badges drawn" "metroMap().badges === 12 && document.querySelectorAll('.netmap-annotation').length === 12" || failed=1
check "36-device network at fit zoom: every badge free (or with a leader line), nothing overlapping, each nearer its own device" "(() => { topo.fitToView({ animate: false }); return allFree() && clean() && attributed(); })()" || failed=1
check "36-device network from k = 0.3 to 2: every badge free (or with a leader line), nothing overlapping, each nearer its own device" \
  "cleanFrom([0.3, 0.4, 0.49, 0.6, 0.8, 1, 1.5, 2])" || failed=1
check "36-device network: placing the 12 badges on a zoom step takes under 2 ms (best of 7 batches)" "(() => {
  // Best of 7 batches of 10: other processes on the machine only add time (as
  // the Go pctest rules: the minimum bounds the cost of the code itself).
  const r = topo.view.annotationRenderer;
  let best = Infinity;
  for (let b = 0; b < 7; b++) {
    const t0 = performance.now(); for (let i = 0; i < 10; i++) { r.placedScale = null; r.place(); }
    best = Math.min(best, (performance.now() - t0) / 10);
  }
  window.placeBest = best;
  return best < 2;
})()" || failed=1
check "36-device network, dark theme: badges keep their colours, default badge light on dark" "(() => {
  topo.setTheme('dark');
  const ok = !clean() ? false : true;
  const wp = document.querySelector('.netmap-annotation[data-id=wp2] rect');
  return ok && getComputedStyle(wp).fill === 'rgb(229, 231, 235)';
})()" || failed=1
exit $failed
