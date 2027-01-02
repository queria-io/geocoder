import test from "node:test";
import assert from "node:assert/strict";
import { forward, norm, parse, type Read } from "../src/match";
test("Spanish orthography", () => {
  assert.notEqual(norm("ñ"), norm("n"));
  assert.equal(norm("RÚA"), norm("rua"));
  assert.equal(parse("Apartado de Correos 0, 00000 Ejemplo"), undefined);
  assert.equal(parse("C/ Ejemplo 4, 2º B, 00000 Ejemplo")?.kind, "calle");
  assert.equal(
    parse("Aldea, Alameda Ejemplo 7accA, 00000 Ejemplo")?.num,
    "7ACCA",
  );
  assert.equal(parse("A-000 km 8, Ejemplo")?.pk, true);
  assert.equal(parse("Calle Ejemplo 4, Ejemplo, Norte")?.city, "ejemplo norte");
});
const read: Read = async (keys) =>
  keys.includes("s:ejemplo:prueba")
    ? [
        {
          k: "s:ejemplo:prueba",
          value: [
            "Ejemplo",
            "00000",
            "CALLE",
            "Prueba",
            "Portal",
            [
              ["3A", "00000", 40000000, -3000000, "1"],
              ["3A", "00000", 40000001, -3000000, "2"],
            ],
          ],
        },
      ]
    : [];
test("points, ties, postal conflicts and fallback", async () => {
  const r = await forward(read, "C/ Prueba 3A, 00000 Ejemplo", true, 2);
  assert.equal(r.results.length, 2);
  assert.equal(r.ambiguous, true);
  assert.equal(r.results[0].match_level, "number");
  assert.equal(
    (await forward(read, "C/ Prueba 3, Ejemplo", false, 1)).results[0]
      .coordinates_level,
    "street_sample",
  );
  assert.equal(
    (await forward(read, "C/ Prueba 3A, 00001 Ejemplo", true, 1)).results
      .length,
    0,
  );
});
test("building details are separate from a number and locality", () => {
  assert.equal(
    parse("Calle Prueba 4, Edificio Ejemplo, 00000 Ejemplo")?.num,
    "4",
  );
  assert.equal(parse("Calle Prueba 4 Ejemplo")?.city, "ejemplo");
  assert.equal(parse("Avenida 12 de Octubre 3 Ejemplo")?.num, "3");
});
test("a near municipality needs a matching postcode and number", async () => {
  const withZip: Read = async (keys) =>
    keys.includes("z:00000")
      ? [{ k: "z:00000", value: ["ejemplo"] }]
      : read(keys);
  const repaired = await forward(
    withZip,
    "Calle Prueba 3A, 00000 Ejemplx",
    false,
    1,
  );
  assert.equal(repaired.results[0].municipality_corrected, true);
  assert.equal(
    (await forward(withZip, "Calle Prueba 4, 00000 Ejemplx", false, 1)).results
      .length,
    0,
  );
  assert.equal(
    (await forward(withZip, "Calle Prueba 3A, 00000 Otro", false, 1)).results
      .length,
    0,
  );
});

