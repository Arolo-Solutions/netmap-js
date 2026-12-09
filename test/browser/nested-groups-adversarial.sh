#!/usr/bin/env bash
# Adversarial browser test of nested and overlapping groups on
# examples/nested-groups.html with another topology: three levels (world > domain >
# scope), a router in three groups of two domains, a device listed by a parent and by
# its child. Hulls enclose every level with the nest margin, labels do not overlap,
# real drags at each level move the right devices, nested collapse and expand, and
# the geometry survives a theme change and load(exportJSON()).
# Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example nested-groups.html

js "window.t = {
  hull(id) { return document.querySelector('path.netmap-group[data-id=\"' + id + '\"]'); },
  label(id) { return document.querySelector('.netmap-group-label[data-id=\"' + id + '\"]'); },
  pos(id) { return topo.exportJSON().devices.find(d => d.id === id).position; },
  near(a, b, eps) { return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps; },
  k() { return d3.zoomTransform(document.querySelector('#topology svg.netmap-topology')).k; },
  inHull(id, dev) { const p = this.pos(dev); const h = this.hull(id); return !!h && h.isPointInFill(new DOMPoint(p.x, p.y)); },
  // A screen point near graph point (gx, gy) where the topmost element is the hull of id.
  hullPoint(id, gx, gy) {
    for (let r = 0; r <= 60; r += 4) {
      for (let a = 0; a < 360; a += 30) {
        const s = topo.graphToScreen({ x: gx + r * Math.cos(a * Math.PI / 180), y: gy + r * Math.sin(a * Math.PI / 180) });
        const el = document.elementFromPoint(s.x, s.y);
        if (el && el.matches('path.netmap-group[data-id=\"' + id + '\"]')) return { x: Math.round(s.x), y: Math.round(s.y) };
      }
    }
    return null;
  },
  // Every sampled point of the child hull is inside the parent hull, at least m away from its edge.
  encloses(parent, child, m) {
    const P = this.hull(parent), C = this.hull(child);
    const n = 48, len = C.getTotalLength();
    for (let i = 0; i < n; i++) {
      const q = C.getPointAtLength(len * i / n);
      for (let a = 0; a < 360; a += 45) {
        const x = q.x + m * Math.cos(a * Math.PI / 180), y = q.y + m * Math.sin(a * Math.PI / 180);
        if (!P.isPointInFill(new DOMPoint(x, y))) return false;
      }
    }
    return true;
  },
  overlap(a, b) { return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; },
  labelRect(id) { return this.label(id).querySelector('text').getBoundingClientRect(); }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return p.x + ' ' + p.y; })()" | tr -d '"'; }
drag_from() {
  local x=$1 y=$2 dx=$3 dy=$4
  ab mouse move "$x" "$y" >/dev/null
  ab mouse down left >/dev/null
  for i in 1 2 3 4; do ab mouse move $((x + dx * i / 4)) $((y + dy * i / 4)) >/dev/null; done
  ab mouse up left >/dev/null
}

js "window.three = { links: [{ id: 'k1', source: { device: 'x' }, target: { device: 'a1' } }, { id: 'k2', source: { device: 'x' }, target: { device: 'b1' } }],
  devices: [['x', 300, 200], ['a1', 150, 300], ['a2', 250, 350], ['l1', 200, 100], ['l2', 400, 100], ['b1', 500, 300], ['b2', 550, 200], ['g', 100, 150], ['p', 300, 60]]
    .map(([id, x, y]) => ({ id, name: id.toUpperCase(), type: 'router', position: { x, y } })),
  groups: [
    { id: 'world', name: 'World', devices: ['g'] },
    { id: 'domA', name: 'Domain A', parent: 'world', devices: ['p'] },
    { id: 'areaA1', name: 'Area A1', parent: 'domA', devices: ['x', 'a1', 'a2'] },
    { id: 'l2A', name: 'L2 A', parent: 'domA', devices: ['x', 'l1', 'l2', 'p'] },
    { id: 'domB', name: 'Domain B', parent: 'world' },
    { id: 'area0B', name: 'Area 0 B', parent: 'domB', devices: ['x', 'b1', 'b2'] },
  ].map(g => ({ ...g, collapsible: true, highlighted: true })) };
  t.all = ['world', 'domA', 'areaA1', 'l2A', 'domB', 'area0B'];
  t.nest = [['world', 'domA'], ['world', 'domB'], ['domA', 'areaA1'], ['domA', 'l2A'], ['domB', 'area0B'], ['world', 'areaA1'], ['world', 'area0B']];
  t.geometry = () => t.nest.every(([p, c]) => t.encloses(p, c, 33)) && t.all.every(g => t.inHull(g, 'x'));
  t.labelsApart = () => { for (const a of t.all) for (const b of t.all) if (a < b && t.overlap(t.labelRect(a), t.labelRect(b))) return false; return true; };
  topo.load(three); topo.fitToView({ animate: false }); true" >/dev/null

