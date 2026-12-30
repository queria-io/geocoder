import assert from "node:assert/strict";
import { forward, parse, ordinal, reverse, autocomplete } from "../src/search";
const site = [
  1,
  "Example Street",
  "Example",
  "100",
  50,
  -100,
  null,
  "0000000",
  "Example",
  null,
];
const road = [
  2,
  "L",
  "Example Street",
  "Example",
  120,
  100,
  [50, -100],
  [51, -101],
  [52, -102],
];
const hits = async (_: string, keys: string[]) =>
  keys.flatMap((key) =>
    key.startsWith("p|")
      ? [{ key, data: site }]
      : key.startsWith("r|")
        ? [{ key, data: road }]
        : [],
  );
const exact = await forward(hits, "100 Example St, Example, MB");
assert.equal(exact.results[0].coordinates_level, "address");
const mid = await forward(hits, "110 Example St, Example, MB");
assert.equal(mid.results[0].latitude, 51);
assert.equal(mid.results[0].coordinates_level, "interpolated");
assert.equal(
  (await forward(hits, "111 Example St, Example, MB")).results[0]
    ?.coordinates_level,
  "road_segment",
);
assert.equal(
  (await forward(hits, "130 Example St, Example, MB")).results.length,
  0,
);
assert.equal(
  (await forward(hits, "110B Example St, Example, MB")).results.length,
  0,
);
assert.equal(
  parse("1-100 Rue de l'École Ouest, Montréal, QC")?.pairs[0][0],
  "rue de l ecole w",
);
assert.equal(parse("100 Example St unit 2, Example, MB")?.number, "100");
assert.equal(parse("100 Example St, Example, ZZ"), undefined);
assert.equal(ordinal("12th st"), "12 st");
assert.equal(ordinal("13 st"), "13th st");
assert.equal(ordinal("21 st"), "21st st");
assert.equal(
  (await reverse(async () => [], 50, -100, ["MB"], false)).length,
  0,
);
assert.equal((await autocomplete(hits, "Ex, Example, MB", 1)).length, 0);

const registerPoint = [
  "record",
  "Example Street",
  "Example",
  "100",
  51,
  -100,
  "A1A1A1",
  "1000000",
  "StatCan NAR 202612",
  "Example",
];
const mixed = async (region: string, keys: string[]) => [
  ...(await hits(region, keys)),
  { key: "p|example|example st|1", data: registerPoint },
];
const preferred = await forward(
  mixed,
  "100 Example St, Example, NL A1A 1A1",
  5,
  true,
);
assert.equal(preferred.results[0].evidence.dataset, "nar.address");
assert.equal(preferred.results[0].codes?.csd_year, 2026);
assert.equal(preferred.results[0].latitude, 51);
const uncertain = await forward(mixed, "100 Example St, Example, NL", 5, true);
assert.equal(uncertain.ambiguous, true);
assert.equal(uncertain.results[0].evidence.dataset, "oda.addresses");
assert.equal(uncertain.results[0].codes?.csd_year, 2016);

// Unit labels can also start a street name or be part of a locality name.
assert.equal(
  parse("10 Rue Applewood, Example, QC")?.pairs[0][0],
  "rue applewood",
);
assert.equal(parse("10 Example Street, Unit Z, SK")?.pairs[0][1], "unit z");
assert.equal(
  parse("10 Example Street Apt B2, Example, MB")?.pairs[0][0],
  "example st",
);

import { gridKeys, gridLookup } from "../src/grid";
import { similarity } from "../src/alternatives";
assert.equal(similarity("10 st", "11 st"), undefined);
assert.equal(similarity("example st n", "example st s"), undefined);
assert.equal(similarity("example st", "exampel st"), undefined);
assert.equal(similarity("example st", "exampl st"), "spelling");
assert.deepEqual(gridKeys("rd 12e", "10080"), [{ key: "d|y|12|10", f: 0.5 }]);
assert.equal(gridKeys("rd 12w", "10161").length, 0);
assert.equal(gridKeys("rd 12n", "10080").length, 2);
assert.equal(gridKeys("rd 12nw", "10080")[0].key, "d|x|-11|12");
const gridRead = async (_: string, keys: string[]) =>
  keys.map((key) => ({
    key,
    data: ["Example", 1, 50, -99, 51, -99, [1], [2]],
  }));
