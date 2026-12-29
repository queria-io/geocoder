import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import { createInterface } from "node:readline";
import { createReadStream } from "node:fs";
import { match } from "postcode";
import { createClient } from "static-db-builder/client";
import { search } from "../src/sdb.generated.ts";
import { postal, parseUnit, agrees } from "../src/postal.mjs";
import assert from "node:assert/strict";

const totals = {};
for await (const line of createInterface({ input: createReadStream(".cache/units.csv") })) {
  const [pc, country] = line.split(",");
  const spaced = pc.slice(0, -3) + " " + pc.slice(-3);
  for (const [kind, text] of Object.entries({
    lower: pc.toLowerCase(),
    suffix: spaced + ", UK",
    country: spaced + ", " + country,
    conflict: spaced + (country === "Scotland" ? ", Wales" : ", Scotland"),
    width: pc.replace(/[A-Z0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 65248)),
  })) {
    const row = (totals[kind] ??= { n: 0, worker: 0, library: 0 });
    row.n++;
    const parsed = parseUnit(text);
    if (parsed?.code === pc && agrees(parsed, country)) row.worker++;
    if (match(text)?.[0]?.replace(/\s/g, "").toUpperCase() === pc) row.library++;
  }
}
console.log(totals);
const db = await createClient(search, {
  files: async (path) => Uint8Array.from(readFileSync("public/" + path)).buffer,
  range: async (path, offset, length) => {
    const fd = openSync("public/" + path, "r"),
      bytes = new Uint8Array(length);
    try {
      assert.equal(readSync(fd, bytes, 0, length, offset), length);
    } finally {
      closeSync(fd);
    }
    return bytes.buffer;
  },
});
const panel = JSON.parse(readFileSync(".cache/panel.json", "utf8"));
for (const r of panel) {
  const rows = await db.entries.lookup("P:" + postal(r.pc.toLowerCase() + ", UK"));
  assert.equal(rows.length, 1);
  const [answer] = rows;
  assert.equal(Number(answer.record), r.record);
  for (const key of ["pc", "latitude", "longitude", "district"]) assert.equal(answer[key], r[key]);
}
console.log({ verified: panel.length });
