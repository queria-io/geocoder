import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
const direct = process.env.RYHTI_DIRECT === "1";
const entries = parquet({
  entries: direct
    ? ".cache/ryhti-direct/entries.parquet"
    : ".cache/entries.parquet",
});
export default defineConfig({
  source: {
    async snapshot(options) {
      const source = await entries.snapshot(options);
      return direct
        ? { ...source, version: "ryhti-2026-12-30-" + source.version }
        : source;
    },
  },
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local(direct ? "./public/ryhti-direct/data" : "./public/sdb/data"),
    maxFile: 1073741824,
    range: true,
  },
  limits: { buildMemoryBytes: 2000000000, maxReadBytes: 262144 },
});
