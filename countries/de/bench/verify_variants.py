"""Check paired query digests and compare top IDs locally without publishing them."""

import hashlib
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
cache = Path(".cache")
for panel in ("dev", "controls", "check", "audit"):

    def read(tag, panel=panel):
        stats = json.loads((root / f"variant-{panel}-{tag}.json").read_text())
        output = {}
        for row in stats["rows"]:
            mode = row["mode"]
            blob = (cache / f"variant-{panel}-{tag}-{mode}.ids").read_bytes()
            assert hashlib.sha256(blob).hexdigest() == row["output"]
            output[mode] = (row["input"], json.loads(blob))
        return output

    base, final = read("base"), read("final")
    assert base.keys() == final.keys()
    assert base["plain"] == final["plain"]
    plain = base["plain"][1]
    for mode, (digest, ids) in final.items():
        assert digest == base[mode][0]
        expected = plain
        if mode == "prefix":
            samples = []
            for s in [
                "dev",
                "check",
                "bb",
                *(
                    st + "-control"
                    for st in ["NW", "NI", "RP", "HH", "HE", "TH", "MV", "SN", "BY"]
                ),
            ]:
                samples.extend(json.loads((cache / f"{s}.json").read_text())[:100])
            expected = [id_ for id_, r in zip(plain, samples, strict=True) if r["plz"]]
        changed = sum(
            x is not None and x != y for x, y in zip(ids, expected, strict=True)
        )
        missed = sum(
            x is None and y is not None for x, y in zip(ids, expected, strict=True)
        )
        print(panel, mode, "different nonempty", changed, "missed", missed)
        assert not changed
        if mode != "joined":
            assert not missed
assert (cache / "prev-markers.ids").read_bytes() == (
    cache / "marker-names-plain.ids"
).read_bytes()
