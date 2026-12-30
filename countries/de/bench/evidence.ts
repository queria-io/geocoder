import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chunks } from "../../../worker/bench/csv";
import { direct } from "./direct";

const mode = process.argv[2];
const data: string[][] = ["evidence", "registry-street"].flatMap((f) =>
  JSON.parse(readFileSync(".cache/" + f + ".json", "utf8")),
);
const negative = mode === "negative";
if (negative) {
  const controls = data.filter(([g]) => g !== "tie" && g !== "registry");
  data.length = 0;
  for (const [, id, c, , street, n] of controls)
    for (const code of ["", "00000"])
      data.push([code ? "invalid" : "missing", id, c, code, street, n]);
}
const totals: Record<string, number[]> = {};
const ids: (string | null)[] = [];
for (const batch of chunks<string[]>(data, 25)) {
  const addresses = batch.map(
    ([, , city, z, s, n]) => s + " " + n + ", " + (z ? z + " " : "") + city,
  );
  const res = await direct("http://local/v1/forward/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      addresses,
      include: "codes",
      limit: 5,
      ...(mode === "expanded" || negative ? { fallback: "spelling" } : {}),
    }),
  });
  assert.equal(res.status, 200);
  const { results } = await res.json();
  assert.equal(results.length, batch.length);
  batch.forEach(([group, id], i) => {
    const r = results[i],
      h = r.results[0];
    if (negative) assert.ok(!h?.street_variant);
    if (h?.street_variant) {
      assert.equal(h.match_level, "house_number");
      assert.equal(r.ambiguous, false);
      if (!h.codes.postal_code) assert.ok(h.postal_evidence?.source_id);
    }
    ids.push(h?.source_id ?? null);
    const stat = (totals[group] ??= [0, 0, 0, 0, 0, 0, 0]);
    stat[0]++;
    if (!h) return;
    stat[1]++;
    stat[2] += Number(h.source_id === id);
    stat[3] += Number(r.ambiguous);
    stat[4] += Number(h.codes.state !== id.slice(0, 2));
    stat[5] += Number(!!h.street_variant);
    stat[6] += Number(!!h.codes.postal_code);
  });
}
if (!negative && mode !== "before") {
  const before = JSON.parse(readFileSync(".cache/evidence-before.ids", "utf8"));
  assert.equal(ids.length, before.length);
  let gains = 0,
    losses = 0,
    changes = 0;
  ids.forEach((id, i) => {
    if (before[i] === id) return;
    if (mode === "strict") throw Error("strict mode changed");
    if (data[i][0] === "tie") {
      gains += Number(id === data[i][1]);
      losses += Number(before[i] === data[i][1]);
      changes++;
    } else assert.equal(before[i], null);
  });
  console.log({ changes, gains, losses });
}
writeFileSync(".cache/evidence-" + mode + ".ids", JSON.stringify(ids));
console.log(totals);
