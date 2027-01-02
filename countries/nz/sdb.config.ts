import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { local } from "static-db-builder/host/local";
import { parquet } from "static-db-builder/source/parquet";
const name = process.env.ROADS === "1" ? "roads" : process.env.PLACES === "1" ? "places" : "sdb";
export default defineConfig({
  output: `./src/${name}.generated.ts`,
  source: parquet({
    entries:
      name === "roads"
        ? ".cache/roads.parquet"
        : name === "sdb"
          ? ".cache/entries.parquet"
          : ".cache/places.parquet",
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: { ...local(`./public/${name}`), maxFile: 4294967296, range: true },
  limits: { buildMemoryBytes: 4000000000, maxReadBytes: name === "roads" ? 262144 : 16384 },
});
