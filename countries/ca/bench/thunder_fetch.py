"""Fetch only civic attributes and building outlines for a local evaluation."""
import hashlib
import json
import sys
import shutil
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

BASE = "https://services5.arcgis.com/h9xShea49ZANgOtx/arcgis/rest/services/"
LAYERS = {
    "Building": (1795549397667, "OBJECTID,Prop_RSN,BLDGCLASS,BLDGTYPE,Status,NUMBER_OF_UNITS"),
    "Municipal_Address": (1795549646923, "OBJECTID,RSN,ADDRESS_NUMBER,ADDRESS_QUALIFIER,STREET,ROWTYPE,SPLITLOC,COMPLETE"),
}


def fetch(root):
    root.mkdir(parents=True, exist_ok=True)
    stop = root / "STOP"

    def get(url, **params):
        if stop.exists() or shutil.disk_usage(root).free < 5500000000:
            raise RuntimeError("Downloads stopped")
        time.sleep(1.1)
        try:
            with urlopen(url + "?" + urlencode(params), timeout=90) as response:
                data = response.read()
        except HTTPError as e:
            if e.code in (403, 429):
                stop.write_text(str(e.code))
            raise
        obj = json.loads(data)
        if "error" in obj:
            if obj["error"]["code"] in (403, 429):
                stop.write_text(str(obj["error"]["code"]))
            raise ValueError(obj["error"]["code"])
        return obj, data

    for name, (stamp, fields) in LAYERS.items():
        url = BASE + name + "_Feature_Layer/FeatureServer/0"
        def check():
            info = get(url, f="json")[0]
            if info["editingInfo"]["lastEditDate"] != stamp:
                raise ValueError("Edition changed")
        check()
        total = get(url + "/query", where="1=1", returnCountOnly="true", f="json")[0]["count"]
        print(name, total, flush=True)
        folder = root / (name + str(stamp))
        folder.mkdir(exist_ok=True)
        digest = hashlib.sha256()
        offset = last = 0
        while offset < total:
            path = folder / f"{offset:08}.json"
            if path.exists():
                data = path.read_bytes()
                obj = json.loads(data)
            else:
                obj, data = get(url + "/query", where="1=1", outFields=fields,
                                orderByFields="OBJECTID", resultOffset=offset,
                                resultRecordCount=2000, outSR=4326, f="geojson",
                                returnGeometry=str(name == "Building").lower())
            if not obj["features"]:
                raise ValueError("Short page")
            for feature in obj["features"]:
                oid = feature["properties"]["OBJECTID"]
                if oid <= last:
                    raise ValueError("Unexpected object order")
                last = oid
            if not path.exists():
                tmp = path.with_suffix(".part")
                tmp.write_bytes(data)
                tmp.replace(path)
            digest.update(data)
            offset += len(obj["features"])
        check()
        if offset != total:
            raise ValueError("Record count changed")
        print(name, offset, digest.hexdigest(), flush=True)


if __name__ == "__main__":
    fetch(Path(sys.argv[1]))
