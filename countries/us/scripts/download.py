"""Download one file at a time and record immutable input hashes."""

import hashlib
import datetime
import json
import time
import shutil
import urllib.request
import urllib.error
import urllib.parse
import zipfile
from pathlib import Path

root = Path(".cache")
root.mkdir(exist_ok=True)


class SlowRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        time.sleep(1.1)
        return super().redirect_request(*args, **kwargs)


def get(name, url):
    path = root / name
    stop = root / ("stop-" + urllib.parse.urlparse(url).hostname)
    if not path.exists():
        if stop.exists() or (root / (name + ".rejected")).exists():
            raise RuntimeError("Source paused after HTTP denial")
        time.sleep(1.1)
        tmp = path.with_suffix(".part")
        try:
            with (
                urllib.request.build_opener(SlowRedirect).open(url, timeout=180) as src,
                tmp.open("wb") as dst,
            ):
                while data := src.read(2**20):
                    if shutil.disk_usage(root).free < 6 * 2**30:
                        raise RuntimeError("Disk reserve")
                    dst.write(data)
        except urllib.error.HTTPError as error:
            if error.code in (403, 429):
                stop.touch()
            raise RuntimeError(f"{name} HTTP {error.code}") from None
        if name.endswith(".zip"):
            if not zipfile.is_zipfile(tmp):
                with tmp.open("rb") as data:
                    if b"Request Rejected" in data.read(4096):
                        (root / (name + ".rejected")).touch()
                        raise RuntimeError("Publisher rejected file " + name)
                raise ValueError("Invalid ZIP for " + name)
        tmp.replace(path)
    meta = root / (name + ".json")
    if not meta.exists():
        with path.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        meta.write_text(
            json.dumps(
                dict(
                    url=url,
                    sha256=digest,
                    bytes=path.stat().st_size,
                    date=datetime.datetime.fromtimestamp(
                        path.stat().st_mtime, datetime.timezone.utc
                    ).isoformat(),
                )
            )
        )
    return path


def states():
    with zipfile.ZipFile(root / "gaz.zip") as z:
        return {
            row.split("|")[1][:2]: row.split("|")[0]
            for row in z.read(z.namelist()[0]).decode().splitlines()[1:]
        }


def unavailable(listing):
    """Require every declared gap to correspond to a real county distribution."""
    import os

    omit = set(filter(None, os.environ.get("UNAVAILABLE_COUNTIES", "").split(",")))
    if not omit <= listing or (listing and omit == listing):
        raise ValueError("Invalid list of unavailable counties")
    if omit:
        print("Excluded county files", sorted(omit), flush=True)
    return omit
