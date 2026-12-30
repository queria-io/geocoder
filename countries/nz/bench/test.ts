import { test } from "node:test";
import assert from "node:assert/strict";
import { forward, reverse, type Site, type Read } from "../src/match";
const site: Site = [
  1,
  "2/8A",
  "Mōkau Example Road East",
  "Example",
  "Testville",
  "Example District",
  -40,
  175,
];
const read: Read = async (keys) => (keys.includes("n2/8a:moka") ? [site] : []);
test("unit syntax, accents, direction and postcode", async () => {
  const [r] = await forward(read, "Flat 2, 8A Mokau Example Rd East, Testville 0001 NZ", 1, true);
  assert.equal(r.codes?.address_id, 1);
  assert.deepEqual(await forward(read, "2/8A Mokau Example Rd West, Testville", 1, false), []);
  assert.deepEqual(await forward(read, "PO Box 8 Testville", 1, false), []);
  assert.deepEqual(await forward(read, "2/8A Mokau Example Rd East, Elsewhere", 1, false), []);
});
test("numbered autocomplete preserves competing sites", async () => {
  const r = await forward(
    async () => [site, [2, ...site.slice(1)] as Site],
    "2/8A Mokau Ex",
    1,
    false,
    true,
  );
  assert.equal(r.length, 1);
  assert.ok(r[0].ambiguous);
});
test("interpolation requires a unique local bracket and reports both IDs", async () => {
  const a: Site = [2, "6", ...site.slice(2)] as Site;
  const b: Site = [3, "10", ...site.slice(2)] as Site;
  const run = () =>
    forward(
      async (k) => (k.length === 2 ? [a, b] : []),
      "8 Mokau Example Road East Testville",
      1,
      false,
    );
  assert.equal((await run())[0].coordinates_level, "interpolated");
  b[6] += 1;
  assert.deepEqual(await run(), []);
});
test("nearby range and invalid batch inputs", async () => {
  assert.equal((await reverse(async () => [site], -40, 175, 1, false))[0].distance, 0);
  assert.deepEqual(await reverse(async () => [site], -41, 175, 1, false), []);
  const { default: app } = await import("../.cache/worker.mjs");
  for (const path of [
    "forward?address=a&limit=0",
    "forward?unknown=y",
    "reverse?latitude=91&longitude=0",
    "forward/batch?" + Array(26).fill("address=a").join("&"),
  ]) {
    const r = await app.fetch(new Request("https://local/v1/" + path), {});
    assert.equal(r.status, 400);
  }
});
test("spaced unit separators and letter suffixes require register evidence", async () => {
  const [r] = await forward(read, "2 - 8 A Mokau Example Road East Testville", 1, false);
  assert.equal(r.source_id, 1);
  assert.deepEqual(await forward(read, "2-8A Mokau Example Road East Testville", 1, false), []);
});
