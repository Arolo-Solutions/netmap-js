#!/usr/bin/env bash
# Verifier's edge cases for P8b in a real browser (examples/path-style.html): path colors
# other than hex (rgb with or without spaces, hsl with alpha, color-mix, named, currentColor,
# hex of either case) each get one arrow marker whose id is a valid CSS selector and whose fill
# is that color; marker ids stay unique in the document; load() with a color CSS rejects throws
# and keeps the map as it was; NetMap.setMetricBox works on a loaded map and before load().
# Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example path-style.html
ab wait 900 >/dev/null

js "window.t = {
  el(id) { return [...document.querySelectorAll('.netmap-path')].find(e => e.__data__.id === id); },
  markerEl(id) { const m = this.el(id).getAttribute('marker-end'); return m && document.getElementById(m.slice(5, -1)); },
  fill(id) { return getComputedStyle(this.markerEl(id).querySelector('path')).fill; },
  stroke(id) { return getComputedStyle(this.el(id)).stroke; }
}; true" >/dev/null

# Each color: the path stroke and the arrow fill compute to the same value as a probe element.
js "window.colorCase = (color) => {
  topo.updatePath('s2', { color });
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  probe.style.fill = color; document.querySelector('#topology svg').appendChild(probe);
  const want = getComputedStyle(probe).fill; probe.remove();
  const m = t.markerEl('s2');
  return !!m && document.querySelector('#' + m.id) === m && /^[A-Za-z][A-Za-z0-9_-]*$/.test(m.id)
    && t.fill('s2') === want && t.stroke('s2') === want;
}; true" >/dev/null

for c in 'rgb(230,126,34)' 'rgb(230, 126, 34)' 'hsl(200 50% 40% / 0.5)' 'color-mix(in srgb, red 40%, blue)' 'steelblue' 'currentColor' '#ABC' '#abc' '#11223344'; do
  check "color $c: path and arrow drawn in it, marker id a valid selector" "colorCase('$c')"
done

check "every arrow marker id in the document is unique" \
  "(() => { const ids = [...document.querySelectorAll('marker')].map(m => m.id); return ids.length > 0 && new Set(ids).size === ids.length; })()"
check "rgb with and without spaces: two distinct markers, both present" \
  "(() => { const ids = [...document.querySelectorAll('marker')].map(m => m.id); return ids.filter(i => i.startsWith('netmap-path-arrow-c-rgb')).length === 2; })()"
check "#ABC and #abc: two markers, both drawn in the same colour" \
  "!!document.getElementById('netmap-path-arrow-ABC') && !!document.getElementById('netmap-path-arrow-abc')"

# A color CSS rejects: updatePath and load() both throw, nothing changes.
js "topo.updatePath('s2', { color: 'rgb(1, 2, 3)' }); true" >/dev/null
for bad in 'notacolor' 'rgb(1, 2)' '#ggg' 'url(#x)'; do
  check "updatePath color '$bad' throws, the path keeps rgb(1, 2, 3)" \
    "(() => { try { topo.updatePath('s2', { color: '$bad' }); return false; } catch (e) { return /color must be a CSS color string/.test(e.message) && t.stroke('s2') === 'rgb(1, 2, 3)' && topo.model.getPath('s2').color === 'rgb(1, 2, 3)'; } })()"
done
check "load() with a path of color 'notacolor' throws and keeps the drawn paths" \
  "(() => { const n = document.querySelectorAll('.netmap-path').length;
    const data = { devices: [{ id: 'a', name: 'a', type: 'router', x: 0, y: 0 }, { id: 'b', name: 'b', type: 'router', x: 100, y: 0 }], links: [{ id: 'l', status: 'up', source: { device: 'a', interface: 'e1' }, target: { device: 'b', interface: 'e1' } }], paths: [{ id: 'p', links: ['l'], color: 'notacolor' }] };
    try { topo.load(data); return false; } catch (e) { return e.message.split('\n').slice(1).join('|') === 'paths[0]: color must be a CSS color string' && document.querySelectorAll('.netmap-path').length === n; } })()"

# setMetricBox on the loaded map (it threw a TypeError before P8b), then before load().
check "setMetricBox(true) on a loaded map returns the map" "topo.setMetricBox(true) === topo"
check "setMetricBox(false) returns the map" "topo.setMetricBox(false) === topo"
check "setMetricBox(true) before load(): the boxes are drawn after load" "(() => {
  const div = document.createElement('div'); div.id = 'p8b-box'; div.style.cssText = 'width:600px;height:400px;position:fixed;left:0;top:0';
  document.body.appendChild(div);
  const m = new NetMap({ container: '#p8b-box', layout: 'manual', defaultMetric: 'te', metrics: { te: { label: 'TE' } } });
  m.setMetricBox(true);
  m.load({ devices: [{ id: 'a', name: 'a', type: 'router', x: 50, y: 50 }, { id: 'b', name: 'b', type: 'router', x: 400, y: 300 }],
    links: [{ id: 'l', status: 'up', source: { device: 'a', interface: 'e1', metrics: { te: 10 } }, target: { device: 'b', interface: 'e1', metrics: { te: 10 } } }] });
  window.p8bMap = m;
  return new Promise(r => setTimeout(() => r(div.querySelectorAll('.netmap-link-metric-bg-visible').length === 1), 200));
})()"
