import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";

const aliases = process.env.AU_ALIAS_BUILD === "1";
export default defineConfig({
  output: aliases ? "./src/aliases.generated.ts" : "./src/sdb.generated.ts",
  source: parquet({entries: aliases ? ".cache/aliases.parquet" : ".cache/entries.parquet"}),
  indexes: {entries: {lookup: exact("k")}},
  host: {...local(aliases ? "./public/sdb/aliases" : "./public/sdb/data"), maxFile: 4294967296, range: true},
  limits: {buildMemoryBytes: 5000000000, maxReadBytes: aliases ? 262144 : 12288},
});
