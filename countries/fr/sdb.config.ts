import { defineConfig } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { parquet } from "static-db-builder/source/parquet";
import { local } from "static-db-builder/host/local";
const withheld = process.env.WITHHELD === "1";
const places = process.env.LOCALITIES === "1";
const aux = process.env.AUXILIARY === "1";
export default defineConfig({
  source: parquet({
    entries: places
      ? ".cache/places.parquet"
      : withheld
        ? ".cache/withheld.parquet"
        : aux
          ? ".cache/aux.parquet"
          : ".cache/entries.parquet",
  }),
  indexes: { entries: { lookup: exact("k") } },
  host: {
    ...local(
      places
        ? ".cache/index/places/data"
        : withheld
          ? ".cache/without/data"
          : aux
            ? ".cache/index/aux/data"
            : ".cache/index/data",
    ),
    range: true,
    maxFile: 1073741824,
  },
  limits: {
    buildMemoryBytes: aux ? 6_000_000_000 : 2_000_000_000,
    maxReadBytes: places ? 4096 : aux ? 524288 : 8192,
  },
});
