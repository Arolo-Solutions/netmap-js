#!/usr/bin/env bash
# Verifier browser test for N1 / N8 on examples/path-highlights.html and hover-path.html:
# three highlights stacked on shared links and removed out of order, a re-render, load()
# with a path's links changed, a removed device, the dark theme, and the external hover
# kept when the pointer leaves another path.
# Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example path-highlights.html
ab wait 900 >/dev/null

js "window.t = {
  link(id) { return document.querySelector('.netmap-link[data-id=\"' + id + '\"]'); },
  stroke(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-source')).stroke; },
  strokeT(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-target')).stroke; },
  width(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-source')).strokeWidth; },
  links() { return [...document.querySelectorAll('.netmap-link-highlighted')].map(e => e.dataset.id).sort().join(','); },
  devs() { return [...document.querySelectorAll('.netmap-device-highlighted')].map(e => e.dataset.id).sort().join(','); }
}; window.plain = t.stroke('l56'); true" >/dev/null

GREEN='rgb(47, 158, 68)'
PURPLE='rgb(156, 54, 181)'
PINK='rgb(194, 37, 92)'

# s2b (l24, l45) green, tail (l45, l56) pink, s3 (l56) purple: l45 pink, l56 purple.
js "topo.highlightPaths([{ id: 's2b', color: '#2f9e44' }, { id: 'tail', color: '#c2255c' }, { id: 's3', color: '#9c36b5' }]); true" >/dev/null
check "stack: l45 takes tail, l56 takes s3" "t.stroke('l45') === '$PINK' && t.strokeT('l45') === '$PINK' && t.stroke('l56') === '$PURPLE'"
js "topo.unhighlightPath('tail'); true" >/dev/null
check "middle removed: l45 back to s2b, l56 still s3" "t.stroke('l45') === '$GREEN' && t.stroke('l56') === '$PURPLE' && t.devs() === 'r2,r4,r5,r6'"
js "topo.unhighlightPath('s3'); true" >/dev/null
check "top removed: l56 back to its own stroke and width" "t.stroke('l56') === plain && t.width('l56') === '2px' && t.links() === 'l24,l45'"
js "topo.highlightPaths([{ id: 'tail', color: '#c2255c' }]); topo.updateDevice('r5', { name: 'R5b' }); true" >/dev/null
check "a re-render keeps the stack" "t.stroke('l45') === '$PINK' && t.stroke('l24') === '$GREEN' && t.stroke('l56') === '$PINK'"

# Dark theme: highlight colors kept, the plain links follow the theme.
js "topo.setTheme('dark'); true" >/dev/null
ab wait 200 >/dev/null
check "dark theme keeps the highlight colors" "t.stroke('l45') === '$PINK' && t.stroke('l24') === '$GREEN' && t.width('l45') === '4px'"
check "dark theme: a plain link is not the highlight color" "t.stroke('l12') !== '$PINK' && t.stroke('l12') !== '$GREEN' && t.width('l12') === '2px'"
js "topo.setTheme('light'); true" >/dev/null

# load(): s2b now goes through l12; tail is gone.
js "topo.load({
  devices: [...topo.model.devices.values()].map(d => ({ id: d.id, name: d.name, type: d.type, status: d.status, position: { x: d.x, y: d.y } })),
  links: [...topo.model.links.values()].map(l => ({ id: l.id, source: { device: l.source.device, interface: l.source.interface }, target: { device: l.target.device, interface: l.target.interface }, status: l.status })),
  paths: [{ id: 's2b', links: ['l12'], hidden: true }]
}); true" >/dev/null
check "after load(): the path follows its new links, the gone path leaves" "topo.getPathHighlights().map(h => h.id).join() === 's2b' && t.links() === 'l12' && t.stroke('l12') === '$GREEN' && t.devs() === 'r1,r2'"

# A removed device leaves the highlight on the DOM too.
js "topo.removeDevice('r1'); true" >/dev/null
check "removed device: no highlighted link or device left" "t.links() === '' && t.devs() === ''"

# Pointer hover and external hover: the pointer leaving another path keeps hoverPath's.
open_example hover-path.html
ab wait 900 >/dev/null
js "window.h = {
  path(id) { return [...document.querySelectorAll('.netmap-path')].find(e => d3.select(e).datum().id === id); },
  hovered() { return [...document.querySelectorAll('.netmap-path-hovered')].map(e => d3.select(e).datum().id).sort().join(','); },
  mid(id) { const p = this.path(id); const q = p.getPointAtLength(p.getTotalLength() / 4).matrixTransform(p.getScreenCTM()); return Math.round(q.x) + ' ' + Math.round(q.y); }
}; topo.events.handlers.delete('path:hover'); topo.events.handlers.delete('path:hoverout'); true" >/dev/null
js "topo.hoverPath('s3'); true" >/dev/null
read -r x y <<<"$(js "h.mid('s1')" | tr -d '"')"
ab mouse move "$x" "$y" >/dev/null
check "pointer on S1 adds to the external hover" "h.hovered().split(',').includes('s1') && h.hovered().split(',').includes('s3')"
ab mouse move 5 5 >/dev/null
check "pointer leaving S1 keeps the external hover of S3" "h.hovered().split(',').includes('s3') && !h.hovered().split(',').includes('s1')"
js "topo.load({ devices: [...topo.model.devices.values()].map(d => ({ id: d.id, name: d.name, type: d.type, position: { x: d.x, y: d.y } })), links: [...topo.model.links.values()].map(l => ({ id: l.id, source: { device: l.source.device, interface: l.source.interface }, target: { device: l.target.device, interface: l.target.interface } })), paths: [...topo.model.paths.values()].filter(p => p.id !== 's3').map(p => ({ id: p.id, links: p.links, color: p.color })) }); true" >/dev/null
check "load() without S3 drops its hover" "h.hovered() === '' && topo.getHoveredPaths().length === 0"
