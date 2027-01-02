// Compare archived code and index pairs on the same, ordered inputs.
import { readFileSync, writeFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { forward as exact } from "../.cache/before-lists";
import { forward as prefix } from "../.cache/prefix";
import { forward } from "../src/index";
import { distanceM } from "../../../worker/src/nearby";
import { localBucket } from "./local_bucket";
import type { Label } from "./score";
const panel = process.argv[2];
const rows: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
const joint = process.env.MODE === "joint";
const counts: Record<string, number> = {};
const old = localBucket(".cache/sdb-prefix"),
  current = localBucket("public/sdb");
for (const batch of chunks(rows, 25)) {
  const q = batch.map((r) => r.address);
  const options = joint ? { scope: "single_municipality" as const } : {};
  const runs = [
    await exact(old, q, true, 5, options),
    await prefix(old, q, true, 5, options),
    await forward(current, q, true, 5, options),
  ];
  for (const [i, row] of batch.entries()) {
    const key = runs
      .map((run) => {
        const point = run[i].results[0];
        if (!point) return "missing";
        const d = distanceM(point.latitude, point.longitude, row.latitude, row.longitude);
        return d <= 100 ? "near" : d > 1000 ? "far" : "middle";
      })
      .join("_");
    counts[key] = (counts[key] ?? 0) + 1;
  }
}
console.log(panel, counts);
writeFileSync(
  ".cache/" + (joint ? "joint-" : "") + panel + "-changes.json",
  JSON.stringify(counts, null, 2) + "\n",
);
