import { expand } from "./relax";
import { crossings } from "./intersection";
import { distanceM } from "../../../worker/src/nearby";
import { clean, parse, routeNames, street } from "./parse";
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
  strategy?: string;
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
        : range || r.kind === "street" || r.kind === "intersection"
          ? "ADDRFEAT"
          : "Gazetteer",
      id: r.id,
      provider: r.provider,
      placement: r.placement,
      strategy: r.strategy,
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
  coarse = false,
) {
  const q = parse(address);
  if (!q.postal && q.line && (!q.house || /\s(AND|&|@)\s/.test(q.line))) {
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
  // A named street with a postal hint can still identify a road without a number.
  if (!q.postal && !q.house && q.zip && q.line && q.line !== q.city)
    q.ways.push({ road: street(q.line), city: q.city });
  const ways = q.ways.flatMap((w) => [
    { ...w, alternate: false },
    ...(q.zip ? routeNames(w.road).map((road) => ({ ...w, road, alternate: true })) : []),
  ]);
  const keys = ways.flatMap((w) => ["P:" + q.house + " " + w.road, "R:" + w.road]);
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
  const streets: Row[] = [];
  const alternatives: Row[] = [];
  const scored: { r: Row; score: number }[] = [];
  const verify: { r: Row; city: string }[] = [];
  const rank = (rows: Row[], penalty?: Map<string, number>, house = q.house) => {
    for (const r of rows) {
      const point = r.kind === "address";
      const key = r.key.slice(point ? 3 + house.length : 2);
      const way = penalty
        ? { alternate: true, city: q.city, road: key }
        : ways.find((w) => r.key === (point ? "P:" + house + " " : "R:") + w.road);
      if (!way) continue;
      const byZip = q.zip && q.zip === r.zip;
      if (way.alternate && !byZip) continue;
      const byCity = way.city && [r.city, r.postal].some((x) => x && clean(x) === way.city);
      if (point && (q.zip || way.city) && !byZip && !byCity) continue;
      if (q.urb && r.urb && clean(r.urb) !== q.urb) continue;
      if (!point) {
        if (byZip && !penalty) (way.alternate ? alternatives : streets).push(r);
        if (!house) continue;
        const n = Number(house);
        if (
          !Number.isInteger(n) ||
          n < Math.min(r.a, r.b) ||
          n > Math.max(r.a, r.b) ||
          (r.parity === "O" && n % 2 === 0) ||
          (r.parity === "E" && n % 2 !== 0)
        )
          continue;
        Object.assign(r, interpolate(r, n), { house });
        if ((q.zip || way.city) && !byZip) {
          if (!areaAt || !way.city) continue;
          verify.push({ r, city: way.city });
          continue;
        }
      }
      if (penalty) r.strategy = house === q.house ? "zip_street_variant" : "primary_number";
      scored.push({
        r,
        score:
          (penalty ? -8 * (1 + (penalty.get(key) ?? 0)) : way.alternate ? 0 : 8) +
          (byZip ? 4 : 0) +
          (byCity ? 2 : 0) +
          (point ? 1 : 0),
      });
    }
  };
  rank(candidates);
  // A city-only range can score at most eight. Avoid a spatial lookup
  // for every unrelated side if a stronger match already exists.
  if (areaAt && !scored.some((x) => x.score > 8)) {
    for (const { r, city } of verify) {
      const area = await areaAt(r.lat, r.lng);
      if (area.place && clean(area.place) === city) {
        r.city = area.place;
        scored.push({ r, score: 8 });
      }
    }
  }
  if (!scored.length && q.st && q.zip && q.house && q.ways.length) {
    const [lex] = await read("LX", ["L:" + q.zip]);
    if (lex?.names) {
      const penalties = new Map(expand(q.ways[0].road, lex.names));
      const more = [...penalties.keys()].flatMap((road) => [
        "P:" + q.house + " " + road,
        "R:" + road,
      ]);
      if (more.length) rank(await read(q.st, more), penalties);
      // A letter or fractional suffix can designate a unit under a primary
      // number. Never shorten a hyphenated numeric grid address.
      const primary = q.house.match(/^(\d+)(?:-?[A-Z]| \d+\/\d+)$/)?.[1];
      if (!scored.length && primary) {
        penalties.set(q.ways[0].road, 0);
        const keys = [...penalties.keys()].flatMap((road) => [
          "P:" + primary + " " + road,
          "R:" + road,
        ]);
        rank(await read(q.st, keys), penalties, primary);
      }
    }
  }
  scored.sort((a, b) => b.score - a.score || a.r.id.localeCompare(b.r.id));
  const best = scored.filter((x) => x.score === scored[0].score).map((x) => x.r);
  // A single route type in the ZIP can identify a street even without a number.
  if (!best.length && !streets.length && new Set(alternatives.map((r) => r.key)).size === 1)
    streets.push(...alternatives);
  // Use a representative side within the ZIP, preserving its source identifier.
  if (!best.length && streets.length) {
    const mids = streets.map((r) => ({
      ...r,
      ...interpolate(r, (r.a + r.b) / 2),
      kind: "street",
      house: undefined,
    }));
    const lat = mids.reduce((a, m) => a + m.lat, 0) / mids.length;
    const lng = mids.reduce((a, m) => a + m.lng, 0) / mids.length;
    const d = (r: Row) => distanceM(lat, lng, r.lat, r.lng);
    // A nearby number selects a street segment without implying an exact match.
    const n = Number(q.house);
    const gap = (r: Row) =>
      q.house && Number.isSafeInteger(n)
        ? Math.max(0, Math.min(r.a, r.b) - n, n - Math.max(r.a, r.b))
        : 0;
    mids.sort((a, b) => gap(a) - gap(b) || d(a) - d(b) || a.id.localeCompare(b.id));
    // A street spanning more than the coarse-error budget is not a
    // local substitute for a missing primary number.
    const center = mids[0];
    if (
      coarse ||
      streets.every((r) =>
        r.line.every(([x, y]) => distanceM(center.lat, center.lng, y, x) <= 1000),
      )
    )
      best.push(center);
  }
  const fallback = areas.filter((r) => r.kind === "zcta");
  // Area centroids remain useful for locality and mail-only requests.
  const allowArea = coarse || q.postal || (!q.house && (!q.line || q.line === q.city));
  const hits = best.length
    ? best
    : !allowArea
      ? []
      : fallback.length
        ? fallback
        : cities.sort((a, b) => a.id.localeCompare(b.id));
  return {
    address,
    ambiguous: hits.length > 1,
    results: hits.slice(0, limit).map((r) => result(r, codes)),
  };
}
