import { test } from "node:test";
import assert from "node:assert/strict";
import { forward, continuity, result, type Read, type Row } from "../src/forward";
function side(id: string, a = 2, b = 20, x = 0): Row {
  return {
    id,
    kind: "range",
    key: "R:… ST",
    region: "NY",
    geoid: "36047",
    parity: "E",
    street: "… ST",
    a,
    b,
    lat: 0,
    lng: x,
    line: [
      [x, 0],
      [x + 1, 0],
    ],
  };
}
function reader(roads: Row[], catalog: Partial<Row>[] = []): Read {
  return async (st, keys) => (st === "US" ? catalog : roads).filter((x) => keys.includes(x.key!));
}
test("a subdivision name must agree with the source county and state", async () => {
  const lookup = (geoid: string, st = "NY") =>
    forward(
      reader([side("a")], [{ kind: "subdivision", st, geoid, key: "C:BROOKLYN" }]),
      "10 … ST, Brooklyn, NY",
      true,
      1,
      async () => ({ place: "New York" }),
    );
  assert.equal((await lookup("36047")).results[0].evidence.strategy, "county_subdivision");
  assert.equal((await lookup("36081")).results.length, 0);
  assert.equal((await lookup("36047", "CA")).results.length, 0);
});
test("a generic unincorporated label requires a unique range and a compatible polygon", async () => {
  const lookup = (roads: Row[], place?: string, cdp = false) =>
    forward(
      reader(roads, cdp ? [{ kind: "cdp", key: "D:NY", placeIds: ["fixture"] }] : []),
      "10 … ST, Unincorporated County, NY",
      true,
      1,
      async () => ({ state: "NY", place, codes: { place_geoid: "fixture" } }),
    );
  assert.equal((await lookup([side("a")])).results.length, 1);
  assert.equal((await lookup([side("a")], "City")).results.length, 0);
  assert.equal((await lookup([side("a")], "Village", true)).results.length, 1);
  assert.equal((await lookup([side("a"), side("b")])).results.length, 0);
});
test("consecutive numbers on a shared end beat an arbitrary ID without suppressing the tie", async () => {
  const winner = side("b", 2, 20),
    next = side("c", 22, 30, 1),
    other = side("a", 8, 12, 3);
  assert.equal(continuity(winner, [next]), 1);
  assert.equal(continuity(winner, [{ ...next, key: "R:… AVE" }]), 0);
  assert.equal(continuity(winner, [{ ...next, a: 26 }]), 0);
  const response = await forward(
    reader([other, winner, next]),
    "10 … ST, Brooklyn, NY",
    false,
    2,
    async () => ({ place: "Brooklyn" }),
  );
  assert.equal(response.ambiguous, true);
  assert.deepEqual(
    response.results.map((r) => r.evidence.id),
    ["b", "a"],
  );
});

test("state and ZIP bypass the catalog unless an area answer is allowed", async () => {
  const catalog: string[][] = [];
  const read: Read = async (region, keys) => {
    if (region !== "US") return [];
    catalog.push(keys);
    return [{ kind: "zcta", id: "11201", key: "Z:11201", lat: 0, lng: 0, region }];
  };
  const input = "10 … ST, Brooklyn, NY 11201";
  const locate = async () => ({ state: "NY" });
  assert.deepEqual((await forward(read, input, true, 1, locate)).results, []);
  assert.equal(catalog.length, 0);
  for (const [address, coarse] of [
    [input, true],
    ["PO Box 1, Brooklyn, NY 11201", false],
    ["Brooklyn, NY 11201", false],
  ] as const) {
    const response = await forward(read, address, true, 1, locate, coarse);
    assert.equal(response.results[0].coordinates_level, "zcta");
  }
  await forward(read, "10 … ST, Brooklyn 11201", true, 1, locate);
  assert.equal(catalog.length, 4);
  assert.ok(catalog.every((keys) => keys.includes("Z:11201")));
});

