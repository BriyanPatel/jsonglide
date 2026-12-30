# Sourced by the other scripts. Keeps every cache of the compiler inside .toolchain.
root=$(cd "$(dirname "$0")/.." && pwd)
tc="$root/.toolchain"
if [ ! -x "$tc/blood/blood" ]; then
  echo "The toolchain is missing. Run ./scripts/setup.sh first." >&2
  exit 1
fi
export BLOOD_TOOLCHAIN=local
export BLOOD_OFFLINE=1
export BLOOD_WASM_LD="$tc/wasi/bin/wasm-ld"
export BLOOD_PKG_CACHE="$tc/pkgs"
export XDG_CACHE_HOME="$tc/cache"
blood="$tc/blood/blood"
cd "$root/core"
