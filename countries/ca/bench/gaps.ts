import { readFileSync } from "node:fs";
import { bucket } from "./local";
import { store, parse } from "../src/search";
import { distanceM } from "../../../worker/src/nearby";
const inputs = readFileSync(".cache/dev.jsonl", "utf8").trim().split("\n");
const rows = readFileSync(".cache/after.rows", "utf8").trim().split("\n");
const stats: Record<string, number[]> = {};
const read = store(bucket);
for (let i = 0; i < rows.length; i++) {
  if (JSON.parse(rows[i]).answered) continue;
  const t = JSON.parse(inputs[i]);
  const q = parse(t.address);
  if (q?.pairs.length !== 1 || !q.number || !/^\d+$/.test(q.number)) continue;
  const [s, town] = q.pairs[0];
  const n = Number(q.number);
  const hits = await read(q.region, ["r|" + town + "|" + s]);
  const candidates = hits
    .map(({ data: [, , street, city, a, b, start, mid, end] }) => {
      const gap = Math.max(0, Math.min(a, b) - n, n - Math.max(a, b));
      const [lat, lng] =
        gap === 0 ? mid : Math.abs(n - a) < Math.abs(n - b) ? start : end;
      const span = Math.abs(a - b);
      return { gap, span, error: distanceM(t.lat, t.lng, lat, lng) };
    })
    .sort((a, b) => a.gap - b.gap || a.span - b.span);
  if (!candidates.length) continue;
  const { gap, span, error } = candidates[0];
  const group =
    gap === 0
      ? "parity"
      : gap <= 2
        ? "oneStep"
        : gap <= span
          ? "oneBlock"
          : "far";
  (stats[group] ??= []).push(error);
}
for (const [k, v] of Object.entries(stats))
  console.log(
    k,
    v.length,
    v.filter((e) => e <= 100).length,
    v.filter((e) => e > 1000).length,
    v.sort((a, b) => a - b)[Math.floor(v.length / 2)],
  );