test("a dwelling can refine an estimate without changing the match or its source", () => {
  const r = side("aL");
  r.roofs = [
    [0.0015, 0, 1, "farther"],
    [0.001, 0, 2, "nearer"],
  ];
  const match = result(r, true);
  assert.equal(match.longitude, 0.0005);
  assert.equal(match.coordinates_level, "interpolated");
  assert.equal(match.evidence.id, "aL");
  assert.equal(match.evidence.support?.build_id, 2);
  assert.equal(match.evidence.support?.image_name, "nearer");
  assert.equal(r.lng, 0);
  for (const row of [
    { ...r, kind: "street" },
    { ...r, kind: "address" },
    { ...r, parity: "B" },
    { ...r, roofs: undefined },
    { ...r, roofs: [[0.002, 0, 3, "outside"]] as Row["roofs"] },
  ]) {
    const unchanged = result(row, false);
    assert.equal(unchanged.longitude, 0);
    assert.equal(unchanged.evidence.support, undefined);
  }
});

test("a parcel can match a house number without claiming a building location", () => {
  const match = result(
    {
      ...side("OC:fixture"),
      kind: "address",
      pointLevel: "parcel",
      pointSource: "Oakland County, Michigan",
      placement: "Parcel center",
    },
    false,
  );
  assert.equal(match.match_level, "house_number");
  assert.equal(match.coordinates_level, "parcel");
  assert.equal(match.evidence.source, "Oakland County, Michigan");
  assert.equal(match.evidence.id, "OC:fixture");
  assert.equal(result({ ...side("test"), kind: "address" }, false).evidence.source, "NAD");
});

test("Puerto Rico road measures require a municipality and explicit coarse fallback", async () => {
  const measure = {
    ...side("HPMS2024:fixture"),
    region: "PR",
    kind: "street",
    key: "M:PR-3:12:SAN JUAN",
    street: "PR-3 KM 1.2",
    city: "San Juan",
    strategy: "route_measure",
    geoid: "72127",
  };
  const read = reader([measure]);
  const input = "PR-3 KM 1.2, San Juan, PR";
  const response = await forward(read, input, true, 1, undefined, true);
  const hit = response.results[0];
  assert.equal(hit.match_level, "street");
  assert.equal(hit.coordinates_level, "interpolated");
  assert.equal(hit.evidence.source, "FHWA HPMS 2024");
  assert.equal(hit.codes?.county_geoid, "72127");
  assert.equal((await forward(read, input, true, 1)).results.length, 0);
  for (const prefix of [
    "Carr.", "Carretera", "Road", "PR Rd.", "State Road No.", "State Rd PR", "Road PR-", "Route", "Rte.",
  ]) {
    const address = prefix + " 3, KM. 1.2, San Juan, PR";
    const alias = await forward(read, address, true, 1, undefined, true);
    assert.deepEqual(alias.results, response.results);
    assert.equal((await forward(read, address, true, 1)).results.length, 0);
  }
  for (const address of [
    "Road 3 KM 1.2, San Juan, TX",
    "Carr 3 KM 1.2, Carolina, PR",
    "Route 3 KM 1.2, PR",
    "PR-2 & PR-3 KM 1.2, San Juan, PR",
    "Road 3 KM 1.25, San Juan, PR",
    "PR-3 KM 12, San Juan, PR",
    "PR-3 KM 1.25, San Juan, PR",
    "PR-3 KM 1.2, PR",
    "PR-3 KM 1.2, Carolina, PR",
    "PR-3 KM 1.2, San Juan, TX",
  ]) {
    assert.equal((await forward(read, address, true, 1, undefined, true)).results.length, 0);
  }
});

