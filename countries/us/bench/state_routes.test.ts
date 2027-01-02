import assert from "node:assert/strict";
import test from "node:test";
import { forward, type Read, type Row } from "../src/forward";
import { stateRoutePoints } from "../src/state-routes";
import { street } from "../src/parse";

test("state spelling groups use normalized point keys and preserve suffixes", () => {
  for (const [state, input, expected] of [
    ["IA", "IA-92", "IOWA STATE HIGHWAY 92"],
    ["IL", "IL-17", "STATE RT 17"],
    ["IN", "SR 46", "STATE ROAD 46"],
    ["KS", "KS-10", "KS HIGHWAY 10"],
    ["KY", "KY 8", "STATE ROUTE 8"],
    ["MO", "STATE RT 5", "SR 5"],
    ["NM", "NM-14", "STATE ROAD 14"],
    ["OH", "OH-32", "ST RTE 32"],
    ["OK", "STATE ROAD 9", "SR 9"],
    ["TN", "STATE RT 11", "SR 11"],
    ["TX", "SH 16", "STATE HIGHWAY 16"],
    ["TX", "FM 1960", "FARM TO MARKET 1960"],
    ["VT", "VT-100A", "VT ROUTE 100A"],
    ["WI", "STH 22 W", "STATE HIGHWAY 22 W"],
    ["WV", "SR 2", "STATE ROAD 2"],
  ]) {
    const names = stateRoutePoints(street(input), state);
    assert.ok(names.includes(street(expected)), state);
    assert.ok(!names.includes(street(input)));
  }
});

test("a number never joins different route authorities", () => {
  for (const input of ["US 22", "I 22", "CR 22", "HWY 22", "KY-22", "Old SH 22", "22nd St", "Farm to Market Rd 22"])
    assert.deepEqual(stateRoutePoints(street(input), "TX"), []);
  assert.deepEqual(stateRoutePoints("FM 22", "TX"), ["FARM TO MARKET 22"]);
  assert.deepEqual(stateRoutePoints("STH 22", "OH"), []);
  assert.deepEqual(stateRoutePoints("STATE RD 22", "NC"), []);
});

test("Wild Rose State Fish Hatchery requires a unique point, state and ZIP", async () => {
  const query = "N5871 STH 22, Wild Rose, WI 54984";
  async function lookup(keys: string[], zip = "54984", input = query) {
    const read: Read = async (region, wanted) => region !== "WI" ? [] :
      keys.filter((k) => wanted.includes("P:N5871 " + k)).map((k) => ({
        key: "P:N5871 " + k, id: k, region, house: "N5871", kind: "address",
        street: k, lat: 44.2, lng: -89.2, zip,
      } as Row));
    return (await forward(read, input, false, 1)).results[0];
  }
  assert.equal((await lookup(["SR 22"])).evidence.strategy, "state_route_point");
  assert.equal((await lookup(["STH 22", "SR 22"])).evidence.id, "STH 22");
  assert.equal(await lookup(["SR 22", "STATE RD 22"]), undefined);
  assert.equal(await lookup(["SR 22"], "54985"), undefined);
  assert.equal(await lookup(["SR 22"], "54984", query.slice(0, -6)), undefined);
});

test("a same-ZIP alias can refine an interpolation without an extra read", async () => {
  const query = "N5871 STH 22, Wild Rose, WI 54984";
  let stateReads = 0;
  const read: Read = async (region, keys) => {
    if (region === "WI") {
      stateReads++;
      assert.ok(keys.includes("P:N5871 SR 22"));
      return [{ key: "P:N5871 SR 22", id: "hatchery", region, house: "N5871",
        kind: "address", street: "State Highway 22", lat: 44.2, lng: -89.2, zip: "54984" } as Row];
    }
    if (region === "GX") return [{
      key: "G:WI:N:STH 22", id: "1L", region, prefix: "N", street: "STH 22",
      kind: "range", a: 5801, b: 5899, parity: "O", zip: "54984",
      line: [[-89.2, 44.2], [-89.21, 44.2]],
    } as Row];
    return [];
  };
  const hit = await forward(read, query, true, 1);
  assert.equal(hit.results[0].evidence.id, "hatchery");
  assert.equal(stateReads, 1);
});
