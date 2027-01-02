import { test } from "node:test";
import assert from "node:assert/strict";
import { forward, type Read } from "../src/forward";
import { decodeEntries } from "../src/store";

const address = "1600 Pennsylvania Ave NW, Washington, DC 20500";
const point = {
  id: "point", kind: "address", house: "1600", street: "Pennsylvania Ave NW",
  city: "Washington", zip: "20500", lat: 38.8977, lng: -77.0365,
};
const road = {
  id: "road", kind: "range", street: point.street, zip: point.zip,
  a: 1608, b: 1592, parity: "E", line: [[-77.037, 38.898], [-77.036, 38.898]],
};

function fixture(points: object[], roads: string[]) {
  let reads = 0, decoded = 0;
  const read: Read = async (region, keys, _, pending) => {
    if (region !== "DC") return [];
    reads++;
    const p = keys.find((k) => k.startsWith("P:"))!;
    const r = keys.find((k) => k.startsWith("R:"))!;
    const values = [
      ...points.map((v) => ({ k: p, v: JSON.stringify(v) })),
      ...roads.map((v) => ({ k: r, get v() { decoded++; return v; } })),
    ];
    return decodeEntries(values, region, pending);
  };
  return { read, stats: () => [reads, decoded] };
}

test("a decisive point score preserves ties without parsing road values", async () => {
  const db = fixture([point, { ...point, id: "second" }], [JSON.stringify(road)]);
  const result = await forward(db.read, address, true, 2, undefined, false, true);
  assert.equal(result.ambiguous, true);
  assert.equal(result.results.length, 2);
  assert.deepEqual(db.stats(), [1, 0]);
});

test("a weaker point still competes with a descending road in the same read", async () => {
  const db = fixture([{ ...point, zip: "00000" }], [JSON.stringify(road)]);
  const result = await forward(db.read, address, true, 1, undefined, false, true);
  assert.equal(result.results[0].evidence.id, "road");
  assert.deepEqual(db.stats(), [1, 1]);
});

test("a street representative retains a side outside the number range", async () => {
  const db = fixture([], [JSON.stringify({ ...road, a: 1602, b: 1610 })]);
  const result = await forward(db.read, address, true, 1, undefined, false, true);
  assert.equal(result.results[0].match_level, "street");
  assert.deepEqual(db.stats(), [1, 1]);
});

test("a neighboring side outside the number range can still resolve a tie", async () => {
  const db = fixture([], [
    JSON.stringify({ ...road, id: "a", a: 1598, b: 1602 }),
    JSON.stringify({ ...road, id: "b", a: 1592, b: 1608 }),
    JSON.stringify({ ...road, id: "c", a: 1610, b: 1618, line: [road.line[1], [-77.035, 38.898]] }),
  ]);
  const response = await forward(db.read, address, true, 2, undefined, false, true);
  assert.equal(response.ambiguous, true);
  assert.deepEqual(response.results.map((r) => r.evidence.id), ["b", "a"]);
  assert.deepEqual(db.stats(), [1, 3]);
});

test("an unexpected key order keeps the eager behavior", () => {
  const pending = {};
  const rows = decodeEntries([
    { k: "R:fixture", v: JSON.stringify(road) },
    { k: "P:fixture", v: JSON.stringify(point) },
  ], "DC", pending);
  assert.deepEqual(rows.map((r) => r.id), ["road", "point"]);
  assert.deepEqual(pending, {});
});

test("without the trial flag the reader still decodes every side", async () => {
  const db = fixture([point], [JSON.stringify(road)]);
  await forward(db.read, address, true, 1);
  assert.deepEqual(db.stats(), [1, 1]);
});
