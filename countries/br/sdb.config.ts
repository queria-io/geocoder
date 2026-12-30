import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
export default defineConfig({
  source: parquet({
    entries:
      process.env.WITHOUT_ROADS === "1" ? ".cache/postal-only.parquet" : ".cache/entries.parquet",
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local(process.env.WITHOUT_ROADS === "1" ? ".cache/postal-only/data" : "./public/data"),
    range: true,
    maxFile: 1073741824,
  },
  limits: { buildMemoryBytes: 1000000000, maxReadBytes: 262144 },
});
