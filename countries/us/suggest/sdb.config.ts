import { defineConfig } from "static-db-builder/config";
import { parquet } from "static-db-builder/source/parquet";
import { prefix } from "static-db-builder/engine/parquet";
import { local } from "static-db-builder/host/local";
export default defineConfig({
  source: parquet({ streets: "../.cache/suggest.parquet" }),
  indexes: { streets: { names: prefix("name"), byState: prefix("state_name") } },
  host: {
    ...local("../public/sdb/suggest/data"),
    range: true,
    maxFiles: 1000000,
    maxFile: 1073741824,
  },
  limits: { buildMemoryBytes: 3000000000, maxReadBytes: 524288 },
});
