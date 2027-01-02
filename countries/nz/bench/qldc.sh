#!/usr/bin/env bash
# Import a regional comparator in its own empty working directory.
set -euo pipefail
zstd -dc "$1" | LC_ALL=C awk 'NR <= 2 || /"centroid":\[16[789]\.[0-9]+,-4[45]\./' > regional.jsonl
wc -l regional.jsonl
sha256sum regional.jsonl
java -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xmx3g -jar "$2" import -import-file regional.jsonl