type FixturePoint = [string, string, number, number, string];
const low: FixturePoint = ["2", "00000", 40000000, -3000000, "9"];
const high: FixturePoint = ["6", "00000", 40000200, -3000200, "1"];
function streets(...rows: FixturePoint[][]): Read {
  return async () =>
    rows.map((points, i) => ({
      k: "s:ejemplo:prueba",
      value: ["Ejemplo", "00000", "CALLE", "Prueba" + i, "Portal", points],
    }));
}
test("a single same-parity gap is an estimate with two sources", async () => {
  const r = (
    await forward(streets([high, low]), "Calle Prueba 4, Ejemplo", true, 1)
  ).results[0];
  assert.equal(r.match_level, "street");
  assert.equal(r.coordinates_level, "interpolation");
  assert.ok("endpoint_ids" in r.source);
  assert.deepEqual(r.source.endpoint_ids, ["9", "1"]);
  assert.equal(r.latitude, 40.0001);
  assert.equal(r.longitude, -3.0001);
  assert.equal(r.codes?.cod_postal, "00000");
  assert.ok(!r.matched_address.includes(" 4"));
});
test("estimates cannot change ties or override direct evidence", async () => {
  const middle: FixturePoint = ["4", "00000", 40000000, -3000000, "2"];
  const other: FixturePoint = ["10", "00000", 40000000, -3000000, "3"];
  const input = "Calle Prueba 4, Ejemplo";
  const r = await forward(streets([high, low], [other]), input, false, 2);
  assert.equal(r.ambiguous, true);
  assert.ok("id_porpk" in r.results[0].source);
  assert.equal(r.results[0].source.id_porpk, "3");
  assert.equal(r.results[1].coordinates_level, "interpolation");
  assert.equal(
    (await forward(streets([high, low, middle]), input, false, 1)).results[0]
      .coordinates_level,
    "portal",
  );
});
test("reject unsafe brackets, suffixes and extrapolation", async () => {
  const cases: FixturePoint[][] = [
    [low],
    [low, low, high],
    [low, ["6", "00001", 40000200, -3000200, "1"]],
    [low, ["6", "00000", 40003000, -3000200, "1"]],
    [low, ["8", "00000", 40000200, -3000200, "1"]],
  ];
  for (const points of cases) {
    assert.equal(
      (await forward(streets(points), "Calle Prueba 4, Ejemplo", false, 1))
        .results[0].coordinates_level,
      "street_sample",
    );
  }
  for (const n of ["4A", "8", "3", "04"]) {
    assert.equal(
      (
        await forward(
          streets([low, high]),
          "Calle Prueba " + n + ", Ejemplo",
          false,
          1,
        )
      ).results[0].coordinates_level,
      "street_sample",
    );
  }
});

const section = [
  "Ejemplo",
  "0000001001",
  "C",
  "Prueba",
  1,
  1,
  9,
  40000000,
  -3000000,
  650,
  42,
  17,
];
const sections =
  (...rows: unknown[][]): Read =>
  async (keys) =>
    keys.includes("i:00000:prueba")
      ? rows.map((value) => ({ k: "i:00000:prueba", value }))
      : [];
test("a census range proves neither a portal nor an exact position", async () => {
  const q = "Calle Prueba 3, 00000 Ejemplo";
  const r = (await forward(sections(section), q, true, 1)).results[0];
  assert.equal(r.coordinates_level, "census_section");
  assert.equal(r.match_level, "street");
  assert.ok("tram_row" in r.source && r.source.tram_row === 42);
  assert.equal(r.codes?.ine_mun, "00000");
  assert.equal(
    (await forward(sections(section, section), q, true, 1)).ambiguous,
    true,
  );
  assert.equal(
    (await forward(sections(section, section), q, true, 1)).results.length,
    0,
  );
  const wide = section.slice();
  wide[9] = 1001;
  assert.equal((await forward(sections(wide), q, true, 1)).results.length, 0);
  for (const input of [
    q.replace("3", "4"),
    q.replace("3", "11"),
    q.replace("3", "3A"),
    q.replace("Ejemplo", "Otro"),
    q.replace("Calle", "Plaza"),
    q.replace("00000 ", ""),
    q.replace(" Ejemplo", ""),
  ]) {
    assert.equal(
      (await forward(sections(section), input, false, 1)).results.length,
      0,
    );
  }
});

