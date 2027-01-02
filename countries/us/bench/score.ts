import { readFileSync, writeFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { distanceM } from "../../../worker/src/nearby";
import { execFileSync } from "node:child_process";
const [input, out, previous, external] = process.argv.slice(2);
const answers = [];
const reference = external ? JSON.parse(readFileSync(external, "utf8")) : null;
for (const group of chunks<any>(JSON.parse(readFileSync(input, "utf8")), 25)) {
  const run = async () => {
    const response = await fetch(`http://127.0.0.1:${process.env.PORT ?? 8799}/v1/forward/batch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ addresses: group.map((x) => x.address), include: "codes" }),
    });
    if (!response.ok) throw Error(String(response.status));
    return await response.json();
  };
  const body = reference
    ? { results: group.map((_, i) => ({ results: [reference[answers.length + i]] })) }
    : await run();
  if (body.results.length !== group.length) throw Error("Batch size mismatch");
  for (const [i, row] of group.entries()) {
    const hit = body.results[i].results[0];
    answers.push({
      id: row.id,
      state: row.state,
      pattern: row.pattern,
      answered: !!hit,
      level: hit?.coordinates_level ?? (hit ? "external" : "none"),
      number: hit?.match_level === "house_number",
      lat: hit?.latitude ?? 0,
      lng: hit?.longitude ?? 0,
      truth: row.place,
      place: null as boolean | null,
      error:
        hit?.latitude == null ? null : distanceM(row.lat, row.lng, hit.latitude, hit.longitude),
    });
  }
}
const places = JSON.parse(
  execFileSync("python", ["bench/places.py"], { input: JSON.stringify(answers), encoding: "utf8" }),
);
answers.forEach((x, i) => {
  x.place = x.truth ? x.truth === places[i] : null;
});
function summarize(rows: typeof answers) {
  const errors = rows.flatMap((x) => (x.error === null ? [] : [x.error])).sort((a, b) => a - b);
  const places = rows.filter((x) => x.place !== null);
  return {
    n: rows.length,
    answered: rows.filter((x) => x.answered).length,
    number: rows.filter((x) => x.number).length,
    placeN: places.length,
    correct: places.filter((x) => x.place).length,
    points: errors.length,
    median: errors[Math.floor((errors.length - 1) / 2)] ?? null,
    within100: errors.filter((x) => x <= 100).length,
    over1000: errors.filter((x) => x > 1000).length,
  };
}
const by = (key: "state" | "pattern" | "level") =>
  Object.fromEntries(
    Object.entries(Object.groupBy(answers, (x) => x[key])).map(([k, v]) => [k, summarize(v!)]),
  );
const summary = {
  all: summarize(answers),
  state: by("state"),
  pattern: by("pattern"),
  level: by("level"),
};
console.log(summary.all);
if (previous) {
  const prev = JSON.parse(readFileSync(previous, "utf8"));
  console.log(
    "Regressions",
    answers.filter((a, i) => {
      const b = prev[i];
      if (b.id !== a.id) throw Error("Sample changed");
      return (
        (b.answered && !a.answered) ||
        (b.number && !a.number) ||
        (b.place && !a.place) ||
        (a.error ?? Infinity) > (b.error ?? Infinity)
      );
    }).length,
  );
}
writeFileSync(out, JSON.stringify(answers));
writeFileSync(out + ".summary", JSON.stringify(summary, null, 2));
