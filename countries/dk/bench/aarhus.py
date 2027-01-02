"""Aarhus Kommune SAVE building geometry check. No DAR data is read."""

import hashlib
import json
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree

from pyproj import Transformer
from shapely.geometry import Polygon

url = "https://webkort.aarhuskommune.dk/wfs/wfs?service=WFS&request=GetFeature&typename=spatialsuite:KP_SAVE_gaeldende_borger&version=2.0.0&srsname=EPSG:25832&outputformat=gml2&propertyName=Adresse,Postnummer,Postdistrikt,registreringsdato,BFEnummer,Anvendelse,Bebygget_areal,ID,GEOM"
path = Path(".cache/save.gml")
if not path.exists():
    subprocess.run(["curl", "-fsS", url, "-o", path], check=True)
if (
    hashlib.sha256(path.read_bytes()).hexdigest()
    != "09532cee524848ec8fefda3b7100741ec13d36b3301d04b1f93e43ff782a1e42"
):
    raise ValueError("Review the changed municipal SAVE layer before using it")
transform = Transformer.from_crs(25832, 4326, always_xy=True)
data = []
counts = Counter()
for member in ElementTree.parse(path).iterfind(".//{*}featureMember"):
    attrs = {x.tag.split("}")[-1]: x.text for x in member[0]}
    label = attrs.get("Adresse") or ""
    key = (attrs["Postnummer"], re.sub(r"\W", "", label.casefold()))
    counts[key] += 1
    data.append((key, attrs, member))


def ring(elem):
    return [tuple(map(float, p.split(","))) for p in elem.text.split()]


panels = defaultdict(list)
skips = Counter()
for key, a, m in data:
    match = re.fullmatch(
        r"(.+?)\s+(\d{1,3}[A-ZÆØÅ]?)", a["Adresse"].strip(), re.IGNORECASE
    )
    if not match or not re.fullmatch(r"\d{4}", key[0] or ""):
        skips["parse"] += 1
        continue
    if counts[key] != 1:
        skips["multiple"] += 1
        continue
    shapes = m.findall(".//{*}Polygon")
    if len(shapes) != 1:
        skips["multipart"] += 1
        continue
    shell, *holes = map(ring, shapes[0].findall(".//{*}coordinates"))
    polygon = Polygon(shell, holes)
    if not polygon.is_valid or polygon.area <= 0:
        skips["geometry"] += 1
        continue
    center = polygon.centroid
    if not polygon.contains(center):
        center = polygon.representative_point()
    lon, lat = transform.transform(center.x, center.y)
    if not (9 < lon < 11 and 55 < lat < 57):
        raise ValueError("Check axes")
    use = a.get("Anvendelse") or ""
    category = (
        "detached"
        if use == "Fritliggende enfamiliehus"
        else "multifamily"
        if use.startswith("Etagebolig")
        else "farmhouse"
        if use == "Stuehus til landbrugsejendom"
        else "row"
        if "Række-" in use
        else "other"
        if use
        else "unknown"
    )
    bfe = a.get("BFEnummer")
    # Keep unknown properties outside both partitions.
    panel = (
        "unlinked"
        if not bfe
        else "check"
        if hashlib.sha256(("save1/" + bfe).encode()).digest()[0] < 128
        else "dev"
    )
    panels[panel].append(
        {
            "id": a["ID"],
            "address": a["Adresse"]
            + ", "
            + key[0]
            + " "
            + (a.get("Postdistrikt") or ""),
            "postal_code": key[0],
            "street": match[1],
            "house_number": match[2].upper(),
            "latitude": lat,
            "longitude": lon,
            "local_government_code": "0751",
            "region": "Midtjylland",
            "pattern": category,
            "source": "aarhus-save",
        }
    )
print("excluded", skips)
for panel, items in panels.items():
    raw = json.dumps(sorted(items, key=lambda x: x["id"]), ensure_ascii=False).encode()
    Path(".cache/save-" + panel + ".json").write_bytes(raw)
    print(panel, len(items), hashlib.sha256(raw).hexdigest())

# Preserve all municipal geometries outside the index path, including
# multi-part sites and sites ineligible for evaluation.
import duckdb
from shapely.geometry import MultiPolygon

with Path(".cache/save.ndjson").open("w") as output:
    for _, attrs, member in data:
        parts = []
        for shape in member.findall(".//{*}Polygon"):
            outer, *inner = map(ring, shape.findall(".//{*}coordinates"))
            parts.append(Polygon(outer, inner))
        if not parts:
            raise ValueError("Missing polygon")
        fields = {
            name: attrs.get(name)
            for name in [
                "ID",
                "Adresse",
                "Postnummer",
                "Postdistrikt",
                "registreringsdato",
                "Anvendelse",
                "Bebygget_areal",
            ]
        }
        fields["geometry_wkt"] = MultiPolygon(parts).wkt
        print(json.dumps(fields), file=output)
db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
db.execute("""copy (
select ID as source_id, Adresse as address,Postnummer as postal_code,Postdistrikt as postal_town,
registreringsdato as registration_date_raw,Anvendelse as building_use,
Bebygget_areal as built_area_raw,geometry_wkt
from read_json('.cache/save.ndjson',format='newline_delimited',columns={
 'ID':'VARCHAR','Adresse':'VARCHAR','Postnummer':'VARCHAR','Postdistrikt':'VARCHAR',
 'registreringsdato':'VARCHAR','Anvendelse':'VARCHAR','Bebygget_areal':'VARCHAR','geometry_wkt':'VARCHAR'})
) to '.cache/save.parquet' (format parquet)""")
