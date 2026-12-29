"""Optional verified archive backups. Never log client exceptions or keys."""

import hashlib
import json
import os
import sys
import uuid
from pathlib import Path

BUCKET = "geocoder-work"


def connect():
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        region_name="auto",
        endpoint_url=os.environ["R2_ENDPOINT"],
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        config=Config(retries={"max_attempts": 0}),
    )


def probe(client):
    obj = {"Bucket": BUCKET, "Key": "de/probe/" + uuid.uuid4().hex}
    client.put_object(**obj, Body=b"DE", IfNoneMatch="*")
    try:
        if client.get_object(**obj)["Body"].read() != b"DE":
            raise OSError("Probe mismatch")
    finally:
        client.delete_object(**obj)
    try:
        client.head_object(**obj)
    except client.exceptions.ClientError as e:
        if e.response["ResponseMetadata"]["HTTPStatusCode"] == 404:
            return
        raise
    raise OSError("Probe still present")


def transfer(client, op, path, key, expected=None):
    obj = {"Bucket": BUCKET, "Key": "de/" + key}
    if op == "save":
        with path.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        if expected and expected != digest:
            raise ValueError("Bad release")
        with path.open("rb") as f:
            try:
                client.put_object(
                    **obj, Body=f, IfNoneMatch="*", Metadata={"sha256": digest}
                )
            except client.exceptions.ClientError as exc:
                if exc.response["ResponseMetadata"]["HTTPStatusCode"] != 412:
                    raise
    elif path.exists():
        return
    else:
        digest = expected
    remote = client.get_object(**obj)
    actual = hashlib.sha256()
    tmp = path.with_suffix(".partial")
    with tmp.open("wb") if op == "restore" else open(os.devnull, "wb") as out:
        for chunk in remote["Body"].iter_chunks(1024 * 1024):
            actual.update(chunk)
            out.write(chunk)
    if actual.hexdigest() != digest or remote["Metadata"]["sha256"] != digest:
        raise OSError("Digest mismatch")
    if op == "restore":
        tmp.replace(path)


if __name__ == "__main__":
    try:
        op = sys.argv[1]
        if op not in ("probe", "save", "restore"):
            raise ValueError("Unknown operation")
        client = connect()
        probe(client)
        if op != "probe":
            Path(".cache").mkdir(exist_ok=True)
            for region, meta in json.loads(Path("sources.json").read_text()).items():
                if "boundaries" in meta:
                    boundary = meta["boundaries"]["sha256"]
                    transfer(
                        client,
                        op,
                        Path(".cache", region + "-boundaries.zip"),
                        f"raw/{region}/{boundary}.zip",
                        boundary,
                    )
                digest = meta["sha256"]
                ext = ".zip" if meta["member"] else ".csv"
                transfer(
                    client,
                    op,
                    Path(".cache", region + ext),
                    f"raw/{region}/{digest}{ext}",
                    digest,
                )
                if op == "save":
                    transfer(
                        client,
                        op,
                        Path(".cache", region + ".parquet"),
                        f"v1/{region}/{digest}.parquet",
                    )
    except Exception as exc:  # noqa: BLE001 - suppress provider error details at the CLI boundary
        sys.exit("Checkpoint failed: " + type(exc).__name__)
