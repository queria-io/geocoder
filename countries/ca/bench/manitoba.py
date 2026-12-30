"""Download only assessment polygons and fields used by the residential benchmark."""
import json
from pathlib import Path
import sys
import time
from urllib.parse import urlencode
from urllib.request import urlopen

URL = "https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/ROLL_ENTRY/FeatureServer/0/query"


def fetch(root):
    root.mkdir(exist_ok=True, parents=True)
    last = 0
    while True:
        path = root / f"{last:010}.json"
        if path.exists():
            page = json.loads(path.read_bytes())
        else:
            params = dict(where=f"Dwelling_Units>0 AND OBJECTID>{last}",
                          outFields="OBJECTID,Property_Address,Muni_Name_With_Typ,Dwelling_Units,Municipality,Roll_No_Txt",
                          orderByFields="OBJECTID", outSR=4326, resultRecordCount=2000,
                          returnGeometry="true", f="geojson")
            time.sleep(1.1)
            with urlopen(URL + "?" + urlencode(params), timeout=180) as r:
                data = r.read()
            page = json.loads(data)
            if "features" not in page:
                raise RuntimeError(page.get("error"))
            path.with_suffix(".part").write_bytes(data)
            path.with_suffix(".part").replace(path)
        if not page["features"]:
            break
        ids = [x["properties"]["OBJECTID"] for x in page["features"]]
        if sorted(set(ids)) != ids or min(ids) <= last:
            raise ValueError("Pagination drift")
        last = ids[-1]
        print(last, flush=True)


if __name__ == "__main__":
    fetch(Path(sys.argv[1]))
