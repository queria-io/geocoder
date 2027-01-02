import unittest
from build import sides


class SideTest(unittest.TestCase):
    def test_county_range(self):
        feature = {
            "geometry": {
                "type": "LineString",
                "coordinates": [[-87.66, 44.09], [-87.67, 44.09]],
            },
            "properties": dict(
                OBJECTID=1,
                PRE_CNTY=None,
                PRE_DIR=None,
                NAME="Quay",
                RD_TYPE="St",
                SUFFIX=None,
                L_F_ADD=" 799",
                L_T_ADD="701 ",
                R_F_ADD="0",
                R_T_ADD="798",
                ZIPL="54220",
                ZIPR="54220",
            ),
        }
        source = dict(version=1, credit="Test")

        def records():
            return list(sides("55071", feature, source))

        (row,) = records()
        self.assertEqual(
            (row["street"], row["a"], row["b"], row["parity"]),
            ("Quay St", 799, 701, "O"),
        )
        self.assertEqual(row["id"], "COUNTY:55071:1:1L")
        for val in ("", "W799", "798", "799A"):
            feature["properties"]["L_F_ADD"] = val
            self.assertEqual(records(), [])

    def test_actual_ranges_exclude_other_counties_and_conflicting_parity(self):
        feature = {
            "geometry": {
                "type": "LineString",
                "coordinates": [[-90.17, 44.66], [-90.18, 44.66]],
            },
            "properties": dict(
                OBJECTID=1,
                RdStatus="Constructed",
                FullStNm="Central Ave",
                CntyName_L="Wood County",
                CntyName_R="Marathon County",
                Parity_L=None,
                acAddPre_L=None,
                acAddSuf_L=None,
                FrAdd_L=1,
                ToAdd_L=99,
                acFrAdd_L=11,
                acToAdd_L=55,
                ZIPCode_L="54449",
            ),
        }
        source = dict(version=1, credit="Test")
        (row,) = list(sides("55141", feature, source))
        self.assertEqual((row["a"], row["b"], row["parity"]), (11, 55, "O"))
        feature["properties"]["Parity_L"] = "E"
        self.assertEqual(list(sides("55141", feature, source)), [])
