// Compare aligned local predictions. Emit counts, never individual queries.
import { readFileSync } from "node:fs";
import { score } from "./score.mjs";
const [queries, original, adapted] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(queries, "utf8"));
function predictions(file) {
  const data = readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  if (data.length !== rows.length || data.some((row) => !Array.isArray(row)))
    throw Error("Misaligned inputs");
  return data;
}
const a = predictions(original),
  b = predictions(adapted);
const result = {};
function failure(s) {
  if (!Number.isFinite(s.m)) return "unanswered";
  if (!s.municipality)
    return s.top5 ? "wrong_municipality_recoverable" : "wrong_municipality";
  if (s.m <= 100) return "within100";
  if (s.top5) return "ranking";
  return s.house ? "distant_house" : "distant_street";
}
for (const [i, row] of rows.entries()) {
  const x = score(row, a[i]),
    y = score(row, b[i]);
  for (const group of ["overall", row.kind]) {
    const totals = (result[group] ??= {
      n: 0,
      gained100: 0,
      lost100: 0,
      original: {},
      adapted: {},
    });
    totals.n++;
    const previous = x.m <= 100,
      now = y.m <= 100;
    if (!previous && now) totals.gained100++;
    if (previous && !now) totals.lost100++;
    for (const [bucket, s] of [
      [totals.original, x],
      [totals.adapted, y],
    ]) {
      const label = failure(s);
      bucket[label] = (bucket[label] ?? 0) + 1;
    }
  }
}
console.log(JSON.stringify(result, null, 2));
