// Exercise the private snapshot over the actual SDB. Never log address labels.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import app from "../src/index.ts";

const data = JSON.parse(execFileSync("python", ["-c", `
import json,duckdb
q=duckdb.sql("select k,label,pc,latitude,longitude,origin,file from '.cache/estates.parquet' qualify row_number() over(partition by file, k=label order by sha256(k)) <= case when file='east-0.json' then 140 else 15 end order by k")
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

assert(data.length > 700);
let completions = 0, sites = 0, postal = 0, other = 0;
for (let i = 0; i < data.length; i += 25) {
  const batch = data.slice(i, i + 25);
  const results = await forward(batch.map(r => r.k));
  assert.equal(results.length, batch.length);
  for (const [j, r] of batch.entries()) {
    const hit = results[j];
    assert(hit);
    if (!["single_home_completion_site", "asset_label_postcode", "ownership_parcel_centroid"].includes(hit.evidence)) {
      assert(["building", "property"].includes(hit.coordinates_level));
      other++;
      continue;
    }
    assert(hit.source.record === r.origin && hit.latitude === r.latitude && hit.longitude === r.longitude);
    assert(!hit.codes.uprn && hit.codes.postcode.replace(" ", "") === r.pc);
    if (r.file === "east-0.json") {
      assert(hit.evidence === "single_home_completion_site" && hit.coordinates_level === "site");
      completions++;
    } else if (r.file === "assets.xlsx") {
      assert(hit.coordinates_level === "postcode" && hit.match_level === "postcode");
      postal++;
    } else {
      assert(hit.coordinates_level === "site" && hit.parcel_radius_m <= 30);
      assert(hit.matched_address === r.label);
      sites++;
    }
  }
}
assert(completions === 140 && sites > 600 && postal > 10);
const r = data.find(x => x.file.startsWith("ownership-") && x.k === x.label);
const [correct, wrong, altered] = await forward([r.k + ", " + r.pc, r.k + ", SW1A 2AA", "Flat 999, " + r.k]);
assert(correct?.evidence === "ownership_parcel_centroid");
assert(wrong?.evidence !== correct.evidence && altered?.evidence !== correct.evidence);
console.log({ completions, sites, postal, other });
