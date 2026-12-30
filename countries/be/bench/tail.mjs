// Inspect only development panels. Do not export addresses or coordinates.
import { readFileSync } from "node:fs";
import { forward as candidate, lookup } from "./local-index.mjs";
import { distance } from "./score.mjs";
// Run control.mjs b42f78a first. The categories describe its fallback order.
const { forward } = await import("../.cache/base.mjs");
const counts = {};
for (const r of JSON.parse(readFileSync(process.argv[2]))) {
  if (!r.kind.startsWith("full_") && r.kind !== "masked_number") continue;
  const groups = new Map();
  const store = async (keys) => {
    const rows = await lookup(keys);
    if (!keys.every((k) => k.startsWith("p"))) return rows;
    const points = rows.filter(
      (p) =>
        p.h.toLowerCase() !== r.house.toLowerCase() &&
        !(
          p.y === Math.round(r.latitude * 1e5) &&
          p.x === Math.round(r.longitude * 1e5)
        ),
    );
    groups.set(keys[0].slice(1), points);
    return points;
  };
  const memo = new Map();
  const read = (keys) => {
    const key = JSON.stringify(keys);
    if (!memo.has(key)) memo.set(key, store(keys));
    return memo.get(key);
  };
  const hit = (await forward(read, r.address)).results[0];
  if (!hit) continue;
  const c = hit.codes;
  const points = groups.get(
    [c.region_code, c.municipality_id, c.street_id, c.postcode].join(":"),
  );
  if (!points) throw Error("Missing street group");
  const meters = distance(r, hit);
  const nearest = points
    .filter((p) => /^[1-9]\d*$/.test(p.h))
    .sort((a, b) => Math.abs(a.h - r.house) - Math.abs(b.h - r.house));
  const adjacent =
    points.find((p) => p.h === String(Number(r.house) - 2)) ??
    points.find((p) => p.h === String(Number(r.house) + 2));
  const kind = hit.source.road_section
    ? "road"
    : hit.coordinates_level === "interpolation"
      ? "bracket"
      : groups.size === 1 && adjacent
        ? "neighbor"
        : "middle";
  if (kind === "middle" || kind === "neighbor") {
    const ref =
      kind === "neighbor" ? adjacent : points[Math.floor(points.length / 2)];
    if (!ref || hit.latitude !== ref.y / 1e5 || hit.longitude !== ref.x / 1e5)
      throw Error("Unexpected fallback");
  }
  const stats = (counts[kind] ??= { n: 0, over1000: 0, within100: 0, far: [] });
  const next = (await candidate(read, r.address)).results[0];
  const after = distance(r, next);
  if ((meters <= 100 && after > 100) || (meters <= 1000 && after > 1000)) {
    const selected = points.find(
      (p) =>
        p.y / 1e5 === next.latitude &&
        p.x / 1e5 === next.longitude &&
        p.a.endsWith(next.source.address_id),
    );
    (stats.losses ??= []).push([
      r.region,
      Math.round(meters),
      Math.round(after),
      points.length,
      selected ? Number(selected.h) - Number(r.house) : null,
    ]);
  }
  stats.n++;
  if (meters <= 100) stats.within100++;
  if (meters > 1000) {
    stats.over1000++;
    stats.far.push([
      r.region,
      Math.round(meters),
      points.length,
      ...nearest
        .slice(0, 3)
        .map((p) => [
          p.h - r.house,
          Math.round(
            distance(r, { latitude: p.y / 1e5, longitude: p.x / 1e5 }),
          ),
        ]),
    ]);
  }
}
console.log(JSON.stringify(counts));
