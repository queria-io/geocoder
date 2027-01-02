// Aggregate failure stages without retaining queries or candidates.
import { readFileSync } from "node:fs";
import { store, parse, forward } from "../src/search";
import { row, report } from "./score";
import { bucket } from "./local";
const counts = new Map<string, number>();
const add = (k: string) => counts.set(k, (counts.get(k) ?? 0) + 1);
const inputs = readFileSync(".cache/dev.jsonl", "utf8")
  .trim()
  .split("\n")
  .slice(0, Number(process.argv[2] ?? 300))
  .map((s) => JSON.parse(s));
const cases = [];
const lookup = store(bucket);
for (const t of inputs) {
  const q = parse(t.address);
  if (!q?.number || !q.pairs.length) {
    add("parse");
    continue;
  }
  let streets = false,
    points = false;
  const result = await forward(async (region, keys) => {
    const hits = await lookup(region, keys);
    streets = hits.some((h) => h.key.startsWith("r|"));
    points = hits.some((h) => h.key.startsWith("p|"));
    return hits;
  }, t.address);
  const r = row(t, result.results);
  if (r.answered) {
    add(r.error! > 1000 ? "over1km" : "other_answer");
    continue;
  }
  if (streets || points) {
    add("no_number_or_parity");
    continue;
  }
  const [street, town] = q.pairs[0];
  const near = await lookup(t.region, ["a|" + town + "|" + street.slice(0, 3)]);
  if (!near.length) add("no_prefix");
  else add("name_mismatch");
  const aliases: Record<string, string> = {
    fr: "front",
    bl: "blvd",
    cr: "cres",
    bv: "blvd",
    pk: "park",
    plc: "pl",
    tr: "trl",
    driv: "dr",
    by: "bay",
    la: "ln",
    hy: "hwy",
    cove: "cv",
    cv: "cove",
    cresc: "cres",
    pky: "pkwy",
    pt: "point",
    gr: "grove",
    gdns: "gardens",
    hwy: "highway",
    terr: "ter",
    ter: "terr",
    crcl: "cir",
    sq: "square",
    cl: "close",
    ctr: "centre",
  };
  const tokens = street.split(" ");
  const variants = [];
  const i = tokens.length - 1;
  if (aliases[tokens[i]])
    variants.push([
      "type",
      [...tokens.slice(0, i), aliases[tokens[i]]].join(" "),
    ]);
  if (/^\d+(?:st|nd|rd|th)$/.test(tokens[0]))
    variants.push(["ordinal", street.replace(/^(\d+)(st|nd|rd|th)\b/, "$1")]);
  if (/^\d+$/.test(tokens[0])) {
    const n = Number(tokens[0]),
      suffix =
        n % 100 >= 11 && n % 100 <= 13
          ? "th"
          : (["th", "st", "nd", "rd"][n % 10] ?? "th");
    variants.push([
      "ordinal",
      tokens[0] + suffix + " " + tokens.slice(1).join(" "),
    ]);
  }
  if (tokens.length > 1 && /^(n|s|e|w|ne|sw|nw|se)$/.test(tokens[i]))
    variants.push([
      "direction",
      tokens[i] + " " + tokens.slice(0, i).join(" "),
    ]);
  for (const [kind, v] of variants) {
    const candidate = await forward(
      lookup,
      q.number + " " + v + ", " + town + ", " + t.region,
    );
    cases.push(row({ ...t, kind }, candidate.results));
  }
}
console.log(
  JSON.stringify({ counts: Object.fromEntries(counts), extra: report(cases) }),
);
