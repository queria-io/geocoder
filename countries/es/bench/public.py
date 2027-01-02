"""Optional comparison on civic buildings only. No user-supplied input."""

import json, subprocess, time, urllib.parse
from pathlib import Path

sites = [
    "Plaza de Cibeles 1, 28014 Madrid",
    "Plaça de Sant Jaume 1, 08002 Barcelona",
    "Plaça de l’Ajuntament 1, 46002 València",
    "Plaza Nueva 1, 41001 Sevilla",
    "Plaza del Pilar 18, 50003 Zaragoza",
    "Plaça de Cort 1, 07001 Palma",
]
out = Path(".cache/civic")
out.mkdir(exist_ok=True)
for i, address in enumerate(sites):
    path = out / f"{i}.json"
    if path.exists():
        continue
    url = (
        "https://www.cartociudad.es/geocoder/api/geocoder/find?"
        + urllib.parse.urlencode({"q": address})
    )
    time.sleep(1.1)
    p = subprocess.run(
        ["curl", "-sS", "--max-time", "30", "-w", "%{http_code}", url],
        capture_output=True,
    )
    code = p.stdout[-3:]
    print(i, code, flush=True)
    if code in (b"403", b"429"):
        break
    if code == b"200":
        path.write_text(json.dumps(json.loads(p.stdout[:-3])))