test("a clipped street is a street match and links both sources", async () => {
  const axis = [...section, ["road", 40000500, -3000400, 210, 12345]];
  axis[9] = 4000;
  const r = (
    await forward(sections(axis), "Calle Prueba 3, 00000 Ejemplo", true, 1)
  ).results[0];
  assert.equal(r.match_level, "street");
  assert.equal(r.coordinates_level, "street_axis");
  assert.equal(r.latitude, 40.0005);
  assert.equal(r.longitude, -3.0004);
  assert.ok("id_vial" in r.source && r.source.id_vial === 12345);
  assert.match(r.source.attribution, /CDAU/);
  assert.ok("tram_row" in r.source);
  assert.ok(!("section_radius_m" in r));
});
test("an inferred border is distinct from a surveyed axis", async () => {
  const input = "Calle Prueba 3, 00000 Ejemplo";
  const border = [
    ...section,
    ["border", 40000020, -3000050, 340, 48, "0000001002"],
  ];
  const r = (await forward(sections(border), input, false, 1)).results[0];
  assert.equal(r.coordinates_level, "section_boundary");
  assert.ok(
    "opposite_cusec" in r.source && r.source.opposite_cusec === "0000001002",
  );
  assert.ok(!("id_vial" in r.source));
  assert.equal(r.codes, undefined);
  assert.equal(
    (await forward(sections(border, section), input, true, 1)).results.length,
    0,
  );
});

test("one adjacent portal supplies only an observed street sample", async () => {
  const distant: FixturePoint = ["40", "00000", 40008000, -3000000, "5"];
  const input = "Calle Prueba 4, Ejemplo";
  for (const p of [low, high]) {
    const r = await forward(streets([p, distant]), input, true, 1);
    const item = r.results[0];
    assert.equal(item.match_level, "street");
    assert.equal(item.coordinates_level, "street_sample");
    assert.equal(item.latitude, p[2] / 1e6);
    assert.ok("id_porpk" in item.source);
    assert.equal(item.source.id_porpk, p[4]);
    assert.ok(!("endpoint_ids" in item.source));
    assert.ok(!item.matched_address.includes(" 4"));
  }
  const mixed: FixturePoint = ["40", "00001", 40008000, -3000000, "5"];
  for (const points of [
    [low, mixed],
    [low, distant, low],
    [low, distant, high, high],
  ]) {
    const item = (await forward(streets(points), input, true, 1)).results[0];
    assert.equal(item.latitude, points[Math.floor(points.length / 2)][2] / 1e6);
  }
  const tied = await forward(
    streets([high, distant], [["22", "00000", 41000000, -3000000, "3"]]),
    input,
    false,
    2,
  );
  assert.equal(tied.ambiguous, true);
  assert.equal(tied.results[0].latitude, 41);
});

test("a consecutive portal can supply a sample but never a number", async () => {
  const next: FixturePoint = ["5", "00000", 40005000, -3000000, "6"];
  const remote: FixturePoint = ["30", "00000", 40100000, -3000000, "7"];
  const input = "Calle Prueba 4, Ejemplo";
  const sample = async (points: FixturePoint[], query = input) =>
    (await forward(streets(points), query, true, 1)).results[0];
  const r = await sample([next, remote]);
  assert.equal(r.match_level, "street");
  assert.equal(r.coordinates_level, "street_sample");
  assert.ok("id_porpk" in r.source);
  assert.equal(r.source.id_porpk, "6");
  assert.equal(r.latitude, 40.005);
  assert.ok(!r.matched_address.includes(" 4"));
  assert.equal((await sample([next, remote, low])).latitude, 40);
  assert.equal((await sample([next, remote, next])).latitude, 40.1);
  assert.equal(
    (await sample([next, ["30", "00001", 40100000, -3000000, "7"]])).latitude,
    40.1,
  );
  assert.equal(
    (await sample([next, remote], "Calle Prueba 4B, Ejemplo")).latitude,
    40.1,
  );
  assert.equal(
    (await sample([low, remote], "Calle Prueba 1, Ejemplo")).latitude,
    40,
  );
});

