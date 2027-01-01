"""Snapshot assembly uses manifests only and leaves source trees unchanged."""

import json
from pathlib import Path
import tempfile
import unittest

from profile_us import REQUIRED, assemble


class Snapshot(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.base = self.root / "base"
        self.overlay = self.root / "overlay"
        self.overlay.mkdir()
        self.dest = self.root / "active"
        for name in REQUIRED | {"RFL", "BFL"}:
            self.make(self.base / name)

    def make(self, path, revision="a" * 64):
        data = path / "data"
        files = data / revision[:16]
        files.mkdir(parents=True)
        (files / "part").write_bytes(b"test")
        meta = dict(revision=revision, files=2, bytes=100)
        meta["bytes"] = len(json.dumps(meta)) + 4
        (data / "manifest.json").write_text(json.dumps(meta))

    def test_overlay_keeps_supplements_and_excludes_experiments(self):
        self.make(self.overlay / "FL", "b" * 64)
        result = assemble(self.base, self.overlay, self.dest)
        self.assertEqual(set(result), REQUIRED | {"RFL"})
        self.assertEqual(result["FL"]["revision"], "b" * 64)
        self.assertEqual((self.dest / "FL").resolve(), self.overlay / "FL")
        self.assertFalse((self.dest / "BFL").exists())
        with self.assertRaises(FileExistsError):
            assemble(self.base, self.overlay, self.dest)

    def test_short_file_rejected_before_linking(self):
        next((self.base / "PR").rglob("part")).write_bytes(b"x")
        with self.assertRaises(ValueError):
            assemble(self.base, self.overlay, self.dest)
        self.assertFalse(self.dest.exists())

    def test_missing_state(self):
        (self.base / "RI").rename(self.base / "other")
        with self.assertRaisesRegex(ValueError, "RI"):
            assemble(self.base, self.overlay, self.dest)

    def test_unrecognized_overlay(self):
        self.make(self.overlay / "BFL")
        with self.assertRaisesRegex(ValueError, "BFL"):
            assemble(self.base, self.overlay, self.dest)
