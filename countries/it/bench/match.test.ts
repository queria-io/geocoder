import assert from "node:assert/strict";
import test from "node:test";
import { forward, norm, reverse, covers } from "../src/match";
const city = [
  "municipality",
  "000000",
  "Città Fittizia",
  "ZZ",
  9,
  "istat",
  "000000",
  11,
  43,
  "",
  "",
  null,
];
const variants = new Map([
  ["c:citta fittizia", [city]],
  [
    "a:000000:via dell esempio 12b",
    [
      [
        "address",
        "000000",
        "Città Fittizia",
        "ZZ",
        9,
        "iternet",
        "demo",
        11,
        43,
        "Via dell'Esempio",
        "12/B",
        null,
      ],
    ],
  ],
  [
    "s:000000:via dell esempio",
    [
      [
        "street",
        "000000",
        "Città Fittizia",
        "ZZ",
        9,
        "iternet",
        "demo",
        11,
        43,
        "Via dell'Esempio",
        "",
        null,
      ],
    ],
  ],
]);
const lookup = async (keys: string[]) =>
  keys.flatMap((k) => variants.get(k) ?? []) as Awaited<
    ReturnType<Parameters<typeof forward>[0]>
  >;
test("accent and apostrophe normalization", () =>
  assert.equal(norm("Città D’Esempio"), "citta d esempio"));
test("preserve civic qualifiers and drop marked units", async () => {
  for (const q of [
    "Via dell'Esempio 12/B int. 4, 00000 Città Fittizia ZZ",
    "Citta Fittizia, Via dell’Esempio 12b",
  ]) {
    const r = await forward(lookup, q, true, 5);
    assert.equal(r.results[0]?.match_level, "address");
    assert.equal(r.results[0]?.codes?.municipality, "000000");
  }
});
test("never promote a missing suffix to a known civic", async () => {
  const r = await forward(
    lookup,
    "Via dell'Esempio 12, Citta Fittizia",
    false,
    1,
  );
  assert.equal(r.results[0]?.match_level, "street");
  assert.equal(r.results[0]?.codes, undefined);
});
test("reject conflicting province and PO boxes", async () => {
  for (const q of ["Citta Fittizia AB", "Casella postale 1 Citta Fittizia"])
    assert.deepEqual((await forward(lookup, q, false, 1)).results, []);
});
test("a floor or stair label can be part of a municipality", async () => {
  for (const name of ["Piano Fittizio", "Scala Fittizia", "Isola del Piano"]) {
    const read = async (keys: string[]) =>
      keys.includes("c:" + norm(name))
        ? ([[city[0], city[1], name, ...city.slice(3)]] as Awaited<
            ReturnType<typeof lookup>
          >)
        : [];
    const response = await forward(read, name + " ZZ", false, 1);
    assert.equal(response.results[0]?.match_level, "municipality");
  }
});
test("a commemorative year span belongs to the street", async () => {
  const keysSeen: string[] = [];
  const read: typeof lookup = async (keys) => {
    keysSeen.push(...keys);
    return lookup(keys);
  };
  await forward(read, "Via 1915-1918 12, Città Fittizia ZZ", false, 1);
  assert.ok(keysSeen.includes("a:000000:via 1915 1918 12"));
});
test("country and province after commas do not replace a municipality", async () => {
  for (const q of [
    "Via Fittizia 1, Città Fittizia, ZZ",
    "Via Fittizia 1, Città Fittizia, Italia",
  ])
    assert.equal(
      (await forward(lookup, q, false, 1)).results[0]?.match_level,
      "municipality",
    );
});
test("a numbered locality outranks its shorter locality name", async () => {
  const read: typeof lookup = async (keys) => {
    const rows = await lookup(keys);
    for (const label of ["Borgo", "Borgo 2"]) {
      if (keys.includes("l:000000:" + norm(label))) {
        rows.push([
          "locality",
          "000000",
          "Città Fittizia",
          "ZZ",
          9,
          "localita",
          label,
          11,
          43,
          label,
          "",
          null,
        ]);
      }
    }
    return rows;
  };
  for (const [number, expected] of [
    ["2", "Borgo 2"],
    ["7", "Borgo"],
  ]) {
    const reply = await forward(
      read,
      "Località Borgo " + number + ", Città Fittizia ZZ",
      true,
      1,
    );
    assert.equal(reply.results[0]?.source.id, expected);
  }
});
test("preserve a Latin qualifier on a letter suffix", async () => {
  const keysSeen: string[] = [];
  const read: typeof lookup = async (keys) => {
    keysSeen.push(...keys);
    return lookup(keys);
  };
  for (const suffix of ["B bis", "B ter", "B quater"]) {
    const query = "Via dell'Esempio 12/" + suffix + ", Città Fittizia ZZ";
    await forward(read, query, true, 1);
    assert.ok(
      keysSeen.includes(
        "a:000000:via dell esempio 12" + suffix.toLowerCase().replace(" ", ""),
      ),
    );
  }
  keysSeen.length = 0;
  await forward(
    read,
    "Via dell'Esempio 12/B Bisaccia, Città Fittizia ZZ",
    true,
    1,
  );
  assert.ok(!keysSeen.includes("a:000000:via dell esempio 12bbis"));
});

