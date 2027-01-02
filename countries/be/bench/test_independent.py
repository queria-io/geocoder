import hashlib, json, tempfile, unittest
from pathlib import Path
from independent import prepare


class Intake(unittest.TestCase):
    def test_independence_gate_and_links(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            sites = [
                dict(
                    latitude=50.84 + i * 0.001,
                    longitude=4.36,
                    address="Synthetic " + str(i),
                    kind="test",
                    building=x,
                    parcel=y,
                    region="BE-BRU",
                    municipality="21004",
                )
                for i, (x, y) in enumerate([("A", "X"), ("B", "X"), ("B", "Y")])
            ]
            data = json.dumps(sites).encode()
            (root / "test.json").write_bytes(data)
            m = dict(
                source="synthetic",
                source_url="test",
                license_url="test",
                coordinate_evidence_url="test",
                independence_review="test",
                location_definition="test",
                independent=True,
                rights_reviewed=True,
                not_geocoded=False,
                no_register_overlap=True,
                method="survey",
                file="test.json",
                sha256=hashlib.sha256(data).hexdigest(),
            )
            receipt = root / "receipt.json"
            receipt.write_text(json.dumps(m))
            with self.assertRaises(ValueError):
                prepare(receipt)
            m["not_geocoded"] = True
            receipt.write_text(json.dumps(m))
            self.assertEqual(sorted(map(len, prepare(receipt).values())), [0, 3])
            (root / "test.json").write_text("[]")
            with self.assertRaises(ValueError):
                prepare(receipt)


if __name__ == "__main__":
    unittest.main()
