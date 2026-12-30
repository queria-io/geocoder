"""Synthetic checks for municipal extracts and street-only responses."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from street_identity import verify

sys.path.insert(0,"scripts")
import registers


class RegisterTests(unittest.TestCase):
    def test_preserve_numeric_subnumber(self):
        row = dict(ID_CIVICO="4.000",ID_VIA="6",TOPONIMO="Example",
                   NUMESP_CIV="1/02",CAP="01234.00",X="11",Y="44")
        with patch.object(registers,"shape",return_value=[row]):
            self.assertEqual(list(registers.reggio_rows(None)),
                             [("4","Example","1","02","01234","11","44","6")])
            row["CAP"]="1234"
            with self.assertRaises(ValueError):
                list(registers.reggio_rows(None))

    def test_dash_is_not_a_qualifier(self):
        row = dict(CODVIA="7",NOME_VIA="Example",NUMCIVN="5",NUMCIVL=" - ",X="11",Y="45")
        with patch.object(registers,"shape",return_value=[row]):
            self.assertEqual(next(registers.padova_rows())[3],"")

    def test_reject_partial_export(self):
        with TemporaryDirectory() as tmp, patch.object(registers,"cache",Path(tmp)):
            (Path(tmp)/"rn-geo").write_text(json.dumps({
                "crs":{"properties":{"name":"urn:ogc:def:crs:OGC:1.3:CRS84"}},
                "exceededTransferLimit":True,"features":[]
            }))
            with self.assertRaises(ValueError):
                list(registers.rimini_rows())

    def test_street_only(self):
        answer = dict(match_level="street",coordinates_level="locality",
                      source=dict(id="22:33"),codes=dict(municipality="000001"))
        rows = [dict(answers=[answer],code="000001",input_id="22")]
        self.assertEqual(verify(rows)["id_at_1"],1)
        answer["coordinates_level"]="street"
        with self.assertRaises(ValueError):
            verify(rows)
