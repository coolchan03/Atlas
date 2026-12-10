#!/usr/bin/env bash
# Applies the llama.rn patches kept in patches-manual/, in order. A patch that is already in place is skipped,
# so this is safe to run after every install. patch-package does not handle these (it rejects them on a fresh install).
set -euo pipefail
cd "$(dirname "$0")/.."
for patch in patches-manual/llama.rn-0.13.0-rc.13.patch patches-manual/llama.rn-0.13.0-rc.13-moe-cache.patch patches-manual/llama.rn-0.13.0-rc.13-qwen4-pretokenizer.patch; do
  if patch -p1 -R -N --dry-run -s < "$patch" >/dev/null 2>&1; then
    echo "already applied: $patch"
  else
    patch -p1 --forward < "$patch"
  fi
done
