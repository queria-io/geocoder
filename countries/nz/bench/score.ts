import { distanceM } from "../../../worker/src/nearby";
import { readFileSync } from "node:fs";

const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const truth = read(process.argv[2]),
  answers = read(process.argv[3]);
if (!truth.length || truth.length !== answers.length) throw Error("Unpaired records");
const records = truth.map((t: any, i: number) => {
  const rows = answers[i];
  const best = rows[0];
  const distances = rows.map((r: any) => distanceM(t.lat, t.lon, r.latitude, r.longitude));
  if (!distances.every(Number.isFinite)) throw Error("Invalid coordinate");
  return { t, best, distances, d: distances[0] ?? Infinity };
});
const areaKey = (s?: string) => s?.normalize("NFD").replace(/\u0304/g, "").toLowerCase();
function score(rows: typeof records) {
  const n = rows.length,
    ok = rows.filter((r: any) => r.best);
  const ds = ok.map((r: any) => r.d).sort((a: number, b: number) => a - b);
  const q = (p: number) => ds[Math.ceil(ds.length * p) - 1] ?? null;
  const count = (f: any) => rows.filter(f).length;
  const stats: Record<string, any> = {
    n,
    answered: ok.length,
    p50: q(0.5),
    p90: q(0.9),
    p95: q(0.95),
    number: count((r: any) => r.best?.match_level === "residence_number"),
    register: count((r: any) => r.best?.coordinates_level === "address_point"),
    interpolated: count((r: any) => r.best?.coordinates_level === "interpolated"),
    area: count((r: any) => r.t.area && areaKey(r.best?.area) === areaKey(r.t.area)),
    wrongArea: count((r: any) => r.t.area && r.best?.area && areaKey(r.best.area) !== areaKey(r.t.area)),
    unknownArea: ok.filter((r: any) => !r.t.area || !r.best.area).length,
    over1000: ds.filter((d: number) => d > 1000).length,
  };
  for (const m of [10, 25, 50, 100, 250])
    stats["within" + m] = ds.filter((d: number) => d <= m).length;
  for (const k of [1, 3, 5])
    stats["top" + k] = count((r: any) => r.distances.slice(0, k).some((d: number) => d <= 100));
  for (const [key, value] of Object.entries(stats)) {
    if (["n", "p50", "p90", "p95"].includes(key)) continue;
    stats[key] = { count: value, all: value / n, answered: ok.length ? value / ok.length : null };
  }
  return stats;
}
const report: any = { all: score(records) };
for (const field of ["area", "source", "kind"]) {
  const groups = Object.groupBy(records, (r: any) => r.t[field]);
  report[field] = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, score(v)]));
}
console.log(JSON.stringify(report, null, 2));
