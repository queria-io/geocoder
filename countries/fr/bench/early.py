"""Build a separate, pre-survey reader. No transaction files enter this build."""

import hashlib
import os
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.request import urlretrieve

import duckdb

root = Path.cwd()
bridge = "--bridge" in sys.argv
brest = "--brest" in sys.argv
earth = "--earth" in sys.argv
regional = "--regions" in sys.argv or brest or earth
if earth:
    from earth_sources import areas
    from earth_sources import root as earth_dir
folder = (
    root / earth_dir / "index"
    if earth
    else (
        root / ".cache/finistere"
        if brest
        else (
            root / ".cache/regions"
            if regional
            else root / (".cache/bridged" if bridge else ".cache/early")
        )
    )
)
(folder / ".cache/points").mkdir(parents=True, exist_ok=True)
(folder / "src").mkdir(exist_ok=True)
for name in ["node_modules", "macros"]:
    if not (folder / name).exists():
        (folder / name).symlink_to(root / name, target_is_directory=True)
for name in ["sdb.config.ts", "package.json"]:
    shutil.copyfile(root / name, folder / name)
db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
deps = ["29"] if brest else ["08", "53", "61", "971", "974"] if regional else ["69"]
if earth:
    deps = areas
for dep in deps:
    raw = (
        root / earth_dir / f"ban{dep}.gz"
        if earth
        else (
            root / f".cache/panel/ban{dep}.gz"
            if regional
            else root / ".cache/roof/archive.gz"
        )
    )
    raw.parent.mkdir(exist_ok=True)
    if not raw.exists():
        if regional:
            raise ValueError("Run regional_sources.py first")
        urlretrieve(
            "https://adresse.data.gouv.fr/data/ban/adresses/2023-06-07/csv/adresses-69.csv.gz",
            raw,
        )
    digest = hashlib.sha256(raw.read_bytes()).hexdigest()
    print(dep, digest, flush=True)
    if (
        dep == "69"
        and digest != "f78e4b9274a3ac8d59424b21d19c668ece3f1f0627b648ab15c8fed83af8a0ec"
    ):
        raise ValueError("Unexpected archive")
    statement = (
        "insert into archive" if dep != deps[0] else "create temp table archive as"
    )
    db.execute(f"""{statement} select *,lon::double longitude,lat::double latitude,'{dep}' as department,
 date '2023-06-07' updated,row_number() over () source_row,'{digest}' source_sha256
 from read_csv('{raw}',delim=';',quote='"',escape='"',header=true,all_varchar=true,parallel=false)""")
if bridge:
    # Only identity changes are used. Position, postcode and street remain frozen.
    events = root / ".cache/research/events.csv"
    events.parent.mkdir(exist_ok=True)
    if not events.exists():
        urlretrieve(
            "https://www.insee.fr/fr/statistiques/fichier/8740222/v_mvt_commune_2026.csv",
            events,
        )
    if (
        hashlib.sha256(events.read_bytes()).hexdigest()
        != "8b339fad8232e97233af3fd9468715af845e2cf8b14cb67b24d9a301ef8645f1"
    ):
        raise ValueError("Review COG release")
    db.execute(f"""create temp table history as select distinct date_eff,com_av,com_ap,libelle_ap
    from read_csv('{events}',all_varchar=true) where typecom_av='COM' and typecom_ap='COM'
    and date_eff>'2023-06-07' and mod in ('10','31','32')
    qualify min(com_ap) over(partition by com_av,date_eff)=max(com_ap) over(partition by com_av,date_eff)""")
    for (day,) in db.execute(
        "select distinct date_eff from history order by 1"
    ).fetchall():
        db.execute(
            """update archive set nom_ancienne_commune=coalesce(nom_ancienne_commune,nom_commune),
        nom_commune=libelle_ap,code_insee=com_ap from history
        where date_eff=? and archive.code_insee=history.com_av""",
            [day],
        )
for (dep,) in db.execute("select distinct department from archive").fetchall():
    db.execute(f"""copy (from archive where department='{dep}' order by source_row)
    to '{folder}/.cache/points/{dep}.parquet' (format parquet)""")
db.close()
for script, flag in [("entries", ""), ("aux", "AUXILIARY"), ("places", "LOCALITIES")]:
    env = {
        **os.environ,
        "PRE_SURVEY": "1",
        "WITHHELD": "",
        "AUXILIARY": "",
        "LOCALITIES": "",
    }
    if flag:
        env[flag] = "1"
    subprocess.run(
        ["python", str(root / f"scripts/{script}.py")], cwd=folder, env=env, check=True
    )
    subprocess.run(["node_modules/.bin/sdb", "build"], cwd=folder, env=env, check=True)
