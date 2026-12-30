import { test } from "node:test";
import assert from "node:assert/strict";
import { currentCommune } from "./commune";
test("only documented Guadeloupe transitions are equivalent", () => {
  for (const [a, b] of [
    ["97123", "97701"],
    ["97127", "97801"],
  ]) {
    assert.equal(currentCommune(a), b);
    assert.equal(currentCommune(b), b);
  }
  assert.notEqual(currentCommune("97127"), currentCommune("97117"));
  assert.equal(currentCommune(undefined), undefined);
});
