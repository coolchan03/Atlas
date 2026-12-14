#!/usr/bin/env bash
# Builds the patched ggml from node_modules/llama.rn on this computer's CPU and checks matrix products on the Prism
# types (PQ1_0, PTQ1_0, PQ2_0) against the dequantized weights, for 1 to 3 tokens and row widths that are and are not
# multiples of 256. Run after scripts/apply-llama-patches.sh. Needs cmake and a C compiler; does not touch node_modules.
set -euo pipefail
cd "$(dirname "$0")/../.."
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp -r node_modules/llama.rn/vendor/llama.cpp/ggml "$work/ggml"
[ -f "$work/ggml/ggml.pc.in" ] || echo 'prefix=@CMAKE_INSTALL_PREFIX@' > "$work/ggml/ggml.pc.in"
cmake -S "$work/ggml" -B "$work/build" -DGGML_NATIVE=OFF -DGGML_BUILD_TESTS=OFF -DGGML_BUILD_EXAMPLES=OFF -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build "$work/build" -j"$(nproc)" >/dev/null
cc -O1 -I"$work/ggml/include" scripts/prism-kernels/mulmat-check.c -L"$work/build/src" -lggml -lggml-base -lggml-cpu -lm -o "$work/mulmat-check"
LD_LIBRARY_PATH="$work/build/src" "$work/mulmat-check"
