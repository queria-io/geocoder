import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { direct } from "./direct";
const tag = process.argv[2];
const data = JSON.parse(readFileSync(".cache/mv-cases.json", "utf8"));
const stats: Record<string, number[]> = {};
const ids: (string | null)[] = [];
for (const batch of chunks<string[]>(data, 25)) {
  const addresses = batch.map(
    ([, , , , c, z, s, n]) => s + " " + n + ", " + (z ? z + " " : "") + c,
  );
  const res = await direct("http://local/v1/forward/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ addresses, include: "codes", limit: 20 }),
  });
  assert.equal(res.status, 200);
  const { results } = await res.json();
  assert.equal(results.length, batch.length);
  batch.forEach(([group, id, ags, gmk], i) => {
    const r = results[i],
      h = r.results[0];
    ids.push(h?.source_id ?? null);
    const a = (stats[group] ??= [0, 0, 0, 0, 0, 0, 0, 0]);
    a[0]++;
    if (!h) return;
    a[1]++;
    a[2] += Number(id === h.source_id);
    a[3] += Number(h.codes.state !== "MV");
    a[4] += Number(r.ambiguous);
    a[5] += Number(!!h.municipality);
    a[6] += Number(r.results.some((x: any) => x.source_id === id));
    a[7] += Number(!!h.codes.ags);
    if (tag !== "before" && h.source_id === id) {
      assert.equal(h.codes.ags, ags);
      assert.equal(h.codes.gmk, gmk);
      assert.ok(h.source.boundary_version);
    }
  });
}
if (tag !== "before") {
  const before = JSON.parse(readFileSync(".cache/mv-before.ids", "utf8"));
  assert.equal(ids.length, before.length);
  for (const group of Object.keys(stats)) {
    const transitions = [0, 0, 0];
    ids.forEach((id, i) => {
      if (data[i][0] !== group || id === before[i]) return;
      transitions[before[i] ? (id ? 2 : 1) : 0]++;
    });
    console.log(group, "added/lost/replaced", transitions);
  }
}
writeFileSync(".cache/mv-" + tag + ".ids", JSON.stringify(ids));
console.log(JSON.stringify(stats));
