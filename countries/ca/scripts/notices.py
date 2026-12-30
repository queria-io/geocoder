"""Bundle attribution only, leaving the source records outside the Worker."""
import csv
import json
from pathlib import Path
import sys

notices = {}
with (Path(sys.argv[1])/"oda/Data_Sources.csv").open(encoding="cp1252",newline="") as f:
    rows=csv.reader(f)
    next(rows)
    for region,provider,source,licence,title,version,statement,date in rows:
        note={"attribution":statement.strip() or provider.strip(),"licence":licence.strip(),"source":source.strip()}
        key=provider.strip().lower()
        if note not in notices.setdefault(key,[]):
            notices[key].append(note)
Path(".cache/notices.json").write_text(json.dumps(notices,ensure_ascii=False))
