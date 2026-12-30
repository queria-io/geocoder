// Audit changes to the displayed municipality independently from coordinate accuracy.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { forward, store } from "../src/search";
import { bucket } from "./local";

const load = (file: string) =>
  readFileSync(".cache/" + file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
const [sample, previous, current] = process.argv.slice(2);
const inputs = load(sample + ".jsonl"),
  a = load(previous + ".rows"),
  b = load(current + ".rows");
assert.equal(inputs.length, a.length);
assert.equal(inputs.length, b.length);
const read = store(bucket);
const counts = {
  gained: 0,
  lost: 0,
  retainedSubdivision: 0,
  sameCoordinates: 0,
  sameCodes: 0,
};
for (const [i, x] of a.entries()) {
  const t = inputs[i],
    y = b[i];
  for (const r of [x, y])
    assert.ok(
      t.region === r.region && t.kind === r.kind && t.source === r.source,
    );
  if (!x.answered || !y.answered || x.city === y.city) continue;
  const [old, now] = await Promise.all(
    [23, 25].map(
      async (recovery) =>
        (await forward(read, t.address, 5, true, true, recovery)).results[0],
    ),
  );
  assert.ok(old && now);
  counts[y.city ? "gained" : "lost"]++;
  if (
    "subdivision_label" in now.evidence &&
    now.evidence.subdivision_label === old.city
  )
    counts.retainedSubdivision++;
  if (now.latitude === old.latitude && now.longitude === old.longitude)
    counts.sameCoordinates++;
  if (
    old.codes &&
    now.codes &&
    JSON.stringify(old.codes) === JSON.stringify(now.codes)
  )
    counts.sameCodes++;
}
console.log(JSON.stringify(counts, null, 2));
