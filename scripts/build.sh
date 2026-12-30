#!/bin/sh
# Builds the core and then the page: dist/index.html.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sh "$here/core.sh"
node "$here/build.mjs"
