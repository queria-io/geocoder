#!/usr/bin/env bash
set -eu
# In an isolated comparison directory containing the NZ dump and Photon jar.
zstd -dc nz.zst | LC_ALL=C awk 'NR<=2 || /"centroid":\[17[34]\.[0-9]+,-39\./' >regional.jsonl
java -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xmx3g -jar photon-1.3.0.jar import -import-file regional.jsonl
java -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xmx3g -jar photon-1.3.0.jar serve -listen-ip 127.0.0.1
