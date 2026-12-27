import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { r2 } from "static-db-builder/host/r2";
import { fdl } from "static-db-builder/source/fdl";

import { indexSource } from "./scripts/index-source.ts";

// 住所の照合で行を絞って読む表の索引。同じキーの行を続けて並べた 1 つのファイルから、Range で引く。
// 1 つのキーの行は数行から数万行まで差が大きいので、キーのハッシュでファイルを分けない
export default defineConfig({
  source: indexSource(
    fdl(process.env.SDB_FDL_URL ?? "https://data.queria.io/datasets/queria/geocoder/", {
      version: process.env.SDB_FDL_VERSION,
      schema: "address",
    }),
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
  }),
});
