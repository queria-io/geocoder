// Closed-world retrieval audit. Never treat these queries as independent evidence.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import { join } from "node:path";
const rows = new Map();
const names = process.argv.includes("--names");
for await (const line of createInterface({
  input: createReadStream(".cache/designations/keys.jsonl"),
})) {
  const r = JSON.parse(line);
  if (!r.ref.startsWith("LLPG/") || (names && !r.alias)) continue;
  if (names) r.title = r.title.split(",")[0];
  rows.set(r.ref, r);
}
assert.equal(rows.size, names ? 3863 : 37920);
const dir = mkdtempSync(".cache/test-");
try {
  const path = join(dir, "queries.jsonl");
  writeFileSync(path, Array.from(rows, ([id, row]) =>
    JSON.stringify({ id, address: row.title.toLowerCase() + ", " + row.place })).join("\n"));
  const child = spawn(process.execPath, ["--import", "tsx", "bench/sites.mjs", path],
    { stdio: ["ignore", "pipe", "inherit"] });
  const done = new Promise((resolve) => child.on("close", resolve));
  let verified = 0;
  for await (const line of createInterface({ input: child.stdout })) {
    const { id, results } = JSON.parse(line);
    const p = rows.get(id);
    assert(p && results.length === 1 && results[0].numberMatched === !p.k.startsWith("Q:"));
    assert(results[0].latitude === p.latitude && results[0].longitude === p.longitude);
    rows.delete(id);
    verified++;
  }
  assert.equal(await done, 0);
  assert.equal(rows.size, 0);
  console.log({ verified });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
