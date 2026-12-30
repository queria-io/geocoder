import { readFileSync } from "node:fs";
import { score, report } from "./score.mjs";
const rows = JSON.parse(readFileSync(process.argv[2]));
const results = readFileSync(process.argv[3], "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
if (results.length !== rows.length) throw Error("Misaligned inputs");
console.log(
  JSON.stringify(report(rows.map((r, i) => score(r, results[i]))), null, 2),
);
