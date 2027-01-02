"""Compare a separate local Photon Denmark extract. Keep OSM outputs private."""

import json
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import ProxyHandler, build_opener
from zipfile import ZipFile

from shapely import Point, STRtree
from shapely.geometry import shape

with ZipFile(".cache/kom.zip") as archive:
    boundaries = [
        f
        for f in json.loads(archive.read("Kommuneinddeling.json"))["features"]
        if not f["properties"]["udenforKommuneinddeling"]
    ]
tree = STRtree([shape(f["geometry"]) for f in boundaries])


def municipality(lon, lat):
    indices = tree.query(Point(lon, lat), predicate="within")
    if len(indices) == 1:
        return boundaries[indices[0]]["properties"]["kommunekode"]
    return None


client = build_opener(ProxyHandler({}))
for panel in sys.argv[1:]:
    rows = json.loads(Path(f".cache/{panel}.json").read_text())
    answers = []
    for row in rows:
        query = urlencode({"q": row["address"], "limit": 5, "lang": "default"})
        with client.open("http://127.0.0.1:2322/api?" + query, timeout=30) as response:
            hits = json.load(response)["features"]
        candidates = []
        for hit in hits:
            props = hit["properties"]
            lon, lat = hit["geometry"]["coordinates"]
            number = props.get("housenumber", "")
            candidates.append(
                {
                    "latitude": lat,
                    "longitude": lon,
                    "street": props.get("street", ""),
                    "house_number": number,
                    "codes": {
                        "postal_code": props.get("postcode", ""),
                        "local_government_code": municipality(lon, lat),
                    },
                    "match_level": "house_number"
                    if number
                    else props.get("type", "unknown"),
                    "coordinates_level": "osm_feature",
                }
            )
        answers.append(candidates)
    Path(f".cache/photon-{panel}.json").write_text(json.dumps(answers))
    print(panel, len(answers), flush=True)
