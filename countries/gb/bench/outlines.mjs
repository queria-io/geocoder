import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { db } from "./local.mjs";
import { building } from "../src/designations.ts";
const crosswalk = JSON.parse(readFileSync(".cache/designations/linked.json", "utf8"));
const uprns = new Set();
const rows = readFileSync(".cache/designations/keys.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));
const queries = [];
for (const row of rows) {
  const expected = crosswalk[row.ref];
  if (!expected || row.country !== "England") continue;
  const matches = (await db.premises.lookup(row.k)).filter((x) => x.reference === row.ref);
  assert.equal(matches.length, 1);
  const p = matches[0];
  const coded = building(p, true, undefined, false);
  assert.equal(coded.codes?.uprn, expected.uprn);
  assert.equal(coded.uprn_source.record, expected.object_id);
  assert(!building(p, false, undefined, false).codes);
  assert(!uprns.has(expected.uprn));
  uprns.add(expected.uprn);
  if (p.locality) queries.push({ address: coded.matched_address, expected });
}
assert.equal(uprns.size, 295);

assert.equal(queries.length, 261);
import app from "../src/index.ts";
import { openSync, closeSync, readSync } from "node:fs";
const INDEX = {
  async get(key, { range } = {}) {
    assert(key.startsWith("gb/data/"));
    const path = "public/" + key.slice(3);
    if (!range) return new Response(readFileSync(path));
    const fd = openSync(path, "r");
    try {
      const buf = Buffer.alloc(range.length);
      assert.equal(readSync(fd, buf, 0, buf.length, range.offset), buf.length);
      return new Response(buf);
    } finally {
      closeSync(fd);
    }
  },
};
for (let start = 0; start < queries.length; start += 25) {
  const batch = queries.slice(start, start + 25);
  const req = new Request("http://local/v1/forward/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ addresses: batch.map((q) => q.address), include: "codes" }),
  });
  const res = await app.fetch(req, { INDEX });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.results.length, batch.length);
  for (const [i, r] of body.results.entries()) {
    assert.equal(r.results.length, 1);
    assert(r.results[0].codes?.uprn === batch[i].expected.uprn);
    assert.equal(r.results[0].evidence, "number_street_built_up_area");
  }
}
console.log({ verified: uprns.size, queryable: queries.length });
