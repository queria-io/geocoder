"""Generate local, publisher-specific dbt and DuckLake projects from checked Parquet."""

import csv
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import yaml

root = Path(".cache").resolve()
rows = list(csv.DictReader((root / "inventory.csv").open()))
if len(rows) != 109 or any(not r["rnb"] for r in rows):
    raise ValueError("Missing RNB inventory")
complete = [
    r
    for r in rows
    if r["numbered_expected"] == r["numbered_observed"]
    and int(r["numbered_expected"] or 0)
]
labels = {
    "department": "Department code including leading zeros",
    "source_sha1": "Publisher SHA-1 of the regional archive",
    "source_sha256": "SHA-256 of the source response",
    "source_row": "One-based row within the decompressed export",
    "updated_on": "Publisher modification date",
    "updated": "Publisher modification date",
    "retrieved": "WFS retrieval time in UTC",
    "source_url": "Source file or request URL",
    "rnb_id": "National building identifier",
    "status": "Building status including demolition",
    "latitude": "WGS84 latitude of representative point in degrees",
    "longitude": "WGS84 longitude of representative point in degrees",
    "code_dep": "Department code supplied by DGFiP",
    "code_commune": "Municipality code within department",
    "code_voie": "Road or locality code within municipality",
    "code_type_topo": "Entity class, 13 municipality or 14 road or locality",
    "nature_de_voie": "Road type abbreviation",
    "libelle": "Fiscal label",
    "annulation": "Cancellation indicator, retained for auditing",
    "date_derniere_transition": "Transition date string, zeros represent an unknown date",
    "cleabs": "IGN section identifier",
    "wkb_hex": "Two-dimensional WGS84 line as hexadecimal WKB, longitude first",
}
for side, direction in [("gauche", "left"), ("droite", "right")]:
    for edge, description in [("debut", "start"), ("fin", "end")]:
        labels[f"borne_{edge}_{side}"] = f"Original {direction} {description} number"
    labels[f"insee_commune_{side}"] = direction.capitalize() + " municipality code"
    labels[f"nom_voie_ban_{side}"] = direction.capitalize() + " BAN road label"
    labels["alias_" + ("droit" if side == "droite" else side)] = (
        direction.capitalize() + " alternative label"
    )


def dump(path, value):
    path.write_text(yaml.safe_dump(value, sort_keys=False, allow_unicode=True))


def generate(
    name,
    schema,
    table,
    publisher,
    url,
    title,
    description,
    columns,
    keys,
    paths,
    links,
    expected,
):
    if sys.argv[1:] and name not in sys.argv[1:]:
        return
    dest = root / "packages" / name
    for part in ["schemas", "models", "tests"]:
        (dest / part).mkdir(exist_ok=True, parents=True)
    source = dict(id=schema, title=title, url=url)
    package = json.loads(Path("datapackage.json").read_text())
    package.update(
        name=name,
        title=dict(en=title),
        description=dict(en=description),
        topics=dict(en=["France", schema]),
        sources=[source],
        contributors=[dict(id=schema, title=publisher, url=url, roles=["publisher"])],
        update_frequency="irregular",
    )
    (dest / "datapackage.json").write_text(json.dumps(package, indent=2) + "\n")
    dump(
        dest / f"schemas/{schema}.fdl.yml",
        {
            "$schema": "https://fdl.queria.io/schemas/schema/v1.json",
            "schema": schema,
            "title": {"en": title},
        },
    )
    metadata = {
        "$schema": "https://fdl.queria.io/schemas/table/v1.json",
        "table": schema + "." + table,
        "title": {"en": title},
        "description": {"en": description},
        "sources": [schema],
        "primary_key": keys,
        "columns": [
            dict(name=k, title=dict(en=k), description=dict(en=labels[k]))
            for k in columns
        ],
    }
    dump(dest / f"models/{table}.fdl.yml", metadata)
    dump(
        dest / "models/schema.yml",
        {
            "version": 2,
            "models": [
                dict(
                    name=table,
                    description=description,
                    columns=[
                        dict(
                            name=k,
                            description=labels[k],
                            **({"data_tests": ["not_null"]} if k in keys else {}),
                        )
                        for k in columns
                    ],
                )
            ],
        },
    )
    dump(
        dest / "dbt_project.yml",
        dict(
            name=name,
            version="1.0.0",
            profile=name,
            models={name: {"+materialized": "table"}},
        ),
    )
    (dest / "profiles.yml").write_text(
        Path("profiles.yml")
        .read_text()
        .replace("fr_ban", name)
        .replace("schema: ban", "schema: " + schema)
    )
    (dest / ".dbtignore").write_text("**/*.fdl.yml\n")
    (dest / ".cache").mkdir(exist_ok=True)
    with (dest / "sources.csv").open("w") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["digest", "source_url"])
        writer.writerows(sorted(links.items()))
    digest = "source_sha1" if name == "fr_rnb" else "source_sha256"
    select = ", ".join(
        "hex(wkb_4326) as wkb_hex" if k == "wkb_hex" else k for k in columns
    )
    files = [str(p.relative_to(root)) for p in paths]
    inputs = ",".join("'../../" + p + "'" for p in files)
    sql = f"""select {select} from read_parquet([{inputs}], hive_partitioning=false) t
join read_csv('sources.csv',all_varchar=true) s on t.{digest}=s.digest
"""
    (dest / f"models/{table}.sql").write_text(sql)
    ref = "{{ ref('" + table + "') }}"
    (dest / "tests/coverage.sql").write_text(
        f"select count(*) as n from {ref} having count(*) <> {expected}\n"
    )
    (dest / "tests/unique_source.sql").write_text(
        f"select {', '.join(keys)} from {ref} group by all having count(*)>1 limit 1\n"
    )
    print(name, expected, flush=True)
    if os.getenv("BUILD_PACKAGES") == "1":
        if shutil.disk_usage(root).free < 8_000_000_000:
            raise SystemExit("Disk reserve")
        env = {
            **os.environ,
            "HOME": str(root / "local"),
            "FDL_WORKING": str(dest / ".cache/catalog.sqlite"),
            "FDL_DATA_PATH": str(dest / ".cache/lake"),
            "DBT_SEND_ANONYMOUS_USAGE_STATS": "false",
        }
        subprocess.run(
            [
                "dbt",
                "build",
                "--profiles-dir",
                ".",
                "--target",
                "fdl",
                "--no-version-check",
                "--no-partial-parse",
            ],
            cwd=dest,
            env=env,
            check=True,
        )


