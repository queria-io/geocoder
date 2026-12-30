"""Exercise development isolation and the road-proxy reporting contract."""
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from piemonte import read
from piemonte_control import audit


class PiemonteTests(unittest.TestCase):
    def test_exclude_confirmation_municipalities(self):
        code = next(s for s in (f"{i:06d}" for i in range(100))
                    if int(hashlib.sha256(("it-42/"+s).encode()).hexdigest(),16)%5==0)
        with TemporaryDirectory() as tmp:
            path = Path(tmp)/"rows.json"
            path.write_text(json.dumps([{"code":code}]))
            with self.assertRaisesRegex(ValueError,"Held-out"):
                read(path)

    def test_proxy_keeps_municipal_alternative(self):
        old = dict(latitude=45,longitude=8,match_level="municipality",
                   coordinates_level="locality",codes=dict(municipality="000000"))
        new = dict(old,longitude=8.1)
        before = dict(address="Strada Fittizia 7, Esempio ZZ",code="000000",
                      lat=45,lon=8,answers=[old])
        after = dict(before,answers=[new,old])
        report = audit([before],[after])
        self.assertEqual(report["new_over_1km"],1)
        self.assertEqual(report["lost_within_100m"],1)
        after["answers"].pop()
        with self.assertRaisesRegex(ValueError,"lost its fallback"):
            audit([before],[after])
