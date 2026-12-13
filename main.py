"""ジオコーダー用の住所・地域コードの表を作る。

元は Queria の公開データセット（address_br・e_stat）で、取得はしない。dbt を回すだけ。

FDL_SELECT にモデルの名前があれば、そのモデルだけを作る（dataset-shared の changed_models.py が
main への push で選ぶ。README「変えた表だけ作り直す」）。空ならすべてを作る。
docs generate はすべてのモデルをコンパイルするので、tabledoc はどのモデルの SQL も manifest から読む。
"""

import os

from dbt.cli.main import dbtRunner


def main():
    dbt = dbtRunner()
    select = os.environ.get("FDL_SELECT", "").split()
    run = ["run", *(["--select", *select] if select else [])]
    for args in (["deps"], run, ["docs", "generate"]):
        if not dbt.invoke(args).success:
            raise SystemExit(f"dbt {args[0]} failed")


if __name__ == "__main__":
    main()
