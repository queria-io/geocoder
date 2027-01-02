// Score the municipality code separately from the community printed on each input.
import { readFileSync } from "node:fs";
import { forward, store } from "../src/search";
import { bucket } from "./local";

const inputs = readFileSync(".cache/hrmDev.jsonl", "utf8")
  .trim()
  .split("\n")
  .slice(0, 3000);
const counts: Record<string, number> = {};
const tally = (key: string) => {
  counts[key] = (counts[key] ?? 0) + 1;
};
const normalize = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
let read = store(bucket);
for (const [i, line] of inputs.entries()) {
  if (i % 250 === 0) read = store(bucket);
  const t = JSON.parse(line);
  const {
    results: [r],
  } = await forward(read, t.address, 5, true);
  tally("n");
  if (!r) continue;
  const code = r.codes && "csduid" in r.codes && r.codes.csduid;
  tally(!code ? "noCode" : code === "1209034" ? "halifaxCsd" : "otherCsd");
  const place = "locality" in r.evidence && r.evidence.locality;
  if (place && normalize(place) === normalize(t.city)) tally("locality");
  if (normalize(r.city) === normalize(t.city)) tally("city");
  else if (place && normalize(place) === normalize(t.city))
    tally("localityOnly");
}
console.log(JSON.stringify(counts, null, 2));
