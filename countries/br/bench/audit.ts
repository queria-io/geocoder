import { readFileSync, writeFileSync } from "node:fs";
import { open, forward } from "../src/search";
import { score, type Point, type Reference } from "./score";
import { distanceM } from "../../../worker/src/nearby";
import { bucket } from "./local";
const db = open(bucket);
import { createHash } from "node:crypto";
const panel = process.env.RIO_SPLIT ?? "dev";
if (
  ![
    "dev",
    "check",
    "extra",
    "lowrise",
    "refresh",
    "bairro",
    "bairro-dev",
    "offset",
    "bridge",
    "lane",
    "cross",
  ].includes(panel)
)
  throw Error("Unknown split");
const extra =
  panel === "cross" ||
  panel === "lane" ||
  panel === "bridge" ||
  panel === "offset" ||
  panel === "extra" ||
  panel === "lowrise" ||
  panel === "refresh" ||
  panel.startsWith("bairro");
const check = process.env.RIO_SPLIT === "check" || extra;
const split = panel;
const data = readFileSync(".cache/rio/" + split + ".jsonl", "utf8");
const expected =
  panel === "bairro-dev"
    ? "511e9b8b8592a826dc2eccc135c13bdfae77f6145119f8fc314051f4acc45dd2"
    : extra
      ? JSON.parse(readFileSync("bench/" + split + ".lock.json", "utf8")).sha256
      : check
        ? "0bbd9be22c236e52681510df6bff8777aaebd6aa091cad7e53e45c8b63383457"
        : "6c17d7bea31b7a994166c89b1402a75c0f6c3719ecf0bd2d2c6a244ab47867c5";
if (createHash("sha256").update(data).digest("hex") !== expected) throw Error("Split changed");
const layout = process.env.RIO_LAYOUT ?? "plain";
if (
  !["plain", "district", "unit", "sn"].includes(layout) ||
  (!panel.startsWith("bairro") &&
    panel !== "cross" &&
    panel !== "lane" &&
    panel !== "bridge" &&
    panel !== "offset" &&
    layout !== "plain")
)
  throw Error("Invalid layout");
const input = data
  .trim()
  .split("\n")
  .map((s, idx) => {
    const r = JSON.parse(s) as Reference & { district?: string };
    if (layout !== "plain") {
      if (!r.district) throw Error("Missing district");
      if (layout === "sn")
        r.address = r.address.replace(
          /, [0-9]+, Rio de Janeiro - RJ$/,
          ", S/N, Rio de Janeiro - RJ",
        );
      r.address = r.address.replace(
        /, Rio de Janeiro - RJ$/,
        () => (layout === "unit" ? ", Apto 25" : "") + ", " + r.district + ", Rio de Janeiro - RJ",
      );
    }
    return { ...r, idx };
  })
  .sort((a, b) => a.address.localeCompare(b.address));
type Prediction = {
  idx: number;
  lat: number | null;
  lon: number | null;
  tipo_resultado: string;
  municipio_encontrado: string;
  estado_encontrado: string;
};
const paired = process.argv[2] === "paired";
if (layout === "sn" && (paired || process.argv[2] === "ipea"))
  throw Error("Numbered controls cannot score masked inputs");
const predictions: Prediction[] | undefined =
  paired || process.argv[2] === "ipea"
    ? JSON.parse(
        readFileSync(
          ".cache/control/" + split + (layout === "plain" ? "" : "-district") + ".json",
          "utf8",
        ),
      ).sort((a: Prediction, b: Prediction) => a.idx - b.idx)
    : undefined;
if (predictions && (predictions.length !== input.length || predictions.some((p, i) => p.idx !== i)))
  throw Error("Incomplete comparator output");
