#!/bin/sh
# Runs the core's tests, then type-checks and lints it.
set -eu
. "$(dirname "$0")/env.sh"
"$blood" test "$@"
"$blood" check
"$blood" lint
