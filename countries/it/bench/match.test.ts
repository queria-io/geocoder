import assert from "node:assert/strict";
import test from "node:test";
import { forward, norm } from "../src/match";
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
