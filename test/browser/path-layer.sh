#!/usr/bin/env bash
# Browser test of the path layer (examples/path-style.html): the paths are drawn under the
# devices, so a real click on a transit router of a path is a device:click (never a
# path:click), while a click on the path between two routers stays a path:click; and
# metricLabel: false draws no metric label on its link. Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example path-style.html
ab wait 900 >/dev/null

js "window.clicks = [];
topo.on('device:click', e => clicks.push('device ' + e.device.id));
topo.on('path:click', e => clicks.push('path ' + e.path.id));
window.t = {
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

check "the paths layer is under the devices layer" \
  "(() => { const kids = [...document.querySelector('.netmap-content').children].map(e => e.getAttribute('class')); return kids.indexOf('netmap-paths') >= 0 && kids.indexOf('netmap-paths') < kids.indexOf('netmap-devices'); })()"

# P4 is a transit router of S2 (l5 then l6): its icon is on top of the path.
read -r x y <<<"$(js "t.center('p4')" | tr -d '"')"
check "the element under the P4 icon is the device, not the path" \
  "!document.elementFromPoint($x, $y).closest('.netmap-paths') && !!document.elementFromPoint($x, $y).closest('.netmap-device')"
click_at "$x" "$y"
check "a click on P4 is a device:click only" "clicks.join() === 'device p4'"

js "clicks.splice(0); true" >/dev/null
read -r x y <<<"$(js "t.along('s2', 0.25)" | tr -d '"')"
click_at "$x" "$y"
check "a click on the path between routers is a path:click" "clicks.join() === 'path s2'"

# metricLabel: false on one link of a reload with metrics.
js "const m = { igp: 10 };
const d = {
  devices: [...topo.model.devices.values()].map(x => ({ id: x.id, name: x.name, type: x.type, position: { x: x.x, y: x.y } })),
  links: ['l5', 'l6'].map(id => {
    const l = topo.model.links.get(id);
    const out = { id, source: { device: l.source.device, metrics: m }, target: { device: l.target.device, metrics: m }, status: 'up' };
    if (id === 'l5') out.metricLabel = false;
    return out;
  })
};
topo.load(d); topo.setActiveMetric('igp'); true" >/dev/null
ab wait 300 >/dev/null
check "metricLabel: false draws no label, the other link has its label" \
  "!document.querySelector('.netmap-link-metrics[data-link=\"l5\"]') && !!document.querySelector('.netmap-link-metrics[data-link=\"l6\"]')"
