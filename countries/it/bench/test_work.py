"""Exercise checkpoint restore without connecting to an object store."""
import hashlib
import io
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, "scripts")
from work import BUCKET, RESERVE, locked_inputs, restore


class Body(io.BytesIO):
    def iter_chunks(self, chunk_size):
        while chunk := self.read(chunk_size):
            yield chunk


class RestoreTest(unittest.TestCase):
    def test_dbgt_optional(self):
        default = dict(locked_inputs(False))
        expanded = dict(locked_inputs(False, True))
        self.assertEqual(expanded.keys() - default.keys(),
                         {"dbgt015002.zip", "dbgt015146.zip", "dbgt108033.zip"})
        for key in expanded.keys() - default.keys():
            self.assertRegex(expanded[key], "^[0-9a-f]{64}$")

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.s3 = Mock()
        self.sha = hashlib.sha256(b"abc").hexdigest()
        self.body = Body(b"abc")
        self.s3.get_object.return_value = {"Body":self.body, "ContentLength":3}

    def test_restore_and_resume(self):
        for _ in range(2):
            restore(self.s3, self.root, "loc", self.sha)
        self.s3.get_object.assert_called_once_with(Bucket=BUCKET, Key=f"it/sha256/{self.sha}/loc")
        self.assertEqual((self.root/"loc").read_bytes(), b"abc")
        self.assertTrue(self.body.closed)

    def test_mismatch_is_not_installed(self):
        with self.assertRaises(ValueError):
            restore(self.s3, self.root, "loc", "0"*64)
        self.assertFalse(list(self.root.iterdir()))
        self.assertTrue(self.body.closed)

    def test_conflict_and_invalid_names(self):
        (self.root/"loc").write_bytes(b"existing")
        for key in ["loc","../other","/other",".."]:
            with self.assertRaises(ValueError):
                restore(self.s3, self.root, key, self.sha)
        self.s3.get_object.assert_not_called()
        self.assertEqual((self.root/"loc").read_bytes(), b"existing")

    @patch("work.shutil.disk_usage")
    def test_keep_disk_reserve(self, usage):
        usage.return_value.free = RESERVE + 2
        with self.assertRaises(OSError):
            restore(self.s3, self.root, "loc", self.sha)
        self.assertFalse(list(self.root.iterdir()))

    def test_reference_is_opt_in(self):
        normal = dict(locked_inputs(False))
        complete = dict(locked_inputs(True))
        self.assertTrue(normal.items() <= complete.items())
        self.assertFalse(any(key.startswith("pi") for key in normal))
        self.assertEqual(len(complete)-len(normal),108)


if __name__ == "__main__":
    unittest.main()
