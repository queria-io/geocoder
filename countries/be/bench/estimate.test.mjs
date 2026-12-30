import { build } from "esbuild";
import assert from "node:assert/strict";
await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: ".cache/test-worker.mjs",
});
const { forward } = await import("../.cache/test-worker.mjs");
const street = {
  id: "BE-WAL:99999:1:9999",
  sf: "Rue Fictive",
  cf: "Testville",
  m: "99999",
  z: "9999",
  r: "BE-WAL",
};
const points = [
  { h: "2", x: 400000, y: 5000000, a: "left" },
  { h: "6", x: 400100, y: 5000000, a: "right" },
];
function test(address, rows = points, streets = [street]) {
  return forward(
    async ([key]) => (key.startsWith("n") ? streets : rows),
    address,
    true,
  );
}
const query = "Rue Fictive 4, 9999 Testville";
const mid = (await test(query)).results[0];
assert.equal(mid.match_level, "street");
assert.equal(mid.coordinates_level, "interpolation");
assert.equal(mid.longitude, 4.0005);
assert.deepEqual(mid.source.anchor_address_ids, ["left", "right"]);
assert.equal(mid.source.address_id, undefined);
assert(!mid.formatted_address.includes(" 4 "));
assert.equal((await test(query, [])).results.length, 0);
for (const q of [
  "Rue Fictive 4",
  "Rue Fictive 4A, 9999 Testville",
  "Rue Fictive 3, 9999 Testville",
]) {
  assert.equal((await test(q)).results[0].coordinates_level, "street");
}
for (const rows of [
  [points[0]],
  [points[0], { ...points[1], x: 400000 }],
  [points[0], { ...points[1], x: 401000 }],
]) {
  assert.equal(
    (await test(query, rows)).results[0].coordinates_level,
    "street",
  );
}
assert.equal(
  (
    await test(query, points, [
      street,
      { ...street, id: "BE-WAL:99999:2:9999" },
    ])
  ).results[0].coordinates_level,
  "street",
);
const exact = (
  await test(query, [
    ...points,
    { h: "4", a: "registered", x: 400002, y: 5000000 },
  ])
).results[0];
assert.equal(exact.coordinates_level, "address_point");
assert.equal(exact.source.address_id, "registered");
const split = "Rue Fictive 2 A, 9999 Testville";
assert.equal((await test(split)).results[0].coordinates_level, "street");
const complete = await test(split, [
  ...points,
  { h: "2 A", a: "suffix", x: 400010, y: 5000000 },
]);
assert.equal(complete.results[0].source.address_id, "suffix");
assert.equal(
  (await test("Rue Fictive 2 bus 3, 9999 Testville")).results[0].source
    .address_id,
  "left",
);
assert.equal(
  (await test("Rue Fictive 2 Testville")).results[0].source.address_id,
  "left",
);
// An unlocated street must not inherit points from a folded namesake.
const missing = { ...street, sf: "Rue Fíctive", id: "BE-WAL:99999:3:9999" };
const lookup = async ([key]) =>
  key === "nruefictive"
    ? [street, missing]
    : key === "p" + street.id
      ? points
      : [];
