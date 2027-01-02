"""Run pgeocode against the same snapshot without network access."""

import sys
import tempfile
import pandas as pd
import pgeocode

with tempfile.TemporaryDirectory() as folder:
    pgeocode.STORAGE_DIR = folder
    pd.read_csv(
        ".cache/BR.txt",
        sep="\t",
        names=pgeocode.DATA_FIELDS,
        dtype=str,
        keep_default_na=False,
    ).to_csv(folder + "/BR.txt", index=False)
    geo = pgeocode.Nominatim("br")
    panel = pd.read_json(".cache/" + sys.argv[1] + ".jsonl", lines=True, dtype=False)
    for kind in ("cep", "compact"):
        rows = panel[panel.kind == kind]
        result = geo.query_postal_code(rows.address.tolist())
        print(
            kind,
            len(rows),
            result.latitude.count(),
            (
                (abs(result.latitude.to_numpy() - rows.latitude.to_numpy()) < 1e-7)
                & (abs(result.longitude.to_numpy() - rows.longitude.to_numpy()) < 1e-7)
            ).sum(),
        )
