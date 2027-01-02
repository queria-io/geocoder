"""Stage bilingual postal area statistics once for coverage, SQL and SDB."""
from pathlib import Path
import shutil

import duckdb
from directories import fetch

URL = (
    "https://geo.stat.fi/geoserver/postialue/wfs?service=WFS&version=2.0.0"
    "&request=GetFeature&typeNames=postialue:pno_tilasto_2026&outputFormat=csv"
    "&propertyName=postinumeroalue,nimi,namn,kunta,he_vakiy,ra_asunn,ra_raky"
)
SHA = "7fdeda159568cbf627b5b58c62514d66e0ebe8444ed25c120be2ae417ce5fc25"


def prepare_paavo():
    root = Path(".cache")
    root.mkdir(exist_ok=True)
    if shutil.disk_usage(root).free < 5500000000:
        raise RuntimeError("Insufficient space")
    path = fetch("paavo-labels.csv", URL, SHA)
    db = duckdb.connect(config={"memory_limit": "512MB", "threads": 1})
    db.execute(f"""
        create table areas as
        select FID as fid,id::int as id,postinumeroalue,nimi,namn,kunta,
               nullif(he_vakiy::int,-1) as he_vakiy,
               nullif(ra_raky::int,-1) as ra_raky,
               nullif(ra_asunn::int,-1) as ra_asunn,
               '{SHA}' as source_sha256
        from read_csv('{path}',header=true,all_varchar=true)
    """)
    counts = db.sql("""
        select count(*),count(distinct postinumeroalue),count(distinct fid),
            countif(regexp_full_match(postinumeroalue,'[0-9]{5}') and
                    regexp_full_match(kunta,'[0-9]{3}') and
                    trim(nimi)<>'' and trim(namn)<>'' and
                    he_vakiy>=0 and ra_raky>=0 and coalesce(ra_asunn,0)>=0),
            count(ra_asunn)
        from areas
    """).fetchall()[0]
    if counts != (3018,3018,3018,3018,2995):
        raise ValueError(counts)
    db.execute("""copy (select * from areas order by postinumeroalue)
                  to '.cache/paavo.part.parquet' (format parquet, compression zstd)""")
    db.close()
    target = root / "paavo.parquet"
    (root / "paavo.part.parquet").replace(target)
    return target


if __name__ == "__main__":
    print(prepare_paavo())
