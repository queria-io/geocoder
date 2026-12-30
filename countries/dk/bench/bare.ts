// Postal labels define the controlled batches only. The API never receives a code.
import { readFileSync, writeFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import { forward } from "../src/index";
import { localBucket } from "./local_bucket";
import { score, type Label } from "./score";
const bucket = localBucket("public/sdb");
type Hits = Parameters<typeof score>[1][number];
function band(row: Label, hits: Hits) {
  const top = hits[0];
  if (!top) return "miss";
  const d = distanceM(row.latitude, row.longitude, top.latitude, top.longitude);
  return d <= 100 ? "near" : d > 1000 ? "far" : "mid";
}
for (const panel of process.argv.slice(2)) {
  const input: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  const data = panel === "geofa-test-paired" ? input.filter((r) => r.pattern === "bare") : input;
  const districts = new Map<string, Label[]>();
  const collisions = new Map<string, Set<string>>();
  for (const r of data) {
    if (!r.postal_code || !r.house_number) throw Error("Incomplete label");
    r.address = r.street + " " + r.house_number;
    if (!districts.has(r.postal_code)) districts.set(r.postal_code, []);
    districts.get(r.postal_code)!.push(r);
    if (!collisions.has(r.address)) collisions.set(r.address, new Set());
    collisions.get(r.address)!.add(r.local_government_code);
  }
  const rows: Label[] = [],
    baseline: Hits[] = [],
    previous: Hits[] = [],
    scoped: Hits[] = [],
    strict: Hits[] = [];
  const changes: Record<string, number> = {};
  let inferred = 0,
    falseInference = 0;
  for (const group of districts.values()) {
    for (const batch of chunks(group, 25)) {
      const queries = batch.map((r) => r.address);
      const a = await forward(bucket, queries, true);
      const b =
        batch.length === 1
          ? a
          : await forward(bucket, queries, true, 5, { scope: "single_postal_code" });
      batch.forEach((r, i) => {
        rows.push(r);
        baseline.push(a[i].results);
        previous.push(a[i].results.some((x) => "street_expanded" in x) ? [] : a[i].results);
        scoped.push(b[i].results);
        strict.push(a[i].ambiguous ? [] : a[i].results);
        const hit = b[i];
        if ("postal_code_inferred" in hit && hit.postal_code_inferred) {
          inferred++;
          if (hit.results[0]?.codes?.postal_code !== r.postal_code) falseInference++;
        }
        const key = band(r, a[i].results) + "-" + band(r, b[i].results);
        changes[key] = (changes[key] ?? 0) + 1;
      });
    }
  }
  const report = {
    districts: districts.size,
    distinct: collisions.size,
    multiMunicipality: data.filter((r) => collisions.get(r.address)!.size > 1).length,
    inferred,
    falseInference,
    changes,
    beforeExpansion: score(rows, previous),
    baseline: score(rows, baseline),
    reject: score(rows, strict),
    postal: score(rows, scoped),
  };
  writeFileSync(".cache/bare-" + panel + "-metrics.json", JSON.stringify(report));
  console.log(panel, changes, inferred, falseInference);
}
