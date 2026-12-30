import { distanceM } from "../../../worker/src/nearby";

export type Label = {
  address: string;
  latitude: number;
  longitude: number;
  local_government_code: string;
  postal_code: string;
  street: string;
  house_number: string;
  region: string;
  pattern: string;
  source: string;
};
type Candidate = {
  latitude: number;
  longitude: number;
  codes?: { local_government_code: string; postal_code: string };
  street: string;
  house_number: string;
  match_level: string;
  coordinates_level: string;
};
export function score(rows: Label[], results: Candidate[][]) {
  if (rows.length !== results.length) throw Error("Prediction count mismatch");
  const measurements = rows.map((r, i) => {
    const list = results[i],
      top = list[0];
    const rank = list.findIndex(
      (x) =>
        x.codes?.postal_code === r.postal_code &&
        x.street === r.street &&
        x.house_number === r.house_number &&
        distanceM(r.latitude, r.longitude, x.latitude, x.longitude) <= 100,
    );
    return {
      error: top ? distanceM(r.latitude, r.longitude, top.latitude, top.longitude) : null,
      correct:
        !!top &&
        !!r.local_government_code &&
        top.codes?.local_government_code === r.local_government_code,
      wrong:
        !!top?.codes?.local_government_code &&
        !!r.local_government_code &&
        top.codes.local_government_code !== r.local_government_code,
      house: top?.match_level === "house_number",
      point: top?.coordinates_level === "address_point",
      interpolated: top?.coordinates_level === "interpolated",
      rank,
      groups: [
        "all",
        "source/" + r.source,
        "region/" + r.region,
        "pattern/" + r.pattern,
        "municipality/" + r.local_government_code,
      ],
    };
  });
  const groups = new Map<string, typeof measurements>();
  for (const m of measurements)
    for (const key of m.groups) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)?.push(m);
    }
  return Object.fromEntries(
    [...groups].map(([key, a]) => {
      const d = a.flatMap((x) => (x.error === null ? [] : [x.error])).sort((x, y) => x - y);
      const pct = (k: number) => ({ all: k / a.length, answered: d.length ? k / d.length : null });
      const quantile = (p: number) => d[Math.ceil(p * d.length) - 1] ?? null;
      return [
        key,
        {
          n: a.length,
          answered: d.length,
          answer_rate: d.length / a.length,
          ...Object.fromEntries(
            (["correct", "wrong", "house", "point", "interpolated"] as const).map((f) => [
              f,
              pct(a.filter((x) => x[f]).length),
            ]),
          ),
          ...Object.fromEntries(
            [1, 3, 5].map((k) => [
              "top" + k,
              pct(a.filter((x) => x.rank >= 0 && x.rank < k).length),
            ]),
          ),
          ...Object.fromEntries(
            [10, 25, 50, 100, 250].map((k) => ["within" + k, pct(d.filter((x) => x <= k).length)]),
          ),
          over1000: pct(d.filter((x) => x > 1000).length),
          median: quantile(0.5),
          p90: quantile(0.9),
          p95: quantile(0.95),
        },
      ];
    }),
  );
}
