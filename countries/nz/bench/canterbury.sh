#!/usr/bin/env bash
# Two fixed rectangles in an empty directory. Use only for comparison.
set -euo pipefail
zstd -dc "$1" | LC_ALL=C awk 'NR <= 2 || /"centroid":\[(169\.[5-9]|170\.|171\.[0-5])[0-9]*,-(43\.[4-9]|44\.|45\.[0-1])[0-9]*/ || /"centroid":\[(173\.|174\.[0-3])[0-9]*,-(41\.[89]|42\.|43\.0)[0-9]*/' > regional.jsonl
wc -l regional.jsonl
sha256sum regional.jsonl
java -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xmx3g -jar "$2" import -import-file regional.jsonl
