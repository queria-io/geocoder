import test from "node:test";
import assert from "node:assert/strict";
import app, { parse } from "../src/index";
test("house letter, last postal group, unit notation", () => {
  for (const s of [
    "Prøvevej 12 A, 1. tv, 1234 Testby",
    "Proevevej12A DK-1234 Testby",
    "Prøvevej 12A, 2. 5678, 1234 Testby",
    "Prøvevej 12A st. th, 1234 Testby",
  ]) {
    const q = parse(s);
    assert.equal(q?.zip, "1234");
    assert.equal(q?.keys[0], "h/proevevej/12a");
  }
});
test("invalid requests fail before storage", async () => {
  const env = {
    INDEX: {
      async get() {
        throw Error("Unexpected read");
      },
    },
  };
  for (const url of [
    "forward?limit=6",
    "forward?address=x&extra=x",
    "reverse?latitude=-1&longitude=9",
    "autocomplete?address=z",
    "forward/batch",
  ]) {
    const res = await app.request("/v1/" + url, {}, env);
    assert.equal(res.status, 400);
  }
  const res = await app.request(
    "/v1/forward/batch",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ addresses: Array(26).fill("Test") }),
    },
    env,
  );
  assert.equal(res.status, 400);
});

import { postalReference, proposal, rank, sharedCode, type Site } from "../src/index";
const first: Site = ["Prøvevej", "12A", "1111", "Testby", null, "0101", 55, 12, 1, 1];
const second: Site = ["Prøvevej", "12A", "2222", "Andenby", null, "0202", 56, 10, 2, 6];
test("registration count breaks a tie but cannot remove uncertainty", () => {
  const q = parse("Prøvevej 12A")!;
  const hits = rank(q, [first, second], true, 1, {});
  assert.equal(hits.ambiguous, true);
  assert.equal(hits.results[0].codes?.postal_code, "2222");
  assert.equal(rank(q, [first, second], true, 1, { ambiguity: "reject" }).results.length, 0);
  assert.equal(
    rank(parse("Prøvevej 12A, 1111 Testby")!, [first, second], true, 1, {}).results[0].codes
      ?.postal_code,
    "1111",
  );
});
test("reference point does not claim an exact number", () => {
  const hit = rank(parse("Prøvevej 12, 1111 Testby")!, [first], false, 1, {}, true).results[0];
  assert.equal(hit.house_number, "");
  assert.equal(hit.match_level, "street");
  assert.equal(hit.coordinates_level, "street_reference");
  assert.equal(hit.formatted_address, "Prøvevej, 1111 Testby");
});
test("validate context before I/O", async () => {
  for (const extra of ["ambiguity=guess", "local_government_code=101"]) {
    const response = await app.request("/v1/forward?address=x&" + extra, {}, {});
    assert.equal(response.status, 400);
  }
});
test("distant numbers cannot supply a street reference", () => {
  const q = parse("Prøvevej 15, 1111 Testby")!;
  assert.equal(rank(q, [first], true, 5, {}, true).results.length, 0);
});

test("intersect complete candidate sets without voting on missing evidence", () => {
  assert.equal(sharedCode([[first, second], [first]]), "0101");
  assert.equal(sharedCode([[first], [second]]), undefined);
  assert.equal(
    sharedCode([
      [first, second],
      [first, second],
    ]),
    undefined,
  );
  assert.equal(sharedCode([[first], []]), undefined);
  const missing: Site = [...first];
  missing[5] = null;
  assert.equal(sharedCode([[first], [first, missing]]), undefined);
});
test("batch scope requires a list and cannot override a supplied code", async () => {
  for (const query of [
    "scope=single_municipality&address=x",
    "scope=city&address=x&address=y",
    "scope=single_municipality&address=x&address=y&local_government_code=0101",
  ]) {
    const res = await app.request("/v1/forward/batch?" + query, {}, {});
    assert.equal(res.status, 400);
  }
});
test("a street reference proposal requires unique majority support across rows", () => {
  assert.equal(proposal([[first], [first, second], []]), "0101");
  assert.equal(proposal([[first], [second]]), undefined);
  assert.equal(
    proposal([
      [first, second],
      [first, second],
      [first, second],
    ]),
    undefined,
  );
  assert.equal(proposal([[first, first], []]), undefined);
});

test("complete road memberships can narrow a reference without assuming a town", () => {
  const areas: [string, string][] = [
    ["1111", "0101"],
    ["2222", "0202"],
    ["3333", "0202"],
  ];
  assert.equal(postalReference(areas), undefined);
  assert.equal(postalReference(areas, "0202"), undefined);
  assert.deepEqual(postalReference(areas, "0101"), { zip: "1111", conditional: true });
  assert.deepEqual(
    postalReference(
      [
        ["2222", "0202"],
        ["2222", "0303"],
      ],
      "0101",
    ),
    { zip: "2222", conditional: false },
  );
});
