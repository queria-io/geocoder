function distance(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((a.latitude - b.latitude) * r / 2) ** 2 +
    Math.cos(a.latitude * r) * Math.cos(b.latitude * r) *
    Math.sin((a.longitude - b.longitude) * r / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function score(rows) {
  const n = rows.length;
  if (!n) throw Error("Empty evaluation");
  const errors = [];
  let known = 0, correct = 0, wrong = 0, numbered = 0, points = 0, ranges = 0, sourceRanges = 0;
  const hits = {1: 0, 3: 0, 5: 0};
  for (const {truth, results} of rows) {
    for (const p of [truth, ...results]) {
      if (!Number.isFinite(p.latitude) || Math.abs(p.latitude) > 90 ||
          !Number.isFinite(p.longitude) || Math.abs(p.longitude) > 180)
        throw Error("Invalid coordinate");
    }
    if (truth.lga) known++;
    if (!results.length) continue;
    const first = results[0];
    errors.push(distance(truth, first));
    if (truth.lga && first.lga) {
      if (truth.lga === first.lga) correct++;
      else wrong++;
    }
    if (["number", "unit"].includes(first.match_level)) numbered++;
    if (first.method === "point") points++;
    if (first.method === "interpolation") ranges++;
    if (first.method === "source_interpolation") sourceRanges++;
    for (const k of [1, 3, 5])
      if (results.slice(0, k).some(p => distance(truth, p) <= 100)) hits[k]++;
  }
  errors.sort((a,b) => a-b);
  const m = errors.length;
  const percentile = q => {
    if (!m) return null;
    const x = q * (m-1), i = Math.floor(x);
    return errors[i] + (x-i) * (errors[Math.ceil(x)] - errors[i]);
  };
  const rates = count => ({all: count/n, answered: m ? count/m : null});
  return {
    n, answered: m, response: m/n, numbered: rates(numbered),
    points: rates(points), interpolation: rates(ranges), sourceInterpolation: rates(sourceRanges),
    lgaKnown: known, lgaCorrect: known ? correct/known : null,
    lgaWrong: known ? wrong/known : null,
    metres: [0.5,0.9,0.95].map(percentile),
    within: Object.fromEntries([10,25,50,100,250].map(t =>
      [t, rates(errors.filter(d => d <= t).length)])),
    over1000: rates(errors.filter(d => d > 1000).length),
    topWithin100: Object.fromEntries(Object.entries(hits).map(([k,v]) => [k,rates(v)]))
  };
}

export function panels(rows) {
  const out = new Map();
  for (const row of rows) {
    const {suite, split, region, kind, source, postcode} = row.truth;
    if (![suite,split,region,kind,source,postcode].every(x => typeof x === "string" && x))
      throw Error("Missing panel label");
    for (const group of [["all"],["region",region],["kind",kind],["source",source],["postcode",postcode]]) {
      const key = JSON.stringify([suite,split,...group]);
      if (!out.has(key)) out.set(key, []);
      out.get(key).push(row);
    }
  }
  return Object.fromEntries([...out].map(([k,v]) => [k,score(v)]));
}
