import { test } from "node:test";
import assert from "node:assert/strict";
import { house, designation } from "../src/house.mjs";
import { parseUnit } from "../src/postal.mjs";

test("preserve number suffix, saint and directions", () => {
  const s = "12A St Example Rd, North Example, XX1 1AA, UK";
  assert.equal(house(s, parseUnit(s)).k, "12A ST EXAMPLE ROAD");
  assert.deepEqual(designation("12A, St Example Road", "England", ""), {
    k: "12A ST EXAMPLE ROAD",
    locality: "",
  });
  assert.deepEqual(house("12A North Example Rd, Example", null), {
    k: "12A NORTH EXAMPLE ROAD",
    place: "EXAMPLE",
  });
});
test("do not infer a number from a flat, a range or a group designation", () => {
  for (const s of [
    "Flat 4, 12 Example Street, XX1 1AA",
    "12-14 Example Street, XX1 1AA",
    "12 Example Street",
    "12 Example Road, BT1 1AA",
    "PO Box 12, XX1 1AA",
  ])
    assert.equal(house(s, parseUnit(s)), null);
  for (const s of [
    "12 AND 14, EXAMPLE STREET",
    "12-14 EXAMPLE STREET",
    "12 EXAMPLE STREET AND RAILINGS",
  ])
    assert.equal(designation(s, "England", ""), null);
});
