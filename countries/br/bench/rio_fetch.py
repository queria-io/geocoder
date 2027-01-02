"""Collect Rio municipal footprints and street labels in a benchmark-only cache."""

import hashlib
import json
import shutil
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

B = "https://services5.arcgis.com/mgrvZxGU0bSJbVld/arcgis/rest/services/Quadras_Lotes_Edificacoes/FeatureServer/0"
S = "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/CadLog/Trechos_Logradouros/MapServer/0"
CACHE = Path(".cache/rio")
N = 2295829
BLOCKS = 40
SIZE = 2000


def fetch(name, url):
    path = CACHE / (name + ".json")
    manifest = CACHE / (name + ".receipt")
    if (CACHE / "STOP").exists():
        raise SystemExit("Access stopped by provider")
    if manifest.exists():
        receipt = json.loads(manifest.read_text())
        data = path.read_bytes()
        if (
            receipt["url"] != url
            or hashlib.sha256(data).hexdigest() != receipt["sha256"]
        ):
            raise ValueError("Changed request or corrupt cache")
        return json.loads(data)
    if shutil.disk_usage(CACHE).free < 5_100_000_000:
        raise SystemExit("Preserve disk reserve")
    time.sleep(1.1)
    try:
        with urlopen(url, timeout=90) as response:
            data = response.read()
    except HTTPError as exc:
        if exc.code in (403, 429):
            (CACHE / "STOP").write_text(str(exc.code))
        raise
    page = json.loads(data)
    if "error" in page:
        if page["error"].get("code") in (403, 429):
            (CACHE / "STOP").write_text(str(page["error"]["code"]))
        raise ValueError(page["error"])
    path.write_bytes(data)
    receipt = {
        "url": url,
        "sha256": hashlib.sha256(data).hexdigest(),
        "bytes": len(data),
        "time": datetime.now(UTC).isoformat(),
        "rows": len(page.get("features", [])),
    }
    manifest.write_text(json.dumps(receipt, sort_keys=True))
    print(name, receipt["rows"], len(data), flush=True)
    return page


def streets():
    for i in range(100):
        params = {
            "where": "cl IS NOT NULL",
            "outFields": "cl,completo",
            "returnDistinctValues": "true",
            "orderByFields": "cl,completo",
            "returnGeometry": "false",
            "resultRecordCount": SIZE,
            "resultOffset": SIZE * i,
            "f": "json",
        }
        p = fetch(f"streets-{i:03d}", S + "/query?" + urlencode(params))
        yield p
        if not p.get("exceededTransferLimit") and len(p["features"]) < SIZE:
            return
    raise RuntimeError("Unexpected directory size")


def window(i):
    slot = 5 * (i % BLOCKS) + (2, 0, 1, 3, 4)[i // BLOCKS]
    return 1 + int((slot + 0.5) * N / (5 * BLOCKS)) - SIZE // 2


# Keep the historical order of receipts and reject overlapping samples
# before making any request. The fractions are measured along the FID span.
OFFSETS = {"offset": 1, "bridge": 3, "lane": 5, "cross": 7}
PANELS = ("rio", "extra", "lowrise", "refresh", "bairro", *OFFSETS)


def windows(panel):
    if panel == "rio":
        return [window(i) for i in range(5 * BLOCKS)]
    if panel in OFFSETS:
        return [1 + (16 * i + OFFSETS[panel]) * N // 800 - SIZE // 2 for i in range(50)]
    first = {"extra": 2, "lowrise": 1, "refresh": 3, "bairro": 4}[panel]
    return [1 + j * N // 200 - SIZE // 2 for j in range(first, 200, 4)]


def buildings(panel="rio"):
    prior = PANELS[: PANELS.index(panel) + 1]
    starts = sorted(start for name in prior for start in windows(name))
    if (
        starts[0] < 1
        or starts[-1] + SIZE - 1 > N
        or any(b - a < SIZE for a, b in zip(starts, starts[1:]))
    ):
        raise ValueError("Invalid FID intervals")
    for i, start in enumerate(windows(panel)):
        params = {
            "where": f"FID BETWEEN {start} AND {start + SIZE - 1}",
            "outFields": "FID,cod_unico,cod_projec,COD_LOTE,CLNP,Tipo",
            "returnGeometry": "true",
            "orderByFields": "FID",
            "resultRecordCount": SIZE,
            "f": "json",
        }
        prefix = {"rio": "footprints", "bairro": "zone"}.get(panel, panel)
        if panel == "lowrise":
            params["outFields"] += ",ALTURA"
            prefix = "lowrise"
        p = fetch(f"{prefix}-{i:03d}", B + "/query?" + urlencode(params))
        if p.get("exceededTransferLimit") or p["spatialReference"]["wkid"] != 31983:
            raise ValueError("Truncated block or unexpected projection")
        if len(p["features"]) != SIZE or any(
            row["attributes"]["FID"] != start + j for j, row in enumerate(p["features"])
        ):
            raise ValueError("Incomplete FID interval")
        yield p


if __name__ == "__main__":
    CACHE.mkdir(exist_ok=True, parents=True)
    for stream in (buildings, streets):
        for page in stream():
            pass
