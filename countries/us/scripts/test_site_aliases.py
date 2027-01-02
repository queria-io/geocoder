"""Prove that the postal-only projection preserves site identities and numbers."""

import unittest

import duckdb
from site_aliases import augment


class CityHintsTest(unittest.TestCase):
    def project(self, city_only):
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""
                create table points as select *, 'test' provider, 'Parcel center' placement,
                  'A' street from (values
                  ('LOCAL:1','1N','00001','MUNICIPALITY',null),
                  ('LOCAL:2','2','00002','OTHER',null),
                  ('LOCAL:3','3','00001','OTHER','EXISTING'),
                  ('LOCAL:4','4','00001','POSTAL',null),
                  ('LOCAL:5','5',null,'OTHER',null),
                  ('NAD','6','00001','OTHER',null)
                ) s(id,house,zip,city,postal)
            """)
            pairs = [
                ("00001", "POSTAL"),
                ("00001", "POSTAL"),
                ("00002", "X"),
                ("00002", "Y"),
            ]
            augment(db, pairs, city_only=city_only)
            return db.execute(
                "select house,city,postal,provider from augmented order by house"
            ).fetchall()

    def test_only_unambiguous_missing_labels(self):
        rows = self.project(True)
        self.assertEqual([r[0] for r in rows], ["1N", "2", "3", "4", "5", "6"])
        self.assertEqual(rows[0][1:3], ("MUNICIPALITY", "POSTAL"))
        self.assertIn("ZBP 2023", rows[0][3])
        self.assertEqual([r[2] for r in rows[1:]], [None, "EXISTING", None, None, None])
        self.assertTrue(all(r[3] == "test" for r in rows[1:]))

    def test_full_mode_still_derives_number_aliases(self):
        self.assertEqual(
            [r[0] for r in self.project(False)], ["1", "1N", "2", "3", "4", "5", "6"]
        )