test("a Puerto Rico barrio can replace an area fallback only in its municipio", async () => {
  const barrio = {
    ...side("7212710721"), kind: "subdivision", strategy: "barrio", region: "PR",
    key: "B:CAIMITO:SAN JUAN", city: "Caimito barrio, San Juan", geoid: "72127",
  };
  const read = reader([barrio], [{ key: "Z:00926", kind: "zcta", id: "00926" }]);
  for (const label of ["Bo.", "Barrio"]) {
    const address = label + " Caimito, San Juan, PR 00926";
    assert.equal((await forward(read, address, true, 1)).results.length, 0);
    const hit = (await forward(read, address, true, 1, undefined, true)).results[0];
    assert.equal(hit.match_level, "subdivision");
    assert.equal(hit.coordinates_level, "subdivision");
    assert.equal(hit.evidence.source, "Gazetteer");
    assert.equal(hit.evidence.id, "7212710721");
    assert.equal(hit.codes?.county_geoid, "72127");
    assert.equal(hit.codes?.place_geoid, undefined);
  }
  for (const address of [
    "Bo. Caimito, Carolina, PR 00926",
    "Bo. Caimito, PR 00926",
    "Bo. Caimito, San Juan, TX 00926",
    "Bo. Caimito Norte, San Juan, PR 00926",
  ]) {
    const hit = (await forward(read, address, true, 1, undefined, true)).results[0];
    assert.equal(hit.match_level, "zcta");
  }
  const measure = {
    ...side("HPMS2024:fixture"), region: "PR", kind: "street",
    key: "M:PR-3:12:SAN JUAN", strategy: "route_measure",
  };
  const both = await forward(reader([barrio, measure]), "PR-3 KM 1.2 Bo. Caimito, San Juan, PR",
    true, 1, undefined, true);
  assert.equal(both.results[0].evidence.strategy, "route_measure");
});

test("only one unincorporated side remains after checking both boundaries", async () => {
  const response = await forward(
    reader([side("inside"), side("outside", 2, 20, 3)]),
    "10 … ST, Unincorporated County, NY",
    true,
    1,
    async (_, lng) => ({ state: "NY", place: lng < 2 ? "City" : undefined }),
  );
  assert.equal(response.results[0].evidence.id, "outside");
  assert.equal(response.results[0].evidence.strategy, "unincorporated_unique_range");
});

test("a missing street type requires one point and an exact city without ZIP", async () => {
  const point = { ...side("a"), kind: "address", key: "P:10 … ST", postal: "Albany" };
  const query = (rows: Row[]) => forward(reader(rows), "10 …, Albany, NY", true, 1);
  assert.equal((await query([point])).results[0].evidence.strategy, "unique_city_street_type");
  assert.equal((await query([{ ...point, postal: "Troy" }])).results.length, 0);
  assert.equal((await query([point, { ...point, key: "P:10 … RD" }])).results.length, 0);
  assert.equal((await query([side("a")])).results.length, 0);
});

test("a band tie checks continuity against the adjacent band", async () => {
  const a = { ...side("a", 500, 598), banded: true };
  const z = { ...side("z", 500, 598, 2), banded: true };
  const neighbor = side("neighbor", 400, 498, 1);
  const calls: Array<string | undefined> = [];
  const read: Read = async (region, keys, house) => {
    if (region === "US") return [];
    calls.push(house);
    return house ? [a, z] : [a, z, neighbor];
  };
  const response = await forward(read, "500 … ST, Brooklyn, NY", true, 2,
    async () => ({ place: "Brooklyn" }));
  assert.deepEqual(calls, ["500", undefined]);
  assert.equal(response.results[0].evidence.id, "z");
});

test("ZIP-based street fallback always reads full streets", async () => {
  const read: Read = async (region, keys, house) => {
    assert.equal(house, undefined);
    return [];
  };
  await forward(read, "500 … ST, Brooklyn, NY 11201", true, 2);
});

