import { test } from "node:test";
import assert from "node:assert/strict";
import { expand } from "../src/relax";
import { forward, type Read } from "../src/forward";
import { parse } from "../src/parse";

const office = "1200 New Jersey Avenue SE, Washington, DC 20590";
const primary = {
  kind: "address",
  id: "example",
  region: "DC",
  house: "1200",
  street: "New Jersey Avenue SE",
  zip: "20590",
  lat: 38.8759,
  lng: -77.0033,
};
const target = "P:1200 NEW JERSEY AVE SE";
function data(row = primary): Read {
  return async (region, keys) => {
    if (region === "US")
      return [{ id: "20590", kind: "zcta", region, lat: 38.8759, lng: -77.0033 }];
    if (region === "LX") return [{ names: [primary.street] }];
    return keys.includes(target) ? [{ ...row, key: target }] : [];
  };
}
test("Retain the local street when one letter is missing", async () => {
  const result = await forward(data(), office.replace("Jersey", "Jersy"), false, 1);
  assert.equal(result.results[0].evidence.strategy, "zip_street_variant");
  assert.equal(result.results[0].coordinates_level, "address");
});
test("A variant still requires postal evidence", async () => {
  const result = await forward(
    data({ ...primary, zip: "" }),
    office.replace("Jersey", "Jersy"),
    false,
    1,
  );
  assert.deepEqual(result.results, []);
});
test("An unresolved number never silently becomes a postal point", async () => {
  const none: Read = async (region, keys) => (region === "US" ? data()(region, keys) : []);
  assert.deepEqual((await forward(none, office, false, 1)).results, []);
  assert.equal(
    (await forward(none, office, false, 1, undefined, true)).results[0].match_level,
    "zcta",
  );
  assert.equal((await forward(none, "20590", false, 1)).results[0].match_level, "zcta");
});
test("Do not silently change route identifiers", () => {
  assert.deepEqual(expand("US 1", ["US Highway 11", "US Highway 2", "State Route 1"]), []);
  assert.equal(expand("SR 1", ["State Road 1"])[0][0], "STATE RD 1");
});
test("Grid range matching preserves prefixes and descending parity", async () => {
  // An abstract number fixture, not a postal address.
  const read: Read = async (region, keys) =>
    region === "GX" && keys.includes("G:NY:12-:…")
      ? [
          {
            kind: "range",
            prefix: "12-",
            key: "G:NY:12-:…",
            id: "side",
            a: 40,
            b: 20,
            parity: "E",
            line: [
              [0, 0],
              [2, 0],
            ],
          },
        ]
      : [];
  const lookup = (s: string) => forward(read, s + " …, NY", false, 1);
  const hit = (await lookup("12-30")).results[0];
  assert.equal(hit.longitude, 1);
  assert.equal(hit.coordinates_level, "interpolated");
  assert.equal(hit.match_level, "house_number");
  assert.equal((await lookup("13-30")).results.length, 0);
  assert.equal((await lookup("12-31")).results.length, 0);
  assert.equal(parse("W123N456 …").house, "W123N456");
});
test("A place boundary breaks a tie without excluding postal aliases", async () => {
  const read: Read = async (region, keys) =>
    region === "DC" && keys.includes(target)
      ? ["a", "b"].map((id, i) => ({ ...primary, id, key: target, lat: primary.lat + i / 1000 }))
      : [];
  const result = await forward(read, office, false, 2, async (lat) => ({
    place: lat > primary.lat ? "Washington" : undefined,
  }));
  assert.equal(result.results[0].evidence.id, "b");
  assert.equal(result.ambiguous, true);
});
test("Keep grid separators distinct from fractions and highway initials", () => {
  assert.equal(parse("12-1/2 …").house, "12 1/2");
  assert.equal(parse("12 - 34 …").house, "12-34");
  assert.equal(parse("W 123N456 …").house, "W123N456");
  assert.equal(expand("U S 1", ["US Highway 1"])[0][0], "US 1");
});

