import { test } from "node:test";
import assert from "node:assert/strict";
import { norm, parse, expand, forward } from "../src/match";
test("ligatures, accents and punctuation", () => {
  assert.equal(norm("L’Œuvre-du-Pré"), "l oeuvre du pre");
  assert.equal(expand("rte de st exemple"), "route de saint exemple");
  assert.equal(parse("BP 123"), null);
  assert.equal(
    parse("Appartement 5, 12bis avenue du Test 00000 Exemple")?.number,
    "12 bis",
  );
});
const street = {
  z: "00000",
  town: "Exemple",
  c: "00001",
  dep: "00",
  stamp: "2026-01-01",
  street: "Rue du Test",
  pts: [["12 bis", "48", "2", "test", "1", "entrée"]],
};
const read = async (keys: string[]) =>
  keys.flatMap((key): { key: string; value: any }[] =>
    key === "c/exemple"
      ? [{ key, value: "00000" }]
      : key === "s/00000/rue du test"
        ? [{ key, value: street }]
        : [],
  );
test("a missing number yields a way and no point identifier", async () => {
  const x = await forward(read, "14 rue du Test 00000 Exemple", false, 1);
  assert.equal(x.results[0].coordinates_level, "street");
  assert.equal(x.results[0].source.id, undefined);
  assert.equal(x.results[0].codes, undefined);
});
test("a missing postal code uses the locality", async () => {
  const x = await forward(read, "12 bis Rue du Test Exemple", true, 1);
  const source = x.results[0].source;
  assert.equal("row" in source && source.row, 1);
  assert.equal(x.results[0].codes?.commune, "00001");
});
test("ties survive truncation as ambiguity", async () => {
  const x = await forward(
    async (keys) => [...(await read(keys)), ...(await read(keys))],
    "12bis Rue du Test 00000",
    false,
    1,
  );
  assert.equal(x.results.length, 1);
  assert.equal(x.ambiguous, true);
});
test("municipality conflicts suppress exact street hits", async () => {
  assert.equal(
    (await forward(read, "12 bis Rue du Test 00000 Autre", true, 1)).results
      .length,
    0,
  );
});
test("localities carry no house precision", async () => {
  const places = async () => [
    {
      key: "l/00000/test",
      value: {
        town: "Exemple",
        z: "00000",
        place: "Test",
        a: 48,
        b: 2,
        c: "00001",
      },
    },
  ];
  const x = await forward(
    read,
    "123 Test 00000 Exemple",
    true,
    1,
    async () => [],
    places,
  );
  assert.equal(x.results[0].match_level, "locality");
  assert.equal(x.results[0].coordinates_level, "locality");
});
test("a missing year may be restored, a different year cannot", async () => {
  const date = { ...street, street: "Rue du 1 Mai 1900" };
  const lookup = async (keys: string[]) =>
    keys
      .filter((k) => k === "s/00000/rue du 1 mai 1900")
      .map((key) => ({ key, value: date }));
  const directory = async () => [
    {
      key: "p/00000",
      value: [
        date.street,
        date.c,
        date.town,
        date.dep,
        date.stamp,
        "48",
        "2",
        null,
        null,
      ],
    },
  ];
  const hit = await forward(
    lookup,
    "12 bis Rue du 1 Mai 00000 Exemple",
    true,
    1,
    directory,
  );
  assert.equal(hit.results[0]?.match_level, "address");
  const miss = await forward(
    lookup,
    "12 bis Rue du 1 Mai 1910 00000 Exemple",
    true,
    1,
    directory,
  );
  assert.equal(miss.results.length, 0);
});
test("fiscal labels require a matching municipality and preserve both sources", async () => {
  const directory = async () => [
    {
      key: "p/00000",
      value: [
        street.street,
        street.c,
        street.town,
        street.dep,
        street.stamp,
        "48",
        "2",
        null,
        null,
      ],
    },
  ];
  const places = async () => [
    {
      key: "t/00000/nom court",
      value: {
        c: street.c,
        way: "rue du test",
        id: "0002",
        stamp: "2026-12-09",
        row_number: 11,
      },
    },
  ];
  const hit = await forward(
    read,
    "12 bis Nom Court 00000 Exemple",
    true,
    1,
    directory,
    places,
  );
  const first = hit.results[0];
  assert.equal(first.source.id, "test");
  assert.equal(
    "alias_source" in first && (first.alias_source as { road: string }).road,
    "0002",
  );
  const wrong = await forward(
    read,
    "12 bis Nom Court 00000 Autre",
    true,
    1,
    directory,
    places,
  );
  assert.equal(wrong.results.length, 0);
});
test("municipality correction requires one code and an actual house point", async () => {
  const row = (c: string, t: string) => ({
    key: "p/00000",
    value: [
      street.street,
      c,
      t,
      street.dep,
      street.stamp,
      "48",
      "2",
      null,
      null,
    ],
  });
  const directory = async () => [row(street.c, street.town)];
  const fiscal = async () => [
    {
      key: "f/00000/ancien",
      value: { c: street.c, stamp: "2026-12-09", row_number: 4 },
    },
  ];
  const lookup = (n: string, t: string, d = directory) =>
    forward(read, n + " Rue du Test 00000 " + t, false, 1, d, fiscal);
  const x = await lookup("12 bis", "Ancien");
  assert.equal(x.results[0]?.match_level, "address");
  assert.equal(x.results[0]?.codes, undefined);
  assert.equal((await lookup("13", "Ancien")).results.length, 0);
  const none = async () => [];
  const unique = await forward(
    read,
    "12 bis Rue du Test 00000 Exemples",
    true,
    1,
    directory,
    none,
  );
  assert.equal(unique.results[0]?.codes?.commune, street.c);
  const both = async () => [...(await directory()), row("00002", "Exemplea")];
  const ambiguous = await forward(
    read,
    "12 bis Rue du Test 00000 Exemples",
    true,
    1,
    both,
    none,
  );
  assert.equal(ambiguous.results.length, 0);
});
test("only unambiguous nearby brackets produce a street estimate", async () => {
  const point = (n: string, lon: string) => [n, "48", lon, "test", n, "entree"];
  const a = point("10", "2.000"),
    b = point("14", "2.002");
  const query = async (pts: string[][], n = "12") => {
    const lookup = async () => [
      { key: "s/00000/rue du test", value: { ...street, pts } },
    ];
    return (await forward(lookup, n + " rue du test 00000 Exemple", false, 1))
      .results[0];
  };
  const x = await query([a, b, point("11", "2.0008")]);
  assert.equal(x.match_level, "street");
  assert.equal(x.coordinates_level, "interpolation");
  assert.ok(Math.abs(x.longitude - 2.001) < 1e-8);
  assert.equal(x.source.id, undefined);
  for (const pts of [
    [a],
    [a, a, b],
    [a, point("13", "2.002")],
    [a, point("14", "2.1")],
    [a, point("60", "2.001")],
  ]) {
    assert.equal((await query(pts)).coordinates_level, "street");
  }
  assert.equal(
    (await query([point("5000", "2"), point("5004", "2.002")], "5002"))
      .coordinates_level,
    "street",
  );
});
test("alternate postal codes require a single house in the same town", async () => {
  const other = { ...street, z: "00002", street: "Rue Jean Exemple" };
  const reader = async (keys: string[]) =>
    keys.flatMap((key) =>
      key === "c/exemple"
        ? [{ key, value: "00002" as any }]
        : key === "s/00002/rue jean exemple"
          ? [{ key, value: other }]
          : [],
    );
  const lookup = (n: string, code: string) =>
    forward(
      reader,
      n + " rue Jean 00000 Exemple",
      true,
      1,
      async (keys) =>
        keys.map((key) => ({
          key,
          value: [
            key === "p/00002" ? other.street : "Route du Test",
            key === "p/00002" ? code : street.c,
            street.town,
            "00",
            "2026",
            "48",
            "2",
            null,
            null,
          ],
        })),
      async () => [],
    );
  const ok = await lookup("12bis", street.c);
  assert.equal(ok.results[0].codes?.postal_code, "00002");
  assert.notEqual(
    (await lookup("20", street.c)).results[0]?.match_level,
    "address",
  );
  assert.notEqual(
    (await lookup("12bis", "00003")).results[0]?.match_level,
    "address",
  );
});
test("a recovered road does not read the municipal seat", async () => {
  const reads: string[] = [];
  const directory = async () => [
    {
      key: "p/00000",
      value: [
        street.street,
        street.c,
        street.town,
        "00",
        "2026",
        "48",
        "2",
        null,
        null,
      ],
    },
  ];
  const lookup = async (keys: string[]) => {
    reads.push(...keys);
    return [];
  };
  const found = await forward(
    read,
    "12 bis Rue Test 00000 Exemple",
    false,
    1,
    directory,
    lookup,
  );
  assert.equal(found.results[0].match_level, "address");
  assert.ok(!reads.some((k) => k.startsWith("m/") || k.startsWith("l/")));
  await forward(
    read,
    "42 Chemin Inconnu 00000 Exemple",
    false,
    1,
    directory,
    lookup,
  );
  assert.ok(reads.includes("m/00000"));
});
test("nearby suffixes locate a base number without claiming a house match", async () => {
  const query = async (number: string, lon = "2.0004") => {
    const pts = [
      ["12 bis", "48", "2", "bis", "31", "entree"],
      ["12 ter", "48", lon, "ter", "32", "entree"],
      ["120 bis", "48", "2.06", "far", "33", "entree"],
    ];
    const lookup = async () => [
      { key: "s/00000/rue du test", value: { ...street, pts } },
    ];
    return (
      await forward(lookup, number + " rue du Test 00000 Exemple", true, 1)
    ).results[0];
  };
  const hit = await query("12");
  assert.equal(hit.match_level, "street");
  assert.equal(hit.coordinates_level, "street");
  assert.equal(hit.source.id, undefined);
  assert.deepEqual(
    "suffix_rows" in hit.source && hit.source.suffix_rows,
    [31, 32],
  );
  assert.ok(Math.abs(hit.longitude - 2.0002) < 1e-8);
  assert.equal((await query("12 bis")).source.id, "bis");
  assert.ok(!("suffix_rows" in (await query("12", "2.04")).source));
  assert.ok(!("suffix_rows" in (await query("12 quater")).source));
});
test("unresolved house locations limit the influence of an outlying point", async () => {
  const locate = async (longitudes: number[], number = "5001") => {
    const pts = longitudes.map((lon, i) => [
      String(i + 1),
      "48",
      String(lon),
      "test",
      String(i + 1),
      "entree",
    ]);
    const lookup = async () => [
      { key: "s/00000/rue du test", value: { ...street, pts } },
    ];
    return (
      await forward(lookup, number + " rue du test 00000 Exemple", false, 1)
    ).results[0];
  };
  const near = [2, 2.001, 2.005];
  const hit = await locate(near);
  assert.equal(hit.coordinates_level, "street");
  assert.ok(Math.abs(hit.longitude - 2.0015) < 1e-8);
  assert.equal((await locate(near, "3")).longitude, 2.005);
  assert.ok(
    Math.abs((await locate([2, 2.001, 2.059])).longitude - 2.02) < 1e-8,
  );
});
test("French title and road abbreviations expand only in the retry directory", async () => {
  const name = "Chemin du Maréchal Exemple";
  const label = "s/00000/" + norm(name);
  const lookup = async (keys: string[]) =>
    keys.includes(label)
      ? [{ key: label, value: { ...street, street: name } }]
      : [];
  const directory = async () => [
    {
      key: "p/00000",
      value: [name, street.c, street.town, "00", "2026", "48", "2", null, null],
    },
  ];
  const hit = await forward(
    lookup,
    "12bis CHEM du MAL Exemple 00000 Exemple",
    false,
    1,
    directory,
    async () => [],
  );
  assert.equal(hit.results[0]?.source.id, "test");
});
test("a compact numbered cluster estimates only a street segment", async () => {
  const pts = [
    ["11", "48", "2", "a", "1"],
    ["13", "48", "2.001", "b", "2"],
    ["71", "48", "2.02", "c", "3"],
  ];
  async function lookup(n: string, points = pts) {
    const ways = async () => [
      { key: "s/00000/rue du test", value: { ...street, pts: points } },
    ];
    return (await forward(ways, n + " rue du test 00000 Exemple", false, 1))
      .results[0];
  }
  const x = await lookup("12");
  assert.equal(x.coordinates_level, "street");
  assert.equal(x.source.id, undefined);
  assert.ok("adjacent_rows" in x.source);
  assert.deepEqual(x.source.adjacent_rows, [1, 2]);
  assert.ok(Math.abs(x.longitude - 2.0005) < 1e-8);
  for (const other of [
    await lookup("12 bis"),
    await lookup("12", [...pts, pts[0]]),
    await lookup("12", [pts[0], ["13", "48", "2.1", "b", "2"]]),
    await lookup("5012", [
      ["5011", "48", "2", "a", "1"],
      ["5013", "48", "2.001", "b", "2"],
    ]),
  ])
    assert.equal("adjacent_rows" in other.source, false);
});
test("a housing complex may be indexed as a locality under its long name", async () => {
  const place = {
    place: "Résidence du Test",
    town: "Exemple",
    c: "00001",
    z: "00000",
    dep: "00",
    stamp: street.stamp,
    n: 2,
    a: 48,
    b: 2,
  };
  const directory = async () => [
    {
      key: "p/00000",
      value: ["Rue du Parc", "00001", "Exemple", "00", street.stamp, "48", "2"],
    },
  ];
  const empty = async () => [];
  for (const exact of [true, false]) {
    const places = async (keys: string[]) =>
      keys.flatMap((key) =>
        key === "l/00000/residence du test"
          ? [{ key, value: place }]
          : exact && key === "l/00000/res du test"
            ? [{ key, value: { ...place, a: 49 } }]
            : [],
      );
    const x = await forward(
      empty,
      "5008 res du test 00000 Exemple",
      true,
      1,
      directory,
      places,
    );
    assert.equal(x.results[0]?.coordinates_level, "locality");
    assert.equal(x.results[0]?.latitude, exact ? 49 : 48);
  }
});
test("country removal preserves municipality names ending in France", () => {
  for (const city of [
    "Fort-de-France",
    "Roissy-en-France",
    "Puiseux en France",
  ]) {
    for (const country of ["", ", France"]) {
      const q = parse("Rue du Test 00000 " + city + country);
      assert.equal(q?.city, norm(city));
    }
  }
  assert.equal(parse("Rue du Test 00000 Exemple, France")?.city, "exemple");
  assert.equal(parse("Rue du Test 00000 Bordeaux France")?.city, "bordeaux");
  assert.equal(
    parse("Rue du Test Fort-de-France")?.way,
    "rue du test fort de france",
  );
});
test("the directory can fail independently of an accepted fiscal alias", async () => {
  const fail = async () => {
    throw Error("directory unavailable");
  };
  const alias = async () => [
    {
      key: "t/00000/nom court",
      value: {
        c: street.c,
        way: "rue du test",
        id: "0002",
        stamp: street.stamp,
        row_number: 11,
      },
    },
  ];
  const hit = await forward(
    read,
    "12 bis Nom Court 00000 Exemple",
    true,
    1,
    fail,
    alias,
  );
  assert.equal(hit.results[0]?.source.id, "test");
  await assert.rejects(
    forward(read, "12 bis Nom Court 00000 Autre", true, 1, fail, alias),
    /directory unavailable/,
  );
  const exact = await forward(
    read,
    "12 bis rue du test 00000 Exemple",
    true,
    1,
    fail,
    fail,
  );
  assert.equal(exact.results[0]?.source.id, "test");
});
test("a verified island district prevents a weak subdivision match", async () => {
  const town = "Saint-Martin",
    c = "97801",
    z = "97150";
  const candidate = { ...street, town, c, z, street: "Rue du Belvédère" };
  const ways = async (keys: string[]) =>
    keys
      .filter((key) => key === "s/97150/rue du belvedere")
      .map((key) => ({ key, value: candidate }));
  const directory = async () => [
    {
      key: "p/97150",
      value: [candidate.street, c, town, "978", street.stamp, "18", "-63"],
    },
  ];
  const place = {
    place: "District Exemple",
    town,
    c,
    z,
    dep: "978",
    stamp: street.stamp,
    n: 15,
    a: 18,
    b: -63,
  };
  const query = async (code: string, zip = z) => {
    const places = async (keys: string[]) =>
      keys
        .filter((k) => k === "l/97150/district exemple")
        .map((key) => ({ key, value: { ...place, c: code } }));
    return (
      await forward(
        ways,
        "12 lot Belvédère District Exemple " + zip + " Saint-Martin",
        true,
        1,
        directory,
        places,
      )
    ).results[0];
  };
  const answer = await query(c);
  assert.equal(answer?.coordinates_level, "locality");
  assert.equal(answer?.source.id, undefined);
  assert.equal(answer?.codes?.commune, c);
  assert.notEqual((await query("97117"))?.match_level, "locality");
  assert.notEqual((await query(c, "00000"))?.match_level, "locality");
});
test("a matching postal lookup is reused and skipped on exact address hits", async () => {
  const calls: string[] = [];
  const track = async (keys: string[]) => {
    calls.push(...keys);
    return read(keys);
  };
  const directory = async () => [
    {
      key: "p/00000",
      value: [
        street.street,
        street.c,
        street.town,
        "00",
        street.stamp,
        "48",
        "2",
      ],
    },
  ];
  await forward(track, "12 bis Rue du Test 00000 Exemple", true, 1, directory);
  assert.ok(!calls.includes("c/exemple"));
  await forward(track, "11 rue des autres 00000 Exemple", true, 1, directory);
  assert.equal(calls.filter((k) => k === "c/exemple").length, 1);
});