test("a postal locality can validate one side but cannot create a place", async () => {
  const catalog = [{ kind: "postal_city", st: "NY", key: "C:BROOKLYN", zip: "11201", id: "test" }];
  const sides = ["a", "b"].map((id) => ({ ...side(id), zip: "11201" }));
  const lookup = (n: number, st = "NY") => forward(
    reader(sides.slice(0, n), [{ ...catalog[0], st }]),
    "10 … ST, Brooklyn, NY", true, 1, async () => ({}),
  );
  const r = (await lookup(1)).results[0];
  assert.equal(r.evidence.postal_id, "test");
  assert.equal(r.evidence.postal_source, "NAD");
  catalog[0].id = "ZBP23:NY:11201";
  assert.equal((await lookup(1)).results[0].evidence.postal_source, "U.S. Census Bureau ZBP 2023");
  assert.equal(r.evidence.id, "a");
  assert.equal(r.coordinates_level, "interpolated");
  assert.equal((await lookup(2)).results.length, 0);
  assert.equal((await lookup(1, "NJ")).results.length, 0);
  assert.equal((await forward(reader([], catalog), "Brooklyn, NY", true, 1)).results.length, 0);
});
test("a road envelope can answer a locality check without a boundary read", async () => {
  let reads = 0;
  const lookup = (road: Row) =>
    forward(reader([road]), "10 … ST, Unincorporated County, NY", true, 1, async () => {
      reads++;
      return { state: "NY" };
    });
  const expected = await lookup(side("a"));
  assert.equal(expected.results.length, 1);
  assert.equal(reads, 1);
  assert.deepEqual(await lookup({ ...side("a"), locality: { state: "NY" } }), expected);
  const city = await lookup({ ...side("a"), locality: { state: "NY", place: "City" } });
  assert.equal(city.results.length, 0);
  assert.equal(reads, 1);
});
test("a lettered county road alias requires a matching ZIP and loses to a literal", async () => {
  const lookup = (zip: string, literal = false) => {
    const alias = { ...side("alias"), zip, key: "R:CO RD AB", street: "CO RD AB" };
    const exact = { ...side("exact"), zip, key: "R:CR AB", street: "CR AB" };
    return forward(reader(literal ? [alias, exact] : [alias]), "10 County Road AB, NY 00000", false, 1);
  };
  assert.equal((await lookup("00000")).results[0].evidence.id, "alias");
  assert.equal((await lookup("00001")).results.length, 0);
  assert.equal((await lookup("00000", true)).results[0].evidence.id, "exact");
});

test("a single postal ZIP can corroborate a missing modifier only", async () => {
  const postal = { kind: "postal_city", st: "DC", key: "C:WASHINGTON", zip: "20500", id: "ZBP23:DC:20500" };
  const query = async (name: string, zips = ["20500"], ids = ["a"], zip = "20500") => {
    const read: Read = async (region, keys) => {
      if (region === "US") return zips.map((zip) => ({ ...postal, zip }));
      if (region === "LX") return [{ names: [name] }];
      if (region !== "DC" || !keys.includes("P:1600 " + name)) return [];
      return ids.map((id) => ({
        kind: "address", key: "P:1600 " + name, lat: 0, lng: 0, zip, id,
      }));
    };
    return (await forward(read, "1600 Pennsylvania Ave, Washington, DC", true, 1, async () => ({}))).results;
  };
  const street = "PENNSYLVANIA AVE NW";
  const [hit] = await query(street);
  assert.equal(hit.evidence.postal_id, postal.id);
  assert.equal(hit.evidence.strategy, "postal_city_street_variant");
  assert.equal((await query(street, ["20500", "20001"])).length, 0);
  assert.equal((await query(street, undefined, ["a", "b"])).length, 0);
  assert.equal((await query(street, undefined, undefined, "20001")).length, 0);
  assert.equal((await query("PENNSYLVANIA ST")).length, 0);
  assert.equal((await query("PENNSYLVANIAH AVE")).length, 0);
});

test("an inferred ZIP never opens a variant road range", async () => {
  const read: Read = async (region, keys) => {
    if (region === "US")
      return [{ kind: "postal_city", st: "DC", key: "C:WASHINGTON", zip: "20500", id: "test" }];
    if (region === "LX") return [{ names: ["PENNSYLVANIA AVE NW"] }];
    assert.ok(!keys.includes("R:PENNSYLVANIA AVE NW"));
    return [];
  };
  const response = await forward(
    read, "1600 Pennsylvania Ave, Washington, DC", true, 1, async () => ({}),
  );
  assert.equal(response.results.length, 0);
});

