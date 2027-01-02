"""Project only exact council labels. Never use postcode proximity to assign a UPRN."""

import csv, json, re, zipfile, subprocess
import openpyxl
from pathlib import Path
from collections import defaultdict

import duckdb
import pyarrow as pa
import pyarrow.csv as pc
import pyarrow.compute as compute
from bs4 import BeautifulSoup
from pyproj import Transformer
from listings import FILES, acquire

manifest = json.loads(Path("scripts/registers.json").read_text())
FILES.update(manifest)
files = {name: acquire(name) for name in manifest}


def clean(x):
    return " ".join(x.upper().split())


def labels():
    table = BeautifulSoup(files["council-ep.html"].read_bytes(), "html.parser")
    assert [x.get_text(strip=True) for x in table.select("th")][0:7:6] == [
        "address",
        "uprn",
    ]
    for i, tr in enumerate(table.select("tr")[1:], 1):
        c = tr.select("td")
        parts = [clean(p) for p in c[0].get_text(strip=True).splitlines()]
        assert len(c) == 14 and parts[-2] == "SURREY"
        yield (
            ", ".join(parts[:-2]),
            "EPS",
            i,
            parts[-1],
            str(int(c[6].get_text(strip=True))),
        )
    with files["council-lc.csv"].open(encoding="utf-8-sig", newline="") as f:
        rows = csv.reader(f, delimiter=";")
        assert next(rows) == ["property_number", "street_name", "postcode"]
        for i, (num, street, unit) in enumerate(rows, 1):
            n, s = clean(num), clean(street)
            if re.fullmatch(r"[0-9]+[A-Z]?", n) and re.fullmatch(r"[A-Z][A-Z '-]+", s):
                yield f"{n} {s}, LEICESTER", "LEI", i, clean(unit), ""
    for i, row in enumerate(json.loads(files["council-cm.json"].read_bytes()), 1):
        m = re.fullmatch(
            r"([A-Z0-9 ,.('&/)-]+) LONDON ((?:NW|WC|N|W|EC)\d[A-Z0-9]? \d[A-Z]{2})",
            clean(row["property_address"]),
        )
        if not m or not re.search("[0-9]", m[1]) or not re.search("[A-Z]", m[1]):
            continue
        street = m[1].rstrip(", ")
        if not re.search(r"\b(?:C/O|MR|MRS|MS|MISS|ATTN|TEL|CONTACT)\b|\d{7}", street):
            yield street + ", LONDON", "CAM", i, m[2], ""

    for s, i, address in extra_labels():
        m = re.fullmatch(
            r"([A-Z0-9' ,.\-/&]+?)[, ]+([A-Z]{1,2}\d[A-Z0-9]? \d[A-Z]{2})",
            clean(address),
        )
        if m:
            label = m[1].removesuffix(", HERTFORDSHIRE").removesuffix(", DEVON")
            if s == "MDV" and re.search(r"\d", label.split(",")[-1]):
                # Do not accept an unqualified street as a town.
                label += ", MID DEVON"
            if "," in label:
                yield label, s, i, m[2], ""


def extra_labels():
    # Only the standalone premises field, never the licence holder's address.
    text = subprocess.check_output(
        ["pdftotext", "-layout", str(files["east.pdf"]), "-"]
    ).decode()
    pages = [p for p in text.split("\f") if p.strip()]
    assert len(pages) == 97
    for i, page in enumerate(pages, 1):
        if page.count("\nAddress\n") != 1:
            continue
        block = page.split("\nAddress\n")[1].split("\n\n")[0]
        if "Licence Holder" in block or ":" in block:
            continue
        yield "EHT", i, ", ".join(block.splitlines())
    book = openpyxl.load_workbook(files["md.xlsx"], read_only=True)
    try:
        for i, (value,) in enumerate(
            book.active.iter_rows(min_row=3, min_col=2, max_col=2, values_only=True), 3
        ):
            if i == 3:
                assert value == "Address of the licensed HMO"
            elif value:
                yield "MDV", i, value
    finally:
        book.close()


def key(label):
    return re.sub(r"\s*,\s*", ", ", label)


groups = defaultdict(list)
for label, source, i, unit, uprn in labels():
    groups[key(label)].append((source, i, unit.replace(" ", ""), uprn))
assert len(groups) == 4256
items = [
    (k, *g[0]) for k, g in groups.items() if len({(s, p, u) for s, _, p, u in g}) == 1
]
wanted = {int(u) for _, _, _, _, u in items if u}
assert len(wanted) == 111
# Read just the columns needed from the South East member. Check district and
# postcode independently of the identifier, including the original record number.
points = {}

types = {
    "UPRN": pa.int64(),
    "GRIDGB1E": pa.float64(),
    "GRIDGB1N": pa.float64(),
    "PCDS": pa.string(),
    "LAD26CD": pa.string(),
}
with (
    zipfile.ZipFile(files["directory.zip"]) as z,
    z.open("Data/ONSUD_E128_SEP_2026_SE.csv") as f,
):
    offset = 0
    for batch in pc.open_csv(
        f,
        read_options=pc.ReadOptions(use_threads=False, block_size=4194304),
        convert_options=pc.ConvertOptions(
            include_columns=list(types), column_types=types
        ),
    ):
        for idx in compute.indices_nonzero(
            compute.is_in(batch["UPRN"], value_set=pa.array(sorted(wanted)))
        ).to_pylist():
            u, x, y, p, d = (batch[n][idx].as_py() for n in types)
            assert (
                d == "E07000208"
                and str(u) not in points
                and 510000 < x < 530000
                and 150000 < y < 175000
            )
            points[str(u)] = (x, y, p.replace(" ", ""), offset + idx + 1)
        offset += batch.num_rows
assert offset == 5667157 and len(points) == 111
proj = Transformer.from_crs(27700, 4326, always_xy=True, allow_ballpark=False)
rows = []
for k, s, i, p, u in items:
    if u:
        x, y, unit, line = points[u]
        assert unit == p
        lon, lat = proj.transform(x, y, errcheck=True)
    else:
        lat = lon = None
        line = 0
    rows.append(
        dict(k=k, council=s, origin=i, pc=p, uprn=u, lat=lat, lon=lon, directory=line)
    )
db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
db.register("labels", pa.Table.from_pylist(rows))
db.execute("""copy (
 select l.k, l.council,l.origin,l.pc,l.uprn,l.directory,
 coalesce(l.lat,e.latitude) as latitude,coalesce(l.lon,e.longitude) as longitude,
 e.member,e.record,e.pqi
 from labels l join '.cache/entries.parquet' e on e.k='P:'||l.pc
 where e.district='England' or starts_with(e.district,'E')
 order by l.k) to '.cache/registers.parquet' (format parquet,compression zstd)""")
counts = db.execute(
    "select council,count(*),count(distinct k) from '.cache/registers.parquet' group by 1 order by 1"
).fetchall()
print(counts)
assert counts == [
    ("CAM", 3235, 3235),
    ("EHT", 90, 90),
    ("EPS", 111, 111),
    ("LEI", 785, 785),
    ("MDV", 16, 16),
]

# Filter unrelated places in memory before loading the extra SDB table.
places = sorted({row["k"].split(", ")[-1] for row in rows})
assert all(re.fullmatch(r"[A-Z][A-Z '-]+", x) for x in places)
Path("src/register-places.generated.ts").write_text(
    "export default new Set(" + json.dumps(places) + ");\n"
)
