import assert from "node:assert/strict";
import app from "../src/index";
import { bucket } from "./local";
const call = (path: string, options?: RequestInit) =>
  app.request("http://localhost/v1/" + path, options, { INDEX: bucket });
const res = await call("forward?address=Sao%20Paulo%2FSP&include=codes");
const data = (await res.json()) as any;
assert.equal(data.results[0].codes.municipality_code, "3550308");
assert.equal((await call("forward?address=01000-000")).status, 200);
assert.equal((await call("forward?address=abc&limit=0")).status, 400);
assert.equal(((await (await call("forward?address=01000-123")).json()) as any).results.length, 0);
import { along, interpolate } from "../src/road";
assert.equal(
  along(
    [
      [0, 0],
      [1, 0],
      [3, 0],
    ],
    0.5,
  )?.longitude,
  1.5,
);
const fixture = JSON.stringify([
  1,
  "FIXTURE",
  9,
  1,
  2,
  4,
  [
    [0, 0],
    [1, 0],
  ],
]);
assert.equal(interpolate(fixture, 5, false)[0].longitude, 0.5);
assert.equal(interpolate(fixture, 6, false).length, 0);
const post = (addresses: string[]) =>
  call("forward/batch", { method: "POST", body: JSON.stringify({ addresses }) });
assert.equal((await post(Array(26).fill("01000000"))).status, 400);
assert.equal(
  ((await (await post(["01000000", "invalid"])).json()) as any).results[1].results.length,
  0,
);
assert.equal(
  ((await (await call("reverse?latitude=-23.627&longitude=-46.635")).json()) as any).results[0]
    .distance,
  0,
);
assert.equal(
  ((await (await call("autocomplete?address=Sao%20Pau")).json()) as any).results.length > 0,
  true,
);
assert.equal((await call("reverse?latitude=91&longitude=0")).status, 400);

import { parsePoint, pointRows } from "../src/points";
import type { Database } from "../src/sdb.generated";
const q = parsePoint("R 25 DE MARCO 500 APTO 123 EXEMPLO SP")!;
assert.equal(q.street, "RUA 25 DE MARCO");
assert.equal(q.number, 500);
assert.equal(q.city, "EXEMPLO");
assert.equal(parsePoint("RUA TESTE S N APTO 2 EXEMPLO SP"), undefined);
assert.equal(parsePoint("CAIXA POSTAL 123 EXEMPLO SP"), undefined);
function fake(cep: number, lat: number) {
  return {
    entries: {
      lookup: {
        many: async (keys: string[]) =>
          keys.map((k, i) => ({
            k,
            v: JSON.stringify([
              i
                ? [498, 1000000, -23000000, -46000000, 1, 6, 1, 1]
                : [502, cep, lat, -46000000, 1, 6, 2, 1],
            ]),
          })),
      },
    },
  } as unknown as Database;
}
const [middle] = await points(fake(1000000, -23001000), q, undefined, true);
assert.equal(middle.coordinates_level, "interpolation");
assert.equal(middle.latitude, -23.0005);
assert.equal(middle.codes?.postal_code, "01000000");
assert.equal((await points(fake(2000000, -23001000), q, undefined, false)).length, 0);
assert.equal((await points(fake(1000000, -23500000), q, undefined, false)).length, 0);
assert.equal((await points(fake(1000000, -23001000), q, "99999999", false)).length, 0);
assert.equal(parsePoint("ROD EXEMPLO KM 22 EXEMPLO SP"), undefined);
assert.equal(parsePoint("ROD EXEMPLO KM 22 51 EXEMPLO SP")?.number, 51);

import { numbered } from "../src/search";
import { recover } from "../src/points";
const summary = numbered(
  "fixture",
  [
    { latitude: 0, longitude: 0 },
    { latitude: 0, longitude: 1 },
  ],
  1,
);
assert.equal(summary.results.length, 1);
assert.equal(summary.ambiguous, true);
assert.ok(summary.max_distance_from_first_m! > 100000);
const testQ = { ...q, street: "RUA FANTASIA", number: 502 };
const directory = async () =>
  ({
    entries: {
      lookup: {
        many: async (keys: string[]) => {
          assert.deepEqual(keys, ["SP|EXEMPLO|FNTS", "SP|EXEMPLO|<FANT", "SP|EXEMPLO|>ASIA"]);
          return [{ k: keys[0], v: JSON.stringify(["RUA PHANTASIA"]) }];
        },
      },
    },
  }) as unknown as Database;
