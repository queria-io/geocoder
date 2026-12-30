// Offline paired diagnostics. Keep lists intact when changing the requested batch size.
import { readFileSync, writeFileSync } from "node:fs";
import { forward, type Bucket } from "../src/index";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import type { Label } from "./score";
const files = new Map<string, Buffer>();
const bucket: Bucket = {
  async get(key, options) {
    if (!files.has(key)) files.set(key, readFileSync("public/sdb/" + key));
    const bytes = files.get(key)!;
    const range = options?.range;
    const view = range ? bytes.subarray(range.offset, range.offset + range.length) : bytes;
    return {
      async arrayBuffer() {
        return new Uint8Array(view).buffer;
      },
    };
  },
};
type Answer = Awaited<ReturnType<typeof forward>>[number];
function band(row: Label, answer: Answer) {
  const top = answer.results[0];
  if (!top) return "missing";
  const d = distanceM(row.latitude, row.longitude, top.latitude, top.longitude);
  return d <= 100 ? "near" : d > 1000 ? "far" : "middle";
}
const panel = process.argv[2] ?? "lists-test";
const labels: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
const byAddress = new Map<Label, Answer>();
for (const batch of chunks(labels, 25)) {
  const hits = await forward(
    bucket,
    batch.map((x) => x.address),
    true,
  );
  batch.forEach((x, i) => byAddress.set(x, hits[i]));
}
const report = [];
for (const arrangement of ["local", "mixed"]) {
  if (arrangement === "mixed" && panel === "save-bare") continue;
  const ordered =
    arrangement === "local"
      ? labels
      : [...labels].sort((a, b) => (a.street < b.street ? -1 : a.street > b.street ? 1 : 0));
  for (const size of [2, 5, 25]) {
    const transitions: Record<string, number> = {};
    let inferred = 0,
      wrongCode = 0,
      switched = 0,
      singleton = 0;
    for (const group of chunks(ordered, 25)) {
      if (arrangement === "local" && new Set(group.map((x) => x.local_government_code)).size !== 1)
        throw Error("List spans multiple municipalities");
      for (const batch of chunks(group, size)) {
        const active = batch.length > 1;
        const hits = active
          ? await forward(
              bucket,
              batch.map((x) => x.address),
              true,
              5,
              { scope: "single_municipality" },
            )
          : [byAddress.get(batch[0])!];
        if (!active) singleton++;
        batch.forEach((row, i) => {
          const prior = byAddress.get(row)!,
            now = hits[i];
          if ("municipality_inferred" in now && now.municipality_inferred) {
            inferred++;
            if (now.results[0]?.codes?.local_government_code !== row.local_government_code)
              wrongCode++;
          }
          if (prior.results[0]?.source.source_row !== now.results[0]?.source.source_row) switched++;
          const transition = band(row, prior) + "_" + band(row, now);
          transitions[transition] = (transitions[transition] ?? 0) + 1;
        });
      }
    }
    const entry = {
      arrangement,
      size,
      n: labels.length,
      singleton,
      inferred,
      wrongCode,
      switched,
      transitions,
    };
    report.push(entry);
    console.log(JSON.stringify(entry));
  }
}
writeFileSync(".cache/" + panel + "-sizes.json", JSON.stringify(report, null, 2) + "\n");
