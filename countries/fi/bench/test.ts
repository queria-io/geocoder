import assert from "node:assert/strict";
import { parse, forward } from "../src/forward";
import { score } from "./score";
const key = "a:åäöväg:10b";
assert.equal(parse("ÅÄÖväg 10 B, FI-00001")?.key, key);
assert.equal(parse("ÅÄÖväg 10b A 12, 00001")?.key, key);
assert.equal(parse("ÅÄÖväg 10–12")?.key, "a:åäöväg:10-12");
assert.equal(parse("PL 42"), undefined);
const sample = ["id", "ÅÄÖväg", "10b", "00001", "○○", "○○", "001", "61", "23"];
const read = async () => [
  sample,
  [...sample.slice(0, 3), "00002", ...sample.slice(4)],
];
assert.equal((await forward(read, "ÅÄÖväg 10b", false, 1)).ambiguous, true);
assert.equal(
  (await forward(read, "ÅÄÖväg 10b 00001", true, 5)).results.length,
  1,
);
assert.equal(
  (await forward(read, "ÅÄÖväg 10b 00003", true, 5)).results.length,
  0,
);
assert.deepEqual(
  score([
    { m: [], hit: -1 },
    { m: [25], hit: 0 },
  ]).within[25],
  { all: 0.5, answered: 1 },
);
const street = async (keys: string[]) =>
  keys[0].startsWith("r:") ? [sample] : [];
const approx = await forward(street, "ÅÄÖväg 10 00001", false, 1, true);
assert.equal(approx.results[0]?.coordinates_level, "street");
assert.equal(
  (await forward(street, "ÅÄÖväg 10", false, 1, true)).results.length,
  0,
);
const cities = async (keys: string[]) =>
  keys[0] === "m:exempel" ? [["001"]] : [sample];
assert.equal(
  (await forward(cities, "ÅÄÖväg 10b 00001 Exempel", true, 1)).results.length,
  1,
);
