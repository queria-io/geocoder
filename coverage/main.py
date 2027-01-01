"""ジオコーダーの地番の照合範囲の表を作る。

元は Queria の公開データセット（geocoder・geospatial・japan_address_code）で、取得はしない。dbt を回すだけ。
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from shared.scripts.project_catalog import catalogs

from dbt.cli.main import dbtRunner

UPSTREAMS = ("geocoder", "geospatial", "japan_address_code")


def pin_upstreams():
    """公開中の各データセットのカタログをビルド中は固定する。"""
    for name in UPSTREAMS:
        url, _ = next(catalogs(name))
        os.environ[f"UPSTREAM_{name.upper()}"] = url


def main():
    pin_upstreams()
    dbt = dbtRunner()
    for args in (["run"], ["docs", "generate"]):
        if not dbt.invoke(args).success:
            raise SystemExit(f"dbt {args[0]} failed")


if __name__ == "__main__":
    main()
