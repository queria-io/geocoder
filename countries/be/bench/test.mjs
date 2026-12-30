import assert from "node:assert/strict";
import { score, summarize } from "./score.mjs";
const target = { latitude: 50, longitude: 4, municipality: "M", region: "R" };
const hit = { ...target, codes: { municipality_id: "M", region_code: "R" } };
const metrics = summarize([
  score(target, []),
  score(target, [hit]),
  score(target, [{ ...hit, longitude: 5 }, hit]),
]);
assert.equal(metrics.within100_all, 1 / 3);
assert.equal(metrics.within100_answered, 0.5);
assert.equal(metrics.top3_all, 2 / 3);
assert.equal(metrics.over1000_all, 1 / 3);
