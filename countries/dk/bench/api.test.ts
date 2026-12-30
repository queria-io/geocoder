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

import { referenceKeys, proposal, rank, sharedCode, type Site } from "../src/index";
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
    "scope=single_postal_code&address=x",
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

test("street evidence spans nearby stems across postal boundaries", () => {
  const keys = referenceKeys(parse("Prøvevej 12")!);
  assert.equal(keys.length, 9);
  assert.ok(keys.includes("n/proevevej/12"));
  assert.ok(!keys.includes("h/proevevej/12"));
  assert.ok(keys.includes("h/proevevej/14"));
  assert.ok(!keys.includes("h/proevevej/15"));
  assert.ok(referenceKeys(parse("Prøvevej 12B")!).includes("h/proevevej/12"));
  for (const n of [1, 999]) assert.equal(referenceKeys(parse("Prøvevej " + n)!).length, 5);
});
test("equal street estimates remain ambiguous across municipalities", () => {
  const q = parse("Prøvevej 12")!;
  const hit = rank(q, [first, second], true, 1, {}, true);
  assert.equal(hit.ambiguous, true);
  assert.equal(hit.results[0].match_level, "street");
  assert.equal(rank(q, [first, second], true, 1, { ambiguity: "reject" }, true).results.length, 0);
});

test("a year at the end of a street can precede a bare house number", () => {
  assert.equal(parse("Prøvevej af 1900 17A")?.keys[0], "h/proevevejaf1900/17a");
  assert.equal(parse("Prøvevej af 1900 17A, 1234 Testby")?.zip, "1234");
  assert.equal(parse("Prøvevej 17A 1234 2")?.zip, "1234");
  assert.equal(parse("Prøvevej DK-1234 2"), null);
});

test("unit evidence only breaks ties at exact entrances", () => {
  const a: Site = [...first],
    b: Site = [...second];
  a[10] = ["1 tv", "st th", "2 1234"];
  b[10] = ["1 th"];
  for (const input of ["Prøvevej 12A, 1. tv", "Prøvevej 12A st. TH", "Prøvevej 12A, 2. 1234"]) {
    const q = parse(input)!;
    assert.equal(q.zip, undefined);
    const hit = rank(q, [a, b], true, 1, {});
    assert.equal(hit.results[0].codes?.postal_code, "1111");
    assert.equal(hit.ambiguous, true);
    assert.equal(rank(q, [a, b], true, 1, {}, true).results[0].codes?.postal_code, "2222");
  }
  for (const input of [
    "Prøvevej 12A",
    "Prøvevej 12A, 9. tv",
    "Prøvevej 12A, 1. tv, 2222 Andenby",
  ]) {
    assert.equal(rank(parse(input)!, [a, b], true, 1, {}).results[0].codes?.postal_code, "2222");
  }
  assert.equal(parse("Prøvevej 12A, 2. 1234, 1111 Testby")?.unit, "2 1234");
});

import { aliasKeys, resolveAlias } from "../src/index";
test("street expansion requires a complete token and a unique eligible site", () => {
  const q = parse("Skt. Prøvevej 12A, 1111 Testby")!;
  assert.deepEqual(aliasKeys(q), ["h/sanktproevevej/12a"]);
  const bare = parse("Skt. Prøvevej 12A")!;
  assert.deepEqual(aliasKeys(bare), aliasKeys(q));
  assert.equal(resolveAlias(bare, [first, second]), undefined);
  assert.equal(resolveAlias(bare, [first]), first);
  assert.deepEqual(aliasKeys(parse("Skt. Prøvevej 12A, Testby")!), []);
  assert.deepEqual(aliasKeys(parse("Sktprøvevej 12A, 1111")!), []);
  assert.equal(resolveAlias(q, [first, second]), first);
  assert.equal(resolveAlias(q, [first, first]), undefined);
  assert.equal(resolveAlias(q, [second]), undefined);
});
test("postal scope can cross municipal borders and requires a unique common postal code", () => {
  const other: Site = [...second];
  other[2] = first[2];
  assert.equal(sharedCode([[first], [other]], 2), first[2]);
  assert.equal(sharedCode([[first], [other]]), undefined);
  assert.equal(
    sharedCode(
      [
        [first, second],
        [other, second],
      ],
      2,
    ),
    undefined,
  );
  assert.equal(sharedCode([[first], [second]], 2), undefined);
  assert.equal(sharedCode([[first], []], 2), undefined);
});

