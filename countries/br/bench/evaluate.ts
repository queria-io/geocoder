import { readFileSync } from "node:fs";
import { open, forward } from "../src/search";
import { score, type Reference } from "./score";
import { bucket } from "./local";
const db = await open(bucket);
const split = process.argv[2] ?? "dev";
const rows = [];
for (const line of readFileSync(".cache/" + split + ".jsonl", "utf8")
  .trim()
  .split("\n")) {
  const ref: Reference = JSON.parse(line);
  rows.push({
    ref,
    results: (await forward(db, ref.address, true, 5, process.env.WITHOUT_ROADS !== "1")).results,
  });
}
const groups: Record<string, ReturnType<typeof score>> = { all: score(rows) };
for (const col of ["kind", "state", "source"] as const) {
  for (const [key, group] of Object.entries(Object.groupBy(rows, (x) => x.ref[col])))
    groups[col + ":" + key] = score(group!);
}
console.log(JSON.stringify(groups, null, 2));
