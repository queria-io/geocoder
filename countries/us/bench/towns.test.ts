import assert from "node:assert/strict";
import { test } from "node:test";
import { forward, type Read } from "../src/forward";

// Exercise boundary evidence using a public landmark and synthetic metadata.
const query = async (kind: string, civicTown?: string, paired = false) => {
  const read: Read = async (region, keys) => {
    const key = keys.find(k => k.startsWith(kind === "address" ? "P:" : "R:"));
    if (region !== "DC" || !key) return [];
    return [{
      region, key, kind, street: "Pennsylvania Ave NW", zip: "20001",
      city: "OTHER", civicTown, townGeoid: civicTown ? "test" : undefined,
      id: paired ? "PAIR|LOCAL:p|LOCAL:q|SITE" : "test", lat: 38.897, lng: -77.036,
      parity: "E", a: 1598, b: 1602, line: [[-77.037, 38.897], [-77.035, 38.897]],
    }];
  };
  return (await forward(read, "1600 Pennsylvania Ave NW, Washington, DC 20500", true, 1)).results;
};
for (const kind of ["range", "address"]) {
  test("subdivision evidence preserves the source ZIP for " + kind, async () => {
    const [hit] = await query(kind, "WASHINGTON");
    assert.equal(hit.evidence.strategy, "town_boundary");
    assert.equal(hit.evidence.town_id, "test");
    assert.equal(hit.codes?.zip_code, "20001");
    assert.deepEqual(await query(kind, "OTHER"), []);
    assert.deepEqual(await query(kind), []);
  });
}
test("town evidence cannot override a site interval ZIP", async () => {
  assert.deepEqual(await query("range", "WASHINGTON", true), []);
});
