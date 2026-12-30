"""Stage verified DK inputs and a complete build under an immutable work prefix."""

import hashlib
import json
import os
import sys
import uuid
from pathlib import Path

BUCKET = "geocoder-work"
KEYS = ("R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")


def transfer(client, key, data):
    digest = hashlib.sha256(data).hexdigest()
    client.put_object(Bucket=BUCKET, Key=key, Body=data)
    body = client.get_object(Bucket=BUCKET, Key=key)["Body"]
    if hashlib.sha256(body.read()).hexdigest() != digest:
        raise ValueError("Checksum mismatch")
    return digest


def stage(client):
    probe = "dk/probe/" + uuid.uuid4().hex
    try:
        transfer(client, probe, b"dk")
    finally:
        client.delete_object(Bucket=BUCKET, Key=probe)
    root = Path("public/sdb")
    index = root / "data/manifest.json"
    revision = json.loads(index.read_bytes())["revision"]
    prefix = f"dk/builds/{revision}/"
    receipt = {}
    for name in (
        "dk.zip",
        "kom.zip",
        "addresses.parquet",
        "municipalities.parquet",
        "coverage.csv",
    ):
        path = Path(".cache") / name
        receipt[name] = transfer(client, prefix + "inputs/" + name, path.read_bytes())
    for path in sorted(root.rglob("*")):
        if path.is_file() and path != index:
            name = str(path.relative_to(root))
            receipt[name] = transfer(client, prefix + name, path.read_bytes())
    receipt["data/manifest.json"] = transfer(
        client, prefix + "data/manifest.json", index.read_bytes()
    )
    transfer(
        client, prefix + "receipt.json", json.dumps(receipt, sort_keys=True).encode()
    )
    print(prefix)


if __name__ == "__main__":
    if not all(os.getenv(k) for k in KEYS):
        sys.exit("Missing R2 settings")
    import boto3
    from botocore.config import Config

    try:
        stage(
            boto3.client(
                "s3",
                region_name="auto",
                endpoint_url=os.environ[KEYS[0]],
                aws_access_key_id=os.environ[KEYS[1]],
                aws_secret_access_key=os.environ[KEYS[2]],
                config=Config(retries={"max_attempts": 0}),
            )
        )
    except Exception as exc:  # noqa: BLE001 - avoid logging secrets from SDK errors
        sys.exit(type(exc).__name__)
