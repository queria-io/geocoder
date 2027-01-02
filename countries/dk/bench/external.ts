import { readFileSync, writeFileSync } from "node:fs";
import { score, type Label } from "./score";
import { chunks } from "../../../worker/bench/csv";
const read = (key: string) => JSON.parse(readFileSync(".cache/" + key + ".json", "utf8"));
import { forward } from "../src/index";
import { localBucket } from "./local_bucket";
const engine =
  process.env.DK_TOP5 === "1"
    ? "dk5"
    : process.env.GSEARCH === "1"
      ? "gsearch"
      : process.env.ADDOK === "1"
        ? "addok"
        : "photon";
type Candidate = Parameters<typeof score>[1][number][number];
// Apply the same municipality hint to the available top five in a separate control.
function constrain(batch: Candidate[][]) {
  const common = [...new Set(batch[0].map((x) => x.codes?.local_government_code))].filter(
    (c) => c && batch.every((list) => list.some((x) => x.codes?.local_government_code === c)),
  );
  if (
    common.length !== 1 ||
    batch.some((list) => list.some((x) => !x.codes?.local_government_code))
  )
    return batch;
  return batch.map((list) => list.filter((x) => x.codes?.local_government_code === common[0]));
}
for (const key of process.argv.slice(2)) {
  const rows: Label[] = read(key);
  let predictions: Candidate[][] = [];
  if (engine === "dk5") {
    const bucket = localBucket("public/sdb");
    for (const batch of chunks(rows, 25)) {
      const results = await forward(
        bucket,
        batch.map((r) => r.address),
        true,
        5,
      );
      predictions.push(...results.map((r) => r.results));
    }
  } else predictions = read(engine + "-" + key);
  const output = (label: string, hits: Candidate[][]) => {
    const stats = score(rows, hits);
    writeFileSync(".cache/" + label + "-" + key + "-metrics.json", JSON.stringify({ stats }));
    console.log(label, key, stats.all.n, stats.all.answered);
  };
  output(engine, predictions);
  if (key === "geofa-test-paired") {
    // Constrain only the bare half, with exactly the same grouped input as DK.
    const groups = new Map<string, number[]>();
    rows.forEach((r, i) => {
      if (r.pattern !== "bare") return;
      if (!groups.has(r.postal_code)) groups.set(r.postal_code, []);
      groups.get(r.postal_code)!.push(i);
    });
    const scoped = predictions.slice();
    for (const group of groups.values())
      for (const ids of chunks(group, 25)) {
        if (ids.length < 2) continue;
        const candidates = ids.map((i) => predictions[i]);
        if (candidates.some((list) => list.some((x) => !x.codes?.postal_code))) continue;
        const codes = [...new Set(candidates[0].map((x) => x.codes?.postal_code))].filter(
          (c) => c && candidates.every((list) => list.some((x) => x.codes?.postal_code === c)),
        );
        if (codes.length === 1)
          for (const i of ids)
            scoped[i] = predictions[i].filter((x) => x.codes?.postal_code === codes[0]);
      }
    output(engine + "-postal", scoped);
  }
  if (key === "lists-test" || key === "save-bare") {
    const joint: Candidate[][] = [];
    for (const batch of chunks(predictions, 25)) joint.push(...constrain(batch));
    output(engine + "-joint", joint);
  }
}
