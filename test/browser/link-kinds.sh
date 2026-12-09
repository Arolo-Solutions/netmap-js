#!/usr/bin/env bash
# Browser test of examples/link-kinds.html: a link without kind is drawn as before; inter-as
# links get a double stroke in their own color (theme variables, light and dark), drawn as
# curves when parallel; the exit link is a single stroke whose target half is dashed; a kind
# defined by the page CSS works the same way; the legend lists the kinds on the map and
# follows updateLink; path highlights color an inter-as link and keep its double stroke; the
# EPE tooltip shows on hover; a bad kind throws. Run through test/browser/run.sh.
# NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example link-kinds.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  g(id) { return document.querySelector('.netmap-links .netmap-link[data-id=\"' + id + '\"]'); },
  css(id, sel) { return getComputedStyle(this.g(id).querySelector(sel)); },
  src(id) { return this.css(id, '.netmap-link-line-source'); },
  tgt(id) { return this.css(id, '.netmap-link-line-target'); },
  gap(id) { return this.g(id).querySelector('.netmap-link-gap') && this.css(id, '.netmap-link-gap'); },
  masked(id) {
    const ls = [...this.g(id).querySelectorAll('.netmap-link-line')];
    return ls.every(l => { const m = l.getAttribute('mask'); return !!m && !!this.g(id).querySelector(m.slice(4, -1)); });
  },
  double(id) { const g = this.gap(id); return !!g && g.display !== 'none' && parseFloat(g.strokeWidth) > 0; },
  legend() { return [...document.querySelectorAll('.netmap-legend-item')].map(e => e.dataset.kind + ':' + e.textContent); },
  legendShown() { const l = document.querySelector('.netmap-legend'); return !!l && getComputedStyle(l).display !== 'none'; },
  mid(id) {
    const p = this.g(id).querySelector('.netmap-link-hover');
    const q = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM());
    return { x: q.x, y: q.y };
  }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

# A link without kind is unchanged.
check "a plain link has no data-kind and no kind property" "!t.g('a2').hasAttribute('data-kind') && t.g('a2').style.getPropertyValue('--netmap-kind-color') === ''"
check "a plain link is the 2px theme link color, solid, single stroke" \
  "t.src('a2').strokeWidth === '2px' && t.src('a2').stroke === 'rgb(136, 136, 136)' && t.src('a2').strokeDasharray === 'none' && !t.double('a2')"

# inter-as: double stroke in its own color.
check "inter-as links carry data-kind" "t.g('ia1').dataset.kind === 'inter-as' && t.g('ia2').dataset.kind === 'inter-as'"
check "inter-as: 5px in the light theme color" "t.src('ia1').strokeWidth === '5px' && t.src('ia1').stroke === 'rgb(161, 98, 7)' && t.tgt('ia1').stroke === 'rgb(161, 98, 7)'"
check "inter-as: a 1.5px gap cut out of the lines by their mask (double stroke)" "t.double('ia1') && t.gap('ia1').strokeWidth === '1.5px' && t.masked('ia1')"
check "the gap is transparent: no background-colored stroke over the link" "t.gap('ia1').stroke === 'rgb(0, 0, 0)' && t.g('ia1').querySelector('.netmap-link-gap').closest('mask') !== null"
check "a plain link is not masked and has no mask or gap element" "!t.masked('a2') && !t.g('a2').querySelector('mask, .netmap-link-gap')"
check "the two parallel inter-as links are curves on both sides" \
  "t.g('ia1').querySelector('.netmap-link-hover').getAttribute('d').includes('Q') && Math.abs(t.mid('ia1').y - t.mid('ia2').y) > 12"

# exit: single stroke, the half on the external-AS device (target) dashed.
check "exit: single stroke in its color" "t.g('ex1').dataset.kind === 'exit' && t.src('ex1').stroke === 'rgb(161, 98, 7)' && t.src('ex1').strokeWidth === '2px' && !t.double('ex1')"
check "exit: source half solid, target half (external AS) dashed" "t.src('ex1').strokeDasharray === 'none' && t.tgt('ex1').strokeDasharray === '5px, 3px'"

