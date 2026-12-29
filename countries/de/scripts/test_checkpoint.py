import io
import tempfile
import unittest
from pathlib import Path
from typing import ClassVar

from checkpoint import probe, transfer


class Missing(Exception):
    response: ClassVar = {"ResponseMetadata": {"HTTPStatusCode": 404}}


class Fixture:
    def __init__(self):
        self.objects = {}

    class exceptions:
        ClientError = Missing

    def put_object(self, Bucket, Key, Body, IfNoneMatch, Metadata=None):
        assert (
            Bucket == "geocoder-work" and Key.startswith("de/") and IfNoneMatch == "*"
        )
        self.objects[Key] = (Body if isinstance(Body, bytes) else Body.read(), Metadata)

    def get_object(self, Bucket, Key):
        data, metadata = self.objects[Key]

        class Body(io.BytesIO):
            def iter_chunks(self, size):
                while part := self.read(size):
                    yield part

        return {"Body": Body(data), "Metadata": metadata}

    def delete_object(self, Bucket, Key):
        del self.objects[Key]

    def head_object(self, Bucket, Key):
        if Key not in self.objects:
            raise Missing


class TestCheckpoint(unittest.TestCase):
    def test_roundtrip(self):
        client = Fixture()
        probe(client)
        self.assertFalse(client.objects)
        with tempfile.TemporaryDirectory() as folder:
            f = Path(folder, "sample")
            f.write_bytes(b"data")
            transfer(client, "save", f, "raw/sample")
            sha = client.objects["de/raw/sample"][1]["sha256"]
            target = Path(folder, "restored")
            transfer(client, "restore", target, "raw/sample", sha)
            self.assertEqual(target.read_bytes(), f.read_bytes())
            with self.assertRaises(IOError):
                transfer(client, "restore", Path(folder, "bad"), "raw/sample", "wrong")


if __name__ == "__main__":
    unittest.main()
