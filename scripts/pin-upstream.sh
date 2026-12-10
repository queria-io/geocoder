#!/usr/bin/env bash
# 公開名の移行期間は、従来のモデルで照合した上流バージョンを検証とApplyの両方で使う。
# 上流名の移行が完了したら、ビルド開始時に main の固定版を解決する方式へ戻す。
set -euo pipefail

while read -r name version; do
    alias="$(printf '%s' "$name" | tr '[:lower:]' '[:upper:]')"
    printf 'export UPSTREAM_%s=https://data.queria.io/datasets/queria/%s/versions/%s/metadata.db\n' "$alias" "$name" "$version"
done <<'VERSIONS'
address_br 01a24f81-15e1-7264-9f5e-146641f6fb4c
e_stat 01a25ac6-7396-7825-9118-6bb03693f15e
nlftp 01a25765-7272-7e46-8921-040a0a1f98c2
japan_address_code 01a239ba-27ed-78b7-abec-a47ea6a97da6
codh 01a22b8a-a679-7a4c-8f05-1800f61eac5a
geospatial 01a234b7-0ff1-7004-b6fc-f6178a1622dc
estimated_parcels 01a25885-63cd-77ad-86a9-b8ea953e6ac0
municipal_chiban 01a25844-6d91-77c3-abef-390b0a0cca16
municipal_chibanzu 01a25769-2357-72d2-afca-3ffeda2688e0
municipal_residential_address 01a25857-e9aa-769b-92fd-6b3e7babe9ec
VERSIONS
