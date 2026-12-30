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