test("an exact subdivision number must agree with the district", async () => {
  const town = "Exemple",
    z = "97200",
    c = "97201";
  const road = {
    ...street,
    town,
    z,
    c,
    street: "Lotissement des Cerises",
    pts: [["12", "14.6", "-61", "test", "1", "entrée"]],
  };
  const ways = async (keys: string[]) =>
    keys
      .filter((k) => k === "s/97200/lotissement des cerises")
      .map((key) => ({ key, value: road }));
  const directory = async () => [
    {
      key: "p/97200",
      value: [road.street, c, town, "972", street.stamp, "14.6", "-61"],
    },
  ];
  const query = async (number: string, a: number) => {
    const places = async (keys: string[]) =>
      keys
        .filter((k) => k === "l/97200/district exemple")
        .map((key) => ({
          key,
          value: {
            place: "District Exemple",
            town,
            c,
            z,
            dep: "972",
            stamp: street.stamp,
            n: 15,
            a,
            b: -61,
          },
        }));
    return (
      await forward(
        ways,
        number + " lot des Cerises District Exemple 97200 Exemple",
        true,
        1,
        directory,
        places,
      )
    ).results[0]?.coordinates_level;
  };
  assert.equal(await query("12", 14.601), "address");
  assert.equal(await query("12 bis", 14.601), "locality");
  assert.equal(await query("12", 14.9), "locality");
});

