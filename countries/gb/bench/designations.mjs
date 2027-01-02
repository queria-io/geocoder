import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { db } from "./local.mjs";
import { house, compound } from "../src/house.mjs";
const groups = new Map();
for await (const line of createInterface({
  input: createReadStream(".cache/designations/keys.jsonl"),
})) {
  const r = JSON.parse(line);
  if (!groups.has(r.k)) groups.set(r.k, new Map());
  groups.get(r.k).set(r.country + "/" + r.ref, r);
}
let verified = 0,
  locality = 0;
const keys = [...groups.keys()].sort();
for (let i = 0; i < keys.length; i += 256) {
  for (const row of await db.premises.lookup.many(keys.slice(i, i + 256))) {
    const group = groups.get(row.k);
    const id = row.country + "/" + row.reference;
    const gold = group.get(id);
    assert(gold);
    for (const field of ["title", "country", "locality", "latitude", "longitude"])
      assert(row[field] === gold[field]);
    if (row.locality) {
      const text = (row.k.startsWith("Q:") ? row.title : row.k).toLowerCase() + ", " + row.locality;
      const input = house(text, null) ?? compound(text, null);
      assert(input?.k === row.k && input.place === row.locality);
      locality++;
    }
    group.delete(id);
    verified++;
  }
}
assert([...groups.values()].every((g) => g.size === 0));
console.log({ verified, locality });
