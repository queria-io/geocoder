import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { r2 } from "static-db-builder/host/r2";

import { geocoderDataset, indexSource } from "./scripts/index-source.ts";
import { INDEX_PREFIX } from "./src/data/index-prefix.ts";

// 住所の照合で行を絞って読む表の索引。同じキーの行を続けて並べた 1 つのファイルから、Range で引く。
// 1 つのキーの行は数行から数万行まで差が大きいので、キーのハッシュでファイルを分けない
export default defineConfig({
  source: indexSource(
    geocoderDataset(process.env.SDB_FDL_FOLDER ?? "mirror", process.env.SDB_FDL_VERSION),
  ),
  indexes: {
    parcels_0: { byTown: exact("street_address_code") },
    parcels_1: { byTown: exact("street_address_code") },
    parcels_2: { byTown: exact("street_address_code") },
    parcels_3: { byTown: exact("street_address_code") },
    residential_addresses: { byTown: exact("street_address_code") },
    index_number: { byArea: exact("area_id") },
    index_residence_exact: { byArea: exact("area_id") },
    towns: { byCity: exact("local_government_code"), byTown: exact("street_address_code") },
    index_area: { byCity: exact("local_government_code") },
    index_town_name: { byKey: exact("name_key") },
  },
  host: r2({
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? "",
    bucket: process.env.R2_INDEX_BUCKET ?? "geocoder-index-stg",
    prefix: INDEX_PREFIX,
  }),
});