const square = (x: number, y: number, d: number): [number, number][] => [
  [x, y],
  [x + d, y],
  [x + d, y + d],
  [x, y + d],
  [x, y],
];
test("polygon coverage respects holes and tile edges", () => {
  const rings = [square(10, 40, 2), square(10.5, 40.5, 1)];
  assert.equal(covers(rings, 11, 41), false);
  assert.equal(covers(rings, 10.25, 41), true);
  assert.equal(covers(rings, 10.5, 41), true);
  assert.equal(covers(rings, 10, 40), true);
  assert.equal(covers(rings, 9, 41), false);
  assert.equal(covers(rings, 13, 40), false);
});
test("containment outranks a closer municipal proxy, but preserves civic hits", async () => {
  type Row = Awaited<ReturnType<typeof lookup>>[number];
  const town: Row = [
    "municipality",
    "000001",
    "Comune Esempio",
    "ZZ",
    9,
    "istat",
    "000001",
    11.15,
    43,
    "",
    "",
    null,
    [square(11, 43, 0.05)],
  ];
  const proxy: Row = [
    "municipality",
    "000002",
    "Altro Comune",
    "ZZ",
    9,
    "istat",
    "000002",
    11.0001,
    43,
    "",
    "",
    null,
  ];
  const read: typeof lookup = async (keys) => {
    assert.ok(keys.includes("b:220:860"));
    return [proxy, town, town];
  };
  const r = await reverse(read, 43, 11, true, 5);
  assert.equal(r.results[0].source.id, "000001");
  assert.equal(r.ambiguous, false);
  const address = await reverse(
    async (keys) => [
      ...(await read(keys)),
      ...(await lookup(["a:000000:via dell esempio 12b"])),
    ],
    43,
    11,
    true,
    5,
  );
  assert.equal(address.results[0].match_level, "address");
  assert.equal(address.results[0].distance_m, 0);
  assert.equal(
    (await reverse(async () => [proxy], 43, 11, true, 1)).results[0].source.id,
    "000002",
  );
});
test("disambiguate a compound civic from the same compact letters", async () => {
  const read: typeof lookup = async (keys) => {
    const rows = await lookup(keys);
    if (keys.includes("a:000000:via dell esempio 12ab")) {
      for (const number of ["12/AB", "12/A/B"]) {
        rows.push([
          "address",
          "000000",
          "Città Fittizia",
          "ZZ",
          9,
          "iternet",
          "demo",
          11,
          43,
          "Via dell'Esempio",
          number,
          null,
        ]);
      }
    }
    return rows;
  };
  const result = await forward(
    read,
    "Via dell'Esempio 12/A/B, Città Fittizia",
    true,
    5,
  );
  assert.equal(result.results.length, 1);
  assert.match(result.results[0].formatted_address, /12\/A\/B/);
  const spaced = await forward(
    read,
    "Via dell'Esempio 12 / A /B, Città Fittizia",
    true,
    5,
  );
  assert.deepEqual(spaced.results, result.results);
});