test("a PR route inside a ZCTA is a street fallback, never a kilometer match", async () => {
  const road = {
    ...side("HPMS2024:fixture|ZCTA:00926"), region: "PR", kind: "street",
    key: "M:PR-3:Z00926:SAN JUAN", street: "PR-3", city: "San Juan",
    strategy: "route_zcta", geoid: "72127",
  };
  const read = reader([road]);
  const input = "PR-3 KM 1.2, San Juan, PR 00926";
  const lookup = (s: string) => forward(read, s, true, 1, undefined, true);
  const hit = (await lookup(input)).results[0];
  assert.equal(hit.match_level, "street");
  assert.equal(hit.coordinates_level, "street");
  assert.equal(hit.evidence.strategy, "route_zcta");
  assert.equal(hit.codes?.zcta, "00926");
  assert.equal(hit.codes?.zip_code, undefined);
  assert.equal((await forward(read, input, true, 1)).results.length, 0);
  for (const s of [input.replace("00926", "00901"), input.replace("San Juan", "Carolina"),
    input.replace(" 00926", ""), input.replace("PR-3", "PR-2 & PR-3")]) {
    assert.equal((await lookup(s)).results.length, 0);
  }
  const measure = { ...road, key: "M:PR-3:12:SAN JUAN", strategy: "route_measure" };
  const exact = await forward(reader([road, measure]), input, true, 1, undefined, true);
  assert.equal(exact.results[0].evidence.strategy, "route_measure");
});

test("Puerto Rico hectometers use the decimal route key without truncation", async () => {
  const read = reader([0, 2, 9].map((digit) => ({
    ...side("HPMS2024:fixture:" + digit), kind: "street", strategy: "route_measure",
    region: "PR", geoid: "72127", city: "San Juan", key: "M:PR-3:1" + digit + ":SAN JUAN",
  })));
  const find = (value: string, coarse = true) =>
    forward(read, "PR-3 KM " + value + ", San Juan, PR", true, 1, undefined, coarse);
  for (const d of [0, 2, 9]) {
    const expected = (await find("1." + d)).results;
    assert.equal(expected.length, 1);
    for (const hm of ["1 HM ", "1 hm.", "1 HM"]) {
      assert.deepEqual((await find(hm + d)).results, expected);
    }
  }
  for (const value of ["1 HM 20", "1 HM -2", "1.2 HM 9", "1 HM 2.5"]) {
    assert.equal((await find(value)).results.length, 0);
  }
  assert.deepEqual((await find("1 HM")).results, (await find("1")).results);
  assert.deepEqual((await find("1 HM Barrio Centro")).results, (await find("1")).results);
  assert.equal((await find("1 HM 2", false)).results.length, 0);
});

test("prefer a tied building point to property access without dropping alternatives", async () => {
  const access: Row = {
    ...side("a"), kind: "address", key: "P:10 … ST", house: "10",
    county: "Kings", city: "Brooklyn", zip: "11201", placement: "Property Access",
  };
  const lookup = (placement: string, overrides: Partial<Row> = {}) =>
    forward(reader([access, { ...access, id: "b", placement, ...overrides }]),
      "10 … ST, Brooklyn, NY 11201", true, 2);
  for (const type of ["Structure - Rooftop", "Structure - Interior", "Structure - Entrance"]) {
    const data = await lookup(type);
    assert.equal(data.ambiguous, true);
    assert.deepEqual(data.results.map((r) => r.evidence.id), ["b", "a"]);
  }
  assert.equal((await lookup("Unknown")).results[0].evidence.id, "a");
  assert.equal((await lookup("Structure - Rooftop", { county: "Queens" })).results[0].evidence.id, "a");
  assert.equal((await lookup("Structure - Rooftop", { zip: "11202" })).results[0].evidence.id, "a");
});

