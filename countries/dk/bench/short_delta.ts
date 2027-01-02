// Keep both builds in separate local buckets. Output aggregate changes only.
import { readFileSync, writeFileSync } from "node:fs";
import { forward as before } from "../.cache/prevshort/index";
import { forward } from "../src/index";
import { localBucket } from "./local_bucket";
import { chunks } from "../../../worker/bench/csv";
import { score, type Label } from "./score";
const prev = localBucket(".cache/prevshort/sdb"),
  next = localBucket("public/sdb");
for (const panel of process.argv.slice(2)) {
  const data: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  const report: Record<string, unknown> = {};
  for (const pattern of ["postal", "bare"]) {
    const rows = data
      .filter((r) => !panel.endsWith("paired") || r.pattern === pattern)
      .map((r) => ({
        ...r,
        address: r.street + " " + r.house_number + (pattern === "bare" ? "" : ", " + r.postal_code),
      }));
    const old: Parameters<typeof score>[1] = [],
      current: typeof old = [],
      extra: typeof old = [],
      added: Label[] = [];
    for (const batch of chunks(rows, 25)) {
      const queries = batch.map((r) => r.address);
      const a = await before(prev, queries, true),
        b = await forward(next, queries, true);
      batch.forEach((r, i) => {
        old.push(a[i].results);
        current.push(b[i].results);
        if (JSON.stringify(a[i]) === JSON.stringify(b[i])) return;
        if (a[i].candidate_count || !b[i].results.length || !("street_expanded" in b[i].results[0]))
          throw Error("Existing answer changed");
        added.push(r);
        extra.push(b[i].results);
      });
    }
    const delta = score(added, extra);
    report[pattern] = { before: score(rows, old), after: score(rows, current), delta };
    console.log(
      panel,
      pattern,
      rows.length,
      added.length,
      delta.all?.within100,
      delta.all?.over1000,
    );
  }
  writeFileSync(".cache/short-" + panel + "-metrics.json", JSON.stringify(report));
}