test("street-only registers preserve locality precision", async () => {
  const read: typeof lookup = async (keys) => {
    const rows = await lookup(keys);
    if (keys.includes("s:000000:via fittizia"))
      rows.push([
        "street",
        "000000",
        "Città Fittizia",
        "ZZ",
        3,
        "brescia",
        "road:seat",
        11,
        43,
        "Via Fittizia",
        "",
        null,
      ]);
    return rows;
  };
  const r = await forward(read, "Via Fittizia 9, Città Fittizia ZZ", true, 1);
  assert.equal(r.results[0].match_level, "street");
  assert.equal(r.results[0].coordinates_level, "locality");
  assert.equal(r.results[0].source.id, "road:seat");
});

test("a final year can be part of a street but cannot absorb a subcivic", async () => {
  const read: typeof lookup = async (keys) => {
    const rows = await lookup(keys);
    if (keys.includes("a:000000:via fittizia 1899"))
      rows.push([
        "street",
        "000000",
        "Città Fittizia",
        "ZZ",
        3,
        "brescia",
        "road:seat",
        11,
        43,
        "Via Fittizia 1899",
        "",
        null,
      ]);
    return rows;
  };
  const street = await forward(
    read,
    "Via Fittizia 1899, Città Fittizia ZZ",
    true,
    1,
  );
  assert.equal(street.results[0].match_level, "street");
  const sub = await forward(
    read,
    "Via Fittizia 18/99, Città Fittizia ZZ",
    true,
    1,
  );
  assert.equal(sub.results[0].match_level, "municipality");
});

test("expand Loc. only at the start of an address component", async () => {
  const seen: string[] = [];
  const read: typeof lookup = async (keys) => {
    seen.push(...keys);
    return lookup(keys);
  };
  await forward(read, "Loc. Esempio 4, Città Fittizia ZZ", true, 1);
  assert.ok(seen.includes("a:000000:localita esempio 4"));
  seen.length = 0;
  await forward(read, "Città Fittizia, Loc. Esempio 4", true, 1);
  assert.ok(seen.includes("a:000000:loc esempio 4"));
  assert.ok(seen.includes("a:000000:localita esempio 4"));
  seen.length = 0;
  await forward(read, "Via Loc. Esempio 4, Città Fittizia ZZ", true, 1);
  assert.ok(seen.includes("a:000000:via loc esempio 4"));
});

test("prefer literal Loc. when both register spellings exist", async () => {
  const read: typeof lookup = async (keys) => {
    const rows = await lookup(keys);
    for (const label of ["Località Esempio", "Loc. Esempio"]) {
      if (keys.includes("a:000000:" + norm(label) + " 4"))
        rows.push([
          "address",
          "000000",
          "Città Fittizia",
          "ZZ",
          9,
          "iternet",
          label,
          11,
          43,
          label,
          "4",
          null,
        ]);
    }
    return rows;
  };
  const reply = await forward(read, "Loc. Esempio 4, Città Fittizia", true, 5);
  assert.equal(reply.ambiguous, true);
  assert.deepEqual(
    reply.results.map((r) => r.source.id),
    ["Loc. Esempio", "Località Esempio"],
  );
});

