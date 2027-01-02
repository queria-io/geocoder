#!/usr/bin/env bash
# Run from an empty comparator directory. Retain dump headers and a padded
# rectangular window around the published outline layer extent.
set -euo pipefail
zstd -dc "$1" | LC_ALL=C awk 'NR<=2 || /"centroid":\[(171\.9|172\.[0-7])[0-9]*,-(42\.9|43\.[0-4])[0-9]*/' >regional.jsonl
wc -l regional.jsonl
sha256sum regional.jsonl
java -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xmx3g -jar "$2" import -import-file regional.jsonl
