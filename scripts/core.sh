#!/bin/sh
# Builds the Blood core to build/atlas.wasm, and every package in parts/ to build/parts/<name>.wasm
# (release, optimised). `core.sh DIR` builds only the packages in DIR/parts, for tests.
# With --emit-header the compiler keeps every @export of a package.
set -eu
from=${1:-}
[ -z "$from" ] || from=$(cd "$from" && pwd)
. "$(dirname "$0")/env.sh"
mkdir -p "$root/build/parts"
make() {
  # `Built small.` in package.blood asks for less code instead of the fastest.
  if grep -q '^///.*Built small\.' "$1/package.blood"; then size="--opt z"; else size=; fi
  (cd "$1" && BLOOD_CC="$tc/wasi/bin/clang" "$blood" build . -o "$2" $size \
    --emit cdylib --target wasm32-unknown-unknown --emit-header "$root/build/exports.h")
  ls -l "$2" | awk -v name="${2#"$root/"}" '{print name, $5, "bytes"}'
}
[ -n "$from" ] || make "$root/core" "$root/build/atlas.wasm"
for part in "${from:-$root}"/parts/*/package.blood; do
  [ -f "$part" ] || continue
  part=$(dirname "$part")
  make "$part" "$root/build/parts/$(basename "$part").wasm"
done
