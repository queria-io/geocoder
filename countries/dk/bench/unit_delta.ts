// Compare the same entrance with and without unit evidence. Publish aggregates only.
import { readFileSync, writeFileSync } from "node:fs";
import { distanceM } from "../../../worker/src/nearby";
import { chunks } from "../../../worker/bench/csv";
import { forward } from "../src/index";
import { localBucket } from "./local_bucket";
import type { Label } from "./score";
const bucket = localBucket("public/sdb");
for (const panel of ["units-dev", "units-test"]) {
  const rows: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  const counts: Record<string, number> = {};
  const inc = (key: string) => (counts[key] = (counts[key] ?? 0) + 1);
  const units = rows.filter((r) => r.pattern === "unit");
  const batches = chunks(
    rows.filter((r) => r.pattern === "bare"),
    5,
  );
  let offset = 0;
  for (const batch of batches) {
    const input = batch.flatMap((r, i) => {
      const unit = units[offset + i];
      if (unit.latitude !== r.latitude || unit.longitude !== r.longitude)
        throw Error("Unpaired entrance");
      const other = units[(offset + i + 1) % units.length];
      return [
        r.address,
        unit.address,
        r.address + ", 99. 9999",
        r.address + other.address.slice(other.address.lastIndexOf(",")),
      ];
    });
    offset += batch.length;
    const responses = await forward(bucket, input, true, 1);
    for (const [i, r] of batch.entries()) {
      const base = responses[i * 4].results[0];
      const band = (x: typeof base) => {
        if (!x) return "missing";
        const d = distanceM(x.latitude, x.longitude, r.latitude, r.longitude);
        return d <= 100 ? "near" : d > 1000 ? "far" : "middle";
      };
      for (const [index, label] of ["registered", "synthetic", "rotated"].entries()) {
        const answer = responses[4 * i + index + 1],
          top = answer.results[0];
        inc(label + "_" + band(base) + "_" + band(top));
        if (top?.source.source_row !== base?.source.source_row) inc(label + "_changed");
        if (answer.ambiguous) inc(label + "_ambiguous");
        if (top && "unit_matched" in top && top.unit_matched) inc(label + "_matched");
      }
    }
  }
  console.log(panel, counts);
  writeFileSync(".cache/" + panel + "-delta.json", JSON.stringify(counts, null, 2) + "\n");
}
