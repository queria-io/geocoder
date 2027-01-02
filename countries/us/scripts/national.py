"""Build in sequence. Save immutable SDB files and a per-region receipt last."""

from pathlib import Path
import hashlib, json, os, subprocess, sys, time, shutil
from storage import connect, save
from download import root, states


def build(st, code, client, supplement=False):
    name = "R" + st if supplement else st
    receipt = root / "receipt" / f"{name}.json"
    receipt.parent.mkdir(exist_ok=True)
    roads = sorted(p.stem for p in (root / "roads").glob(code + "???.parquet"))
    if supplement:
        base = root / "receipt" / f"{st}.json"
        if not base.exists():
            raise ValueError("Base index missing")
        primary = set(json.loads(base.read_text()).get("roads", []))
        roads = [c for c in roads if c not in primary]
        if not roads:
            return
    if not roads and not (root / "points" / ("st=" + st)).exists() and st != "US":
        print("No rows", st, flush=True)
        return
    source = [
        Path("sdb.config.ts"),
        *sorted(Path("models").glob("*.sql")),
        *sorted(Path("macros").glob("*.sql")),
        Path("src/aliases.json"),
        Path("scripts/region.py"),
    ]
    if st == "US" and os.getenv("PLACE_BOUNDS") == "1":
        source.append(Path("scripts/place_bounds.py"))
        with (root / "boundaries.parquet").open("rb") as stream:
            boundary_hash = hashlib.file_digest(stream, "sha256").digest()
    else:
        boundary_hash = b""
    version = hashlib.sha256(
        boundary_hash + b"".join(p.read_bytes() for p in source) + json.dumps(roads).encode()
    ).hexdigest()
    folder = Path("public/sdb") / name / "data"
    if (
        receipt.exists()
        and (folder / "manifest.json").exists()
        and json.loads(receipt.read_text())["version"] == version
    ):
        return
    available = shutil.disk_usage(root).free
    if available < 9 * 2**30:
        raise RuntimeError("Insufficient disk for another build")
    start = time.monotonic()
    print("Building", st, len(roads), flush=True)
    env = dict(os.environ, ROAD_CODES=",".join(roads), OUTPUT_REGION=name)
    if supplement:
        env["OMIT_POINTS"] = "1"
    with (root / f"{st}.log").open("w") as out:
        proc = subprocess.Popen(
            ["bash", "scripts/index.sh", st],
            stdout=out,
            stderr=out,
            env=env,
            start_new_session=True,
        )
        while proc.poll() is None:
            if shutil.disk_usage(root).free < 6 * 2**30:
                import signal

                os.killpg(proc.pid, signal.SIGTERM)
                raise RuntimeError("Disk reserve")
            time.sleep(0.5)
        if proc.returncode:
            raise RuntimeError(f"Index failed for {st}")
    files = [p for p in folder.rglob("*") if p.is_file()]
    total = sum(p.stat().st_size for p in files)
    elapsed = time.monotonic() - start
    print(st, total, round(elapsed, 2), flush=True)
    manifest = json.loads((folder / "manifest.json").read_text())
    prefix = "indexes/" + manifest["revision"] + "/" + name + "/"
    if client:
        for path in sorted(files, key=lambda p: p.name == "manifest.json"):
            save(client, path, prefix + str(path.relative_to(folder.parent)))
    meta = dict(
        version=version,
        region=st,
        roads=roads,
        seconds=elapsed,
        bytes=total,
        objectPrefix=prefix,
    )
    receipt.write_text(json.dumps(meta))
    if client:
        save(client, receipt, "receipts/" + name + ".json")


if __name__ == "__main__":
    codes = {**states(), "78": "VI", "66": "GU", "69": "MP", "00": "US"}
    client = connect()
    order = sys.argv[1:] or list(codes.values())
    for st in order:
        try:
            build(st, next(k for k, v in codes.items() if v == st), client)
        except Exception as e:
            print(
                "Stopped",
                st,
                type(e).__name__,
                getattr(e, "response", {})
                .get("ResponseMetadata", {})
                .get("HTTPStatusCode"),
                flush=True,
            )
            sys.exit(1)
