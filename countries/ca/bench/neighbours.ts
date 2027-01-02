// Inspect additional street answers only. Keep address-level data local.
import { readFileSync } from "node:fs";
import { forward, store, parse } from "../src/search";
import { bucket } from "./local";
import { distanceM } from "../../../worker/src/nearby";

const [name, before, after] = process.argv.slice(2);
const load = (file: string) =>
  readFileSync(".cache/" + file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
const inputs = load(name + ".jsonl");
const baseline = load(before + ".rows");
const scores = load(after + ".rows");
if (baseline.length !== scores.length || inputs.length < scores.length)
  throw Error("Mismatched cohorts");
const lookup = store(bucket);
const strata: Record<string, number[]> = {};
for (const [i, score] of scores.entries()) {
  if (baseline[i].answered || !score.street) continue;
  const { address } = inputs[i];
  const q = parse(address)!;
  const [street, town] = q.pairs[0];
  const n = Number(q.number);
  const key = "p|" + town + "|" + street + "|" + Math.floor(n / 100);
  const points = await lookup(q.region, [key]);
  const {
    results: [answer],
  } = await forward(
    lookup,
    address,
    5,
    false,
    true,
    Number(process.env.RECOVERY ?? 15),
  );
  if (
    !answer ||
    answer.match_level !== "street" ||
    !("reference" in answer.evidence) ||
    answer.evidence.reference !== "nearby_civic"
  )
    throw Error("Unexpected answer");
  const distances = points
    .filter(
      ({ data: p }) => /^\d+$/.test(p[3]) && Math.abs(Number(p[3]) - n) <= 10,
    )
    .map(({ data: p }) =>
      distanceM(p[4], p[5], answer.latitude, answer.longitude),
    );
  const group = distances.some((d) => d > 200)
    ? "spread"
    : distances.some((d) => d > 1)
      ? "cluster"
      : "isolated";
  for (const label of [group, group + "/" + answer.evidence.number_gap]) {
    const totals = (strata[label] ??= [0, 0, 0, 0]);
    totals[0]++;
    totals[1] += Number(score.city);
    totals[2] += Number(score.error <= 100);
    totals[3] += Number(score.error > 1000);
  }
}
console.log(JSON.stringify(strata, null, 2));
