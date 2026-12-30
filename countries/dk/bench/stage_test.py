import io

from scripts.stage import BUCKET, stage


class Local:
    def __init__(self):
        self.data = {}

    def put_object(self, Bucket, Key, Body):
        assert Bucket == BUCKET and Key.startswith("dk/")
        self.data[Key] = Body

    def get_object(self, Bucket, Key):
        return {"Body": io.BytesIO(self.data[Key])}

    def delete_object(self, Bucket, Key):
        assert Key.startswith("dk/probe/")
        del self.data[Key]


client = Local()
stage(client)
assert len(client.data) == 9 and list(client.data)[-1].endswith("/receipt.json")
