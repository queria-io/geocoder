"""Build only the search projection. Read shared, source-specific extracts."""
import csv
import json
import os
from pathlib import Path
import re
import unicodedata

import duckdb

region = os.environ["REGION"]
root = Path(os.environ["STATCAN_GEO"]).resolve()
if region not in "NT NU NL YT PE MB NB SK BC NS AB QC ON".split():
    raise ValueError(region)
db = duckdb.connect(config={"threads":3,"memory_limit":"5GB",
                            "extension_directory":os.getenv("EXT_DIR",str(root/"ext"))})
db.execute("load spatial; set preserve_insertion_order=false")
forms = json.loads(Path("src/forms.json").read_text())


def norm(name):
    clean = "".join(ch for ch in unicodedata.normalize("NFD",name.lower()) if not unicodedata.combining(ch))
    return " ".join(forms.get(t,t) for t in re.findall("[a-z0-9]+",clean))


roads = root / "nrn" / (region+".parquet")
db.execute(f"create view roads as select * from read_parquet('{roads}')")
points = root / "oda" / (region+".parquet")
if os.getenv("REGISTER")=="2":
    db.read_parquet(str(root/"nar"/(region+".parquet"))).create_view("raw_register")
    db.execute("""create view civic as select * replace
        (bf_reppoint_latitude as bg_latitude,bf_reppoint_longitude as bg_longitude)
        from raw_register where bg_latitude is null
        and bf_reppoint_latitude between 40 and 85 and bf_reppoint_longitude between -142 and -50""")
    db.execute("create view points as "+Path("models/nar.sql").read_text())
elif os.getenv("REGISTER")=="1":
    db.read_parquet(str(roads)).limit(0).create_view("roads", replace=True)
    db.read_parquet(str(root/"nar"/(region+".parquet"))).create_view("civic")
    db.execute("create view points as "+Path("models/nar.sql").read_text())
elif region=="YT" and os.getenv("OMIT")!="YT":
    db.read_parquet(str(root/"yukon/Civic_Address_Point.parquet")).create_view("civic")
    db.execute("create view points as "+Path("models/yukon.sql").read_text())
elif points.exists() and os.getenv("OMIT") != region:
    db.execute(f"create view points as select * from read_parquet('{points}')")
else:
    db.read_parquet(str(root/"oda/NT.parquet")).limit(0).create_view("points")
names = db.execute("""select distinct unnest([street,city,csdname]) from points
                       union select distinct unnest([l_stname_c,r_stname_c,l_placenam,r_placenam]) from roads""").fetchall()
with open(".cache/names.csv","w") as f:
    writer=csv.writer(f)
    for (s,) in names:
        if s and s.lower() not in ("unknown","none","not applicable") and norm(s):
            writer.writerow([s,norm(s)])
db.execute("""create table names as select * from read_csv('.cache/names.csv',header=false,
              columns={'original':'varchar','label':'varchar'}, delim=',',quote='"',escape='"')""")
if os.getenv("REGISTER") == "2":
    db.execute("create temp table tails(k varchar, v json)")
    if region == "MB":
        # The regular prefix lookup misses edits in the first three characters.
        labels = set()
        for street, city, mail in db.execute("""
            select distinct concat_ws(' ', official_street_name, official_street_type, official_street_dir),
                   coalesce(csd_eng_name,csd_fre_name), mail_mun_name
            from raw_register
            where civic_no is not null and official_street_name is not null
              and bg_latitude is not null and bg_longitude is not null
        """).fetchall():
            label = norm(street)
            head = label.split(" ")[0]
            if not re.fullmatch("[a-z]{5,}",head):
                continue
            for locality in (city, mail):
                if locality and norm(locality):
                    labels.add(("t|" + norm(locality) + "|" + head[-3:],label))
        db.execute("create table raw_tails(k varchar, label varchar)")
        db.executemany("insert into raw_tails values (?,?)", sorted(labels))
        db.execute("""insert into tails select k,json_array(label) from raw_tails
                      qualify count(*) over(partition by k)<=64""")
model = "secondary" if os.getenv("REGISTER")=="2" else "entries"
db.execute(Path(f"models/{model}.sql").read_text())
