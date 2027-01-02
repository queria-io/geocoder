"""Optional verified, content-addressed FI checkpoints in the work bucket."""

import hashlib
import json
import os
from pathlib import Path
import secrets
import sys

BUCKET = "geocoder-work"
PREFIX = "fi/ryhti/20260930/"
ROOT = Path(".cache/ryhti-20260930")


def digest(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()


def probe(r2):
    key = PREFIX + "probe/" + secrets.token_hex(16)
    token = secrets.token_bytes(16)
    r2.put_object(Bucket=BUCKET, Key=key, Body=token)
    try:
        if r2.get_object(Bucket=BUCKET, Key=key)["Body"].read() != token:
            raise ValueError("Probe read failed")
    finally:
        r2.delete_object(Bucket=BUCKET, Key=key)
    if r2.list_objects_v2(Bucket=BUCKET, Prefix=key).get("KeyCount"):
        raise ValueError("Probe delete failed")


def backup(r2):
    files = {}
    for path in sorted(ROOT.glob("district=*/*.parquet")):
        with path.open("rb") as stream:
            sha = digest(stream)
        key = PREFIX + "parts/" + sha
        existing = r2.list_objects_v2(Bucket=BUCKET, Prefix=key).get("Contents", [])
        if not any(x["Key"] == key for x in existing):
            with path.open("rb") as stream:
                r2.put_object(Bucket=BUCKET, Key=key, Body=stream)
        response = r2.get_object(Bucket=BUCKET, Key=key)
        h = hashlib.sha256()
        for block in response["Body"].iter_chunks(1024 * 1024):
            h.update(block)
        if h.hexdigest() != sha:
            raise ValueError("Part verification failed")
        files[str(path.relative_to(ROOT))] = sha
    if len({Path(p).parent for p in files}) != 101:
        raise ValueError("Incomplete snapshot")
    data = json.dumps(files, sort_keys=True).encode()
    revision = hashlib.sha256(data).hexdigest()
    r2.put_object(Bucket=BUCKET, Key=PREFIX + "manifests/" + revision, Body=data)
    print(revision)


def restore(r2, revision):
    if ROOT.exists():
        raise ValueError("Select a fresh working directory")
    data = r2.get_object(Bucket=BUCKET, Key=PREFIX + "manifests/" + revision)[
        "Body"
    ].read()
    if hashlib.sha256(data).hexdigest() != revision:
        raise ValueError("Manifest digest differs")
    stage = ROOT.parent / ("restore-" + revision)
    for name, sha in json.loads(data).items():
        path = stage / name
        if (
            not path.resolve().is_relative_to(stage.resolve())
            or path.suffix != ".parquet"
        ):
            raise ValueError("Invalid partition path")
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            with path.open("rb") as stream:
                if digest(stream) == sha:
                    continue
        r2.download_file(BUCKET, PREFIX + "parts/" + sha, str(path))
        with path.open("rb") as stream:
            if digest(stream) != sha:
                raise ValueError("Restored part differs")
    stage.rename(ROOT)


if __name__ == "__main__":
    import boto3

    r2 = boto3.client(
        "s3",
        endpoint_url=os.environ["R2_ENDPOINT"],
        region_name="auto",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    )
    probe(r2)
    if sys.argv[1:] == ["backup"]:
        backup(r2)
    elif len(sys.argv) == 3 and sys.argv[1] == "restore":
        restore(r2, sys.argv[2])
