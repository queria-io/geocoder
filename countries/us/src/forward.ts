import { crossings } from "./intersection";
import { distanceM } from "../../../worker/src/nearby";
import { clean, parse } from "./parse";
import type { store } from "./store";
export type Read = ReturnType<typeof store>;
export type Row = {
  kind: string;
  id: string;
  st?: string;
  region: string;
  key: string;
  zip?: string;
  city?: string;
  postal?: string;
  county?: string;
  geoid?: string;
  lat: number;
  lng: number;
  street?: string;
  house?: string;
  provider?: string;
  placement?: string;
  urb?: string;
  a: number;
  b: number;
  parity: string;
  line: [number, number][];
};
export function interpolate(row: Row, n: number) {
  const { a, b, line } = row;
  const t = a === b ? 0.5 : (n - a) / (b - a);
  const parts = line.slice(1).map(([x, y], i) => distanceM(line[i][1], line[i][0], y, x));
  let d = t * parts.reduce((a, b) => a + b, 0);
  for (const [i, length] of parts.entries()) {
    if (d <= length) {
      const [x, y] = line[i],
        r = length ? d / length : 0;
      return { lng: x + (line[i + 1][0] - x) * r, lat: y + (line[i + 1][1] - y) * r };
    }
    d -= length;
  }
  return { lng: line.at(-1)![0], lat: line.at(-1)![1] };
}
export function result(r: Row, codes: boolean) {
  const range = r.kind === "range",
    point = r.kind === "address";
  const state = r.st ?? (r.region === "US" ? null : r.region);
  const label = [r.house, r.street, r.city ?? r.postal, state, r.zip].filter(Boolean).join(" ");
  return {
    matched_address: label || r.id,
    latitude: r.lat,
    longitude: r.lng,
    match_level: point || range ? "house_number" : r.kind,
    coordinates_level: range ? "interpolated" : r.kind,
    evidence: {
      source: point
        ? r.id.startsWith("LA:")
          ? "LA County eGIS"
          : "NAD"
        : range || r.kind === "intersection"
          ? "ADDRFEAT"
          : "Gazetteer",
      id: r.id,
      provider: r.provider,
      placement: r.placement,
    },
    ...(codes
      ? {
          codes: {
            state: state,
            county_geoid: r.geoid,
            place_geoid: r.kind === "place" ? r.id : undefined,
            zip_code: r.zip,
            zcta: r.kind === "zcta" ? r.id : undefined,
          },
        }
      : {}),
  };
}
export async function forward(
  read: Read,
  address: string,
  codes: boolean,
  limit: number,
  areaAt?: (lat: number, lng: number) => Promise<{ state?: string; place?: string }>,
) {
  const q = parse(address);
  if (!q.house && !q.postal && q.line) {
    const nodes = await crossings(read, q.line, q.st, q.zip);
    if (nodes.length)
      return {
        address,
        ambiguous: nodes.length > 1,
        results: nodes.slice(0, limit).map((r) => result(r, codes)),
      };
  }
  const areaKeys = [
    ...new Set([q.city, ...q.ways.map((w) => w.city)].filter(Boolean).map((x) => "C:" + x)),
  ];
  if (q.zip) areaKeys.push("Z:" + q.zip);
  const keys = q.ways.flatMap((w) => ["P:" + q.house + " " + w.road, "R:" + w.road]);
  const [areas, local]: [Row[], Row[]] = await Promise.all([
    read("US", areaKeys),
    q.st ? read(q.st, keys) : [],
  ]);
  const cities = areas.filter((r) => r.kind === "place" && (!q.st || r.st === q.st));
  const regions = [...new Set(cities.map((r) => r.st!))];
  const postalArea = areas.find((r) => r.kind === "zcta");
  if (!q.st && areaAt && postalArea && keys.length) {
    const state = (await areaAt(postalArea.lat, postalArea.lng)).state;
    if (state && !regions.includes(state)) regions.push(state);
  }
  const candidates: Row[] = q.st
    ? local
    : (await Promise.all(regions.map((s) => read(s, keys)))).flat();
  const scored: { r: Row; score: number }[] = [];
  for (const r of candidates) {
    const point = r.kind === "address";
    const way = q.ways.find((w) => r.key === (point ? "P:" + q.house + " " : "R:") + w.road);
    if (!way) continue;
    const byZip = q.zip && q.zip === r.zip;
    const byCity = way.city && [r.city, r.postal].some((x) => x && clean(x) === way.city);
    if (point && (q.zip || way.city) && !byZip && !byCity) continue;
    if (q.urb && r.urb && clean(r.urb) !== q.urb) continue;
    if (!point) {
      const n = Number(q.house);
      if (
        !Number.isInteger(n) ||
        n < Math.min(r.a, r.b) ||
        n > Math.max(r.a, r.b) ||
        (r.parity === "O" && n % 2 === 0) ||
        (r.parity === "E" && n % 2 !== 0)
      )
        continue;
      Object.assign(r, interpolate(r, n), { house: q.house });
      if ((q.zip || way.city) && !byZip) {
        if (!areaAt || !way.city) continue;
        const area = await areaAt(r.lat, r.lng);
        if (!area.place || clean(area.place) !== way.city) continue;
        r.city = area.place;
      }
    }
    scored.push({ r, score: (byZip ? 4 : 0) + (byCity ? 2 : 0) + (point ? 1 : 0) });
  }
  scored.sort((a, b) => b.score - a.score || a.r.id.localeCompare(b.r.id));
  const best = scored.filter((x) => x.score === scored[0].score).map((x) => x.r);
  const fallback = areas.filter((r) => r.kind === "zcta");
  const hits = best.length
    ? best
    : fallback.length
      ? fallback
      : cities.sort((a, b) => a.id.localeCompare(b.id));
  return {
    address,
    ambiguous: hits.length > 1,
    results: hits.slice(0, limit).map((r) => result(r, codes)),
  };
}
