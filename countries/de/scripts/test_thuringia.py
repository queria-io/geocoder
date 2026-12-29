"""Synthetic checks for forward references, suffixes and unresolved locations."""

import csv
import io
import tempfile
import unittest
from pathlib import Path

from thuringia import convert

HEAD = """<Collection xmlns:b="http://inspire.ec.europa.eu/schemas/base/3.3"
 xmlns:g="http://www.opengis.net/gml/3.2" xmlns:x="http://www.w3.org/1999/xlink">"""
ROW = """<b:member><Address g:id="test">
 <component x:href="#AdminUnitName_12345678"/>
 <component x:href="#ThoroughfareName_1"/>
 <Point srsName="EPSG/25832"><pos>501010 5600010</pos></Point>
 <LocatorDesignator><designator>29</designator></LocatorDesignator>
 <LocatorDesignator><designator>b</designator></LocatorDesignator>
 <specification x:href="quality/parcel"/>
 </Address></b:member>"""
NAMES = """<b:member><AdminUnitName g:id="AdminUnitName_12345678"><text>Stadt</text>
 </AdminUnitName></b:member>
 <b:member><ThoroughfareName g:id="ThoroughfareName_1"><text>Musterweg</text>
 </ThoroughfareName></b:member>"""


def project(records):
    with tempfile.TemporaryDirectory() as tmp:
        output = Path(tmp, "sample.csv")
        convert(io.StringIO(HEAD + records + NAMES + "</Collection>"), output)
        with output.open() as f:
            return list(csv.DictReader(f, delimiter=";"))


class JoinTest(unittest.TestCase):
    def test_names_after_addresses(self):
        (row,) = project(ROW)
        self.assertEqual(
            (row["city"], row["street"], row["house"], row["quality"]),
            ("Stadt", "Musterweg", "29b", "B"),
        )

    def test_missing_road(self):
        self.assertEqual(project(ROW.replace('Name_1"', 'Name_2"')), [])

    def test_crs(self):
        with self.assertRaises(ValueError):
            project(ROW.replace("25832", "25833"))


if __name__ == "__main__":
    unittest.main()
