"""When acquisition overlaps builds, index missing counties in one extra file per state."""

import re, sys, time, json
from national import build
from storage import connect
from download import states, root, unavailable

codes = {**states(), "78": "VI", "66": "GU", "69": "MP"}
listing = set(
    re.findall(r"tl_2026_(\d{5})_addrfeat.zip", (root / "addrfeat.html").read_text())
)
listing -= unavailable(listing)
client = connect()
todo = set(codes.values())
while todo:
    available = {p.stem for p in (root / "roads").glob("*.parquet")}
    for code, st in codes.items():
        if st not in todo:
            continue
        expected = {x for x in listing if x.startswith(code)}
        if not expected <= available:
            continue
        base = root / "receipt" / f"{st}.json"
        if (
            not base.exists()
            and (root / "points" / ("st=" + st)).exists()
            and "--finish" not in sys.argv
        ):
            continue
        try:
            build(st, code, client, supplement=base.exists())
            todo.remove(st)
            print(st, len(expected), flush=True)
        except Exception as e:
            print("Failed", st, type(e).__name__, flush=True)
            sys.exit(1)
    if "--watch" not in sys.argv:
        break
    if todo:
        time.sleep(30)
if todo:
    print("Incomplete", sorted(todo))
