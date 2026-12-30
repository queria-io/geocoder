import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
import housing

from shapely import Point, STRtree, box
from housing import label, per_building, extra_tiles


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

    def test_seat_control_does_not_use_truth_or_change_ranking(self):
        row = {"code":"A", "answers":[
            {"match_level":"municipality","codes":{"municipality":"B"},"latitude":1,"longitude":2},
            {"match_level":"municipality","codes":{"municipality":"A"},"latitude":3,"longitude":4},
        ]}
        control = housing.seat_control(row,{"B":{"latitude":5,"longitude":6}})
        self.assertEqual(control["answers"][0]["latitude"],5)
        self.assertEqual(control["answers"][1],row["answers"][1])
        self.assertEqual(row["answers"][0]["latitude"],1)
        self.assertEqual(housing.seat_control({"answers":[]},{})["answers"],[])

    def test_split_tile_requires_complete_consistent_quadrants(self):
        tile = {"tile":[3,4], "parts":["a","b","c","d"]}
        page = dict(numberMatched=1,
                    features=[dict(properties={"uuid":"building"})],
                    crs={"properties":{"name":"urn:ogc:def:crs:EPSG::32632"}})
        with TemporaryDirectory() as tmp, patch.object(housing,"cache",Path(tmp)), \
                patch.object(housing,"fetch") as fetch:
            for i in range(4):
                Path(tmp,f"demo-{i}").write_text(json.dumps(page))
            self.assertEqual(len(housing.tile_features("demo",tile)),1)
            self.assertEqual([call.args[2] for call in fetch.call_args_list],tile["parts"])
            partial = Path(tmp,"demo-3")
            partial.write_text(json.dumps(page | {"numberMatched":2}))
            with self.assertRaisesRegex(ValueError,"Incomplete"):
                housing.tile_features("demo",tile)
            page["features"][0]["properties"]["edifc_uso"]="other"
            partial.write_text(json.dumps(page))
            with self.assertRaisesRegex(ValueError,"conflicting"):
                housing.tile_features("demo",tile)

    def test_sample_is_blind_to_candidate_order_and_scores(self):
        a = ({"code":"A","answers":[1]}, {}, "same")
        b = ({"code":"B","answers":[2]}, {}, "same")
        c = ({"code":"C","answers":[]}, {}, "different")
        picked = per_building([a,b,c])
        self.assertEqual(len(picked),2)
        self.assertIn(c,picked)
        code = picked[0][0]["code"]
        a[0]["answers"] = [9, 7]
        self.assertEqual(per_building([b,a,c])[0][0]["code"],code)

    def test_extended_sample_excludes_original_tiles(self):
        cells = {(2,3):[1], (1,3):[1], (4,3):[1,2], (5,3):[1,2,3]}
        self.assertEqual(extra_tiles(cells,[{"tile":[5,3]}],2),[(4,3),(1,3)])


if __name__ == "__main__":
    unittest.main()