assert.equal(
  (await forward(lookup, "Rue Fíctive 2, 9999 Testville")).results.length,
  0,
);
assert.equal(
  (await forward(lookup, "Rue Fictive 2, 9999 Testville")).results[0].source
    .address_id,
  "left",
);
for (const number of ["2 3/4", "2B 3", "2B B 3", "2/3.4"]) {
  const r = await forward(lookup, "Rue Fictive " + number + ", 9999 Testville");
  assert.equal(r.results[0].coordinates_level, "street");
}
const hash = "a".repeat(64);
const mixed = [{ ...points[0], a: "verviers:42:" + hash + ":left" }, points[1]];
for (const h of ["2", "4"]) {
  const source = (await test("Rue Fictive " + h + ", 9999 Testville", mixed))
    .results[0].source;
  assert.deepEqual(source.coordinate_sources, [
    {
      address_id: "left",
      name: "Ville de Verviers",
      source_row: 42,
      source_sha256: hash,
    },
  ]);
  if (h === "2") assert.equal(source.address_id, "left");
  else assert.deepEqual(source.anchor_address_ids, ["left", "right"]);
}
for (const fallback of [true, false]) {
  const section = {
    ...points[0],
    a: "registered",
    source_sha256: hash,
    source_row: 23,
    side: "left",
    fallback,
  };
  const fake = async ([key]) =>
    key[0] === "n"
      ? [{ ...street, road: true }]
      : key[0] === "r"
        ? [section]
        : [];
  const response = await forward(fake, "Rue Fictive 2, 9999 Testville");
  const hit = response.results[0];
  assert.equal(hit.match_level, "street");
  assert.equal(hit.coordinates_level, fallback ? "street" : "interpolation");
  assert.equal(hit.source.road_section.source_row, 23);
  assert.equal((await forward(fake, "Rue Fictive 2")).results.length, 0);
  assert.equal(
    (await forward(fake, "Rue Fictive 3, 9999 Testville")).results.length,
    0,
  );
}
const alternative = { ...street, aliases: ["quartierfictif"], sr: 123 };
for (const place of ["Quartier Fictif", "9999 Quartier Fictif"]) {
  const hit = (await test("Rue Fictive 2, " + place, points, [alternative]))
    .results[0];
  assert.equal(hit.match_level, "house_number");
  assert.equal(hit.locality_source.kind, "city_part");
  assert.equal(hit.locality_source.source_row, 123);
}
assert.equal(
  (await test("Rue Fictive 2, 8888 Quartier Fictif", points, [alternative]))
    .results.length,
  0,
);
assert.equal(
  (await test("Rue Fictive 2, 9999 Testville", points, [alternative]))
    .results[0].locality_source,
  undefined,
);
const fourDigits = [{ ...points[0], h: "1234" }];
assert.equal(
  (await test("Rue Fictive 1234, Testville", fourDigits)).results[0]
    .match_level,
  "house_number",
);
assert.equal(
  (await test("Rue Fictive 1234, Testville", points)).results.length,
  0,
);
assert.equal(
  (await test("Rue Fictive B-1234, Testville", fourDigits)).results.length,
  0,
);
const yearStreet = { ...street, sf: "Rue du 1 Mai 1900" };
const yearHit = await forward(
  async ([key]) =>
    key === "nruedu1mai1900" ? [yearStreet] : key[0] === "p" ? points : [],
  "Rue du 1 Mai 1900 2, Testville",
);
assert.equal(yearHit.results[0].match_level, "house_number");

// Use a real key dispatch to exercise combined spelling and postcode gates.
const types = [
  ["Av. Fictive", "Avenue Fictive", "avenuefictive"],
  ["Chée Fictive", "Chaussée Fictive", "chausseefictive"],
  ["Z.I. Fictive", "Zone Industrielle Fictive", "zoneindustriellefictive"],
  ["Teststr.", "Teststraat", "teststraat"],
  ["Teststr.", "Teststraße", "teststrasse"],
  ["Testpl.", "Testplatz", "testplatz"],
  ["Testln", "Testlaan", "testlaan"],
  ["Teststwg.", "Teststeenweg", "teststeenweg"],
];
for (const [short, full, key] of types) {
  const mock = async (keys) =>
    keys.includes("n" + key)
      ? [{ ...street, sf: full }]
      : keys[0].startsWith("p")
        ? points
        : [];
  const solve = async (h, location) =>
    (await forward(mock, short + " " + h + ", " + location)).results;
  const [ok] = await solve("2", "9999 Tsetville");
  assert.deepEqual(ok.spelling, {
    street_abbreviation: true,
    municipality_transposition: true,
  });
  assert.equal((await solve("2", "Testville"))[0].match_level, "house_number");
  for (const location of [
    "8888 Testville",
    "Tsetville",
    "9999 Tsetvile",
    "9999 Westville",
    "9999 Otherplace",
  ])
    assert.equal((await solve("2", location)).length, 0);
  assert.equal((await solve("4", "9999 Testville")).length, 0);
  assert.equal((await solve("4", "9999 Tsetville")).length, 0);
  assert.equal((await forward(mock, short + " 2")).results.length, 0);
}
const literal = { ...street, sf: "Teststr.", id: "BE-WAL:99999:8:9999" };
const expanded = { ...street, sf: "Teststraat" };
assert.equal(
  (await test("Teststr. 2, 9999 Testville", points, [expanded, literal]))
    .results[0].codes.street_id,
  "8",
);

// A plain nearby number can identify the street, never the requested site.
const sparse = [
  { ...points[0], h: "5", a: "higher" },
  { ...points[1], h: "3", a: "lower" },
  { ...points[1], h: "4A", a: "suffix" },
  { ...points[1], h: "200", a: "far" },
];
for (const rows of [sparse, [...sparse].reverse()]) {
  const fallback = (await test(query, rows)).results[0];
  assert.equal(fallback.source.address_id, "lower");
  assert.equal(fallback.match_level, "street");
  assert.equal(fallback.coordinates_level, "street");
  assert.equal(
    (await test(query, [...rows, points[0]])).results[0].source.address_id,
    "left",
  );
}

