#!/bin/sh
# Join the page parts in src/ into one file, check the script, and refresh the local test page.
# Usage: sh build.sh   (from anywhere)
# Output: dist/index.html (the page you publish) and dev/index.html (the same page wired to a fake runtime).
set -e
D=$(cd "$(dirname "$0")" && pwd)
S=$D/src
mkdir -p "$D/dist"
cat "$S/p1-head.html" "$S/p2-body.html" "$S/p2b-sprite.html" \
    "$S/p3-core.js" "$S/p4-tasks.js" "$S/p5a-runs.js" "$S/p5c-iconnames.js" "$S/p5d-icons.js" \
    "$S/p5e-asks.js" "$S/p5f-pics.js" "$S/p5g-call.js" "$S/p5b-views.js" "$S/p6-plan-boot.js" > "$D/dist/index.html"

# Syntax-check the joined script when Node.js is installed.
if command -v node >/dev/null 2>&1; then
  TMP=$(mktemp -d "${TMPDIR:-/tmp}/mairu-check.XXXXXX")
  trap 'rm -rf "$TMP"' EXIT
  sed -n '/^<script>$/,/^<\/script>$/p' "$D/dist/index.html" | sed '1d;$d' > "$TMP/page.js"
  node --check "$TMP/page.js"
else
  echo "node not found: skipped the syntax check"
fi

# The local test page: the built page plus dev/stub.js, which stands in for the Claude Artifacts runtime.
{
  printf '<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">'
  printf '<style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0;padding:0;font:14px system-ui}img{max-width:100%%}[hidden]{display:none!important}</style>'
  printf '<script src="stub.js"></script></head><body>\n'
  sed '1{/^<!DOCTYPE/d;}' "$D/dist/index.html"
  printf '\n</body></html>'
} > "$D/dev/index.html"
echo "OK: dist/index.html, dev/index.html"
