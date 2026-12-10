#!/usr/bin/env bash
# profiles.yml が読む上流のデータセットごとに、いま main が指すバージョンのメタデータの URL を
# UPSTREAM_<エイリアス> として export する文を出す。ビルドの前に eval "$(scripts/pin-upstream.sh)" で使う。
# バージョンのメタデータは後から変わらないので、ビルドの途中で上流が新しいバージョンを出しても同じメタデータを読み続ける
set -euo pipefail

# 公開名の移行期間は、現在のモデルが参照する旧名を持つ最後の公開版を使う。
# ビルドと精度確認の両方で同じ版を読み、上流名の移行が入るときに固定を外す。
legacy_version() {
    case "$1" in
        address_br) echo 01a24f81-15e1-7264-9f5e-146641f6fb4c ;;
        codh) echo 01a22b8a-a679-7a4c-8f05-1800f61eac5a ;;
        e_stat) echo 01a25ac6-7396-7825-9118-6bb03693f15e ;;
        estimated_parcels) echo 01a25885-63cd-77ad-86a9-b8ea953e6ac0 ;;
        nlftp) echo 01a25765-7272-7e46-8921-040a0a1f98c2 ;;
    esac
}

for name in address_br e_stat nlftp japan_address_code codh geospatial estimated_parcels municipal_chiban municipal_chibanzu municipal_residential_address; do
    remote="https://data.queria.io/datasets/queria/$name/"
    version="$(legacy_version "$name")"
    if [ -n "$version" ]; then
        url="${remote}versions/$version/metadata.db"
    else
        url="$(uv run fdl url "$remote")"
    fi
    echo "export UPSTREAM_$(echo "$name" | tr '[:lower:]' '[:upper:]')=$url"
done
