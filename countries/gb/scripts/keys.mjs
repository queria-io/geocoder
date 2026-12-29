import { createInterface } from "node:readline";
import { designation } from "../src/house.mjs";
for await (const line of createInterface({ input: process.stdin })) {
  const record = JSON.parse(line);
  const fields = designation(record.title, record.country, record.place);
  if (fields) console.log(JSON.stringify({ ...record, ...fields }));
}