import { longForm } from "../src/index";
test("short road names keep each word and require a long registered form", () => {
  assert.ok(longForm("Prøveby Skovparks V.", "Prøveby Skovparks Vej"));
  assert.ok(longForm("Prøveby Skovparks Ve", "Prøveby Skovparks Vej"));
  assert.equal(longForm("Prøveby Skovparks", "Prøveby Skovparks Vej"), false);
  assert.equal(longForm("Prøveby Nyparks V.", "Prøveby Skovparks Vej"), false);
  assert.equal(longForm("Prøveby V.", "Prøveby Vej"), false);
  assert.equal(longForm("Prøveby Skovparks Vej", "Prøveby Skovparks Vejsti"), false);
});

import { partialPostcode } from "../src/index";
test("partial postal evidence requires independent streets and no conflicting exact key", () => {
  const third: Site = [...first];
  third[0] = "Testpladsen";
  const repeated: Site = [...first];
  repeated[1] = "18";
  assert.equal(partialPostcode([[first], [third], [], [first, second]]), first[2]);
  assert.equal(partialPostcode([[first], [third], [second], []]), undefined);
  assert.equal(partialPostcode([[first], [repeated], []]), undefined);
  assert.equal(partialPostcode([[first], [third, second], []]), undefined);
  assert.equal(partialPostcode([[first], [third]]), undefined);
  assert.equal(partialPostcode([[], []]), undefined);
});
test("known housing type only changes bare entrance ranking", () => {
  const a: Site = [...first],
    b: Site = [...second];
  b[10] = ["1 tv"];
  const q = parse("Prøvevej 12A")!;
  const single = { housing: "single_family" as const };
  const result = rank(q, [a, b], true, 2, single);
  assert.equal(result.ambiguous, true);
  assert.equal(result.candidate_count, 2);
  assert.deepEqual(
    result.results.map((x) => x.codes?.postal_code),
    ["1111", "2222"],
  );
  assert.deepEqual(
    result.results.map((x) => "housing_preferred" in x && x.housing_preferred),
    [true, false],
  );
  assert.equal(
    rank(q, [a, b], true, 1, { housing: "multi_family" }).results[0].codes?.postal_code,
    "2222",
  );
  assert.equal(rank(q, [a, b], true, 1, { ...single, ambiguity: "reject" }).results.length, 0);
  for (const input of ["Prøvevej 12A, 2222", "Prøvevej 12A, Andenby", "Prøvevej 12A, 1. tv"]) {
    const fixed = parse(input)!;
    assert.deepEqual(rank(fixed, [a, b], true, 2, single), rank(fixed, [a, b], true, 2, {}));
  }
  assert.deepEqual(rank(q, [a, b], true, 2, single, true), rank(q, [a, b], true, 2, {}, true));
});
test("invalid housing hints fail before reading the index", async () => {
  for (const route of [
    "/v1/forward?address=x&housing=flat",
    "/v1/forward/batch?address=x&housing=invalid",
  ]) {
    assert.equal((await app.request(route, {}, {})).status, 400);
  }
  const response = await app.request(
    "/v1/forward/batch",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ addresses: ["test"], housing: 1 }),
    },
    {},
  );
  assert.equal(response.status, 400);
});

test("bare street separators are positive evidence only", () => {
  const spaced: Site = [...first],
    joined: Site = [...second];
  spaced[0] = "Prøve Byvej";
  joined[0] = "Prøvebyvej";
  const run = (s: string) => rank(parse(s)!, [joined, spaced], true, 2, {});
  const selected = run("PRØVE Byvej 12A");
  assert.equal(selected.results[0].codes?.postal_code, "1111");
  assert.equal(selected.ambiguous, true);
  assert.equal(selected.candidate_count, 2);
  assert.equal(run("Prøvebyvej 12A").results[0].codes?.postal_code, "2222");
  assert.equal(run("Prøve Byvej 12A, 2222").results[0].codes?.postal_code, "2222");
  assert.equal(run("Prøve Byvej 12A, 2. tv").results[0].codes?.postal_code, "2222");
  assert.equal(
    rank(parse("Prøve Byvej 12A")!, [joined, spaced], true, 1, { ambiguity: "reject" }).results
      .length,
    0,
  );
  // An omitted dot must not penalize the road whose registered name has it.
  joined[0] = "Prøve. Byvej";
  assert.equal(run("Prøve Byvej 12A").results[0].codes?.postal_code, "2222");
  joined[0] = "Prøve Byvej";
  spaced[0] = "Prøve. Byvej";
  assert.equal(run("Prøve. Byvej 12A").results[0].codes?.postal_code, "1111");
  assert.equal(run("Prøve By.vej 12A").results[0].codes?.postal_code, "2222");
});
