"""Project the municipal registers of Palermo and Parma for both consumers."""
from pathlib import Path
import subprocess

from sources import cache


def project(db):
    tmp = cache / "parma.tmp.csv"
    tmp.unlink(missing_ok=True)
    subprocess.run([
        "ogr2ogr", "-f", "CSV", "-lco", "GEOMETRY=AS_XY",
        "-s_srs", "EPSG:7791", "-t_srs", "EPSG:4326",
        "-select", "CIVID,CIVNR,SUBCI,NOMEVIA,NomeANNCSU",
        str(tmp), "/vsizip/" + str((cache/"parma.zip").resolve()),
    ], check=True)
    tmp.replace(cache/"parma.csv")
    db.execute(Path("models/municipal.sql").read_text()).fetchall()
    for name in ("palermo", "parma"):
        output = cache / (name + ".tmp.parquet")
        db.execute(f"copy (from {name} order by id) to '{output}' (format parquet, compression zstd)")
        output.replace(cache/(name+".parquet"))


if __name__ == "__main__":
    import duckdb
    project(duckdb.connect(config={"memory_limit":"2GB","threads":2}))
