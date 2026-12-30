"""Validate the municipal extracts with synthetic records."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import duckdb


class MunicipalTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.db = duckdb.connect(config={"memory_limit":"512MB","threads":1})
        self.addCleanup(self.db.close)
        self.sql = Path("models/municipal.sql").read_text().replace(".cache/", self.root.as_posix()+"/")
        self.palermo = "00031;082053;VIA ESEMPIO;7;B;13,3;38,1;3;00009;00008;ESEMPIO\n"
        self.parma = "42.00000000,Via Uno Due,Via Due Uno,7,02,10.3,44.8\n"

    def load(self):
        (self.root/"palermo.csv").write_text(
            "PROGRESSIVO_ACCESSO;CODICE_ISTAT;ODONIMO;CIVICO;ESPONENTE;"
            "COORD_X_COMUNE;COORD_Y_COMUNE;METODO;PROGRESSIVO_NAZIONALE;CODICE_COMUNALE;LOCALITA\n"
            + self.palermo)
        (self.root/"parma.csv").write_text(
            "CIVID,NomeANNCSU,NOMEVIA,CIVNR,SUBCI,X,Y\n" + self.parma)
        self.db.execute(self.sql).fetchall()

    def test_preserve_text_and_axis_order(self):
        self.load()
        self.assertEqual(self.db.sql("select id,lon,lat,progressivo_nazionale from palermo").fetchall(),
                         [("00031",13.3,38.1,"00009")])
        self.assertEqual(self.db.sql("select id,street,nomevia,suffix from parma").fetchall(),
                         [("42","Via Uno Due","Via Due Uno","02")])

    def test_no_id_rounding(self):
        self.parma = self.parma.replace("42.00000000","42.5")
        with self.assertRaisesRegex(duckdb.Error,"Non-integer"):
            self.load()

    def test_duplicate_ids(self):
        self.palermo *= 2
        with self.assertRaisesRegex(duckdb.Error,"Review Palermo"):
            self.load()

    def test_changed_method(self):
        self.palermo = self.palermo.replace(";3;",";5;")
        with self.assertRaisesRegex(duckdb.Error,"Review Palermo"):
            self.load()

    def test_swapped_axes(self):
        self.parma = self.parma.replace("10.3,44.8","44.8,10.3")
        with self.assertRaisesRegex(duckdb.Error,"Review Parma"):
            self.load()


if __name__ == "__main__":
    unittest.main()
