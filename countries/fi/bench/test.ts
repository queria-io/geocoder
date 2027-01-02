import assert from "node:assert/strict";
import { parse, forward } from "../src/forward";
import { score } from "./score";
const key = "a:åäöväg:10b";
assert.equal(parse("ÅÄÖväg 10 B, FI-00001")?.key, key);
assert.equal(parse("ÅÄÖväg 10b A 12, 00001")?.key, key);
assert.equal(parse("ÅÄÖväg 10–12")?.key, "a:åäöväg:10-12");
assert.equal(parse("PL 42"), undefined);
const sample = ["id", "ÅÄÖväg", "10b", "00001", "○○", "○○", "001", "61", "23"];
const read = async () => [
  sample,
  [...sample.slice(0, 3), "00002", ...sample.slice(4)],
];
assert.equal((await forward(read, "ÅÄÖväg 10b", false, 1)).ambiguous, true);
assert.equal(
  (await forward(read, "ÅÄÖväg 10b 00001", true, 5)).results.length,
  1,
);
assert.equal(
  (await forward(read, "ÅÄÖväg 10b 00003", true, 5)).results.length,
  0,
);
assert.deepEqual(
  score([
    { m: [], hit: -1 },
    { m: [25], hit: 0 },
  ]).within[25],
  { all: 0.5, answered: 1 },
);
const street = async (keys: string[]) =>
  keys[0].startsWith("r:") ? [sample] : [];
const approx = await forward(street, "ÅÄÖväg 10 00001", false, 1, true);
assert.equal(approx.results[0]?.coordinates_level, "street");
assert.equal(
  (await forward(street, "ÅÄÖväg 10", false, 1, true)).results.length,
  0,
);
const cities = async (keys: string[]) =>
  keys[0] === "m:exempel" ? [["001"]] : [sample];
assert.equal(
  (await forward(cities, "ÅÄÖväg 10b 00001 Exempel", true, 1)).results.length,
  1,
);

const distant = [...sample];
distant[0] = "z";
distant[7] = "61.01";
const group = async () => [distant, sample];
const limited = await forward(group, "ÅÄÖväg 10b", false, 1);
const complete = await forward(group, "ÅÄÖväg 10b", true, 5);
assert.equal(limited.results.length, 1);
assert.equal(limited.candidate_count, 2);
assert.equal(limited.farthest_candidate_distance, 1112);
assert.equal(
  complete.farthest_candidate_distance,
  limited.farthest_candidate_distance,
);
assert.equal(complete.results[0].source_id, limited.results[0].source_id);
const samePoint = await forward(read, "ÅÄÖväg 10b", false, 1);
assert.equal(samePoint.farthest_candidate_distance, 0);
assert.equal(samePoint.ambiguous, true);
const filtered = await forward(read, "ÅÄÖväg 10b 00002", false, 1);
assert.equal(filtered.candidate_count, 1);
assert.equal(filtered.farthest_candidate_distance, 0);
const none = await forward(read, "ÅÄÖväg 10b 00003", false, 1);
assert.equal(none.candidate_count, 0);
assert.equal(none.farthest_candidate_distance, null);
assert.equal(approx.candidate_count, 1);
assert.equal(approx.farthest_candidate_distance, 0);
const streetGroup = await forward(
  async (keys) => (keys[0].startsWith("r:") ? group() : []),
  "ÅÄÖväg 10 00001",
  false,
  1,
  true,
);
assert.equal(streetGroup.candidate_count, 2);
assert.equal(streetGroup.farthest_candidate_distance, 1112);

const local = [...sample];
local[4] = "Exempel";
local[5] = "Esimerkki";
const mismatch = "ÅÄÖväg 10b 00002 Exempel";
let reads = 0;
const one = async () => {
  reads++;
  return [local];
};
const retry = await forward(one, mismatch, true, 1, "locality");
assert.equal(reads, 1);
assert.equal(retry.results[0]?.postal_code_match, false);
assert.equal(retry.results[0]?.codes?.postal_code, "00001");
assert.equal((await forward(one, mismatch, true, 1)).candidate_count, 0);
assert.equal(
  (await forward(one, "ÅÄÖväg 10b 00002 Esimerkki", true, 1, "locality"))
    .candidate_count,
  1,
);
assert.equal(
  (await forward(one, "ÅÄÖväg 10b 00002", true, 1, "locality")).candidate_count,
  0,
);
assert.equal(
  (await forward(one, "ÅÄÖväg 10b 00002 Elsewhere", true, 1, "locality"))
    .candidate_count,
  0,
);
for (const [field, value] of [
  [3, "00003"],
  [6, "002"],
  [3, "00000"],
] as const) {
  const other = [...local];
  other[field] = value;
  assert.equal(
    (await forward(async () => [local, other], mismatch, true, 1, "locality"))
      .candidate_count,
    0,
  );
}
const exact = "ÅÄÖväg 10b 00001 Exempel";
assert.deepEqual(
  await forward(one, exact, true, 1, "locality"),
  await forward(one, exact, true, 1),
);

