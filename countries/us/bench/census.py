"""Compare the same public reference sample in a single Census batch."""

import csv, re, json, subprocess, sys, tempfile, time
from pathlib import Path
from sample import root
from census_fields import fields as input_fields

rows = json.loads(Path(sys.argv[1]).read_text())
if not 1 <= len(rows) <= 10000:
    sys.exit("Batch size must be 1 to 10000")
if (root / "stop-geocoding.geo.census.gov").exists():
    sys.exit("Source paused")
with tempfile.TemporaryDirectory() as d:
    upload = Path(d) / "upload.csv"
    result = Path(d) / "result.csv"
    with upload.open("w", newline="") as f:
        out = csv.writer(f)
        for i, row in enumerate(rows):
            out.writerow(input_fields(i, row))
    time.sleep(1.1)
    code = subprocess.check_output(
        [
            "curl",
            "-s",
            "--max-time",
            "300",
            "-o",
            str(result),
            "-w",
            "%{http_code}",
            "-F",
            "addressFile=@" + str(upload),
            "-F",
            "benchmark=Public_AR_Current",
            "https://geocoding.geo.census.gov/geocoder/locations/addressbatch",
        ]
    ).decode()
    print("HTTP", code)
    if code in ("403", "429"):
        (root / "stop-geocoding.geo.census.gov").touch()
    if code != "200":
        sys.exit(1)
    answers = [None] * len(rows)
    seen = set()
    for fields in csv.reader(result.open()):
        i = int(fields[0])
        if i in seen or not 0 <= i < len(rows):
            sys.exit("Invalid Census batch ID")
        seen.add(i)
        if fields[2] == "Match":
            lng, lat = map(float, fields[5].split(","))
            # Match can describe a junction. Keep it in coverage, but do
            # not count a pair of roads as a verified house number.
            line = fields[4].split(",")[0].upper()
            kind = (
                "intersection"
                if re.search(r"\s(?:&|AND)\s", line)
                else "house_number"
                if re.match(r"^\d", line)
                else "other"
            )
            answers[i] = dict(
                latitude=lat, longitude=lng, match_level=kind, coordinates_level=kind
            )
    if len(seen) != len(rows):
        sys.exit("Incomplete batch")
    tmp = Path(d) / "answers.json"
    tmp.write_text(json.dumps(answers))
    subprocess.run(
        [
            "node_modules/.bin/tsx",
            "bench/score.ts",
            sys.argv[1],
            sys.argv[2],
            "",
            str(tmp),
        ],
        check=True,
    )
