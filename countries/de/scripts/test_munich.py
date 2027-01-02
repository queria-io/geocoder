"""Synthetic geometry and house parsing checks."""

import unittest
import xml.etree.ElementTree as ET
from collections import Counter

from munich import extract, footprint, parse_labels, select_unique

SAMPLE = """<Building xmlns:g="http://www.opengis.net/gml" g:id="trial">
<attr name="Gemeindeschluessel"><value>09162000</value></attr>
<LocalityName>München</LocalityName><ThoroughfareName>Beispielplatz 42b</ThoroughfareName>
<GroundSurface><Polygon><exterior><posList>
690000 5334000 1 690020 5334000 1 690020 5334020 1 690000 5334020 1 690000 5334000 1
</posList></exterior><interior><posList>
690005 5334005 1 690005 5334015 1 690015 5334015 1 690015 5334005 1 690005 5334005 1
</posList></interior></Polygon></GroundSurface></Building>"""


class Munich(unittest.TestCase):
    def test_courtyard(self):
        b = ET.fromstring(SAMPLE)
        pt = footprint(b)
        self.assertFalse(690005 <= pt.x <= 690015 and 5334005 <= pt.y <= 5334015)
        row = extract(b, Counter())[0]
        self.assertEqual(row["suffix"], "b")
        self.assertEqual(row["oid"], "LOD2-trial")
        self.assertIsNone(row["plz"])

    def test_exclusions(self):
        for sample in (
            SAMPLE.replace("42b", "42-44"),
            SAMPLE.replace("42b", "42;44"),
            SAMPLE.replace("09162000", "09162001"),
            SAMPLE.replace("GroundSurface", "RoofSurface"),
        ):
            self.assertIsNone(extract(ET.fromstring(sample), Counter()))

    def test_explicit_numbers(self):
        self.assertEqual(
            parse_labels("Testweg 3,5a; Anderer Platz 7"),
            [("Testweg", "3", ""), ("Testweg", "5", "a"), ("Anderer Platz", "7", "")],
        )
        for invalid in ("Test 2,", "Test 2,4-8", "Test 4/6", "Test 1;b", "Test 2,3;"):
            self.assertFalse(parse_labels(invalid))

    def test_conflict(self):
        single = extract(ET.fromstring(SAMPLE), Counter())[0]
        multi = extract(ET.fromstring(SAMPLE.replace("42b", "42b,46")), Counter())
        self.assertEqual(select_unique([single, *multi]), [single, multi[1]])
        self.assertEqual(select_unique([*multi, *multi]), [])
