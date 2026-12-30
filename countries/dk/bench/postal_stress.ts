// Deliberately violate the scope contract to measure the cost of a wrong hint.
import { readFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import { forward } from "../src/index";
import { localBucket } from "./local_bucket";
import { score, type Label } from "./score";
const bucket = localBucket("public/sdb");
const labels: Label[] = JSON.parse(readFileSync(".cache/geofa-test-paired.json", "utf8"));
const bare = labels.filter((r) => r.pattern === "bare");
const gap = process.env.GAP_TEST === "1";
for (const size of gap ? [2, 5, 24] : [2, 5, 25]) {
  const rows: Label[] = [],
    baseline: Parameters<typeof score>[1] = [],
    scoped: Parameters<typeof score>[1] = [];
  let inferred = 0,
    wrongPostal = 0,
    nearLost = 0,
    nearGained = 0;
  for (const batch of chunks(bare, size)) {
    if (new Set(batch.map((r) => r.postal_code)).size < 2) continue;
    const queries = batch.map((r) => r.address);
    const a = await forward(bucket, queries, true);
    if (gap) queries.push("Ikkeeksisterendeprøvestræde 987");
    const b = await forward(bucket, queries, true, 5, { scope: "single_postal_code" });
    if (gap) {
      const last = b.pop();
      if (
        !last ||
        !("postal_code_inferred" in last) ||
        last.postal_code_inferred ||
        last.results.length
      )
        throw Error("Unexpected evidence on missing row");
    }
    batch.forEach((r, i) => {
      const hit = b[i];
      if (!("postal_code_inferred" in hit && hit.postal_code_inferred)) return;
      if (hit.results[0]?.codes?.postal_code !== r.postal_code) wrongPostal++;
      const near = (v: typeof hit) =>
        distanceM(r.latitude, r.longitude, v.results[0].latitude, v.results[0].longitude) <= 100;
      if (near(a[i]) && !near(hit)) nearLost++;
      if (!near(a[i]) && near(hit)) nearGained++;
    });
    rows.push(...batch);
    baseline.push(...a.map((x) => x.results));
    scoped.push(...b.map((x) => x.results));
    inferred += b.filter((x) => "postal_code_inferred" in x && x.postal_code_inferred).length;
  }
  console.log(
    JSON.stringify({
      size,
      gap,
      inferred,
      wrongPostal,
      nearLost,
      nearGained,
      baseline: score(rows, baseline).all,
      scoped: score(rows, scoped).all,
    }),
  );
}
