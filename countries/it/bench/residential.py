"""Map the independent use label only within a same-source control."""
import duckdb,json
from score import score
d=duckdb.connect(config={'memory_limit':'2GB','threads':2})
answers=json.load(open('.cache/it-matching.json'))
d.execute("create temp table sample (id varchar)")
d.executemany('insert into sample values (?)',[(r['input_id'],) for r in answers if r['source']=='ctn'])
keys={i for (i,) in d.execute("""select id from sample join read_csv('.cache/sicily.csv',all_varchar=true,quote='"',escape='"') on code||':'||feature=id where lower(trim(kind))='residenziale'""").fetchall()}
print(json.dumps(score([r for r in answers if r['source']=='ctn' and r['input_id'] in keys]),indent=2))
