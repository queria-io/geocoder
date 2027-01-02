// Recheck all inputs that can reach the new branch. All other queries request
// exactly the same keys. Compare the old and current Worker with one SDB snapshot.
import { readFileSync, writeFileSync } from "node:fs";
import { forward as before } from "../.cache/without-alias";
import { aliasKeys, forward, parse } from "../src/index";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import { localBucket } from "./local_bucket";
import { score, type Label } from "./score";
const bucket = localBucket("public/sdb");
for (const panel of process.argv.slice(2)) {
  const rows: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  const selected = rows.filter((r) => {
    const q = parse(r.address);
    return q && aliasKeys(q).length;
  });
  const changes: Record<string, number> = {};
  const added: Label[] = [];
  const results: Parameters<typeof score>[1] = [];
  for (const group of chunks(selected, 25)) {
    const queries = group.map((r) => r.address);
    const prior = await before(bucket, queries, true);
    const next = await forward(bucket, queries, true);
    for (const [i, row] of group.entries()) {
      if (JSON.stringify(prior[i]) === JSON.stringify(next[i])) continue;
      const hit = next[i].results[0];
      if (prior[i].candidate_count || !hit || !("street_expanded" in hit))
        throw Error("Existing response changed");
      const d = distanceM(row.latitude, row.longitude, hit.latitude, hit.longitude);
      const key = d <= 100 ? "near" : d > 1000 ? "far" : "middle";
      changes[key] = (changes[key] ?? 0) + 1;
      added.push(row);
      results.push(next[i].results);
    }
  }
  console.log(panel, rows.length, selected.length, changes);
  writeFileSync(
    ".cache/alias-" + panel + ".json",
    JSON.stringify({
      inputs: rows.length,
      selected: selected.length,
      changes,
      stats: score(added, results),
    }) + "\n",
  );
}
