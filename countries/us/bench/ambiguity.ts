/** Audit all rows without printing or retaining individual predictions. */
import { readFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
const [input, previous] = process.argv.slice(2);
type Entry = { id: string; address: string; lat: number; lng: number };
const sample: Entry[] = JSON.parse(readFileSync(input, "utf8"));
const old = JSON.parse(readFileSync(previous, "utf8"));
const counts = {
  total: sample.length,
  missing: 0,
  ambiguous: 0,
  farAmbiguous: 0,
  nearAmbiguous: 0,
  farUnique: 0,
  nearUnique: 0,
  recoverableFar: 0,
};
let i = 0;
for (const rows of chunks(sample, 25)) {
  const response = await fetch(`http://127.0.0.1:${process.env.PORT ?? 8799}/v1/forward/batch`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ addresses: rows.map((x) => x.address), limit: 20 }),
  });
  if (!response.ok) throw Error(String(response.status));
  const body = await response.json();
  if (body.results.length !== rows.length) throw Error("Invalid response size");
  for (const [idx, row] of rows.entries()) {
    const result = body.results[idx],
      prior = old[i++];
    const errors = result.results.map((r: { latitude: number; longitude: number }) =>
      distanceM(row.lat, row.lng, r.latitude, r.longitude),
    );
    if (prior.id !== row.id || prior.error !== (errors[0] ?? null))
      throw Error("Top prediction changed");
    if (!errors.length) {
      counts.missing++;
      continue;
    }
    if (result.ambiguous) {
      counts.ambiguous++;
      if (errors[0] <= 100) counts.nearAmbiguous++;
      if (errors[0] > 1000) {
        counts.farAmbiguous++;
        if (Math.min(...errors) <= 100) counts.recoverableFar++;
      }
    } else {
      if (errors[0] <= 100) counts.nearUnique++;
      if (errors[0] > 1000) counts.farUnique++;
    }
  }
}
console.log(counts);
