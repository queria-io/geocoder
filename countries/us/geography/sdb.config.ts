import { defineConfig } from "static-db-builder/config";
import { parquet } from "static-db-builder/source/parquet";
import { covers, prefix } from "static-db-builder/engine/parquet";
import { local } from "static-db-builder/host/local";
export default defineConfig({
  source: parquet({ areas: "../.cache/boundaries.parquet", names: "../.cache/names.parquet" }),
  indexes: { areas: { at: covers("geometry", { level: 11 }) }, names: { suggest: prefix("name") } },
  host: { ...local("../public/sdb/geo/data"), maxFiles: 1000000, maxFile: 1073741824, range: true },
  limits: { maxReadBytes: 524288, buildMemoryBytes: 3_000_000_000 },
});
