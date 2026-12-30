import { test } from "node:test";
import assert from "node:assert/strict";
import { payload } from "../src/payload";

test("preserve object snapshots including catalog and measure rows", () => {
  for (const kind of ["address", "range", "street", "place_bounds"]) {
    const row = { kind, id: "fixture" };
    assert.deepEqual(payload(JSON.stringify(row)), row);
  }
});

test("preserve address evidence and optional fields in compact snapshots", () => {
  const point = ["P1", "fixture", "1600", "Pennsylvania Ave NW", "20500",
    "Washington", null, null, "District of Columbia", 38.8977, -77.0365,
    "fixture provider", "fixture placement", "Washington", "parcel", "fixture source"];
  assert.deepEqual(payload(JSON.stringify(point)), {
    kind: "address", id: "fixture", house: "1600", street: "Pennsylvania Ave NW",
    zip: "20500", city: "Washington", postal: null, urb: null, county: "District of Columbia",
    lat: 38.8977, lng: -77.0365, provider: "fixture provider", placement: "fixture placement",
    areaCity: "Washington", pointLevel: "parcel", pointSource: "fixture source",
  });
});

test("preserve descending roads, geometry and supporting observations", () => {
  const line = [[-77, 38], [-77, 39]];
  const bounds = [{ lo: 2, hi: 8, first_id: "a", last_id: "b" }];
  const roofs = [[-77, 38, 0, "fixture"]];
  const range = ["R1", "fixture", "Test", "00123", 8, 2, "E", line, "00001", bounds, roofs];
  assert.deepEqual(payload(JSON.stringify(range)), {
    kind: "range", id: "fixture", street: "Test", zip: "00123", a: 8, b: 2,
    parity: "E", line, geoid: "00001", bounds, roofs,
  });
});

test("reject unknown versions and incomplete arrays", () => {
  for (const row of [["R2"], ["P1"], ["R1"], []])
    assert.throws(() => payload(JSON.stringify(row)), /Unsupported US index payload/);
});
