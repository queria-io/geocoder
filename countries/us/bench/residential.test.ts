import { test } from "node:test";
import assert from "node:assert/strict";
import { forward, interpolate, type Read, type Row } from "../src/forward";
import { civicVariants, ordinalStreet } from "../src/parse";

test("Ordinal spelling preserves road identity", () => {
  assert.equal(ordinalStreet("NW 111 ST"), "NW 111TH ST");
  assert.equal(ordinalStreet("12TH ST SW"), "12 ST SW");
  assert.equal(ordinalStreet("23 AVE"), "23RD AVE");
  assert.equal(ordinalStreet("SR 1"), undefined);
  assert.equal(ordinalStreet("N 400 W"), undefined);
  assert.equal(ordinalStreet("11ST PL"), undefined);
});

test("Offsets follow polyline orientation even when numbers descend", () => {
  const road = {
    a: 10,
    b: 2,
    parity: "E",
    id: "sideL",
    line: [
      [0, 0],
      [1, 0],
    ],
  } as Row;
  const left = interpolate(road, 6, 26);
  const right = interpolate({ ...road, id: "sideR" }, 6, 26);
  assert.equal(left.lng, 0.5);
  assert.ok(Math.abs(left.lat * 111195 - 26) < 0.01);
  assert.equal(left.lat, -right.lat);
  assert.equal(interpolate({ ...road, parity: "B" }, 6, 26).lat, 0);
  assert.equal(interpolate(road, 6).lat, 0);
});

test("Two-character suffixes and padded ordinals combine without changing route numbers", () => {
  assert.ok(civicVariants("03RD AV").has("3RD AVE"));
  assert.ok(civicVariants("03RD AV").has("3 AVE"));
  assert.equal(civicVariants("CR 3").size, 0);
  assert.equal(civicVariants("US 01").size, 0);
});

test("A city alone can verify a short type through a containing polygon", async () => {
  // A symbolic road allows the fixture to avoid real residence inputs.
  const read: Read = async (region, keys) =>
    region === "CA" && keys.includes("R:… AVE")
      ? [
          {
            region,
            kind: "range",
            key: "R:… AVE",
            id: "fixtureL",
            street: "… Avenue",
            a: 2,
            b: 20,
            parity: "E",
            line: [
              [0, 0],
              [1, 0],
            ],
          },
        ]
      : [];
  const lookup = (place: string) =>
    forward(read, "10 … AV, San Francisco, CA", false, 1, async () => ({ place }));
  assert.equal((await lookup("San Francisco")).results[0].evidence.strategy, "civic_variant");
  assert.deepEqual((await lookup("Oakland")).results, []);
  assert.deepEqual((await forward(read, "10 … AV, CA", false, 1)).results, []);
});
