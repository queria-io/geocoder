"""Recover missing grid ranges on surviving TIGER sides. Never change the postal code."""

from collections import defaultdict, Counter
from pathlib import Path
import json, re, zipfile
import shapefile
from shapely.geometry import LineString
from shapely.ops import substring


def previous(paths):
    ranges = defaultdict(set)
    for county, year, path in paths:
        with zipfile.ZipFile(path) as archive:
            if not any(
                b"free to use in a product or publication" in archive.read(n)
                for n in archive.namelist()
                if n.endswith(".xml")
            ):
                raise ValueError("Review TIGER metadata")
        with shapefile.Reader(str(path)) as sf:
            for r in sf.iterRecords():
                if not r.FULLNAME:
                    continue
                for side in "LR":
                    a, b = [
                        re.fullmatch("([NW])([0-9]+)", r[side + suffix] or "")
                        for suffix in ("FROMHN", "TOHN")
                    ]
                    if not a or not b or a[1] != b[1]:
                        continue
                    key = (
                        county,
                        str(r.TLID) + side,
                        r.FULLNAME,
                        r["ZIP" + side],
                        a[1],
                        r["PARITY" + side],
                    )
                    ranges[key, int(a[2]), int(b[2])].add(year)
    by_side = defaultdict(list)
    for (key, a, b), years in ranges.items():
        if any(y + 1 in years for y in years):
            by_side[key].append((max(years), a, b, sorted(years)))
    return by_side


def uncovered(a, b, occupied):
    """Subtract inclusive intervals for one parity, preserving number direction."""
    low, high = sorted((a, b))
    for u, v in sorted(occupied):
        if v < low or u > high:
            continue
        if u > low:
            yield (low, u - 2) if a < b else (u - 2, low)
        low = max(low, v + 2)
    if low <= high:
        yield (low, high) if a < b else (high, low)


def additions(rows, history):
    occupied = defaultdict(set)
    current = set()
    for k, r in rows:
        current.add((k, r["zip"]))
        lo, hi = sorted((r["a"], r["b"]))
        for i, p in enumerate("EO"):
            if r["parity"] in (p, "B"):
                occupied[k, r["zip"], p].add((lo + (lo - i) % 2, hi - (hi - i) % 2))
    seen = set()
    proposed = []
    for k, r in rows:
        parity = r["parity"]
        match = re.fullmatch(r"(G:WI:[NW]:)CO (?:HWY|RD) ([A-Z]{1,2})", k)
        if match:
            label = match[1] + "CR " + match[2]
            if (label, r["zip"]) not in current and (
                label,
                r["id"],
                r["a"],
                r["b"],
                r["zip"],
            ) not in seen:
                seen.add((label, r["id"], r["a"], r["b"], r["zip"]))
                yield label, dict(r, id="TIGER2026:route:" + r["id"]), "route"
        if parity not in ("E", "O") or not r["zip"]:
            continue
        key = tuple(r[x] for x in ("geoid", "id", "street", "zip", "prefix", "parity"))
        if key not in history:
            continue
        _, a, b, years = max(history[key])
        if (b - a) * (r["b"] - r["a"]) <= 0 or a % 2 != b % 2 or parity != "EO"[a % 2]:
            continue
        if max(a, b) < min(r["a"], r["b"]) or min(a, b) > max(r["a"], r["b"]):
            continue
        for x, y in uncovered(a, b, occupied[k, r["zip"], parity]):
            line = LineString(r["line"])
            if not line.length:
                continue
            start, end = (x - a) / (b - a), (y - a) / (b - a)
            if start == end:
                start = max(0, start - 0.5 / abs(b - a))
                end = min(1, end + 0.5 / abs(b - a))
            clipped = substring(line, start, end, normalized=True)
            if clipped.geom_type != "LineString":
                continue
            identifier = "TIGER" + ",".join(map(str, years)) + ":range:" + r["id"]
            proposed.append(
                (k, dict(r, a=x, b=y, line=list(clipped.coords), id=identifier))
            )
    # Suppress competing historical sides rather than breaking ties by age.
    for k, r in proposed:
        if any(
            k == j
            and r["zip"] == s["zip"]
            and r["parity"] == s["parity"]
            and r["id"] != s["id"]
            and max(min(r["a"], r["b"]), min(s["a"], s["b"]))
            <= min(max(r["a"], r["b"]), max(s["a"], s["b"]))
            for j, s in proposed
        ):
            continue
        sig = (k, r["id"], r["a"], r["b"], r["zip"])
        if sig not in seen:
            seen.add(sig)
            yield k, r, "history"


def supplement(stage, target, paths, counties=None):
    import duckdb

    db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
    counties = counties or sorted({item[0] for item in paths})
    rows = [
        (k, json.loads(v))
        for k, v in db.execute(
            "select k,v from read_parquet(?) where starts_with(k,'G:WI:') and json_extract_string(v,'$.geoid') in (select unnest(?))",
            [str(stage), counties],
        ).fetchall()
    ]
    extra = list(additions(rows, previous(paths)))
    db.execute("create temp table extra(k varchar,v varchar)")
    if extra:
        db.executemany(
            "insert into extra values (?,?)",
            [(k, json.dumps(r, separators=(",", ":"))) for k, r, _ in extra],
        )
    db.read_parquet(str(stage)).create_view("original")
    db.sql("select * from original union all select * from extra").write_parquet(
        str(target)
    )
    return Counter((r["geoid"], source) for _, r, source in extra)


def reviewed(counties):
    import hashlib
    from download import get

    pins = json.loads(Path(__file__).with_name("archives.json").read_bytes())
    for c in counties:
        if c not in pins:
            raise ValueError("No reviewed TIGER archive set for this county")
        for year, digest in sorted(pins[c].items()):
            name = f"tl_{year}_{c}_addrfeat.zip"
            archive = get(
                name, f"https://www2.census.gov/geo/tiger/TIGER{year}/ADDRFEAT/{name}"
            )
            if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
                raise ValueError(
                    "TIGER archive changed. Review the new vintage before rebuilding."
                )
            yield c, int(year), archive


if __name__ == "__main__":
    import sys

    mode, stage, target, *counties = sys.argv[1:]
    if mode not in ("routes", "history") or not counties:
        raise SystemExit("Expected routes or history, stage, target and county codes")
    pins = json.loads(Path(__file__).with_name("archives.json").read_bytes())
    if not set(counties).issubset(pins):
        raise ValueError("Unreviewed county")
    paths = list(reviewed(counties)) if mode == "history" else []
    print(supplement(Path(stage), Path(target), paths, counties))
