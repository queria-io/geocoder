#!/usr/bin/env bash
# Build an isolated SDB layout from the verified direct projection.
set -euo pipefail
cd "$(dirname "$0")/.."
test -s .cache/ryhti-direct/entries.parquet
exec 9>.cache/build.lock
flock -n 9
case "${1:-8192}" in
    8192) size=8192; name=small-blocks ;;
    16384) size=16384; name=medium-blocks ;;
    *) echo "Use 8192 or 16384" >&2; exit 1 ;;
esac
target="$PWD/public/$name"
if [[ -e "$target" ]]; then
    echo "Move the previous layout aside first." >&2
    exit 1
fi
trial=$(mktemp -d "${TMPDIR:-/tmp}/fi-layout.XXXXXXXX")
echo "Staging in $trial"
ln -s "$PWD/node_modules" "$trial/node_modules"
ln -s "$PWD/.cache" "$trial/.cache"
cp package.json "$trial"
grep -q 'maxReadBytes: 262144' sdb.config.ts
sed "s/maxReadBytes: 262144/maxReadBytes: $size/" sdb.config.ts > "$trial/sdb.config.ts"
mkdir "$trial/src"
(
    cd "$trial"
    RYHTI_DIRECT=1 node_modules/.bin/sdb build
)
# The generated transport must have only the intended limit change.
sed "s/\"maxReadBytes\":$size/\"maxReadBytes\":262144/" "$trial/src/sdb.generated.ts" | cmp - src/sdb.generated.ts
mkdir -p public
cp -r "$trial/public/ryhti-direct" "$target"
