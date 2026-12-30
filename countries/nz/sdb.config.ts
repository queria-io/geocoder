import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { local } from "static-db-builder/host/local";
import { parquet } from "static-db-builder/source/parquet";
export default defineConfig({
  output: "./src/sdb.generated.ts",
  source: parquet({ entries: ".cache/entries.parquet" }),
  indexes: { entries: { lookup: exact("k") } },
  host: { ...local("./public/sdb"), maxFile: 4294967296, range: true },
  limits: { buildMemoryBytes: 4000000000, maxReadBytes: 262144 },
});