const recovered = await recover(fake(1000000, -23001000), directory, testQ, undefined, true);
assert.equal(recovered[0].street_variant, true);
assert.equal(recovered[0].coordinates_level, "address_point");
assert.equal(
  (await recover(fake(1000000, -23001000), directory, { ...testQ, number: 501 }, undefined, true))
    .length,
  0,
);
assert.equal(
  (await recover(fake(1000000, -23001000), directory, testQ, "99999999", false)).length,
  0,
);

import { resolveLocality } from "../src/points";
const localDB = {
  entries: {
    lookup: {
      many: async (keys: string[]) => {
        assert.deepEqual(keys, ["SP|EXEMPLO|RUA FANTASIA|502"]);
        return [
          {
            v: JSON.stringify([
              ["BAIRRO AZUL", "01234-000", -23000000, -46000000, 2, 7, 10, 1234567],
              ["AZUL", "01234-999", -23100000, -46100000, 1, 6, 12, 1234567],
              ["BAIRRO VERDE", "01234-998", -23200000, -46200000, 1, 8, 13, 1234567],
            ]),
          },
        ];
      },
    },
  },
} as unknown as Database;
const local = await resolveLocality(localDB, testQ, "BAIRRO AZUL", undefined, true);
assert.equal(local.length, 1);
assert.equal(local[0].codes?.postal_code, "01234000");
assert.equal(local[0].source_record, "municipio_logradouro_numero_cep_localidade.parquet:10");
assert.equal((await resolveLocality(localDB, testQ, "VERDE", undefined, false))[0].latitude, -23.2);
assert.equal((await resolveLocality(localDB, testQ, "AZUL", "01234000", false)).length, 0);
assert.equal((await resolveLocality(localDB, testQ, "LARANJA", undefined, false)).length, 0);

// A nationwide directory admits only unique municipalities. No retry
// without a state is allowed after a conflicting explicit state.
{
  const { forward } = await import("../src/search");
  const prefixes: string[] = [];
  const db = async (prefix = "") => {
    prefixes.push(prefix);
    return {
      entries: {
        lookup: {
          many: async (keys: string[]) =>
            keys.filter((k) => k === "u:EXEMPLO").map((k) => ({ k, v: "SP" })),
        },
      },
    } as unknown as Database;
  };
  for (const [address, expected] of [
    ["Rua Exemplo, 21, Exemplo", true],
    ["Rua Exemplo, 21, Exemplo, Brasil", true],
    ["Rua Exemplo, 21, Exemplo 01000-000", true],
    ["Rua Exemplo, 21, Homônimo", false],
    ["Rua Exemplo, 21, Exemplo - RJ", false],
    ["Rua Exemplo, 21, Exemplo - ZZ", false],
    ["Caixa Postal, 21, Exemplo", false],
    ["Rua Exemplo, 0, Exemplo", false],
    ["Rua Exemplo 21 Exemplo", false],
  ] as const) {
    prefixes.length = 0;
    await forward(db, address, true, 1);
    assert.equal(prefixes.includes("SP"), expected, address);
  }
}

// A supplementary spelling must lead to one numbered row in the same type.
const directoryFor = (streets: string[]) => async () =>
  ({
    entries: {
      lookup: {
        many: async (keys: string[]) =>
          keys.slice(1).map((k) => ({ k, v: JSON.stringify(streets) })),
      },
    },
  }) as unknown as Database;
const singleNumber = (count: number) =>
  ({
    entries: {
      lookup: {
        many: async (keys: string[]) =>
          keys.map((k) => ({
            k,
            v: JSON.stringify(
              Array.from({ length: count }, (_, i) => [
                502,
                1000000 + i,
                -23001000,
                -46000000,
                1,
                0,
                i + 1,
                1,
              ]),
            ),
          })),
      },
    },
  }) as unknown as Database;
for (const [input, candidate, count, expected] of [
  ["RUA FANTASIA", "RUA FANTAZIA", 1, 1],
  ["RUA FANTASIA", "RUA FANTARIA", 1, 1],
  ["RUA FANTASIA", "RUA FANTARIA", 2, 0],
  ["RUA FANTASIA", "AVENIDA FANTARIA", 1, 0],
  ["RUA CAMPO VERDE", "RUA CAMPO NOVO VERDE", 1, 1],
  ["RUA CAMPO NOVO VERDE", "RUA CAMPO VERDE", 1, 1],
  ["RUA CAMPO VERDE", "RUA CAMPO NOVO CLARO VERDE", 1, 0],
  ["RUA CAMPO VERDE", "RUA VERDE CAMPO", 1, 0],
  ["RUA FANTASIA 12", "RUA FANTASIA 13", 1, 0],
] as const) {
  const hits = await recover(
    singleNumber(count),
    directoryFor([candidate]),
    { ...testQ, street: input },
    undefined,
    true,
  );
  assert.equal(hits.length, expected, candidate);
  if (expected) assert.equal(hits[0].coordinates_level, "address_point");
}
const competing = (spread: number) =>
  ({
    entries: {
      lookup: {
        many: async (keys: string[]) => [
          {
            k: keys[0],
            v: JSON.stringify([
              [502, 1000000, -23001000, -46000000, 1, 0, 1, 1],
              [502, 2000000, -23101000, -46000000, 3, spread, 2, 1],
              [504, 2000000, -23101010, -46000000, 1, 0, 3, 1],
            ]),
          },
        ],
      },
    },
  }) as unknown as Database;
