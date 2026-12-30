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


def buildings(
    extra=False,
    *,
    lowrise=False,
    refresh=False,
    bairro=False,
    offset=False,
    bridge=False,
    lane=False,
):
    # A fixed systematic sample of 200 windows. Preserve the original 40
    # center-window receipts when adding four more windows per stratum.
    if sum((extra, lowrise, refresh, bairro, offset, bridge, lane)) > 1:
        raise ValueError("Choose one panel")
    for i in range(
        49
        if bairro
        else 50
        if (extra or lowrise or refresh or offset or bridge or lane)
        else 5 * BLOCKS
    ):
        # Sample previously unused gaps between original windows.
        start = 1 + (4 * i + 2) * N // 200 - SIZE // 2 if extra else window(i)
        if offset or bridge or lane:
            start = (
                1
                + (16 * i + (5 if lane else 3 if bridge else 1)) * N // 800
                - SIZE // 2
            )
            if lane and any(
                abs(start - (1 + (16 * j + 3) * N // 800 - SIZE // 2)) < SIZE
                for j in range(50)
            ):
                raise ValueError("Overlap with bridge panel")
            if (bridge or lane) and any(
                abs(start - (1 + (16 * j + 1) * N // 800 - SIZE // 2)) < SIZE
                for j in range(50)
            ):
                raise ValueError("Overlap with offset panel")
            if any(
                abs(start - (1 + j * N // 200 - SIZE // 2)) < SIZE
                for j in range(1, 200)
            ):
                raise ValueError("Overlap with earlier panels")
        if bairro:
            start = 1 + 4 * (i + 1) * N // 200 - SIZE // 2
            if any(
                abs(1 + (4 * j + k) * N // 200 - SIZE // 2 - start) < SIZE
                for j in range(50)
                for k in (1, 2, 3)
            ):
                raise ValueError("Overlap with earlier panels")
        if refresh:
            start = 1 + (4 * i + 3) * N // 200 - SIZE // 2
            if any(
                abs(1 + (4 * j + k) * N // 200 - SIZE // 2 - start) < SIZE
                for j in range(50)
                for k in (1, 2)
            ):
                raise ValueError("Overlap with earlier panels")
        if lowrise:
            start = 1 + (4 * i + 1) * N // 200 - SIZE // 2
            if any(
                abs(1 + (4 * j + 2) * N // 200 - SIZE // 2 - start) < SIZE
                for j in range(50)
            ):
                raise ValueError("Overlap with second panel")
        if (extra or lowrise or refresh or bairro or offset or bridge or lane) and any(
            abs(window(j) - start) < SIZE for j in range(200)
        ):
            raise ValueError("Overlapping FID window")
        params = {
            "where": f"FID BETWEEN {start} AND {start + SIZE - 1}",
            "outFields": "FID,cod_unico,cod_projec,COD_LOTE,CLNP,Tipo",
            "returnGeometry": "true",
            "orderByFields": "FID",
            "resultRecordCount": SIZE,
            "f": "json",
        }
        prefix = (
            "zone"
            if bairro
            else "refresh"
            if refresh
            else "extra"
            if extra
            else "footprints"
        )
        if offset:
            prefix = "offset"
        if bridge:
            prefix = "bridge"
        if lane:
            prefix = "lane"
        if lowrise:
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
