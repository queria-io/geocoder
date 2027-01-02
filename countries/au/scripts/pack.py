import json
import shutil
import sys
import pyarrow as pa
import pyarrow.parquet as pq

schema = pa.schema([pa.field(k, pa.string(), nullable=False) for k in ("k","v")])
with pq.ParquetWriter(".cache/entries.parquet",schema,compression="zstd") as out:
    buf = []
    for line in sys.stdin:
        buf.append(json.loads(line))
        if len(buf) == 8192:
            if shutil.disk_usage(".").free < 6 * 1024**3:
                raise RuntimeError("Insufficient free space")
            out.write_table(pa.Table.from_pylist(buf,schema))
            buf.clear()
    if buf:
        out.write_table(pa.Table.from_pylist(buf,schema))
