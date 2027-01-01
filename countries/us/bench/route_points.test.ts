import { directionNames } from "../src/relax";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fractionalStreet, routePointNames, street } from "../src/parse";
import { forward, type Read } from "../src/forward";

test("state names preserve jurisdiction, number suffix and direction", () => {
  const name = street("North Carolina Highway 1A West");
  assert.deepEqual(routePointNames(name, "NC"), ["SR 1A W"]);
  assert.deepEqual(routePointNames(name, "SC"), []);
  assert.deepEqual(routePointNames(street("New York Route 9"), "NY"), ["SR 9"]);
  assert.deepEqual(routePointNames(street("US Highway 9"), "NY"), ["UNITED STATES HWY 9"]);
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

test("route variants preserve leading directions and historical names", () => {
  const forms = (name: string) => routePointNames(street(name), "NC");
  assert.deepEqual(forms("North North Carolina Highway 1"), [street("North State Highway 1")]);
  assert.deepEqual(forms("North Carolina Highway 1"), ["SR 1"]);
  assert.deepEqual(forms("North South Carolina Highway 1"), []);
  assert.deepEqual(forms("NC Hwy 1A East"), ["SR 1A E", street("NC 1A Highway East")]);
  assert.deepEqual(forms("Old US 1 South"), [street("Old United States Highway 1 South")]);
  assert.deepEqual(forms("West US 1"), [street("West United States Highway 1")]);
  assert.deepEqual(forms("1 East"), []);
});

test("an area hint recovers one parcel without displacing an existing match", async () => {
  const run = (count: number, range: boolean) => {
    const read: Read = async (region, keys) => {
      if (region !== "DC") return [];
      const key = "P:1600 PENNSYLVANIA AVE NW";
      const rows: any[] = keys.includes(key) ? Array.from({ length: count }, (_, i) => ({
        kind: "address", key, id: String(i), lat: 0, lng: 0, pointLevel: "parcel",
        areaCity: "Washington",
      })) : [];
      if (range && keys.includes("R:PENNSYLVANIA AVE NW"))
        rows.push({ kind: "range", key: "R:PENNSYLVANIA AVE NW", id: "road",
          a: 1500, b: 1700, zip: "20500", line: [[0, 0], [1, 1]] });
      return rows;
    };
    return forward(read, "1600 Pennsylvania Ave NW, Washington, DC 20500", true, 1, async () => ({}));
  };
  const [parcel] = (await run(1, false)).results;
  assert.equal(parcel.evidence.strategy, "area_city_parcel");
  assert.equal(parcel.codes?.zip_code, undefined);
  assert.deepEqual((await run(2, false)).results, []);
  assert.equal((await run(1, true)).results[0].evidence.id, "road");
});

test("a mixed-number street retains its numerator, denominator and type", () => {
  assert.equal(fractionalStreet("4 3 8 AVE"), "4 3/8 AVE");
  assert.equal(fractionalStreet("4 1 2 ST"), "4 1/2 ST");
  for (const direction of ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]) {
    assert.equal(fractionalStreet("4 1 2 ST " + direction), "4 1/2 ST " + direction);
  }
  assert.equal(fractionalStreet("4 1 2 AVE NW"), "4 1/2 AVE NW");
  for (const road of ["4 1/2 ST", "4 2 1 ST", "4 1 0 ST", "4 1 2 HWY", "4 1 2 ST NN", "4 2 1 AVE NW"])
    assert.equal(fractionalStreet(road), undefined);
});

test("fractional street keys preserve compound numbers and ordinal endings", () => {
  assert.equal(fractionalStreet("1 2 ST"), "1/2 ST");
  assert.equal(fractionalStreet("7 1 2 8 3 4 AVE"), "7 1/2 8 3/4 AVE");
  assert.equal(fractionalStreet("7 1 2 8TH ST"), "7 1/2 8TH ST");
  assert.equal(fractionalStreet("7 1 2 8 4 3 ST"), undefined);
});

test("an omitted compass must identify only one point across both ends", async () => {
  const run = async (roads: string[], city = "Washington") => {
    const read: Read = async (region, keys) => region !== "DC" ? [] :
      roads.map((road) => ({
        key: "P:1600 " + road, id: road, kind: "address", city, lat: 0, lng: 0,
      })).filter((r) => keys.includes(r.key));
    return (await forward(read, "1600 Pennsylvania Ave, Washington, DC", true, 1, async () => ({}))).results;
  };
  const road = "PENNSYLVANIA AVE NW";
  assert.equal((await run([road]))[0].evidence.strategy, "unique_city_direction");
  assert.deepEqual(await run([road, "SE PENNSYLVANIA AVE"]), []);
  assert.deepEqual(await run([road], "Other"), []);
  assert.equal((await run([road, "PENNSYLVANIA AVE"]))[0].evidence.id, "PENNSYLVANIA AVE");
});

test("numbered streets keep their number and type in both compass positions", () => {
  const names = directionNames("5TH ST");
  assert.equal(names.length, 16);
  assert.ok(names.includes("5TH ST S"));
  assert.ok(names.includes("N 5TH ST"));
  assert.ok(directionNames("5 AVE").includes("5 AVE SW"));
  for (const road of ["5TH ST E", "S 5TH ST", "US 5", "5 1/2 ST", "5 2 AVE"])
    assert.deepEqual(directionNames(road), []);
});

test("lettered county highway aliases retain the whole designation", () => {
  assert.deepEqual(routePointNames(street("County Road AB"), "WI"), ["COUNTY HWY AB", "CTH AB"]);
  assert.deepEqual(routePointNames(street("County Highway N"), "WI"), ["CR N", "CTH N"]);
  assert.deepEqual(routePointNames("CTH W", "WI"), ["CR W", "COUNTY HWY W"]);
  assert.deepEqual(routePointNames("CIRCLE N", "WI"), []);
});

test("an omitted direction cannot choose between opposite numbered streets", async () => {
  const read: Read = async (region, keys) => region !== "NY" ? [] :
    ["N", "S"].map((d) => ({
      key: "P:476 5TH AVE " + d, id: d, kind: "address", city: "New York", lat: 0, lng: 0,
    })).filter((r) => keys.includes(r.key));
  const answer = await forward(read, "476 5th Ave, New York, NY", true, 1, async () => ({}));
  assert.deepEqual(answer.results, []);
});

test("expanded numbered routes only recover a unique point in the supplied ZIP", async () => {
  const forms = (name: string) => routePointNames(street(name), "OH");
  assert.deepEqual(forms("Township Road 7A East"), ["TR 7A E"]);
  assert.deepEqual(forms("United States Route 7"), ["US 7"]);
  assert.deepEqual(forms("Township Road West"), []);
  assert.deepEqual(forms("Township 7"), []);
  const run = (zips: string[]) => {
    const key = "P:1 TR 7";
    const read: Read = async (region, keys) => region === "OH" && keys.includes(key)
      ? zips.map((zip, i) => ({ kind: "address", id: String(i), key, zip, lat: 0, lng: 0 }))
      : [];
    return forward(read, "1 Township Road 7, Example, OH 00001", true, 1, async () => ({}));
  };
  assert.equal((await run(["00001"])).results[0].evidence.strategy, "route_point");
  assert.deepEqual((await run(["00002"])).results, []);
  assert.deepEqual((await run(["00001", "00001"])).results, []);
});

test("a ZIP alone can verify one complete fractional street point", async () => {
  // Reserved ZIP and synthetic key to exercise parsing without a real site.
  const run = async (copies: number, zip = "00000", direction = "NE") => {
    const key = "P:0 4 1/2 ST NE";
    const read: Read = async (region, keys) =>
      region === "MN" && keys.includes(key)
        ? Array.from({ length: copies }, (_, i) => ({
            kind: "address", key, id: String(i), lat: 0, lng: 0, zip,
          }))
        : [];
    return (await forward(read, `0 4 1 2 ST ${direction}, MN 00000`, true, 1)).results;
  };
  assert.equal((await run(1))[0]?.evidence.strategy, "fractional_street_point");
  assert.deepEqual(await run(2), []);
  assert.deepEqual(await run(1, "00001"), []);
  assert.deepEqual(await run(1, "00000", "NW"), []);
});
