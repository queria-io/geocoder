import { test } from "node:test";
import assert from "node:assert/strict";
import { postal } from "../src/postal.mjs";
import { score } from "./score.mjs";
test("restrict postal evidence", () => {
  for (const q of ["xx1 1aa", "XX11AA, UK", "XX1 1AA."]) assert.equal(postal(q), "XX11AA");
  for (const q of [
    "PO Box XX1 1AA",
    "BT1 1AA",
    "XX1 1AA XX1 2AA",
    "XX1 1AA FR",
    "Freepost XX1 1AA",
  ])
    assert.equal(postal(q), null);
});
test("keep abstentions and rank separate", () => {
  const gold = { latitude: 53, longitude: 0, lad: "A" };
  const miss = { gold, results: [] };
  const r = score(
    [
      miss,
      { gold, results: [{ ...gold, latitude: 55, lad: "B" }, gold] },
      { gold, results: [gold] },
    ],
    (a, b, c) => Math.abs(a - c) * 1000,
  );
  assert.equal(r.coverage, 2 / 3);
  assert.equal(r.within[100].answered, 1 / 2);
  assert.equal(r.over1000.all, 1 / 3);
  assert.deepEqual(r.topK100, [1 / 3, 2 / 3, 2 / 3]);
  assert.equal(score([miss], () => 0).median, null);
  assert.throws(() => score([], () => 0));
});

import { parseUnit, agrees } from "../src/postal.mjs";
test("check explicit country suffixes", () => {
  const unit = parseUnit("XX1 1AA, Cymru, UK");
  assert.equal(agrees(unit, "Wales"), true);
  assert.equal(agrees(unit, "England"), false);
  assert.equal(agrees(parseUnit("XX1 1AA, Alba"), "Scotland"), true);
  assert.equal(parseUnit("XX1 1AA, Wales, Scotland"), null);
});