test("a prefetched locality cannot hide a unique fiscal alias", async () => {
  let calls = 0;
  const places = async (keys: string[]) => {
    calls++;
    assert.ok(keys.includes("l/00000/nom court"));
    assert.ok(keys.includes("t/00000/nom court"));
    return [
      {
        key: "l/00000/nom court",
        value: {
          town: street.town,
          c: street.c,
          place: "Nom Court",
          a: 48,
          b: 2,
          z: street.z,
        },
      },
      {
        key: "t/00000/nom court",
        value: {
          c: street.c,
          way: "rue du test",
          id: "0002",
          stamp: street.stamp,
          row_number: 11,
        },
      },
    ];
  };
  const hit = await forward(
    read,
    "5001 Nom Court 00000 Exemple",
    true,
    1,
    async () => [],
    places,
  );
  assert.ok("alias_source" in hit.results[0]);
  assert.equal(calls, 1);
});

test("mainland namesakes do not exhaust overseas postcode alternatives", async () => {
  const other = {
    ...street,
    z: "97402",
    c: "97401",
    street: "Rue Jean Exemple",
  };
  const ways = async (keys: string[]) =>
    keys.flatMap((key): { key: string; value: any }[] =>
      key === "c/exemple"
        ? ["00001", "00002", "00003", "97401", "97402"].map((value) => ({
            key,
            value,
          }))
        : key === "s/97402/rue jean exemple"
          ? [{ key, value: other }]
          : [],
    );
  const lookup = async (keys: string[]) =>
    keys.map((key) => {
      assert.ok(key.startsWith("p/974"));
      return {
        key,
        value: [
          key === "p/97402" ? other.street : "Route du Test",
          other.c,
          other.town,
          "974",
          street.stamp,
          "-21",
          "55",
        ],
      };
    });
  const hit = await forward(
    ways,
    "12bis rue Jean 97401 Exemple",
    true,
    1,
    lookup,
    async () => [],
  );
  assert.equal(hit.results[0]?.codes?.postal_code, "97402");
  assert.equal(hit.results[0]?.match_level, "address");
});

