"""Optional staging for the work bucket. No production credentials or paths."""

from pathlib import Path
from uuid import uuid4
import hashlib, os
import boto3
from botocore.config import Config

s3 = boto3.client(
    "s3",
    endpoint_url=os.environ["R2_ENDPOINT"],
    region_name="auto",
    aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
    aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    config=Config(retries={"total_max_attempts": 1}),
)
bucket = "geocoder-work"
key = f"es/probe/{uuid4().hex}"
s3.put_object(Bucket=bucket, Key=key, Body=b"ES")
try:
    if s3.get_object(Bucket=bucket, Key=key)["Body"].read() != b"ES":
        raise IOError("R2 probe mismatch")
finally:
    s3.delete_object(Bucket=bucket, Key=key)
root = next(Path(".cache").glob("*/READY")).parent


def upload(path: Path, prefix: str):
    with path.open("rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    key = f"es/parquet/{prefix}/{sha}.parquet"
    mark = path.with_suffix(".uploaded")
    if mark.exists() and mark.read_text() == key:
        return
    with path.open("rb") as f:
        s3.put_object(Bucket=bucket, Key=key, Body=f, Metadata={"sha256": sha})
    digest = hashlib.sha256()
    for chunk in s3.get_object(Bucket=bucket, Key=key)["Body"].iter_chunks(1048576):
        digest.update(chunk)
    if digest.hexdigest() != sha:
        raise IOError("R2 readback mismatch")
    mark.write_text(key)
    print(path.parent.name, sha)


for path in sorted(root.glob("province=*/*.parquet")):
    upload(path, f"{root.name}/{path.parent.name}")
for name in ("vias", "tram", "sections"):
    upload(Path(".cache/ine") / (name + ".parquet"), f"ine/2026-01-01/{name}")
for path in sorted(Path(".cache/cdau").glob("*.parquet")):
    upload(path, f"cdau/2026-12-30/{path.stem}")
