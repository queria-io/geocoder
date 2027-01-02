"""One deterministic in-index address per municipality, stored locally only."""

import duckdb

db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
db.execute("""
copy (
with p as not materialized (
select *,file_row_number+1 as line from read_parquet('.cache/ipea/municipio_logradouro_numero_cep.parquet', file_row_number=true)
), sample as (
select code_muni,min_by(line,hash(line)) as line from p group by code_muni
)
select estado as state,code_muni::varchar as code,cep,logradouro,municipio,numero,line
from p semi join sample using(line)
order by estado,code_muni
) to '.cache/national.jsonl' (format json)
""")
