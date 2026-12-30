// Compare homogeneous requests. The caller supplies the housing type, never coordinates.
import { readFileSync, writeFileSync } from "node:fs";
import { forward } from "../src/index";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import { localBucket } from "./local_bucket";
import { type Label, score } from "./score";
const bucket = localBucket("public/sdb");
type Hits = Parameters<typeof score>[1][number];
function band(r: Label, h: Hits) {
  const top = h[0];
  if (!top) return "miss";
  const m = distanceM(r.latitude, r.longitude, top.latitude, top.longitude);
  return m <= 100 ? "near" : m > 1000 ? "far" : "middle";
}
for (const panel of process.argv.slice(2)) {
  const data: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  const labels: Label[] = [],
    prior: Hits[] = [],
    hinted: Hits[] = [],
    incorrect: Hits[] = [];
  const changes: Record<string, number> = {};
  for (const housing of ["single_family", "multi_family"] as const) {
    const rows = data
      .filter((r) => (r.pattern === "multifamily") === (housing === "multi_family"))
      .sort((a, b) => a.street.localeCompare(b.street));
    for (const batch of chunks(rows, 25)) {
      const input = batch.map((r) => r.street + " " + r.house_number);
      const a = await forward(bucket, input, true);
      const b = await forward(bucket, input, true, 5, { housing });
      const c = await forward(bucket, input, true, 5, {
        housing: housing === "multi_family" ? "single_family" : "multi_family",
      });
      batch.forEach((r, i) => {
        if (a[i].candidate_count !== b[i].candidate_count || a[i].ambiguous !== b[i].ambiguous)
          throw Error("Eligibility changed");
        const key = band(r, a[i].results) + "-" + band(r, b[i].results);
        changes[key] = (changes[key] ?? 0) + 1;
        labels.push(r);
        prior.push(a[i].results);
        hinted.push(b[i].results);
        incorrect.push(c[i].results);
      });
    }
  }
  const metrics = {
    changes,
    baseline: score(labels, prior),
    hinted: score(labels, hinted),
    inverted: score(labels, incorrect),
  };
  writeFileSync(".cache/" + panel + "-metrics.json", JSON.stringify(metrics));
  console.log(panel, changes);
}
