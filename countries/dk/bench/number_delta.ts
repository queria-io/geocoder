// Paired audit. Keep addresses and row identifiers out of reports.
import { readFileSync, writeFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { forward as previous } from "../.cache/postal";
import { forward } from "../src/index";
import { distanceM } from "../../../worker/src/nearby";
import { localBucket } from "./local_bucket";
import type { Label } from "./score";
const old = localBucket(".cache/sdb-postal"),
  current = localBucket("public/sdb");
for (const panel of process.argv.slice(2)) {
  const rows: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  for (const joint of [false, true]) {
    const counts: Record<string, number> = {};
    const increment = (s: string) => {
      counts[s] = (counts[s] ?? 0) + 1;
    };
    for (const batch of chunks(rows, 25)) {
      const q = batch.map((r) => r.address);
      const options = joint ? { scope: "single_municipality" as const } : {};
      const before = await previous(old, q, true, 5, options);
      const after = await forward(current, q, true, 5, options);
      for (const [i, r] of batch.entries()) {
        const band = (x?: { latitude: number; longitude: number }) => {
          if (!x) return "missing";
          const d = distanceM(r.latitude, r.longitude, x.latitude, x.longitude);
          return d <= 100 ? "near" : d > 1000 ? "far" : "middle";
        };
        const a = before[i].results[0],
          b = after[i].results[0];
        increment(band(a) + "_" + band(b));
        if (!a && b) {
          increment("added_" + b.match_level);
          if (after[i].ambiguous) increment("added_ambiguous");
        }
        if (a?.source.source_row !== b?.source.source_row) increment("changed");
      }
    }
    const key = (joint ? "joint-" : "") + panel;
    console.log(key, counts);
    writeFileSync(".cache/num-" + key + "-delta.json", JSON.stringify(counts, null, 2) + "\n");
  }
}
