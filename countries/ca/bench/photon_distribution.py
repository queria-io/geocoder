"""Isolated comparator only. Never place OSM records in a build or reference set.

© OpenStreetMap contributors, ODbL 1.0. See bench/README.md.
Feed the verified Canadian release on stdin through zstd -dc.
"""
import json
import sys
import os

counts = {"records":0, "places":0}
for line in sys.stdin.buffer:
    if b"Manitoba" not in line and counts["records"]>=2:
        continue
    data=json.loads(line)
    if counts["records"]<2:
        if data["type"]!=("NominatimDumpFile","CountryInfo")[counts["records"]]:
            raise ValueError("Unexpected Photon header")
        sys.stdout.buffer.write(line)
        counts["records"]+=1
        continue
    if data["type"]!="Place":
        continue
    places=[p for p in data["content"] if (p.get("address") or {}).get("state")=="Manitoba"]
    if places:
        if counts["places"]//1000 != (counts["places"]+len(places))//1000:
            stat=os.fstatvfs(sys.stdout.fileno())
            if stat.f_bavail*stat.f_frsize<6_000_000_000:
                raise RuntimeError("Comparator disk reserve")
        counts["places"]+=len(places)
        data["content"]=places
        sys.stdout.buffer.write(json.dumps(data,ensure_ascii=False,separators=(",",":")).encode()+b"\n")
if not counts["places"]:
    raise ValueError("No comparator records")
print(counts,file=sys.stderr)
