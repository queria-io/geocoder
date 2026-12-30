import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
export default defineConfig({
  source: parquet({
    entries:
      process.env.PANEL === "munich"
        ? ".cache/munich-entries.parquet"
        : ".cache/entries.parquet",
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local("./public/" + (process.env.PANEL ?? "full") + "/data"),
    range: true,
    maxFile: 1073741824,
  },
  limits: { buildMemoryBytes: 5000000000, maxReadBytes: 65536 },
});
