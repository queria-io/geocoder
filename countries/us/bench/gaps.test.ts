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

test("a shared city cannot override an explicit ZIP for a local interval", async () => {
  const query = async (zip: string, suffix = " 20500", city = "WASHINGTON", id = "PAIR|LOCAL:p|LOCAL:q|SITE") => {
    const read: Read = async (region, keys) => {
      const key = keys.find(k => k.startsWith("R:"));
      if (region !== "DC" || !key) return [];
      return [{
        region, key, kind: "range", street: "Pennsylvania Ave NW", zip,
        city, id, provider: "Test",
        parity: "E", a: 1598, b: 1602, line: [[-77.037, 38.897], [-77.035, 38.897]],
      }];
    };
    return (await forward(read, "1600 Pennsylvania Ave NW, Washington, DC" + suffix, true, 1)).results;
  };
  assert.equal((await query("20500"))[0].evidence.source, "Test");
  assert.deepEqual(await query("20001"), []);
  const [hit] = await query("20500", "");
  assert.equal(hit.coordinates_level, "interpolated");
  assert.equal(hit.evidence.id, "PAIR|LOCAL:p|LOCAL:q|SITE");
  assert.deepEqual(await query("20500", "", "OTHER"), []);
  assert.deepEqual(await query("20500", "", "WASHINGTON", "PAIR|p|q|NAD"), []);
});

test("shorter site intervals rank first without hiding ZIP ambiguity", async () => {
  const read: Read = async (region, keys) => {
    const key = keys.find(k => k.startsWith("R:"));
    if (region !== "DC" || !key) return [];
    const common = {
      region, key, kind: "range", street: "Pennsylvania Ave NW",
      city: "WASHINGTON", parity: "E", a: 1598, b: 1602, provider: "Test",
    };
    return [
      { ...common, id: "PAIR|a|b|SITE", zip: "20001", line: [[-77.04, 38.897], [-77.032, 38.897]] },
      { ...common, id: "PAIR|c|d|SITE", zip: "20500", line: [[-77.037, 38.897], [-77.035, 38.897]] },
    ];
  };
  const address = "1600 Pennsylvania Ave NW, Washington, DC";
  const hits = await forward(read, address, true, 2);
  assert.equal(hits.ambiguous, true);
  assert.deepEqual(hits.results.map(h => h.evidence.id), ["PAIR|c|d|SITE", "PAIR|a|b|SITE"]);
  const explicit = await forward(read, address + " 20001", true, 2);
  assert.deepEqual(explicit.results.map(h => h.evidence.id), ["PAIR|a|b|SITE"]);
});
