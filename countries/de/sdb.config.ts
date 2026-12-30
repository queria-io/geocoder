import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
const panel = process.env.PANEL ?? "full";
export default defineConfig({
  source: parquet({
    entries:
      panel === "munich" || panel === "admin"
        ? `.cache/${panel}-entries.parquet`
        : ".cache/entries.parquet",
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local("./public/" + panel + "/data"),
    range: true,
    maxFile: 1073741824,
  },
  limits: { buildMemoryBytes: 5000000000, maxReadBytes: 65536 },
});
