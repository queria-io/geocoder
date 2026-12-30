"""Reference-only Rio IPP residential land use polygons."""

from urllib.parse import urlencode
from rio_fetch import fetch

URL = "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Cartografia/Uso_do_Solo/FeatureServer/5/query?"
WHERE = "usoagregad='Áreas residenciais'"


def zones():
    total = fetch(
        "res-count",
        URL + urlencode(dict(where=WHERE, returnCountOnly="true", f="json")),
    )["count"]
    if total != 1151:
        raise ValueError("Land cover snapshot changed")
    ids = set()
    for i in range(0, total, 100):
        page = fetch(
            f"res-zone-{i:04d}",
            URL
            + urlencode(
                dict(
                    where=WHERE,
                    outFields="objectid,usoagregad,ano",
                    outSR=4326,
                    returnGeometry="true",
                    orderByFields="objectid",
                    resultOffset=i,
                    resultRecordCount=100,
                    f="geojson",
                )
            ),
        )
        if len(page["features"]) != min(100, total - i):
            raise ValueError("Incomplete coverage")
        for feature in page["features"]:
            a = feature["properties"]
            if (
                a["objectid"] in ids
                or a["usoagregad"] != "Áreas residenciais"
                or str(a["ano"]) != "2013"
            ):
                raise ValueError("Invalid residential zone")
            ids.add(a["objectid"])
            yield feature["geometry"]


if __name__ == "__main__":
    print(sum(1 for _ in zones()))


def residential_screen():
    from shapely import STRtree, Point, make_valid
    from shapely.geometry import shape, Polygon
    from collections import Counter

    tree = STRtree([make_valid(shape(g)) for g in zones()])
    lots = Counter()
    eligible = set()

    def observe(a, feature):
        lot = a["COD_LOTE"] or ""
        if not lot.isdigit() or not int(lot):
            return
        lots[str(int(lot))] += 1
        rings = (feature.get("geometry") or {}).get("rings", [])
        if (
            len(rings) == 1
            and 2 <= (a["ALTURA"] or 0) <= 8
            and 30 <= Polygon(rings[0]).area <= 200
        ):
            eligible.add(str(a["FID"]))

    def keep(r):
        return (
            lots[r["parcel"]] == 1
            and r["record"] in eligible
            and tree.query(
                Point(r["longitude"], r["latitude"]), predicate="within"
            ).size
            > 0
        )

    return observe, keep
