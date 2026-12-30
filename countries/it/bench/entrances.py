"""Same-source controls. Secondary entrances are diagnostic offsets only."""
import duckdb

db = duckdb.connect(config={"memory_limit":"1GB","threads":2})
for name,town in [("trento","'Trento TN'"),("trento_cap","cap"),("messina","'Messina ME'")]:
    table = name.split("_")[0]
    where = "where tipo_num='principale'" if table=="trento" else ""
    db.execute(f"""
        copy (select street||' '||num||coalesce('/'||suffix,'')||', '||{town} as address,
                     id as input_id, code, source, lat, lon,
                     if(suffix is null,'simple','suffix') as kind
              from '.cache/{table}.parquet' {where} order by id)
        to '.cache/{name}.json' (format json,array true)
    """)

db.execute("""
    copy (select street||' '||num||coalesce('/'||suffix,'')||', '||sobborgo||', Trento TN' as address,
                 id as input_id,code,source,lat,lon,
                 if(suffix is null,'simple','suffix') as kind
          from '.cache/trento.parquet'
          where tipo_num='principale' and sobborgo<>'Trento' order by id)
    to '.cache/trento_district.json' (format json,array true)
""")
