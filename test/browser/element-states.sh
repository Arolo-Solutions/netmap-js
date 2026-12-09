#!/usr/bin/env bash
# Browser test of examples/element-states.html: setStates draws pruned devices (grey) and
# links (grey, dashed) with the reason in the tooltip, updateDevice / updateLink exclude an
# element (crossed out) without reloading, a highlighted link stays solid on a pruned link,
# the theme changes the state colors, and link:click gives at / nearest from a real click,
# also on parallel links drawn as curves. Alt+ and Shift+clicks are dispatched as synthetic
# events (agent-browser holds no modifier during a mouse click).
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example element-states.html

js "window.t = {
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  link(id) { return document.querySelector('.netmap-link[data-id=\"' + id + '\"]'); },
  ctm(id) { const m = this.dev(id).getScreenCTM(); return { x: m.e, y: m.f }; },
  // Screen point at fraction f of the drawn link (from its source), n px off the line.
  linkAt(id, f, n = 0) {
    const p = this.link(id).querySelector('.netmap-link-hover');
    const L = p.getTotalLength();
    const a = p.getPointAtLength(L * f), b = p.getPointAtLength(Math.min(L, L * f + 1));
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const q = new DOMPoint(a.x - dy / len * n, a.y + dx / len * n).matrixTransform(p.getScreenCTM());
    return { x: q.x, y: q.y };
  },
  line(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-source')); },
  icon(id) { return getComputedStyle(this.dev(id).querySelector('.netmap-device-icon')); },
  shown(el) { return !!el && getComputedStyle(el).display !== 'none'; },
  devMark(id) { return this.shown(this.dev(id).querySelector('.netmap-device-state-mark')); },
  linkMark(id) { return this.shown(this.link(id).querySelector('.netmap-link-state-mark')); },
  tip() { const e = document.querySelector('.netmap-tooltip'); return e.style.display === 'none' ? '' : e.textContent; },
  last() { return statesLog.filter(e => e.type === 'link:click').slice(-1)[0] || null; },
  events(type) { return statesLog.filter(e => e.type === type).length; },
  // Synthetic click with modifiers on a link's hover stroke, at fraction f.
  modClick(id, f, mods) {
    const p = this.linkAt(id, f);
    const target = this.link(id).querySelector('.netmap-link-hover');
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, ...mods }));
  },
  modClickDevice(id, mods) {
    const p = this.ctm(id);
    this.dev(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, ...mods }));
  }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

GREY='rgb(148, 163, 184)'
DARK_GREY='rgb(91, 101, 120)'
ORANGE='rgb(232, 89, 12)'

check "no state at start" "JSON.stringify(topo.getStates()) === '{\"devices\":{},\"links\":{}}' && !document.querySelector('[data-state]')"
check "links are solid at start" "t.line('P1-P4').strokeDasharray === 'none'"

# setStates: the algorithm view.
js "document.getElementById('btn-algo').click(); true" >/dev/null
check "setStates emits state:change once" "t.events('state:change') === 1"
check "getStates returns the states and reasons" "topo.getStates().devices.P5.reason === 'Does not advertise algo 128' && Object.keys(topo.getStates().links).length === 5"
check "pruned device has its class and a grey icon" "t.dev('P5').classList.contains('netmap-device-pruned') && t.icon('P5').color === '$GREY' && +t.icon('P5').opacity < 1"
check "a pruned device is not crossed out" "!t.devMark('P5')"
check "pruned link is grey and dashed" "t.link('P1-P4').classList.contains('netmap-link-pruned') && t.line('P1-P4').stroke === '$GREY' && t.line('P1-P4').strokeDasharray === '5px, 5px'"
check "other links unchanged" "t.line('PE1-P1').strokeDasharray === 'none' && t.line('PE1-P1').stroke !== '$GREY'"
check "status is kept (P5 still degraded)" "topo.model.getDevice('P5').status === 'degraded' && t.dev('P5').querySelector('.netmap-device-status').style.fill.includes('degraded')"
js "t.n = t.events('state:change'); document.getElementById('btn-algo').click(); document.getElementById('btn-algo').click(); true" >/dev/null
check "toggling the view twice: two changes" "t.events('state:change') === t.n + 2"
js "t.n = t.events('state:change'); topo.setStates(topo.getStates()); true" >/dev/null
check "setting the same states again emits nothing" "t.events('state:change') === t.n"

# Tooltips: the reason after the element's own rows.
read -r x y <<<"$(xy "t.ctm('P5')")"
ab mouse move "$x" "$y" >/dev/null
check "device tooltip shows Pruned and the reason" "t.tip().includes('Pruned') && t.tip().includes('Does not advertise algo 128') && t.tip().includes('P5')"
read -r x y <<<"$(xy "t.linkAt('P2-P3b', 0.3)")"
ab mouse move "$x" "$y" >/dev/null
check "link tooltip shows the reason (parallel curve)" "t.tip().includes('no TE metric')"
ab mouse move 5 5 >/dev/null

