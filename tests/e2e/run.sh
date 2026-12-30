#!/bin/sh
# Runs every test and writes docs/test-report.md. Ends with an error when anything failed.
#   sh tests/e2e/run.sh
# Needs the toolchain of scripts/setup.sh. Installs Playwright into tests/e2e/node_modules, nowhere else.
set -u
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
out="$root/build/e2e-report"
rm -rf "$out"
mkdir -p "$out"

if [ ! -d "$here/node_modules/@playwright/test" ]; then
  (cd "$here" && npm ci --ignore-scripts --no-audit --no-fund --cache "$root/build/npm-cache") || exit 1
fi
(cd "$here" && node report.mjs browsers) || exit 1

# Runs one step, shows its output and keeps it with its exit code.
step() {
  name=$1; shift
  echo "== $name"
  { "$@" 2>&1; echo $? > "$out/$name.code"; } | tee "$out/$name.txt"
}
step build sh "$root/scripts/build.sh"
if [ "$(cat "$out/build.code")" = 0 ]; then
  step sizes node "$root/scripts/sizes.mjs"
  step blood sh "$root/scripts/check.sh"
  step compare node "$root/scripts/compare.mjs"
  cd "$here" && ATLAS_RESULTS="$out/playwright.json" step playwright node node_modules/@playwright/test/cli.js test
fi
cd "$here" && node report.mjs "$out"
