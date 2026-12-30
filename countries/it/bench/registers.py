"""No-CAP controls, municipal spelling variants and a street-only register."""
import duckdb

db = duckdb.connect(config={"memory_limit":"2GB","threads":2})
for panel,town in [
    ("reggio","Reggio nell'Emilia RE"), ("reggio_name","Reggio Emilia RE"),
    ("reggio_cap",""), ("rimini","Rimini RN"), ("padova","Padova PD"),
]:
    place = "cap" if not town else "'" + town.replace("'","''") + "'"
    db.execute(f"""
        copy (select street||' '||num||coalesce('/'||suffix,'')||', '||{place} as address,
                     id as input_id, code, source, lat, lon,
                     if(suffix is null,'simple','suffix') as kind
              from '.cache/registers.parquet'
              where source='{panel.split('_')[0]}' order by id)
        to '.cache/{panel}.json' (format json,array true)
    """)
db.execute("""
    copy (select distinct street||', Genova GE' as address, road_id as input_id,
                          code,source,'street' as kind
          from '.cache/genova.parquet' order by input_id)
    to '.cache/genova.json' (format json,array true)
""")
