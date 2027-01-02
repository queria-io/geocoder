import json
import unittest

from open_points import project, sources
from sf_eas import KEY, SOURCE, pages


class TestEAS(unittest.TestCase):
    def run_feed(self, ids, version=SOURCE["revision"], license_id="PDDL", count=None):
        meta = {"rowsUpdatedAt": SOURCE["revision"], "licenseId": license_id}
        records = [
            {
                "eas_baseid": i,
                "address_number": "1",
                "street_full_street_name": "DR CARLTON B GOODLETT PL",
                "zip_code": "94102",
                "latitude": "37.779",
                "longitude": "-122.419",
            }
            for i in ids
        ]
        responses = iter(
            [
                meta,
                [{"n": len(ids) if count is None else count}],
                records,
                dict(meta, rowsUpdatedAt=version),
            ]
        )
        return list(pages(KEY, [], lambda _: json.dumps(next(responses)).encode()))

    def test_lineage(self):
        from unittest.mock import patch

        with patch.dict(sources, {KEY: SOURCE}):
            r = project(KEY, self.run_feed(["42"])[0])
            self.assertEqual(r[0], f"LOCAL:sf-eas:{SOURCE['revision']}:42")
            self.assertEqual(
                r[4:9], ("SAN FRANCISCO", "94102", -122.419, 37.779, "Site address")
            )

    def test_publisher_changes(self):
        for args in [
            {"ids": ["1"], "version": 0},
            {"ids": ["1"], "license_id": None},
            {"ids": ["1", "1"]},
            {"ids": ["1"], "count": 2},
        ]:
            with self.assertRaises(ValueError):
                self.run_feed(**args)
