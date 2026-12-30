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
