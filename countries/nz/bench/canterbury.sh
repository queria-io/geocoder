#!/usr/bin/env bash
# Fixed regional windows in an empty directory. Use only for comparison.
set -euo pipefail
if [[ ${3:-} == K ]]; then
zstd -dc "$1" | LC_ALL=C awk 'NR <= 2 || /"centroid":\[(169\.|17[012]\.)[0-9]+,-(42\.[5-9]|4[34]\.|45\.[0-5])[0-9]*/' > regional.jsonl
elif [[ ${3:-} == reserve ]]; then
zstd -dc "$1" | LC_ALL=C awk 'NR <= 2 || /"centroid":\[(17[01]\.|172\.[0-3])[0-9]*,-(43\.[1-9]|44\.[0-2])[0-9]*/ || /"centroid":\[17[23]\.[0-9]+,-(41\.9|42\.|43\.[0-2])[0-9]*/' > regional.jsonl
else
zstd -dc "$1" | LC_ALL=C awk 'NR <= 2 || /"centroid":\[(169\.[5-9]|170\.|171\.[0-5])[0-9]*,-(43\.[4-9]|44\.|45\.[0-1])[0-9]*/ || /"centroid":\[(173\.|174\.[0-3])[0-9]*,-(41\.[89]|42\.|43\.0)[0-9]*/' > regional.jsonl
fi
wc -l regional.jsonl
sha256sum regional.jsonl
java -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xmx3g -jar "$2" import -import-file regional.jsonl
