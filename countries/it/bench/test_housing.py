import unittest

from shapely import Point, STRtree, box
from housing import label


class BuildingUseTest(unittest.TestCase):
    def test_single_built_residential_only(self):
        tree = STRtree([box(0,0,10,10)])
        home = dict(edifc_stat="costruito", edifc_uso="abitativa")
        for x,expected in [(10,"covered"),(15,"near"),(15.01,"none")]:
            self.assertEqual(label(Point(x,5),tree,[home])[0],expected)
        for attr in [dict(edifc_uso="residenziale e commerciale"),dict(edifc_stat="in costruzione")]:
            self.assertEqual(label(Point(5,5),tree,[home|attr])[0],"other")

    def test_other_use_also_disqualifies_a_nearby_match(self):
        tree = STRtree([box(0,0,10,10),box(11,0,15,10)])
        self.assertEqual(label(Point(9,5),tree,[{},{}]),("multiple",None))


if __name__ == "__main__":
    unittest.main()
