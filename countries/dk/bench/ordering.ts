// Compare unqualified inputs using only aggregate counts. Both engines
// use the same point source. A top-five absence does not imply no candidate.
import { readFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import { forward } from "../src/index";
import { localBucket } from "./local_bucket";
import type { Label, score } from "./score";
type Hits = Parameters<typeof score>[1][number];
const bucket = localBucket("public/sdb");
const load = (name: string) => JSON.parse(readFileSync(".cache/" + name + ".json", "utf8"));
for (const panel of process.argv.slice(2)) {
  const labels: Label[] = load(panel);
  const sql: Hits[] = load("gsearch-" + panel);
  if (labels.length !== sql.length) throw Error("Panel length mismatch");
  const rows = labels
    .map((r, i) => ({ r, h: sql[i] }))
    .filter((x) => panel === "competing" || x.r.pattern === "bare");
  const counts: Record<string, number> = {};
  for (const batch of chunks(rows, 25)) {
    const answers = await forward(
      bucket,
      batch.map((x) => x.r.address),
      true,
    );
    batch.forEach(({ r, h }, i) => {
      const dk = answers[i].results;
      const near = (list: Hits) =>
        list.findIndex((x) => distanceM(r.latitude, r.longitude, x.latitude, x.longitude) <= 100);
      const a = near(dk),
        b = near(h);
      const key =
        a === 0 && b === 0
          ? "both"
          : a !== 0 && b !== 0
            ? "neither"
            : a === 0
              ? b > 0
                ? "dkOnlySqlLower"
                : "dkOnlySqlAbsent"
              : a > 0
                ? "sqlOnlyDkLower"
                : "sqlOnlyDkAbsent";
      counts[key] = (counts[key] ?? 0) + 1;
    });
  }
  console.log(JSON.stringify({ panel, n: rows.length, counts }));
}