test("a town typo allows one exact road without inventing a house", async () => {
  const ask = (label: string, towns = ["Exemple"]) =>
    forward(
      read,
      label + " 00000 Exempla",
      false,
      1,
      async () =>
        towns.map((town, i) => ({
          key: "p/00000",
          value: [
            street.street,
            i ? "00002" : street.c,
            town,
            "00",
            street.stamp,
            "48",
            "2",
          ],
        })),
      async () => [],
    );
  const hit = (await ask("14 rue du Test")).results[0];
  assert.equal(hit?.match_level, "street");
  assert.equal(hit?.coordinates_level, "street");
  assert.equal(hit?.source.id, undefined);
  assert.equal(hit?.codes, undefined);
  assert.ok(
    hit && "municipality_match" in hit && hit.municipality_match === "spelling",
  );
  assert.equal((await ask("14 rue du Tests")).results.length, 0);
  assert.equal(
    (await ask("14 rue du Test", ["Exemple", "Exempli"])).results.length,
    0,
  );
  assert.equal(
    (await ask("12 bis rue du Test")).results[0]?.match_level,
    "address",
  );
});

test("a development label can recover a unique locality, never a house", async () => {
  const lookup = async (labels: string[]) =>
    forward(
      read,
      "14 Lot des Cerisiers 00000 Exemple",
      true,
      1,
      async () => [
        {
          key: "p/00000",
          value: [
            street.street,
            street.c,
            street.town,
            "00",
            street.stamp,
            "48",
            "2",
          ],
        },
      ],
      async (keys) =>
        labels.flatMap((name) => {
          const key = "l/00000/" + name;
          return keys.includes(key)
            ? [
                {
                  key,
                  value: {
                    town: street.town,
                    c: street.c,
                    z: street.z,
                    place: name,
                    a: 48,
                    b: 2,
                    stamp: street.stamp,
                    dep: "00",
                    n: 10,
                  },
                },
              ]
            : [];
        }),
    );
  const hit = (await lookup(["les cerisiers"])).results[0];
  assert.equal(hit?.coordinates_level, "locality");
  assert.ok("relaxed" in hit && hit.relaxed);
  assert.equal(
    (await lookup(["les cerisiers", "cerisiers"])).results[0]
      ?.coordinates_level,
    "municipality",
  );
  const direct = (await lookup(["lot des cerisiers", "cerisiers"])).results[0];
  assert.equal(direct?.formatted_address, "lot des cerisiers 00000 Exemple");
});

