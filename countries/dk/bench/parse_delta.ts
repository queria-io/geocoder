import { parse as a } from "../.cache/postal";
import { parse as b } from "../src/index";
import { readFileSync } from "node:fs";
for (const panel of [
  "save-dev-bare",
  "save-bare",
  "save-unlinked-bare",
  "save-check",
  "lists-test",
  "dk2-test",
  "check",
  "dev",
  "lists-dev",
]) {
  const rows = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  let altered = 0,
    newly = 0;
  for (const row of rows) {
    const prev = a(row.address),
      next = b(row.address);
    if (JSON.stringify(prev) !== JSON.stringify(next)) altered++;
    if (!prev && next) newly++;
  }
  console.log(panel, rows.length, altered, newly);
}
