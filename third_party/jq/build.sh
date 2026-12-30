#!/bin/sh
# Builds page/jq.wasm from the release of jq and glue.c, with the clang and the C library of the
# wasi-sdk that scripts/setup.sh has fetched. Needed only when jq or glue.c changes: the result is
# kept in the repository. The same input gives the same bytes.
set -eu

VERSION=1.8.2
SHA256=71b8d6e8f5fe81f6c6d0d110e3892251f6ce76ed095abd315e26e6e1193af3af

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
tc="$root/.toolchain"
work="$root/build/jq"
mkdir -p "$work" "$here/page"
cd "$work"

tar="jq-$VERSION.tar.gz"
[ -f "$tar" ] || curl -fL --progress-bar -o "$tar" "https://github.com/jqlang/jq/releases/download/jq-$VERSION/$tar"
echo "$SHA256  $tar" | shasum -a 256 -c - >/dev/null || { echo "SHA-256 of $tar does not match the pinned value." >&2; exit 1; }
rm -rf "jq-$VERSION" made
tar -xzf "$tar"
sdk=$(basename "$tc"/dl/wasi-sdk-*.tar.gz .tar.gz)
[ -d "$sdk" ] || tar -xzf "$tc/dl/$sdk.tar.gz" "$sdk/share/wasi-sysroot/include/wasm32-wasip1" "$sdk/share/wasi-sysroot/lib/wasm32-wasip1"
sysroot="$work/$sdk/share/wasi-sysroot"

# What configure would make.
mkdir -p made/src
od -v -A n -t u1 "jq-$VERSION/src/builtin.jq" | sed -e 's/  */ /g' -e 's/^ //' -e '/^ *$/d' -e 's/ *$/,/' -e 's/ /,/g' > made/src/builtin.inc
printf '#define JQ_CONFIG ""\n' > made/src/config_opts.inc
printf '#define %s 1\n' HAVE_ALLOCA HAVE_ALLOCA_H HAVE_STDINT_H HAVE_INTTYPES_H HAVE_SYS_TIME_H HAVE_SYS_TYPES_H HAVE_UNISTD_H > made/config.h
printf '#define SIZEOF_%s\n' 'INT 4' 'LONG 4' 'LONG_LONG 8' 'VOIDP 4' >> made/config.h
# Every function of the C library that jq can offer is there.
has=$(cat "jq-$VERSION/src/libm.h" "jq-$VERSION/src/builtin.c" | grep -o 'HAVE_[A-Z0-9_]*' | grep -v -x -e HAVE___EXP10 -e HAVE_TM___TM_GMT_OFF | sort -u | sed 's/.*/-D&=1/')

cc() { "$tc/wasi/bin/clang" --target=wasm32-wasip1 --sysroot="$sysroot" -std=gnu11 -flto -w -D_GNU_SOURCE -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_GETPID "$@"; }
# What runs for every value is made fast, the rest small.
size() { case $1 in execute|jv|jv_a*|jv_dtoa*|jv_p*|jv_unicode|dec*|regexec) echo -O2 ;; *) echo -Oz ;; esac; }
in="-Imade -Ijq-$VERSION/src -Ijq-$VERSION -Ijq-$VERSION/vendor -Ijq-$VERSION/vendor/oniguruma/src"
own="$has -DHAVE_MEMMEM=1 -DHAVE_GETENTROPY=1 -DHAVE_ATEXIT=1 -DHAVE_PTHREAD_ONCE=1 -DHAVE_PTHREAD_KEY_CREATE=1 -DUSE_DECNUM=1 -DIEEE_8087=1 -Dgamma=lgamma"
for f in builtin bytecode compile execute jv jv_alloc jv_aux jv_dtoa jv_dtoa_tsd jv_file jv_parse jv_print jv_unicode lexer linker locfile parser util; do
  # shellcheck disable=SC2086
  cc "$(size $f)" $own '-DVERSION="'$VERSION'"' $in -c "jq-$VERSION/src/$f.c" -o "made/$f.o"
done
for f in decContext decNumber; do cc -O2 $in -c "jq-$VERSION/vendor/decNumber/$f.c" -o "made/$f.o"; done
# Of the regular expressions only what UTF-8 needs.
for f in regparse regcomp regexec regenc regerror regext regsyntax regtrav regversion st unicode unicode_unfold_key unicode_fold1_key unicode_fold2_key unicode_fold3_key ascii utf8 onig_init; do
  cc "$(size $f)" -DHAVE_CONFIG_H $in -c "jq-$VERSION/vendor/oniguruma/src/$f.c" -o "made/onig_$f.o"
done
cc -O2 $in -c "$here/glue.c" -o made/glue.o
cc -O2 -mexec-model=reactor -o "$here/page/jq.wasm" made/*.o -lwasi-emulated-signal -lwasi-emulated-getpid \
  -Wl,--stack-first -Wl,-z,stack-size=8388608 -Wl,--import-memory -Wl,--max-memory=4294967296 -Wl,--gc-sections -Wl,-s -Wl,-Map=made/map.txt
node "$here/ranges.mjs" made/map.txt "$here/page/jq.wasm"
ls -l "$here/page/jq.wasm" | awk '{print "third_party/jq/page/jq.wasm", $5, "bytes"}'
