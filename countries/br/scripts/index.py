import json
import re
import sys
import unicodedata
import duckdb
from uf import UF

db = duckdb.connect(config={"memory_limit":"512MB","threads":1})
rows = db.execute("select * from '.cache/postal.parquet' order by postal_code")
with open(".cache/entries.jsonl","w") as out:
    for cep,name,_,state,_,code,lat,lng,_,line,sha in rows.fetchall():
        uf = UF[state]
        if len(sys.argv)>1 and uf not in sys.argv[1:]:
            continue
        key = re.sub("[^A-Z0-9]+"," ","".join(c for c in unicodedata.normalize(
            "NFD",name.upper()) if not unicodedata.combining(c))).strip()
        value = json.dumps([cep,name,uf,code,lat,lng,line],ensure_ascii=False)
        for k in ["c:"+cep,"n:"+key,"n:"+key+" "+uf]:
            print(json.dumps(dict(k=k,v=value)),file=out)
db.execute("""copy (select k,v from read_json_auto('.cache/entries.jsonl',
 columns={k:'VARCHAR', v:'VARCHAR'}) order by k,v) to '.cache/entries.parquet' (format parquet)""")
