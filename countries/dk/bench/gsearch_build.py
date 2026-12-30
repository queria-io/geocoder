"""Run pinned GSearch SQL on a disposable local PostgreSQL cluster only."""

import os
import subprocess
import sys
import time
from pathlib import Path

import duckdb
import psycopg

REV = "1e917d0ed6a1d88c061138a8f7112cc5dd7dc000"
repo = Path(sys.argv[1]).resolve()
started = time.monotonic()


def upstream(file):
    return subprocess.check_output(
        ["git", "-C", str(repo), "show", f"{REV}:db/seed/{file}"]
    ).decode()


def log(message):
    print(round(time.monotonic() - started, 2), message, flush=True)


if (
    not os.environ.get("PGHOST", "").startswith("/")
    or os.environ.get("PGDATABASE") != "dk_gsearch"
):
    raise SystemExit(
        "Set PGHOST to a private Unix socket and PGDATABASE to a fresh dk_gsearch database"
    )

with psycopg.connect(autocommit=True) as pg:
    # Refuse existing installations before running upstream initialization scripts.
    if (
        pg.execute(
            "select count(*) from pg_namespace where nspname not in ('public','information_schema') and nspname not like 'pg_%'"
        ).fetchone()[0]
        or pg.execute(
            "select count(*) from pg_extension where extname<>'plpgsql'"
        ).fetchone()[0]
    ):
        raise SystemExit("Expected a clean disposable database")
    pg.execute("create extension postgis; create extension fuzzystrmatch")
    for schema in ("functions", "basic", "basic_initialloading", "api"):
        pg.execute("create schema " + schema)
    for file in [
        "init/4_create_fonetik.sql",
        "init/5_helper_functions.sql",
        "init/6_danish_search.sql",
        "init/2_types/dar/husnummer/2_type.sql",
        "init/9_functions/dar/husnummer/9_function.sql",
    ]:
        pg.execute(
            upstream(file).replace(
                "ALTER TABLE functions.fonetiskregel OWNER TO postgres;", ""
            )
        )
        log(file)
    root = "full/dar/husnummer/"
    collation = next(
        line
        for line in upstream(root + "2_preprocessing.sql").splitlines()
        if line.startswith("CREATE COLLATION")
    )
    pg.execute(collation)
    pg.execute("""create unlogged table sites(
    id bigint,vejnavn text,husnummertekst text,postnummer text,postnummernavn text,
    supplerendebynavn text, kommunekode text,lat double precision, lon double precision);
    create unlogged table basic_initialloading.navngivenvej(vejnavn text primary key,supplerendebynavn text,postnummer text,postnummernavn text);
    create unlogged table basic_initialloading.husnummer(
    id bigint,visningstekst text,husnummertekst text,vejnavn text,supplerendebynavn text,
    vejkode text,kommunekode text,kommunenavn text,postnummer text,postnummernavn text,
    navngivenvej_id text,textsearchable_plain_col_vej tsvector,textsearchable_unaccent_col_vej tsvector,
    textsearchable_phonetic_col_vej tsvector,sortering bigint,geometri geometry,vejpunkt_geometri geometry)""")
    pg.execute(upstream("full/dar/navngivenvej/4_postprocessing.sql"))
    pg.execute(upstream(root + "4_postprocessing.sql"))
    log("schema")
    if "--schema-only" in sys.argv:
        sys.exit(0)
    with duckdb.connect(config={"threads": 2, "memory_limit": "2GB"}) as db:
        db.execute("""copy (select v->>8,v->>0,v->>1,v->>2,v->>3,v->>4,v->>5,v->>6,v->>7
        from '.cache/entries.parquet' where starts_with(k,'h/')) to '.cache/gsearch.csv' (format csv,header false)""")
    with (
        Path(".cache/gsearch.csv").open("rb") as f,
        pg.cursor().copy("copy sites from stdin with (format csv)") as stream,
    ):
        while data := f.read(1024 * 512):
            stream.write(data)
    n = pg.execute("select count(*) from sites").fetchone()[0]
    if n != 2609257:
        raise ValueError("National snapshot required")
    log(n)
    pg.execute(
        "insert into basic_initialloading.navngivenvej(vejnavn) select distinct vejnavn from sites"
    )
    log("roads")
    pg.execute("""insert into basic_initialloading.husnummer
    select s.id, concat_ws(', ',s.vejnavn||' '||s.husnummertekst,s.supplerendebynavn,s.postnummer||' '||s.postnummernavn),
    s.husnummertekst,s.vejnavn,s.supplerendebynavn,null,s.kommunekode,null,s.postnummer,s.postnummernavn,
    s.vejnavn,n.textsearchable_plain_col_vej,n.textsearchable_unaccent_col_vej,n.textsearchable_phonetic_col_vej,
    row_number() over(partition by s.vejnavn order by s.husnummertekst collate husnummer_collation),
    st_multi(st_transform(st_setsrid(st_makepoint(lon,lat),4326),25832)),null
    from sites s join basic_initialloading.navngivenvej n using (vejnavn)""")
    log("houses")
    for sql in upstream(root + "5_indexes.sql").split(";"):
        if sql.strip():
            pg.execute(sql)
    log("indexes")
    pg.execute(upstream(root + "8_update_textcounts.sql"))
    pg.execute(upstream(root + "9_flip_basic.sql"))
    log(
        pg.execute(
            "select count(*),pg_database_size(current_database()) from basic.husnummer"
        ).fetchone()
    )