test("a verified locality still outranks a building outside it", async () => {
  const point: Row = {
    ...side("a"), kind: "address", key: "P:10 … ST", house: "10",
    county: "Kings", zip: "11201", placement: "Property Access",
  };
  const roof = { ...point, id: "b", placement: "Structure - Rooftop", lng: 1 };
  const data = await forward(reader([point, roof]), "10 … ST, Brooklyn, NY 11201",
    true, 2, async (_lat, lng) => ({ place: lng === 0 ? "Brooklyn" : "Other" }));
  assert.equal(data.ambiguous, true);
  assert.deepEqual(data.results.map((r) => r.evidence.id), ["a", "b"]);
});

test("a single city-backed building can precede a conflicting ZIP range", async () => {
  const road = { ...side("range"), zip: "11201" };
  const roof: Row = {
    ...road, kind: "address", key: "P:10 … ST", house: "10", zip: "11202",
    postal: "Brooklyn", id: "roof", placement: "Structure - Rooftop",
  };
  const lookup = (points: Row[], limit = 2) =>
    forward(reader([road, ...points]), "10 … ST, Brooklyn, NY 11201", true, limit);
  const data = await lookup([roof]);
  assert.deepEqual(data.results.map((r) => r.evidence.id), ["roof", "range"]);
  assert.equal(data.results[0].evidence.strategy, "city_point_zip_conflict");
  assert.equal(data.results[0].codes?.zip_code, "11202");
  assert.equal(data.results[1].coordinates_level, "interpolated");
  assert.equal((await lookup([roof], 1)).ambiguous, true);
  for (const points of [
    [roof, { ...roof, id: "second" }],
    [{ ...roof, postal: "Other" }],
    [{ ...roof, placement: "Property Access" }],
    [{ ...roof, placement: "Unknown" }],
  ]) {
    assert.equal((await lookup(points)).results[0].evidence.id, "range");
  }
  const local = { ...roof, id: "postal", zip: road.zip, postal: "Other" };
  assert.equal((await lookup([local, roof])).results[0].evidence.id, "postal");
});

test("a single matching range separates distant building sites in both decode modes", async () => {
  const road: Row = {
    ...side("road", 8, 12), zip: "11201", line: [[0, 0], [0.001, 0]],
  };
  const far: Row = {
    ...road, kind: "address", key: "P:10 … ST", house: "10", lng: 0.03,
    id: "a", county: "Kings", city: "Brooklyn", placement: "Structure - Rooftop",
  };
  const near = { ...far, id: "b", lng: 0.001 };
  const lookup = (other: Row, roads: Row[], deferred = false) => {
    const read: Read = async (region, keys, _, pending) => {
      if (region !== "NY") return [];
      const points = [other, near].filter((r) => keys.includes(r.key));
      if (pending) {
        pending.decode = () => roads;
        return points;
      }
      return [...points, ...roads];
    };
    return forward(read, "10 … ST, Brooklyn, NY 11201", true, 2, undefined, false, deferred);
  };
  for (const deferred of [false, true]) {
    const data = await lookup(far, [road], deferred);
    assert.equal(data.ambiguous, true);
    assert.deepEqual(data.results.map((r) => r.evidence.id), ["b", "a"]);
    assert.equal(data.results[0].longitude, near.lng);
  }
  for (const roads of [[], [road, { ...road, id: "second" }], [{ ...road, zip: "11202" }]])
    assert.equal((await lookup(far, roads)).results[0].evidence.id, "a");
  for (const other of [{ ...far, lng: 0.002 }, { ...far, county: "Queens" }, { ...far, placement: "Unknown" }])
    assert.equal((await lookup(other, [road])).results[0].evidence.id, "a");
  assert.equal((await lookup({ ...far, placement: "Parcel - Centroid" }, [])).results[0].evidence.id, "b");
});

