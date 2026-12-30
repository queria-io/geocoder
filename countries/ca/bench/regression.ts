import assert from "node:assert/strict";
import { forward, parse, ordinal, reverse, autocomplete } from "../src/search";
const site = [
  1,
  "Example Street",
  "Example",
  "100",
  50,
  -100,
  null,
  "0000000",
  "Example",
  null,
];
const road = [
  2,
  "L",
  "Example Street",
  "Example",
  120,
  100,
  [50, -100],
  [51, -101],
  [52, -102],
];
const hits = async (_: string, keys: string[]) =>
  keys.flatMap((key) =>
    key.startsWith("p|")
      ? [{ key, data: site }]
      : key.startsWith("r|")
        ? [{ key, data: road }]
        : [],
  );
const exact = await forward(hits, "100 Example St, Example, MB");
assert.equal(exact.results[0].coordinates_level, "address");
const mid = await forward(hits, "110 Example St, Example, MB");
assert.equal(mid.results[0].latitude, 51);
assert.equal(mid.results[0].coordinates_level, "interpolated");
assert.equal(
  (await forward(hits, "111 Example St, Example, MB")).results[0]
    ?.coordinates_level,
  "road_segment",
);
assert.equal(
  (await forward(hits, "130 Example St, Example, MB")).results.length,
  0,
);
assert.equal(
  (await forward(hits, "110B Example St, Example, MB")).results.length,
  0,
);
assert.equal(
  parse("1-100 Rue de l'École Ouest, Montréal, QC")?.pairs[0][0],
  "rue de l ecole w",
);
assert.equal(parse("100 Example St unit 2, Example, MB")?.number, "100");
assert.equal(parse("100 Example St, Example, ZZ"), undefined);
assert.equal(ordinal("12th st"), "12 st");
assert.equal(ordinal("13 st"), "13th st");
assert.equal(ordinal("21 st"), "21st st");
assert.equal(
  (await reverse(async () => [], 50, -100, ["MB"], false)).length,
  0,
);
assert.equal((await autocomplete(hits, "Ex, Example, MB", 1)).length, 0);
