import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { local } from "static-db-builder/host/local";
import { parquet } from "static-db-builder/source/parquet";

export default defineConfig({
  source: parquet({
    entries: ".cache/entries.parquet",
    premises: ".cache/premises-index.parquet",
    streets: ".cache/streets.parquet",
    registers: ".cache/registers.parquet",
    planning: ".cache/planning.parquet",
    homes: ".cache/homes.parquet",
    ranges: ".cache/ranges.parquet",
    components: ".cache/components.parquet",
    estates: ".cache/estates.parquet",
  }),
  indexes: {
    entries: { lookup: exact("k") },
    premises: { lookup: exact("k") },
    streets: { lookup: exact("k") },
    registers: { lookup: exact("k") },
    planning: { lookup: exact("k") },
    homes: { lookup: exact("k") },
    ranges: { lookup: exact("k") },
    components: { lookup: exact("k") },
    estates: { lookup: exact("k") },
  },
  host: { ...local("./public/data"), range: true, maxFile: 1073741824 },
  limits: { buildMemoryBytes: 1800000000, maxReadBytes: 262144 },
});