test("a supported city can rank an unzipped point without reporting an inferred ZIP", async () => {
  const road = { ...side("range"), zip: "11201" };
  const point: Row = {
    ...side("site"), kind: "address", key: "P:10 … ST", house: "10",
    city: "Brooklyn", postalEvidence: "ZBP23:11201:36047:side",
  };
  const lookup = (p: Row) =>
    forward(reader([road, p]), "10 … ST, Brooklyn, NY 11201", true, 1);
  const data = await lookup(point);
  assert.equal(data.results[0].evidence.id, "site");
  assert.equal(data.results[0].evidence.postal_id, point.postalEvidence);
  assert.equal(data.results[0].codes?.zip_code, undefined);
  for (const p of [
    { ...point, city: "Other" }, { ...point, zip: "11202" },
    { ...point, postalEvidence: "ZBP23:11202:36047:side" }, { ...point, postalEvidence: undefined },
  ]) assert.equal((await lookup(p)).results[0].evidence.id, "range");
});

test("directional parcel evidence requires a literal key and the same county", async () => {
  const lookup = async (letter: string, geoid: string, enabled = true) => {
    const row = { ...side("testR"), region: "WI", geoid: "55001", zip: "00001" };
    const read: Read = async (st, keys) => {
      const rows: Partial<Row>[] = st === "LX"
        ? [{ key: "L:00001", names: ["… ST"], directional: enabled }]
        : [row, {
          key: "D:N:00001:… ST", kind: "support", geoid,
          bounds: [{lo: 8, hi: 12, x: 0, y: 0, u: 0.001, v: 0, first_id: "a", last_id: "b"}],
        }];
      return rows.filter(r => keys.includes(r.key!));
    };
    const out = await forward(read, "10" + letter + " … ST, WI 00001", true, 1);
    assert.equal(out.results[0].evidence.id, "testR");
    return out.results[0].evidence.support;
  };
  assert.deepEqual((await lookup("N", "55001"))?.ids, ["a", "b"]);
  assert.equal(await lookup("W", "55001"), undefined);
  assert.equal(await lookup("N", "55003"), undefined);
  assert.equal(await lookup("N", "55001", false), undefined);
});

test("a grid range uses only the numeric part of its matched prefix", async () => {
  const road = { ...side("grid"), region: "WI", geoid: "55001", zip: "00001",
    key: "G:WI:N:… ST", prefix: "N",
    bounds: [{ lo: 8, hi: 12, x: 0, y: 0, u: 0.001, v: 0, first_id: "a", last_id: "b" }],
  };
  const lookup = (house: string) => forward(reader([road]), house + " … ST, WI 00001", true, 1);
  assert.deepEqual((await lookup("N10")).results[0].evidence.support?.ids, ["a", "b"]);
  assert.equal((await lookup("N12")).results[0].evidence.support, undefined);
  assert.equal((await lookup("W10")).results[0]?.evidence.support, undefined);
});

test("two-sided parcel support never relaxes the road's parity", async () => {
  const lookup = async (house: string, both: boolean) => {
    const road = {
      ...side("even"), region: "WI", geoid: "55001", zip: "00001",
      key: "G:WI:N:… ST", prefix: "N",
      bounds: [{ lo: 7, hi: 12, both, x: 0, y: 0, u: 0.001, v: 0, first_id: "a", last_id: "b" }],
    };
    const out = await forward(reader([road]), house + " … ST, WI 00001", true, 1);
    return out.results[0]?.evidence.support;
  };
  assert.deepEqual((await lookup("N10", true))?.ids, ["a", "b"]);
  assert.equal(await lookup("N10", false), undefined);
  assert.equal(await lookup("N11", true), undefined);
});

test("neighbor midpoints require two distant parcels and preserve the road ID", () => {
  const lookup = (lng: number) => result({
    ...side("range"), lng, house: "N10", prefix: "N",
    bounds: [{lo: 9, hi: 14, both: true, neighbor: true, x: 0, y: 0, u: 0.002, v: 0,
      first_id: "a", last_id: "b"}],
  }, false);
  assert.equal(lookup(0.02).longitude, 0.001);
  assert.equal(lookup(0.02).evidence.id, "range");
  assert.equal(lookup(0.02).evidence.support?.method, "midpoint_of_neighboring_parcels");
  assert.equal(lookup(0.01).evidence.support, undefined);
});
