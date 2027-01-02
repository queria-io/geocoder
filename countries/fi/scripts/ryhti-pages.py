"""Retrieve the complete Ryhti open_address delivery into an isolated local cache."""

from pathlib import Path
from datetime import datetime, timezone
import argparse, gzip, csv, hashlib, json, shutil, time, urllib.request, xml.etree.ElementTree as ET

BASE = "https://paikkatiedot.ymparisto.fi/geoserver/ryhti_building/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=ryhti_building:open_address"
ROOT = Path(".cache/ryhti-direct")
SIZE = 100000


class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


opener = urllib.request.build_opener(Direct)


def get(url):
    time.sleep(1.2)
    return opener.open(url, timeout=240)


def total():
    with get(BASE + "&resultType=hits") as r:
        return int(ET.parse(r).getroot().attrib["numberMatched"])


def run(stage_next=False):
    raw = ROOT / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    pin = Path("models/ryhti-pages.json")
    receipt = ROOT / "downloads.json"
    expected = None if stage_next else json.loads(pin.read_text())
    progress = json.loads(receipt.read_text()) if receipt.exists() else {}
    if stage_next and progress and not (ROOT / "staging").exists():
        raise ValueError("Use a clean staging directory")
    if stage_next:
        (ROOT / "staging").touch()
    n = expected["count"] if expected else total()
    if n < 1:
        raise ValueError("Empty delivery")
    last = ""
    downloaded = False
    pages = {}
    for offset in range(0, n, SIZE):
        f = raw / f"{offset // SIZE:03}.csv"
        tmp = f.with_suffix(".part")
        url = f"{BASE}&outputFormat=csv&sortBy=address_key&count={SIZE}&startIndex={offset}"
        if not f.exists():
            if shutil.disk_usage(raw).free < 6_000_000_000:
                raise RuntimeError("Insufficient space")
            with (
                get(
                    urllib.request.Request(url, headers={"Accept-Encoding": "gzip"})
                ) as src,
                tmp.open("wb") as out,
            ):
                stream = (
                    gzip.GzipFile(fileobj=src)
                    if src.headers.get("Content-Encoding") == "gzip"
                    else src
                )
                shutil.copyfileobj(stream, out, 1048576)
            downloaded = True
        candidate = f if f.exists() else tmp
        digest = hashlib.sha256(candidate.read_bytes()).hexdigest()
        if expected and expected["pages"].get(f.name) != digest:
            raise ValueError("Changed delivery " + f.name)
        if f.name in progress and progress[f.name]["sha256"] != digest:
            raise ValueError("Changed checkpoint " + f.name)
        with candidate.open(encoding="utf-8-sig", newline="") as stream:
            rows = csv.reader(stream)
            header = next(rows)
            index = header.index("address_key")
            count = 0
            for row in rows:
                if len(row) != len(header) or row[index] <= last:
                    raise ValueError("Truncated or unordered page " + f.name)
                last = row[index]
                count += 1
        if count != min(SIZE, n - offset):
            raise ValueError("Wrong page size " + f.name)
        if candidate == tmp:
            tmp.replace(f)
        pages[f.name] = digest
        progress.setdefault(
            f.name,
            dict(
                sha256=digest,
                rows=count,
                verified=datetime.now(timezone.utc).isoformat(),
            ),
        )
        stage = receipt.with_suffix(".part")
        stage.write_text(json.dumps(progress, indent=2) + "\n")
        stage.replace(receipt)
        print(f.name, count, digest, flush=True)
    if (downloaded or not expected) and total() != n:
        raise ValueError("Count changed during retrieval")
    if {p.name for p in raw.glob("*.csv")} != set(pages):
        raise ValueError("Unexpected pages")
    (ROOT / "verified.json").write_text(
        json.dumps(dict(count=n, pages=pages), indent=2) + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--stage",
        action="store_true",
        help="Stage an unpinned delivery in a fresh checkout",
    )
    run(parser.parse_args().stage)
