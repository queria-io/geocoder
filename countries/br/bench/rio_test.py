import itertools
import unittest

from rio import center, label
from rio_fetch import BLOCKS, SIZE, N, window


class MunicipalPanelTest(unittest.TestCase):
    def test_geometry(self):
        square = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
        self.assertEqual(center([square]), (5.0, 5.0))
        self.assertIsNone(center([square, square]))
        self.assertIsNone(center([[[0, 0], [1, 1], [0, 1], [1, 0], [0, 0]]]))
        self.assertIsNone(center([[[0, 0], [200, 0], [200, 1], [0, 1], [0, 0]]]))
        self.assertIsNone(
            center(
                [
                    [
                        [0, 0],
                        [10, 0],
                        [10, 10],
                        [9, 10],
                        [9, 1],
                        [1, 1],
                        [1, 10],
                        [0, 10],
                        [0, 0],
                    ]
                ]
            )
        )

    def test_sample(self):
        starts = sorted(window(i) for i in range(5 * BLOCKS))
        self.assertTrue(all(b - a > SIZE for a, b in itertools.pairwise(starts)))
        self.assertTrue(0 < starts[0] < starts[-1] < N - SIZE)

    def test_normalization(self):
        self.assertEqual(label("Praça Teste - 25"), "PRACA TESTE 25")


if __name__ == "__main__":
    unittest.main()
