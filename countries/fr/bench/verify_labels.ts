/** Check the Worker against the build macro before using postal-directory negatives. */
import { createInterface } from "node:readline";
import { norm } from "../src/match";

let rows = 0;
let mismatches = 0;
for await (const line of createInterface({ input: process.stdin })) {
  const { label, expected } = JSON.parse(line);
  rows++;
  if (norm(label) !== expected) mismatches++;
}
console.log(JSON.stringify({ rows, mismatches }));
if (!rows || mismatches) process.exitCode = 1;
