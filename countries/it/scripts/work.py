"""Probe and verify objects only in geocoder-work/it. Requires boto3."""
import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import shutil
from tempfile import NamedTemporaryFile
import uuid

from sources import cache, digest, extension, sources, truth

BUCKET = "geocoder-work"
RESERVE = 5 * 1024**3


def locked_inputs(include_reference, include_dbgt=False):
    if include_dbgt:
        from dbgt import CODES
        pins = json.loads(Path("dbgt.json").read_text())
        if set(pins) != set(CODES):
            raise ValueError("Incomplete DBGT lock")
        for code in CODES:
            yield f"dbgt{code}.zip", pins[code]["sha256"]
    locks = [(sources, "sources.json")]
    if include_reference:
        locks.extend([(truth, "reference.json"), (extension, "extension.json")])
    for files, lock in locks:
        hashes = json.loads(Path(lock).read_text())
        if set(files) != set(hashes):
            raise ValueError("Incomplete input lock")
        for key in files:
            yield key, hashes[key]


def restore(s3, root, key, sha):
    # Recreate only raw inputs with a known digest. Regenerate all derivatives.
    if Path(key).name != key or key in ("", ".", ".."):
        raise ValueError("Invalid input name")
    dest = root / key
    if dest.exists():
        if digest(dest) != sha:
            raise ValueError("Local input differs from the lock")
        return
    obj = s3.get_object(Bucket=BUCKET, Key=f"it/sha256/{sha}/{key}")
    with closing(obj["Body"]) as body:
        if shutil.disk_usage(root).free < RESERVE + obj["ContentLength"]:
            raise OSError("Insufficient disk")
        with NamedTemporaryFile(dir=root) as out:
            h = hashlib.sha256()
            for chunk in body.iter_chunks(chunk_size=1024*1024):
                h.update(chunk)
                out.write(chunk)
            if h.hexdigest() != sha:
                raise ValueError("Checkpoint mismatch")
            out.flush()
            # Atomic creation without replacing a concurrently restored file.
            os.link(out.name, dest)


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--save", action="store_true")
    mode.add_argument("--restore", action="store_true")
    parser.add_argument("--with-reference", action="store_true")
    parser.add_argument("--with-dbgt", action="store_true")
    args = parser.parse_args()
    names = ("R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")
    if not all(os.getenv(name) for name in names):
        raise SystemExit("Work bucket variables missing")
    import boto3
    endpoint, key, secret = [os.environ[n] for n in names]
    s3 = boto3.client("s3", region_name="auto", endpoint_url=endpoint,
                      aws_access_key_id=key, aws_secret_access_key=secret)
    probe = "it/probe/" + uuid.uuid4().hex
    s3.put_object(Bucket=BUCKET, Key=probe, Body=b"it")
    try:
        with closing(s3.get_object(Bucket=BUCKET, Key=probe)["Body"]) as body:
            if body.read() != b"it":
                raise ValueError("Probe mismatch")
    finally:
        s3.delete_object(Bucket=BUCKET, Key=probe)
    if s3.list_objects_v2(Bucket=BUCKET, Prefix=probe)["KeyCount"]:
        raise ValueError("Delete failed")
    if not (args.restore or args.save):
        return
    inputs = dict(locked_inputs(args.with_reference, args.with_dbgt))
    if args.restore:
        for key, sha in inputs.items():
            try:
                restore(s3, cache, key, sha)
            except s3.exceptions.NoSuchKey:
                print("Not checkpointed", key)
                continue
            print("Verified", key)
        return
    paths = [cache/k for k in inputs]
    if args.with_dbgt:
        for code, pin in json.loads(Path("dbgt.json").read_text()).items():
            for table in pin["tables"]:
                path = cache / f"{table}-{code}.parquet"
                if not path.is_file():
                    raise FileNotFoundError(path)
                paths.append(path)
    paths += [cache/(k+".parquet") for k in ("cities","points","localita")]
    paths += sorted((cache/"index").rglob("*"))
    for path in paths:
        rel = str(path.relative_to(cache))
        if not path.is_file() and rel not in inputs:
            continue
        sha = digest(path)
        if rel in inputs and inputs[rel] != sha:
            raise ValueError("Input differs from the lock")
        name = f"it/sha256/{sha}/{rel}"
        found = s3.list_objects_v2(Bucket=BUCKET, Prefix=name, MaxKeys=1)
        if not any(o["Key"] == name for o in found.get("Contents", [])):
            s3.upload_file(str(path), BUCKET, name)
        with closing(s3.get_object(Bucket=BUCKET, Key=name)["Body"]) as body:
            h = hashlib.sha256()
            for chunk in body.iter_chunks(chunk_size=1024*1024):
                h.update(chunk)
            if h.hexdigest() != sha:
                raise ValueError("Checkpoint mismatch")
        print(name)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit(type(exc).__name__+" during R2 check") from None
