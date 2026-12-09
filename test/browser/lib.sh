# Helpers for the browser tests. Sourced by test/browser/<page>.sh.
# NETMAP_TEST_URL and AGENT_BROWSER_SESSION are set by run.sh.

ab() { agent-browser "$@"; }

# js <expr>: evaluates <expr> in the page and prints the result (JSON for objects).
js() { agent-browser eval "$1"; }

# check <description> <js boolean expression, or a promise of one (awaited)>
check() {
  local out
  out=$(agent-browser eval "Promise.resolve($2).then(v => !!v)" 2>&1 | tail -1)
  if [ "$out" = "true" ]; then
    echo "  pass: $1"
  else
    echo "  FAIL: $1 (got: $out)" >&2
    return 1
  fi
}

# open_example <file in examples/>: opens it and waits for window.exampleReady.
open_example() {
  ab set viewport 1280 800 >/dev/null
  ab open "$NETMAP_TEST_URL/examples/$1" >/dev/null
  ab wait --fn "window.exampleReady === true" >/dev/null 2>&1 || ab wait 1000 >/dev/null
  check "page $1 is ready" "window.exampleReady === true"
}

# click_at <x> <y> [button]: a real mouse click at viewport coordinates.
click_at() {
  ab mouse move "$1" "$2" >/dev/null
  ab mouse down "${3:-left}" >/dev/null
  ab mouse up "${3:-left}" >/dev/null
}
