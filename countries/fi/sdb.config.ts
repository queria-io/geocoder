import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
const cities = process.env.FI_DIRECTORIES === "1";
const named = cities && process.env.FI_NAMED === "1";
const direct = process.env.RYHTI_DIRECT === "1";
const entries = parquet({
  entries: named
    ? ".cache/directories/supplement.parquet"
    : cities
      ? ".cache/directories/entries.parquet"
      : direct
        ? ".cache/ryhti-direct/entries.parquet"
        : ".cache/entries.parquet",
});
export default defineConfig({
  source: {
    async snapshot(options) {
      const source = await entries.snapshot(options);
      if (cities)
        return {
          ...source,
          version:
            (named ? "supplement" : "directories") +
            "-2026-12-30-" +
            source.version,
        };
      return direct
        ? { ...source, version: "ryhti-2026-12-30-" + source.version }
        : source;
    },
  },
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local(
      named
        ? "./public/supplement/data"
        : cities
          ? "./public/directories/data"
          : direct
            ? "./public/ryhti-direct/data"
            : "./public/sdb/data",
    ),
    maxFile: 1073741824,
    range: true,
  },
  limits: { buildMemoryBytes: 2000000000, maxReadBytes: 262144 },
});
