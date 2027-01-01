import assert from "node:assert/strict";
import { test } from "node:test";
import { forward, type Read } from "../src/forward";

test("point intervals interpolate numbers but do not displace street fallback", async () => {
  const query = async (covers: boolean, includeStreet: boolean) => {
    const read: Read = async (region, keys) => {
      if (region !== "DC") return [];
      const key = keys.find(k => k.startsWith("R:"));
      if (!key) return [];
      const common = {
        region, key, kind: "range", street: "Pennsylvania Ave NW", zip: "20500",
        parity: "E", a: 1602, b: 1606, line: [[-77.036, 38.897], [-77.035, 38.897]],
      };
      return [
        { ...common, id: "PAIR|p|q|NAD", provider: "USDOT NAD r24",
          a: covers ? 1598 : 1602, line: [[-77.056, 38.897], [-77.055, 38.897]] },
        ...(includeStreet ? [{ ...common, id: "1L" }] : []),
      ];
    };
    return (await forward(read, "1600 Pennsylvania Ave NW, Washington, DC 20500", true, 1)).results;
  };
  const [point] = await query(true, true);
  assert.equal(point.coordinates_level, "interpolated");
  assert.equal(point.evidence.source, "USDOT NAD r24");
  const [street] = await query(false, true);
  assert.equal(street.coordinates_level, "street");
  assert.equal(street.evidence.source, "ADDRFEAT");
  assert.deepEqual(await query(false, false), []);
});
