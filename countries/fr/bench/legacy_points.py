"""Project the archived BAN for offline diagnostics. No coordinates enter the API."""

from pathlib import Path

import duckdb

root = Path(".cache/legacy")
folder = root / "points"
folder.mkdir(parents=True, exist_ok=True)
db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
for area in ("panel", "earth", "replication", "legacy"):
    for p in sorted(Path(".cache", area).glob("ban*.gz")):
        dep = p.stem[3:]
        if not dep.isalnum() or not Path(".cache/points", dep + ".parquet").exists():
            raise ValueError("Unexpected department")
        dest = folder / (dep + ".parquet")
        if dest.exists() and dest.stat().st_mtime > max(
            p.stat().st_mtime, Path(__file__).stat().st_mtime
        ):
            continue
        tmp = dest.with_suffix(".part")
        count = db.execute(f"""copy (
         select code_insee as commune, code_postal as postal, nom_voie as label,
          numero as num, rep as suffix, id_fantoir as road, lon::double as lng,lat::double as lat
         from read_csv('{p}', delim=';',quote='"',escape='"',header=true,all_varchar=true,parallel=false)
         where nom_voie is not null and lon is not null and lat is not null
        ) to '{tmp}' (format parquet,compression zstd)""").fetchone()[0]
        tmp.replace(dest)
        print(dep, count, flush=True)
