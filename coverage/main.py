"""ジオコーダーの地番の照合範囲の表を作る。

元は Queria の公開データセット（geocoder・geospatial・japan_address_code）で、取得はしない。dbt を回すだけ。
"""

import os
import subprocess

from dbt.cli.main import dbtRunner

UPSTREAMS = ("geocoder", "geospatial", "japan_address_code")


def pin_upstreams():
    """上流のデータセットごとに、いま main が指すバージョンのメタデータを UPSTREAM_<エイリアス> に入れる。

    main のメタデータは新しいバージョンが出ると同じ URL のまま中身が入れ替わる。バージョンのメタデータは
    後から変わらないので、ビルドの途中で上流が新しいバージョンを出しても同じメタデータを読み続ける
    """
    for name in UPSTREAMS:
        url = subprocess.run(
            ["fdl", "url", f"https://data.queria.io/datasets/queria/{name}/"],
            check=True, capture_output=True, text=True,
        ).stdout.strip()
        os.environ[f"UPSTREAM_{name.upper()}"] = url


def main():
    pin_upstreams()
    dbt = dbtRunner()
    for args in (["run"], ["docs", "generate"]):
        if not dbt.invoke(args).success:
            raise SystemExit(f"dbt {args[0]} failed")


if __name__ == "__main__":
    main()
