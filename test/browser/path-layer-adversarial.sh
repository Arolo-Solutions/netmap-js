#!/usr/bin/env bash
# Adversarial browser test of the path layer (examples/path-style.html): the paths stay
# under the devices after a reload, a theme change, a path update and while a path is
# hovered (a click on a transit router stays a device:click, a click on the path between
# routers a path:click); the annotations stay on top of the paths and the devices; and
# metricLabel follows each reload (false hides the label, then dropping it shows it again,
# through a change of the active metric too). Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example path-style.html
ab wait 900 >/dev/null

js "window.clicks = [];
topo.on('device:click', e => clicks.push('device ' + e.device.id));
topo.on('path:click', e => clicks.push('path ' + e.path.id));
window.t = {
  layers() { return [...document.querySelector('.netmap-content').children].map(e => e.getAttribute('class')); },
  under() { const k = this.layers(); return k.indexOf('netmap-paths') >= 0 && k.indexOf('netmap-paths') < k.indexOf('netmap-devices'); },
  center(id) {
    const g = [...document.querySelectorAll('.netmap-device')].find(e => e.__data__.id === id);
    const r = (g.querySelector('.netmap-device-icon') || g).getBoundingClientRect();
    return Math.round(r.x + r.width / 2) + ' ' + Math.round(r.y + r.height / 2);
  },
  along(id, f) {
    const p = [...document.querySelectorAll('.netmap-path')].find(e => e.__data__.id === id);
    const q = p.getPointAtLength(p.getTotalLength() * f).matrixTransform(p.getScreenCTM());
    return Math.round(q.x) + ' ' + Math.round(q.y);
  }
}; true" >/dev/null

check "one paths layer, under the devices, at start" "t.under() && t.layers().filter(c => c === 'netmap-paths').length === 1"

# The midpoint of S2 (l5 then l6) is P4: the midpoint the older tests clicked is a device now.
read -r x y <<<"$(js "t.along('s2', 0.5)" | tr -d '"')"
check "the midpoint of S2 is on the P4 icon" "!!document.elementFromPoint($x, $y).closest('.netmap-device') && document.elementFromPoint($x, $y).closest('.netmap-device').__data__.id === 'p4'"

# Reload with the same data, a theme change, a path update.
js "topo.load(JSON.parse(JSON.stringify({ devices: [...topo.model.devices.values()].map(d => ({ id: d.id, name: d.name, type: d.type, position: { x: d.x, y: d.y } })), links: [...topo.model.links.values()].map(l => ({ id: l.id, source: { device: l.source.device }, target: { device: l.target.device }, status: 'up' })), paths: [{ id: 's2', name: 'S2', links: ['l5', 'l6'], color: '#e67e22' }] }))); true" >/dev/null
ab wait 300 >/dev/null
check "after a reload, one paths layer under the devices" "t.under() && t.layers().filter(c => c === 'netmap-paths').length === 1 && document.querySelectorAll('.netmap-path').length === 1"
js "document.getElementById('btn-theme').click(); topo.updatePath('s2', { width: 8 }); true" >/dev/null
ab wait 300 >/dev/null
check "after a theme change and a path update, the paths are still under the devices" "t.under()"

# Hovered (wider) path: P4 still takes the click.
js "topo.hoverPath('s2'); true" >/dev/null
read -r x y <<<"$(js "t.center('p4')" | tr -d '"')"
click_at "$x" "$y"
check "a click on P4 under a hovered, 8px path is a device:click only" "clicks.join() === 'device p4'"
js "topo.clearHoverPath(); clicks.splice(0); true" >/dev/null
read -r x y <<<"$(js "t.along('s2', 0.25)" | tr -d '"')"
click_at "$x" "$y"
check "a click on the path between P3 and P4 is a path:click" "clicks.join() === 'path s2'"

# Annotations stay on top of the paths and the devices.
js "topo.setAnnotations([{ id: 'a1', on: { device: 'p4' }, text: 'S2' }]); true" >/dev/null
ab wait 200 >/dev/null
check "the annotations layer is above the paths and the devices" \
  "(() => { const k = t.layers(); const a = k.findIndex(c => (c || '').includes('netmap-annotations')); return a > k.indexOf('netmap-devices') && a > k.indexOf('netmap-paths'); })()"

# metricLabel: false, then dropped, through a change of the active metric.
js "window.reloadWith = function(hide) {
  const m = { igp: 10, te: 20 };
  topo.load({
    devices: [...topo.model.devices.values()].map(x => ({ id: x.id, name: x.name, type: x.type, position: { x: x.x, y: x.y } })),
    links: ['l5', 'l6'].map(id => {
      const l = topo.model.links.get(id);
      const out = { id, source: { device: l.source.device, metrics: m }, target: { device: l.target.device, metrics: m }, status: 'up' };
      if (hide && id === 'l5') out.metricLabel = false;
      return out;
    })
  });
  topo.setActiveMetric('igp');
}; reloadWith(true); true" >/dev/null
ab wait 300 >/dev/null
check "metricLabel: false hides the label of l5 only" "!document.querySelector('.netmap-link-metrics[data-link=\"l5\"]') && !!document.querySelector('.netmap-link-metrics[data-link=\"l6\"]')"
js "topo.setActiveMetric('te'); true" >/dev/null
ab wait 300 >/dev/null
check "another active metric keeps l5 without a label" "!document.querySelector('.netmap-link-metrics[data-link=\"l5\"]') && !!document.querySelector('.netmap-link-metrics[data-link=\"l6\"]')"
js "reloadWith(false); true" >/dev/null
ab wait 300 >/dev/null
check "a reload without metricLabel shows the label of l5 again" "!!document.querySelector('.netmap-link-metrics[data-link=\"l5\"]') && !!document.querySelector('.netmap-link-metrics[data-link=\"l6\"]')"
check "the paths layer is still under the devices" "t.under()"
