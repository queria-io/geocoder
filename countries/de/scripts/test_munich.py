"""Synthetic geometry and house parsing checks."""

import unittest
import xml.etree.ElementTree as ET
from collections import Counter

from munich import extract, footprint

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
        row = extract(b, Counter())
        self.assertEqual(row["suffix"], "b")
        self.assertEqual(row["oid"], "LOD2-trial")
        self.assertIsNone(row["plz"])

    def test_exclusions(self):
        for sample in (
            SAMPLE.replace("42b", "42,44"),
            SAMPLE.replace("42b", "42;Testweg 44"),
            SAMPLE.replace("09162000", "09162001"),
            SAMPLE.replace("GroundSurface", "RoofSurface"),
        ):
            self.assertIsNone(extract(ET.fromstring(sample), Counter()))
