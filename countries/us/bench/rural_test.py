"""Run with PYTHONPATH=scripts python bench/rural_test.py."""

import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from rural import assign, dwellings


class Sides(unittest.TestCase):
    def test_resume_by_object_id_after_rejected_offset(self):
        with tempfile.TemporaryDirectory() as folder:

            def get(name, url):
                path = Path(folder) / name
                if name.endswith("001"):
                    obj = {"error": {"code": 400}}
                else:
                    first = name.endswith("000")
                    if not first:
                        self.assertIn("OBJECTID%3E7", url)
                        self.assertIn("resultOffset=0", url)
                    record = {
                        "OBJECTID": 7 if first else 8,
                        "SOURCE": "ORNL",
                        "BUILD_ID": 42 if first else 43,
                        "IMAGE_NAME": "image",
                        "PRIM_OCC": "Single Family Dwelling",
                        "LATITUDE": 0,
                        "LONGITUDE": 0,
                    }
                    obj = {
                        "features": [{"attributes": record}],
                        "exceededTransferLimit": first,
                    }
                path.write_text(json.dumps(obj))
                path.with_suffix(".json").write_text(
                    json.dumps(
                        {
                            "url": url,
                            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                        }
                    )
                )
                return path

            receipts = []
            with patch("rural.get", get):
                rows = list(dwellings("00000", receipts))
            self.assertEqual([r[2] for r in rows], [42, 43])
            self.assertEqual(len(receipts), 2)

    def test_unique_interior_projections(self):
        roads = [("one", [(0, 0), (1, 0)]), ("two", [(1, 1), (0, 1)])]
        roofs = [
            [0.5, 0.1, 1, "left"],
            [0.5, -0.1, 2, "right"],
            [0.5, 0.9, 3, "reversed"],
            [0.5, 0.5, 4, "tie"],
            [1.1, 0.0, 5, "endpoint"],
            [0.5, 0.0, 6, "centerline"],
        ]
        self.assertEqual(
            assign(roads, roofs),
            {"oneL": [roofs[0]], "oneR": [roofs[1]], "twoL": [roofs[2]]},
        )


if __name__ == "__main__":
    unittest.main()
