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

const registerPoint = [
  "record",
  "Example Street",
  "Example",
  "100",
  51,
  -100,
  "A1A1A1",
  "1000000",
  "StatCan NAR 202612",
  "Example",
];
const mixed = async (region: string, keys: string[]) => [
  ...(await hits(region, keys)),
  { key: "p|example|example st|1", data: registerPoint },
];
const preferred = await forward(
  mixed,
  "100 Example St, Example, NL A1A 1A1",
  5,
  true,
);
assert.equal(preferred.results[0].evidence.dataset, "nar.address");
assert.equal(preferred.results[0].codes?.csd_year, 2026);
assert.equal(preferred.results[0].latitude, 51);
const uncertain = await forward(mixed, "100 Example St, Example, NL", 5, true);
assert.equal(uncertain.ambiguous, true);
assert.equal(uncertain.results[0].evidence.dataset, "oda.addresses");
assert.equal(uncertain.results[0].codes?.csd_year, 2016);

// Unit labels can also start a street name or be part of a locality name.
assert.equal(
  parse("10 Rue Applewood, Example, QC")?.pairs[0][0],
  "rue applewood",
);
assert.equal(parse("10 Example Street, Unit Z, SK")?.pairs[0][1], "unit z");
assert.equal(
  parse("10 Example Street Apt B2, Example, MB")?.pairs[0][0],
  "example st",
);
