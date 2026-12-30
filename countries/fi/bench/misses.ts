import { parse, norm } from "../src/forward";
import { readFileSync } from "node:fs";
import { local } from "./store";
const panel = process.argv[2],
  read = local("public/sdb");
const counts: Record<string, number> = {};
for (const line of readFileSync(".cache/" + panel + ".jsonl", "utf8")
  .trim()
  .split("\n")) {
  const t = JSON.parse(line);
  const q = parse(
    [t.street, t.house, t.postal, t.locality].filter(Boolean).join(" "),
  );
  let reason = "parse";
  if (q) {
    const candidates = await read([q.key]);
    const area = candidates.filter((r) => r[3] === q.pc);
    const same = area.filter((r) =>
      [r[4], r[5]].some((s) => s && norm(s) === q.city),
    );
    if (!candidates.length) {
      const name = norm(t.street);
      const nearby = await read(["s:" + name.slice(0, 4)]);
      reason = nearby.some((r) => r[1] === t.postal && norm(r[0]) === name)
        ? "missing_number"
        : "missing_street_in_postcode";
    } else if (!area.length) reason = "postal_conflict";
    else if (q.city && !same.length) reason = "postal_locality_conflict";
    else reason = "matched";
  }
  counts[reason] = (counts[reason] ?? 0) + 1;
}
console.log(JSON.stringify(counts));
