"""Stream the Deflate64 member directly to DuckDB. Keep only address fields."""

import sys, zipfile, shutil, binascii
from pathlib import Path
import inflate64
import duckdb

root = Path(".cache")
if "--stream" in sys.argv:
    with zipfile.ZipFile(root / "TXT.zip") as archive:
        (entry,) = [x for x in archive.infolist() if x.filename.endswith(".txt")]
        assert entry.compress_type == 9
        with open(root / "TXT.zip", "rb") as file:
            file.seek(entry.header_offset + 26)
            import struct

            file.seek(sum(struct.unpack("<HH", file.read(4))), 1)
            left = entry.compress_size
            decoder = inflate64.Inflater()
            crc = 0
            while left:
                if shutil.disk_usage(root).free < 6 * 2**30:
                    raise RuntimeError("Disk reserve")
                block = file.read(min(left, 2**20))
                if not block:
                    raise EOFError
                left -= len(block)
                data = decoder.inflate(block)
                crc = binascii.crc32(data, crc)
                sys.stdout.buffer.write(data)
            if crc != entry.CRC:
                raise ValueError("Bad CRC")
else:
    db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
    sql = """copy (select OID_ as id, AddNo_Full as house, StNam_Full as street,
      County, Inc_Muni as city, Post_City as postal, Urbnztn_PR as urb, State as st,
      Zip_Code as zip, try_cast(Longitude as double) as lng,
      try_cast(Latitude as double) as lat, Placement, NAD_Source as provider, Lifecycle
      from read_csv('.cache/block.csv',header=true,all_varchar=true, delim=',',
      quote='"',escape='"',strict_mode=false,store_rejects=true,parallel=false))
      to '.cache/nad/{i}.parquet' (format parquet,compression zstd)"""
    (root / "nad").mkdir(exist_ok=True)
    header = sys.stdin.buffer.readline()
    i = rejected = 0
    while data := sys.stdin.buffer.read(128 * 2**20):
        data += sys.stdin.buffer.readline()
        if data.count(b'"') % 2:
            while extra := sys.stdin.buffer.readline():
                data += extra
                if extra.count(b'"') % 2:
                    break
        (root / "block.csv").write_bytes(header + data)
        db.execute(sql.format(i=i))
        rejected += db.execute(
            "select count(distinct line) from reject_errors"
        ).fetchone()[0]
        db.execute("delete from reject_errors")
        i += 1
        print(i, rejected, flush=True)
    (root / "block.csv").unlink()
