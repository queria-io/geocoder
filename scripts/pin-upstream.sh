#!/usr/bin/env bash
# 公開名の移行期間は、照合した上流バージョンを検証とApplyの両方で使う。
# 上流名の移行が完了したら、ビルド開始時に main の固定版を解決する方式へ戻す。
set -euo pipefail

while read -r name version; do
    alias="$(printf '%s' "$name" | tr '[:lower:]' '[:upper:]')"
    printf 'export UPSTREAM_%s=https://data.queria.io/datasets/queria/%s/versions/%s/metadata.db\n' "$alias" "$name" "$version"
done <<'VERSIONS'
address_br 01a25aed-0564-7f4c-9fb2-c18ed32de2f1
e_stat 01a25f48-1e35-728d-8baf-896820a420af
nlftp 01a25d54-262e-7801-93ec-6852f1985b82
japan_address_code 01a25fbf-a276-7b99-bff9-c730694e7a44
codh 01a25de8-7550-729a-9950-2392d3c68ac2
geospatial 01a25de3-0862-7532-810b-02fc315ff496
estimated_parcels 01a25ac9-27c4-7128-a0b5-72b314710924
municipal_chiban 01a25fa4-ccc2-784f-999e-59b9fb582478
municipal_chibanzu 01a25769-2357-72d2-afca-3ffeda2688e0
municipal_residential_address 01a25857-e9aa-769b-92fd-6b3e7babe9ec
VERSIONS
