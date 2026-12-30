"""Count and page numbered IGN road sections in a single reproducible WFS request order."""

import csv
import hashlib
import json
import shutil
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode

from ign_access import fetch

root = Path(".cache/numbered")
root.mkdir(parents=True, exist_ok=True)
fields = "cleabs,insee_commune_gauche,insee_commune_droite,nom_voie_ban_gauche,nom_voie_ban_droite,alias_gauche,alias_droit,borne_debut_gauche,borne_fin_gauche,borne_debut_droite,borne_fin_droite,geometrie"


def get(dep, start, size):
    path = root / f"{dep}-{start}.json"
    if path.exists():
        raw = path.read_bytes()
        if (
            hashlib.sha256(raw).hexdigest()
            != json.loads(path.with_suffix(".meta").read_text())["sha256"]
        ):
            raise ValueError(dep)
        return json.loads(raw)
    if shutil.disk_usage(root).free < 6_000_000_000:
        raise SystemExit("Low disk")
    condition = f"insee_commune_gauche >= '{dep}' AND insee_commune_gauche < '{dep}Z' AND ((borne_debut_gauche > '0' AND borne_fin_gauche > '0') OR (borne_debut_droite > '0' AND borne_fin_droite > '0'))"
    url = "https://data.geopf.fr/wfs/ows?" + urlencode(
        dict(
            SERVICE="WFS",
            VERSION="2.0.0",
            REQUEST="GetFeature",
            TYPENAMES="BDTOPO_V3:troncon_de_route",
            CQL_FILTER=condition,
            PROPERTYNAME=fields,
            SRSNAME="EPSG:4326",
            OUTPUTFORMAT="application/json",
            STARTINDEX=start,
            COUNT=size,
        )
    )
    time.sleep(1.2)
    with fetch(url, timeout=100) as response:
        raw = response.read()
    data = json.loads(raw)
    info = dict(
        url=url,
        sha256=hashlib.sha256(raw).hexdigest(),
        date=datetime.now(UTC).isoformat(),
        matched=data["numberMatched"],
        returned=len(data["features"]),
    )
    path.with_suffix(".meta").write_text(json.dumps(info))
    path.with_suffix(".part").write_bytes(raw)
    path.with_suffix(".part").replace(path)
    return data


if __name__ == "__main__":
    deps = [
        r["department"]
        for r in csv.DictReader(Path(".cache/sources.csv").read_text().splitlines())
    ]
    for dep in [a for a in sys.argv[1:] if not a.startswith("--")] or deps:
        try:
            data = get(dep, 0, 5000)
            total = int(data["numberMatched"])
            seen = set()
            start = 0
            while True:
                batch = data["features"]
                seen.update(i["properties"]["cleabs"] for i in batch)
                start += len(batch)
                if len(seen) != start or total != int(data["numberMatched"]):
                    raise ValueError("Inconsistent pages")
                if start >= total or "--sample" in sys.argv:
                    break
                if not batch:
                    raise ValueError("Missing page")
                data = get(dep, start, 5000)
            print(dep, total, start, flush=True)
        except HTTPError as e:
            print(dep, e.code, flush=True)
            if e.code in [403, 429]:
                raise SystemExit(1)
        except (OSError, ValueError) as e:
            print(dep, type(e).__name__, flush=True)
