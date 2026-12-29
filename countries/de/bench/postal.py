"""Offline postal baseline. Reuse the pinned GeoNames release."""

import json
import sys
import tempfile
import zipfile
from pathlib import Path

import pandas as pd
import pgeocode

panel = sys.argv[1]
rows = json.loads(Path(".cache", panel + ".json").read_text())
with tempfile.TemporaryDirectory() as tmp:
    pgeocode.STORAGE_DIR = tmp
    with zipfile.ZipFile(".cache/DE.zip") as z:
        df = pd.read_csv(
            z.open("DE.txt"),
            sep="\t",
            names=pgeocode.DATA_FIELDS,
            dtype={"postal_code": str},
            na_values=pgeocode.NA_VALUES,
            keep_default_na=False,
        )
    df.to_csv(Path(tmp, "DE.txt"), index=False)
    scores = pgeocode.Nominatim("de").query_postal_code([r["plz"] for r in rows])
    scores[["latitude", "longitude", "state_code"]].to_json(
        ".cache/" + panel + "-postal.json", orient="records"
    )
