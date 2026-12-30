// Ordered input, Worker and comparator files. Never emit an address or prediction.
import { readFileSync } from "node:fs";
import { distanceM } from "../../../worker/src/nearby";

type Position = { latitude: number; longitude: number };
type Reference = { area: string; kind: string; lat: number; lon: number };
const [truth, worker, comparator] = process.argv.slice(2).map((path) =>
  JSON.parse(readFileSync(path, "utf8")),
) as [Reference[], Position[][], Position[][]];
if (!truth.length || worker.length !== truth.length || comparator.length !== truth.length)
  throw Error("Unpaired data");

function classify(t: Reference, [point]: Position[]) {
  if (!point) return "missing";
  const d = distanceM(t.lat, t.lon, point.latitude, point.longitude);
  if (!Number.isFinite(d)) throw Error("Invalid coordinate");
  return d <= 100 ? "hit" : d > 1000 ? "distant" : "other";
}

const groups = new Map<string, Record<string, number>>();
truth.forEach((t, i) => {
  const key = classify(t, worker[i]) + "/" + classify(t, comparator[i]);
  for (const label of ["all", "kind/" + t.kind, "area/" + t.area]) {
    const counts = groups.get(label) ?? {};
    counts[key] = (counts[key] ?? 0) + 1;
    groups.set(label, counts);
  }
});
console.log(JSON.stringify(Object.fromEntries(groups), null, 2));
