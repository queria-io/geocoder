"""Score local prediction arrays in input order. Never upload reference rows."""

import sys, json, math, statistics
from collections import defaultdict


def distance(a, b):
    lat, lon = math.radians(a["latitude"]), math.radians(a["longitude"])
    other = math.radians(b["latitude"])
    return 12742000 * math.asin(
        min(
            1,
            math.sqrt(
                math.sin((lat - other) / 2) ** 2
                + math.cos(lat)
                * math.cos(other)
                * math.sin((lon - math.radians(b["longitude"])) / 2) ** 2
            ),
        )
    )


def score(pairs):
    n = len(pairs)
    ds = sorted(distance(a, b[0]) for a, b in pairs if b)

    def fraction(count):
        return {"all": count / n, "answered": count / len(ds) if ds else None}

    def count(test):
        return fraction(sum(bool(b) and test(a, b[0]) for a, b in pairs))

    return dict(
        n=n,
        response=len(ds) / n,
        municipality=count(lambda a, b: b["codes"]["ine_mun"] == a["ine_mun"]),
        wrong_region=count(lambda a, b: b["codes"]["ine_mun"][:2] != a["ine_mun"][:2]),
        number=count(lambda a, b: b["match_level"] == "number"),
        point=count(lambda a, b: b["coordinates_level"] == "portal"),
        locality_extent=count(lambda a, b: b["coordinates_level"] == "locality_extent"),
        street_axis=count(lambda a, b: b["coordinates_level"] == "street_axis"),
        section_boundary=count(lambda a, b: b["coordinates_level"] == "section_boundary"),
        census_section=count(lambda a, b: b["coordinates_level"] == "census_section"),
        interpolation=count(lambda a, b: b["coordinates_level"] == "interpolation"),
        median=statistics.median(ds) if ds else None,
        **{
            f"p{p}": ds[math.ceil(len(ds) * p / 100) - 1] if ds else None
            for p in (90, 95)
        },
        **{
            f"within{t}": fraction(sum(d <= t for d in ds))
            for t in (10, 25, 50, 100, 250)
        },
        over1000=fraction(sum(d > 1000 for d in ds)),
        **{
            f"top{k}": fraction(
                sum(
                    any(
                        distance(a, x) <= 100 and a["ine_mun"] == x["codes"]["ine_mun"]
                        for x in b[:k]
                    )
                    for a, b in pairs
                )
            )
            for k in (1, 3, 5)
        },
    )


if __name__ == "__main__":
    groups = defaultdict(list)
    for a, r in zip(*(json.load(open(f)) for f in sys.argv[1:]), strict=True):
        if a["id"] != r["id"]:
            raise ValueError("Prediction order changed")
        for key in (
            "all",
            "province:" + a["ine_mun"][:2],
            "source:" + a["source"],
            "form:" + a["form"],
        ):
            groups[key].append((a, r["results"]))
    print(json.dumps({k: score(v) for k, v in groups.items()}, sort_keys=True))
