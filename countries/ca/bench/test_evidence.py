"""Small synthetic controls, never a sample of real homes."""
import unittest

from extent import extent, summarize
from kingston import controls

def feature(oid,address):
    return dict(properties=dict(OBJECTID=oid,ADDRESS=address,BUILDING_ID=oid,BUILDINGCLASS=14),
                geometry={"type":"Polygon","coordinates":[[
                    [0,0],[.001,0],[.001,.001],[0,.001],[0,0]]]})

class EvidenceTests(unittest.TestCase):
    def test_square(self):
        f=feature(1,"1 Example St")
        self.assertAlmostEqual(extent(f,dict(lat=.0005,lng=.0005)),78.63,places=1)
        with self.assertRaises(ValueError):
            extent(f,dict(lat=.0005,lng=.0006))

    def test_no_answers(self):
        r=summarize([dict(answered=False,error=None,city=False,number=False)])
        self.assertIsNone(r["p50"])
        self.assertEqual(r["within100"],0)

    def test_duplicate_labels(self):
        refs=list(controls([feature(1,"1 Example St."),feature(2,"1 EXAMPLE ST"),
                            feature(3,"2 Example St"),feature(4,"3-5 Example Avenue")]))
        self.assertEqual([r["id"] for r in refs],[3])
        self.assertNotIn("geometry",refs[0])

if __name__=="__main__":
    unittest.main()
