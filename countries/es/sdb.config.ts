import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
const ine = process.env.INE === "1";
const locality = process.env.LOCALITY === "1";
const rev = process.env.REVERSE === "1";
const regions: string[] =
  process.env.REGIONS?.split(",") ??
  Array.from({ length: 53 }, (_, i) => String(i + 1).padStart(2, "0"));
export default defineConfig({
  output: ine
    ? "./src/ine.generated.ts"
    : rev
      ? "./src/reverse.generated.ts"
      : locality
        ? "./src/locality.generated.ts"
        : "./src/sdb.generated.ts",
  source: parquet({
    entries: ine
      ? [".cache/ine/entries.parquet"]
      : locality
        ? regions.flatMap((r) => [
            ".cache/locality/" + r + ".parquet",
            ".cache/support/" + r + ".parquet",
          ])
        : regions.map(
            (r) => (rev ? ".cache/grid/" : ".cache/entries/") + r + ".parquet",
          ),
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local(
      ine
        ? ".cache/index/ine/data"
        : ".cache/" +
            (process.env.REGIONS ? "pilot" : "index") +
            (rev ? "/reverse/data" : locality ? "/locality/data" : "/data"),
    ),
    range: true,
    maxFile: 1073741824,
  },
  limits: { buildMemoryBytes: 5000000000, maxReadBytes: rev ? 65536 : 12288 },
});
