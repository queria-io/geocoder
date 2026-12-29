"""Optionally stage one immutable release in the FR work prefix."""

import hashlib
import os
import sys
import uuid
from pathlib import Path

import boto3

bucket = "geocoder-work"
root = Path(".cache")
prefix = "fr/"


def main():
    if sys.argv[1:] != ["--probe"]:
        from verify import verify

        verify()
    client = boto3.client(
        "s3",
        endpoint_url=os.environ["R2_ENDPOINT"],
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
    )
    key = prefix + "probe/" + uuid.uuid4().hex
    client.put_object(Bucket=bucket, Key=key, Body=b"FR")
    try:
        if client.get_object(Bucket=bucket, Key=key)["Body"].read() != b"FR":
            raise ValueError("Probe mismatch")
    finally:
        client.delete_object(Bucket=bucket, Key=key)
    if sys.argv[1:] == ["--probe"]:
        return
    source = root / "sources.csv"
    paths = [source, root / "catalog"]
    for folder in ("raw", "receipts", "points", "index"):
        paths.extend(
            sorted(
                p
                for p in (root / folder).rglob("*")
                if p.is_file() and p.suffix != ".h"
            )
        )
    release = (
        prefix
        + "snapshots/"
        + hashlib.sha256(
            source.read_bytes()
            + b"".join(p.read_bytes() for p in paths if p.name == "manifest.json")
        ).hexdigest()
        + "/"
    )
    for p in paths:
        with p.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        key = release + str(p.relative_to(root))
        client.upload_file(
            str(p), bucket, key, ExtraArgs={"Metadata": {"sha256": digest}}
        )
        head = client.head_object(Bucket=bucket, Key=key)
        if (
            head["Metadata"]["sha256"] != digest
            or head["ContentLength"] != p.stat().st_size
        ):
            raise ValueError("Upload mismatch")
    print(release)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001 - never print credential-bearing SDK messages
        raise SystemExit("Work staging failed: " + type(exc).__name__) from None
