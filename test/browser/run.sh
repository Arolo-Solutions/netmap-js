#!/usr/bin/env bash
# Runs every browser test (test/browser/*.sh but this file) against a local
# static server, each in its own agent-browser session. Usage:
#   test/browser/run.sh [test ...]     (default: all)
# Needs node, agent-browser and vendor/d3.min.js (make setup).
set -euo pipefail
cd "$(dirname "$0")/../.."

command -v agent-browser >/dev/null || { echo "agent-browser not found" >&2; exit 1; }
[ -f vendor/d3.min.js ] || { echo "vendor/d3.min.js missing: run make setup" >&2; exit 1; }

log=$(mktemp)
node test/serve.mjs 0 >"$log" 2>&1 &
server=$!
trap 'kill $server 2>/dev/null || true; wait $server 2>/dev/null || true; rm -f "$log"' EXIT
for _ in $(seq 50); do grep -q '^http' "$log" && break; sleep 0.1; done
export NETMAP_TEST_URL=$(head -1 "$log")
[ -n "$NETMAP_TEST_URL" ] || { echo "static server did not start" >&2; cat "$log" >&2; exit 1; }

if [ $# -gt 0 ]; then tests=("$@"); else tests=(); for t in test/browser/*.sh; do [ "$t" = test/browser/run.sh ] || [ "$t" = test/browser/lib.sh ] || tests+=("$t"); done; fi

failed=0
for t in "${tests[@]}"; do
  export AGENT_BROWSER_SESSION="netmap-test-$$-$(basename "$t" .sh)"
  if bash "$t"; then echo "ok   $t"; else echo "FAIL $t"; failed=1; fi
  agent-browser close >/dev/null 2>&1 || true
done
exit $failed
