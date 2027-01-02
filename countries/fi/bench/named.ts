// Replay every emitted name through the SDB client. This is a round trip,
// not a test of geographic accuracy. Do not log individual addresses.
import { createInterface } from "node:readline";
import { local } from "./store";
import { postalDetail } from "../src/postal";
import { premises } from "../src/premises";
const directory = local("public/directories"),
  names = local("public/supplement");
const codes = new Set<string>(),
  sites = new Set<string>();
let spellings = 0,
  areaKeys = 0,
  cityKeys = 0,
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
  if (batch[0][0].startsWith("p:")) {
    // A synthetic street lets the parser exercise every published label
    // without selecting or logging residential addresses.
    for (const [key, value] of batch) {
      const [fid, ...labels] = JSON.parse(value);
      const pc = key.slice(2);
      for (const label of labels) {
        const answer = await postalDetail(
          async (keys) =>
            keys[0] === "a:åäöväg:10"
              ? [
                  [
                    "id",
                    "ÅÄÖväg",
                    "10",
                    pc,
                    "Testby",
                    "Testby",
                    "001",
                    "60",
                    "24",
                  ],
                ]
              : [],
          async (keys) => (keys[0] === key ? [[fid, ...labels]] : []),
          "ÅÄÖväg 10, " + label + " " + pc + " Testby",
          true,
          1,
        );
        const hit = answer?.results[0];
        if (
          !hit ||
          !("postal_area" in hit) ||
          hit.postal_area.source_id !== fid
        )
          throw Error("Area label mismatch " + fid);
        spellings++;
      }
    }
    areaKeys += batch.length;
    return;
  }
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
    areaKeys,
    spellings,
    cityKeys,
    total,
    municipalities: codes.size,
    addresses: sites.size,
    noTown,
    failed,
  }),
);
if (areaKeys !== 3018 || !cityKeys || !total || failed || noTown)
  process.exitCode = 1;