test("overseas retry counts all matching houses before applying the result limit", async () => {
  const ask = async (count: number, duplicates: number) => {
    const codes = Array.from({ length: count }, (_, i) => String(97402 + i));
    const ways = async (keys: string[]) =>
      keys.flatMap((key): { key: string; value: any }[] => {
        if (key === "c/exemple") return codes.map((value) => ({ key, value }));
        if (key !== "s/97405/rue jean exemple") return [];
        return [
          {
            key,
            value: {
              ...street,
              z: "97405",
              street: "Rue Jean Exemple",
              pts: Array(duplicates).fill(street.pts[0]),
            },
          },
        ];
      });
    return forward(
      ways,
      "12bis rue Jean 97401 Exemple",
      true,
      1,
      async (keys) =>
        keys.map((key) => ({
          key,
          value: [
            key === "p/97405" ? "Rue Jean Exemple" : "Route du Test",
            street.c,
            street.town,
            "974",
            street.stamp,
            "-21",
            "55",
          ],
        })),
      async () => [],
    );
  };
  assert.equal((await ask(5, 1)).results[0]?.codes?.postal_code, "97405");
  assert.notEqual((await ask(5, 2)).results[0]?.match_level, "address");
  assert.notEqual((await ask(9, 1)).results[0]?.match_level, "address");
});

