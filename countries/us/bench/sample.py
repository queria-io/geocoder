"""Make deterministic, disjoint samples. Retain only aggregate output in Git."""

import json, csv, sys, random, collections
import shapefile, shapely

sys.path.insert(0, "scripts")
from download import root, states


def assign(rows):
    for row in rows:
        row["place"] = None
    for code, state in states().items():
        group = [r for r in rows if r["state"] == state]
        if not group:
            continue
        with shapefile.Reader(str(root / f"place_{code}.zip")) as reader:
            geos = [r.GEOID for r in reader.iterRecords()]
            polygons = shapely.STRtree(
                [
                    shapely.geometry.shape(s.__geo_interface__)
                    for s in reader.iterShapes()
                ]
            )
        for r in group:
            hits = polygons.query(
                shapely.Point(r["lng"], r["lat"]), predicate="intersects"
            )
            r["place"] = geos[hits[0]] if len(hits) == 1 else None


def sample(rows, weights, n):
    rng = random.Random(20261229)
    patterns = collections.defaultdict(list)
    regions = collections.defaultdict(list)
    for row in rows:
        patterns[row["pattern"]].append(row)
        regions[row["state"]].append(row)
    if not patterns:
        raise ValueError("Empty stratum")
    size = min(n // len(patterns), min(map(len, patterns.values())))
    yield (
        "balanced",
        [r for group in patterns.values() for r in rng.sample(group, size)],
    )
    # Random draw by population, then sample without replacement within the state.
    chosen = []
    while regions and len(chosen) < n:
        st = rng.choices(list(regions), [weights[s] for s in regions])[0]
        group = regions[st]
        chosen.append(group.pop(rng.randrange(len(group))))
        if not group:
            del regions[st]
    yield "population", chosen


if __name__ == "__main__":
    kind, split = sys.argv[1:3]
    selected = sys.argv[3:]
    weights = collections.Counter()
    for r in csv.DictReader(open(root / "coverage.csv")):
        weights[r["state"]] += int(r["population"])
    rows = [
        r
        for line in open(root / f"{kind}.jsonl")
        if (r := json.loads(line))["split"] == split
        and (not selected or r["state"] in selected)
    ]
    groups = dict(sample(rows, weights, 500))
    assign(list({r["id"]: r for group in groups.values() for r in group}.values()))
    for name, group in groups.items():
        (root / f"{kind}-{split}-{name}.json").write_text(json.dumps(group))
        print(name, len(group))
