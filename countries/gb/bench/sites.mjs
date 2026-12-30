import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import { createInterface } from "node:readline";
import { createReadStream } from "node:fs";
import assert from "node:assert/strict";
import app from "../src/index.ts";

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
const batch = [];
async function run() {
  const addresses = batch.map((r) => r.address);
  const response = await app.request(
    "/v1/forward/batch",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ addresses, include: "codes" }),
    },
    { INDEX },
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.results.length, batch.length);
  for (const [i, { address, results }] of data.results.entries()) {
    assert(address === addresses[i]);
    if (batch[i].id.startsWith("LLPG/")) {
      assert(results[0]?.codes?.uprn === batch[i].id.slice(5));
    }
    console.log(
      JSON.stringify({
        id: batch[i].id,
        results: results.map((r) => ({
          latitude: r.latitude,
          longitude: r.longitude,
          numberMatched: r.match_level === "house_number",
          method: r.coordinates_level === "interpolated" ? "range" : ["building", "property"].includes(r.coordinates_level) ? "point" : r.coordinates_level,
        })),
      }),
    );
  }
  batch.length = 0;
}
for await (const line of createInterface({ input: createReadStream(process.argv[2]) })) {
  batch.push(JSON.parse(line));
  if (batch.length === 25) await run();
}
if (batch.length) await run();