test("a high locality number overlaps reads without overriding the street", async () => {
  const calls: string[] = [];
  const directory = async () => {
    calls.push("postal");
    throw Error("unavailable");
  };
  const track = async (keys: string[]) => {
    if (keys[0]?.startsWith("c/")) return read(keys);
    calls.push("street");
    return [
      {
        key: keys[0],
        value: { ...street, pts: [["5001", "48", "2", "test", "1", "entrée"]] },
      },
    ];
  };
  const exact = await forward(
    track,
    "5001 Les Pommiers 00000 Exemple",
    true,
    1,
    directory,
  );
  assert.deepEqual(calls, ["postal", "street"]);
  assert.equal(exact.results[0]?.match_level, "address");
  calls.length = 0;
  await forward(
    track,
    "5001 Rte des Pommiers 00000 Exemple",
    true,
    1,
    directory,
  );
  assert.deepEqual(calls, ["street"]);
  await assert.rejects(
    forward(
      async () => [],
      "5001 Les Pommiers 00000 Exemple",
      true,
      1,
      directory,
    ),
    /unavailable/,
  );
});

test("missing postcodes require a single plan and an unambiguous house on retry", async () => {
  const directory = async () => [
    {
      key: "p/00000",
      value: [
        street.street,
        street.c,
        street.town,
        "00",
        street.stamp,
        "48",
        "2",
      ],
    },
  ];
  const query = (number: string, lookup = read) =>
    forward(lookup, number + " Rue Test Exemple", true, 1, directory);
  const hit = (await query("12 bis")).results[0];
  assert.equal(hit?.match_level, "address");
  assert.ok("relaxed" in hit && hit.relaxed);
  assert.deepEqual((await query("17")).results, []);
  assert.deepEqual(
    (
      await query("12 bis", async (keys) => [
        ...(await read(keys)),
        ...(keys.includes("c/exemple")
          ? [{ key: "c/exemple", value: "00002" }]
          : []),
      ])
    ).results,
    [],
  );
  assert.deepEqual(
    (
      await query("12 bis", async (keys) => {
        const matches = await read(keys);
        return keys[0]?.startsWith("s/") ? [...matches, ...matches] : matches;
      })
    ).results,
    [],
  );
});

