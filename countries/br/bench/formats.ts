// Render each repeated-number sample in several common field layouts.
import { readFileSync } from "node:fs";
import { open, forward } from "../src/search";
import { bucket } from "./local";
import { distanceM } from "../../../worker/src/nearby";
const db = open(bucket);
const groups: Record<
  string,
  { n: number; answers: number; source: number; within100: number; over1000: number }
> = {};
const rows = readFileSync(".cache/district-test.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
if (rows.length !== 2700) throw Error("Incomplete sample");
const abbreviations: Record<string, string> = {
  JARDIM: "Jd.",
  VILA: "Vl.",
  PARQUE: "Pq.",
  RESIDENCIAL: "Res.",
  CONJUNTO: "Conj.",
  SANTA: "Sta.",
  SANTO: "Sto.",
};
for (const row of rows) {
  const [state, city, street, n] = row.k.split("|");
  const a = street + ", " + n,
    b = row.locality,
    c = city + " - " + state;
  const abbreviated = b.replace(/^[A-Z]+(?= )/, (w: string) => abbreviations[w] ?? w);
  for (const [k, address] of Object.entries({
    ...(b !== abbreviated ? { short: [a, abbreviated, c].join(", ") } : {}),
    canonical: [a, b, c].join(", "),
    unit: [a, "Apto 25", b, c].join(", "),
    dash: [a, b, city].join(" - ") + "/" + state,
    comma: [a, b, city, state].join(", "),
    noState: [a, b, city].join(", "),
  })) {
    if (process.argv[2] === "short" && k !== "short") continue;
    const s = (groups[k] ??= { n: 0, answers: 0, source: 0, within100: 0, over1000: 0 });
    s.n++;
    const p = (await forward(db, address, true, 1)).results[0];
    if (!p) continue;
    s.answers++;
    if (p.source_record === "municipio_logradouro_numero_cep_localidade.parquet:" + row.line)
      s.source++;
    const d = distanceM(row.latitude, row.longitude, p.latitude, p.longitude);
    if (d <= 100) s.within100++;
    if (d > 1000) s.over1000++;
  }
}
console.log(JSON.stringify(groups, null, 2));
