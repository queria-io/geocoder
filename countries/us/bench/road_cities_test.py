"""Exercise the build-only joins using synthetic keys."""

import unittest
from pathlib import Path

import duckdb
from jinja2 import Environment


def sql(name, zcta=False):
    env = Environment()
    env.globals["env_var"] = lambda key, default: (
        "1" if zcta and key == "ZCTA_CITY_HINTS" else default
    )
    env.globals["ref"] = lambda table: table
    module = env.from_string(
        (Path(__file__).resolve().parents[1] / "macros" / (name + ".sql")).read_text()
    ).module
    return (
        getattr(module, name)()
        .replace("'.cache/zcta_hints.parquet'", "areas")
        .replace("'.cache/roads.parquet'", "roads")
        .replace("'.cache/site_cities.parquet'", "labels")
    )


class RoadCities(unittest.TestCase):
    def test_area_label_is_last_and_does_not_set_zip(self):
        with duckdb.connect() as db:
            db.execute("""
                create table streets as select 'A' street,'A' name_key;
                create table labels as select '00001' zip,'ROAD' as name;
                create table roads as select '55001' geoid,'A' street,'00001' zip;
                create table areas as select id,'00002' zcta,'AREA' hint from (values
                    ('LOCAL:wi55001:1'),('LOCAL:wi55002:2'),('LOCAL:wi55002:3')) a(id);
            """)
            result = db.execute(
                """
                with source_locations as (
                  select id,'A' street,null::varchar zip,postal,'TOWN' city,'Parcel center' placement,'test' provider
                  from (values ('LOCAL:wi55001:1',null),('LOCAL:wi55002:2',null),
                  ('LOCAL:wi55002:3','PRIOR')) p(id,postal))
            """
                + sql("road_cities", True)
                + " select zip,postal,area_city,contains(provider,'ZCTA 00002') from locations order by id"
            ).fetchall()
            self.assertEqual(
                result,
                [
                    (None, "ROAD", None, False),
                    (None, None, "AREA", True),
                    (None, "PRIOR", None, False),
                ],
            )

    def test_road_labels(self):
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""
                create table streets as select street,street name_key from (values ('A'),('B')) t(street);
                create table labels as select * from (values ('00001','CITY'),('00002','OTHER')) t(zip,name);
                create table roads as select * from (values
                ('55001','A','00001'),('55002','A','00002'),('55001','B','00001'),('55001','B','00003')) t(geoid,street,zip)
            """)
            result = db.execute(
                """
                with source_locations as (
                 select id,street,zip,postal,'TOWN' city,'Parcel center' placement,'test' provider from (values
                 ('LOCAL:wi55001:1','A',null,null),
                 ('LOCAL:wi55001:2','B',null,null),
                 ('LOCAL:wi55001:3','A',null,'EXISTING'),
                 ('LOCAL:wi55001:4','A','00002',null),
                 ('LOCAL:wi55003:5','A',null,null)) t(id,street,zip,postal))
            """
                + sql("road_cities")
                + " select zip,postal from locations order by id"
            ).fetchall()
            self.assertEqual(
                result,
                [
                    (None, "CITY"),
                    (None, None),
                    (None, "EXISTING"),
                    ("00002", None),
                    (None, None),
                ],
            )

    def test_trunks(self):
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""create table streets as select street,street name_key from
            (values ('CR A'),('CTH A'),('STH 1'),('CTH 1'),('COUNTY HWY A')) t(street)""")
            result = db.execute(
                """with locations as (
            select 'LOCAL:'||house id,house,street,'00001' zip,'Parcel center' placement,'test' provider from (values
            ('1','CTH A'),('1','CR A'),('2','STH 1'),('3','CTH 1'),('4','CTH A')) t(house,street))
            """
                + sql("trunk_keys")
                + " select house,name_key from trunks order by all"
            ).fetchall()
            self.assertEqual(
                result, [("2", "SR 1"), ("4", "COUNTY HWY A"), ("4", "CR A")]
            )
