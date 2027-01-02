import { readFileSync } from "node:fs";
import { open, forward } from "../src/search";
import { bucket } from "./local";
const db = open(bucket);
const rows = readFileSync(".cache/national.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
if (rows.length !== 5570) throw Error("Incomplete sample");
const stats: Record<string, Record<string, number>> = {};
for (const row of rows) {
  const s = (stats[row.state] ??= {
    n: 0,
    cep: 0,
    plain: 0,
    unit: 0,
    noUF: 0,
    noUFCep: 0,
    noUFCepAnswers: 0,
    noUFCepWrongCity: 0,
    noUFAnswers: 0,
    noUFWrongCity: 0,
  });
  s.n++;
  const street = row.logradouro + ", " + row.numero;
  const city = row.municipio + " - " + row.state;
  for (const [k, v] of Object.entries({
    noUFCep: street + ", " + row.municipio + " " + row.cep,
    noUF: street + ", " + row.municipio,
    plain: street + ", " + city,
    cep: street + ", " + city + " " + row.cep,
    unit:
      street
        .toLowerCase()
        .replace(/^rua /, "r. ")
        .replace(/^avenida /, "av. ") +
      " apto 12, " +
      city +
      " " +
      row.cep,
  })) {
    const p = (await forward(db, v, true, 1)).results[0];
    if (k.startsWith("noUF") && p) {
      s[k + "Answers"]++;
      if (p.codes?.municipality_code !== row.code) s[k + "WrongCity"]++;
    }
    if (p?.source_record === "municipio_logradouro_numero_cep.parquet:" + row.line) s[k]++;
  }
}
console.log(JSON.stringify(stats, null, 2));
