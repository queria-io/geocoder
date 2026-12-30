import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chunks } from "../../../worker/bench/csv";
import { direct } from "./direct";
import tile from "../munich.json";

const negative = process.argv[2] === "negative";
const directory = negative || process.argv[2] === "directory";
let data: string[][] = JSON.parse(
  readFileSync(
    negative
      ? ".cache/munich-negative.json"
      : directory
        ? ".cache/munich-directory.json"
        : ".cache/munich.json",
    "utf8",
  ),
);
if (process.argv[3] === "shared")
  data = data.filter(([, , id]) => id.includes(":multi:"));
for (const city of directory ? ["München"] : ["München", "10115 München"]) {
  const subgroups: Record<string, number[]> = {};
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
      const group = negative
        ? id
        : (id.startsWith("LOD2-E:") ? "east" : "west") +
          (id.includes(":multi:") ? "Shared" : "Single");
      const stat = (subgroups[group] ??= [0, 0, 0]);
      stat[0]++;
      if (negative)
        assert.ok(!h, "Unexpected hit for an absent street/number combination");
      if (!h) return;
      stat[1]++;
      stat[2] += Number(h.source_id === "BY:" + id);
      hits++;
      correct += Number(h.source_id === "BY:" + id);
      ambiguous += Number(results[i].ambiguous);
      assert.equal(h.source.dataset, "BY-LOD2");
      const release = id.startsWith("LOD2-E:") ? tile.east : tile;
      assert.equal(h.source.version, release.sha256);
      assert.ok(h.source.attribution.includes(release.url));
      assert.equal(!!h.shared_building, id.includes(":multi:"));
      assert.equal(h.codes.state, "BY");
      assert.equal(h.codes.postal_code, null);
      assert.equal(h.coordinates_level, "building");
    });
  }
  console.log({
    city,
    total: data.length,
    hits,
    correct,
    ambiguous,
    subgroups,
  });
}
