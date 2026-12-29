import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { db } from "./local.mjs";
import { postal } from "../src/postal.mjs";

const expected = new Map();
let verified = 0;
async function check() {
  const rows = await db.entries.lookup.many([...expected.keys()].map((pc) => "P:" + pc));
  assert.equal(rows.length, expected.size);
  for (const u of rows) {
    const [country, lat, lon, quality, record] = expected.get(u.pc);
    assert.equal(u.member, "open_postcode_geo.csv");
    assert.equal(u.district, country);
    assert.equal(u.latitude, Number(lat));
    assert.equal(u.longitude, Number(lon));
    assert.equal(u.pqi, Number(quality));
    assert.equal(Number(u.record), Number(record));
    expected.delete(u.pc);
    verified++;
  }
  assert.equal(expected.size, 0);
}
for await (const line of createInterface({ input: createReadStream(".cache/audit.csv") })) {
  const [pc, ...fields] = line.split(",");
  assert.equal(postal(pc), pc);
  expected.set(pc, fields);
  if (expected.size === 512) await check();
}
if (expected.size) await check();
assert.equal(verified, 1744035);
console.log({ verified });
