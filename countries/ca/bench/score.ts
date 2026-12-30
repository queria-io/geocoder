import { distanceM } from "../../../worker/src/nearby";
type Truth = {
  address: string;
  region: string;
  city: string;
  lat: number;
  lng: number;
  kind: string;
  source: string;
};
type Result = {
  latitude: number;
  longitude: number;
  city: string;
  region: string;
  match_level: string;
  coordinates_level: string;
  returnedNumber?: string;
  matched_address?: string;
  alias?: string;
};
const clean = (s: string) =>
  s
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function row(t: Truth, results: Result[]) {
  const first = results[0];
  const d = results.map((r) =>
    distanceM(t.lat, t.lng, r.latitude, r.longitude),
  );
  const same = (r: Result) =>
    r.region === t.region && clean(r.city) === clean(t.city);
  const success = results.findIndex(
    (r, i) => same(r) && d[i] <= 100 && r.match_level === "address",
  );
  const number = String(
    first?.returnedNumber ?? first?.matched_address?.split(" ")[0] ?? "",
  );
  const requested = t.address.match(/^(?:[0-9]+-)?([0-9]+[a-z]?)\s/i)?.[1];
  return {
    source: t.source,
    requestedNumber:
      first?.match_level === "address" &&
      !!requested &&
      requested.toUpperCase() === number.toUpperCase(),
    grid: first?.coordinates_level === "survey_grid",
    blockface: first?.coordinates_level === "blockface",
    street: first?.match_level === "street",
    method: first?.alias ?? first?.coordinates_level ?? "unanswered",
    kind: t.kind,
    region: t.region,
    answered: !!first,
    city: !!first && same(first),
    wrong: !!first && first.region !== t.region,
    number: first?.match_level === "address",
    point: first?.coordinates_level === "address",
    road: first?.coordinates_level === "interpolated",
    error: d[0] ?? null,
    rank: success < 0 ? null : success + 1,
  };
}
type Row = ReturnType<typeof row>;
export function score(rows: Row[]) {
  const errors = rows
    .flatMap((r) => (r.error == null ? [] : [r.error]))
    .sort((a, b) => a - b);
  const pct = (p: number) => errors[Math.ceil(p * errors.length) - 1] ?? null;
  const rates = (n: number) => ({
    n,
    all: n / rows.length,
    answered: errors.length ? n / errors.length : null,
  });
  const flags = [
    "city",
    "wrong",
    "number",
    "point",
    "road",
    "requestedNumber",
    "blockface",
    "street",
    "grid",
  ] as const;
  return {
    n: rows.length,
    answered: errors.length,
    response: errors.length / rows.length,
    ...Object.fromEntries(
      flags.map((k) => [k, rates(rows.filter((r) => r[k]).length)]),
    ),
    p50: pct(0.5),
    p90: pct(0.9),
    p95: pct(0.95),
    ...Object.fromEntries(
      [10, 25, 50, 100, 250].map((m) => [
        "within" + m,
        rates(errors.filter((x) => x <= m).length),
      ]),
    ),
    over1000: rates(errors.filter((x) => x > 1000).length),
    ...Object.fromEntries(
      [1, 3, 5].map((k) => [
        "top" + k,
        rates(rows.filter((r) => r.rank != null && r.rank <= k).length),
      ]),
    ),
  };
}
export function report(rows: Row[]) {
  return Object.fromEntries(
    [
      "all",
      ...new Set(
        rows.flatMap((r) => [
          r.kind,
          r.region,
          r.source,
          r.region + "/" + r.kind,
        ]),
      ),
    ].map((k) => [
      k,
      score(
        rows.filter((r) =>
          ["all", r.kind, r.region, r.source, r.region + "/" + r.kind].includes(
            k,
          ),
        ),
      ),
    ]),
  );
}
