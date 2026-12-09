#!/usr/bin/env bash
# Browser test of examples/fit.html: with autoFit the map is fitted without animation
# from its first frames (no fitToView call in the page); fitToView({animate: false})
# applies the fitted transform at once and interrupts a running animated fit;
# fitToView() still animates; the map is refitted when its container narrows, widens,
# comes back from display: none or the window is resized; a map without autoFit is not;
# destroy() stops the refits; bad options throw.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example fit.html

js "window.t = {
  svg(c = document.getElementById('topology')) { return c.querySelector('svg.netmap-topology'); },
  tr(c) { return d3.zoomTransform(this.svg(c)); },
  // The transform fitToView should give (padding 50, maxScale 4) for the current size.
  expected(c) {
    const s = this.svg(c), b = s.querySelector('.netmap-content').getBBox();
    const w = s.clientWidth, h = s.clientHeight;
    const k = Math.min((w - 100) / b.width, (h - 100) / b.height, 4);
    return { x: w / 2 - (b.x + b.width / 2) * k, y: h / 2 - (b.y + b.height / 2) * k, k };
  },
  // Some marks keep their screen size whatever the zoom, so the content box moves a
  // little once the new zoom is drawn: 0.5% on the scale and 2px on the offsets.
  fitted(c) {
    const a = this.tr(c), e = this.expected(c);
    return Math.abs(a.k - e.k) / e.k < 0.005 && Math.abs(a.x - e.x) < 2 && Math.abs(a.y - e.y) < 2;
  },
  // The drawn transform (the content's transform attribute) is the zoom state.
  drawn(c) {
    const a = this.tr(c), g = this.svg(c).querySelector('.netmap-content').getAttribute('transform') || '';
    return g === 'translate(' + a.x + ',' + a.y + ') scale(' + a.k + ')';
  },
  frames(n) { return new Promise(r => { const f = () => (--n <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); }); },
  zoomed() { document.getElementById('btn-zoom').click(); return !this.fitted(); }
}; true" >/dev/null

# autoFit at start: the page never calls fitToView.
check "autoFit: the map is fitted at start, with no fitToView call in the page" \
  "topo.options.autoFit === true && t.fitted() && t.drawn()"
check "a new autoFit map is already fitted two frames after load(), no transition" "(async () => {
  const a = document.createElement('div'); a.style.cssText = 'position:fixed;left:40px;top:120px;width:500px;height:300px'; document.body.append(a);
  const m = new NetMap({ container: a, layout: 'manual', autoFit: true, controls: false });
  m.load({ devices: [{ id: 'a', name: 'A', type: 'router', position: { x: 0, y: 0 } },
                     { id: 'b', name: 'B', type: 'router', position: { x: 900, y: 500 } }], links: [] });
  await t.frames(2);
  const ok = t.fitted(a) && t.drawn(a) && t.tr(a).k < 1;
  m.destroy(); a.remove();
  return ok;
})()"

# fitToView({animate: false}).
check "the page Zoom in button moves away from the fit (wheel zoom)" "t.zoomed()"
check "fitToView({animate: false}) applies the fitted transform at once (same task)" \
  "(() => { topo.fitToView({ animate: false }); return t.fitted() && t.drawn(); })()"
check "the fit stays (no transition running afterwards)" "(async () => { await new Promise(r => setTimeout(r, 600)); return t.fitted(); })()"

# fitToView() still animates, and animate: false interrupts it.
check "fitToView() animates: not fitted in the same task, fitted after 500 ms" "(async () => {
  t.zoomed();
  topo.fitToView();
  const before = !t.fitted();
  await t.frames(3);
  const midway = !t.fitted();
  await new Promise(r => setTimeout(r, 700));
  return before && midway && t.fitted();
})()"
check "fitToView({animate: false}) interrupts a running animated fit" "(async () => {
  t.zoomed();
  topo.fitToView({ duration: 2000 });
  await t.frames(3);
  topo.fitToView({ animate: false });
  const now = t.fitted();
  await new Promise(r => setTimeout(r, 400));
  return now && t.fitted() && t.drawn();
})()"
check "the control bar Fit button still animates" "(async () => {
  t.zoomed();
  document.querySelector('#topology .netmap-control-btn[title=\"Fit to view\"]').click();
  const before = !t.fitted();
  await new Promise(r => setTimeout(r, 700));
  return before && t.fitted();
})()"

