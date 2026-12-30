import hashlib
import sqlite3
import tempfile
import unittest
from pathlib import Path

from .bbr_audit import audit


class Inspection(unittest.TestCase):
    def test_inventory_is_not_acceptance(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.gpkg"
            with sqlite3.connect(path) as db:
                db.executescript("""
                create table gpkg_geometry_columns(table_name,column_name,srs_id,geometry_type_name);
                insert into gpkg_geometry_columns values('building','geometry',25832,'POINT');
                create table building(addressRepresentation,currentUse,inspireId_localId,geometry);
                insert into building values('Sample','residential','1',X'4750'),('',null,'2',null);
                """)
            with self.assertRaises(ValueError):
                audit(path, "bad")
            out = audit(path, hashlib.sha256(path.read_bytes()).hexdigest())
            self.assertEqual(out["eligible_independent"], 0)
            self.assertEqual(
                out["counts"],
                {
                    "rows": 2,
                    "address": 1,
                    "use": 1,
                    "local_id": 2,
                    "geometry_header": 1,
                },
            )

    def test_quality_is_separate_from_independence(self):
        import struct

        from .bbr_audit import placement, point_status

        def point(x=500000, y=6200000, flags=1):
            return (
                b"GP"
                + bytes([0, flags])
                + struct.pack("<i", 25832)
                + struct.pack(">BIdd", 0, 1, x, y)
            )

        self.assertEqual(point_status(point(), 4326), "crs_mismatch")
        self.assertEqual(point_status(point(0, 0), 25832), "invalid_xy")
        self.assertEqual(point_status(point(float("nan")), 25832), "invalid_xy")
        self.assertEqual(point_status(point(flags=17), 25832), "empty")
        self.assertEqual(point_status(point()[:-1], 25832), "malformed")
        with sqlite3.connect(":memory:") as db:
            col = "byg134KvalitetAfKoordinatsæt"
            db.execute("create table building(geometry,byg134KvalitetAfKoordinatsæt)")
            db.executemany(
                "insert into building values(?,?)",
                [
                    (point(), 1),
                    (point(), 3),
                    (point(), None),
                    (point(), "unexpected"),
                    (None, 1),
                ],
            )
            report = placement(db, [col], 25832)
            self.assertEqual(report["geometry"], {"finite_point": 4, "missing": 1})
            self.assertEqual(report["survey_review_count"], 0)
            self.assertNotIn("unexpected", str(report))
            source = "byg133KildeTilKoordinatsaet"
            location = "byg135SupplerendeOplysningOmKoordinatsaet"
            db.execute("alter table building add column " + source)
            db.execute("alter table building add column " + location)
            db.execute(f"update building set {source}='L', {location}=11")
            db.executemany(
                "insert into building values(?,?,?,?)",
                [(point(), 1, "M", 11), (point(), 1, "L", 31), (point(), 1, "L", 12)],
            )
            report = placement(db, [col, source, location], 25832)
            self.assertEqual(report["survey_review_count"], 1)
            self.assertEqual(report["finite_point_groups"]["L/1/31"], 1)
