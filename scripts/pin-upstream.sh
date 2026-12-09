#!/usr/bin/env bash
# profiles.yml が読む上流のデータセットごとに、いま main が指すバージョンのメタデータの URL を
# UPSTREAM_<エイリアス> として export する文を出す。ビルドの前に eval "$(scripts/pin-upstream.sh)" で使う。
# バージョンのメタデータは後から変わらないので、ビルドの途中で上流が新しいバージョンを出しても同じメタデータを読み続ける
set -euo pipefail

for name in address_br e_stat nlftp japan_address_code codh geospatial estimated_parcels municipal_chiban municipal_chibanzu municipal_residential_address; do
    url="$(uv run fdl url "https://data.queria.io/datasets/queria/$name/")"
    echo "export UPSTREAM_$(echo "$name" | tr '[:lower:]' '[:upper:]')=$url"
done