# Refit on container resize (autoFit).
check "narrower container: refitted without animation" "(async () => {
  t.zoomed();
  const w = t.svg().clientWidth;
  document.getElementById('btn-narrow').click();
  await t.frames(2);
  return t.svg().clientWidth < w * 0.8 && t.fitted() && t.drawn();
})()"
check "wider container again: refitted" "(async () => {
  t.zoomed();
  document.getElementById('btn-narrow').click();
  await t.frames(2);
  return t.fitted();
})()"
check "hidden container: no fit while hidden, fitted when shown again" "(async () => {
  t.zoomed();
  const before = t.tr();
  document.getElementById('btn-hide').click();
  await t.frames(2);
  const kept = t.tr().k === before.k && t.tr().x === before.x;
  document.getElementById('btn-hide').click();
  await t.frames(2);
  return kept && t.fitted();
})()"

js "document.getElementById('btn-zoom').click(); true" >/dev/null
ab set viewport 1000 640 >/dev/null
ab wait 300 >/dev/null
check "window resize: refitted to the new size" "t.svg().clientHeight < 600 && t.fitted()"
ab set viewport 1280 800 >/dev/null
ab wait 300 >/dev/null
check "window back to 1280 x 800: refitted" "t.fitted()"
check "the page log has the container sizes" "fitLog.filter(l => l.startsWith('container ')).length >= 5"

# Without autoFit, and destroy().
check "without autoFit a resize does not refit; destroy() stops the refits" "(async () => {
  const mk = (opts) => {
    const a = document.createElement('div'); a.style.cssText = 'position:fixed;left:40px;top:120px;width:500px;height:300px'; document.body.append(a);
    const m = new NetMap({ container: a, layout: 'manual', controls: false, ...opts });
    m.load({ devices: [{ id: 'a', name: 'A', type: 'router', position: { x: 0, y: 0 } },
                       { id: 'b', name: 'B', type: 'router', position: { x: 400, y: 200 } }], links: [] });
    return { a, m };
  };
  const plain = mk({});
  await t.frames(2);
  plain.m.fitToView({ animate: false });
  const fittedFirst = t.fitted(plain.a);
  plain.a.style.width = '250px';
  await t.frames(2);
  const notRefit = !t.fitted(plain.a);
  plain.m.destroy(); plain.a.remove();

  const auto = mk({ autoFit: true });
  await t.frames(2);
  const autoFirst = t.fitted(auto.a);
  const errors = [];
  const onError = (e) => errors.push(e.message);
  window.addEventListener('error', onError);
  auto.m.destroy();
  auto.a.style.width = '250px';
  await t.frames(3);
  window.removeEventListener('error', onError);
  auto.a.remove();
  return fittedFirst && notRefit && autoFirst && errors.length === 0;
})()"

# Bad options.
check "fitToView with a bad animate value throws a TypeError" \
  "(() => { try { topo.fitToView({ animate: 'no' }); return false; } catch (e) { return e instanceof TypeError; } })()"
check "a bad autoFit option throws a TypeError" \
  "(() => { try { new NetMap({ container: document.createElement('div'), autoFit: 1 }); return false; } catch (e) { return e instanceof TypeError; } })()"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  js "document.getElementById('btn-narrow').click(); true" >/dev/null
  ab wait 300 >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
  js "document.getElementById('btn-narrow').click(); true" >/dev/null
fi
