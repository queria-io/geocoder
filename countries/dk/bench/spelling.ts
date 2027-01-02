import { readFileSync, writeFileSync } from "node:fs";
import { forward as old } from "../.cache/before-spelling";
import { forward } from "../src/index";
import { localBucket } from "./local_bucket";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import { score, type Label } from "./score";
const previous = localBucket("public/sdb"),
  current = localBucket("public/sdb");
type Hits = Parameters<typeof score>[1][number];
function band(r: Label, h: Hits) {
  const t = h[0];
  if (!t) return "miss";
  const m = distanceM(r.latitude, r.longitude, t.latitude, t.longitude);
  return m <= 100 ? "near" : m > 1000 ? "far" : "mid";
}
for (const panel of process.argv.slice(2)) {
  const rows: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  const report: Record<string, unknown> = {};
  for (const mode of ["original", "punctuation_removed", "compact"]) {
    const before: Hits[] = [],
      after: Hits[] = [];
    const changes: Record<string, number> = {};
    for (const batch of chunks(rows, 25)) {
      const queries = batch.map((r) => {
        const name =
          mode === "original"
            ? r.street
            : mode === "compact"
              ? r.street.replace(/[^\p{L}\d]/gu, "")
              : r.street.replace(/[^\p{L}\d ]/gu, "");
        return name + " " + r.house_number;
      });
      const a = await old(previous, queries, true),
        b = await forward(current, queries, true);
      batch.forEach((row, i) => {
        if (
          a[i].ambiguous !== b[i].ambiguous ||
          a[i].candidate_count !== b[i].candidate_count ||
          a[i].results.length !== b[i].results.length
        )
          throw Error("Eligibility changed");
        const key = band(row, a[i].results) + "-" + band(row, b[i].results);
        changes[key] = (changes[key] ?? 0) + 1;
        before.push(a[i].results);
        after.push(b[i].results);
      });
    }
    report[mode] = { changes, before: score(rows, before), after: score(rows, after) };
    console.log(panel, mode, changes);
  }
  writeFileSync(".cache/" + panel + "-metrics.json", JSON.stringify(report));
}
