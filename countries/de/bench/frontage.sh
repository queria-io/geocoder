#!/usr/bin/env bash
set -euo pipefail
out=${1:?output directory}
tag=${2:?revision label}
shift 2
mkdir -p "$out"
for split in "$@"; do
    for mode in plain district first; do
        path="$out/front-$split-$mode-$tag.json"
        if [ "$tag" = nominatim ]; then
            COMPARE=nominatim node_modules/.bin/tsx bench/score.ts "front-$split" "$mode" > "$path.tmp"
        else
            node_modules/.bin/tsx bench/score.ts "front-$split" "$mode" > "$path.tmp"
        fi
        mv "$path.tmp" "$path"
    done
done
