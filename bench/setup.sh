#!/bin/sh
# Gets everything the comparison needs into one work folder: JSON Crack at a pinned commit, built
# twice, the text editor it normally loads from unpkg.com, and the test files.
# Usage: sh bench/setup.sh            The folder is build/bench-work, or $BENCH_WORK.
# Needs git, curl, Node with corepack, about 5 GB of disk and the network. Installs nothing outside
# the folder. The code of others runs in a sandbox that can write only there and to temporary folders.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
W=${BENCH_WORK:-$root/build/bench-work}
mkdir -p "$W/files" "$W/monaco"
W=$(cd "$W" && pwd -P)

CRACK=bf642ceb1a49fdf87a800c1c86c181b61f1d6499   # 13 December 2026

# get URL FILE SHA256
get() {
  if echo "$3  $2" | shasum -a 256 -c - >/dev/null 2>&1; then echo "have   $(basename "$2")"; return; fi
  echo "fetch  $(basename "$2")"
  curl -fsSL -o "$2.part" "$1"
  echo "$3  $2.part" | shasum -a 256 -c - >/dev/null 2>&1 || { rm -f "$2.part"; echo "SHA-256 of $2 is not the pinned one." >&2; exit 1; }
  mv "$2.part" "$2"
}
raw=https://raw.githubusercontent.com
get $raw/vega/vega-datasets/d6242eb1a61366ad9a1ff8ad6b7a50680bf3d171/data/cars.json "$W/files/cars.json" f686a53678b21f4231e2f6a5ba7ce5761d9d39204fccdea1caa29fb8c460e319
get $raw/vega/vega-datasets/d6242eb1a61366ad9a1ff8ad6b7a50680bf3d171/data/movies.json "$W/files/movies.json" e63c499759e3b07b49563e036f55290f87feb56def8703ec049ca305ab1523d3
get $raw/miloyip/nativejson-benchmark/478d5727c2a4048e835a29c65adecc7d795360d5/data/citm_catalog.json "$W/files/citm_catalog.json" a73e7a883f6ea8de113dff59702975e60119b4b58d451d518a929f31c92e2059
get $raw/github/rest-api-description/969698b2f8d0d511d3ed208a3868d0772d4f5df6/descriptions/api.github.com/api.github.com.json "$W/files/github-api.json" 4dce9e1717057156657c7206ad42bff60f6ca1e6982a4525d75ad5fcc2f1ceb3
BENCH_WORK="$W" node "$root/bench/make-files.mjs" 100 1000 1500 10000 50000 100000

get https://registry.npmjs.org/monaco-editor/-/monaco-editor-0.55.1.tgz "$W/monaco.tgz" eec3721fb6b1dc5a0bd1a73e38a5eb5d0c3791af684f7d2571efb90ad8634871
[ -d "$W/monaco/min" ] || tar -xzf "$W/monaco.tgz" -C "$W/monaco" --strip-components 1 package/min

# Every cache stays in the work folder too.
export COREPACK_HOME="$W/cache/corepack" npm_config_cache="$W/cache/npm" npm_config_store_dir="$W/cache/pnpm-store"
export XDG_CACHE_HOME="$W/cache/xdg" XDG_DATA_HOME="$W/cache/xdg-data" XDG_STATE_HOME="$W/cache/xdg-state" XDG_CONFIG_HOME="$W/cache/xdg-config"
export npm_config_ignore_scripts=true NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1
mkdir -p "$W/cache"
# The build fetches its fonts from Google, so the network stays open; private folders stay shut.
cat > "$W/sandbox.sb" <<SB
(version 1)
(allow default)
(deny file-write*)
(allow file-write* (subpath "$W") (subpath "/private/tmp") (subpath "/private/var/folders") (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper") (regex #"^/dev/fd"))
(deny file-read* (subpath "$HOME/.ssh") (subpath "$HOME/.aws") (subpath "$HOME/.config") (subpath "$HOME/.claude"))
SB
boxed() { sandbox-exec -f "$W/sandbox.sb" "$@"; }

# build FOLDER LIMIT
build() {
  if [ -f "$W/$1/apps/www/out/editor.html" ]; then echo "have   $1"; return; fi
  if [ ! -d "$W/$1/.git" ]; then
    git init -q "$W/$1"
    git -C "$W/$1" fetch -q --depth 1 https://github.com/AykutSarac/jsoncrack.com "$CRACK"
    git -C "$W/$1" checkout -q FETCH_HEAD
  fi
  # The limit is read when the site is built.
  sed -i '' "s/^NEXT_PUBLIC_NODE_LIMIT=.*/NEXT_PUBLIC_NODE_LIMIT=$2/" "$W/$1/apps/www/.env"
  grep NODE_LIMIT "$W/$1/apps/www/.env"
  (cd "$W/$1" && boxed corepack pnpm install --frozen-lockfile --ignore-scripts && boxed corepack pnpm turbo run build --filter=www)
}
build jc 1200
build jc-raised 1000000000
echo "ready in $W"
