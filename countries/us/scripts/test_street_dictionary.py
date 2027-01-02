"""Validate the street model in an isolated build directory."""

import tempfile
import unittest
from contextlib import chdir
from pathlib import Path

import duckdb
import jinja2


class DictionaryTest(unittest.TestCase):
    def setUp(self):
        root = Path(__file__).resolve().parents[1]
        self.dictionary = (root / "src/aliases.json").read_text()
        text = (root / "macros/normalize.sql").read_text() + (
            root / "models/streets.sql"
        ).read_text()
        self.sql = jinja2.Template(text).render(env_var=lambda k, v="": v)
        work = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(chdir(work))
        self.db = self.enterContext(
            duckdb.connect(config={"threads": 1, "memory_limit": "256MB"})
        )
        Path(".cache").mkdir()
        Path("src").mkdir()
        self.db.execute(
            "copy (select 'Test Avenue West' street) to '.cache/points.parquet' (format parquet)"
        )
        self.db.execute(
            "copy (select 'East Test Street' street) to '.cache/roads.parquet' (format parquet)"
        )

    def test_pinned_dictionary(self):
        Path("src/aliases.json").write_text(self.dictionary)
        self.assertEqual(
            sorted(r[1] for r in self.db.execute(self.sql).fetchall()),
            ["E TEST ST", "TEST AVE W"],
        )

    def test_invalid_input(self):
        for content in [
            None,
            "{}",
            "[]",
            '["W"]',
            '{"WEST":null}',
            '{"WEST":" "}',
            '{"WEST":"W","WEST":"E"}',
        ]:
            with self.subTest(content=content):
                if content is not None:
                    Path("src/aliases.json").write_text(content)
                with self.assertRaisesRegex(duckdb.Error, "street dictionary"):
                    self.db.execute(self.sql).fetchall()