// An uppercase detached letter can identify a staircase or a subdivision.
const mainRow = [
  "main",
  "Testitie",
  "4",
  "00001",
  "Mallila",
  "",
  "005",
  "61",
  "23",
];
const letterRow = ["letter", "Testitie", "4B", ...mainRow.slice(3)];
const doorway = "Testitie 4 B 00001 Mallila";
const unitRead = async (keys: string[]) =>
  keys.includes("a:testitie:4") ? [mainRow] : [];
assert.equal((await forward(unitRead, doorway, true, 1)).candidate_count, 0);
const unit = await forward(unitRead, doorway, true, 1, "unit");
assert.equal(unit.results[0]?.ignored_staircase, "B");
const both = await forward(
  async () => [mainRow, letterRow],
  doorway,
  true,
  1,
  "unit",
);
assert.equal(both.results[0]?.source_id, "letter");
assert.equal(both.results[0]?.ignored_staircase, undefined);
assert.equal(both.candidate_count, 1);
for (const address of [
  "Testitie 4B 00001 Mallila",
  "Testitie 4 b 00001 Mallila",
  "Testitie 4 B Mallila",
  "Testitie 4 B 00001",
  "Testitie 4 B 00002 Mallila",
]) {
  assert.equal(
    (await forward(unitRead, address, true, 1, "unit")).candidate_count,
    0,
  );
}
for (const floor of ["2. krs", "3 kerros", "1. vån.", "4 våning"]) {
  const r = await forward(
    unitRead,
    "Testitie 4 B, " + floor + ", 00001 Mallila",
    true,
    1,
    "unit",
  );
  assert.equal(r.results[0]?.ignored_floor, true);
  assert.equal(r.results[0]?.ignored_staircase, "B");
}
assert.equal(
  (
    await forward(
      async () => [mainRow, [...mainRow.slice(0, 6), "006", "61", "23"]],
      doorway,
      true,
      1,
      "unit",
    )
  ).candidate_count,
  0,
);

import { directory } from "../src/directory";
const testCity = async (keys: string[]) => {
  assert.deepEqual(keys, ["d:049:åäöväg:10b"]);
  return ["1", "2"].map((id) => [
    "espoo",
    id,
    "ÅÄÖväg",
    "10b",
    "049",
    "60.21",
    "24.7",
  ]);
};
const cityHit = await directory(testCity, "ÅÄÖväg 10b 99998 Esbo", true, 1);
assert.equal(cityHit?.candidate_count, 2);
assert.equal(cityHit?.ambiguous, true);
assert.equal(cityHit?.results.length, 1);
assert.equal(cityHit?.results[0].postal_code_match, null);
assert.equal(cityHit?.results[0].codes?.municipality, "049");
assert.equal(await directory(testCity, "ÅÄÖväg 10b 99998", true, 1), undefined);
await assert.rejects(
  directory(
    async () => testCity(["d:049:åäöväg:10b"]),
    "ÅÄÖväg 10b 99998 Vanda",
    true,
    1,
  ),
  /Inconsistent directory source/,
);

import { recover } from "../src/extended";
const scopedRead = async (keys: string[]) =>
  keys[0] === "m:esbo" ? [["001"]] : keys[0].startsWith("a:") ? [sample] : [];
const district = "ÅÄÖväg 10b 00001 Centrum (Esbo)";
const recovered = await recover(scopedRead, district, true, 1);
assert.equal(recovered?.address, district);
assert.equal(recovered?.results[0].codes?.municipality, "001");
assert.equal(
  await recover(scopedRead, district.replace("Esbo", "Vanda"), true, 1),
  undefined,
);
assert.equal(
  await recover(scopedRead, district.replace("00001", "00002"), true, 1),
  undefined,
);
assert.equal(
  await recover(scopedRead, district.replace("00001", "00000"), true, 1),
  undefined,
);
assert.equal(
  await recover(
    async (keys) => (keys[0] === "m:esbo" ? [["002"]] : [sample]),
    district,
    true,
    1,
  ),
  undefined,
);
assert.equal(
  await recover(
    async (keys) => (keys[0] === "m:esbo" ? [["001"], ["002"]] : [sample]),
    district,
    true,
    1,
  ),
  undefined,
);
const anchor = [...sample];
anchor[2] = "";
anchor[4] = "Testby";
const approximate = await recover(
  async (keys) => (keys[0] === "r:åäöväg:00001" ? [anchor] : []),
  "ÅÄÖväg 11 00001 Testby",
  false,
  1,
);
assert.equal(approximate?.results[0].match_level, "street");
assert.equal(approximate?.results[0].coordinates_level, "street");
assert.equal(approximate?.results[0].codes, undefined);
const corrected = await recover(
  async (keys) =>
    keys[0].startsWith("a:")
      ? [[...anchor.slice(0, 2), "10b", ...anchor.slice(3)]]
      : [],
  "ÅÄÖväg 10b 00002 Testby",
  true,
  1,
);
assert.equal(corrected?.results[0].codes?.postal_code, "00001");

