// Replay every emitted name through the SDB client. This is a round trip,
// not a test of geographic accuracy. Do not log individual addresses.
import { createInterface } from "node:readline";
import { local } from "./store";
import { premises } from "../src/premises";
const directory = local("public/directories"),
  names = local("public/supplement");
const codes = new Set<string>(),
  sites = new Set<string>();
let cityKeys = 0,
  total = 0,
  noTown = 0,
  failed = 0;
async function verify(batch: [string, string][]) {
  const actual = await names(batch.map(([k]) => k));
  if (batch[0][0].startsWith("d:")) {
    const original = await directory(batch.map(([k]) => k));
    if (JSON.stringify(original) !== JSON.stringify(actual))
      throw Error("Directory rows or order changed");
    cityKeys += batch.length;
    return;
  }
  const expected = new Set(batch.map(([, v]) => v));
  if (
    actual.length !== batch.length ||
    actual.some((r) => !expected.delete(JSON.stringify(r)))
  )
    throw Error("Named index mismatch");
  for (const [key, value] of batch) {
    const r = JSON.parse(value);
    const city = r[4] || r[5];

    total++;
    codes.add(r[6]);
    sites.add(r[0]);
    if (!city) {
      noTown++;
      continue;
    }
    const address = [r[1], r[3], city].join(" ");
    const hit = await premises(
      async () => [],
      async (keys) => (keys.length === 1 && keys[0] === key ? [r] : []),
      address,
      true,
      1,
    );
    if (
      hit?.results[0]?.source_id !== r[0] ||
      hit?.results[0]?.match_level !== "address_name"
    )
      failed++;
  }
}
let chunk: [string, string][] = [];
for await (const line of createInterface({ input: process.stdin })) {
  const item = JSON.parse(line);
  if (chunk.length && chunk[0][0][0] !== item[0][0]) {
    await verify(chunk);
    chunk = [];
  }
  chunk.push(item);
  if (chunk.length === 128) {
    await verify(chunk);
    chunk = [];
  }
}
if (chunk.length) await verify(chunk);
console.log(
  JSON.stringify({
    cityKeys,
    total,
    municipalities: codes.size,
    addresses: sites.size,
    noTown,
    failed,
  }),
);
if (!cityKeys || !total || failed || noTown) process.exitCode = 1;