const control = paired ? undefined : predictions;
function adapt(p: Prediction) {
  if (p.lat == null || p.lon == null) return [];
  const t = p.tipo_resultado.slice(0, 2);
  return [
    {
      latitude: p.lat,
      codes: {
        municipality_code:
          p.municipio_encontrado?.toUpperCase() === "RIO DE JANEIRO" && p.estado_encontrado === "RJ"
            ? "3304557"
            : null,
      },
      longitude: p.lon,
      match_level: ["da", "dn"].includes(t) ? "house_number" : "coarse",
      coordinates_level: t === "dn" ? "address_point" : t === "da" ? "interpolation" : "coarse",
    },
  ];
}
const rows = [];
const errors = [];
const reviewed = [];
const variants: string[] = [];
const intervals: string[] = [];
for (const ref of input) {
  const response = control ? null : await forward(db, ref.address, true, 5);
  const results = response ? response.results : adapt(control![ref.idx]);
  const remote =
    response &&
    "max_distance_from_first_m" in response &&
    Number(response.max_distance_from_first_m) > 1000;
  reviewed.push({ ref, results: remote ? [] : results });
  const p = results[0];
  if (
    panel === "bairro-dev" &&
    layout === "district" &&
    p &&
    "street_variant" in p &&
    "locality_evidence" in p
  )
    variants.push(JSON.stringify({ address: ref.address }));
  if (
    panel === "bairro-dev" &&
    layout === "district" &&
    p?.coordinates_level === "interpolation" &&
    results[1]?.coordinates_level === "address_point"
  )
    intervals.push(JSON.stringify({ address: ref.address }));
  rows.push({ ref, results });
  errors.push(
    p
      ? [distanceM(ref.latitude, ref.longitude, p.latitude, p.longitude), p.coordinates_level]
      : null,
  );
}
if (panel === "bairro-dev" && layout === "district" && !paired && !control) {
  writeFileSync(".cache/intervals.jsonl", intervals.join("\n") + "\n");
  writeFileSync(".cache/variants.jsonl", variants.join("\n") + "\n");
}
if (!check && !paired)
  writeFileSync(
    control ? ".cache/control/errors.json" : ".cache/errors.json",
    JSON.stringify(errors),
  );
if (paired) {
  const records = rows.map(({ ref, results }) => ({
    ref,
    results,
    other: adapt(predictions![ref.idx]),
  }));
  function compare(subset: typeof records) {
    const local = score(subset);
    const other = score(subset.map(({ ref, other }) => ({ ref, results: other })));
    const compact = (s: typeof local) =>
      Object.fromEntries(
        ["n", "answers", "p50", "p90", "p95", "within100", "over1000"].map((k) => [k, s[k]]),
      );
    let onlyLocal = 0,
      onlyOther = 0;
    for (const { ref, results, other } of subset) {
      const close = (p: Point | undefined) =>
        !!p && distanceM(ref.latitude, ref.longitude, p.latitude, p.longitude) <= 100;
      const a = close(results[0]),
        b = close(other[0]);
      if (a && !b) onlyLocal++;
      if (b && !a) onlyOther++;
    }
    return {
      local: compact(local),
      ipea: compact(other),
      within100_local_only: onlyLocal,
      within100_ipea_only: onlyOther,
    };
  }
  console.log(
    JSON.stringify(
      {
        all: compare(records),
        both_answered: compare(records.filter((x) => x.results.length && x.other.length)),
        both_numbered: compare(
          records.filter(
            (x) =>
              x.results[0]?.match_level === "house_number" &&
              x.other[0]?.match_level === "house_number",
          ),
        ),
      },
      null,
      2,
    ),
  );
} else {
  const stats = score(rows);
  for (const key of ["postal1", "postal3", "postal5"]) stats[key] = null;
  if (control) stats.top3 = stats.top5 = null;
  const automatic = score(reviewed);
  for (const key of ["postal1", "postal3", "postal5"]) automatic[key] = null;
  const multiple = rows.filter((row) => row.results.length > 1);
  console.log(
    JSON.stringify(
      {
        ...stats,
        ...(control || process.argv[2] === "baseline"
          ? {}
          : { without_distant_alternatives: automatic }),
        multiple: multiple.length,
        over1000_multiple: multiple.length ? score(multiple).over1000 : null,
      },
      null,
      2,
    ),
  );
}