assert.equal(
  (
    await gridLookup(
      gridRead,
      "10080",
      "rd 12e",
      "elsewhere",
      (s) => s.toLowerCase(),
      false,
    )
  ).length,
  0,
);
assert.equal(
  (
    await gridLookup(
      gridRead,
      "10080",
      "rd 12e",
      "example",
      (s) => s.toLowerCase(),
      false,
    )
  )[0].latitude,
  50.5,
);

const mileRead = async (region: string, keys: string[]) =>
  keys[0].startsWith("d|")
    ? gridRead(region, keys)
    : keys
        .filter((k) => k === "b|example|12 rd e|10080")
        .map((key) => ({
          key,
          data: [
            ...registerPoint.slice(0, 3),
            "10080",
            ...registerPoint.slice(4),
          ],
        }));
assert.equal(
  (await forward(mileRead, "10080 Road 12E, Example, MB")).results[0]
    .coordinates_level,
  "survey_grid",
);

const bracketRead = async (_: string, keys: string[]) =>
  keys
    .filter((k) => k.startsWith("p|"))
    .flatMap((key) =>
      [100, 104].map((n, i) => ({
        key,
        data: [
          n,
          "Example Street",
          "Example",
          String(n),
          50 + i * 0.001,
          -100,
          null,
          "0000000",
          "Example",
          null,
        ],
      })),
    );
const estimate = await forward(
  bracketRead,
  "102 Example St, Example, MB",
  5,
  false,
  true,
  9,
);
assert.equal(estimate.results[0].coordinates_level, "interpolated");
assert.equal(
  (await forward(bracketRead, "101 Example St, Example, MB", 5, false, true, 9))
    .results.length,
  0,
);
assert.equal(
  (await forward(bracketRead, "106 Example St, Example, MB", 5, false, true, 9))
    .results.length,
  0,
);
const highway = await gridLookup(
  gridRead,
  "10080",
  "pth 55",
  "example",
  (s) => s.toLowerCase(),
  false,
  true,
  true,
);
assert.equal(highway[0].evidence.grid_key, "h|55|10");

import {
  numberedForms,
  civicVariation,
  localLabels,
  bilingualForms,
  roadForms,
  joinedName,
} from "../src/alternatives";
assert.deepEqual(numberedForms("12nd st", ordinal), []);
assert.deepEqual(numberedForms("01 ave", ordinal), []);
assert.deepEqual(numberedForms("21st ave", ordinal), []);
assert.ok(numberedForms("2nd ave n", ordinal).includes("second ave n"));
assert.ok(!numberedForms("2nd ave n", ordinal).includes("second ave s"));
assert.equal(civicVariation("example st n", "exampel st n"), "transposition");
assert.equal(civicVariation("example st n", "exampel st s"), undefined);
assert.equal(civicVariation("example st", "exampel rd"), undefined);
assert.equal(civicVariation("road 21", "road 12"), undefined);
const wordsOnly = async (_: string, keys: string[]) =>
  keys
    .filter((k) => k === "p|example|second ave|1")
    .map((key) => ({ key, data: [1, "Second Avenue", ...site.slice(2)] }));
const recovered = await forward(wordsOnly, "100 2nd Ave, Example, MB");
assert.equal(
  recovered.results[0].matched_address,
  "100 Second Avenue, Example, MB",
);
assert.equal(
  (await forward(wordsOnly, "100 2nd Ave, Example, ON")).results.length,
  0,
);

const legalRead = async (_: string, keys: string[]) =>
  keys
    .filter((k) => k === "r|city of example|example st")
    .map((key) => ({
      key,
      data: [...road.slice(0, 3), "City of Example", ...road.slice(4)],
    }));
