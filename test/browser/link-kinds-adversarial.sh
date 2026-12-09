#!/usr/bin/env bash
# Adversarial browser test of the link kinds (examples/link-kinds.html): the extra gap element
# of a plain link stays hidden and off the pointer, hit-test on kind links, dashed and status
# down over a kind, a mixed bundle spread twice as wide, the legend following data edits and
# the control bar position (at construction and with setControlsPosition), bad kinds.
# Run through test/browser/run.sh.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example link-kinds.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  g(id, root = document) { return root.querySelector('.netmap-links .netmap-link[data-id=\"' + id + '\"]'); },
  css(id, sel) { return getComputedStyle(this.g(id).querySelector(sel)); },
  mid(id) {
    const p = this.g(id).querySelector('.netmap-link-hover');
    return p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM());
  },
  overlap(a, b) {
    const r = a.getBoundingClientRect(), s = b.getBoundingClientRect();
    return !(r.right <= s.left || s.right <= r.left || r.bottom <= s.top || s.bottom <= r.top);
  },
  box(options) {
    const box = document.createElement('div');
    box.style.cssText = 'position:relative;width:400px;height:300px';
    document.body.appendChild(box);
    const dev = (id, x) => ({ id, name: id, type: 'router', position: { x, y: 0 } });
    const m = new NetMap({ container: box, layout: 'manual', ...options });
    m.load({ devices: [dev('a', 0), dev('b', 200)], links: [{ id: 'l', kind: 'inter-as', source: { device: 'a' }, target: { device: 'b' } }] });
    return { box, m, legend: box.querySelector('.netmap-legend'), controls: box.querySelector('.netmap-controls') };
  }
}; true" >/dev/null

# Plain link: no gap or mask element at all (created only for a link with a kind).
check "plain link: no gap or mask element" "!t.g('a2').querySelector('.netmap-link-gap, mask') && !t.g('a2').querySelector('.netmap-link-line[mask]')"
check "kind link: gap drawn but off the pointer" "t.css('ia1', '.netmap-link-gap').display !== 'none' && t.css('ia1', '.netmap-link-gap').pointerEvents === 'none'"

# Hit-test and elementFromPoint on the curved kind links and on a plain link.
check "hitTest and elementFromPoint find each link at its middle" "['ia1', 'ia2', 'ex1', 'a2'].every(id => {
  const q = t.mid(id); const h = topo.hitTest({ x: q.x, y: q.y }); const el = document.elementFromPoint(q.x, q.y);
  return h && h.type === 'link' && h.id === id && el.classList.contains('netmap-link-hover') && el.parentNode.dataset.id === id; })"

# dashed and status down win over the kind.
js "topo.updateLink('ia2', { dashed: true }); true" >/dev/null
check "dashed overrides the kind dash, the gap follows" "t.css('ia2', '.netmap-link-line-source').strokeDasharray === '4px, 4px' && t.css('ia2', '.netmap-link-gap').strokeDasharray === '4px, 4px' && t.css('ia2', '.netmap-link-line-source').stroke === 'rgb(161, 98, 7)'"
js "topo.updateLink('ia2', { dashed: false, status: 'down' }); topo.highlightPaths([{ id: 'pa', color: '#db2777' }]); true" >/dev/null
check "a down highlighted inter-as link is red and dashed, still wide" "t.css('ia2', '.netmap-link-line-source').stroke === 'rgb(255, 0, 0)' && t.css('ia2', '.netmap-link-line-target').strokeDasharray === '4px, 4px' && t.css('ia2', '.netmap-link-line-source').strokeWidth === '7px'"
js "topo.clearPathHighlights(); topo.updateLink('ia2', { status: 'up' }); true" >/dev/null

# A bundle with a kind is spread twice as wide, its plain member too.
js "topo.addLink({ id: 'p1', source: { device: 'pe-a' }, target: { device: 'p-a' } }); true" >/dev/null
check "plain bundle: offsets +-2" "JSON.stringify([...document.querySelectorAll('.netmap-link')].filter(e => ['a1','p1'].includes(e.dataset.id)).map(e => Math.abs(d3.select(e).datum()._offset))) === '[2,2]'"
js "topo.updateLink('p1', { kind: 'backup' }); true" >/dev/null
check "mixed bundle: offsets +-4 for both links" "JSON.stringify([...document.querySelectorAll('.netmap-link')].filter(e => ['a1','p1'].includes(e.dataset.id)).map(e => Math.abs(d3.select(e).datum()._offset))) === '[4,4]'"
js "topo.removeLink('p1'); true" >/dev/null

# Bad kinds throw and change nothing; undefined clears like null.
check "kind '', 5, false, 'A', 'a b' throw" "['', 5, false, 'A', 'a b'].every(k => { try { topo.updateLink('a2', { kind: k }); return false; } catch (e) { return !t.g('a2').hasAttribute('data-kind'); } })"
check "addLink with a bad kind throws and adds nothing" "(() => { try { topo.addLink({ id: 'bad', kind: 'X', source: { device: 'pe-a' }, target: { device: 'pe-b' } }); return false; } catch (e) { return !topo.model.getLink('bad'); } })()"
js "topo.updateLink('a2', { kind: 'exit' }); topo.updateLink('a2', { kind: undefined }); true" >/dev/null
check "kind undefined draws a plain link again" "!t.g('a2').hasAttribute('data-kind') && t.g('a2').style.getPropertyValue('--netmap-kind-color') === ''"

# The legend follows removals and reloads.
js "topo.removeLink('ex1'); true" >/dev/null
check "removing the exit link drops it from the legend" "[...document.querySelectorAll('#topology .netmap-legend-item')].map(e => e.dataset.kind).join() === 'inter-as'"

# Legend and control bar never share a corner.
check "controlsPosition bottom-left at construction: legend bottom-right, no overlap" "(() => {
  const { box, m, legend, controls } = t.box({ controlsPosition: 'bottom-left' });
  const ok = legend.dataset.position === 'bottom-right' && !t.overlap(legend, controls);
  m.destroy(); box.remove(); return ok; })()"
js "topo.load({ devices: [{ id: 'x', name: 'x', type: 'router', position: { x: 0, y: 0 } }], links: [] }); true" >/dev/null
check "a reload without kinds hides the legend" "getComputedStyle(document.querySelector('#topology .netmap-legend')).display === 'none'"

# Last: fails on pce/N10 as committed (the legend stays bottom-left over the control bar).
check "setControlsPosition('bottom-left') moves the default legend out of the way" "(() => {
  const { box, m, legend, controls } = t.box({});
  m.setControlsPosition('bottom-left');
  const ok = !t.overlap(legend, box.querySelector('.netmap-controls'));
  m.destroy(); box.remove(); return ok; })()"
