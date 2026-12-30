"""Exercise polygon resolution with synthetic sites and a hole."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

import duckdb
from boundaries import resolve


class Boundaries(unittest.TestCase):
    def test_consensus(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            db = duckdb.connect(config={"memory_limit": "256MB", "threads": 1})
            db.execute("create table districts(name varchar,territorial_authority varchar,id int,copies int)")
            db.execute("insert into districts values ('Harbour','North',1,2),('Harbour','North',2,2)")
            db.execute("create table resolved(name varchar,area varchar,id int)")

            def box(lo, hi):
                return [[lo, lo], [lo, hi], [hi, hi], [hi, lo], [lo, lo]]

            doc = dict(spatialReference=dict(wkid=4326), features=[
                dict(attributes=dict(id=1), geometry=dict(rings=[box(0, 5), box(2, 4)[::-1]])),
                dict(attributes=dict(id=2), geometry=dict(rings=[box(6, 10)])),
            ])
            data = json.dumps(doc).encode()
            (root / "page").write_bytes(data)
            manifest = root / "manifest.json"
            manifest.write_text(json.dumps(dict(revision="rev", count=2,
                                                files={"page": hashlib.sha256(data).hexdigest()})))
            for x, expected in [(1, [(1,)]), (0, []), (3, []), (7, [])]:
                file = str(root / f"{x}.parquet")
                db.execute("delete from resolved")
                db.execute("""
                    copy (select 'Current' address_lifecycle,'North' territorial_authority,
                          'Harbour' suburb_locality,x longitude,x latitude from (values (1),(?)) t(x))
                    to ? (format parquet)
                """, [x, file])
                db.execute("set variable points=?", [file])
                resolve(db, manifest, "rev")
                self.assertEqual(db.execute("select id from resolved").fetchall(), expected)
            with self.assertRaisesRegex(ValueError, "revision"):
                resolve(db, manifest, "other")
            (root / "page").write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "checksum"):
                resolve(db, manifest, "rev")
            db.close()


if __name__ == "__main__":
    unittest.main()