const legalResult = await forward(
  legalRead,
  "110 Example St, Example, ON",
  5,
  false,
  true,
  12,
);
assert.equal(legalResult.results[0].city, "Example");
assert.equal(legalResult.results[0].coordinates_level, "interpolated");
assert.equal(
  legalResult.results[0].evidence.municipality_label,
  "City of Example",
);
assert.equal(
  (await forward(legalRead, "111 Example St, Example, ON", 5, false, true, 12))
    .results.length,
  0,
);
assert.equal(
  (await forward(legalRead, "110 Example St, Example, MB", 5, false, true, 12))
    .results.length,
  0,
);
assert.equal(
  (
    await forward(
      legalRead,
      "110 Example St, City of Example, ON",
      5,
      false,
      true,
      12,
    )
  ).results[0].city,
  "City of Example",
);
const shortRead = async (_: string, keys: string[]) =>
  keys
    .filter((k) => k === "r|city of example|example st")
    .map((key) => ({
      key,
      data: [
        ...road.slice(0, 3),
        "City of Example",
        120,
        100,
        [50, -100],
        [50.001, -100],
        [50.002, -100],
      ],
    }));
assert.equal(
  (await forward(shortRead, "110 Example St, Example, ON", 5, false, true, 13))
    .results[0].city,
  "Example",
);
assert.equal(
  (await forward(legalRead, "110 Example St, Example, ON", 5, false, true, 13))
    .results.length,
  0,
);

const civicNeighbours =
  (...points: (typeof site)[]) =>
  async (_region: string, keys: string[]) =>
    keys
      .filter((key) => key === "p|example|example st|1")
      .flatMap((key) => points.map((data) => ({ key, data })));
const neighbour = await forward(
  civicNeighbours(site),
  "104 Example St, Example, MB",
  5,
  true,
);
assert.equal(neighbour.results[0].match_level, "street");
assert.equal(neighbour.results[0].coordinates_level, "street");
assert.equal(
  neighbour.results[0].matched_address,
  "Example Street, Example, MB",
);
assert.deepEqual(neighbour.results[0].codes, { province: "MB" });
for (const input of [
  "105 Example St, Example, MB",
  "104A Example St, Example, MB",
  "104 Example St, Example, ON",
])
  assert.equal((await forward(civicNeighbours(site), input)).results.length, 0);
const distant = [...site];
distant[4] = 51;
assert.equal(
  (await forward(civicNeighbours(site, distant), "101 Example St, Example, MB"))
    .results.length,
  0,
);
const villages = async (_region: string, keys: string[]) =>
  keys.flatMap((key) => {
    if (key === "a|example|pin") return [{ key, data: ["pine wood villge"] }];
    if (key === "p|example|pine wood villge|1")
      return [{ key, data: [1, "Pine Wood Villge", ...site.slice(2)] }];
    return [];
  });
assert.equal(
  (await forward(villages, "100 Pinewood Vill, Example, MB")).results[0]
    .match_level,
  "address",
);
assert.equal(
  (await forward(villages, "100 Pinewood Rd, Example, MB")).results.length,
  0,
);

// A single distant point in this band indicates a discontinuous street.
const otherEnd = [...distant];
otherEnd[3] = "198";
assert.equal(
  (
    await forward(
      civicNeighbours(site, otherEnd),
      "101 Example St, Example, MB",
    )
  ).results.length,
  0,
);
const nextSite = [...site];
nextSite[3] = "102";
nextSite[4] = 50.0005;
const nearBand = civicNeighbours(site, nextSite);
assert.equal(
  (await forward(nearBand, "112 Example St, Example, MB")).results[0]
    .match_level,
  "street",
);
assert.equal(
  (await forward(nearBand, "113 Example St, Example, MB")).results.length,
  0,
);

const parts = async (_region: string, keys: string[]) =>
  keys.flatMap((key) => {
    const match = key.match(/^p\|example (n|s|part)\|example st\|1$/);
    if (!match) return [];
    const label =
      match[1] === "n"
        ? "Example (North)"
        : match[1] === "s"
          ? "Example (South)"
          : "Example Part";
    return [
      {
        key,
        data: [
          match[1],
          site[1],
          label,
          "100",
          match[1] === "n" ? 50 : 51,
          -100,
          ...site.slice(6),
        ],
      },
    ];
  });
