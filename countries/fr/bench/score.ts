import { currentCommune } from "./commune";
import { readFileSync, writeFileSync } from "node:fs";
import { distanceM } from "../../../worker/src/nearby";
import { chunks } from "../../../worker/bench/csv";
const [file, mode = "external", count = "100", area = ""] =
  process.argv.slice(2);
const all = JSON.parse(readFileSync(file, "utf8"));
const taken = new Map();
const sample = all.filter((x: any) => {
  if (area && x.dep !== area) return false;
  const n = taken.get(x.dep) ?? 0;
  taken.set(x.dep, n + 1);
  return n < Number(count);
});
if (!sample.length) throw Error("Empty sample");
if (mode !== "external") {
  const { reader, forward } = await import("../src/match");
  const { open } = await import("node:fs/promises");
  const bucket = {
    async get(path: string, opt: any) {
      const f = await open(
        (process.env.WITHHELD === "1" ? ".cache/without/" : ".cache/index/") +
          path,
      );
      try {
        const b = opt ? Buffer.alloc(opt.range.length) : await f.readFile();
        if (
          opt &&
          (await f.read(b, 0, b.length, opt.range.offset)).bytesRead !==
            b.length
        )
          throw Error("Short read");
        return { arrayBuffer: async () => Uint8Array.from(b).buffer };
      } finally {
        await f.close();
      }
    },
  };
  const read = reader(bucket),
    directory = reader(bucket, "aux/"),
    places = reader(bucket, "places/");
  for (const group of chunks<any>(sample, 8))
    await Promise.all(
      group.map(async (x) => {
        let q = x.address;
        if (mode === "nozip") q = q.replace(/ \d{5} /, " ");
        if (mode === "unit") q = "Appartement 12, " + q;
        x.answers = (
          await forward(
            read,
            q,
            true,
            5,
            process.env.STRICT ? undefined : directory,
            process.env.STRICT ? undefined : places,
          )
        ).results;
      }),
    );
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(sample));
}
function metrics(xs: any[]) {
  const n = xs.length;
  const ranks = xs.map((x) =>
    x.answers.map((a: any) => distanceM(x.lat, x.lon, a.latitude, a.longitude)),
  );
  const d = ranks
    .filter((r) => r.length)
    .map((r) => r[0])
    .sort((a, b) => a - b);
  const m = d.length;
  const ratio = (k: number) => [k / n, m ? k / m : null];
  const rawCorrect = xs.filter(
    (x) => x.answers[0]?.codes?.commune === x.city,
  ).length;
  const correct = xs.filter(
    (x) =>
      currentCommune(x.answers[0]?.codes?.commune) === currentCommune(x.city),
  ).length;
  const pct = (p: number) => d[Math.ceil(p * m) - 1] ?? null;
  return {
    n,
    answered: m,
    coverage: m / n,
    commune: ratio(correct),
    raw_commune: ratio(rawCorrect),
    wrong: ratio(m - correct),
    number: ratio(
      xs.filter((x) => x.answers[0]?.match_level === "address").length,
    ),
    point: ratio(
      xs.filter((x) => x.answers[0]?.coordinates_level === "address").length,
    ),
    interpolation: ratio(
      xs.filter((x) => x.answers[0]?.coordinates_level === "interpolation")
        .length,
    ),
    p50: pct(0.5),
    p90: pct(0.9),
    p95: pct(0.95),
    over1000: ratio(d.filter((v) => v > 1000).length),
    within: Object.fromEntries(
      [10, 25, 50, 100, 250].map((t) => [
        t,
        ratio(d.filter((v) => v <= t).length),
      ]),
    ),
    top100m: Object.fromEntries(
      [1, 3, 5].map((k) => [
        k,
        ratio(
          ranks.filter((r) => r.slice(0, k).some((v: number) => v <= 100))
            .length,
        ),
      ]),
    ),
  };
}
const by = (key: string) =>
  Object.fromEntries(
    Object.entries(Object.groupBy(sample, (x: any) => x[key])).map(([k, v]) => [
      k,
      metrics(v!),
    ]),
  );
console.log(
  JSON.stringify({
    total: metrics(sample),
    kind: by("kind"),
    ...(sample[0].fresh !== undefined
      ? { fresh: by("fresh"), small: by("small") }
      : {}),
    department: by("dep"),
    ...(sample[0].hard !== undefined ? { hard: by("hard") } : {}),
    ...(sample[0].isolated !== undefined ? { isolated: by("isolated") } : {}),
  }),
);