# Legend.
check "the legend lists inter-as then exit" "t.legendShown() && JSON.stringify(t.legend()) === JSON.stringify(['inter-as:Inter-AS link', 'exit:Exit link'])"
check "the legend sits bottom-left, the control bar being top-right" "document.querySelector('.netmap-legend').dataset.position === 'bottom-left'"
check "the legend swatch of inter-as is a double stroke" \
  "(() => { const i = document.querySelector('.netmap-legend-item[data-kind=\"inter-as\"]'); return getComputedStyle(i.querySelector('.netmap-legend-line')).strokeWidth === '5px' && getComputedStyle(i.querySelector('.netmap-legend-gap')).strokeWidth === '1.5px'; })()"

# Dark theme: own colors.
js "topo.setTheme('dark'); true" >/dev/null
check "dark: inter-as and exit in the dark theme color" "t.src('ia1').stroke === 'rgb(250, 204, 21)' && t.src('ex1').stroke === 'rgb(250, 204, 21)'"
check "dark: still a masked double stroke" "t.double('ia1') && t.masked('ia1')"
check "dark: a plain link keeps the dark theme link color" "t.src('a2').stroke === 'rgb(85, 85, 102)'"
js "topo.setTheme('light'); true" >/dev/null

# Hover: the EPE tooltip, the line widened by 1px.
read -r x y <<<"$(xy "t.mid('ia2')")"
ab mouse move "$x" "$y" >/dev/null
check "hovering ia2 emits link:hover" "kindLog.some(e => e.type === 'link:hover' && e.id === 'ia2')"
check "the tooltip shows the EPE SID" "/Peer Adj SID/.test(document.querySelector('.netmap-tooltip').textContent) && /24002/.test(document.querySelector('.netmap-tooltip').textContent)"
check "the hovered inter-as link is 6px, still double" "t.src('ia2').strokeWidth === '6px' && t.double('ia2')"
ab mouse move 5 300 >/dev/null

# Path highlight across an inter-as link.
ab click "#btn-path" >/dev/null
check "the highlighted inter-as link takes the path color" "t.g('ia2').classList.contains('netmap-link-highlighted') && t.src('ia2').stroke === 'rgb(219, 39, 119)'"
check "and stays a double stroke, 7px wide" "t.double('ia2') && t.src('ia2').strokeWidth === '7px'"
check "the other inter-as link keeps its own color" "t.src('ia1').stroke === 'rgb(161, 98, 7)'"
ab click "#btn-path" >/dev/null
check "unhighlighted: ia2 back to its kind color" "t.src('ia2').stroke === 'rgb(161, 98, 7)' && t.src('ia2').strokeWidth === '5px'"

# updateLink changes the kind (page controls), the legend follows.
js "const s = document.getElementById('link'); s.value = 'a2'; s.dispatchEvent(new Event('change')); const k = document.getElementById('kind'); k.value = 'backup'; k.dispatchEvent(new Event('change')); true" >/dev/null
check "a page-defined kind (backup) uses its CSS variables" "t.g('a2').dataset.kind === 'backup' && t.src('a2').stroke === 'rgb(13, 148, 136)' && t.src('a2').strokeDasharray === '2px, 3px' && !t.double('a2')"
check "data:update emitted with the kind" "kindLog.at(-1).id === 'a2' && kindLog.at(-1).newValues.kind === 'backup'"
check "the legend adds backup with its page label" "t.legend().at(-1) === 'backup:Backup link'"
js "topo.updateLink('a2', { kind: null }); true" >/dev/null
check "kind null: a2 is a plain link again" "!t.g('a2').hasAttribute('data-kind') && !t.masked('a2') && !t.g('a2').querySelector('mask, .netmap-link-gap') && t.src('a2').stroke === 'rgb(136, 136, 136)' && t.src('a2').strokeWidth === '2px' && t.src('a2').strokeDasharray === 'none'"
check "the legend drops backup" "t.legend().length === 2"
js "topo.updateLink('ia1', { kind: 'exit' }); true" >/dev/null
check "ia1 switched to exit: single stroke, dashed target half, still a curve" \
  "!t.double('ia1') && t.tgt('ia1').strokeDasharray === '5px, 3px' && t.g('ia1').querySelector('.netmap-link-hover').getAttribute('d').includes('Q')"
