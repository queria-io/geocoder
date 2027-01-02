"""Export official polygons and searchable place names. No personal fields."""

from download import root, states
import shapefile, shapely, csv
from shapely.geometry import shape

codes = {**states(), "78": "VI", "66": "GU", "69": "MP", "60": "AS"}
with (root / "areas.csv").open("w") as f:
    w = csv.writer(f)
    w.writerow(["kind", "geoid", "st", "name", "geometry"])
    for file in [root / "counties.zip", *sorted(root.glob("place_*.zip"))]:
        with shapefile.Reader(str(file)) as src:
            for r in src.iterShapeRecords():
                row = r.record
                geom = shape(r.shape.__geo_interface__)
                if geom.is_empty:
                    continue
                w.writerow(
                    [
                        "county" if file.name == "counties.zip" else "place",
                        row.GEOID,
                        codes[row.STATEFP],
                        row.NAME,
                        shapely.to_geojson(geom),
                    ]
                )
        print(file.name, len(src), flush=True)
