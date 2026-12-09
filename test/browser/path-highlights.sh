#!/usr/bin/env bash
# Browser test of examples/path-highlights.html: several paths highlighted at once, each in
# its own color (link lines, devices); ticking and unticking a segment (real clicks) adds or
# removes its paths without touching the others; a shared link takes the color of the last
# highlight; highlightPath still replaces everything; highlightLink stacks on top; the
# highlights survive a re-render and follow removed links.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example path-highlights.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  link(id) { return document.querySelector('.netmap-link[data-id=\"' + id + '\"]'); },
  dev(id) { return document.querySelector('.netmap-device[data-id=\"' + id + '\"]'); },
  stroke(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-source')).stroke; },
  strokeT(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-target')).stroke; },
  width(id) { return getComputedStyle(this.link(id).querySelector('.netmap-link-line-source')).strokeWidth; },
  links() { return [...document.querySelectorAll('.netmap-link-highlighted')].map(e => e.dataset.id).sort().join(','); },
  devs() { return [...document.querySelectorAll('.netmap-device-highlighted')].map(e => e.dataset.id).sort().join(','); },
  ids() { return topo.getPathHighlights().map(h => h.id).join(','); }
}; true" >/dev/null

ORANGE='rgb(232, 89, 12)'
GREEN='rgb(47, 158, 68)'
PURPLE='rgb(156, 54, 181)'
PINK='rgb(194, 37, 92)'
CYAN='rgb(16, 152, 173)'

check "nothing highlighted at start" "t.links() === '' && t.devs() === '' && t.ids() === ''"

# Real clicks on the segment checkboxes: highlightPaths per segment.
ab click "#seg-S1" >/dev/null
ab click "#seg-S2" >/dev/null
check "S1 and S2 (both ECMP branches) highlighted" "t.ids() === 's1,s2a,s2b' && t.links() === 'l12,l23,l24,l35,l45'"
check "each segment in its own color, both halves of the link" "t.stroke('l12') === '$ORANGE' && t.strokeT('l12') === '$ORANGE' && t.stroke('l23') === '$GREEN' && t.stroke('l45') === '$GREEN'"
check "highlighted links are drawn 4px wide" "t.width('l12') === '4px' && t.width('l56') === '2px'"
check "the devices on the highlights are marked" "t.devs() === 'r1,r2,r3,r4,r5'"
check "path:highlight emitted once per path" "highlightLog.join() === 's1,s2a,s2b'"

ab click "#seg-S3" >/dev/null
check "adding S3 does not touch S1 and S2" "t.stroke('l56') === '$PURPLE' && t.stroke('l12') === '$ORANGE' && t.stroke('l35') === '$GREEN'"

# Untick S2: its two branches go, S1 and S3 stay.
ab click "#seg-S2" >/dev/null
check "unhighlightPath removes S2 only" "t.ids() === 's1,s3' && t.links() === 'l12,l56'"
check "S2 links are back to the default color" "t.stroke('l23') !== '$GREEN' && t.width('l23') === '2px'"
check "R3 and R4 are no longer marked" "t.devs() === 'r1,r2,r5,r6'"

# A shared link takes the color of the last highlight, and falls back when it goes.
ab click "#seg-Tail" >/dev/null
check "the shared link l56 takes the last highlight's color" "t.stroke('l56') === '$PINK' && t.stroke('l45') === '$PINK'"
ab click "#seg-Tail" >/dev/null
check "removing it gives l56 back to S3" "t.stroke('l56') === '$PURPLE' && t.links() === 'l12,l56'"

# Re-render (device rename) keeps the highlights.
js "topo.updateDevice('r2', { name: 'R2b' }); true" >/dev/null
check "the highlights survive a re-render" "t.stroke('l12') === '$ORANGE' && t.stroke('l56') === '$PURPLE'"

# highlightLink stacks on top and clears on its own.
ab click "#btn-link" >/dev/null
check "highlightLink on top of S3" "t.stroke('l56') === '$CYAN' && t.ids() === 's1,s3'"
js "topo.clearLinkHighlights(); true" >/dev/null
check "clearLinkHighlights leaves the paths" "t.stroke('l56') === '$PURPLE' && t.stroke('l12') === '$ORANGE'"

# highlightPath keeps its old behavior: one highlight, the default color.
ab click "#btn-single" >/dev/null
check "highlightPath replaces every highlight" "t.ids() === 's2a' && t.links() === 'l23,l35' && t.stroke('l23') === 'rgb(255, 102, 0)'"
check "the checkboxes follow (none fully on)" "!document.getElementById('seg-S1').checked && !document.getElementById('seg-S2').checked"

# Removed links leave the highlights.
ab click "#btn-all" >/dev/null
js "topo.removeLink('l35'); true" >/dev/null
check "a removed link leaves the highlight, the rest stays" "t.links() === 'l12,l23,l24,l45,l56' && t.stroke('l24') === '$GREEN'"

ab click "#btn-clear" >/dev/null
check "clearPathHighlights clears every highlight" "t.links() === '' && t.devs() === '' && t.ids() === ''"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab open "$NETMAP_TEST_URL/examples/path-highlights.html" >/dev/null
  ab wait --fn "window.exampleReady === true" >/dev/null
  ab wait 900 >/dev/null
  ab click "#btn-all" >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