test("without a postcode, a high number may resolve to one exact locality", async () => {
  const key = "l/00000/les pommiers";
  const place = {
    key,
    value: {
      place: "Les Pommiers",
      z: street.z,
      town: street.town,
      c: street.c,
      a: 48,
      b: 2,
      stamp: street.stamp,
      dep: street.dep,
      n: 5,
    },
  };
  const directory = async () => [
    {
      key: "p/00000",
      value: [
        street.street,
        street.c,
        street.town,
        "00",
        street.stamp,
        "48",
        "2",
      ],
    },
  ];
  const query = (number: string, records = [place], codes = true) =>
    forward(
      read,
      number + " Les Pommiers Exemple",
      codes,
      1,
      directory,
      async (keys) => records.filter((r) => keys.includes(r.key)),
    );
  const hit = (await query("5000")).results[0];
  assert.equal(hit.match_level, "locality");
  assert.equal(hit.coordinates_level, "locality");
  assert.equal(hit.codes?.commune, street.c);
  assert.equal(hit.source.id, undefined);
  assert.equal(
    (await query("5000", [place], false)).results[0].codes,
    undefined,
  );
  assert.deepEqual((await query("4999")).results, []);
  assert.deepEqual((await query("5000", [place, place])).results, []);
  assert.deepEqual(
    (await query("5000", [{ key, value: { ...place.value, c: "00002" } }]))
      .results,
    [],
  );
  assert.deepEqual(
    (await query("5000", [{ key, value: { ...place.value, town: "Autre" } }]))
      .results,
    [],
  );
});
