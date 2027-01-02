import assert from "node:assert/strict";
import { score } from "./score";
const ref = {
  latitude: -15,
  longitude: -48,
  address: "fixture",
  kind: "fixture",
  state: "DF",
  code: "x",
  postal_code: "00000000",
  source: "synthetic",
};
const point = { ...ref, match_level: "place", coordinates_level: "place" };
const stats = score([
  { ref, results: [point] },
  { ref, results: [] },
  { ref, results: [{ ...point, latitude: -16 }, point] },
]);
assert.equal(stats.within100, 1 / 3);
assert.equal(stats.over1000_answered, 0.5);
assert.equal(stats.top3, 2 / 3);
assert.equal(stats.p50, 0);
assert.equal(score([{ ref, results: [] }]).p50, null);
