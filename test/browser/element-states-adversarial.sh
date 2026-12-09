#!/usr/bin/env bash
# Adversarial browser test of element states (N6) and the click position on a link (N7),
# on examples/element-states.html: state and status stay independent in the drawing, updates
# do not reload the map, setStates is atomic, states survive a re-render and are replaced by
# load(), utilization never colors a pruned link, the tooltip state row is escaped, and at /
# nearest are measured from the source on reversed links, straight parallel links and after a
# zoom and a pan. Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example element-states.html

js "window.a = {
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  link(id) { return document.querySelector('.netmap-link[data-id=\"' + id + '\"]'); },
  line(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-source')); },
  icon(id) { return getComputedStyle(this.dev(id).querySelector('.netmap-device-icon')); },
  linkAt(id, f, n = 0) {
    const p = this.link(id).querySelector('.netmap-link-hover');
    const L = p.getTotalLength();
    const a = p.getPointAtLength(L * f), b = p.getPointAtLength(Math.min(L, L * f + 1));
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const q = new DOMPoint(a.x - dy / len * n, a.y + dx / len * n).matrixTransform(p.getScreenCTM());
    return { x: q.x, y: q.y };
  },
  clicks: [],
  last() { return this.clicks[this.clicks.length - 1] || null; },
  tip() { const e = document.querySelector('.netmap-tooltip'); return e.style.display === 'none' ? '' : e.innerHTML; }
};
topo.on('link:click', ({ link, at, nearest }) => a.clicks.push({ link: link.id, at, nearest }));
true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

GREY='rgb(148, 163, 184)'
RED='rgb(255, 0, 0)'

# Updates without reloading: the drawn nodes are kept.
js "a.devNode = a.dev('P2'); a.linkNode = a.link('P2-P5'); true" >/dev/null
js "topo.updateDevice('P2', { state: 'pruned', stateReason: 'x' }); topo.updateLink('P2-P5', { state: 'excluded' }); true" >/dev/null
check "updateDevice / updateLink with a state keep the drawn nodes" "a.dev('P2') === a.devNode && a.link('P2-P5') === a.linkNode && a.devNode.classList.contains('netmap-device-pruned') && a.linkNode.classList.contains('netmap-link-excluded')"
js "topo.setStates({ devices: { P2: 'excluded' } }, { merge: true }); true" >/dev/null
check "setStates keeps the drawn nodes" "a.dev('P2') === a.devNode && a.link('P2-P5') === a.linkNode && a.devNode.classList.contains('netmap-device-excluded') && !a.devNode.classList.contains('netmap-device-pruned')"
check "merge kept the link state" "a.linkNode.classList.contains('netmap-link-excluded')"
js "topo.updateDevice('P2', { state: null }); true" >/dev/null
check "updateDevice state null removes the classes and the cross" "!a.devNode.classList.contains('netmap-device-excluded') && getComputedStyle(a.devNode.querySelector('.netmap-device-state-mark')).display === 'none' && !a.devNode.hasAttribute('data-state')"
js "topo.clearStates(); true" >/dev/null

# Atomic setStates: an invalid entry anywhere changes nothing, in the model or the drawing.
js "topo.setStates({ links: { 'PE1-P1': 'pruned' } }); a.n = statesLog.filter(e => e.type === 'state:change').length; true" >/dev/null
check "invalid link entry after valid device entries throws a TypeError" "(() => { try { topo.setStates({ devices: { P1: 'excluded', P3: 'pruned' }, links: { 'P1-P4': 'Pruned' } }); return false; } catch (e) { return e instanceof TypeError; } })()"
check "nothing changed: model, drawing, no event" "JSON.stringify(topo.getStates()) === JSON.stringify({ devices: {}, links: { 'PE1-P1': { state: 'pruned', reason: null } } }) && !a.dev('P1').classList.contains('netmap-device-excluded') && a.link('PE1-P1').classList.contains('netmap-link-pruned') && statesLog.filter(e => e.type === 'state:change').length === a.n"
check "a non-string reason is refused too" "(() => { try { topo.setStates({ devices: { P1: { state: 'pruned', reason: 7 } } }); return false; } catch (e) { return e instanceof TypeError && !topo.model.getDevice('P1').state; } })()"
check "devices as an array is refused" "(() => { try { topo.setStates({ devices: ['P1'] }); return false; } catch (e) { return e instanceof TypeError; } })()"
js "topo.clearStates(); true" >/dev/null