for (const [spread, postal] of [
  [25, "02000000"],
  [26, "01000000"],
] as const) {
  const hits = await points(competing(spread), testQ, undefined, true);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].codes?.postal_code, postal);
}

import { splitNumbered } from "../src/search";
for (const address of [
  "Rua Inventada, 25, Apto 72, Vila Azul, Cidade-Teste - SP",
  "Rua Inventada, 25 - Vila Azul - Cidade-Teste/SP",
  "Rua Inventada, 25, Vila Azul, Cidade-Teste, SP",
  "Rua Inventada, 25, Bloco B, Sala 2, Vila Azul, Cidade-Teste - SP, ",
])
  assert.deepEqual(splitNumbered(address), {
    base: "RUA INVENTADA 25 CIDADE TESTE",
    city: "CIDADE TESTE",
    district: "VILA AZUL",
    state: "SP",
  });
assert.equal(splitNumbered("Rua Inventada, 25, Vila Azul, Cidade-Teste")?.state, undefined);
assert.equal(splitNumbered("Rua Inventada, 25, Outro, Vila Azul, Cidade-Teste - SP"), undefined);
assert.equal(splitNumbered("Rua Inventada, 25, Apto 72, Cidade-Teste - SP")?.district, "");
const shortDB = (includeLiteral: boolean) =>
  ({
    entries: {
      lookup: {
        many: async () => [
          {
            v: JSON.stringify([
              ["JARDIM AZUL", "01234-000", -23000000, -46000000, 1, 0, 1, 1],
              ...(includeLiteral
                ? [["JD AZUL", "01234-001", -23100000, -46000000, 1, 0, 2, 1]]
                : []),
            ]),
          },
        ],
      },
    },
  }) as unknown as Database;
assert.equal(
  (await resolveLocality(shortDB(false), testQ, "JD AZUL", undefined, true))[0].locality,
  "JARDIM AZUL",
);
assert.equal(
  (await resolveLocality(shortDB(true), testQ, "JD AZUL", undefined, true))[0].locality,
  "JD AZUL",
);
assert.equal((await resolveLocality(shortDB(true), testQ, "JD AZUL", "01234000", true)).length, 0);
assert.equal(
  splitNumbered("Rua Inventada, Norte, 25, Zona - Sul, Cidade-Teste - SP")?.base,
  "RUA INVENTADA NORTE 25 CIDADE TESTE",
);
assert.equal(
  splitNumbered("Rua Inventada, Norte, 25, Zona - Sul, Cidade-Teste - SP")?.district,
  "ZONA SUL",
);

import { cluster } from "../src/points";
const streetDB = (spread: number, n: number, duplicate = false) =>
  ({
    entries: {
      lookup: {
        many: async () => [
          {
            v: JSON.stringify([
              ["AZUL", "01234000", -23000000 / 1e6, -46, n, spread, 21, 1],
              ...(duplicate ? [["AZUL", "01234999", -23, -46, 10, 150, 22, 1]] : []),
            ]),
          },
        ],
      },
    },
  }) as unknown as Database;
for (const [spread, n, expected] of [
  [50, 2, 1],
  [50.1, 2, 0],
  [10, 1, 0],
] as const) {
  const results = await cluster(streetDB(spread, n), testQ, "AZUL", undefined, true);
  assert.equal(results.length, expected);
  if (expected) assert.equal(results[0].match_level, "street");
}
assert.equal((await cluster(streetDB(10, 2, true), testQ, "AZUL", undefined, true)).length, 0);
assert.equal((await cluster(streetDB(10, 2, true), testQ, "AZUL", "01234000", true)).length, 1);
assert.equal((await cluster(streetDB(10, 2), testQ, "VERDE", "01234000", true)).length, 0);
assert.equal((await cluster(streetDB(10, 2), testQ, "", undefined, true)).length, 0);

