"""Evaluate the external CRF on development addresses only. No coordinate inputs."""

import hashlib
import json
import os
import sys
from collections import Counter
from pathlib import Path

os.environ["ENDERECOBR_MODELO_SEM_DOWNLOAD"] = "1"
from enderecobr import SeparadorEndereco
from rio import label

model = Path(sys.argv[1])
if (
    hashlib.sha256(model.read_bytes()).hexdigest()
    != "4d222fcd53546c042e52e5c75077169145de05e309ad50e32973cde0f830bc7c"
):
    raise SystemExit("Unexpected model digest")
parser = SeparadorEndereco.carregar(str(model))
metrics = Counter(n=0, street=0, number=0, both=0, errors=0)
for line in Path(".cache/rio/dev.jsonl").read_text().splitlines():
    address = json.loads(line)["address"]
    street, number, city = address.rsplit(", ", 2)
    metrics["n"] += 1
    try:
        result = parser.segmentar(address).como_endereco(False)
        road = label(result.logradouro or "") == label(street)
        house = label(result.numero or "") == number
        metrics["street"] += int(road)
        metrics["number"] += int(house)
        metrics["both"] += int(road and house)
    except (ValueError, RuntimeError, TypeError):
        metrics["errors"] += 1
print(json.dumps(metrics, indent=2, sort_keys=True))
