#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
cd "$temp"
mkdir bin
cat > bin/sleep <<'SH'
#!/usr/bin/env bash
exit 0
SH
cat > gradle <<'SH'
#!/usr/bin/env bash
set -eu
n=0
[ ! -f count ] || n=$(cat count)
n=$((n + 1))
printf '%s' "$n" > count
printf '%s\n' "$*" >> args
case "$MODE" in
  recover)
    if [ "$n" -gt 1 ]; then exit 0; fi
    echo "Could not resolve all artifacts for configuration 'classpath'."
    echo "Could not find com.google.code.gson:gson:2.9.1."
    exit 1 ;;
  compiler)
    echo 'e: file:///app.kt:10: Unresolved reference'
    exit 1 ;;
  exhausted)
    echo "Could not resolve all artifacts for configuration 'classpath'."
    exit 7 ;;
esac
SH
chmod +x bin/sleep gradle
export PATH="$temp/bin:$PATH"
run() { MODE="$1" bash "$root/scripts/gradle-ci-run.sh" build.log ./gradle assembleRelease; }
run recover
[ "$(cat count)" = 2 ]
grep -q -- '--refresh-dependencies --no-configuration-cache' args
[ ! -e gradle-dependency-unresolved ]
rm count args
if run compiler; then exit 1; fi
[ "$(cat count)" = 1 ]
[ ! -e gradle-dependency-unresolved ]
rm count args
rc=0
run exhausted || rc=$?
[ "$rc" = 7 ]
[ "$(cat count)" = 3 ]
[ -e gradle-dependency-unresolved ]
echo "Gradle retry smoke tests passed."