import { premises } from "../src/premises";
const nameRow = [
  "site",
  "Övning, Ö",
  null,
  "00001",
  "Testby",
  "Testby",
  "001",
  "61",
  "23",
] as unknown as string[];
const noRows = async () => [];
const sites = async (keys: string[]) =>
  keys[0] === "n:övningö:00001" ? [nameRow] : [];
const noNumber = "Övning, Ö 00001 Testby";
const named = await premises(noRows, sites, noNumber, true, 1);
assert.equal(named?.results[0].match_level, "address_name");
assert.equal(named?.results[0].coordinates_level, "building");
assert.equal(named?.results[0].codes?.municipality, "001");
assert.equal(
  await premises(noRows, sites, noNumber.replace(",", ""), true, 1),
  undefined,
);
assert.equal(
  await premises(
    noRows,
    sites,
    noNumber.replace("Testby", "Teststad"),
    true,
    1,
  ),
  undefined,
);
assert.equal(
  await premises(noRows, async () => [nameRow, nameRow], noNumber, true, 1),
  undefined,
);
const buildings = async (keys: string[]) =>
  keys[0] === key
    ? [[...sample.slice(0, 4), "Testby", ...sample.slice(5)]]
    : [];
for (const tag of [
  "rak. 4, B-rappu",
  "B-talo",
  "hus C",
  "ovi 3",
  "2 ja 3. krs",
]) {
  const heading = "ÅÄÖväg 10b, " + tag + " 00001 Testby";
  const answer = await premises(buildings, noRows, heading, true, 1);
  assert.equal(answer?.address, heading);
  assert.equal(answer?.results[0].match_level, "house_number");
}
for (const suffix of [
  "Annanväg 2",
  "11",
  "/ 15",
  "rak. 2, Annanväg 3",
  "- 20",
  "00002 Testby",
]) {
  assert.equal(
    await premises(
      buildings,
      noRows,
      "ÅÄÖväg 10b, " + suffix + " 00001 Testby",
      true,
      1,
    ),
    undefined,
  );
}

import { endpoints, postalDetail } from "../src/postal";
const endpointRows = [
  ["first", "ÅÄÖväg", "10", "00001", "Testby", "Testby", "001", "60", "24"],
  [
    "second",
    "ÅÄÖväg",
    "12",
    "00001",
    "Testby",
    "Testby",
    "001",
    "60.0004",
    "24",
  ],
];
const interval = "ÅÄÖväg 10–12 00001 Testby";
const pairHit = await endpoints(
  async (keys) => {
    assert.deepEqual(keys, ["a:åäöväg:10", "a:åäöväg:12"]);
    return [...endpointRows].reverse();
  },
  interval,
  false,
  1,
);
assert.equal(pairHit?.candidate_count, 2);
assert.equal(pairHit?.ambiguous, true);
assert.equal(pairHit?.results.length, 1);
assert.equal(pairHit?.results[0].source_id, "first");
assert.equal(pairHit?.results[0].match_level, "street");
assert.equal(pairHit?.results[0].codes, undefined);
for (const [i, value] of [
  [3, "00002"],
  [6, "002"],
  [7, "61"],
] as const) {
  const conflict = structuredClone(endpointRows);
  conflict[1][i] = value;
  assert.equal(
    await endpoints(async () => conflict, interval, true, 5),
    undefined,
  );
}
assert.equal(
  await endpoints(
    async () => [...endpointRows, endpointRows[1]],
    interval,
    true,
    5,
  ),
  undefined,
);
assert.equal(
  await endpoints(
    async () => endpointRows,
    interval.replace("10–12", "12–10"),
    true,
    5,
  ),
  undefined,
);
const postalRead = async (keys: string[]) =>
  keys[0] === "p:00001" ? [["F", "Testi - Koe-alue", "Testby - Provby"]] : [];
for (const label of ["Koe-alue", "Provby"]) {
  const query = "ÅÄÖväg 10b, " + label + " 00001 Testby";
  const detail = await postalDetail(buildings, postalRead, query, true, 1);
  assert.equal(detail?.address, query);
  assert.equal(detail?.results[0].source_id, "id");
  assert.equal(detail?.results[0].codes?.postal_code, "00001");
}
for (const suffix of ["alue", "Test", "Other", "Provby 2"]) {
  assert.equal(
    await postalDetail(
      buildings,
      postalRead,
      "ÅÄÖväg 10b, " + suffix + " 00001 Testby",
      false,
      1,
    ),
    undefined,
  );
}
assert.equal(
  (
    await postalDetail(
      buildings,
      noRows,
      "PL 4, besöksadress: ÅÄÖväg 10b 00001 Testby",
      true,
      1,
    )
  )?.results[0].source_id,
  "id",
);
