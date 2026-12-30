import unittest

from population import summarize


def item(code, offset=None):
    return dict(code=code, lat=0, lon=0, answers=[] if offset is None else [
        dict(latitude=0, longitude=offset, codes=dict(municipality=code), match_level="municipality")
    ])


class PopulationTest(unittest.TestCase):
    def test_population_mass_is_split_across_queries(self):
        rows = [item("a",0), item("a",0), item("b",.01), item("c")]
        out = summarize(rows,dict(a=10,b=70,c=20))
        self.assertEqual(out["answer"],80)
        self.assertEqual(out["le100"],[10,12.5])
        self.assertEqual(out["gt1000"],[70,87.5])
        self.assertGreater(out["p50"],1000)

    def test_all_misses(self):
        out = summarize([item("a")],dict(a=1))
        self.assertEqual(out["municipality"],[0,None])
        self.assertIsNone(out["p50"])


if __name__ == "__main__":
    unittest.main()