js "topo.updateLink('ia1', { kind: 'inter-as' }); true" >/dev/null

# status down still shows over the kind style.
js "topo.updateLink('ia1', { status: 'down' }); true" >/dev/null
check "a down inter-as link is red and dashed" "t.src('ia1').stroke === 'rgb(255, 0, 0)' && t.src('ia1').strokeDasharray === '4px, 4px'"
js "topo.updateLink('ia1', { status: 'up' }); true" >/dev/null

# A directional kind link: the arrow takes the kind color.
js "topo.updateLink('ia1', { directional: true }); true" >/dev/null
check "the arrow of a directional inter-as link is in the kind color" "getComputedStyle(t.g('ia1').querySelector('.netmap-link-arrow')).fill === 'rgb(161, 98, 7)'"
js "topo.updateLink('ia1', { directional: false }); true" >/dev/null

# A pruned inter-as link (element states): grey and dashed, the double stroke kept.
js "topo.updateLink('ia1', { state: 'pruned' }); true" >/dev/null
check "a pruned inter-as link is in the pruned color and dashes" "t.src('ia1').stroke === 'rgb(148, 163, 184)' && t.src('ia1').strokeDasharray === '5px, 5px' && t.tgt('ia1').strokeDasharray === '5px, 5px'"
check "and keeps its masked double stroke" "t.double('ia1') && t.masked('ia1') && t.src('ia1').strokeWidth === '5px'"
js "topo.updateLink('ia1', { state: null }); true" >/dev/null
check "unpruned: back to the kind color" "t.src('ia1').stroke === 'rgb(161, 98, 7)' && t.src('ia1').strokeDasharray === 'none'"

# Bad kind.
check "updateLink with a bad kind throws and changes nothing" \
  "(() => { try { topo.updateLink('ia1', { kind: 'Inter AS' }); return false; } catch (e) { return /kind must be lower-case/.test(e.message) && t.g('ia1').dataset.kind === 'inter-as'; } })()"

# No kind on the map: no legend; legend: false never shows one.
check "a map without kinds has no legend shown, legend: false has none" "(() => {
  const box = document.createElement('div'); box.style.cssText = 'width:200px;height:200px'; document.body.appendChild(box);
  const dev = (id, x) => ({ id, name: id, type: 'router', position: { x, y: 0 } });
  const data = { devices: [dev('a', 0), dev('b', 100)], links: [{ id: 'l', source: { device: 'a' }, target: { device: 'b' } }] };
  const m = new NetMap({ container: box, layout: 'manual', controls: false });
  m.load(data);
  const hidden = getComputedStyle(box.querySelector('.netmap-legend')).display === 'none';
  m.updateLink('l', { kind: 'exit' });
  const shown = getComputedStyle(box.querySelector('.netmap-legend')).display !== 'none';
  m.destroy();
  const n = new NetMap({ container: box, layout: 'manual', controls: false, legend: false });
  n.load({ ...data, links: [{ ...data.links[0], kind: 'inter-as' }] });
  const none = !box.querySelector('.netmap-legend');
  n.destroy(); box.remove();
  return hidden && shown && none;
})()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab open "$NETMAP_TEST_URL/examples/link-kinds.html" >/dev/null
  ab wait --fn "window.exampleReady === true" >/dev/null
  ab wait 900 >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
