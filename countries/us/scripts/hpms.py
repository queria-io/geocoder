"""Project the Puerto Rico layer from the frozen BTS 2024 HPMS archive."""

import csv
import hashlib
import math
import re
import subprocess
import time
import zipfile
from urllib.error import HTTPError
from urllib.request import Request, build_opener

import shapefile
import shapely as sh
from download import SlowRedirect, root

URL = "https://www.arcgis.com/sharing/rest/content/items/5e6a977c2d7c4ec1bdc82e684d3384f2/data"
SIZE = 2623940113
# Pin the catalog, state files and central directory together across requests.
PARTS = [
    (0, 293050, "855dd86df509a93c3e67fe63501ba3a0d777a7abbc8bb6402fd77d372cd75437"),
    (
        1970998497,
        1992432123,
        "8e8e51c59a281ca5f1bfba3145ff08a35a7f9aa9926762fbf591a40e002f41ff",
    ),
    (
        2623415825,
        SIZE,
        "a0959c819a8574e5ce15705c62e4f46d040f7ff4dec3c938d128b4f03f05ada1",
    ),
]


def part(start, stop, digest):
    path = root / f"hp11-{start}-{stop}"
    pause = root / "hp11-paused"
    if not path.exists():
        if pause.exists() or (root / "stop-www.arcgis.com").exists():
            raise RuntimeError("Publisher paused")
        time.sleep(1.1)
        req = Request(URL, headers={"Range": f"bytes={start}-{stop - 1}"})
        try:
            with build_opener(SlowRedirect).open(req, timeout=120) as r:
                if (
                    r.status != 206
                    or r.headers["Content-Range"] != f"bytes {start}-{stop - 1}/{SIZE}"
                ):
                    raise ValueError("Unexpected HPMS range")
                data = r.read(stop - start)
        except HTTPError as e:
            if e.code in (403, 429):
                pause.touch()
            raise RuntimeError(f"HPMS HTTP {e.code}") from None
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("HPMS release changed")
        path.write_bytes(data)
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Unexpected HPMS snapshot")
    return data


class Archive:
    """Seek in verified ZIP ranges without downloading the other states."""

    def __init__(self):
        self.offset = 0
        self.segments = [(a, b, part(a, b, h)) for a, b, h in PARTS]

    def tell(self):
        return self.offset

    def seekable(self):
        return True

    def seek(self, n, whence=0):
        self.offset = (0, self.offset, SIZE)[whence] + n
        return self.offset

    def read(self, n=-1):
        p = self.offset
        end = min(SIZE, p + n) if n >= 0 else SIZE
        for a, b, data in self.segments:
            if a <= p <= end <= b:
                self.offset = end
                return data[p - a : end - a]
        raise ValueError("Outside the Puerto Rico archive ranges")


def marks(route, start, end, line):
    # HPMS section measures use miles. Each tenth km belongs to one half-open section.
    if not re.fullmatch("PR-[1-9][0-9]*", route) or not 0 <= start < end:
        return
    line = sh.line_merge(line)
    if line.geom_type != "LineString" or line.is_empty or not line.is_valid:
        return
    a, b = start * 16.09344, end * 16.09344
    for k in range(math.ceil(a), math.ceil(b)):
        p = line.interpolate((k - a) / (b - a), normalized=True)
        yield k, p


def main():
    with zipfile.ZipFile(Archive()) as z:
        for f in z.infolist():
            if re.fullmatch(
                r"HPMS2024\.gdb/a000000(?:0[1-8]|32)\.[A-Za-z0-9.]+", f.filename
            ):
                z.extract(f, root)
    with shapefile.Reader(str(root / "counties.zip")) as reader:
        municipios = {
            int(r.COUNTYFP): (
                r.GEOID,
                r.NAME,
                sh.geometry.shape(reader.shape(i).__geo_interface__),
            )
            for i, r in enumerate(reader.iterRecords())
            if r.STATEFP == "72"
        }
    with (root / "municipios.csv").open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["county", "city"])
        writer.writerows((code, name) for code, name, _ in municipios.values())
    for _, _, poly in municipios.values():
        sh.prepare(poly)
    command = [
        "ogr2ogr",
        "-f",
        "CSV",
        "/vsistdout/",
        str(root / "HPMS2024.gdb"),
        "HPMS_FULL_PR_2024",
        "-lco",
        "GEOMETRY=AS_WKT",
        "-select",
        "route_id,begin_point,end_point,county_id",
        "-dim",
        "XY",
    ]
    with (
        subprocess.Popen(command, stdout=subprocess.PIPE, text=True) as proc,
        (root / "measures.csv").open("w") as f,
    ):
        w = csv.writer(f)
        w.writerow(["route", "tenth", "city", "county", "lng", "lat", "section"])
        for r in csv.DictReader(proc.stdout):
            route = r["route_id"]
            if not route.startswith("PR-") or not r["county_id"]:
                continue
            geoid, city, poly = municipios[int(r["county_id"])]
            for k, p in marks(
                route,
                float(r["begin_point"]),
                float(r["end_point"]),
                sh.from_wkt(r["Shape"]),
            ):
                if poly.contains(p):
                    w.writerow(
                        [
                            route,
                            k,
                            city,
                            geoid,
                            p.x,
                            p.y,
                            ":".join(
                                ["HPMS2024", route, r["begin_point"], r["end_point"]]
                            ),
                        ]
                    )
        if proc.wait():
            raise RuntimeError("HPMS projection failed")


if __name__ == "__main__":
    main()
