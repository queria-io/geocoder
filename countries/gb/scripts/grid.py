"""Prepare the 11 internal ONSUD projections. Run after registers.py."""

import hashlib
import json
import zipfile
from pathlib import Path
import pyarrow as pa
import pyarrow.csv as csv
import pyarrow.parquet as pq
from listings import ROOT, FILES, acquire

FILES.update(json.loads(Path("scripts/registers.json").read_text()))
types = {
    "UPRN": pa.int64(),
    "GRIDGB1E": pa.float64(),
    "GRIDGB1N": pa.float64(),
    "PCDS": pa.string(),
    "LAD26CD": pa.string(),
}


def digest(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


with zipfile.ZipFile(acquire("directory.zip")) as z:
    for region, sha in json.loads(Path("scripts/grid.json").read_text()).items():
        path = ROOT / f"grid-{region}.parquet"
        if path.exists() and digest(path) == sha:
            continue
        tmp = path.with_suffix(".tmp")
        with z.open("Data/ONSUD_E128_SEP_2026_" + region + ".csv") as f:
            rd = csv.open_csv(
                f,
                read_options=csv.ReadOptions(use_threads=False, block_size=4194304),
                convert_options=csv.ConvertOptions(
                    include_columns=list(types), column_types=types
                ),
            )
            with pq.ParquetWriter(tmp, rd.schema, compression="zstd") as w:
                for batch in rd:
                    w.write_batch(batch)
        if digest(tmp) != sha:
            raise ValueError(
                "Unexpected ONSUD projection. Check the pinned PyArrow version."
            )
        tmp.replace(path)
