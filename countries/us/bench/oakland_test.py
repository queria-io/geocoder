"""Run with PYTHONPATH=scripts python bench/oakland_test.py."""

import unittest
from unittest.mock import patch

from oakland import rows


def page(ident=1, crs=4326):
    return {
        "spatialReference": {"wkid": crs},
        "features": [
            {
                "attributes": {
                    "OBJECTID": ident,
                    "SITESTREETNUMBER": 1,
                    "SITEPREFIXONE": "N",
                    "SITESTREETNAME": "…",
                    "SITESTREETTYPE": "Rd",
                    "SITESUFFIXONE": None,
                    "SITECITY": None,
                    "SITEZIPCODE": "00000",
                },
                "geometry": {"x": 0, "y": 0},
            }
        ],
    }


class ParcelPages(unittest.TestCase):
    def project(self, count, *pages):
        def fetch(name, receipts, **args):
            receipts.append({})
            if name == "count":
                return {"count": count}
            return pages[int(name)]

        with patch("oakland.fetch", fetch):
            return list(rows([]))

    def test_projection(self):
        self.assertEqual(
            self.project(1, page()), [("OC:1", 1, "N … Rd", None, "00000", 0, 0)]
        )

    def test_rejects_missing_duplicate_or_wrong_crs(self):
        with self.assertRaisesRegex(ValueError, "Incomplete"):
            self.project(2, page())
        with self.assertRaisesRegex(ValueError, "Out-of-order"):
            self.project(2, dict(page(), exceededTransferLimit=True), page())
        with self.assertRaisesRegex(ValueError, "geographic"):
            self.project(1, page(crs=3857))


if __name__ == "__main__":
    unittest.main()