test("only distinct and close equidistant portal numbers can break a sample tie", async () => {
  const prev: FixturePoint = ["3", "00000", 40001000, -3000000, "5"];
  const next: FixturePoint = ["5", "00000", 40001100, -3000000, "6"];
  const remote: FixturePoint = ["30", "00000", 40100000, -3000000, "7"];
  const sample = async (p: FixturePoint, q: FixturePoint) =>
    (await forward(streets([p, remote, q]), "Calle Prueba 4, Ejemplo", true, 1))
      .results[0];
  assert.equal((await sample(prev, next)).latitude, 40.001);
  assert.equal((await sample(next, prev)).latitude, 40.001);
  assert.equal(
    (await sample(prev, ["5", "00000", 40001100, -3000000, "5"])).latitude,
    40.1,
  );
  assert.equal(
    (await sample(prev, ["5", "00000", 40200000, -3000000, "6"])).latitude,
    40.1,
  );
});

test("larger gaps require a bracket and retain an observed sample", async () => {
  const start: FixturePoint = ["1", "00000", 40001000, -3000000, "5"];
  const end: FixturePoint = ["20", "00000", 40100000, -3000000, "6"];
  for (const [num, latitude] of [
    [5, 40.001],
    [30, 40.001],
  ] as const) {
    const r = (
      await forward(
        streets(num === 30 ? [end, start] : [start, end]),
        "Calle Prueba " + num + ", Ejemplo",
        true,
        1,
      )
    ).results[0];
    assert.equal(r.coordinates_level, "street_sample");
    assert.equal(r.latitude, latitude);
  }
});

test("explicit locality is part of the lookup and the source evidence", async () => {
  const scoped: Read = async (keys) => {
    assert.ok(keys.every((k) => k.startsWith("l:")));
    return keys.includes("l:ejemplo::prueba")
      ? [
          {
            k: "l:ejemplo::prueba",
            value: [
              "Ejemplo",
              "00000",
              "CALLE",
              "Prueba",
              "Portal",
              [low, high],
              "Aldea Norte",
              "abc",
            ],
          },
        ]
      : [];
  };
  const input = "Calle Prueba 2, Aldea Nórte, 00000 Ejemplo";
  const r = (await forward(scoped, input, true, 1)).results[0];
  assert.equal(r.match_level, "number");
  assert.equal(r.matched_address, "CALLE Prueba 2, Aldea Norte, Ejemplo");
  assert.ok(r.codes && "id_pob" in r.codes);
  assert.equal(r.codes.id_pob, "abc");
  assert.equal(
    (await forward(scoped, input, false, 1)).results[0].codes,
    undefined,
  );
  const gap = (await forward(scoped, input.replace("2,", "4,"), false, 1))
    .results[0];
  assert.equal(gap.coordinates_level, "interpolation");
  assert.equal(gap.match_level, "street");
  for (const bad of [
    input.replace("Nórte", "Sur"),
    input.replace("00000", "00001"),
  ])
    assert.deepEqual((await forward(scoped, bad, true, 1)).results, []);
});

test("a locality label may begin with a district number", () => {
  const q = parse("Calle Prueba 4, 12. Aldea Norte, 00000 Ejemplo");
  assert.equal(q?.locality, "12 aldea norte");
  assert.equal(q?.num, "4");
  assert.equal(parse("Calle Prueba 4, 2º B, 00000 Ejemplo")?.locality, "");
  assert.equal(parse("Calle Prueba 4, 00000 Ejemplo, Norte")?.locality, "");
});

