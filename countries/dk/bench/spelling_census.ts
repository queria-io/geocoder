// National mechanism check, NOT independent validation. Read each key once.
// Group identical literal queries so every entrance contributes exactly once per variant.
import { readFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import { rank as old } from "../.cache/before-spelling";
import { open, rank, parse, type Site } from "../src/index";
import { localBucket } from "./local_bucket";
const client = await open(localBucket("public/sdb"));
const keys: string[] = JSON.parse(readFileSync(".cache/spelling-keys.json", "utf8")).map(
  (x: { k: string }) => x.k,
);
const modes = ["original", "punctuation_removed", "compact"] as const;
const counts = modes.map(() => ({
  total: 0,
  skipped: 0,
  queries: 0,
  nearBefore: 0,
  nearAfter: 0,
  gained: 0,
  lost: 0,
  farBefore: 0,
  farAfter: 0,
}));
for (const batch of chunks(keys, 25)) {
  const entries = await client.entries.lookup.many(batch);
  const groups = new Map<string, Site[]>();
  for (const row of entries) {
    if (!groups.has(row.k)) groups.set(row.k, []);
    groups.get(row.k)!.push(JSON.parse(row.v));
  }
  for (const k of batch) {
    const sites = groups.get(k);
    if (!sites) throw Error("Build and manifest differ");
    modes.forEach((mode, i) => {
      const m = counts[i];
      const inputs = new Map<string, Site[]>();
      for (const x of sites) {
        const street =
          mode === "original"
            ? x[0]
            : mode === "compact"
              ? x[0].replace(/[^\p{L}\d]/gu, "")
              : x[0].replace(/[^\p{L}\d ]/gu, "");
        const input = street + " " + x[1];
        if (!inputs.has(input)) inputs.set(input, []);
        inputs.get(input)!.push(x);
      }
      for (const [input, labels] of inputs) {
        m.total += labels.length;
        const q = parse(input);
        if (!q || q.keys.length !== 1 || q.keys[0] !== k || q.zip || q.context) {
          m.skipped += labels.length;
          continue;
        }
        m.queries++;
        const a = old(q, sites, false, 1, {}),
          b = rank(q, sites, false, 1, {});
        if (a.ambiguous !== b.ambiguous || a.candidate_count !== b.candidate_count)
          throw Error("Eligibility mismatch");
        const first = a.results[0],
          second = b.results[0];
        for (const x of labels) {
          const u = distanceM(x[6], x[7], first.latitude, first.longitude);
          const v = distanceM(x[6], x[7], second.latitude, second.longitude);
          m.nearBefore += Number(u <= 100);
          m.nearAfter += Number(v <= 100);
          m.gained += Number(u > 100 && v <= 100);
          m.lost += Number(u <= 100 && v > 100);
          m.farBefore += Number(u > 1000);
          m.farAfter += Number(v > 1000);
        }
      }
    });
  }
}
console.log(
  JSON.stringify({
    keys: keys.length,
    counts: Object.fromEntries(modes.map((mode, i) => [mode, counts[i]])),
  }),
);