test("a unique grid suffix keeps the source point without claiming a full number", async () => {
  const run = (count: number, house = "7") => {
    const key = "H:NY:00001:7 EXAMPLE ST";
    const read: Read = async (region, keys) => region === "GX" && keys.includes(key)
      ? Array.from({ length: count }, (_, i) => ({
        kind: "address", id: String(i), st: "NY", key, zip: "00001",
        house: "12-07", street: "Example St", lat: 0, lng: 0,
      })) : [];
    return forward(read, house + " Example St, Example, NY 00001", true, 1, async () => ({}));
  };
  const [hit] = (await run(1, "07")).results;
  assert.equal(hit.evidence.strategy, "unique_grid_suffix");
  assert.equal(hit.coordinates_level, "address");
  assert.equal(hit.match_level, "street");
  assert.match(hit.matched_address, /^12-07 /);
  assert.deepEqual((await run(2)).results, []);
  assert.deepEqual((await run(1, "13-07")).results, []);
});

test("retain type words inside a longer street name only with explicit ZIP evidence", () => {
  assert.deepEqual(expand("PARK RUN", ["Park Run Lane"]), [["PARK RUN LN", 1]]);
  assert.deepEqual(expand("PARK RUN", ["Park Run Lane"], "VA", true), []);
  assert.deepEqual(expand("PARK TRAILS", ["Park Trail"]), [["PARK TRL", 0]]);
  assert.deepEqual(expand("US 1", ["US 10 Lane"]), []);
});

test("Parcel vocabulary keeps the number and ZIP and never requests a variant range", async () => {
  const parcel = (zip: string): Read => async (region, keys) => {
    if (region === "LX") return [{ parcelNames: [primary.street] }];
    assert.ok(!keys.includes("R:NEW JERSEY AVE SE"));
    return data({ ...primary, zip })(region, keys);
  };
  const joined = office.replace("New Jersey", "NewJersey");
  const match = await forward(parcel("20590"), joined, false, 1);
  assert.equal(match.results[0].evidence.strategy, "zip_street_variant");
  assert.deepEqual((await forward(parcel(""), joined, false, 1)).results, []);
  const typo = office.replace("Jersey", "Jersy");
  assert.deepEqual((await forward(parcel("20590"), typo, false, 1)).results, []);
});

test("a literal grid suffix precedes vocabulary expansion but follows a full point", async () => {
  const line = "7 Example St, Example, NY 00001";
  const point = { kind: "address", id: "literal", st: "NY", zip: "00001",
    house: "7", street: "Example St", lat: 0, lng: 0 };
  for (const exact of [false, true]) {
    const read: Read = async (region, keys) => {
      if (exact && region === "NY" && keys.includes("P:7 EXAMPLE ST"))
        return [{ ...point, key: "P:7 EXAMPLE ST" }];
      if (region === "GX" && keys.includes("H:NY:00001:7 EXAMPLE ST"))
        return [{ ...point, id: "grid", house: "12-07", key: "H:NY:00001:7 EXAMPLE ST" }];
      assert.notEqual(region, "LX");
      return [];
    };
    const [hit] = (await forward(read, line, true, 1)).results;
    assert.equal(hit.evidence.id, exact ? "literal" : "grid");
    assert.equal(hit.match_level, exact ? "house_number" : "street");
  }
});

test("adjacent postal evidence requires a unique literal point and a matching city", async () => {
  const run = (count: number, city: string, linked = true) => {
    const read: Read = async (region, keys) => {
      const key = "P:7 EXAMPLE ST";
      if (region === "NY" && keys.includes(key))
        return Array.from({ length: count }, (_, i) => ({
          key, kind: "address", zip: "00002", id: String(i), house: "7", street: "Example St",
          city: "Other", lat: 0, lng: 0,
        }));
      if (linked && region === "US" && keys.includes("N:NY:00001:00002"))
        return [{ key: "N:NY:00001:00002", kind: "neighbor", city, id: "ZBP23:NY:00001|ZCTA520:00001:00002" }];
      return [];
    };
    return forward(read, "7 Example St, Example, NY 00001", true, 1);
  };
  const [hit] = (await run(1, "Example")).results;
  assert.equal(hit.evidence.strategy, "neighbor_zcta_point");
  assert.match(hit.matched_address, /00002$/);
  assert.deepEqual((await run(2, "Example")).results, []);
  assert.deepEqual((await run(1, "Other")).results, []);
  assert.deepEqual((await run(1, "Example", false)).results, []);
});

