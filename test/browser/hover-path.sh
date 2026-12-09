#!/usr/bin/env bash
# Browser test of examples/hover-path.html: hovering a row of the SID table (real pointer)
# calls hoverPath with every ECMP branch of the segment, drawn in the same hovered style as
# the pointer on the path; leaving the row calls clearHoverPath. Hovering a branch on the
# map hovers the whole segment. hoverPath emits no event and shows no tooltip, survives a
# re-render, and does not cancel the pointer hover.
# Run through test/browser/run.sh. NETMAP_SCREENSHOT=<file> saves a screenshot.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

open_example hover-path.html
ab wait 900 >/dev/null   # initial fitToView animation

js "window.t = {
  path(id) { return document.querySelector('.netmap-path[data-id=\"' + id + '\"]') || [...document.querySelectorAll('.netmap-path')].find(e => d3.select(e).datum().id === id); },
  width(id) { return getComputedStyle(this.path(id)).strokeWidth; },
  hovered() { return [...document.querySelectorAll('.netmap-path-hovered')].map(e => d3.select(e).datum().id).sort().join(','); },
  row() { const r = document.querySelector('#sids tr.hovered'); return r ? r.dataset.segment : ''; },
  tooltip() { return getComputedStyle(document.querySelector('.netmap-tooltip')).display; },
  mid(id) {
    const p = this.path(id);
    const q = p.getPointAtLength(p.getTotalLength() / 4).matrixTransform(p.getScreenCTM());
    return Math.round(q.x) + ' ' + Math.round(q.y);
  }
}; true" >/dev/null

check "no path hovered at start, paths 3px" "t.hovered() === '' && t.width('s1') === '3px'"

# Pointer reference: the hovered style the pointer gives (5px).
read -r x y <<<"$(js "t.mid('s1')" | tr -d '"')"
ab mouse move "$x" "$y" >/dev/null
check "the pointer on S1 hovers it (5px)" "t.hovered() === 's1' && t.width('s1') === '5px' && t.row() === 'S1'"
js "window.pointerWidth = t.width('s1'); window.pointerFilter = getComputedStyle(t.path('s1')).filter; true" >/dev/null
ab mouse move 5 5 >/dev/null
check "leaving S1 clears it" "t.hovered() === '' && t.row() === ''"

# Real hover on a table row: hoverPath with both ECMP branches.
js "hoverLog.splice(0); true" >/dev/null
ab hover "#row-S2" >/dev/null
check "hovering the S2 row hovers both branches" "t.hovered() === 's2a,s2b' && JSON.stringify(topo.getHoveredPaths()) === '[\"s2a\",\"s2b\"]'"
check "same style as the pointer" "t.width('s2a') === pointerWidth && t.width('s2b') === pointerWidth && getComputedStyle(t.path('s2b')).filter === pointerFilter"
check "the other paths keep their style" "t.width('s1') === '3px' && t.width('s3') === '3px'"
check "no event and no tooltip from hoverPath" "hoverLog.length === 0 && t.tooltip() === 'none'"

ab hover "#row-S3" >/dev/null
check "moving to the S3 row replaces the hover" "t.hovered() === 's3'"
ab mouse move 5 5 >/dev/null
check "leaving the table clears the hover" "t.hovered() === '' && topo.getHoveredPaths().length === 0"

# Pointer on one branch of S2: the page hovers the whole segment.
read -r x y <<<"$(js "t.mid('s2b')" | tr -d '"')"
ab mouse move "$x" "$y" >/dev/null
check "the pointer on one branch hovers both" "t.hovered() === 's2a,s2b' && t.row() === 'S2'"
check "path:hover emitted once" "hoverLog.join() === 'path:hover s2b'"
js "topo.clearHoverPath(); true" >/dev/null
check "clearHoverPath keeps the pointer hover" "t.hovered() === 's2b'"
ab mouse move 5 5 >/dev/null
check "leaving the branch clears everything" "t.hovered() === ''"

# hoverPath survives a re-render; unknown ids are ignored.
ab click "#btn-hover" >/dev/null
js "topo.updateDevice('r5', { name: 'R5b' }); true" >/dev/null
check "the hover survives a re-render" "t.hovered() === 's3' && t.width('s3') === '5px'"
js "topo.hoverPath(['ghost', 's1']); true" >/dev/null
check "unknown ids are ignored" "t.hovered() === 's1'"
ab click "#btn-clear" >/dev/null
check "clearHoverPath clears it" "t.hovered() === ''"

if [ -n "${NETMAP_SCREENSHOT:-}" ]; then
  ab hover "#row-S2" >/dev/null
  ab screenshot "$NETMAP_SCREENSHOT" >/dev/null
fi
