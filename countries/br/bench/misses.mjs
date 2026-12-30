// Aggregate only. Run after the development audit and offline comparator.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const read = (f) => JSON.parse(readFileSync(".cache/" + f + ".json"));
const errors = read("errors"),
  pred = read("control/dev").sort((a, b) => a.idx - b.idx);
const dev = readFileSync(".cache/rio/dev.jsonl", "utf8");
if (
  createHash("sha256").update(dev).digest("hex") !==
  "6c17d7bea31b7a994166c89b1402a75c0f6c3719ecf0bd2d2c6a244ab47867c5"
)
  throw Error("Invalid split");
const input = dev
  .trim()
  .split("\n")
  .map((s, idx) => ({ ...JSON.parse(s), idx }))
  .sort((a, b) => a.address.localeCompare(b.address));
if (
  errors.length !== input.length ||
  pred.length !== input.length ||
  pred.some((x, i) => x.idx !== i)
)
  throw Error("Incomplete results");
const counts = {};
for (const [i, row] of input.entries()) {
  if (errors[i]) continue;
  const name = row.address.split(",")[0].toUpperCase().normalize("NFD").replace(/\p{M}/gu, "");
  const mode = pred[row.idx].tipo_resultado;
  const kind = /SEM NOME|\bCL\b/.test(name)
    ? "anonymous_or_code"
    : /\b(PAL|PAA|PROJETADA)\b/.test(name)
      ? "project"
      : /\d/.test(name)
        ? "numeric"
        : name.trim().split(/ +/).length < 3
          ? "short"
          : "other";
  const group = (counts[kind] ??= {});
  group[mode] = (group[mode] ?? 0) + 1;
}
console.log(JSON.stringify(counts, null, 2));
