import { readFileSync, writeFileSync } from "node:fs";
import { score, type Label } from "./score";
import { chunks } from "../../../worker/bench/csv";
const read = (key: string) => JSON.parse(readFileSync(".cache/" + key + ".json", "utf8"));
const engine =
  process.env.GSEARCH === "1" ? "gsearch" : process.env.ADDOK === "1" ? "addok" : "photon";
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
  const predictions: Candidate[][] = read(engine + "-" + key);
  const output = (label: string, hits: Candidate[][]) => {
    const stats = score(rows, hits);
    writeFileSync(".cache/" + label + "-" + key + "-metrics.json", JSON.stringify({ stats }));
    console.log(label, key, stats.all.n, stats.all.answered);
  };
  output(engine, predictions);
  if (key === "lists-test" || key === "save-bare") {
    const joint: Candidate[][] = [];
    for (const batch of chunks(predictions, 25)) joint.push(...constrain(batch));
    output(engine + "-joint", joint);
  }
}
