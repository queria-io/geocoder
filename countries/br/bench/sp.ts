import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { score, type Reference } from "./score";
import { open, forward, norm } from "../src/search";
import { bucket } from "./local";
const split = process.env.SP_SPLIT === "check" ? "check" : "dev";
const data = readFileSync(".cache/sp/" + split + ".jsonl", "utf8");
if (
  createHash("sha256").update(data).digest("hex") !==
  JSON.parse(readFileSync("bench/sp.lock.json", "utf8"))[split]
)
  throw Error("Changed panel");
const input = data
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as Reference & { district: string | null });
const report: Record<string, unknown> = {};
const db = open(bucket);
const control = process.argv[2] === "ipea";
for (const mode of ["plain", "district"]) {
  const predictions = control
    ? JSON.parse(readFileSync(".cache/control/sp-" + split + "-" + mode + ".json", "utf8")).sort(
        (a: any, b: any) => a.idx - b.idx,
      )
    : null;
  const panels = [];
  for (const [i, ref] of input.entries()) {
    if (mode === "district" && !ref.district) continue;
    const address =
      mode === "plain"
        ? ref.address
        : ref.address.replace(/, São Paulo - SP$/, ", " + ref.district + ", São Paulo - SP");
    const p = predictions?.[i];
    if (control && p?.idx !== i) throw Error("Missing prediction");
    const level = p?.tipo_resultado?.slice(0, 2);
    const results = control
      ? p.lat == null || p.lon == null
        ? []
        : [
            {
              latitude: p.lat,
              longitude: p.lon,
              codes: {
                municipality_code:
                  norm(p.municipio_encontrado ?? "") === "SAO PAULO" && p.estado_encontrado === "SP"
                    ? "3550308"
                    : null,
              },
              match_level: ["da", "dn"].includes(level) ? "house_number" : "coarse",
              coordinates_level:
                level === "dn" ? "address_point" : level === "da" ? "interpolation" : "coarse",
            },
          ]
      : (await forward(db, address, true, 5)).results;
    panels.push({ ref, results });
  }
  for (const [kind, rows] of Object.entries(Object.groupBy(panels, (x) => x.ref.kind))) {
    const stats = score(rows!);
    for (const k of ["postal1", "postal3", "postal5"]) stats[k] = null;
    if (control) stats.top3 = stats.top5 = null;
    if (!control)
      stats.locality_used = rows!.filter((x) =>
        x.results[0]?.source_record?.startsWith("municipio_logradouro_numero_cep_localidade"),
      ).length;
    report[mode + "-" + kind] = stats;
  }
}
console.log(JSON.stringify(report, null, 2));
