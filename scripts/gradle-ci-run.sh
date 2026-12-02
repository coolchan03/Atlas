#!/usr/bin/env bash
# Retry only dependency/repository failures. Compiler, signing and test failures are final.
set -uo pipefail
if (( $# < 2 )); then
  echo "Usage: gradle-ci-run.sh LOG COMMAND [ARG...]" >&2
  exit 2
fi
log=$1
shift
marker="$(dirname "$log")/gradle-dependency-unresolved"
rm -f "$marker"
dependency_error() {
  if grep -Eiq '(^e: |fatal error:|compilation error|manifest merger failed|keystore.*(incorrect|not found)|duplicate class)' "$1"; then
    return 1
  fi
  grep -Eiq 'Could not resolve all (artifacts|files|dependencies)|Could not (GET|HEAD|download).*https?://|Received status code (429|500|502|503|504)|Connection reset|Read timed out|Temporary failure in name resolution' "$1"
}
for attempt in 1 2 3; do
  extra=()
  if (( attempt > 1 )); then
    extra=(--refresh-dependencies --no-configuration-cache)
  fi
  printf '\n--- Gradle attempt %s of 3 ---\n' "$attempt"
  if "$@" "${extra[@]}" 2>&1 | tee "$log"; then
    exit 0
  else
    status=$?
  fi
  if ! dependency_error "$log"; then
    exit "$status"
  fi
  if (( attempt == 3 )); then
    touch "$marker"
    echo "::error title=Dependency resolution::Gradle could not resolve pinned dependencies after three attempts. Skipping cache save for this failure."
    exit "$status"
  fi
  cp "$log" "$log.attempt-$attempt"
  echo "::warning title=Dependency retry::Repository resolution failed; refreshing Gradle dependencies before retry."
  sleep "$((attempt * 15))"
done
exit 1
