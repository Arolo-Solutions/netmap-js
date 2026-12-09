#!/usr/bin/env bash
# Browser test of examples/controls-position.html: the option controlsPosition puts the
# control bar 10px from the two edges of its corner of the container; the page buttons
# (setControlsPosition) move it to each corner; the metric dropdown opens inside the
# container in every corner; bad values throw; a new map is top-left by default, honours
# the option, has no bar with controls: false, and destroy() removes the bar.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example controls-position.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  bar() { return document.querySelector('#topology .netmap-controls'); },
  // Gaps between the bar and the container edges, in px: {top, right, bottom, left}.
  gaps(c = document.getElementById('topology')) {
    const b = c.querySelector('.netmap-controls').getBoundingClientRect(), r = c.getBoundingClientRect();
    return { top: Math.round(b.top - r.top), right: Math.round(r.right - b.right),
             bottom: Math.round(r.bottom - b.bottom), left: Math.round(b.left - r.left) };
  },
  at(corner, c) {
    const g = this.gaps(c), [v, h] = corner.split('-');
    return g[v] === 10 && g[h] === 10 && g.top >= 0 && g.right >= 0 && g.bottom >= 0 && g.left >= 0;
  },
  inside(el) {
    const b = el.getBoundingClientRect(), r = document.getElementById('topology').getBoundingClientRect();
    return b.width > 0 && b.height > 0 && b.left >= r.left && b.right <= r.right && b.top >= r.top && b.bottom <= r.bottom;
  },
  dropdown() { return document.querySelector('#topology .netmap-dropdown.open'); },
  pressed() { return [...document.querySelectorAll('.controls button[aria-pressed=\"true\"]')].map(b => b.dataset.position).join(','); }
}; true" >/dev/null

xy() { js "(() => { const p = $1; return Math.round(p.x) + ' ' + Math.round(p.y); })()" | tr -d '"'; }

# The option.
check "option controlsPosition 'top-right': getControlsPosition() and data-position" \
  "topo.getControlsPosition() === 'top-right' && t.bar().dataset.position === 'top-right'"
check "the bar is 10px from the top and right edges of the map" "t.at('top-right')"
check "the bar is drawn above the map (topmost element at its centre)" "(() => {
  const b = t.bar().getBoundingClientRect();
  return t.bar().contains(document.elementFromPoint(b.left + b.width / 2, b.top + 8));
})()"

# Each corner through the page buttons, with a real click on the metric dropdown.
for corner in top-left bottom-left bottom-right top-right; do
  ab click ".controls button[data-position=\"$corner\"]" >/dev/null
  check "setControlsPosition('$corner'): position, data-position, page state" \
    "topo.getControlsPosition() === '$corner' && t.bar().dataset.position === '$corner' && t.pressed() === '$corner'"
  check "$corner: the bar is 10px from the two edges of its corner" "t.at('$corner')"
  read -r x y <<<"$(xy "(() => { const r = t.bar().querySelector('.netmap-control-dropdown .netmap-control-btn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()")"
  click_at "$x" "$y"
  check "$corner: the metric dropdown opens inside the map" "t.dropdown() && t.inside(t.dropdown())"
  check "$corner: the dropdown lists None, IGP and DELAY" \
    "[...t.dropdown().querySelectorAll('.netmap-dropdown-item')].map(l => l.textContent.trim()).join(',') === 'None,IGP,DELAY'"
  if [ "$corner" = bottom-right ]; then
    if [ -n "${NETMAP_SCREENSHOT:-}" ]; then ab screenshot "$NETMAP_SCREENSHOT" >/dev/null; fi
  fi
  click_at 5 60
  check "$corner: a click outside closes the dropdown" "!t.dropdown()"
done

check "the bar was moved, not duplicated" "document.querySelectorAll('#topology .netmap-controls').length === 1"
check "the log has the four moves" "positionLog.length === 4"

# Bad values.
check "setControlsPosition with a bad value throws a TypeError and keeps the corner" \
  "(() => { try { topo.setControlsPosition('center'); return false; } catch (e) { return e instanceof TypeError && topo.getControlsPosition() === 'top-right' && t.bar().dataset.position === 'top-right'; } })()"
check "a bad option throws a TypeError" \
  "(() => { try { new NetMap({ container: document.createElement('div'), controlsPosition: 'middle' }); return false; } catch (e) { return e instanceof TypeError; } })()"

# A second map: default, option, controls: false, destroy().
check "a new map: top-left by default, the option honoured, no bar with controls false, destroy() removes it" "(() => {
  const a = document.createElement('div'); a.style.cssText = 'position:fixed;left:40px;top:120px;width:400px;height:300px'; document.body.append(a);
  const data = { devices: [{ id: 'a', name: 'A', type: 'router', position: { x: 0, y: 0 } }], links: [] };
  const m1 = new NetMap({ container: a, layout: 'manual' }); m1.load(data);
  const def = m1.getControlsPosition() === 'top-left' && t.at('top-left', a);
  m1.destroy();
  const m2 = new NetMap({ container: a, layout: 'manual', controlsPosition: 'bottom-left' }); m2.load(data);
  const opt = t.at('bottom-left', a);
  m2.destroy();
  const gone = !a.querySelector('.netmap-controls');
  const m3 = new NetMap({ container: a, layout: 'manual', controls: false }); m3.load(data);
  m3.setControlsPosition('bottom-right');
  const none = !a.querySelector('.netmap-controls') && m3.getControlsPosition() === 'bottom-right';
  m3.destroy(); a.remove();
  return def && opt && gone && none;
})()"
