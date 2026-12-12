"""変わった分割だけを書き直す作り方 (案 I) が、どれだけ重いかを測る。保存はしない。

fdl clone した作業場のカタログで、公開中の版の表を前の版として読み、今回の計算結果を
2 通り手元に作る。どちらも 0.1% の行の 1 列を変える。

- conc: 変える行を一部の分割 (分割の値のハッシュで約 200 分の 1) に集める
- spread: 変える行を全部の分割に散らす

それぞれ、分割ごとの行数と行のハッシュの和を前の版と比べて変わった分割を選び、
その分割の行を消して今回の行を入れ直す。時間と書いたファイルの数と大きさを出す。

使い方: python scripts/measure_partition.py <作業場のカタログ> <データの置き場> <表> <分割の列>
"""

import json
import os
import sys
import time

import duckdb


def files(path):
    count, size = 0, 0
    for root, _, names in os.walk(path):
        for name in names:
            count += 1
            size += os.path.getsize(os.path.join(root, name))
    return count, size


def main():
    work, data_path, table, part = sys.argv[1:]
    con = duckdb.connect("measure.duckdb", config={"custom_user_agent": "queria-build/measure-diff"})
    for ext in ("httpfs", "ducklake", "sqlite"):
        con.install_extension(ext)
        con.load_extension(ext)
    con.execute(
        f"ATTACH 'ducklake:{work}' AS g (DATA_PATH '{data_path}', OVERRIDE_DATA_PATH true, "
        "META_TYPE 'sqlite', DATA_INLINING_ROW_LIMIT 0)"
    )
    old = f"g.main.{table}"
    cols = con.execute(
        "SELECT column_name, data_type FROM information_schema.columns "
        "WHERE table_catalog = 'g' AND table_schema = 'main' AND table_name = ? ORDER BY ordinal_position",
        [table],
    ).fetchall()
    col = next(c for c, t in cols if t == "VARCHAR" and c != part)
    print(f"changed column: {col}", flush=True)

    result = {"table": table, "partition": part}

    def step(name, sql):
        start = time.monotonic()
        rows = con.execute(sql).fetchall()
        result[name] = round(time.monotonic() - start, 1)
        print(f"{name}: {result[name]} s {rows[:1]}", flush=True)
        return rows

    step("read_old", f"SELECT count(*), sum(hash(o)) FROM {old} o")
    for name, where in (
        ("conc", f"hash({part}) % 200 = 0 AND hash(o) % 5 = 0"),
        ("spread", "hash(o) % 1000 = 0"),
    ):
        step(
            f"{name}_make_new",
            f"CREATE TABLE new_{name} AS SELECT * REPLACE (CASE WHEN {where} THEN {col} || 'x' "
            f"ELSE {col} END AS {col}) FROM {old} o",
        )
        result[f"{name}_changed_rows"] = con.execute(
            f"SELECT count(*) FROM new_{name} WHERE {col} LIKE '%x'"
        ).fetchone()[0]

    for name in ("conc", "spread"):
        new = f"new_{name}"
        step(
            f"{name}_compare",
            f"CREATE OR REPLACE TABLE changed AS "
            f"WITH a AS (SELECT {part}, count(*) n, sum(hash(o)) h FROM {old} o GROUP BY ALL), "
            f"b AS (SELECT {part}, count(*) n, sum(hash(o)) h FROM {new} o GROUP BY ALL) "
            f"SELECT {part} FROM a FULL JOIN b USING ({part}) "
            f"WHERE a.n IS DISTINCT FROM b.n OR a.h IS DISTINCT FROM b.h",
        )
        result[f"{name}_changed_partitions"] = con.execute("SELECT count(*) FROM changed").fetchone()[0]
        result["partitions"] = con.execute(f"SELECT count(DISTINCT {part}) FROM {new}").fetchone()[0]

        before = files(data_path)
        con.execute("SET threads = 1")
        con.execute("SET partitioned_write_flush_threshold = 491520")
        step(f"{name}_delete", f"DELETE FROM {old} WHERE {part} IN (SELECT {part} FROM changed)")
        step(
            f"{name}_insert",
            f"INSERT INTO {old} SELECT * FROM {new} WHERE {part} IN (SELECT {part} FROM changed) ORDER BY {part}",
        )
        con.execute("RESET threads")
        after = files(data_path)
        result[f"{name}_files"], result[f"{name}_bytes"] = after[0] - before[0], after[1] - before[1]
        rows = step(f"{name}_check", f"SELECT count(*), sum(hash(o)) FROM {old} o")
        expect = con.execute(f"SELECT count(*), sum(hash(o)) FROM {new} o").fetchone()
        result[f"{name}_same_as_new"] = tuple(rows[0]) == tuple(expect)

    # 前の版が持っていたファイルのうち、まだ使われているもの
    result["live_files"] = con.execute(
        f"SELECT count(*) FROM ducklake_list_files('g', '{table}', schema => 'main')"
    ).fetchone()[0]

    print(json.dumps(result, ensure_ascii=False))
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write(f"### {table}\n\n| 項目 | 値 |\n| --- | --- |\n")
            for k, v in result.items():
                f.write(f"| {k} | {v} |\n")


if __name__ == "__main__":
    main()
