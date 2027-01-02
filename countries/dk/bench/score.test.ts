import test from "node:test";
import assert from "node:assert/strict";
import { score } from "./score";
test("missing predictions and second-ranked hits", () => {
  const row = {
    street: "Synthetic",
    house_number: "7",
    postal_code: "9999",
    latitude: 55,
    longitude: 12,
    local_government_code: "0010",
    region: "R",
    source: "test",
    pattern: "test",
    address: "",
  };
  const hit = {
    ...row,
    match_level: "house_number",
    coordinates_level: "address_point",
    codes: row,
  };
  const s = score([row, row, row], [[hit], [], [{ ...hit, latitude: 56 }, hit]]).all;
  assert.equal(s.answer_rate, 2 / 3);
  assert.deepEqual(s.within100, { all: 1 / 3, answered: 0.5 });
  assert.equal(s.over1000.all, 1 / 3);
  assert.equal(s.top3.all, 2 / 3);
  assert.equal(s.top1.all, 1 / 3);
});
