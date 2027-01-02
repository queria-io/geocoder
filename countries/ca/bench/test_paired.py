"""Synthetic paired checks with no network or stored addresses."""
import unittest

from paired import summarize

def answer(m):
    return dict(source="fixture",region="MB",kind="synthetic",answered=m is not None,
                number=m is not None,city=m is not None,requestedNumber=m is not None,error=m)

class PairedTest(unittest.TestCase):
    def test_changes(self):
        ref=[dict(answer(0),city=str(i)) for i in range(3)]
        report=summarize(ref,[answer(0),answer(None),answer(1001)],
                         [answer(101),answer(20),answer(50)])
        self.assertEqual(report["common_answers"],2)
        self.assertEqual(report["paired"]["within100"],{"10":1,"01":2})
        self.assertEqual(report["paired"]["over1000"],{"00":2,"10":1})
        self.assertEqual(report["common_within100"],[1,1])
        self.assertEqual(report["common_p50"],[0,50])
        self.assertEqual(report["cluster_percentiles_pp"]["answered"],[-100,0])

    def test_length(self):
        with self.assertRaises(ValueError):
            summarize([answer(0)],[answer(0)],[])

if __name__=="__main__":
    unittest.main()
