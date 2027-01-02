import { test } from "node:test";
import assert from "node:assert/strict";
import { result, type Row } from "../src/forward";

const row: Row = {
  region: "WI", kind: "range", key: "R:TEST", id: "testR", house: "12",
  a: 10, b: 18, parity: "E", line: [], lat: 0, lng: 0.1,
  bounds: [{lo: 10, hi: 18, x: 0, y: 0, u: 0.004, v: 0, first_id: "a", last_id: "b"}],
};

test("Show both sources and retain interpolated precision", () => {
  const hit = result(row, true);
  assert.equal(hit.longitude, 0.001);
  assert.equal(hit.coordinates_level, "interpolated");
  assert.equal(hit.evidence.id, "testR");
  assert.deepEqual(hit.evidence.support?.ids, ["a","b"]);
});

test("Keep the road near either center, outside the gap or on opposite parity", () => {
  for (const change of [{lng: 0.005}, {house: "13"}, {house: "18"}, {house: "20"}, {bounds: undefined}]) {
    const input = { ...row, ...change };
    const hit = result(input, false);
    assert.equal(hit.longitude, input.lng);
    assert.equal(hit.evidence.support, undefined);
  }
});

test("NAD structure bounds preserve the road ID and identify both support points", () => {
  const bounds = [{ ...row.bounds![0], source: "NAD" as const }];
  const input = { ...row, bounds, lng: 0.002 };
  const hit = result(input, true);
  assert.equal(hit.longitude, 0.001);
  assert.equal(hit.coordinates_level, "interpolated");
  assert.equal(hit.evidence.id, row.id);
  assert.deepEqual(hit.evidence.support, {
    source: "NAD", ids: ["a", "b"], method: "interpolation_between_structures",
  });
  for (const house of ["10", "11", "18", "20"]) {
    assert.equal(result({ ...input, house }, true).evidence.support, undefined);
  }
});
