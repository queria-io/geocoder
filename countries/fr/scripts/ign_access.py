"""Share a conservative request interval across the IGN download processes."""

import fcntl
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

cache = Path(".cache")
blocked = cache / "ign-blocked"


def fetch(url, timeout=180):
    with (cache / "ign-gate").open("a+") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        handle.seek(0)
        wait = float(handle.read() or "0") + 1.25 - time.time()
        if wait > 0:
            time.sleep(wait)
        if blocked.exists():
            raise SystemExit("IGN access stopped")
        handle.truncate(0)
        handle.write(str(time.time()))
    try:
        return urlopen(
            Request(url, headers={"Accept-Encoding": "identity"}), timeout=timeout
        )
    except HTTPError as exc:
        if exc.code in (403, 429):
            blocked.write_text(str(exc.code))
        raise
