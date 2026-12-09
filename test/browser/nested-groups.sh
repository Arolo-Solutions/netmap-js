#!/usr/bin/env bash
# Browser test of examples/nested-groups.html: devices in several groups (L1/L2
# routers, border node) are inside every hull; parent hulls enclose their children's
# with a margin; group labels do not overlap; dragging an area leaves the shared
# L1/L2 router, dragging a domain moves its areas but not the border node; collapse
# is refused for overlapping groups; collapsing the DC domain folds its child groups
# into one icon, expanding restores them; the collapsed icon drags every DC device.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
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

# N5: a device in several groups is inside each hull.
check "every highlighted group has a hull" "['isis','l2','area1','area2','ospf','ospf-a0','ospf-a1','dc','spine','leaf'].every(id => t.hull(id))"
check "ABR-1 (L1/L2) is inside Level 2, Area 49.0001 and the ISIS domain" "t.inHull('l2', 'abr1') && t.inHull('area1', 'abr1') && t.inHull('isis', 'abr1')"
check "BN-1 (border node) is inside the hulls of both domains" "t.inHull('l2', 'bn1') && t.inHull('isis', 'bn1') && t.inHull('ospf-a0', 'bn1') && t.inHull('ospf', 'bn1')"
check "PE-1 is not inside Level 2" "!t.inHull('l2', 'pe1')"
check "getGroupsForDevice lists every level" "JSON.stringify(topo.getGroupsForDevice('abr1')) === JSON.stringify(['isis','l2','area1']) && JSON.stringify(topo.getGroupsForDevice('abr1', { direct: true })) === JSON.stringify(['l2','area1'])"

# N9: parent hulls enclose child hulls with a margin, parents drawn first.
check "the ISIS hull encloses Level 2 and both areas with a 30 margin" "['l2','area1','area2'].every(c => t.encloses('isis', c, 30))"
check "the OSPF and DC hulls enclose their children" "['ospf-a0','ospf-a1'].every(c => t.encloses('ospf', c, 30)) && ['spine','leaf'].every(c => t.encloses('dc', c, 30))"
check "a child hull is drawn after (above) its parent" "t.hull('isis').compareDocumentPosition(t.hull('area1')) & Node.DOCUMENT_POSITION_FOLLOWING"
check "no two group labels overlap" "(() => { const ids = ['isis','l2','area1','area2','ospf','ospf-a0','ospf-a1','dc','spine','leaf']; for (const a of ids) for (const b of ids) if (a < b && t.overlap(t.labelRect(a), t.labelRect(b))) return false; return true; })()"
check "the parent label is above the child label" "t.labelRect('isis').bottom <= t.labelRect('l2').top"

# N5 drag: an area moves its L1 routers, not the shared L1/L2 router.
js "groupLog.splice(0); t.k0 = t.k(); t.before = ['abr1','pe1','pe2','p1'].map(id => t.pos(id)); true" >/dev/null
check "a point on the Area 49.0001 hull was found" "t.hullPoint('area1', -60, 330) !== null"
read -r x y <<<"$(xy "t.hullPoint('area1', -60, 330)")"
drag_from "$x" "$y" 0 60
check "dragging Area 49.0001 moves PE-1 and PE-2" "t.near(t.pos('pe1'), { x: t.before[1].x, y: t.before[1].y + 60 / t.k0 }, 1) && t.near(t.pos('pe2'), { x: t.before[2].x, y: t.before[2].y + 60 / t.k0 }, 1)"
check "dragging Area 49.0001 leaves ABR-1 (also in Level 2) and P-1" "t.near(t.pos('abr1'), t.before[0], 0.01) && t.near(t.pos('p1'), t.before[3], 0.01)"
check "group:dragend for area1" "groupLog.some(e => e.type === 'group:dragend' && e.id === 'area1')"
check "ABR-1 is still inside the moved Area 49.0001 hull" "t.inHull('area1', 'abr1') && t.inHull('area1', 'pe1')"

# N9 + N5 drag: a domain moves its children, not the border node of two domains.
js "t.ids = ['p1','p2','abr1','abr2','pe1','pe2','pe3','pe4','bn1','ar1','acc1']; t.before = Object.fromEntries(t.ids.map(id => [id, t.pos(id)])); true" >/dev/null
check "a point on the ISIS domain hull, outside its children, was found" "t.hullPoint('isis', 240, 330) !== null"
read -r x y <<<"$(xy "t.hullPoint('isis', 240, 330)")"
drag_from "$x" "$y" 40 0
check "dragging the ISIS domain moves every device of its areas and of Level 2" "['p1','p2','abr1','abr2','pe1','pe2','pe3','pe4'].every(id => t.near(t.pos(id), { x: t.before[id].x + 40 / t.k0, y: t.before[id].y }, 1))"
check "dragging the ISIS domain leaves the border node and the OSPF devices" "['bn1','ar1','acc1'].every(id => t.near(t.pos(id), t.before[id], 0.01))"
check "the hulls still enclose their children after the drag" "['l2','area1','area2'].every(c => t.encloses('isis', c, 30)) && t.inHull('isis', 'bn1')"

