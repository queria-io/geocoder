import test from "node:test";
import assert from "node:assert/strict";
import { direct } from "./direct";
const get = async (path: string) => {
  const res = await direct("http://local/v1/" + path, {});
  assert.equal(res.status, 200);
  return res.json();
};
test("Hamburg estimates require an explicit request and remain street-level", async () => {
  const { readFileSync } = await import("node:fs");
  const dev = JSON.parse(readFileSync(".cache/front-dev.json", "utf8"));
  const found = new Set<string>();
  for (const r of dev) {
    const path = (zip = "", suffix = "") =>
      "forward?address=" +
      encodeURIComponent(
        r.street + " " + r.number + suffix + ", " + zip + "Hamburg",
      );
    const hit = (await get(path() + "&fallback=street")).results[0];
    if (!hit?.estimated) continue;
    assert.equal(hit.match_level, "street");
    assert.ok(hit.support_ids.length >= 1);
    assert.ok(hit.support_ids.every((id: string) => id.startsWith("HH:")));
    assert.equal((await get(path())).results.length, 0);
    assert.equal(
      (await get(path("10115 ") + "&fallback=street")).results.length,
      0,
    );
    assert.equal(
      (await get(path("", "z") + "&fallback=street")).results.length,
      0,
    );
    found.add(hit.coordinates_level);
    if (found.size === 2) break;
  }
  assert.deepEqual(found, new Set(["interpolated", "address_cluster"]));
});
