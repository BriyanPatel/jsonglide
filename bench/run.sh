#!/bin/sh
# The whole comparison, about two hours. Close everything else first and keep the machine on mains power.
# Before it: sh scripts/build.sh and sh bench/setup.sh. Playwright comes from tests/e2e.
set -eu
cd "$(dirname "$0")"
work=${BENCH_WORK:-$(cd .. && pwd)/build/bench-work}
f="$work/files"
node check-js-core.mjs "$f"/shop-1000.json "$f"/cars.json "$f"/movies.json "$f"/shop-10000.json "$f"/citm_catalog.json "$f"/shop-50000.json "$f"/shop-100000.json "$f"/github-api.json
caffeinate -dims node core.mjs 7
caffeinate -dims node compare.mjs 5   # stopped half-way? RESUME=1 node compare.mjs 5
caffeinate -dims node largest.mjs 5 crack:shop:1200 crack:shop:1201 raised:shop:1580 raised:shop:1600 raised:first:2500 raised:first:2700 atlas:shop:1000000 atlas:shop:3800000 atlas:shop:4100000
caffeinate -dims node widget.mjs 5
node size.mjs
node summary.mjs
