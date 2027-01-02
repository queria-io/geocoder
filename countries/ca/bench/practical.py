"""Generate deterministic formatting and negative controls from ODA round trips."""
import json
from pathlib import Path
import re
import unicodedata

from prepare import sha, write

cache = Path(".cache")
forms = json.loads(Path("src/forms.json").read_text())
records = {}
for line in (cache / "variants.jsonl").read_text().splitlines():
    t = json.loads(line)
    if t["kind"] != "base":
        continue
    head, town, region = t["address"].rsplit(", ", 2)
    number, street = head.split(" ", 1)
    short = re.sub(r"\b[a-z]+\b", lambda m: forms.get(m[0], m[0]), street.lower())
    folded = "".join(ch for ch in unicodedata.normalize("NFD", street) if not unicodedata.combining(ch))
    edits = {
        "no_commas": f"{head} {town} {region}",
        "suffix_unit": f"{head} apt 2, {town}, {region}",
        "building": f"Example Building, {head}, {town}, {region}",
        "town_typo": f"{head}, {town}x, {region}",
        "postal_conflict": f"{head}, {town}, {region} " + ("A1A 1A1" if region != "NL" else "V1V 1V1"),
        "no_region": f"{head}, {town}",
    }
    if short != street.lower():
        edits["abbreviation"] = f"{number} {short}, {town}, {region}"
    if folded != street:
        edits["accent"] = f"{number} {folded}, {town}, {region}"
    for kind, address in edits.items():
        records[sha(t["region"] + t["id"] + kind)] = {**t, "address": address, "kind": kind}
write(cache, "practical", records)
