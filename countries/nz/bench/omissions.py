"""Post-freeze stress test. Never mix these edited strings with observed inputs."""
import json
from pathlib import Path
import re
from waimakariri import save

pattern = re.compile(
    r"^(.+?\s+\S.*)\s+(street|road|avenue|drive|place|crescent|terrace|lane|"
    r"highway|parade|close|court|boulevard)(, [^,]+)$", re.I
)
rows = []
for t in json.loads(Path("panel.json").read_bytes()):
    m = pattern.fullmatch(t["address"])
    if m and "," not in m[1]:
        rows.append(dict(t, address=m[1] + m[3]))
save("omissions", rows)
