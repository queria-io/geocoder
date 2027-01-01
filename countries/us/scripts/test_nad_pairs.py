"""Test the opt-in road calibration macro with abstract numbered sides."""

import unittest
from pathlib import Path

import duckdb
import jinja2


class StructurePairs(unittest.TestCase):
    def test_bracket_is_unique_and_scoped_to_the_full_range(self):
        macro = Path(__file__).resolve().parents[1] / "macros/nad_pairs.sql"
        sql = jinja2.Template(macro.read_text()).make_module({"ref": str}).nad_pairs()
        sql = "with unused as (select 1)" + sql.replace(
            "'.cache/roads.parquet'", "roads"
        )
        sql += " select id,bounds from supports"
        with duckdb.connect(config={"memory_limit": "256MB", "threads": 1}) as db:
            db.execute("""
                create table streets as select '…' street, '…' name_key;
                create table roads as select 'side' id, '…' street, '00000' zip,
                    20 a, 2 b, 'E' parity, '[[0,0],[0,0.005]]' line;
                insert into roads values ('side','…','00000',22,28,'E','[[0,0],[0,0.005]]');
                create table locations as select * from (values
                    ('1','4','…','00000',0.0,0.001,'Structure - Rooftop'),
                    ('2','12','…','00000',0.0,0.004,'Structure - Interior'),
                    ('3','8','…','00000',0.0,0.002,'Linear Geocode'),
                    ('4','8','…','00001',0.0,0.002,'Structure - Rooftop'),
                    ('5','7','…','00000',0.0,0.003,'Structure - Rooftop'),
                    ('6','18','…','00000',0.0,0.030,'Structure - Rooftop')
                ) t(id,house,street,zip,lng,lat,placement)
            """)
            [(side, [pair])] = db.execute(sql).fetchall()
            self.assertEqual(side, "side")
            db.execute("update roads set line='[[1,1],[1,1.005]]'")
            self.assertEqual(db.execute(sql).fetchall(), [])
            db.execute("update roads set line='[[0,0],[0,0.005]]'")
            self.assertEqual((pair["lo"], pair["hi"], pair["source"]), (4, 12, "NAD"))
            self.assertEqual((pair["first_id"], pair["last_id"]), ("1", "2"))
            db.execute("insert into roads values ('other','…','00000',4,12,'E','[[0,0],[0,0.005]]')")
            self.assertEqual(db.execute(sql).fetchall(), [])
            db.execute("delete from roads where id='other'")
            db.execute(
                "insert into locations values ('7','4','…','00000',0,0.002,'Structure - Rooftop')"
            )
            self.assertEqual(db.execute(sql).fetchall(), [])


if __name__ == "__main__":
    unittest.main()
