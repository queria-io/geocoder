import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chunks } from "../../../worker/bench/csv";
import { direct } from "./direct";
import tile from "../munich.json";

const directory = process.argv[2] === "directory";
const data: string[][] = JSON.parse(
  readFileSync(
    directory ? ".cache/munich-directory.json" : ".cache/munich.json",
    "utf8",
  ),
);
for (const city of directory ? ["München"] : ["München", "10115 München"]) {
  let hits = 0,
    correct = 0,
    ambiguous = 0;
  for (const batch of chunks<string[]>(data, 25)) {
    const addresses = batch.map(([s, n]) => s + " " + n + ", " + city);
    const res = await direct("http://local/v1/forward/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ addresses, include: "codes" }),
    });
    assert.ok(res.ok);
    const { results } = await res.json();
    assert.equal(results.length, batch.length);
    batch.forEach(([, , id], i) => {
      const h = results[i].results[0];
      if (!h) return;
      hits++;
      correct += Number(h.source_id === "BY:" + id);
      ambiguous += Number(results[i].ambiguous);
      assert.equal(h.source.dataset, "BY-LOD2");
      assert.equal(h.source.version, tile.sha256);
      assert.equal(h.codes.state, "BY");
      assert.equal(h.codes.postal_code, null);
      assert.equal(h.coordinates_level, "building");
    });
  }
  console.log({ city, total: data.length, hits, correct, ambiguous });
}
