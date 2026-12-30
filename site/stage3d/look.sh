#!/bin/sh
# Builds the page and photographs the opening: sh stage3d/look.sh <folder> world@1.1 top:390 ...
cd "$(dirname "$0")/.." && out=$1 && shift
npx vite build --outDir dist --logLevel warn </dev/null || exit 1
node scripts/look.mjs --dist=dist --port=4411 --out="$out" "$@"
