"""Prepare a deterministic two-city Addok comparison without using query coordinates for indexing."""
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import sys

import duckdb

cache = Path(".cache")
panels = ("messina","trento","trento_cap")


def prepare():
    db = duckdb.connect(config={"threads":1,"memory_limit":"1GB"})
    groups = defaultdict(list)
    for code,city,province,street,cap,num,suffix,lon,lat in db.sql("""
        select code,city,province,street,cap,num,suffix,p.lon,p.lat
        from '.cache/points.parquet' p join '.cache/cities.parquet' using(code)
        where source in ('trento','messina') order by code,street,cap,id
    """).fetchall():
        groups[code,city,province,street,cap].append((num+("/"+suffix if suffix else ""),lon,lat))
    with (cache/"entrance-streets.ndjson").open("w") as f:
        for (code,city,province,street,cap),points in groups.items():
            # Addok stores one value per token. Keep repeated numbers in separate documents.
            documents = []
            for num,lon,lat in points:
                index = next((i for i,d in enumerate(documents) if num not in d),len(documents))
                if index==len(documents):
                    documents.append({})
                documents[index][num] = dict(lon=lon,lat=lat)
            for numbers in documents:
                obj = dict(type="street",citycode=code,city=city,context=province,name=street,
                           importance=0.5,housenumbers=numbers,
                           lon=sum(x for _,x,_ in points)/len(points),
                           lat=sum(y for _,_,y in points)/len(points))
                if cap:
                    obj["postcode"]=cap
                print(json.dumps(obj),file=f)
    sample = []
    for name in panels:
        rows = json.loads((cache/f"{name}.json").read_bytes())
        rows.sort(key=lambda r:sha256(("it-entrances-1/"+r["input_id"]).encode()).digest())
        sample.extend(dict(r,panel=name) for r in rows[:1000])
    (cache/"entrance_control.json").write_text(json.dumps(sample))


def evaluate():
    from compare import compare,error
    from collections import Counter

    def paired(before,after):
        result = compare(before,after)
        # Seven decimal places can move an Italian point by less than one centimetre.
        counts = Counter()
        for a,b in zip(before,after,strict=True):
            x,y = error(a),error(b)
            counts["closer" if y+0.01<x else "farther" if x+0.01<y else "tie"] += 1
        result["paired_1cm"] = counts
        return result
    control = "addok-it" if "--italian" in sys.argv else "addok"
    if "--keep-slash" in sys.argv:
        control = "addok-slash"
    runs = [json.loads((cache/f"{label}-entrance_control.json").read_bytes()) for label in (control,"it")]
    results = {}
    for name in panels:
        subset = [[r for r in run if r["panel"]==name] for run in runs]
        if not all(len(s)==1000 for s in subset):
            raise ValueError("Incomplete comparison")
        results[name] = {"all":paired(*subset)}
        for kind in ("simple","suffix"):
            results[name][kind]=paired(*[[r for r in s if r["kind"]==kind] for s in subset])
    print(json.dumps(results,indent=2))


if __name__=="__main__":
    evaluate() if "--score" in sys.argv else prepare()
