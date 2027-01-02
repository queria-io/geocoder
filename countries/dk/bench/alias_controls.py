"""Construct a separate nationwide spelling stress panel without consulting GeoFA."""

import hashlib
import json
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
rows = db.execute("""
with words as (
 select source_row,street,house_number,local_government_code,postal_code,region,latitude,longitude,
 split_part(lower(street),' ',1) as head
 from '.cache/addresses.parquet' join '.cache/municipalities.parquet' using(source_row)
 where local_government_code is not null
 and regexp_matches(lower(street),'^(sankt|nørre|gammel|lille|sønder|søndre) ')
 qualify row_number() over(partition by street,house_number,postal_code order by source_row)=1
)
select street,house_number,local_government_code,postal_code,region,latitude,longitude,
head as pattern, 'dar' as source,
case head when 'sankt' then 'Skt' when 'nørre' then 'Nr'
when 'gammel' then 'Gl' when 'lille' then 'Ll' else 'Sdr' end
||'.'||substring(street,length(head)+1)||' '||house_number||', '||postal_code as address
from words order by source_row
""")
cols = [field[0] for field in rows.description]
data = [dict(zip(cols, row)) for row in rows.fetchall()]
raw = json.dumps(data, ensure_ascii=False).encode()
Path(".cache/expanded-stress.json").write_bytes(raw)
print(
    len(data),
    len({r["local_government_code"] for r in data}),
    hashlib.sha256(raw).hexdigest(),
)
