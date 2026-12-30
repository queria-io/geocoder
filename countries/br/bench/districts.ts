import { readFileSync } from "node:fs";
import { distanceM } from "../../../worker/src/nearby";
import { open, forward } from "../src/search";
import { bucket } from "./local";
const db = open(bucket);
const rows = readFileSync(".cache/district-test.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
const groups: Record<string, Record<string, number>> = {};
for (const row of rows) {
  const [state, city, street, n] = row.k.split("|");
  const g = (groups[state] ??= {
    n: 0,
    source: 0,
    plain100: 0,
    district100: 0,
    plain_far: 0,
    district_far: 0,
  });
  g.n++;
  for (const mode of ["plain", "district"]) {
    const query =
      street +
      ", " +
      n +
      (mode === "plain" ? "" : ", " + row.locality) +
      ", " +
      city +
      " - " +
      state;
    const p = (await forward(db, query, true, 1)).results[0];
    if (!p) continue;
    if (
      mode === "district" &&
      p.source_record === "municipio_logradouro_numero_cep_localidade.parquet:" + row.line
    )
      g.source++;
    const d = distanceM(row.latitude, row.longitude, p.latitude, p.longitude);
    if (d <= 100) g[mode + "100"]++;
    if (d > 1000) g[mode + "_far"]++;
  }
}
if (Object.keys(groups).length !== 27) throw Error("Missing UF");
console.log(JSON.stringify(groups, null, 2));
