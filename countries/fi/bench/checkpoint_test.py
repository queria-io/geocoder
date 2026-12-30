"""Exercise checkpoint integrity locally, with no cloud credentials."""

import io
from pathlib import Path
from tempfile import TemporaryDirectory
from scripts import checkpoint as cp


class Body(io.BytesIO):
    def iter_chunks(self, n):
        while data := self.read(n):
            yield data


class Memory:
    def __init__(self):
        self.data = {}

    def put_object(self, Bucket, Key, Body):
        assert Bucket == cp.BUCKET and Key.startswith("fi/")
        self.data[Key] = Body if isinstance(Body, bytes) else Body.read()

    def get_object(self, Bucket, Key):
        return {"Body": Body(self.data[Key])}

    def delete_object(self, Bucket, Key):
        assert Key.startswith(cp.PREFIX + "probe/")
        del self.data[Key]

    def list_objects_v2(self, Bucket, Prefix):
        found = [dict(Key=k) for k in self.data if k.startswith(Prefix)]
        return dict(Contents=found, KeyCount=len(found))

    def download_file(self, bucket, key, name):
        Path(name).write_bytes(self.data[key])


def test():
    with TemporaryDirectory() as temp:
        cp.ROOT = Path(temp) / "snapshot"
        store = Memory()
        cp.probe(store)
        assert not store.data
        for i in range(101):
            path = cp.ROOT / f"district={i}" / "data_0.parquet"
            path.parent.mkdir(parents=True)
            path.write_text(str(i))
        cp.backup(store)
        rev = next(k.split("/")[-1] for k in store.data if "/manifests/" in k)
        cp.ROOT = Path(temp) / "recovered"
        cp.restore(store, rev)
        assert len(list(cp.ROOT.glob("*/*.parquet"))) == 101
        cp.ROOT = Path(temp) / "corrupt"
        key = next(k for k in store.data if "/parts/" in k)
        store.data[key] = b"bad"
        try:
            cp.restore(store, rev)
        except ValueError:
            assert not cp.ROOT.exists()
        else:
            raise AssertionError("Corrupt checkpoint accepted")


if __name__ == "__main__":
    test()
