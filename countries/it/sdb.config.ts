import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
const omission = process.env.OMISSION === "1";
export default defineConfig({
  source: parquet({
    entries: omission ? ".cache/omit.parquet" : ".cache/entries.parquet",
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local(omission ? ".cache/without/data" : ".cache/index/data"),
    range: true,
    maxFile: 1073741824,
  },
  limits: { buildMemoryBytes: 3000000000, maxReadBytes: 65536 },
});
