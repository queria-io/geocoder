import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAxis } from "../src/axis";

function side(lat: number, line: [number, number][] = [[0, 0], [0, 1]]) {
  return { score: 1, r: { kind: "range", lat, lng: 0, line, axes: { N: [0.01, 0], W: [-0.01, 0] } } };
}

test("a consistent alternative wins without moving either candidate", () => {
  const rows = [side(0), side(0.1)];
  checkAxis(rows, "10N");
  assert.ok(rows[0].score < rows[1].score);
  assert.equal(rows[0].r.lat, 0);
});
test("use the sole crossing and leave ambiguous lines alone", () => {
  const row = side(0, [[0, 0], [-1, 0]]);
  checkAxis([row], "10W");
  assert.equal(row.r.lng, -0.1);
  const bend = side(0, [[0, 0], [0, 1], [1, 0]]);
  checkAxis([bend], "10N");
  assert.equal(bend.r.lat, 0);
});
test("unconfigured ranges, point candidates and unrelated suffixes are unchanged", () => {
  const row = side(0);
  checkAxis([row], "10A");
  checkAxis([row, {...row, r: {...row.r, axes: undefined}}], "10N");
  checkAxis([row, {...row, r: {...row.r, kind: "address"}}], "10N");
  assert.deepEqual(row, side(0));
});