test("filter homonyms by adjacent area before checking uniqueness", async () => {
  const run = async (both: boolean) => {
    const read: Read = async (region, keys) => {
      const key = "P:7 EXAMPLE ST";
      if (region === "NY" && keys.includes(key))
        return ["00002", "00003"].map((zip) => ({
          key, kind: "address", zip, id: zip, house: "7", street: "Example St",
          city: "Other", lat: 0, lng: 0,
        }));
      if (region === "US")
        return keys.filter((k) => k.startsWith("N:") && (both || k.endsWith(":00002")))
          .map((key) => ({ key, kind: "neighbor", city: "Example", id: key }));
      return [];
    };
    return forward(read, "7 Example St, Example, NY 00001", true, 1);
  };
  assert.equal((await run(false)).results[0].evidence.id, "00002");
  assert.deepEqual((await run(true)).results, []);
});

test("moving a compass suffix needs one point with the supplied ZIP and no literal hit", async () => {
  const run = (zips: string[], exact = false) => {
    const read: Read = async (region, keys) => {
      if (region !== "DC") return [];
      const key = "P:1200 SE NEW JERSEY AVE";
      if (keys.includes(key))
        return zips.map((zip, i) => ({ ...primary, key, zip, id: String(i), street: "SE New Jersey Ave" }));
      const literal = "P:1200 NEW JERSEY AVE SE";
      return exact && keys.includes(literal) ? [{ ...primary, key: literal }] : [];
    };
    return forward(read, office, true, 1);
  };
  assert.equal((await run(["20590"])).results[0].evidence.strategy, "direction_position_point");
  assert.equal((await run(["20590"], true)).results[0].evidence.id, primary.id);
  assert.deepEqual((await run(["20590", "20590"])).results, []);
  assert.deepEqual((await run(["20591"])).results, []);
});

test("a neighboring postal area needs a unique literal side and the input mailing city", async () => {
  const run = (count: number, city = "Washington", parity = "E", linked = true, other = "Washington", moved = false) => {
    const read: Read = async (region, keys) => {
      const key = moved ? "R:SE NEW JERSEY AVE" : "R:NEW JERSEY AVE SE";
      if (region === "DC" && keys.includes(key))
        return Array.from({ length: count }, (_, i) => ({
          key, kind: "range", zip: "20591", id: String(i), a: 1100, b: 1300, parity,
          line: [[0, 0], [2, 0]],
        }));
      const link = "N:DC:20590:20591";
      if (linked && region === "US" && keys.includes(link))
        return [
          { key: link, kind: "neighbor", city, id: "ZBP23:DC:20590|ZCTA520:20590:20591" },
          ...(keys.includes("N:DC:20591:20590") ? [{
            key: "N:DC:20591:20590", kind: "neighbor", city: other, id: "ZBP23:DC:20591|ZCTA520:20591:20590",
          }] : []),
        ];
      return [];
    };
    return forward(read, office, true, 1, async () => ({}));
  };
  const [hit] = (await run(1)).results;
  assert.equal(hit.evidence.strategy, "neighbor_zcta_range");
  const shifted = (n: number, parity = "E") => run(n, "Washington", parity, true, "Washington", true);
  assert.equal((await shifted(1)).results[0].evidence.strategy, "direction_neighbor_range");
  assert.deepEqual((await shifted(2)).results, []);
  assert.deepEqual((await shifted(1, "O")).results, []);
  assert.equal(hit.coordinates_level, "interpolated");
  assert.equal(hit.longitude, 1);
  assert.match(hit.matched_address, /20591$/);
  assert.match(hit.evidence.postal_id!, /ZBP23:DC:20591/);
  assert.deepEqual((await run(1, "Washington", "E", true, "Other")).results, []);
  assert.deepEqual((await run(2)).results, []);
  assert.deepEqual((await run(1, "Other")).results, []);
  assert.deepEqual((await run(1, "Washington", "O")).results, []);
  assert.deepEqual((await run(1, "Washington", "E", false)).results, []);
});