test("skip absent street types without suppressing locality fallbacks", async () => {
  const seen: string[] = [];
  const hints = {
    streets: true,
    literal: false,
    expanded: true,
    places: true,
    numbered: false,
  };
  const read: typeof lookup = async (keys) => {
    seen.push(...keys);
    const rows = await lookup(keys);
    return rows.map((r) => {
      const copy: typeof r = [...r];
      if (copy[0] === "municipality") copy[13] = hints;
      return copy;
    });
  };
  const query = "Loc. Esempio 4, Città Fittizia ZZ";
  await forward(read, query, true, 1);
  assert.ok(seen.includes("a:000000:localita esempio 4"));
  assert.ok(seen.includes("l:000000:esempio"));
  assert.ok(!seen.includes("l:000000:esempio 4"));
  assert.ok(!seen.includes("a:000000:loc esempio 4"));
  seen.length = 0;
  hints.streets = false;
  hints.numbered = true;
  await forward(read, query, true, 1);
  assert.ok(seen.includes("l:000000:esempio 4"));
  assert.ok(!seen.some((k) => /^[as]:/.test(k)));
});

test("a five-digit civic before the town separator can coexist with a CAP", async () => {
  const seen: string[] = [];
  const read: typeof lookup = async (keys) => {
    seen.push(...keys);
    const rows = await lookup(keys);
    if (keys.includes("a:000000:via esempio 12345"))
      rows.push([
        "address",
        "000000",
        "Città Fittizia",
        "ZZ",
        9,
        "iternet",
        "demo",
        11,
        43,
        "Via Esempio",
        "12345",
        "00000",
      ]);
    return rows;
  };
  for (const cap of ["", "00000 "]) {
    seen.length = 0;
    const r = await forward(
      read,
      "Via Esempio 12345, " + cap + "Città Fittizia ZZ",
      true,
      1,
    );
    assert.equal(r.results[0].match_level, "address");
    assert.equal(seen.includes("z:00000"), Boolean(cap));
    assert.ok(!seen.includes("z:12345"));
  }
  for (const q of [
    "Via Esempio 4, 12345 Città Fittizia ZZ",
    "Via Esempio 4 12345, Città Fittizia ZZ",
    "Via Esempio 12345 Città Fittizia ZZ",
  ]) {
    seen.length = 0;
    await forward(read, q, true, 1);
    assert.ok(seen.includes("z:12345"));
    assert.ok(!seen.includes("a:000000:via esempio 12345"));
  }
});

test("distinguish a supplied district from words inside a street", async () => {
  const seen: string[] = [];
  const read: typeof lookup = async (keys) => {
    seen.push(...keys);
    const rows = await lookup(keys);
    if (keys.includes("d:000000:via esempio 4 b:zona fittizia"))
      rows.push([
        "address",
        "000000",
        "Città Fittizia",
        "ZZ",
        9,
        "iternet",
        "district-demo",
        11,
        43,
        "Via Esempio",
        "4/B",
        null,
      ]);
    return rows;
  };
  const hit = await forward(
    read,
    "Via Esempio 4/B, Zona Fittizia, Città Fittizia ZZ",
    true,
    5,
  );
  assert.equal(hit.results[0].source.id, "district-demo");
  seen.length = 0;
  await forward(
    read,
    "Via Esempio Zona Fittizia 4/B, Città Fittizia ZZ",
    true,
    5,
  );
  assert.ok(!seen.some((key) => key.startsWith("d:")));
  const miss = await forward(
    read,
    "Via Esempio 4/B, Altra Zona, Città Fittizia ZZ",
    true,
    5,
  );
  assert.equal(miss.results[0].match_level, "municipality");
});

test("an unmatched municipality cannot leave a two-letter province as the town", async () => {
  const read: typeof lookup = async (keys) =>
    keys.includes("c:xy")
      ? ([[city[0], city[1], "Xy", ...city.slice(3)]] as Awaited<
          ReturnType<typeof lookup>
        >)
      : [];
  for (const place of ["Xy", "Xy ZZ"])
    assert.equal(
      (await forward(read, "Via Fittizia 1, " + place, true, 1)).results.length,
      1,
    );
  assert.deepEqual(
    (await forward(read, "Via Fittizia 1, Fittizia XY", true, 1)).results,
    [],
  );
});

