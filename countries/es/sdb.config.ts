import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
const regions =
  process.env.REGIONS?.split(",") ??
  Array.from({ length: 53 }, (_, i) => String(i + 1).padStart(2, "0"));
export default defineConfig({
  source: parquet({
    entries: regions.map((r) => ".cache/entries/" + r + ".parquet"),
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local(".cache/" + (process.env.REGIONS ? "pilot" : "index") + "/data"),
    range: true,
    maxFile: 1073741824,
  },
  limits: { buildMemoryBytes: 5000000000, maxReadBytes: 65536 },
});
