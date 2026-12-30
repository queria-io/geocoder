/** Compare two frozen search methods without exporting per-record results. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { distanceM } from "../../../worker/src/nearby";
import { open, forward } from "../src/search";
import { bucket } from "./local";
import type { Reference } from "./score";

const split = process.env.RIO_SPLIT ?? "dev";
const district = split === "bairro";
const development = split === "bairro-dev";
// Use a local checkout of the parent and its own SDB, never a remote API.
const base =
  development || split === "cross"
    ? ".cache/cross-base/countries/br"
    : split === "lane"
      ? ".cache/rank-base/countries/br"
      : split === "bridge"
        ? ".cache/variant-base/countries/br"
        : split === "offset"
          ? ".cache/compact-base/countries/br"
          : ".cache/evidence-base/countries/br";
const prior = district
  ? { open, forward }
  : ((await import("../" + base + "/src/search.ts")) as typeof import("../src/search"));
const files = new Map<string, Buffer>();
const old = prior.open({
  async get(path, options) {
    const bytes = files.get(path) ?? readFileSync(base + "/public/" + path);
    files.set(path, bytes);
    const { offset, length } = options?.range ?? { offset: 0, length: bytes.length };
    return {
      arrayBuffer: async () => new Uint8Array(bytes.subarray(offset, offset + length)).buffer,
    };
  },
});
const current = open(bucket);
if (
  !["dev", "refresh", "bairro", "offset", "bridge", "lane", "cross", "bairro-dev"].includes(split)
)
  throw Error("Unsupported comparison");
const data = readFileSync(".cache/rio/" + split + ".jsonl");
const expected = development
  ? "511e9b8b8592a826dc2eccc135c13bdfae77f6145119f8fc314051f4acc45dd2"
  : split !== "dev"
    ? JSON.parse(readFileSync("bench/" + split + ".lock.json", "utf8")).sha256
    : "6c17d7bea31b7a994166c89b1402a75c0f6c3719ecf0bd2d2c6a244ab47867c5";
if (createHash("sha256").update(data).digest("hex") !== expected) throw Error("Split changed");
const groups: Record<string, Record<string, number>> = {};
const rows: (Reference & { district?: string })[] = data
  .toString()
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
for (const ref of rows.sort((a, b) => a.address.localeCompare(b.address))) {
  const address =
    district ||
    development ||
    split === "cross" ||
    split === "lane" ||
    split === "bridge" ||
    split === "offset"
      ? ref.address.replace(
          /, Rio de Janeiro - RJ$/,
          () => ", " + ref.district + ", Rio de Janeiro - RJ",
        )
      : ref.address;
  const a = (
    await prior.forward(district ? current : old, district ? ref.address : address, true, 5)
  ).results[0];
  const b = (await forward(current, address, true, 5)).results[0];
  if (development && b && "locality_evidence" in b) {
    const hidden = (await forward(current, address, false, 1)).results[0];
    if (!hidden || "codes" in hidden || hidden.source_record !== b.source_record)
      throw Error("Output options changed selection");
  }
  const tag = (p: typeof a | undefined) => {
    if (!p) return "unanswered";
    const d = distanceM(ref.latitude, ref.longitude, p.latitude, p.longitude);
    return d <= 100 ? "within100" : d > 1000 ? "over1000" : "between";
  };
  const g = (groups[tag(a)] ??= {});
  g[tag(b)] = (g[tag(b)] ?? 0) + 1;
}
console.log(JSON.stringify(groups, null, 2));