test("locality extents use only other streets and never certify a street", async () => {
  const q = "Calle Prueba 8, Aldea Norte, 00000 Ejemplo";
  const extent = (name: string, north: number) => [
    name,
    40000000,
    north,
    -3000000,
    -3000000,
    "1",
    "2",
    "1",
    "2",
    2,
  ];
  const fallback =
    (streets: any[], copies = 1): Read =>
    async (keys) =>
      keys[0] === "l:ejemplo::@00000:aldea norte"
        ? Array.from({ length: copies }, () => ({
            k: keys[0],
            value: ["Ejemplo", "00000", "Aldea Norte", "abc", streets],
          }))
        : [];
  const nearby = extent("segunda", 40000200);
  const target = extent("prueba", 41000000);
  const r = (await forward(fallback([nearby, target]), q, true, 1)).results[0];
  assert.equal(r.matched_address, "Aldea Norte, Ejemplo");
  assert.equal(r.match_level, "locality");
  assert.equal(r.coordinates_level, "locality_extent");
  assert.equal(r.latitude, 40.0001);
  assert.ok("extent_ids" in r.source);
  assert.deepEqual(r.source.extent_ids, ["1", "2", "1", "2"]);
  assert.equal(
    (await forward(fallback([nearby]), q, false, 1)).results[0].codes,
    undefined,
  );
  for (const rows of [[target], [extent("segunda", 40100000)], []])
    assert.deepEqual((await forward(fallback(rows), q, true, 1)).results, []);
  assert.equal(
    (await forward(fallback([nearby], 2), q, true, 1)).ambiguous,
    true,
  );
});

test("sibling settlements only veto or flag, never supply the position", async () => {
  const input = "Calle Prueba 2, Aldea Norte, 00000 Ejemplo";
  let calls = 0;
  const scoped =
    (here: FixturePoint[], there: FixturePoint[]): Read =>
    async (keys) => {
      calls++;
      assert.ok(keys.includes("l:ejemplo::@00000:aldea norte"));
      assert.ok(keys.includes("l:ejemplo::prueba"));
      return [here, there].flatMap((points, i) =>
        points.length
          ? [
              {
                k: "l:ejemplo::prueba",
                value: [
                  "Ejemplo",
                  "00000",
                  "CALLE",
                  "Prueba",
                  "Portal",
                  points,
                  i ? "Aldea Sur" : "Aldea Norte",
                  String(i),
                ],
              },
            ]
          : [],
      );
    };
  const alt: FixturePoint = ["2", "00000", 41000000, -3000000, "42"];
  const blocked = await forward(scoped([high], [alt]), input, true, 5);
  assert.equal(calls, 1);
  assert.equal(blocked.ambiguous, true);
  assert.deepEqual(blocked.results, []);
  const bracket = await forward(
    scoped([low, high], [["4", "00000", 41000000, -3000000, "40"]]),
    "Calle Prueba 4, Aldea Norte, 00000 Ejemplo",
    true,
    5,
  );
  assert.equal(bracket.ambiguous, true);
  assert.equal(bracket.results[0].coordinates_level, "interpolation");
  assert.equal(bracket.results[0].latitude, 40.0001);
  const exact = await forward(scoped([low], [alt]), input, true, 5);
  assert.equal(exact.ambiguous, true);
  assert.equal(exact.results.length, 1);
  assert.equal(exact.results[0].latitude, 40);
  const otherZip = await forward(
    scoped([high], [["2", "00001", 41000000, -3000000, "42"]]),
    input,
    true,
    5,
  );
  assert.equal(otherZip.ambiguous, false);
  assert.equal(otherZip.results[0].match_level, "street");
});

test("a bare N can end a street name or introduce a house number", async () => {
  const q = parse("Calle Ensayo N 7, 00000 Ejemplo");
  assert.equal(q?.num, "7");
  assert.ok(q?.names.includes("ensayo"));
  assert.ok(q?.names.includes("ensayo n"));
  assert.ok(
    !parse("Calle Ensayo Nº 7, 00000 Ejemplo")?.names.includes("ensayo n"),
  );
  const read: Read = async (keys) =>
    keys.includes("s:ejemplo:ensayo n")
      ? [
          {
            k: "s:ejemplo:ensayo n",
            value: [
              "Ejemplo",
              "00000",
              "CALLE",
              "Ensayo N",
              "Portal",
              [["7", "00000", 40000000, -3000000, "24"]],
            ],
          },
        ]
      : [];
  assert.equal(
    (await forward(read, "Calle Ensayo N 7, 00000 Ejemplo", true, 1)).results[0]
      .match_level,
    "number",
  );
});
