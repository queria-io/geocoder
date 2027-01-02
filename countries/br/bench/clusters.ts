import { readFileSync } from "node:fs";
import { open, forward } from "../src/search";
import { bucket } from "./local";
const db = open(bucket);
const groups: Record<string, Record<string, number>> = {};
for (const row of readFileSync(".cache/cluster-test.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x))) {
  const [state, city, street] = row.k.split("|");
  const s = (groups[state] ??= { n: 0, source: 0, answered: 0 });
  s.n++;
  const query = [street, "S/N", row.locality, city + " - " + state + " " + row.postal].join(", ");
  const p = (await forward(db, query, true, 1)).results[0];
  if (!p) continue;
  s.answered++;
  if (
    p.match_level !== "street" ||
    p.coordinates_level !== "street_cluster" ||
    p.codes?.postal_code !== row.postal
  )
    throw Error("Incorrect street result");
  if (p.source_record === "municipio_logradouro_cep_localidade.parquet:" + row.line) s.source++;
}
if (Object.keys(groups).length !== 27) throw Error("Incomplete state coverage");
console.log(JSON.stringify(groups, null, 2));