# State and status are independent in the drawing.
js "topo.updateLink('P4-PE2', { status: 'down' }); topo.updateLink('P4-PE2', { state: 'pruned' }); true" >/dev/null
check "a down link stays red when pruned, and keeps both classes" "a.line('P4-PE2').stroke === '$RED' && a.link('P4-PE2').classList.contains('netmap-link-pruned') && topo.model.getLink('P4-PE2').status === 'down'"
js "topo.updateLink('P4-PE2', { state: null }); true" >/dev/null
check "clearing the state keeps the status down" "topo.model.getLink('P4-PE2').status === 'down' && a.line('P4-PE2').stroke === '$RED'"
js "topo.updateLink('P4-PE2', { status: 'up' }); topo.updateDevice('P3', { status: 'down', state: 'excluded' }); true" >/dev/null
check "a down excluded device keeps its status indicator" "a.dev('P3').querySelector('.netmap-device-status').style.fill.includes('down') && a.dev('P3').classList.contains('netmap-device-excluded')"
js "topo.updateDevice('P3', { status: 'up', state: null }); true" >/dev/null

# Utilization never colors a pruned link.
js "topo.updateLink('PE1-P2', { source: Object.assign({}, topo.model.getLink('PE1-P2').source, { utilization: 95 }), target: Object.assign({}, topo.model.getLink('PE1-P2').target, { utilization: 95 }) }); topo.toggleUtilization(); true" >/dev/null
check "utilization colors the link before the state" "a.line('PE1-P2').stroke !== '$GREY' && a.line('PE1-P2').stroke !== 'rgb(0, 0, 0)'"
js "topo.setStates({ links: { 'PE1-P2': 'pruned' } }); true" >/dev/null
check "pruned: the state color replaces the utilization color" "a.line('PE1-P2').stroke === '$GREY'"
js "topo.toggleUtilization(); topo.clearStates(); true" >/dev/null

# A re-render (theme, layout pass) keeps the states; load() replaces them.
js "topo.setStates({ devices: { P4: 'excluded' }, links: { 'P1-P4': 'excluded' } }); topo.setTheme('dark'); topo.setTheme('light'); topo.fitToView({ animate: false }); true" >/dev/null
check "states survive re-renders" "a.dev('P4').classList.contains('netmap-device-excluded') && a.link('P1-P4').classList.contains('netmap-link-excluded')"
js "(() => { const d = topo.exportJSON(); d.devices.forEach(x => { delete x.state; delete x.stateReason; }); d.links.forEach(x => { delete x.state; delete x.stateReason; delete x._paths; }); d.devices.find(x => x.id === 'P1').state = 'pruned'; topo.load(d); topo.fitToView({ animate: false }); return true; })()" >/dev/null
check "load() replaces the states by those of the data" "JSON.stringify(topo.getStates()) === JSON.stringify({ devices: { P1: { state: 'pruned', reason: null } }, links: {} }) && !document.querySelector('.netmap-device-excluded, .netmap-link-excluded') && a.dev('P1').classList.contains('netmap-device-pruned')"
js "topo.clearStates(); true" >/dev/null

# The tooltip state row is escaped and present without a reason.
js "topo.setStates({ devices: { P1: { state: 'excluded', reason: '<img src=x onerror=window.pwned=1>' } }, links: { 'P1-P4': 'pruned' } }); true" >/dev/null
read -r x y <<<"$(xy "(() => { const m = a.dev('P1').getScreenCTM(); return { x: m.e, y: m.f }; })()")"
ab mouse move "$x" "$y" >/dev/null
check "the reason is escaped in the tooltip" "a.tip().includes('&lt;img') && !document.querySelector('.netmap-tooltip img') && !window.pwned"
read -r x y <<<"$(xy "a.linkAt('P1-P4', 0.7)")"
ab mouse move "$x" "$y" >/dev/null
check "pruned without a reason: the Pruned row alone" "a.tip().includes('Pruned') && document.querySelectorAll('.netmap-tooltip .netmap-tooltip-state').length === 1"
ab mouse move 5 5 >/dev/null
js "topo.clearStates(); true" >/dev/null

