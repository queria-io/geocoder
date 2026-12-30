// Exercise the private snapshot over the actual SDB. Never log address labels.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import app from "../src/index.ts";
import { registerKey } from "../src/registers.ts";

const data = JSON.parse(execFileSync("python", ["-c", `
import json,duckdb
q=duckdb.sql("select * from '.cache/registers.parquet' order by k")
print(json.dumps([dict(zip(q.columns,r)) for r in q.fetchall()]))
`], { maxBuffer: 6000000 }));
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

assert.equal(data.length, 4237);
let direct = 0, proxy = 0, existing = 0;
for (let i = 0; i < data.length; i += 25) {
  const batch = data.slice(i, i + 25);
  assert(batch.every(r => registerKey(r.k) === r.k));
  const hits = await forward(batch.map(r => r.k));
  assert.equal(hits.length, batch.length);
  for (const [j, r] of batch.entries()) {
    const item = hits[j];
    assert(item);
    if (r.uprn) {
      assert(item.coordinates_level === "property" && item.codes.uprn === r.uprn);
      assert(item.coordinate_source.record === r.directory);
      direct++;
    } else if (item.coordinates_level === "postcode") {
      assert(item.evidence === "register_label_postcode" && !item.codes.uprn);
      assert(item.postcode_source.record === r.record);
      proxy++;
    } else {
      assert(item.coordinates_level === "building" && r.council === "LEI");
      existing++;
      continue;
    }
    assert(item.source.record === r.origin);
    assert(item.latitude === r.latitude && item.longitude === r.longitude);
  }
}
assert.deepEqual([direct, proxy, existing], [111, 4125, 1]);
const example = data.find(r => r.uprn);
const other = data.find(r => r.uprn && r.pc !== example.pc);
const [ok, wrong, flat] = await forward([
  example.k + ", " + example.pc,
  example.k + ", " + other.pc,
  "Flat 999, " + example.k,
]);
assert(ok?.codes.uprn === example.uprn);
assert(!wrong?.codes?.uprn && !flat?.codes?.uprn);
console.log({ direct, proxy, existing });
