export function distance(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.latitude - b.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((a.longitude - b.longitude) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function summarize(rows) {
  const n = rows.length;
  const ds = rows
    .map((x) => x.m)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const pct = (q) => ds[Math.ceil(ds.length * q) - 1] ?? null;
  const metrics = {
    n,
    answered: ds.length,
    p50: pct(0.5),
    p90: pct(0.9),
    p95: pct(0.95),
  };
  for (const key of [
    "answered",
    "municipality",
    "wrong_region",
    "house",
    "point",
    "interpolation",
    "top1",
    "top3",
    "top5",
    ...[10, 25, 50, 100, 250].map((x) => "within" + x),
    "over1000",
  ]) {
    const count = rows.filter((r) =>
      key === "answered"
        ? Number.isFinite(r.m)
        : key.startsWith("within")
          ? r.m <= Number(key.slice(6))
          : key === "over1000"
            ? r.m > 1000
            : r[key],
    ).length;
    metrics[key + "_all"] = count / n;
    metrics[key + "_answered"] = ds.length ? count / ds.length : null;
  }
  return metrics;
}
export function score(row, results) {
  const first = results[0];
  const out = { region: row.region, kind: row.kind, source: row.source };
  if (!first) return out;
  out.m = distance(row, first);
  if (!Number.isFinite(out.m)) throw Error("Invalid position");
  out.municipality = first.codes.municipality_id === row.municipality;
  out.wrong_region = first.codes.region_code !== row.region;
  out.house = first.match_level === "house_number";
  out.point = first.coordinates_level === "address_point";
  out.interpolation = first.coordinates_level === "interpolation";
  for (const k of [1, 3, 5])
    out["top" + k] = results
      .slice(0, k)
      .some(
        (x) =>
          x.codes.municipality_id === row.municipality &&
          distance(row, x) <= 25,
      );
  return out;
}
export function report(rows) {
  const result = { overall: summarize(rows) };
  for (const dim of ["region", "kind", "source"])
    for (const key of new Set(rows.map((r) => r[dim])))
      result[key] = summarize(rows.filter((r) => r[dim] === key));
  return result;
}

// Count abstentions separately from distance changes among paired answers.
export function transitions(before, after) {
  const counts = {
    gainedAnswer: 0,
    lostAnswer: 0,
    gained100All: 0,
    lost100All: 0,
  };
  if (before.length !== after.length) throw Error("Unpaired observations");
  for (let i = 0; i < before.length; i++) {
    const a = before[i].m ?? Infinity;
    const b = after[i].m ?? Infinity;
    if (a === Infinity && b < Infinity) counts.gainedAnswer++;
    if (a < Infinity && b === Infinity) counts.lostAnswer++;
    if (a > 100 && b <= 100) counts.gained100All++;
    if (a <= 100 && b > 100) counts.lost100All++;
  }
  return counts;
}
