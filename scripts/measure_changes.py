"""データセットの続く版の間で、表のどの分割 (市区町村) が変わったかを数える。読むだけ。

fdl log で main の版を新しい順に並べ、新しいほうから N 個の版の表を、分割ごとの
行数と行のハッシュの和にまとめて、隣り合う版どうしで比べる。

使い方: python scripts/measure_changes.py <データセットの URL> <表の名前 (カンマ区切りで候補)> <分割の列> <版の数>
"""

import json
import os
import re
import subprocess
import sys
import time

import duckdb


def main():
    # 分割の列も名前が版によって変わる (lg_code → local_government_code)。行のハッシュは
    # 値だけから作るので、列の名前が変わっても値と並びが同じなら同じになる
    remote, names, part, count = sys.argv[1:]
    parts = part.split(",")
    log = subprocess.run(
        ["fdl", "log", remote, "--ref", "refs/heads/main"], capture_output=True, text=True, check=True
    ).stdout
    print(log[:4000], flush=True)
    versions = [
        (int(m[1]), m[2], m[3])
        for m in re.finditer(r"^\s*(\d+)\s+([0-9a-f-]{36})\s+(\S+).*$", log, re.M)
        if "(expired)" not in m[0]
    ][: int(count)]

    con = duckdb.connect("changes.duckdb", config={"custom_user_agent": "queria-build/measure-diff"})
    for ext in ("httpfs", "ducklake", "sqlite", "spatial"):
        con.install_extension(ext)
        con.load_extension(ext)

    result = {"remote": remote, "versions": []}
    for seq, vid, created in versions:
        alias = f"v{seq}"
        con.execute(f"ATTACH 'ducklake:{remote.rstrip('/')}/versions/{vid}/metadata.db' AS {alias} (READ_ONLY)")
        # 表の名前は版によって変わる (改名)。候補の名前にあればそれを、無ければ名前に
        # 候補を含み分割の列を持つ表のうち名前の短いものを使う
        matches = con.execute(
            "SELECT t.table_schema, t.table_name FROM information_schema.tables t "
            "JOIN information_schema.columns c USING (table_catalog, table_schema, table_name) "
            f"WHERE t.table_catalog = '{alias}' AND c.column_name IN ({', '.join(repr(x) for x in parts)}) "
            f"AND ({' OR '.join(f'contains(t.table_name, {n!r})' for n in names.split(','))}) "
            "ORDER BY length(t.table_name), t.table_name"
        ).fetchall()
        print(f"{alias}: tables {matches}", flush=True)
        exact = [m for m in matches if m[1] in names.split(",")]
        found = (exact or matches or [None])[0]
        if not found:
            listing = con.execute(
                "SELECT table_schema || '.' || table_name, string_agg(column_name, ',' ORDER BY ordinal_position) "
                f"FROM information_schema.columns WHERE table_catalog = '{alias}' GROUP BY ALL ORDER BY 1"
            ).fetchall()
            print(f"{alias}: no table. tables: {listing}", flush=True)
            con.execute(f"DETACH {alias}")
            continue
        cols = con.execute(
            "SELECT column_name, data_type FROM information_schema.columns "
            "WHERE table_catalog = ? AND table_schema = ? AND table_name = ? ORDER BY ordinal_position",
            [alias, *found],
        ).fetchall()
        part = next(c for c, _ in cols if c in parts)
        expr = ", ".join(f'"{c}"::BLOB' if t.startswith("GEOMETRY") else f'"{c}"' for c, t in cols)
        start = time.monotonic()
        con.execute(
            f"CREATE TABLE fp_{seq} AS SELECT {part} AS p, count(*) n, sum(hash({expr})) h "
            f"FROM {alias}.{found[0]}.{found[1]} GROUP BY ALL"
        )
        seconds = round(time.monotonic() - start, 1)
        rows = con.execute(f"SELECT count(*), sum(n) FROM fp_{seq}").fetchone()
        entry = {"seq": seq, "id": vid, "created": created, "table": ".".join(found),
                 "columns": [c for c, _ in cols], "partitions": rows[0], "rows": rows[1], "seconds": seconds}
        result["versions"].append(entry)
        print(json.dumps(entry, ensure_ascii=False), flush=True)
        con.execute(f"DETACH {alias}")

    pairs = []
    vs = result["versions"]
    for new, old in zip(vs, vs[1:]):
        same_cols = new["columns"] == old["columns"]
        changed, rows_old, rows_new = con.execute(
            f"SELECT count(*), sum(a.n), sum(b.n) FROM fp_{old['seq']} a FULL JOIN fp_{new['seq']} b USING (p) "
            "WHERE a.n IS DISTINCT FROM b.n OR a.h IS DISTINCT FROM b.h"
        ).fetchone()
        pair = {"from": old["seq"], "to": new["seq"], "from_created": old["created"], "to_created": new["created"],
                "same_columns": same_cols, "changed_partitions": changed,
                "partitions": new["partitions"], "rows_in_changed_old": rows_old, "rows_in_changed_new": rows_new}
        pairs.append(pair)
        print(json.dumps(pair, ensure_ascii=False), flush=True)
    result["pairs"] = pairs

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write(f"### {remote}\n\n| 版 | 日時 | 変わった分割 / 全部 | 列が同じ |\n| --- | --- | --- | --- |\n")
            for p in pairs:
                f.write(f"| {p['from']} → {p['to']} | {p['to_created']} | {p['changed_partitions']} / {p['partitions']} | {p['same_columns']} |\n")


if __name__ == "__main__":
    main()