# Collapse: refused for overlapping groups, no toggle drawn on them.
check "canCollapseGroup: false for overlapping groups, true for the DC domain and its children" "['isis','l2','area1','ospf','ospf-a0'].every(id => !topo.canCollapseGroup(id)) && ['dc','spine','leaf'].every(id => topo.canCollapseGroup(id))"
js "groupLog.splice(0); topo.collapseGroup('isis'); topo.collapseGroup('area1'); true" >/dev/null
check "collapseGroup on an overlapping group changes nothing and emits nothing" "!topo.isGroupCollapsed('isis') && !topo.isGroupCollapsed('area1') && groupLog.length === 0 && t.hull('isis') && t.hull('area1')"
check "no collapse toggle on overlapping groups, one on the DC domain" "t.label('area1').querySelector('.netmap-group-toggle').style.display === 'none' && t.label('isis').querySelector('.netmap-group-toggle').style.display === 'none' && t.label('dc').querySelector('.netmap-group-toggle').style.display !== 'none'"

# Collapse the DC domain with a real click on its toggle: its children fold into one icon.
read -r x y <<<"$(xy "(() => { const r = t.label('dc').querySelector('.netmap-group-toggle circle').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()")"
click_at "$x" "$y"
check "clicking the DC toggle collapses it" "topo.isGroupCollapsed('dc') && groupLog.some(e => e.type === 'group:collapse' && e.id === 'dc')"
check "one icon for the DC domain, none for its children" "document.querySelectorAll('.netmap-group-icon').length === 1 && document.querySelector('.netmap-group-icon').dataset.id === 'dc'"
check "the DC children hulls and labels are gone" "!t.hull('dc') && !t.hull('spine') && !t.hull('leaf') && !t.label('spine') && !t.label('leaf')"
check "the DC devices are hidden" "['sp1','sp2','lf1','lf2','lf3'].every(id => !document.querySelector('.netmap-device[data-id=\"' + id + '\"]'))"
check "the inter-AS link ends on the icon, the internal links are gone" "document.querySelector('.netmap-link[data-id=\"l14\"]') && !document.querySelector('.netmap-link[data-id=\"l15\"]')"
check "children keep their own state" "!topo.isGroupCollapsed('spine') && !topo.isGroupCollapsed('leaf')"

# The collapsed icon drags every DC device.
js "t.dc = ['sp1','sp2','lf1','lf2','lf3'].map(id => t.pos(id)); true" >/dev/null
read -r x y <<<"$(xy "(() => { const r = document.querySelector('.netmap-group-icon circle').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()")"
drag_from "$x" "$y" 0 40
check "dragging the collapsed DC icon moves every DC device" "['sp1','sp2','lf1','lf2','lf3'].every((id, i) => t.near(t.pos(id), { x: t.dc[i].x, y: t.dc[i].y + 40 / t.k0 }, 1))"

js "topo.expandGroup('dc'); true" >/dev/null
check "expanding restores the DC domain and its children" "!topo.isGroupCollapsed('dc') && t.hull('dc') && t.hull('spine') && t.hull('leaf') && document.querySelectorAll('.netmap-group-icon').length === 0"
check "the DC hull encloses its children again" "['spine','leaf'].every(c => t.encloses('dc', c, 30))"

# A collapsed child, then its collapsed parent: one icon, the child stays collapsed underneath.
js "topo.collapseGroup('leaf'); true" >/dev/null
check "a collapsed child: its icon inside the parent hull" "document.querySelectorAll('.netmap-group-icon').length === 1 && t.hull('dc') && t.hull('spine') && !t.hull('leaf')"
check "the parent hull encloses the collapsed child icon" "(() => { const c = document.querySelector('.netmap-group-icon[data-id=\"leaf\"]').__data__._centroid; return t.hull('dc').isPointInFill(new DOMPoint(c.x, c.y + 24)); })()"
js "topo.collapseGroup('dc'); true" >/dev/null
check "collapsing the parent shows only the parent icon" "document.querySelectorAll('.netmap-group-icon').length === 1 && document.querySelector('.netmap-group-icon').dataset.id === 'dc'"
js "topo.expandGroup('dc'); true" >/dev/null
check "expanding the parent brings back the collapsed child icon" "topo.isGroupCollapsed('leaf') && document.querySelectorAll('.netmap-group-icon').length === 1 && document.querySelector('.netmap-group-icon').dataset.id === 'leaf'"
js "topo.expandGroup('leaf'); true" >/dev/null

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
