// Exercise the private snapshot over the actual SDB. Never log address labels.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.ts";

const data = JSON.parse(execFileSync("python", ["-c", `
import json,duckdb
q=duckdb.sql("select k,reference,latitude,longitude,title,locality from '.cache/components.parquet' where starts_with(k,'T:') order by k")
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

assert.equal(data.length, 10467);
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

const label = r => r.k.slice(2).replaceAll("|", ", ");
// Even a valid source name may contain a reserved unit marker.
const reserved = r => /\b(FLAT|UNIT|APT|APARTMENT|ROOM|FLOOR|SUITE|BLOCK|PO BOX|BFPO|FREEPOST)\b/.test(r.k.split("|")[0]);
const refused = await check(data.filter(reserved), label, (_, hit) => !hit?.codes?.uprn);
const hits = await check(data.filter(r => !reserved(r)), label, (r, hit) =>
  hit?.codes?.uprn === r.reference.slice(5) && hit.match_level === "premise" &&
  hit.latitude === r.latitude && hit.longitude === r.longitude &&
  hit.evidence === "register_name_with_nearby_locality");
const wrong = await check(data.slice(0, 500), r => "Flat 999999, " + label(r),
  (_, hit) => !!hit?.codes?.uprn);
const unknown = await check(data.slice(0, 500), r => label(r) + " UNKNOWN",
  (_, hit) => !!hit?.codes?.uprn);
console.log({ hits, refused, wrong, unknown });
assert.deepEqual([hits, refused, wrong, unknown], [10424, 43, 0, 0]);
