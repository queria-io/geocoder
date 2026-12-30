import { readFileSync, writeFileSync } from "node:fs";
import { open, forward } from "../src/search";
import { score, type Reference } from "./score";
import { distanceM } from "../../../worker/src/nearby";
import { bucket } from "./local";
const db = open(bucket);
const input = readFileSync(".cache/rio/dev.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s, idx) => ({ ...(JSON.parse(s) as Reference), idx }))
  .sort((a, b) => a.address.localeCompare(b.address));
type Prediction = {
  idx: number;
  lat: number | null;
  lon: number | null;
  tipo_resultado: string;
  municipio_encontrado: string;
  estado_encontrado: string;
};
const control: Prediction[] | undefined =
  process.argv[2] === "ipea"
    ? JSON.parse(readFileSync(".cache/control/predictions.json", "utf8")).sort(
        (a: Prediction, b: Prediction) => a.idx - b.idx,
      )
    : undefined;
function adapt(p: Prediction) {
  if (p.lat == null || p.lon == null) return [];
  const t = p.tipo_resultado.slice(0, 2);
  return [
    {
      latitude: p.lat,
      codes: {
        municipality_code:
          p.municipio_encontrado?.toUpperCase() === "RIO DE JANEIRO" && p.estado_encontrado === "RJ"
            ? "3304557"
            : null,
      },
      longitude: p.lon,
      match_level: ["da", "dn"].includes(t) ? "house_number" : "coarse",
      coordinates_level: t === "dn" ? "address_point" : t === "da" ? "interpolation" : "coarse",
    },
  ];
}
const rows = [];
const errors = [];
for (const ref of input) {
  const results = control
    ? adapt(control[ref.idx])
    : (await forward(db, ref.address, true, 5)).results;
  const p = results[0];
  rows.push({ ref, results });
  errors.push(
    p
      ? [distanceM(ref.latitude, ref.longitude, p.latitude, p.longitude), p.coordinates_level]
      : null,
  );
}
writeFileSync(
  control ? ".cache/control/errors.json" : ".cache/errors.json",
  JSON.stringify(errors),
);
console.log(JSON.stringify(score(rows), null, 2));
