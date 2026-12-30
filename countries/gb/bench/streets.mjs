// Use the selected snapshot, without logging queries or coordinates.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { selectStreet } from "../src/streets.ts";
import { streetInput } from "../src/house.mjs";

const rows = JSON.parse(execFileSync("python", ["-c", `
import duckdb, json
q = duckdb.sql("""
select * from '.cache/streets.parquet'
qualify starts_with(k, 'H:') or row_number() over
(partition by left(reference,3),left(k,1) order by k) <= 100
""")
print(json.dumps([dict(zip(q.columns,r)) for r in q.fetchall()]))
`]));
let sites = 0;
const tags = new Set();
for (const r of rows) {
  const input = streetInput(r.k.slice(2).replaceAll("|", ", "));
  if (!r.k.startsWith("H:") && !input?.keys.includes(r.k)) continue;
  assert(input?.keys.includes(r.k));
  const item = selectStreet([r], input.keys, true);
  assert(item.source.attribution);
  tags.add(r.reference.slice(0, 3));
  if (r.k.startsWith("H:")) {
    assert(item.coordinates_level === "site");
    assert(!selectStreet([r, r], input.keys, false));
    sites++;
  } else {
    assert(item.match_level === "street");
    assert(!selectStreet([r, { ...r, latitude: r.latitude + 1 }], input.keys, false));
  }
}
assert.equal(sites, 454);
assert(tags.has("SEG"));
assert.equal(tags.size, 6);
console.log({ sites, sources: tags.size });

const proxy = rows.find((r) => r.reference.startsWith("SEG/"));
const observed = rows.find((r) => r.reference.startsWith("LOC/") && r.k.startsWith("S:"));
const keys = [proxy.k, observed.k];
assert.equal(selectStreet([proxy], keys, true).evidence, "connected_street_extents");
assert.deepEqual(selectStreet([proxy, observed], keys, true), selectStreet([observed], keys, true));
assert(!selectStreet([proxy, observed, { ...observed, latitude: observed.latitude + 1 }], keys, true));
