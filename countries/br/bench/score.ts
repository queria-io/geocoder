import { distanceM } from "../../../worker/src/nearby";
export type Point = { latitude: number; longitude: number };
export type Reference = Point & {
  address: string;
  kind: string;
  state: string;
  code: string | null;
  postal_code: string | null;
  source: string;
};
type Candidate = Point & {
  codes?: { municipality_code?: string | null; postal_code?: string };
  coordinates_level: string;
  match_level: string;
};
export function score(rows: { ref: Reference; results: Candidate[] }[]) {
  const n = rows.length;
  const first = rows.flatMap(({ ref, results }) =>
    results.length ? [{ ref, p: results[0] }] : [],
  );
  const d = (r: Point, p: Point) => distanceM(r.latitude, r.longitude, p.latitude, p.longitude);
  const errors = first.map(({ ref, p }) => d(ref, p)).sort((a, b) => a - b);
  const m = errors.length;
  const stats: Record<string, number | null> = {
    n,
    answers: m,
    response: m / n,
    municipality_n: rows.filter((x) => x.ref.code).length,
    municipality_correct: first.filter(
      ({ ref, p }) => ref.code && p.codes?.municipality_code === ref.code,
    ).length,
    municipality_wrong: first.filter(
      ({ ref, p }) =>
        ref.code && p.codes?.municipality_code && p.codes.municipality_code !== ref.code,
    ).length,
    number: first.filter((x) => x.p.match_level === "house_number").length / n,
  };
  for (const level of ["address_point", "interpolation"])
    stats[level] = first.filter((x) => x.p.coordinates_level === level).length / n;
  for (const q of [50, 90, 95]) stats["p" + q] = errors[Math.ceil((m * q) / 100) - 1] ?? null;
  for (const t of [10, 25, 50, 100, 250, 1000]) {
    const count = errors.filter((v) => (t === 1000 ? v > t : v <= t)).length;
    const name = t === 1000 ? "over1000" : "within" + t;
    stats[name] = count / n;
    stats[name + "_answered"] = m ? count / m : null;
  }
  for (const k of [1, 3, 5]) {
    stats["top" + k] =
      rows.filter(({ ref, results }) => results.slice(0, k).some((p) => d(ref, p) <= 100)).length /
      n;
    stats["postal" + k] =
      rows.filter(({ ref, results }) =>
        results.slice(0, k).some((p) => p.codes?.postal_code === ref.postal_code),
      ).length / n;
  }
  return stats;
}