generate(
    "fr_rnb",
    "rnb",
    "batiments",
    "RNB",
    "https://www.data.gouv.fr/datasets/referentiel-national-des-batiments/",
    "Référentiel National des Bâtiments",
    "RNB building statuses and representative points by department. Retains demolished buildings. Credit RNB with the regional date.",
    "rnb_id status department latitude longitude updated_on source_sha1 source_url".split(),
    ["department", "rnb_id"],
    [root / "buildings" / (r["department"] + ".parquet") for r in rows],
    {r["rnb_sha1"]: r["rnb_url"] for r in rows},
    sum(int(r["rnb"]) for r in rows),
)
receipt = json.loads((root / "research/topo-receipt.json").read_text())
generate(
    "fr_dgfip",
    "topo",
    "entites_topographiques",
    "DGFiP",
    "https://www.data.gouv.fr/datasets/fichier-des-entites-topographiques-topo-dgfip-1",
    "DGFiP TOPO",
    "Fiscal municipalities, roads and named localities including cancellations. Credit DGFiP, 2026-12-09.",
    "code_dep code_commune code_voie code_type_topo nature_de_voie libelle annulation date_derniere_transition source_row updated source_sha256 source_url".split(),
    ["source_sha256", "source_row"],
    sorted((root / "topo").glob("*/data_*.parquet")),
    {receipt["sha256"]: receipt["url"]},
    7837899,
)
paths = []
links = {}
for r in complete:
    for offset in range(0, int(r["numbered_observed"]), 5000):
        key = f"{r['department']}-{offset}"
        paths.append(root / "sections" / (key + ".parquet"))
        page = json.loads((root / "numbered" / (key + ".meta")).read_text())
        links[page["sha256"]] = page["url"]
generate(
    "fr_ign",
    "bdtopo",
    "troncon_de_route",
    "IGN",
    "https://www.data.gouv.fr/datasets/bd-topo-r/",
    "BD TOPO numbered road sections",
    "Partial coverage, complete page sets only. Partitioned by left municipality. Credit IGN with the WFS retrieval date. Departments: "
    + ", ".join(r["department"] for r in complete),
    "cleabs department insee_commune_gauche insee_commune_droite nom_voie_ban_gauche nom_voie_ban_droite alias_gauche alias_droit borne_debut_gauche borne_fin_gauche borne_debut_droite borne_fin_droite wkb_hex retrieved source_sha256 source_url".split(),
    ["department", "cleabs"],
    paths,
    links,
    sum(int(r["numbered_observed"]) for r in complete),
)