test("an ordinal or date can complete the street name", async () => {
  for (const label of ["Giardini 2° Gruppo", "Giardini del 1/2/03"]) {
    const read: typeof lookup = async (keys) => {
      const rows = await lookup(keys);
      if (keys.includes("s:000000:" + norm(label)))
        rows.push([
          "street",
          "000000",
          "Città Fittizia",
          "ZZ",
          9,
          "genova",
          "1:2",
          11,
          43,
          label,
          "",
          null,
        ]);
      return rows;
    };
    const result = await forward(read, label + ", Città Fittizia ZZ", true, 1);
    assert.equal(result.results[0]?.match_level, "street");
    assert.equal(result.results[0]?.coordinates_level, "locality");
  }
});

test("a numeric subnumber before a one-word district is not a new civic", async () => {
  const read: typeof lookup = async (keys) => {
    const rows = await lookup(keys);
    if (keys.includes("d:000000:via esempio 4 2:borgo"))
      rows.push([
        "address",
        "000000",
        "Città Fittizia",
        "ZZ",
        4,
        "trento",
        "subnumber-demo",
        11,
        46,
        "Via Esempio",
        "4/2",
        null,
      ]);
    return rows;
  };
  const hit = await forward(
    read,
    "Via Esempio 4/2, Borgo, Città Fittizia ZZ",
    true,
    5,
  );
  assert.equal(hit.results[0].source.id, "subnumber-demo");
});

function ruralLookup(
  names: string[],
  region = 1,
  streets = false,
): typeof lookup {
  return async (keys) => {
    const rows: Awaited<ReturnType<typeof lookup>> = [];
    if (keys.includes("c:citta fittizia"))
      rows.push([
        "municipality",
        "000000",
        "Città Fittizia",
        "ZZ",
        region,
        "localita",
        "seat",
        8,
        45,
        "",
        "",
        null,
        null,
        {
          streets,
          literal: false,
          expanded: false,
          places: true,
          numbered: false,
        },
      ]);
    names.forEach((name, i) => {
      if (keys.includes("l:000000:" + norm(name)))
        rows.push([
          "locality",
          "000000",
          "Città Fittizia",
          "ZZ",
          region,
          "localita",
          "p" + i,
          8.1,
          45,
          name,
          "",
          null,
        ]);
    });
    return rows;
  };
}

test("a road named for a settlement remains an ambiguous municipal match", async () => {
  const query = "Strada Esempio 3, Città Fittizia ZZ";
  const read = ruralLookup(["Esempio"]);
  const reply = await forward(read, query, true, 5);
  assert.equal(reply.ambiguous, true);
  assert.deepEqual(
    reply.results.map((x) => x.source.id),
    ["p0", "seat"],
  );
  assert.equal(reply.results[0].match_level, "municipality");
  assert.equal(reply.results[0].coordinates_level, "locality");
  assert.equal((await forward(read, query, false, 1)).ambiguous, true);
  for (const lookup of [
    ruralLookup(["Esempio"], 9),
    ruralLookup(["Esempio"], 1, true),
    ruralLookup(["Esempio", "Esempio"]),
  ])
    assert.equal(
      (await forward(lookup, query, true, 5)).results[0].source.id,
      "seat",
    );
  assert.equal(
    (await forward(read, query.replace("Strada", "Via"), true, 5)).results[0]
      .source.id,
    "seat",
  );
});

test("rural locality names can include their type", async () => {
  for (const [street, name] of [
    ["Cascina Esempio", "Cascina Esempio"],
    ["Borgata Esempio", "Borgata Esempio"],
    ["Cantone Esempio", "Esempio"],
  ]) {
    const hit = await forward(
      ruralLookup([name]),
      street + " 7, Città Fittizia ZZ",
      true,
      5,
    );
    assert.equal(hit.results[0]?.match_level, "locality");
    assert.equal(hit.results[0]?.source.id, "p0");
  }
});
