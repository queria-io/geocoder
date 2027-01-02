// Full scoped run. Recheck every batch with missing keys against the previous Worker.
import { readFileSync, writeFileSync } from "node:fs";
import { forward as previous } from "../.cache/before-gaps";
import { forward } from "../src/index";
import { score, type Label } from "./score";
import { localBucket } from "./local_bucket";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
type Row = Label & { id: string };
type Hits = Parameters<typeof score>[1][number];
const load = (name: string): Row[] => JSON.parse(readFileSync(".cache/" + name + ".json", "utf8"));
function band(r: Row, hits: Hits) {
  if (!hits.length) return "miss";
  const d = distanceM(r.latitude, r.longitude, hits[0].latitude, hits[0].longitude);
  return d <= 100 ? "near" : d > 1000 ? "far" : "middle";
}
const bucket = localBucket("public/sdb"),
  oldBucket = localBucket("public/sdb");
for (const panel of process.argv.slice(2)) {
  const missing = new Set(load("short-" + panel).map((r) => r.id));
  const groups = new Map<string, Row[]>();
  for (const r of load("geofa-" + panel)) {
    if (!groups.has(r.postal_code)) groups.set(r.postal_code, []);
    groups.get(r.postal_code)!.push(r);
  }
  const rows: Row[] = [],
    before: Hits[] = [],
    after: Hits[] = [];
  let rerun = 0,
    inferred = 0,
    wrong = 0,
    newWrong = 0;
  const changes: Record<string, number> = {};
  for (const group of groups.values())
    for (const batch of chunks(group, 25)) {
      const queries = batch.map((r) => r.street + " " + r.house_number);
      const opts = batch.length === 1 ? {} : { scope: "single_postal_code" as const };
      const now = await forward(bucket, queries, true, 5, opts);
      const flags = now.map((x) => "postal_code_inferred" in x && x.postal_code_inferred);
      const check =
        batch.some((r) => missing.has(r.id)) || (flags.includes(true) && flags.includes(false));
      const prior = check ? await previous(oldBucket, queries, true, 5, opts) : now;
      if (check) rerun += batch.length;
      batch.forEach((r, i) => {
        rows.push(r);
        before.push(prior[i].results);
        after.push(now[i].results);
        if (flags[i]) {
          inferred++;
          if (now[i].results[0]?.codes?.postal_code !== r.postal_code) {
            wrong++;
            const old = prior[i];
            if (!("postal_code_inferred" in old && old.postal_code_inferred)) newWrong++;
          }
        } else if (JSON.stringify(prior[i]) !== JSON.stringify(now[i]))
          throw Error("Unscoped row changed");
        const transition = band(r, prior[i].results) + "-" + band(r, now[i].results);
        changes[transition] = (changes[transition] ?? 0) + 1;
      });
    }
  const report = {
    rerun,
    inferred,
    wrong,
    newWrong,
    changes,
    before: score(rows, before),
    after: score(rows, after),
  };
  writeFileSync(".cache/gaps-" + panel + "-metrics.json", JSON.stringify(report));
  console.log(panel, rerun, inferred, wrong, newWrong, changes);
}
