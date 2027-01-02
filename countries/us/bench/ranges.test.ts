import { test } from "node:test";
import assert from "node:assert/strict";
import { rangeProfile } from "./ranges.mjs";

test("count nested, repeated and partially overlapping reads in any order", () => {
  const p = rangeProfile();
  p.add("a", 8, 10);
  p.add("a", 0, 10);
  p.add("a", 2, 3);
  p.add("a", 8, 10);
  assert.deepEqual(p.summary(), { uniqueBytes: 18, repeatedBytes: 15 });
});

test("separate objects, gaps, adjacent reads and requests", () => {
  const p = rangeProfile();
  p.add("a", 0, 5);
  p.add("a", 5, 5);
  p.add("a", 20, 2);
  p.add("b", 0, 10);
  assert.deepEqual(p.summary(), { uniqueBytes: 22, repeatedBytes: 0 });
  assert.deepEqual(rangeProfile().summary(), { uniqueBytes: 0, repeatedBytes: 0 });
});
