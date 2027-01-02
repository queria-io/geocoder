import { distanceM } from "../../../worker/src/nearby";
export function score(rows: any[]) {
  const count = (fn: (x: any) => boolean) => rows.filter(fn).length;
  const errors = rows
    .flatMap((x) => (x.m.length ? [x.m[0]] : []))
    .sort((a, b) => a - b);
  const q = (p: number) => errors[Math.ceil(p * errors.length) - 1] ?? null;
  const n = rows.length,
    answered = errors.length;
  const rates = (c: number) => ({
    all: c / n,
    answered: answered ? c / answered : null,
  });
  return {
    n,
    answered,
    coverage: answered / n,
    municipality: rates(count((x) => x.correct)),
    wrong: rates(count((x) => x.m.length && !x.correct)),
    house: rates(count((x) => x.house)),
    point: rates(count((x) => x.point)),
    interpolated: rates(count((x) => x.interpolated)),
    p50: q(0.5),
    p90: q(0.9),
    p95: q(0.95),
    over1000: rates(count((x) => x.m[0] > 1000)),
    within: Object.fromEntries(
      [10, 25, 50, 100, 250].map((d) => [d, rates(count((x) => x.m[0] <= d))]),
    ),
    top: Object.fromEntries(
      [1, 3, 5].map((k) => [k, count((x) => x.hit >= 0 && x.hit < k) / n]),
    ),
  };
}
export function observe(t: any, answers: any[]) {
  const first = answers[0];
  return {
    region: t.region,
    m: answers.map((a) => distanceM(t.lat, t.lng, a.latitude, a.longitude)),
    correct: first?.codes?.municipality === t.region,
    house: first?.match_level === "house_number",
    point: first?.coordinates_level === "building",
    interpolated: first?.coordinates_level === "interpolated",
    hit: answers.findIndex((a) => a.source_id === t.id),
  };
}
