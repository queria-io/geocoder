"""前の版との差分の行だけを書く作り方 (案 J) が、どれだけ重いかを測る。保存はしない。

fdl clone した作業場のカタログで、公開中の版の表を「前の版」として読み、
その 0.1% の行の 1 列を変えた表を「今回の計算結果」として手元に作る。
そのうえで次の時間と、書いたファイルの数と大きさを出す。

1. 前の版の表を全部読む
2. 前の版にあって今回ない行 (消す行) を求める
3. 今回だけにある行 (足す行) を求める
4. 今と同じく表を丸ごと書く (比べる相手)
5. 差分の行だけを書く (消す行の削除と、足す行の追加)

使い方: python scripts/measure_diff.py <作業場のカタログ> <データの置き場> <表> [分割の列]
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
    work, data_path, table, *partition = sys.argv[1:]
    con = duckdb.connect(
        "/mnt/measure.duckdb" if os.path.isdir("/mnt") and os.access("/mnt", os.W_OK) else "measure.duckdb",
        config={"custom_user_agent": "queria-build/measure-diff"},
    )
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
    # 変える列: 分割の列でない最初の文字列の列
    col = next(c for c, t in cols if t == "VARCHAR" and c not in partition)
    print(f"columns: {cols}\nchanged column: {col}", flush=True)

    result = {"table": table, "partition": partition}

    def step(name, sql):
        start = time.monotonic()
        rows = con.execute(sql).fetchall()
        result[name] = round(time.monotonic() - start, 1)
        print(f"{name}: {result[name]} s {rows[:1]}", flush=True)
        return rows

    rows = step("read_old", f"SELECT count(*), sum(hash(o)) FROM {old} o")
    result["rows"] = rows[0][0]
    step(
        "make_new",
        f"CREATE TABLE new_t AS SELECT * REPLACE (CASE WHEN hash(o) % 1000 = 0 THEN {col} || 'x' "
        f"ELSE {col} END AS {col}) FROM {old} o",
    )
    step("diff_gone", f"CREATE TABLE gone AS SELECT * FROM {old} EXCEPT ALL SELECT * FROM new_t")
    step("diff_added", f"CREATE TABLE added AS SELECT * FROM new_t EXCEPT ALL SELECT * FROM {old}")
    result["gone_rows"] = con.execute("SELECT count(*) FROM gone").fetchone()[0]
    result["added_rows"] = con.execute("SELECT count(*) FROM added").fetchone()[0]

    # 今の作り方: 表を丸ごと書く。分ける表は dbt_project.yml と同じく 1 スレッドで書く
    before = files(data_path)
    con.execute(f"CREATE TABLE g.main.{table}_full AS SELECT * FROM new_t LIMIT 0")
    if partition:
        con.execute(f"ALTER TABLE g.main.{table}_full SET PARTITIONED BY ({', '.join(partition)})")
        con.execute("SET threads = 1")
        con.execute("SET partitioned_write_flush_threshold = 491520")
    order = f" ORDER BY {', '.join(partition)}" if partition else ""
    step("write_full", f"INSERT INTO g.main.{table}_full SELECT * FROM new_t{order}")
    after = files(data_path)
    result["write_full_files"], result["write_full_bytes"] = after[0] - before[0], after[1] - before[1]

    # 差分の行だけを書く: 消す行を削除し、足す行を追加する
    before = after
    step("write_delete", f"DELETE FROM {old} o WHERE hash(o) IN (SELECT hash(d) FROM gone d)")
    step("write_insert", f"INSERT INTO {old} SELECT * FROM added{order}")
    after = files(data_path)
    result["write_diff_files"], result["write_diff_bytes"] = after[0] - before[0], after[1] - before[1]
    con.execute("RESET threads")

    rows = step("check", f"SELECT count(*), sum(hash(o)) FROM {old} o")
    expect = con.execute("SELECT count(*), sum(hash(o)) FROM new_t o").fetchone()
    result["same_as_new"] = tuple(rows[0]) == tuple(expect)

    print(json.dumps(result, ensure_ascii=False))
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write(f"### {table}\n\n| 項目 | 値 |\n| --- | --- |\n")
            for k, v in result.items():
                f.write(f"| {k} | {v} |\n")


if __name__ == "__main__":
    main()
