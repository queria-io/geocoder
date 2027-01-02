import unittest
from unittest.mock import patch
from land_use import residential_screen


class CoverageTest(unittest.TestCase):
    @patch(
        "land_use.zones",
        return_value=[
            dict(
                type="Polygon",
                coordinates=[[[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]]],
            )
        ],
    )
    def test_screen(self, _):
        observe, keep = residential_screen()
        geometry = {"geometry": {"rings": [[[0, 0], [0, 6], [8, 6], [8, 0], [0, 0]]]}}
        row = dict(record="1", parcel="2", latitude=1, longitude=1)
        observe(dict(COD_LOTE="002", FID=1, ALTURA=3), geometry)
        self.assertTrue(keep(row))
        self.assertFalse(keep(dict(row, latitude=11)))
        self.assertFalse(keep(dict(row, latitude=0)))
        observe(dict(COD_LOTE="2", FID=2, ALTURA=16), geometry)
        self.assertFalse(keep(row))
        observe(dict(COD_LOTE="3", FID=3, ALTURA=10), geometry)
        self.assertFalse(keep(dict(row, record="3", parcel="3")))
