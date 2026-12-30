"""Build a research-only reference panel from reviewed municipal source files."""

import json
import sys
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from pyproj import Transformer
from reference import digest, split
from rio_fetch import CACHE, buildings, streets
from shapely.geometry import Polygon


def label(s):
    return re.sub(
        "[^A-Z0-9]+",
        " ",
        "".join(
            c
            for c in unicodedata.normalize("NFD", s.upper())
            if not unicodedata.combining(c)
        ),
    ).strip()


def center(rings):
    if len(rings) != 1:
        return None
    polygon = Polygon(rings[0])
    if not polygon.is_valid or polygon.area <= 0:
        return None
    point = polygon.centroid
    if not polygon.contains(point):
        return None
    # Keep the whole footprint inside the 50 m evaluation radius.
    if any((x - point.x) ** 2 + (y - point.y) ** 2 > 2500 for x, y in rings[0]):
        return None
    return point.x, point.y


def main(
    extra=False,
    lowrise=False,
    refresh=False,
    bairro=False,
    offset=False,
    bridge=False,
    lane=False,
):
    if bairro or offset or bridge or lane:
        from bairros import districts

        lookup = districts()
    if lowrise:
        from land_use import residential_screen

        observe, keep = residential_screen()
    panel = (
        "lane"
        if lane
        else "bridge"
        if bridge
        else "offset"
        if offset
        else "bairro"
        if bairro
        else "refresh"
        if refresh
        else "lowrise"
        if lowrise
        else "extra"
        if extra
        else "rio"
    )
    streets_by_code = defaultdict(set)
    seen = set()
    for page in streets():
        for feature in page["features"]:
            a = feature["attributes"]
            pair = (a["cl"], a["completo"])
            if pair in seen:
                raise ValueError("Repeated directory pair")
            seen.add(pair)
            if a["completo"]:
                streets_by_code[a["cl"]].add(a["completo"].strip())
    stats = Counter(street_pairs=len(seen), street_codes=len(streets_by_code))
    transform = Transformer.from_crs(31983, 4326, always_xy=True)
    keys = Counter()
    candidates = []
    ids = set()
    for page in buildings(
        extra,
        lowrise=lowrise,
        refresh=refresh,
        bairro=bairro,
        offset=offset,
        bridge=bridge,
        lane=lane,
    ):
        for feature in page["features"]:
            stats["input"] += 1
            a = feature["attributes"]
            fid = a["FID"]
            if fid in ids:
                raise ValueError("Repeated building record")
            ids.add(fid)
            if (
                a["Tipo"] not in ("A101 - EDIFICACAO", "A102 - EDIFICACAO_FAVELA")
                or not a["cod_unico"]
                or a["cod_projec"] != a["cod_unico"]
            ):
                stats["not_base"] += 1
                continue
            if lowrise:
                observe(a, feature)
            code = a["CLNP"] or ""
            if (
                not re.fullmatch(r"[0-9]{11}", code)
                or int(code[6:]) == 0
                or int(code[:6]) == 0
            ):
                stats["bad_number"] += 1
                continue
            names = streets_by_code.get(code[:6], set())
            if len(names) != 1:
                stats["missing_or_conflicting_street"] += 1
                continue
            street = next(iter(names))
            if not label(street) or label(street) in {"SEM NOME", "SEM DENOMINACAO"}:
                stats["no_name"] += 1
                continue
            number = int(code[6:])
            canonical = label(street) + " " + str(number)
            keys[canonical] += 1
            lot = a["COD_LOTE"] or ""
            if not lot.isdigit() or int(lot) == 0:
                stats["unknown_lot"] += 1
                continue
            xy = center((feature.get("geometry") or {}).get("rings", []))
            if not xy:
                stats["bad_geometry"] += 1
                continue
            lng, lat = transform.transform(*xy)
            if not (-43.85 < lng < -43.05 and -23.1 < lat < -22.7):
                raise ValueError("Unexpected Rio coordinate")
            candidates.append(
                {
                    **(
                        {"district": lookup.get(code[:6])}
                        if bairro or offset or bridge or lane
                        else {}
                    ),
                    "record": str(fid),
                    "site": "rio-" + str(a["cod_unico"]),
                    "building": str(a["cod_projec"]),
                    "parcel": str(int(lot)),
                    "canonical_address": canonical,
                    "method": "orthophoto",
                    "reference_point": "2013 building polygon centroid",
                    "address": f"{street}, {number}, Rio de Janeiro - RJ",
                    "kind": a["Tipo"][:4],
                    "state": "RJ",
                    "code": "3304557",
                    "postal_code": None,
                    "latitude": round(lat, 7),
                    "longitude": round(lng, 7),
                }
            )
    rows = [r for r in candidates if keys[r["canonical_address"]] == 1]
    stats["ambiguous_in_sample"] = len(candidates) - len(rows)
    stats["selected"] = len(rows)
    assert (
        sum(
            stats[k]
            for k in stats
            if k not in ("input", "street_pairs", "street_codes")
        )
        == stats["input"]
    )
    if lowrise:
        rows = [r for r in rows if keep(r)]
        stats["outside_screen"] = stats["selected"] - len(rows)
        stats["selected"] = len(rows)
    if extra or lowrise or refresh or bairro or offset or bridge or lane:
        # Use identifiers only for the overlap audit. Never send old
        # coordinates or labels to the scorer for the new panel.
        fields = (
            "record",
            "building",
            "site",
            "parcel",
            "canonical_address",
            "address",
        )
        blocked = {k: set() for k in fields}
        sources = [
            ("dev", "6c17d7bea31b7a994166c89b1402a75c0f6c3719ecf0bd2d2c6a244ab47867c5"),
            (
                "check",
                "0bbd9be22c236e52681510df6bff8777aaebd6aa091cad7e53e45c8b63383457",
            ),
        ]
        earlier = ["extra", "lowrise", "refresh", "bairro", "offset", "bridge", "lane"]
        for previous in earlier[: earlier.index(panel)]:
            previous_lock = Path(__file__).with_name(previous + ".lock.json")
            sources.append((previous, json.loads(previous_lock.read_text())["sha256"]))
        for name, sha in sources:
            prior = (CACHE / (name + ".jsonl")).read_bytes()
            if digest(prior) != sha:
                raise ValueError("Old reference changed")
            for line in prior.splitlines():
                old = json.loads(line)
                blocked["record"].add(old["record"])
                blocked["address"].add(old["address"])
                blocked["canonical_address"].add(
                    label(old["address"].rsplit(", ", 1)[0])
                )
        missing_ids = blocked["record"].copy()
        from itertools import chain

        for page in chain(
            buildings(),
            buildings(True)
            if lowrise or refresh or bairro or offset or bridge or lane
            else (),
            buildings(lowrise=True)
            if refresh or bairro or offset or bridge or lane
            else (),
            buildings(refresh=True) if bairro or offset or bridge or lane else (),
            buildings(bairro=True) if offset or bridge or lane else (),
            buildings(offset=True) if bridge or lane else (),
            buildings(bridge=True) if lane else (),
        ):
            for feature in page["features"]:
                a = feature["attributes"]
                if str(a["FID"]) in blocked["record"]:
                    missing_ids.remove(str(a["FID"]))
                    blocked["building"].add(str(a["cod_projec"]))
                    blocked["site"].add("rio-" + str(a["cod_unico"]))
                    blocked["parcel"].add(str(int(a["COD_LOTE"])))
        if missing_ids:
            raise ValueError("Incomplete overlap audit")
        rows = [r for r in rows if all(r[k] not in blocked[k] for k in fields)]
        stats["prior_overlap"] = stats["selected"] - len(rows)
        stats["selected"] = len(rows)
        if not rows:
            raise ValueError("Empty refresh")
    if bairro or offset or bridge or lane:
        rows = [r for r in rows if r["district"]]
        stats["no_unique_district"] = stats["selected"] - len(rows)
        stats["selected"] = len(rows)
        if not rows:
            raise ValueError("No eligible districts")
    body = "".join(json.dumps(r, sort_keys=True) + "\n" for r in rows).encode()
    prefixes = {
        "rio": ("footprints-",),
        "extra": ("extra-",),
        "lowrise": ("lowrise-", "res-"),
        "refresh": ("refresh-",),
        "bairro": ("zone-", "bairro-"),
        "lane": ("lane-", "bairro-"),
        "bridge": ("bridge-", "bairro-"),
        "offset": ("offset-", "bairro-"),
    }
    receipts = {
        p.stem: json.loads(p.read_text())
        for p in sorted(CACHE.glob("*.receipt"))
        if p.stem.startswith(("streets-", *prefixes[panel]))
    }
    pin = Path(__file__).with_name(panel + ".lock.json")
    hashes = {k: v["sha256"] for k, v in receipts.items()}
    report = {
        "stats": stats,
        "source_files": hashes,
        "sha256": digest(body),
        "kinds": Counter(r["kind"] for r in rows),
    }
    (
        CACHE
        / (
            panel + "-inventory.json"
            if extra or lowrise or refresh or bairro or offset or bridge or lane
            else "inventory.json"
        )
    ).write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    print(stats, report["kinds"], digest(body))
    if not pin.exists() or json.loads(pin.read_text()) != report:
        raise SystemExit("Review municipal snapshot before splitting")
    if extra or lowrise or refresh or bairro or offset or bridge or lane:
        (CACHE / (panel + ".jsonl")).write_bytes(body)
        return
    review = {
        "sha256": report["sha256"],
        "source": "PCRJ-IPP-2013",
        "lineage": ["rio-ipp-buildings", "rio-cadlog"],
        "evidence_url": "https://www.arcgis.com/home/item.html?id=124f1607b57d4292af5c0dfc2ff8572c",
        "independent": True,
        "rights_checked": True,
    }
    panels = split(body, review)
    membership = {
        row["record"]: name for name, items in panels.items() for row in items
    }
    if len(membership) != len(rows) or not all(panels.values()):
        raise ValueError("Invalid panel membership")
    for field in ("building", "site", "parcel", "canonical_address", "address"):
        owners = {}
        for row in rows:
            member = membership[row["record"]]
            if owners.setdefault(row[field], member) != member:
                raise ValueError("Cross-panel overlap on " + field)
    for name, items in panels.items():
        data = "".join(json.dumps(r, sort_keys=True) + "\n" for r in items).encode()
        (CACHE / (name + ".jsonl")).write_bytes(data)
        print(name, len(items), digest(data))
    (CACHE / "receipts.json").write_text(
        json.dumps(receipts, indent=2, sort_keys=True) + "\n"
    )


if __name__ == "__main__":
    main(
        "--extra" in sys.argv,
        "--lowrise" in sys.argv,
        "--refresh" in sys.argv,
        "--bairro" in sys.argv,
        "--offset" in sys.argv,
        "--bridge" in sys.argv,
        "--lane" in sys.argv,
    )
