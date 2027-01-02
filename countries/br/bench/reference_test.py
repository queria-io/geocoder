import json
import unittest
from reference import digest, split


class SplitTest(unittest.TestCase):
    def test_linked_sites(self):
        base = dict(
            record="fixture",
            address="synthetic",
            method="survey",
            reference_point="door",
            latitude=-20,
            longitude=-47,
            code="0000000",
            postal_code=None,
            kind="test",
            state="XX",
        )
        data = b"\n".join(
            json.dumps(
                dict(
                    base,
                    site=str(i),
                    canonical_address=str(i // 2),
                    parcel=str((i + 1) // 2),
                )
            ).encode()
            for i in range(10)
        )
        review = dict(
            sha256=digest(data),
            independent=True,
            rights_checked=True,
            evidence_url="fixture",
            source="fixture",
            lineage=["fixture"],
        )
        self.assertEqual(sorted(map(len, split(data, review).values())), [0, 10])
        for update in (
            dict(lineage=["poa-eixos"]),
            dict(sha256="bad"),
            dict(independent=False),
        ):
            with self.assertRaises(ValueError):
                split(data, {**review, **update})


if __name__ == "__main__":
    unittest.main()