# Exclusion through updateDevice / updateLink (Alt+click in the page).
js "t.modClickDevice('P1', { altKey: true }); true" >/dev/null
check "Alt+click excludes P1: crossed out and grey" "topo.model.getDevice('P1').state === 'excluded' && t.devMark('P1') && t.icon('P1').color === '$GREY'"
js "t.modClick('PE1-P2', 0.4, { altKey: true }); true" >/dev/null
check "Alt+click excludes link PE1-P2: crossed out and dashed" "topo.getStates().links['PE1-P2'].state === 'excluded' && t.linkMark('PE1-P2') && t.line('PE1-P2').strokeDasharray === '5px, 5px'"
check "the cross is on the link, off its middle" "(() => { const b = t.link('PE1-P2').querySelector('.netmap-link-state-mark').getBBox(); const p = t.link('PE1-P2').querySelector('.netmap-link-hover'); const L = p.getTotalLength(); const mid = p.getPointAtLength(L / 2); const cx = b.x + b.width / 2, cy = b.y + b.height / 2; return Math.hypot(cx - mid.x, cy - mid.y) > 15 && Math.hypot(cx - mid.x, cy - mid.y) < L / 2; })()"
read -r x y <<<"$(xy "t.linkAt('PE1-P2', 0.7)")"
ab mouse move "$x" "$y" >/dev/null
check "excluded link tooltip shows Excluded and the reason" "t.tip().includes('Excluded') && t.tip().includes('Excluded by the request')"
ab mouse move 5 5 >/dev/null
js "t.modClick('PE1-P2', 0.4, { altKey: true }); true" >/dev/null
check "Alt+click again brings PE1-P2 back" "!topo.getStates().links['PE1-P2'] && !t.linkMark('PE1-P2') && t.line('PE1-P2').strokeDasharray === 'none'"
check "a bad state throws and changes nothing" "(() => { try { topo.updateLink('P3-PE2', { state: 'nope' }); return false; } catch (e) { return !topo.model.getLink('P3-PE2').state; } })()"

# A highlighted path on a pruned link stays readable: solid, in its color.
js "document.getElementById('btn-path').click(); true" >/dev/null
check "highlighted pruned link is solid and in the path color" "t.line('P1-P4').strokeDasharray === 'none' && t.line('P1-P4').stroke === '$ORANGE'"
js "topo.clearPathHighlights(); topo.showPath('p1', true); true" >/dev/null
check "a drawn path over a pruned link keeps its color and is solid" "(() => { const p = getComputedStyle(document.querySelector('.netmap-path')); return p.stroke === '$ORANGE' && p.strokeDasharray === 'none' && +p.opacity === 1; })()"
check "unhighlighted, the pruned link is dashed again" "t.line('P1-P4').strokeDasharray === '5px, 5px'"
js "topo.showPath('p1', false); true" >/dev/null

# Several highlights at once (highlightPaths / unhighlightPath) on a pruned link.
js "topo.highlightPaths([{ id: 'p1', color: '#e8590c' }]); true" >/dev/null
check "highlightPaths: the pruned link is solid and in the path color" "t.line('P1-P4').strokeDasharray === 'none' && t.line('P1-P4').stroke === '$ORANGE' && t.link('P1-P4').classList.contains('netmap-link-pruned')"
js "topo.unhighlightPath('p1'); true" >/dev/null
check "unhighlightPath: the pruned link is grey and dashed again" "t.line('P1-P4').strokeDasharray === '5px, 5px' && t.line('P1-P4').stroke === '$GREY'"

# Dark theme: the theme variables.
js "topo.setTheme('dark'); true" >/dev/null
check "dark theme: pruned color from the dark variables" "t.line('P1-P4').stroke === '$DARK_GREY' && t.icon('P5').color === '$DARK_GREY'"
js "topo.setTheme('light'); true" >/dev/null

# link:click with at / nearest, from real clicks.
read -r x y <<<"$(xy "t.linkAt('PE1-P1', 0.2)")"
click_at "$x" "$y"
check "click near the source: nearest source, at about 0.2" "t.last().link === 'PE1-P1' && t.last().nearest === 'source' && Math.abs(t.last().at - 0.2) < 0.05"
read -r x y <<<"$(xy "t.linkAt('PE1-P1', 0.85, 4)")"
click_at "$x" "$y"
check "click near the target, 4 px off the line: nearest target, at about 0.85" "t.last().nearest === 'target' && Math.abs(t.last().at - 0.85) < 0.05"
for id in P2-P3a P2-P3b; do
  read -r x y <<<"$(xy "t.linkAt('$id', 0.25)")"
  click_at "$x" "$y"
  check "parallel curve $id near the source: that link, nearest source" "t.last().link === '$id' && t.last().nearest === 'source' && Math.abs(t.last().at - 0.25) < 0.05"
  read -r x y <<<"$(xy "t.linkAt('$id', 0.75)")"
  click_at "$x" "$y"
  check "parallel curve $id near the target: nearest target" "t.last().link === '$id' && t.last().nearest === 'target' && Math.abs(t.last().at - 0.75) < 0.05"
done
check "at is in [0, 1]" "statesLog.filter(e => e.type === 'link:click').every(e => e.at >= 0 && e.at <= 1)"

# After a zoom, at is still measured on the drawn link.
js "topo.fitToView({ animate: false, padding: 200 }); true" >/dev/null
read -r x y <<<"$(xy "t.linkAt('P4-PE2', 0.6)")"
click_at "$x" "$y"
check "after zoom: at about 0.6, nearest target" "t.last().link === 'P4-PE2' && t.last().nearest === 'target' && Math.abs(t.last().at - 0.6) < 0.05"

# Shift+click: a link waypoint, its direction from the click side.
js "t.modClick('P2-P3a', 0.8, { shiftKey: true }); true" >/dev/null
check "Shift+click near P3 adds a waypoint entered from P3" "waypoints.length === 1 && waypoints[0].link === 'P2-P3a' && waypoints[0].from === 'P3'"

# Clear.
js "document.getElementById('btn-clear').click(); true" >/dev/null
check "clearStates removes every state" "JSON.stringify(topo.getStates()) === '{\"devices\":{},\"links\":{}}' && !document.querySelector('.netmap-device-pruned, .netmap-device-excluded, .netmap-link-pruned, .netmap-link-excluded')"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  js "document.getElementById('btn-algo').click(); topo.updateDevice('P1', { state: 'excluded' }); true" >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
