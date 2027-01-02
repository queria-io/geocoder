"""Report a change to the reviewed upstream without adopting it."""

import json, subprocess
from pathlib import Path

url = "https://raw.githubusercontent.com/openaddresses/openaddresses/master/sources/es/countrywide.json"
metadata = json.loads(subprocess.check_output(["curl", "-fsS", url]))
item = next(x for x in metadata["layers"]["addresses"] if x["name"] == "country")
if (
    item["data"] not in Path("scripts/prepare.py").read_text()
    or item["license"].get("share-alike") is not False
):
    raise SystemExit(
        "Source changed. Review scope, licence, CRS, columns and checksum before upgrading."
    )
print("No change in export URL. The build verifies content by SHA-256.")
