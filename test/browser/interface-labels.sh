#!/usr/bin/env bash
# Browser test of examples/interface-labels.html: with interfaceLabels 'always' every
# interface name is drawn (opacity 1) without hover, a link added later too, a link without
# interface names has none, a collapsed group end has none; setInterfaceLabels('hover')
# hides them and a real hover on a link shows only that link's names; back to 'always';
# bad values throw; the option on a new map and destroy().
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example interface-labels.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  groups(id) { return [...document.querySelectorAll('.netmap-link-label-group[data-link=\"' + id + '\"]')]; },
  texts(id) { return this.groups(id).map(g => g.querySelector('.netmap-link-label').textContent).sort().join(','); },
  shown(el) { return getComputedStyle(el).opacity === '1'; },
  visible(id) { const g = this.groups(id); return g.length > 0 && g.every(x => this.shown(x.querySelector('.netmap-link-label')) && this.shown(x.querySelector('.netmap-link-label-bg'))); },
  hidden(id) { const g = this.groups(id); return g.length > 0 && g.every(x => !this.shown(x.querySelector('.netmap-link-label')) && !this.shown(x.querySelector('.netmap-link-label-bg'))); },
  links() { return topo.exportJSON().links.map(l => l.id); },
  withNames() { return this.links().filter(id => id !== 'l6'); },
  mid(id) {
    const p = document.querySelector('.netmap-link[data-id=\"' + id + '\"] .netmap-link-hover');
    const q = p.getPointAtLength(p.getTotalLength() / 2);
    const m = p.getScreenCTM();
    return { x: m.a * q.x + m.c * q.y + m.e, y: m.b * q.x + m.d * q.y + m.f };
  },
  cls() { return document.getElementById('topology').classList.contains('netmap-interface-labels-always'); }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

# Mode 'always' from the option.
check "option interfaceLabels 'always': getInterfaceLabels() and the container class" \
  "topo.getInterfaceLabels() === 'always' && t.cls()"
check "both interface names of l1 are drawn" "t.texts('l1') === 'ethernet-1/1,ethernet-1/1'"
check "every link with interface names shows them without hover" "t.withNames().every(id => t.visible(id))"
check "the link without interface names has no label" "t.groups('l6').length === 0"
check "labels take no pointer events" \
  "t.groups('l2').every(g => getComputedStyle(g.querySelector('.netmap-link-label')).pointerEvents === 'none')"

ab click "#btn-add" >/dev/null
check "a link added with addLink shows its names at once" "t.texts('l7') === 'eth2,eth3' && t.visible('l7')"

ab click "#btn-collapse" >/dev/null
check "collapsed Core: l2 keeps only the Switch-1 end label (Et1)" \
  "topo.isGroupCollapsed('core') && t.texts('l2') === 'Et1' && t.visible('l2')"
ab click "#btn-collapse" >/dev/null
check "expanded Core: both l2 labels are back" "t.texts('l2') === 'Et1,ethernet-1/2' && t.visible('l2')"

# Mode 'hover' through the page button (setInterfaceLabels).
ab mouse move 5 60 >/dev/null
ab click "#btn-always" >/dev/null
check "setInterfaceLabels('hover'): mode and class" "topo.getInterfaceLabels() === 'hover' && !t.cls()"
check "hover mode: no label is drawn" "t.withNames().every(id => t.hidden(id))"

read -r x y <<<"$(xy "t.mid('l5')")"
ab mouse move "$x" "$y" >/dev/null
check "a real hover on l5 shows only its names" \
  "t.visible('l5') && t.withNames().filter(id => id !== 'l5').every(id => t.hidden(id))"
ab mouse move 5 60 >/dev/null
check "leaving l5 hides them again" "t.hidden('l5')"

# Back to 'always'.
ab click "#btn-always" >/dev/null
check "setInterfaceLabels('always'): every label drawn again" \
  "topo.getInterfaceLabels() === 'always' && t.cls() && t.withNames().every(id => t.visible(id))"
read -r x y <<<"$(xy "t.mid('l5')")"
ab mouse move "$x" "$y" >/dev/null
ab mouse move 5 60 >/dev/null
check "always mode: leaving a hovered link keeps its names" "t.visible('l5')"

check "bad values throw a TypeError and keep the mode" \
  "(() => { try { topo.setInterfaceLabels('never'); return false; } catch (e) { return e instanceof TypeError && topo.getInterfaceLabels() === 'always'; } })()"
check "a bad option throws a TypeError" \
  "(() => { try { new NetMap({ container: document.createElement('div'), interfaceLabels: true }); return false; } catch (e) { return e instanceof TypeError; } })()"

# The option on a second map, and destroy().
check "a new map in hover mode by default, always with the option, destroy() removes the class" "(() => {
  const a = document.createElement('div'); a.style.cssText = 'width:300px;height:200px'; document.body.append(a);
  const m1 = new NetMap({ container: a, layout: 'manual', controls: false });
  m1.load({ devices: [{ id: 'a', name: 'A', type: 'router', position: { x: 0, y: 0 } }, { id: 'b', name: 'B', type: 'router', position: { x: 200, y: 0 } }],
            links: [{ id: 'x', source: { device: 'a', interface: 'p1' }, target: { device: 'b', interface: 'p2' } }] });
  const lbl = () => a.querySelector('.netmap-link-label');
  const hoverOk = m1.getInterfaceLabels() === 'hover' && getComputedStyle(lbl()).opacity === '0';
  m1.destroy();
  const m2 = new NetMap({ container: a, layout: 'manual', controls: false, interfaceLabels: 'always' });
  m2.load({ devices: [{ id: 'a', name: 'A', type: 'router', position: { x: 0, y: 0 } }, { id: 'b', name: 'B', type: 'router', position: { x: 200, y: 0 } }],
            links: [{ id: 'x', source: { device: 'a', interface: 'p1' }, target: { device: 'b', interface: 'p2' } }] });
  const alwaysOk = getComputedStyle(lbl()).opacity === '1';
  m2.destroy();
  const cleared = !a.classList.contains('netmap-interface-labels-always');
  a.remove();
  return hoverOk && alwaysOk && cleared;
})()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
