#!/usr/bin/env bash
# Adversarial browser test of the link kinds, second pass: the double stroke masks (cover the
# whole drawn line, follow a device move and a wide parallel bundle, unique ids, removed with
# their link and on load()), state and arrow colors of a kind link, an explicit legend position
# that setControlsPosition never moves, and a default legend clear of the control bar in every
# corner. Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example link-kinds.html

js "window.v = {
  map(options, links, n = 2) {
    const box = document.createElement('div');
    box.style.cssText = 'position:relative;width:400px;height:300px';
    document.body.appendChild(box);
    const devices = Array.from({ length: n }, (_, i) => ({ id: 'd' + i, name: 'd' + i, type: 'router', position: { x: i * 200, y: (i % 2) * 40 } }));
    const m = new NetMap({ container: box, layout: 'manual', ...options });
    m.load({ devices, links: links || [{ id: 'l', kind: 'inter-as', source: { device: 'd0' }, target: { device: 'd1' } }] });
    return { box, m, legend: box.querySelector('.netmap-legend'), controls: () => box.querySelector('.netmap-controls') };
  },
  overlap(a, b) {
    const r = a.getBoundingClientRect(), s = b.getBoundingClientRect();
    return !(r.right <= s.left || s.right <= r.left || r.bottom <= s.top || s.bottom <= r.top);
  },
  // Every masked line of the map lies in its mask rect, with room for the widest stroke and the shadow.
  covered(box) {
    return [...box.querySelectorAll('.netmap-link[data-kind]')].every(g => {
      const mask = g.querySelector('mask');
      const r = { x: +mask.getAttribute('x'), y: +mask.getAttribute('y'), w: +mask.getAttribute('width'), h: +mask.getAttribute('height') };
      return [...g.querySelectorAll('.netmap-link-line')].every(line => {
        if (line.getAttribute('mask') !== 'url(#' + mask.id + ')') return false;
        const b = line.getBBox(); const pad = 3.5 + 6;
        return b.x - pad >= r.x && b.y - pad >= r.y && b.x + b.width + pad <= r.x + r.w && b.y + b.height + pad <= r.y + r.h;
      });
    });
  },
  move(m, id, dx, dy) {
    const d = m.model.devices.get(id); d.x += dx; d.y += dy; d.fx = d.x; d.fy = d.y;
    m.events.emit('device:drag', { device: d, event: {} });
  }
}; true" >/dev/null

# A bundle of 12 parallel inter-as links (the outer ones bent most): every mask covers its line.
check "12 parallel inter-as links: each line inside its own mask" "(() => {
  const links = Array.from({ length: 12 }, (_, i) => ({ id: 'b' + i, kind: 'inter-as', source: { device: 'd0' }, target: { device: 'd1' } }));
  const { box, m } = v.map({}, links); const ok = v.covered(box); m.destroy(); box.remove(); return ok; })()"

# The masks follow a device move (the drag re-render), short and very long links included.
check "masks follow a device moved far away, then back next to the other end" "(() => {
  const links = [0, 1, 2].map(i => ({ id: 'm' + i, kind: 'inter-as', source: { device: 'd0' }, target: { device: 'd1' } }));
  const { box, m } = v.map({}, links);
  v.move(m, 'd1', 3000, -2000); const far = v.covered(box);
  v.move(m, 'd1', -3190, 1960); const near = v.covered(box);
  m.destroy(); box.remove(); return far && near; })()"

# Mask ids are unique in the document, also across two maps, and go with their link.
check "mask ids unique across maps, removed with the link and on load()" "(() => {
  const a = v.map({}), b = v.map({});
  const ids = [...document.querySelectorAll('mask')].map(e => e.id);
  const unique = ids.length === new Set(ids).size;
  const id = a.box.querySelector('mask').id;
  a.m.removeLink('l'); const gone = !document.getElementById(id);
  b.m.load({ devices: [{ id: 'x', name: 'x', type: 'router', position: { x: 0, y: 0 } }], links: [] });
  const none = b.box.querySelectorAll('mask, .netmap-link').length === 0;
  a.m.destroy(); b.m.destroy(); a.box.remove(); b.box.remove(); return unique && gone && none; })()"

# A kind link with a state keeps its mask and takes the state color; a directional one has a kind-colored arrow.
check "pruned inter-as link: grey dashed lines, still masked" "(() => {
  const { box, m } = v.map({}, [{ id: 'l', kind: 'inter-as', state: 'pruned', source: { device: 'd0' }, target: { device: 'd1' } }]);
  const line = box.querySelector('.netmap-link-line-source'); const cs = getComputedStyle(line);
  const ok = cs.stroke === 'rgb(148, 163, 184)' && cs.strokeDasharray !== 'none' && line.getAttribute('mask');
  m.destroy(); box.remove(); return ok; })()"
check "directional inter-as link: arrow in the kind color" "(() => {
  const { box, m } = v.map({}, [{ id: 'l', kind: 'inter-as', directional: true, source: { device: 'd0' }, target: { device: 'd1' } }]);
  const ok = getComputedStyle(box.querySelector('.netmap-link-arrow')).fill === 'rgb(161, 98, 7)';
  m.destroy(); box.remove(); return ok; })()"

# Explicit legend position: setControlsPosition never moves it.
check "explicit legend position stays put whatever the control bar does" "['top-left', 'top-right', 'bottom-left', 'bottom-right'].every(pos => {
  const { box, m, legend } = v.map({ legend: { position: pos } });
  const ok = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].every(c => { m.setControlsPosition(c); return legend.dataset.position === pos; });
  m.destroy(); box.remove(); return ok; })"

# Default legend: never over the control bar, at construction or after setControlsPosition, in every corner.
check "default legend clear of the control bar in the four corners" "['top-left', 'top-right', 'bottom-left', 'bottom-right'].every(start => {
  const { box, m, legend, controls } = v.map({ controlsPosition: start });
  let ok = !v.overlap(legend, controls());
  for (const c of ['bottom-left', 'top-right', 'bottom-right', 'top-left', 'bottom-left']) { m.setControlsPosition(c); ok = ok && !v.overlap(legend, controls()); }
  m.destroy(); box.remove(); return ok; })"
