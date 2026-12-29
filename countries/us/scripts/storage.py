"""Private work bucket. Never print endpoints, credentials or server messages."""

import os, uuid, sys, boto3
from botocore.config import Config


def connect():
    keys = ["R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]
    if any(not os.getenv(k) for k in keys):
        print("R2 settings unavailable:", [k for k in keys if not os.getenv(k)])
        return None
    return boto3.client(
        "s3",
        endpoint_url=os.environ[keys[0]],
        aws_access_key_id=os.environ[keys[1]],
        aws_secret_access_key=os.environ[keys[2]],
        region_name="auto",
        config=Config(retries={"max_attempts": 0}),
    )


bucket = "geocoder-work"


def probe(client):
    key = "us/probe/" + uuid.uuid4().hex
    data = b"US storage probe\n"
    client.put_object(Bucket=bucket, Key=key, Body=data, IfNoneMatch="*")
    print("PUT OK")
    try:
        assert client.get_object(Bucket=bucket, Key=key)["Body"].read() == data
        print("GET OK")
    finally:
        client.delete_object(Bucket=bucket, Key=key)
        print("DELETE OK")
    try:
        client.head_object(Bucket=bucket, Key=key)
    except client.exceptions.ClientError as e:
        if e.response["ResponseMetadata"]["HTTPStatusCode"] == 404:
            print("HEAD 404 OK")
            return
        raise
    raise RuntimeError("Still exists")


if __name__ == "__main__":
    try:
        client = connect()
        if client:
            probe(client)
    except Exception as exc:
        print(
            type(exc).__name__,
            getattr(exc, "response", {})
            .get("ResponseMetadata", {})
            .get("HTTPStatusCode"),
        )
        sys.exit(1)


def save(client, path, key):
    import time

    for attempt in range(4):
        try:
            return put(client, path, key)
        except client.exceptions.ClientError as error:
            if (
                error.response["ResponseMetadata"]["HTTPStatusCode"]
                not in (500, 502, 503, 504)
                or attempt == 3
            ):
                raise
            time.sleep(2**attempt)


def put(client, path, key):
    import hashlib

    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    obj = dict(Bucket=bucket, Key="us/" + key)
    with path.open("rb") as data:
        client.put_object(**obj, Body=data, Metadata={"sha256": digest})
    head = client.head_object(**obj)
    if (
        head["ContentLength"] != path.stat().st_size
        or head["Metadata"]["sha256"] != digest
    ):
        raise IOError("Object mismatch")


def restore(client, path, key):
    import hashlib

    if path.exists():
        return
    obj = client.get_object(Bucket=bucket, Key="us/" + key)
    temp = path.with_suffix(".partial")
    with temp.open("wb") as data:
        for chunk in obj["Body"].iter_chunks(2**20):
            data.write(chunk)
    with temp.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != obj["Metadata"]["sha256"]:
            raise IOError("Object mismatch")
    temp.replace(path)
