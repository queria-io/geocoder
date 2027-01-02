import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { designation, compound, house } from "../src/house.mjs";

const register = new Map();
for await (const line of createInterface({ input: process.stdin })) {
  const record = JSON.parse(line);
  if (!record.ref.startsWith("LLPG/")) {
    const fields = designation(record.title, record.country, record.place);
    if (fields) console.log(JSON.stringify({ ...record, ...fields }));
    continue;
  }
  const input = record.title + ", " + record.place;
  const fields = house(input, null) ?? compound(input, null);
  if (!fields || input.length > 250) continue;
  const { k, place: locality } = fields;
  const id = JSON.stringify([k, locality]);
  register.set(id, register.has(id) ? null : { ...record, k, locality });
}
const uniqueNames = new Set(JSON.parse(readFileSync(".cache/designations/names.json", "utf8")));
for (const row of register.values()) {
  if (!row) continue;
  const name = row.title.split(",")[0];
  const alias = uniqueNames.has(row.ref) ? compound(name + ", " + row.place, null)?.k : null;
  console.log(JSON.stringify({ ...row, alias }));
}
