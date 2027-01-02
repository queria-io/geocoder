import { createClient } from "static-db-builder/client";
import { search } from "../src/roads.generated";
import { readFileSync, openSync, closeSync, readSync, writeFileSync } from "node:fs";
const db = await createClient(search, {
  files: async (path) => new Uint8Array(readFileSync("public/" + path)).buffer,
  range: async (path, offset, length) => {
    const f = openSync("public/" + path, "r"),
      b = new Uint8Array(length);
    try {
      if (readSync(f, b, 0, length, offset) !== length) throw Error("Short read");
    } finally {
      closeSync(f);
    }
    return b.buffer;
  },
});
const output = [];
for (const row of JSON.parse(readFileSync(process.argv[2], "utf8"))) {
  const road = row.address
    .split(",")[0]
    .replace(/^\S+\s+/, "")
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const hits = await db.entries.lookup(road);
  output.push(
    hits.map((hit) => {
      const [source_id, latitude, longitude] = JSON.parse(hit.v);
      return {
        source_id,
        latitude,
        longitude,
        match_level: "street",
        coordinates_level: "road_midpoint",
      };
    }),
  );
}
writeFileSync(process.argv[3], JSON.stringify(output));