const divided = await forward(parts, "100 Example St, Example, MB", 5, true);
assert.equal(divided.ambiguous, true);
assert.equal(divided.results.length, 2);
assert.equal(divided.results[0].city, "Example");
assert.equal(divided.results[0].alias, "census_qualifier");
assert.equal(
  (await forward(parts, "101 Example St, Example, MB")).results.length,
  0,
);

// Numbered streets: infer missing directions from a known street, never from a range alone.
const directed = (point: boolean) => async (_: string, keys: string[]) =>
  keys.flatMap<{ key: string; data: any[] }>((key) => {
    if (key === "a|example|4th") return [{ key, data: ["4th st e"] }];
    if (point && key === "p|example|4th st e|1")
      return [{ key, data: [1, "4th Street East", ...site.slice(2)] }];
    if (key === "r|example|4th st e")
      return [{ key, data: [2, "L", "4th Street East", ...road.slice(3)] }];
    return [];
  });
const fourth = "100 Fourth St, Example, MB";
assert.equal(
  (await forward(directed(true), fourth, 5, false, true, 23)).results[0].alias,
  "ordinal_direction",
);
assert.equal(
  (await forward(directed(false), fourth, 5, false, true, 23)).results.length,
  0,
);
assert.equal(
  (
    await forward(
      directed(true),
      "100 Fourth St West, Example, MB",
      5,
      false,
      true,
      23,
    )
  ).results.length,
  0,
);
const endings = async (_: string, keys: string[]) =>
  keys.flatMap((key) => {
    if (key === "t|example|ple") return [{ key, data: ["example st"] }];
    if (key === "p|example|example st|1") return [{ key, data: site }];
    return [];
  });
assert.equal(
  (await forward(endings, "100 Exxample St, Example, MB")).results[0].alias,
  "spelling",
);
assert.equal(
  (await forward(endings, "102 Exxample St, Example, MB")).results.length,
  0,
);
assert.equal(
  (await forward(endings, "100 Exxample St, Example, ON")).results.length,
  0,
);

assert.equal(localLabels("example cl w").get("example close w"), "street_type");
assert.equal(localLabels("example point").get("example pt"), "street_type");
assert.equal(localLabels("baie exemple").get("exemple bay"), "type_order");
assert.equal(
  localLabels("n example st").get("example st n"),
  "direction_order",
);
assert.equal(localLabels("n 8 rd").size, 0);
const originalOrder = async (region: string, keys: string[]) => [
  ...(await directed(true)(region, keys)),
  ...keys
    .filter((k) => k === "r|example|4th st")
    .map((key) => ({ key, data: [2, "L", "4th Street", ...road.slice(3)] })),
];
assert.equal(
  (await forward(originalOrder, fourth)).results[0].alias,
  "ordinal",
);

assert.equal(
  bilingualForms("baie exemple s").get("exemple bay s"),
  "bilingual_type",
);
assert.equal(bilingualForms("baie exemple s").has("exemple bay n"), false);
assert.equal(
  bilingualForms("chem exemple pt rd").get("exemple point rd"),
  "bilingual_type",
);
assert.equal(
  bilingualForms("exemple prom").get("exemple dr"),
  "bilingual_type",
);
assert.equal(bilingualForms("s 11 rd").size, 0);
const labelLookup = async (_: string, keys: string[]) =>
  keys.flatMap((key) => {
    if (key === "t|example|ple") return [{ key, data: ["example ave e"] }];
    if (key === "p|example|example ave e|1")
      return [
        {
          key,
          data: [1, "Example Avenue East", "Example (Part)", ...site.slice(3)],
        },
      ];
    if (key === "p|example|exemple bay s|1")
      return [
        { key, data: [2, "Exemple Bay South", "Example", ...site.slice(3)] },
      ];
    return [];
  });
