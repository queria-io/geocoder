// Exercise the private snapshot over the actual SDB. Never log address labels.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import app from "../src/index.ts";

const data = JSON.parse(execFileSync("python", ["-c", `
import json,duckdb
q=duckdb.sql("select k,uprn,pc,latitude,longitude,located,file from '.cache/homes.parquet' where file!='scot-lets.csv' order by k")
print(json.dumps([dict(zip(q.columns,r)) for r in q.fetchall()]))
`], { maxBuffer: 10000000 }));
const INDEX = {
  async get(key, { range } = {}) {
    assert(key.startsWith("gb/data/"));
    const path = "public/" + key.slice(3);
    if (!range) return new Response(readFileSync(path));
    const fd = openSync(path, "r");
    try {
      const bytes = Buffer.alloc(range.length);
      assert.equal(readSync(fd, bytes, 0, range.length, range.offset), range.length);
      return new Response(bytes);
    } finally {
      closeSync(fd);
    }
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

assert.equal(data.length, 8701);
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

const direct = (r, hit) => hit?.evidence === (r.file === "stirling.json" ? "short_let_register_uprn" : "housing_completion_uprn") &&
  hit.codes.uprn === r.uprn && hit.latitude === r.latitude && hit.longitude === r.longitude;
const postal = await check(data, r => r.k + ", " + r.pc, direct);
const bare = await check(data.filter(r => r.located), r => r.k, direct);
const ranges = JSON.parse(execFileSync("python", ["-c", `
import duckdb,json
print(json.dumps([r[0] for r in duckdb.sql("select k from '.cache/ranges.parquet'").fetchall()]))
`]));
const estimates = await check(ranges, k => k, (_, hit) =>
  hit?.coordinates_level === "interpolated" && !hit.codes.uprn && hit.match_level === "street");
console.log({ postal, bare, estimates });
assert.deepEqual([postal, bare, estimates], [8701, 7775, 236]);
const first = data.find(r => r.located);
const other = data.find(r => r.pc !== first.pc);
const [wrong, flat] = await forward([first.k + ", " + other.pc, "Flat 999, " + first.k]);
assert(!wrong?.codes?.uprn && !flat?.codes?.uprn);

const lets = data.filter(r => r.file === "stirling.json");
assert.equal(lets.length, 164);
assert.equal(await check(lets, r => r.k + ", " + lets.find(v => v.pc !== r.pc).pc,
  (_, hit) => !!hit?.codes?.uprn), 0);
assert.equal(await check(lets, r => "Flat 99999, " + r.k,
  (_, hit) => !!hit?.codes?.uprn), 0);