check "every group of the three levels has a hull" "t.all.every(id => t.hull(id))"
check "every parent hull encloses its children and grandchildren with the nest margin" "t.nest.every(([p, c]) => t.encloses(p, c, 33))"
check "the router of three groups is inside all six hulls" "t.all.every(g => t.inHull(g, 'x'))"
check "no two labels overlap" "t.labelsApart()"
check "each label is above or below its own hull, not on a device" "t.all.every(id => { const r = t.labelRect(id); return [...document.querySelectorAll('.netmap-device')].every(d => !t.overlap(r, d.getBoundingClientRect())); })"
check "only the world can collapse" "topo.canCollapseGroup('world') && t.all.slice(1).every(id => !topo.canCollapseGroup(id))"

# Real drags: L2 A moves its own routers and P (also listed by its parent), not X.
js "groupLog.splice(0); t.k0 = t.k(); t.before = Object.fromEntries(three.devices.map(d => [d.id, t.pos(d.id)])); true" >/dev/null
check "a point on the L2 A hull was found" "t.hullPoint('l2A', 300, 60) !== null"
read -r x y <<<"$(xy "t.hullPoint('l2A', 300, 60)")"
drag_from "$x" "$y" 0 -40
check "dragging L2 A moves L1, L2 and P" "['l1', 'l2', 'p'].every(id => t.near(t.pos(id), { x: t.before[id].x, y: t.before[id].y - 40 / t.k0 }, 1))"
check "dragging L2 A leaves X and the other devices" "['x', 'a1', 'a2', 'b1', 'b2', 'g'].every(id => t.near(t.pos(id), t.before[id], 0.01))"
check "the geometry holds after the drag" "t.geometry() && t.labelsApart()"

# Domain B moves B1 and B2, not the shared X.
js "t.before = Object.fromEntries(three.devices.map(d => [d.id, t.pos(d.id)])); true" >/dev/null
check "a point on the Domain B hull, outside Area 0 B, was found" "t.hullPoint('domB', 640, 250) !== null"
read -r x y <<<"$(xy "t.hullPoint('domB', 640, 250)")"
drag_from "$x" "$y" 40 0
check "dragging Domain B moves B1 and B2 only" "['b1', 'b2'].every(id => t.near(t.pos(id), { x: t.before[id].x + 40 / t.k0, y: t.before[id].y }, 1)) && ['x', 'a1', 'l1', 'p', 'g'].every(id => t.near(t.pos(id), t.before[id], 0.01))"

# The world moves everything.
js "t.before = Object.fromEntries(three.devices.map(d => [d.id, t.pos(d.id)])); true" >/dev/null
check "a point on the World hull, outside the domains, was found" "t.hullPoint('world', 40, 150) !== null"
read -r x y <<<"$(xy "t.hullPoint('world', 40, 150)")"
drag_from "$x" "$y" 0 40
check "dragging the World moves every device" "three.devices.every(d => t.near(t.pos(d.id), { x: t.before[d.id].x, y: t.before[d.id].y + 40 / t.k0 }, 1))"

# Nested collapse of three levels into one icon, and back.
js "groupLog.splice(0); topo.collapseGroup('areaA1'); topo.collapseGroup('domB'); topo.collapseGroup('world'); true" >/dev/null
check "only the world collapsed, one icon, no hull, no device" "topo.isGroupCollapsed('world') && !topo.isGroupCollapsed('areaA1') && !topo.isGroupCollapsed('domB') && document.querySelectorAll('.netmap-group-icon').length === 1 && !document.querySelector('path.netmap-group') && !document.querySelector('.netmap-device')"
check "the links inside the world are gone" "!document.querySelector('.netmap-link')"
js "topo.expandGroup('world'); true" >/dev/null
check "expanding the world brings back every hull and the geometry" "t.all.every(id => t.hull(id)) && !document.querySelector('.netmap-group-icon') && t.geometry() && t.labelsApart()"

# Theme change and load(exportJSON()) redraw the same geometry.
js "topo.setTheme('dark'); true" >/dev/null
check "dark theme: same hulls and geometry" "t.all.every(id => t.hull(id)) && t.geometry() && t.labelsApart()"
js "t.exported = topo.exportJSON(); topo.load(t.exported); true" >/dev/null
check "export has no derived group fields" "t.exported.groups.every(g => !Object.keys(g).some(k => k.startsWith('_') || k === 'resolvedDevices'))"
check "load(exportJSON()) redraws the same geometry" "t.all.every(id => t.hull(id)) && t.geometry() && t.labelsApart() && JSON.stringify(topo.getGroupsForDevice('x')) === JSON.stringify(t.all)"
check "load() with a parent cycle throws and keeps the map" "(() => { try { topo.load({ devices: [], links: [], groups: [{ id: 'q', parent: 'r' }, { id: 'r', parent: 'q' }] }); return false; } catch (e) { return /cycle/.test(e.message) && t.all.every(id => t.hull(id)); } })()"
