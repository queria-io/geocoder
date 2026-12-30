import { test } from "node:test";
import assert from "node:assert/strict";
import { routePointNames, street } from "../src/parse";
import { forward, type Read } from "../src/forward";

test("state names preserve jurisdiction, number suffix and direction", () => {
  const name = street("North Carolina Highway 1A West");
  assert.deepEqual(routePointNames(name, "NC"), ["SR 1A W"]);
  assert.deepEqual(routePointNames(name, "SC"), []);
  assert.deepEqual(routePointNames(street("New York Route 9"), "NY"), ["SR 9"]);
  assert.deepEqual(routePointNames(street("US Highway 9"), "NY"), []);
});

test("a county designation retains its compass and letter", () => {
  assert.deepEqual(routePointNames(street("North County Road W"), "WI"),
    ["N CR W", "N COUNTY HWY W", "N CTH W"]);
  assert.deepEqual(routePointNames(street("Circle W"), "WI"), []);
});

test("postal evidence can support just one literal point", async () => {
  const run = (copies: number, zips = ["20500"]) => {
    const read: Read = async (region, keys) => {
      if (region === "US") return zips.map((zip) => ({
        kind: "postal_city", key: "C:WASHINGTON", id: "ZBP23:test", st: "DC", zip,
      }));
      const key = "P:1600 PENNSYLVANIA AVE NW";
      if (region !== "DC" || !keys.includes(key)) return [];
      return Array.from({ length: copies }, (_, i) => ({
        kind: "address", key, id: String(i), lat: 0, lng: 0, zip: "20500",
      }));
    };
    return forward(read, "1600 Pennsylvania Ave NW, Washington, DC", true, 1, async () => ({}));
  };
  const [hit] = (await run(1)).results;
  assert.equal(hit.evidence.strategy, "postal_city_point");
  assert.equal(hit.evidence.postal_id, "ZBP23:test");
  assert.deepEqual((await run(2)).results, []);
  assert.deepEqual((await run(1, ["20500", "20001"])).results, []);
  assert.deepEqual((await run(1, ["20001"])).results, []);
});
