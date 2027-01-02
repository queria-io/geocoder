import { test } from "node:test";
import assert from "node:assert/strict";
import { profileFamilies } from "./families";

test("count range bytes once and distinct matched keys separately from rows", async () => {
  const p = profileFamilies({
    async get(path) {
      if (path === "missing") return null;
      return { arrayBuffer: async () => new ArrayBuffer(0) };
    },
  });
  const read = p.wrap(async (region, keys, house) => {
    assert.equal(house, "1600");
    await p.bucket.get("manifest");
    await p.bucket.get("missing", { range: { offset: 0, length: 99 } });
    const length = region === "US" ? 30 : keys[0].startsWith("P:") ? 20 : 10;
    await p.bucket.get("block", { range: { offset: 5, length } });
    return [{ key: keys[0] }, { key: keys[0] }];
  });
  await Promise.all([
    read("DC", ["P:fixture", "P:fixture", "P:empty", "R:fixture"], "1600"),
    read("US", ["C:fixture"], "1600"),
  ]);
  const totals = p.summary();
  assert.deepEqual(totals.point, {
    calls: 1, keys: 2, matchedKeys: 1, rows: 2, reads: 1, bytes: 20,
  });
  assert.equal(totals.catalog.bytes, 30);
  assert.equal(totals.road.bytes, 10);
  assert.ok(!JSON.stringify(totals).includes("fixture"));
});
