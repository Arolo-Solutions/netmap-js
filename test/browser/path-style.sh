#!/usr/bin/env bash
# Browser test of examples/path-style.html: each path is drawn with its own width, opacity
# and end arrow (arrow: false draws none), the defaults stay a 3px opaque line with an arrow,
# hover still widens the path, updatePath changes the style (controls and API) and back to
# the defaults, a bad value throws and leaves the drawing as it was, the style survives a
# re-render. Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example path-style.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  el(id) { return [...document.querySelectorAll('.netmap-path')].find(e => e.__data__.id === id); },
  width(id) { return getComputedStyle(this.el(id)).strokeWidth; },
  opacity(id) { return getComputedStyle(this.el(id)).opacity; },
  marker(id) { return this.el(id).getAttribute('marker-end'); },
  arrow(id) { const m = this.marker(id); return !!m && !!document.querySelector(m.slice(4, -1)); },
  mid(id) {
    const p = this.el(id);
    const q = p.getPointAtLength(p.getTotalLength() / 4).matrixTransform(p.getScreenCTM());
    return { x: q.x, y: q.y };
  },
  updates() { return styleLog.filter(e => e.type === 'data:update').length; }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

check "three paths drawn" "document.querySelectorAll('.netmap-path').length === 3"
check "S2 keeps the defaults: 3px, opaque, an arrow" "t.width('s2') === '3px' && t.opacity('s2') === '1' && t.arrow('s2')"
check "the ECMP branches are 2px, at opacity 0.7, without an arrow" \
  "['s1-b1', 's1-b2'].every(id => t.width(id) === '2px' && t.opacity(id) === '0.7' && t.marker(id) === null)"
check "the arrow is drawn in the path color" "getComputedStyle(document.querySelector(t.marker('s2').slice(4, -1) + ' path')).fill === 'rgb(230, 126, 34)'"

# Hover: the hovered style still widens the path by 2px on top of its own width.
read -r x y <<<"$(xy "t.mid('s1-b1')")"
ab mouse move "$x" "$y" >/dev/null
check "hovering a 2px branch draws it 4px wide" "t.el('s1-b1').classList.contains('netmap-path-hovered') && t.width('s1-b1') === '4px'"
check "path:hover emitted for the branch" "styleLog.some(e => e.type === 'path:hover')"
ab mouse move 5 5 >/dev/null
check "back to 2px after the pointer leaves" "t.width('s1-b1') === '2px'"

# The page controls call updatePath on the chosen path.
js "document.getElementById('path').value = 's2'; document.getElementById('path').dispatchEvent(new Event('change')); true" >/dev/null
ab click "#arrow" >/dev/null
check "unchecking Arrow removes the arrow of S2" "t.marker('s2') === null"
check "data:update emitted with arrow false" "styleLog.at(-1).id === 's2' && styleLog.at(-1).newValues.arrow === false"
js "const w = document.getElementById('width'); w.value = '6'; w.dispatchEvent(new Event('input')); true" >/dev/null
check "the Width control sets 6px" "t.width('s2') === '6px'"

# API: updatePath with width, opacity and arrow at once, the other paths untouched.
js "topo.updatePath('s1-b2', { width: 5, opacity: 0.3, arrow: true }); true" >/dev/null
check "updatePath restyles s1-b2" "t.width('s1-b2') === '5px' && t.opacity('s1-b2') === '0.3' && t.arrow('s1-b2')"
check "s1-b1 is untouched" "t.width('s1-b1') === '2px' && t.opacity('s1-b1') === '0.7' && t.marker('s1-b1') === null"

# A bad value throws and changes nothing.
check "a bad width throws" "(() => { try { topo.updatePath('s1-b2', { width: -1 }); return false; } catch (e) { return /width must be a positive number/.test(e.message); } })()"
check "a bad opacity throws" "(() => { try { topo.updatePath('s1-b2', { opacity: 3 }); return false; } catch (e) { return /opacity/.test(e.message); } })()"
check "after the errors s1-b2 is drawn as before" "t.width('s1-b2') === '5px' && t.opacity('s1-b2') === '0.3' && t.arrow('s1-b2')"

# Colors other than hex (P8b): rgb(...) and var(...) draw the path and its arrow in that color.
js "window.p8bColor = topo.model.getPath('s1-b2').color; topo.updatePath('s1-b2', { color: 'rgb(12, 34, 56)' }); true" >/dev/null
check "rgb(...) color: an arrow marker found by its id, filled in that color" \
  "t.arrow('s1-b2') && getComputedStyle(document.querySelector(t.marker('s1-b2').slice(4, -1) + ' path')).fill === 'rgb(12, 34, 56)'"
check "rgb(...) color: the path stroke in that color" "getComputedStyle(t.el('s1-b2')).stroke === 'rgb(12, 34, 56)'"
js "document.getElementById('topology').style.setProperty('--p8b-path', 'rgb(1, 2, 3)'); topo.updatePath('s1-b2', { color: 'var(--p8b-path)' }); true" >/dev/null
check "var(...) color: the path and its arrow take the variable" \
  "getComputedStyle(t.el('s1-b2')).stroke === 'rgb(1, 2, 3)' && getComputedStyle(document.querySelector(t.marker('s1-b2').slice(4, -1) + ' path')).fill === 'rgb(1, 2, 3)'"
check "a color CSS does not accept throws and changes nothing" \
  "(() => { try { topo.updatePath('s1-b2', { color: 'notacolor', width: 9 }); return false; } catch (e) { return /color must be a CSS color string/.test(e.message) && topo.model.getPath('s1-b2').color === 'var(--p8b-path)' && t.width('s1-b2') === '5px'; } })()"
check "a non-string color throws" "(() => { try { topo.updatePath('s1-b2', { color: 12 }); return false; } catch (e) { return /color must be a CSS color string/.test(e.message); } })()"
js "topo.updatePath('s1-b2', { color: window.p8bColor }); true" >/dev/null

# Back to the defaults (the Defaults button sets the fields to undefined).
ab click "#btn-defaults" >/dev/null
check "Defaults: S2 is 3px, opaque, with an arrow again" "t.width('s2') === '3px' && t.opacity('s2') === '1' && t.arrow('s2')"

# The style survives a re-render and hiding / showing the path.
js "topo.updateDevice('p3', { name: 'P3b' }); topo.showPath('s1-b1', false); topo.showPath('s1-b1', true); true" >/dev/null
check "after a re-render and hide/show s1-b1 keeps its style" "t.width('s1-b1') === '2px' && t.opacity('s1-b1') === '0.7' && t.marker('s1-b1') === null"
check "and s1-b2 too" "t.width('s1-b2') === '5px' && t.opacity('s1-b2') === '0.3' && t.arrow('s1-b2')"

# load() rejects a bad style.
check "load with a bad arrow throws" "(() => {
  const box = document.createElement('div'); box.style.cssText = 'width:200px;height:200px'; document.body.appendChild(box);
  const m = new NetMap({ container: box, layout: 'manual', controls: false });
  const dev = (id) => ({ id, name: id, type: 'router', position: { x: 0, y: 0 } });
  let ok = false;
  try { m.load({ devices: [dev('a')], links: [], paths: [{ id: 'p', links: [], arrow: 'no' }] }); }
  catch (e) { ok = /paths\\[0\\]: arrow must be a boolean/.test(e.message); }
  m.destroy(); box.remove();
  return ok;
})()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab open "$NETMAP_TEST_URL/examples/path-style.html" >/dev/null
  ab wait --fn "window.exampleReady === true" >/dev/null
  ab wait 900 >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
