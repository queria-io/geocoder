import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chunks } from "../../../worker/bench/csv";
import { direct } from "./direct";
const mode = process.argv[2];
const data: string[][] = JSON.parse(readFileSync(".cache/scope.json", "utf8"));
const totals: Record<string, number[]> = {};
const ids: string[] = [];
for (const state of new Set(data.map((r) => r[1]))) {
  for (const batch of chunks<string[]>(
    data.filter((r) => r[1] === state),
    25,
  )) {
    const addresses = batch.map(
      ([, , , city, s, n]) => s + " " + n + ", " + city,
    );
    const res = await direct("http://local/v1/forward/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        addresses,
        include: "codes",
        limit: 20,
        fallback: "spelling",
        ...(mode === "scoped" ? { state } : {}),
      }),
    });
    assert.equal(res.status, 200);
    const { results } = await res.json();
    assert.equal(results.length, batch.length);
    batch.forEach(([group, st, oid], i) => {
      const r = results[i],
        h = r.results[0],
        id = st + ":" + oid;
      ids.push(h?.source_id ?? null);
      const a = (totals[group] ??= [0, 0, 0, 0, 0, 0, 0]);
      a[0]++;
      a[1] += Number(!!h);
      a[2] += Number(h?.source_id === id);
      a[3] += Number(!!h && h.codes.state !== st);
      a[4] += Number(r.ambiguous);
      a[5] += Number(!!r.state_ambiguous);
      a[6] += Number(r.results.some((x: any) => x.source_id === id));
      if (mode === "scoped")
        assert.ok(r.results.every((x: any) => x.codes.state === st));
    });
  }
}
if (mode === "current")
  assert.deepEqual(
    ids,
    JSON.parse(readFileSync(".cache/scope-before.ids", "utf8")),
  );
writeFileSync(".cache/scope-" + mode + ".ids", JSON.stringify(ids));
console.log(mode, totals);
