#!/bin/sh
# Puts a pinned Blood compiler and a pinned wasm linker into ./.toolchain.
# Nothing is installed outside this folder. Every download is checked by SHA-256.
set -eu

BLOOD_VERSION=0.0.26
BLOOD_SHA256=d057a989731a975d68da322a5cee546b72dff5a0553ae9a7df0bf3cdbe2bf028
# 33 is the last wasi-sdk with LLVM 22. Blood warns that Clang 23.1.6 (in 34 and 35) can miscompile
# vectorised loops, and the linker optimises too, so the newer ones are left out on purpose.
WASI_VERSION=33
WASI_SHA256=85c997a2665ead91673b5bb88b7d0df3fc8900df3bfa244f720d478187bbdc78

if [ "$(uname -sm)" != "Darwin arm64" ]; then
  echo "setup.sh only knows the macOS arm64 archives. Your machine is $(uname -sm)." >&2
  exit 1
fi

root=$(cd "$(dirname "$0")/.." && pwd)
tc="$root/.toolchain"
dl="$tc/dl"
mkdir -p "$dl"

# fetch URL FILE SHA256: download once, verify always.
fetch() {
  if [ -f "$dl/$2" ] && echo "$3  $dl/$2" | shasum -a 256 -c - >/dev/null 2>&1; then
    echo "have   $2"
    return
  fi
  echo "fetch  $2"
  curl -fL --progress-bar -o "$dl/$2.part" "$1"
  if ! echo "$3  $dl/$2.part" | shasum -a 256 -c - >/dev/null 2>&1; then
    rm -f "$dl/$2.part"
    echo "SHA-256 of $2 does not match the pinned value. Nothing was unpacked." >&2
    exit 1
  fi
  mv "$dl/$2.part" "$dl/$2"
}

blood_tar="blood-$BLOOD_VERSION-macos-arm64.tar.gz"
wasi_dir="wasi-sdk-$WASI_VERSION.0-arm64-macos"
fetch "https://github.com/anomalyco/blood/releases/download/v$BLOOD_VERSION/$blood_tar" "$blood_tar" "$BLOOD_SHA256"
fetch "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-$WASI_VERSION/$wasi_dir.tar.gz" "$wasi_dir.tar.gz" "$WASI_SHA256"

if [ ! -x "$tc/blood-$BLOOD_VERSION/blood" ]; then
  echo "unpack blood $BLOOD_VERSION"
  tmp=$(mktemp -d "$tc/unpack.XXXXXX")
  tar -xzf "$dl/$blood_tar" -C "$tmp"
  mv "$tmp" "$tc/blood-$BLOOD_VERSION"
fi

# Only the linker, its compiler driver and the libraries they load are unpacked from wasi-sdk.
if [ ! -x "$tc/wasi-$WASI_VERSION/bin/wasm-ld" ]; then
  echo "unpack wasm-ld (wasi-sdk $WASI_VERSION)"
  tmp=$(mktemp -d "$tc/unpack.XXXXXX")
  tar -xzf "$dl/$wasi_dir.tar.gz" -C "$tmp" --strip-components 1 \
    "$wasi_dir/bin/lld" "$wasi_dir/bin/wasm-ld" "$wasi_dir/bin/clang" "$wasi_dir/bin/clang-$(tar -tzf "$dl/$wasi_dir.tar.gz" | sed -n 's|.*/bin/clang-\([0-9][0-9]*\)$|\1|p')" \
    "$wasi_dir/lib/*.dylib" "$wasi_dir/lib/clang"
  mv "$tmp" "$tc/wasi-$WASI_VERSION"
fi

ln -sfn "blood-$BLOOD_VERSION" "$tc/blood"
ln -sfn "wasi-$WASI_VERSION" "$tc/wasi"
BLOOD_TOOLCHAIN=local "$tc/blood/blood" --version
"$tc/wasi/bin/wasm-ld" --version
