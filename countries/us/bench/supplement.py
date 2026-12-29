"""Fill states without facility-level GPS points from program-level measurements."""

import csv, io, json, re, zipfile
from collections import defaultdict
from truth import split, root, states


def records(archive, state, table):
    with archive.open(f"{state}_{table}_FILE.CSV") as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding="latin1"))


def select(state):
    with zipfile.ZipFile(root / f"frs_{state}.zip") as z:
        groups = defaultdict(list)
        for r in records(z, state, "PROGRAM_GIS"):
            if (
                (
                    r["COLLECT_DESC"].startswith("GPS")
                    or r["COLLECT_DESC"] == "CLASSICAL SURVEYING TECHNIQUES"
                )
                and r["REF_POINT_DESC"]
                in (
                    "CENTER OF A FACILITY OR STATION",
                    "ENTRANCE POINT OF A FACILITY OR STATION",
                    "PLANT ENTRANCE (GENERAL)",
                    "CENTER OF FACILITY",
                    "FACILITY CENTROID",
                )
                and r["CONVEYOR"] not in ("FRS-GEOCODE", "COMMERCIAL VENDOR")
            ):
                groups[r["PGM_SYS_ACRNM"], r["PGM_SYS_ID"]].append(r)
        found = {}
        for address in records(z, state, "PROGRAM"):
            hits = groups.get((address["PGM_SYS_ACRNM"], address["PGM_SYS_ID"]), [])
            if len(hits) != 1 or address["STATE_CODE"] != state:
                continue
            hit = hits[0]
            ident = address["REGISTRY_ID"]
            street = address["LOCATION_ADDRESS"]
            if not all(
                (
                    ident,
                    street,
                    address["CITY_NAME"],
                    hit["LATITUDE83"],
                    hit["LONGITUDE83"],
                )
            ):
                continue
            pattern = (
                "route"
                if re.search(r"\b(HWY|HIGHWAY|ROUTE|US|FM)\b", street)
                else ("number" if re.match(r"\d+ ", street) else "other")
            )
            found.setdefault(
                ident,
                dict(
                    id=ident,
                    split=split(ident),
                    state=state,
                    county=address["FIPS_CODE"],
                    pattern=pattern,
                    method=hit["COLLECT_DESC"],
                    address=f"{street}, {address['CITY_NAME']}, {state} {address['POSTAL_CODE']}",
                    lat=float(hit["LATITUDE83"]),
                    lng=float(hit["LONGITUDE83"]),
                ),
            )
        return found


if __name__ == "__main__":
    original = root / "independent.jsonl"
    seen = set()
    ids = set()
    with (root / "facilities.jsonl").open("w") as out:
        for line in original.open():
            row = json.loads(line)
            seen.add(row["state"])
            ids.add(row["id"])
            out.write(line)
        for st in sorted(set(states().values()) - seen):
            supplement = select(st)
            print(st, len(supplement))
            for key, row in supplement.items():
                if key not in ids:
                    out.write(json.dumps(row) + "\n")
                    ids.add(key)
