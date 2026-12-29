import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import assert from "node:assert/strict";
import { db } from "./local.mjs";
import app from "../src/index.ts";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

// Keep actual input strings in the ignored workspace. Only print aggregate counts.
const samples = new Map();
for await (const line of createInterface({
  input: createReadStream(".cache/designations/keys.jsonl"),
})) {
  const r = JSON.parse(line);
  if (!r.locality || samples.has(r.country)) continue;
  const hits = (await db.premises.lookup(r.k)).filter((x) => x.locality === r.locality);
  if (hits.length === 1) samples.set(r.country, r);
}
assert.equal(samples.size, 4);
const bucket = {
  get: async (key, { range } = {}) => {
    const path = "public/" + key.slice(3);
    if (!range) return new Response(readFileSync(path));
    const fd = openSync(path, "r"),
      bytes = Buffer.alloc(range.length);
    try {
      assert.equal(readSync(fd, bytes, 0, range.length, range.offset), range.length);
      return new Response(bytes);
    } finally {
      closeSync(fd);
    }
  },
};
for (const [country, r] of samples) {
  const address = r.k + ", " + r.locality;
  const response = await app.request(
    "/v1/forward?" + new URLSearchParams({ address, include: "codes" }),
    {},
    { INDEX: bucket },
  );
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.equal(results.length, 1);
  assert(results[0].source.record === r.ref);
  assert.equal(results[0].codes.postcode, null);
  assert.equal(results[0].match_level, "house_number");
  assert.equal(results[0].coordinates_level, country === "England" ? "property" : "building");
}
console.log({ countries: samples.size });