const fromPostal = (
  await forward(labelLookup, "100 Example Ave, Example, MB", 5, true)
).results[0];
assert.equal(fromPostal.alias, "direction");
assert.equal(fromPostal.city, "Example");
assert.equal(
  (fromPostal.evidence as { subdivision_label?: string }).subdivision_label,
  "Example (Part)",
);
assert.equal(
  (await forward(labelLookup, "100 Example Ave West, Example, MB")).results
    .length,
  0,
);
assert.equal(
  (await forward(labelLookup, "100 Baie Exemple S, Example, MB")).results[0]
    .alias,
  "bilingual_type",
);
assert.equal(
  (await forward(labelLookup, "101 Baie Exemple S, Example, MB")).results
    .length,
  0,
);
assert.equal(
  (await forward(labelLookup, "100 Baie Exemple S, Example, ON")).results
    .length,
  0,
);

assert.equal(
  roadForms("govt rd allow w").get("government allowance rd w"),
  "road_allowance",
);
assert.equal(
  roadForms("government allowance rd s").has("government rd"),
  false,
);
assert.equal(
  roadForms("government allowance rd s").has("government rd n"),
  false,
);
assert.equal(roadForms("23 pth").get("provincial trunk 23 hwy"), "highway");
assert.equal(roadForms("23a pth").size, 0);
assert.equal(joinedName("ex ample st w"), "example st w");
assert.equal(joinedName("n example st"), undefined);
assert.equal(joinedName("1 example st"), undefined);

const otherBand: typeof labelLookup = async (region, keys) => [
  ...(await labelLookup(region, keys)),
  ...keys
    .filter((k) => k === "p|example|example ave|1")
    .map((key) => ({
      key,
      data: [1, "Example Avenue", "Example", "180", ...site.slice(4)],
    })),
];
assert.equal(
  (await forward(otherBand, "100 Example Ave, Example, MB")).results[0].alias,
  "direction",
);
assert.equal(
  (await forward(otherBand, "180 Example Ave, Example, MB")).results[0].alias,
  undefined,
);
assert.equal(
  (await forward(otherBand, "101 Example Ave, Example, MB")).results.length,
  0,
);

// A blockface spelling match must not become a building coordinate.
const blockOnly = async (_: string, keys: string[]) =>
  keys.flatMap((key) => {
    if (key === "u|example|exa")
      return [
        { key, data: ["example s way"] },
        { key, data: ["exam ple rd"] },
      ];
    if (
      key === "b|example|example s way|100" ||
      key === "b|example|exam ple rd|100"
    )
      return [{ key, data: [1, "Example's Way", ...site.slice(2)] }];
    return [];
  });
const blockAnswer = (await forward(blockOnly, "100 Examples Way, Example, MB"))
  .results[0];
assert.equal(blockAnswer.coordinates_level, "blockface");
assert.equal(blockAnswer.alias, "spacing");
assert.equal(
  (blockAnswer.evidence as { reference?: string }).reference,
  "blockface_centroid",
);
for (const query of [
  "101 Examples Way, Example, MB",
  "100 Example Rd, Example, MB",
  "100 Examples Way, Example, ON",
]) {
  assert.equal((await forward(blockOnly, query)).results.length, 0);
}

const legalType: Parameters<typeof forward>[0] = async (_, keys) => {
  const rows = [];
  for (const key of keys) {
    if (key === "a|example|exa") rows.push({ key, data: ["example st"] });
    if (key === "p|example|example st|1") rows.push({ key, data: site });
    if (key === "r|city of example|example rd")
      rows.push({
        key,
        data: [
          2,
          "L",
          "Example Road",
          "City of Example",
          100,
          110,
          [50, -90],
          [50.001, -90],
          [50.002, -90],
        ],
      });
  }
  return rows;
};
assert.equal(
  (await forward(legalType, "100 Example Rd, Example, ON")).results[0].alias,
  "municipal_prefix",
);
assert.equal(
  (await forward(legalType, "100 Example St, Example, ON")).results[0]
    .coordinates_level,
  "address",
);
assert.equal(
  (await forward(legalType, "100 Example Ave, Example, ON")).results[0].alias,
  "street_type",
);
