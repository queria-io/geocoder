import { readFileSync } from "node:fs";
import { direct } from "./direct";
import { chunks } from "../../../worker/bench/csv";
import assert from "node:assert/strict";
const data = JSON.parse(readFileSync(".cache/doubled.json", "utf8"));
const counts: Record<string, number[]> = {};
for (const form of ["city", "variant", "wrongCode"]) {
  for (const batch of chunks<any>(data, 25)) {
    const addresses = batch.map(
      (r) =>
        r.street +
        " " +
        r.number +
        ", " +
        (form === "wrongCode" ? "10115" : r.plz) +
        " " +
        (form === "city" ? r.city : r.variant),
    );
    const res = await direct("http://local/v1/forward/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        addresses,
        fallback: "locality",
        include: "codes",
      }),
    });
    assert.ok(res.ok);
    const { results } = await res.json();
    assert.equal(results.length, batch.length);
    batch.forEach((r, i) => {
      const h = results[i].results[0];
      const a = (counts[form + (r.collision ? "Collision" : "Free")] ??= [
        0, 0, 0, 0, 0,
      ]);
      a[0]++;
      if (!h) return;
      a[1]++;
      a[2] += Number(h.source_id === r.state + ":" + r.oid);
      a[3] += Number(h.locality_variant === "spelling");
      a[4] += Number(h.codes.state !== r.state);
    });
  }
}
console.log(JSON.stringify(counts, null, 2));