# at / nearest on a reversed link (source drawn on the right) and on straight parallel links.
js "(() => { const d = topo.exportJSON(); d.links.forEach(x => delete x._paths); d.links.push({ id: 'REV', source: { device: 'PE2', metrics: { igp: 5, te: 5 } }, target: { device: 'P5', metrics: { igp: 5, te: 5 } } }); topo.load(d); topo.fitToView({ animate: false }); return true; })()" >/dev/null
read -r x y <<<"$(xy "a.linkAt('REV', 0.2)")"
click_at "$x" "$y"
check "reversed link: a click near its source (on the right) gives nearest source" "a.last().link === 'REV' && a.last().nearest === 'source' && Math.abs(a.last().at - 0.2) < 0.05"
read -r x y <<<"$(xy "a.linkAt('REV', 0.8)")"
click_at "$x" "$y"
check "reversed link: near its target (on the left) gives nearest target" "a.last().link === 'REV' && a.last().nearest === 'target' && Math.abs(a.last().at - 0.8) < 0.05"

js "topo.view.linkRenderer.curveFactor = 0; topo.view.render(); true" >/dev/null
# The two lines are 4 px apart and their 12 px hover strokes overlap: click on the outer side.
for spec in P2-P3a:-4 P2-P3b:4; do
  id=${spec%%:*}; n=${spec##*:}
  read -r x y <<<"$(xy "a.linkAt('$id', 0.3, $n)")"
  click_at "$x" "$y"
  check "straight parallel $id near the source: that link, nearest source" "a.last().link === '$id' && a.last().nearest === 'source' && Math.abs(a.last().at - 0.3) < 0.05"
  read -r x y <<<"$(xy "a.linkAt('$id', 0.7, $n)")"
  click_at "$x" "$y"
  check "straight parallel $id near the target: nearest target" "a.last().link === '$id' && a.last().nearest === 'target' && Math.abs(a.last().at - 0.7) < 0.05"
done
js "topo.view.linkRenderer.curveFactor = 5; topo.view.render(); true" >/dev/null

# After a pan by dragging the background, then a zoom with the wheel.
js "a.tf0 = topo.view.content.attr('transform'); true" >/dev/null
ab mouse move 640 760 >/dev/null
ab mouse down left >/dev/null
ab mouse move 600 700 >/dev/null
ab mouse move 560 640 >/dev/null
ab mouse up left >/dev/null
check "the background drag panned the map" "topo.view.content.attr('transform') !== a.tf0"
read -r x y <<<"$(xy "a.linkAt('PE1-P1', 0.35)")"
click_at "$x" "$y"
check "after a pan: at about 0.35, nearest source" "a.last().link === 'PE1-P1' && a.last().nearest === 'source' && Math.abs(a.last().at - 0.35) < 0.05"
read -r x y <<<"$(xy "a.linkAt('P4-PE2', 0.5)")"
ab mouse move "$x" "$y" >/dev/null
ab mouse wheel -300 >/dev/null 2>&1 || true
ab wait 400 >/dev/null
check "the wheel zoomed the map" "/scale\\((?!1\\))/.test(topo.view.content.attr('transform') || '') && topo.view.content.attr('transform') !== a.tf0"
read -r x y <<<"$(xy "a.linkAt('P4-PE2', 0.65, 3)")"
click_at "$x" "$y"
check "after a wheel zoom: at about 0.65, nearest target" "a.last().link === 'P4-PE2' && a.last().nearest === 'target' && Math.abs(a.last().at - 0.65) < 0.05"