// Corroboration uses the numbered point's CEP, even when omitted from the input.
for (const [input, localities, postal, expected] of [
  ["RUA CAMPO FANTASIA", ["CENTRO"], "01000000", 1],
  ["RUA CAMPO FANTASIA", ["CENTRO", "SUL"], "01000000", 0],
  ["RUA CAMPO FANTASIA", ["CENTRO"], "01000001", 0],
  ["RUA CAMPO FANTASIA", ["SUL"], "01000000", 0],
  ["RUA CAMPO NOVO", ["CENTRO"], "01000000", 0],
  ["AVENIDA CAMPO FANTASIA", ["CENTRO"], "01000000", 0],
] as const) {
  const groups = async () =>
    ({
      entries: {
        lookup: {
          many: async (keys: string[]) =>
            keys.map((k) => ({
              k,
              v: JSON.stringify(localities.map((name) => [name, postal, 0, 0, 2, 400, 7, 1])),
            })),
        },
      },
    }) as unknown as Database;
  const matches = await recover(
    singleNumber(1),
    directoryFor(["RUA CAMPO FORTUNA"]),
    { ...testQ, street: input },
    undefined,
    false,
    { locality: "CENTRO", groups },
  );
  assert.equal(matches.length, expected);
  if (expected)
    assert.equal(matches[0].locality_evidence, "municipio_logradouro_cep_localidade.parquet:7");
}

{
  const { forward } = await import("../src/search");
  const db = async (prefix?: string) =>
    prefix === "SP"
      ? singleNumber(2)
      : ({
          entries: {
            lookup: {
              many: async () =>
                prefix === "clusters"
                  ? [{ v: JSON.stringify([["CENTRO", "01000001", 0, 0, 1, 0, 9, 1]]) }]
                  : [],
            },
          },
        } as unknown as Database);
  for (const codes of [false, true]) {
    const r = await forward(db, "Rua Fantasia, 502, Centro, Exemplo - SP", codes, 1);
    const p = r.results[0];
    assert.equal(p.source_record, "municipio_logradouro_numero_cep.parquet:2");
    assert.equal("codes" in p, codes);
    assert.equal(
      "locality_evidence" in p && p.locality_evidence,
      "municipio_logradouro_cep_localidade.parquet:9",
    );
    assert.equal(r.ambiguous, true);
    const fixed = await forward(db, "Rua Fantasia, 502, Centro, Exemplo - SP 01000-000", codes, 1);
    assert.equal(fixed.results[0].source_record, "municipio_logradouro_numero_cep.parquet:1");
  }
}

async function points(...args: Parameters<typeof pointRows>) {
  return (await pointRows(...args)).direct;
}

// A district-specific interval can outrank a distant, unsupported number.
// Preserve both candidates, independent of output projection.
{
  const { forward } = await import("../src/search");
  const make =
    (conflict = false, near = false) =>
    async (prefix?: string) => {
      const rows =
        prefix === "SP"
          ? [
              [502, 1000000, near ? -23000000 : -23100000, -46000000, 1, 0, 1, 1],
              [500, 1000001, -23000000, -46000000, 1, 0, 2, 1],
              [504, 1000001, -23001000, -46000000, 1, 0, 3, 1],
            ]
          : prefix === "clusters"
            ? [
                ["CENTRO", "01000001", 0, 0, 3, 0, 4, 1],
                ...(conflict ? [["SUL", "01000001", 0, 0, 3, 0, 5, 1]] : []),
              ]
            : [];
      return {
        entries: { lookup: { many: async () => [{ v: JSON.stringify(rows) }] } },
      } as unknown as Database;
    };
  const input = "Rua Fantasia, 502, Centro, Exemplo - SP";
  for (const codes of [true, false]) {
    const r = await forward(make(), input, codes, 5);
    assert.deepEqual(
      r.results.map((p) => p.coordinates_level),
      ["interpolation", "address_point"],
    );
    assert.equal(r.ambiguous, true);
    assert.ok(r.results.every((p) => "codes" in p === codes));
    const first = r.results[0];
    assert.ok("second_source_record" in first && first.second_source_record.endsWith(":3"));
    assert.ok("locality_evidence" in first && String(first.locality_evidence).endsWith(":4"));
  }
  for (const db of [make(true), make(false, true)]) {
    const r = await forward(db, input, true, 1);
    assert.equal(r.results[0].coordinates_level, "address_point");
  }
  const fixed = await forward(make(), input + " 01000-000", true, 1);
  assert.equal(fixed.results[0].coordinates_level, "address_point");
}
