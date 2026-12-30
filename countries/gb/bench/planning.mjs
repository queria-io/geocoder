// Exercise the private snapshot over the actual SDB. Never log address labels.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import app from "../src/index.ts";
import { planningKey } from "../src/planning.ts";

const data = JSON.parse(execFileSync("python", ["-c", `
import json,duckdb
q=duckdb.sql("select file,k,uprn,pc,latitude,longitude,ref from '.cache/planning.parquet' order by k")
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

assert.equal(data.length, 20679);
assert(data.every(r => planningKey(r.k) === r.k));
const direct = data.filter(r => r.uprn);
assert.equal(direct.length, 2648);
const sample = direct.concat(data.filter(r => !r.uprn).slice(0, 100));
for (let i = 0; i < sample.length; i += 25) {
  const batch = sample.slice(i, i + 25);
  const hits = await forward(batch.map(r => r.k));
  for (const [j, r] of batch.entries()) {
    const hit = hits[j];
    assert(hit?.latitude === r.latitude && hit.longitude === r.longitude);
    assert(hit.codes.uprn === (r.uprn || undefined));
    assert(hit.coordinates_level === (r.uprn ? "property" : "postcode"));
    assert(hit.evidence === (r.ref ? "listed_feature_uprn" : r.file.includes("-pr3-") ? "tree_register_uprn" : r.uprn ? "planning_label_uprn" : "planning_label_postcode"));
  }
}
for (const r of [direct.find(x => x.ref), direct.find(x => !x.ref)]) {
  const other = direct.find(x => x.pc !== r.pc);
  const [ok, wrong, flat] = await forward([r.k + ", " + r.pc, r.k + ", " + other.pc, "Flat 999, " + r.k]);
  assert(ok?.codes?.uprn === r.uprn);
  assert(!wrong?.codes?.uprn && !flat?.codes?.uprn);
}
console.log({ direct: direct.length, sample: sample.length });
