"""Exercise the production alias join using synthetic records only."""
from pathlib import Path
import tempfile
import unittest

import duckdb


class Synonyms(unittest.TestCase):
    def test_link_requirements(self):
        query = (Path(__file__).parents[1] / "models/synonyms.sql").read_text()
        with tempfile.TemporaryDirectory() as directory, duckdb.connect() as db:
            sources = {
                "paths": """select i as gnaf_pid, if(i=2,'UNIT 3',null) as flat_number,
                    if(i=3,'VIC','NT') as state, if(i=4,'0900','0800') as postcode,
                    -20.0 + if(i=5,0.0003,0.0002) as latitude, 130.0 as longitude
                    from range(1,12) t(i)""",
                "synonyms": """select i as alias_pid, i+20 as principal_pid,
                    if(i=6,'OTHER','SYNONYM') as alias_type from range(1,12) t(i)
                    union all select 7,21,'SYNONYM'""",
                "links": """select i+20 as primary_pid, i+40 as secondary_pid
                    from range(1,12) t(i) where i<>8 union all select 28,28""",
                "principals": """select i+20 as gnaf_pid, 'NT' as state, '0800' as postcode,
                    -20.0 as latitude, 130.0 as longitude, if(i=9,-1,1) as confidence,
                    if(i=10,'LEVEL 2',null) as level_number, null as flat_number,
                    if(i=11,'STREET LOCALITY','PROPERTY CENTROID') as geocode_type
                    from range(1,12) t(i)""",
            }
            paths = {}
            for name, sql in sources.items():
                paths[name] = str(Path(directory) / (name + ".parquet"))
                db.execute(f"copy ({sql}) to ? (format parquet)", [paths[name]])
            rows = db.execute(query + "select gnaf_pid,linked_parent from linked_aliases order by 1",
                              paths).fetchall()
            self.assertEqual(rows, [(1, 21)] + [(i, None) for i in range(2, 12)])


if __name__ == "__main__":
    unittest.main()
