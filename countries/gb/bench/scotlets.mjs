// Exercise the private snapshot over the actual SDB. Never log address labels.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.ts";

const data = JSON.parse(execFileSync("python", ["-c", `
import json,duckdb
q=duckdb.sql("select * from '.cache/homes.parquet' where file='scot-lets.csv' order by k")
print(json.dumps([dict(zip(q.columns,r)) for r in q.fetchall()]))
`], { maxBuffer: 18000000 }));
const buffers = new Map();
const INDEX = {
  async get(key, {range} = {}) {
    assert(key.startsWith("gb/data/"));
    if (!buffers.has(key)) buffers.set(key, readFileSync("public/" + key.slice(3)));
    const file = buffers.get(key);
    return new Response(range ? file.subarray(range.offset, range.offset + range.length) : file);
  },
};
async function forward(addresses) {
  const response = await app.request("/v1/forward/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ addresses, include: "codes" }),
  }, { INDEX });
  assert.equal(response.status, 200);
  return (await response.json()).results.map(x => x.results[0]);
}


async function check(rows, makeInput, predicate) {
  let count = 0;
  for (let i = 0; i < rows.length; i += 25) {
    const batch = rows.slice(i, i + 25);
    const results = await forward(batch.map(makeInput));
    assert.equal(batch.length, results.length);
    for (const [j, r] of batch.entries()) if (predicate(r, results[j])) count++;
  }
  return count;
}

assert.equal(data.length, 12513);
const eligible = data.filter(r => r.located);
assert.equal(eligible.length, 10291);
const hit = (r, top) => top?.codes?.uprn === r.uprn &&
  top.codes.admin_district_code === r.district && top.latitude === r.latitude &&
  top.longitude === r.longitude && top.evidence === "scottish_let_application_uprn";
const postal = await check(data, r => r.k + ", " + r.pc, hit);
console.log({ postal });
const bare = await check(eligible, r => r.k, hit);
const sample = data.filter((_, i) => i % 13 === 0);
const wrong = await check(sample, r => r.k + ", " + data.find(v => v.pc !== r.pc).pc,
  (r, top) => top?.codes?.uprn === r.uprn);
const unit = await check(sample, r => "Flat 999999, " + r.k,
  (r, top) => top?.codes?.uprn === r.uprn);
console.log({ bare, sample: sample.length, wrong, unit });
assert.deepEqual([postal, bare, wrong, unit], [data.length, eligible.length, 0, 0]);

const withheld = data.filter(r => !r.located);
assert.equal(withheld.length, 2222);
const leaked = await check(withheld, r => r.k, (r, top) =>
  top?.evidence === "scottish_let_application_uprn" && top.codes.uprn === r.uprn);
console.log({ withheld: withheld.length, leaked });
assert.equal(leaked, 0);
