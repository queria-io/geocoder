"""Build a Florida review index without changing the normal regional cache."""

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def build(with_hillsborough=False):
    root = Path(__file__).resolve().parents[1]
    inputs = {}
    for name in ("US_CENSUS", "US_TRANSPORTATION", "FLORIDAREVENUE"):
        key = "UPSTREAM_" + name
        path = Path(os.environ.get(key, ""))
        if not path.is_absolute() or not path.is_file() or not path.stat().st_size:
            raise SystemExit(f"Expected an absolute path to a pinned catalog in {key}")
        inputs[key] = str(path)
    token = os.environ.get("DBT_ENV_SECRET_QUERIA_TOKEN")
    if not token:
        raise SystemExit("Set DBT_ENV_SECRET_QUERIA_TOKEN for the private catalogs")
    if not (root / "node_modules/.bin/sdb").is_file():
        raise SystemExit("Run npm ci first")
    cache = root / ".cache"
    cache.mkdir(exist_ok=True)
    work = Path(tempfile.mkdtemp(dir=cache, prefix="fl-catalog-"))
    print(f"Isolated build directory {work}", flush=True)
    for folder in ("catalog", "models", "macros", "src"):
        shutil.copytree(root / folder, work / folder)
    for file in ("dbt_project.yml", "profiles.yml", "package.json", "sdb.config.ts"):
        shutil.copyfile(root / file, work / file)
    (work / "node_modules").symlink_to(root / "node_modules", target_is_directory=True)
    (work / ".cache").mkdir()
    if with_hillsborough:
        shutil.copyfile(
            cache / "sites-hillsborough.parquet",
            work / ".cache/sites-hillsborough.parquet",
        )
    # Inherit neither evaluation switches nor the read token in later stages.
    env = {
        "PATH": os.environ["PATH"],
        "HOME": os.environ["HOME"],
        "REGION": "FL",
        "HOLDOUT": "parcel",
        "FL_PARCELS": "catalog",
        "DBT_SEND_ANONYMOUS_USAGE_STATS": "false",
    }
    subprocess.run(
        [
            "dbt",
            "run",
            "--profiles-dir",
            "catalog",
            "--select",
            "catalog_points",
            "catalog_roads",
        ],
        cwd=work,
        check=True,
        env={**env, **inputs, "DBT_ENV_SECRET_QUERIA_TOKEN": token},
    )
    args = ["--with-hillsborough"] if with_hillsborough else []
    subprocess.run(
        [sys.executable, "catalog/verify.py", *args], cwd=work, env=env, check=True
    )
    if with_hillsborough:
        env.update(LOCAL_SITES="hillsborough", FL_CITY_HINTS="1")
    subprocess.run(
        [
            "dbt",
            "run",
            "--profiles-dir",
            ".",
            "--select",
            "streets",
            "addresses",
            "entries",
        ],
        cwd=work,
        env=env,
        check=True,
    )
    subprocess.run(["node_modules/.bin/sdb", "build"], cwd=work, env=env, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--with-hillsborough", action="store_true")
    build(parser.parse_args().with_hillsborough)
