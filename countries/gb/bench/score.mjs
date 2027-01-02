export function score(rows, distance) {
  if (!rows.length) throw Error("Empty panel");
  const n = rows.length;
  const valid = p => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude)
    && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180;
  const errors = [], hits = [0, 0, 0];
  let eligible = 0, correct = 0, wrong = 0, numbered = 0, points = 0, ranges = 0;
  for (const { gold, results } of rows) {
    if (!valid(gold) || !Array.isArray(results) || !results.every(valid))
      throw Error("Invalid panel row");
    if (gold.lad) eligible++;
    if (!results.length) continue;
    const first = results[0];
    if (gold.lad && first.lad === gold.lad) correct++;
    if (gold.lad && first.lad && first.lad !== gold.lad) wrong++;
    numbered += Number(first.numberMatched === true);
    points += Number(first.method === "point");
    ranges += Number(first.method === "range");
    const ds = results.map(p => distance(gold.latitude, gold.longitude, p.latitude, p.longitude));
    errors.push(ds[0]);
    for (const [i,k] of [1,3,5].entries())
      if (ds.slice(0,k).some(d => d <= 100)) hits[i]++;
  }
  errors.sort((a,b) => a-b);
  const m = errors.length;
  const q = p => m ? errors[Math.ceil(p*m)-1] : null;
  const fraction = count => ({ all: count/n, answered: m ? count/m : null });
  return { n, answered: m, coverage: m/n, eligible, correct, wrong,
    councilAccuracy: eligible ? correct/eligible : null,
    wrongCouncil: eligible ? wrong/eligible : null,
    number: numbered/n, point: points/n, interpolation: ranges/n,
    median: q(.5), p90: q(.9), p95: q(.95),
    within: Object.fromEntries([10,25,50,100,250].map(t =>
      [t, fraction(errors.filter(d => d <= t).length)])),
    over1000: fraction(errors.filter(d => d > 1000).length),
    topK100: hits.map(v => v/n) };
}
