"""Compile pinned Wisconsin county centerlines into an opt-in SDB region."""

from collections import Counter
import hashlib, json, os, re, subprocess, sys
from pathlib import Path
import duckdb

base = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(base / "scripts"))
from download import get


def sides(county, feature, source):
    geometry = feature["geometry"]
    if not geometry or geometry["type"] != "LineString":
        return
    line = geometry["coordinates"]
    if len(line) < 2 or not all(
        len(xy) == 2 and -93 < xy[0] < -86 and 42 < xy[1] < 48 for xy in line
    ):
        return
    f = feature["properties"]
    if county == "55071":
        route = {"CTH": "County Road", "STH": "State Highway", "USH": "US Highway"}.get(
            f["PRE_CNTY"], f["PRE_CNTY"]
        )
        street = " ".join(
            x.strip()
            for x in [route, f["PRE_DIR"], f["NAME"], f["RD_TYPE"], f["SUFFIX"]]
            if x
        )
    elif county == "55141" and f["RdStatus"] == "Constructed":
        street = f["FullStNm"]
    else:
        return
    if not street or not street.strip():
        return
    for side in "LR":
        if county == "55071":
            a, b = [f[side + "_" + k + "_ADD"] for k in "FT"]
            postal = f["ZIP" + side]
        else:

            def field(k):
                return f[k + "_" + side]

            if (field("CntyName") or "").upper() != "WOOD COUNTY":
                continue
            if any(str(field(k) or "").strip() for k in ("acAddPre", "acAddSuf")):
                continue
            a, b = field("acFrAdd"), field("acToAdd")
            postal = field("ZIPCode")
        a, b, postal = [str(v or "").strip() for v in [a, b, postal]]
        if not re.fullmatch(r"\d{5}", postal) or not a.isdigit() or not b.isdigit():
            continue
        a, b = int(a), int(b)
        if min(a, b) <= 0 or a % 2 != b % 2:
            continue
        parity = "EO"[a % 2]
        if county == "55141" and field("Parity") not in (None, parity):
            continue
        yield dict(
            kind="range",
            id=f"COUNTY:{county}:{source['version']}:{f['OBJECTID']}{side}",
            geoid=county,
            provider=source["credit"],
            street=street,
            zip=postal,
            a=a,
            b=b,
            parity=parity,
            line=line,
        )


def collect(county, source, resolve):
    ids = set()
    for page in source["pages"]:
        data = resolve(page).read_bytes()
        if hashlib.sha256(data).hexdigest() != page["sha256"]:
            raise ValueError("Review changed county release")
        for f in json.loads(data)["features"]:
            oid = f["properties"]["OBJECTID"]
            if oid in ids:
                raise ValueError("Repeated feature")
            ids.add(oid)
            yield from sides(county, f, source)
    if len(ids) != source["n"]:
        raise ValueError("Incomplete snapshot")


def build(root, manifest, resolve):
    rows = [r for c, m in manifest.items() for r in collect(c, m, resolve)]
    names = sorted(set(r["street"] for r in rows))
    js = "const {street}=require('./src/parse.ts');console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0,'utf8')).map(street)))"
    keys = dict(
        zip(
            names,
            json.loads(
                subprocess.check_output(
                    ["node", "--import", "tsx", "-e", js],
                    cwd=base,
                    input=json.dumps(names).encode(),
                )
            ),
            strict=True,
        )
    )
    cache = root / ".cache"
    cache.mkdir()
    with (cache / "entries.jsonl").open("w") as fp:
        for r in rows:
            k = "C:WI:" + r["zip"] + ":" + keys[r["street"]]
            print(
                json.dumps(dict(k=k, v=json.dumps(r, separators=(",", ":")))), file=fp
            )
    db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
    db.read_json(
        str(cache / "entries.jsonl"), columns={"k": "VARCHAR", "v": "VARCHAR"}
    ).write_parquet(str(cache / "entries.parquet"))
    db.close()
    for name in ("node_modules", "sdb.config.ts", "package.json"):
        (root / name).symlink_to(base / name)
    (root / "src").mkdir()
    subprocess.run(
        ["node_modules/.bin/sdb", "build"],
        cwd=root,
        env=dict(PATH=os.environ["PATH"], HOME=os.environ["HOME"], REGION="CW"),
        check=True,
    )
    print(Counter(r["geoid"] for r in rows))


if __name__ == "__main__":
    root = Path(sys.argv[1]).resolve()
    root.mkdir(parents=True, exist_ok=False)
    manifest = json.loads(Path(__file__).with_name("sources.json").read_bytes())
    build(root, manifest, lambda page: get(page["sha256"] + ".geojson", page["url"]))