// A missing extension must not silently identify its principal address.
for (const house of ["2A", "2 a"]) {
  const q = "Rue Fictive " + house + ", 9999 Testville";
  const hit = (await test(q)).results[0];
  assert.equal(hit.match_level, "street");
  assert.equal(hit.coordinates_level, "street");
  assert.equal(hit.source.address_id, "left");
  assert.equal(hit.formatted_address.includes(" 2"), false);
  const registered = (
    await test(q, [...points, { ...points[0], h: house, a: "extension" }])
  ).results[0];
  assert.equal(registered.source.address_id, "extension");
  assert.equal(registered.match_level, "house_number");
}

const letters = [
  { ...points[0], h: "2 A", a: "a" },
  { ...points[1], h: "2c", a: "c" },
  { ...points[0], h: "20d", a: "other" },
  { ...points[1], h: "2dd", a: "long" },
  { ...points[0], h: "4", a: "adjacent" },
];
const extended = "Rue Fictive 2D, 9999 Testville";
assert.equal((await test(extended, letters)).results[0].source.address_id, "c");
assert.equal(
  (await test(extended, [...letters, points[0]])).results[0].source.address_id,
  "left",
);
assert.equal(
  (await test(extended, letters.slice(2))).results[0].source.address_id,
  "adjacent",
);

// A unit word inside the street must survive until a civic token is present.
const named = { ...street, sf: "Rue du Bus Imaginaire" };
const busLookup = async ([key]) =>
  key === "nruedubusimaginaire" ? [named] : key.startsWith("p") ? points : [];
assert.equal(
  (await forward(busLookup, "Rue du Bus Imaginaire 2, 9999 Testville"))
    .results[0].source.address_id,
  "left",
);
for (const civic of ["2D/Boîte 3", "2boîte 1", "2ét."]) {
  const query = "Rue Fictive " + civic + ", 9999 Testville";
  const read =
    (rows) =>
    async ([key]) =>
      key === "nruefictive" ? [street] : key.startsWith("p") ? rows : [];
  const missing = (await forward(read(points), query)).results[0];
  assert.equal(missing.match_level, "street");
  const hit = (
    await forward(
      read([...points, { ...points[1], h: civic, a: "registered" }]),
      query,
    )
  ).results[0];
  assert.equal(hit.source.address_id, "registered");
}

// Neighboring postal sections can supply a registered pair, never a site.
const adjoining = { ...street, id: "BE-WAL:99999:1:9998", z: "9998" };
function crossing(
  anchors,
  target = "4",
  input = query,
  rows = [street, adjoining],
) {
  return forward(async ([k]) => {
    if (k[0] === "n") return rows;
    if (k === "x" + street.id)
      return [{ h: target, anchor_zone: "9998", anchors }];
    return [];
  }, input);
}
const cross = (await crossing(points)).results[0];
assert.equal(cross.codes.postcode, "9999");
assert.equal(cross.match_level, "street");
assert.equal(cross.coordinates_level, "interpolation");
assert.equal(cross.source.anchor_postcode, "9998");
assert.deepEqual(cross.source.anchor_address_ids, ["left", "right"]);
assert.equal((await crossing([points[0]])).results.length, 0);
assert.equal(
  (await crossing([points[0], { ...points[1], x: 401000 }])).results.length,
  0,
);
assert.equal((await crossing(points, "6")).results.length, 0);
assert.equal(
  (await crossing(points, "4", "Rue Fictive 4, Testville")).results.length,
  0,
);
assert.equal(
  (
    await crossing(points, "4", query, [
      street,
      { ...adjoining, id: "BE-WAL:99999:2:9998" },
    ])
  ).results.length,
  0,
);

// The optional name hint avoids negative point and postal pair lookups.
// It must not suppress an eligible pair or change the legacy result.
for (const [targets, keys] of [
  [[], ["n"]],
  [["6"], ["n"]],
  [["4"], ["n", "x"]],
]) {
  const calls = [];
  const answer = await forward(async ([k]) => {
    calls.push(k[0]);
    if (k[0] === "n") return [{ ...street, pair_targets: targets }, adjoining];
    if (k[0] === "x") return [{ h: "4", anchor_zone: "9998", anchors: points }];
    throw Error("Unexpected empty point read");
  }, query);
  assert.deepEqual(calls, keys);
  assert.deepEqual(answer.results, targets.includes("4") ? [cross] : []);
}
