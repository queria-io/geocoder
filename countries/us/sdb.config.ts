import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
const maxReadBytes = Number(process.env.US_SDB_MAX_READ_BYTES ?? 262144);
if (!Number.isSafeInteger(maxReadBytes) || maxReadBytes <= 0)
  throw Error("US_SDB_MAX_READ_BYTES must be a positive integer");
export default defineConfig({
  source: parquet({
    entries:
      process.env.BUILD_BANDS === "1" ? ".cache/bands.parquet" : process.env.REGION === "GX"
        ? ".cache/grid.parquet"
        : process.env.REGION === "LX"
          ? ".cache/lexicon.parquet"
          : ".cache/entries.parquet",
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local(
      (process.env.RURAL_COUNTIES
        ? "./public/rural/"
        : process.env.HOLDOUT ? "./public/withheld/" : "./public/sdb/") +
        (process.env.OUTPUT_REGION ?? process.env.REGION ?? "US") +
        "/data",
    ),
    maxFile: 1073741824,
    range: true,
  },
  limits: { buildMemoryBytes: Number(process.env.US_SDB_BUILD_MEMORY_BYTES ?? 2_000_000_000), maxReadBytes },
});
