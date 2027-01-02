import { test } from "node:test";
import assert from "node:assert/strict";
import { forward, type Read, type Row } from "../src/forward";

// Synthetic ranges around Manitowoc Public Library.
const address = "707 Quay Street, Manitowoc, WI 54220";
const side: Row = {
  kind: "range", key: "C:WI:54220:QUAY ST", region: "CW", zip: "54220",
  street: "Quay Street", provider: "County test data", id: "COUNTY:55071:1:2L",
  geoid: "55071", a: 701, b: 799, parity: "O", lat: 0, lng: 0,
  line: [[-87.66, 44.09], [-87.67, 44.09]],
};

async function lookup(rows: Row[], enabled = true, primary = false, query = address) {
  let calls = 0;
  const read: Read = async (region, keys) => {
    if (region === "CW") {
      calls++;
      return rows.filter((r) => keys.includes(r.key));
    }
    if (primary && region === "WI" && keys.includes("R:QUAY ST"))
      return [{ ...side, id: "1L", region, key: "R:QUAY ST" }];
    return [];
  };
  const response = await forward(read, query, true, 1, undefined, false, false, enabled);
  return { calls, hit: response.results[0] };
}

test("a unique same-ZIP county range fills a miss with source attribution", async () => {
  const { hit } = await lookup([side]);
  assert.equal(hit.evidence.source, side.provider);
  assert.equal(hit.evidence.id, side.id);
  assert.equal(hit.coordinates_level, "interpolated");
  assert.equal(hit.match_level, "house_number");
  assert.equal(hit.codes?.county_geoid, "55071");
});

test("county ranges require an explicit trial, a miss and unambiguous number coverage", async () => {
  assert.equal((await lookup([side], false)).calls, 0);
  assert.equal((await lookup([side], true, true)).calls, 0);
  assert.equal((await lookup([side], true, false, address.slice(0, -6))).calls, 0);
  assert.equal((await lookup([side, { ...side, id: "other" }])).hit, undefined);
  assert.equal((await lookup([{ ...side, parity: "E" }])).hit, undefined);
  assert.equal((await lookup([{ ...side, a: 709 }])).hit, undefined);
});

test("Wisconsin state trunk highway keys reuse existing point evidence", async () => {
  // Wild Rose State Fish Hatchery. The read is synthetic.
  const read: Read = async (region, keys) => {
    const key = "P:N5871 SR 22";
    if (region !== "WI" || !keys.includes(key)) return [];
    return [{ ...side, key, region, id: "hatchery", street: "State Highway 22",
      kind: "address", house: "N5871", zip: "54984", lat: 44.2, lng: -89.2 }];
  };
  const hit = await forward(read, "N5871 STH 22, Wild Rose, WI 54984", false, 1, undefined, false, false, true);
  assert.equal(hit.results[0]?.evidence.id, "hatchery");
});
