import { stateRoutePoints } from "./state-routes";
import { checkAxis, type Axes } from "./axis";
import { directionNames, expand, missingTypes, prefixDirection } from "./relax";
import { crossings } from "./intersection";
import { distanceM } from "../../../worker/src/nearby";
import { clean, parse, civicVariants, fractionalStreet, routeNames, routePointNames, street } from "./parse";
import type { PendingRoads, store } from "./store";
export type Read = ReturnType<typeof store>;
export type Row = {
  kind: string;
  requiresLocality?: boolean;
  placeIds?: string[];
  boxes?: [number, number, number, number][];
  id: string;
  st?: string;
  region: string;
  key: string;
  zip?: string;
  city?: string;
  postal?: string;
  areaCity?: string;
  civicTown?: string;
  townGeoid?: string;
  county?: string;
  geoid?: string;
  lat: number;
  lng: number;
  street?: string;
  house?: string;
  provider?: string;
  placement?: string;
  pointLevel?: "parcel" | "facility";
  pointSource?: string;
  strategy?: string;
  prefix?: string;
  axes?: Axes;
  directional?: boolean;
  banded?: boolean;
  locality?: { state: string; place?: string; codes?: { place_geoid?: string } };
  postalEvidence?: string;
  urb?: string;
  a: number;
  b: number;
  parity: string;
  line: [number, number][];
  bounds?: {
    lo: number;
    hi: number;
    x: number;
    y: number;
    u: number;
    v: number;
    source?: "NAD";
    both?: boolean;
    neighbor?: boolean;
    first_id: string;
    last_id: string;
  }[];
  roofs?: [number, number, number, string][];
};
function covers(r: Row, n: number) {
  return Number.isInteger(n) && n >= Math.min(r.a, r.b) && n <= Math.max(r.a, r.b) &&
    !(r.parity === "O" && n % 2 === 0) && !(r.parity === "E" && n % 2 !== 0);
}
export function interpolate(row: Row, n: number, setback: number | "roof" = 0) {
  const { a, b, line } = row;
  const t = a === b ? 0.5 : (n - a) / (b - a);
  const parts = line.slice(1).map(([x, y], i) => distanceM(line[i][1], line[i][0], y, x));
  const lengthM = parts.reduce((a, b) => a + b, 0);
  // Rounded signed medians by road length from bench/setback.py --length.
  if (setback === "roof")
    setback =
      lengthM < 100 ? 23 : lengthM < 200 ? 25 : lengthM < 400 ? 26 : lengthM < 800 ? 30 : 37;
  let d = t * lengthM;
  for (const [i, length] of parts.entries()) {
    if (d <= length) {
      const [x, y] = line[i],
        r = length ? d / length : 0;
      const dx = line[i + 1][0] - x,
        dy = line[i + 1][1] - y;
      const lat = y + dy * r,
        lng = x + dx * r;
      // L and R refer to the direction of the polyline, even for descending numbers.
      const side = row.id?.endsWith("L") ? 1 : row.id?.endsWith("R") ? -1 : 0;
      if (!length || !side || !setback || !["E", "O"].includes(row.parity)) return { lng, lat };
      const cos = Math.cos((lat * Math.PI) / 180);
      const shift = (side * setback) / length;
      return { lng: lng - (shift * dy) / cos, lat: lat + shift * dx * cos };
    }
    d -= length;
  }
  return { lng: line.at(-1)![0], lat: line.at(-1)![1] };
}
function refine(r: Row) {
  if (r.kind === "range" && r.bounds?.length && r.house) {
    const n = Number(r.prefix ? r.house.slice(r.prefix.length) : r.house);
    const p = r.bounds.find(({ lo, hi, both }) => lo < n && n < hi && (both || (n - lo) % 2 === 0));
    if (p) {
      const span = distanceM(p.y, p.x, p.v, p.u);
      // Outside a pair, require both parcels to contradict the road by over 1 km.
      const limit = p.neighbor ? 1000 : span;
      if (
        p.source === "NAD" ||
        (span > 0 &&
          distanceM(r.lat, r.lng, p.y, p.x) > limit &&
          distanceM(r.lat, r.lng, p.v, p.u) > limit)
      ) {
        const t = p.neighbor ? 0.5 : (n - p.lo) / (p.hi - p.lo);
        return {
          latitude: p.y + t * (p.v - p.y),
          longitude: p.x + t * (p.u - p.x),
          support: {
            source: p.source === "NAD" ? "NAD" : "WLIP V12, Wisconsin DOA and SCO (2026)",
            ids: [p.first_id, p.last_id],
            method: p.neighbor ? "midpoint_of_neighboring_parcels" : p.source === "NAD" ? "interpolation_between_structures" : "interpolation_between_parcel_centers",
          },
        };
      }
    }
  }
  // A nearby dwelling is supporting evidence only.
  if (r.kind !== "range" || !r.roofs?.length || !["E", "O"].includes(r.parity)) return;
  let best = 200;
  let roof;
  for (const item of r.roofs) {
    const d = distanceM(r.lat, r.lng, item[1], item[0]);
    if (d < best) {
      best = d;
      roof = item;
    }
  }
  if (!roof) return;
  return {
    latitude: (r.lat + roof[1]) / 2,
    longitude: (r.lng + roof[0]) / 2,
    support: {
      source: "USA Structures, ORNL and FEMA Geospatial Response Office",
      url: "https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24",
      build_id: roof[2],
      image_name: roof[3],
      license: "https://creativecommons.org/licenses/by/4.0/",
      method: "midpoint_with_interpolated_range",
    },
  };
}
export function result(r: Row, codes: boolean) {
  const adjusted = refine(r);
  const routeZone = r.strategy === "route_zcta";
  const measured = r.strategy === "route_measure";
  const range = r.kind === "range",
    point = r.kind === "address";
  const state = r.st ?? (r.region === "US" ? null : r.region);
  const label = [r.house, r.street, r.city ?? r.postal, state, r.zip].filter(Boolean).join(" ");
  return {
    matched_address: label || r.id,
    latitude: adjusted?.latitude ?? r.lat,
    longitude: adjusted?.longitude ?? r.lng,
    match_level: r.strategy === "unique_grid_suffix" ? "street" : point || range ? "house_number" : r.kind,
    coordinates_level: range || measured ? "interpolated" : (r.pointLevel ?? r.kind),
    evidence: {
      source: range && r.strategy === "county_range" ? (r.provider ?? "County centerline")
        : range && r.id.startsWith("PAIR|") ? (r.provider ?? "NAD") : routeZone ? "FHWA HPMS 2024 and U.S. Census Bureau ZCTA" : measured
        ? (r.id.includes("|NBI2025:") ? "FHWA HPMS 2024 and NBI 2025" : "FHWA HPMS 2024")
        : point
          ? (r.pointSource ?? (r.id.startsWith("LA:") ? "LA County eGIS" : "NAD"))
          : range || r.kind === "street" || r.kind === "intersection"
            ? "ADDRFEAT"
            : "Gazetteer",
      id: r.id,
      provider: r.provider,
      placement: r.placement,
      strategy: r.strategy,
      ...(r.townGeoid && { town_source: "US Census TIGER/Line 2026 COUSUB", town_id: r.townGeoid }),
      ...(r.postalEvidence && {
        postal_source: r.postalEvidence.includes("|ZCTA520:") ? "U.S. Census Bureau ZBP 2023 and TIGER/Line 2026 ZCTA" : r.postalEvidence.startsWith("ZBP23:") ? "U.S. Census Bureau ZBP 2023" : "NAD",
        postal_id: r.postalEvidence,
      }),
      ...(adjusted && { support: adjusted.support }),
    },
    ...(codes
      ? {
          codes: {
            state: state,
            county_geoid: r.geoid,
            place_geoid: r.kind === "place" ? r.id : undefined,
            zip_code: r.zip,
            zcta: r.kind === "zcta" ? r.id : routeZone ? r.id.split("|ZCTA:")[1] : undefined,
          },
        }
      : {}),
  };
}
function siteInterval(r: Row) {
  return r.kind === "range" && r.id.startsWith("PAIR|") && r.id.endsWith("|SITE");
}

export async function forward(
  read: Read,
  address: string,
  codes: boolean,
  limit: number,
  areaAt?: (
    lat: number,
    lng: number,
  ) => Promise<{
    state?: string;
    place?: string;
    codes?: { place_geoid?: string };
  }>,
  coarse = false,
  deferRoadJson = false,
  countyRanges = false,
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
  // Area centroids remain useful for locality and mail-only requests.
  const allowArea = coarse || q.postal || (!q.house && (!q.line || q.line === q.city));
  const areaKeys = [
    ...new Set([q.city, ...q.ways.map((w) => w.city)].filter(Boolean).map((x) => "C:" + x)),
  ];
  const unincorporated = q.st && !q.zip && /^UNINCORPORATED(?: COUNTY)?$/.test(q.city);
  if (unincorporated) areaKeys.push("D:" + q.st);
  if (q.zip) areaKeys.push("Z:" + q.zip);
  // A named street with a postal hint can still identify a road without a number.
  if (!q.postal && !q.house && q.zip && q.line && q.line !== q.city)
    q.ways.push({ road: street(q.line), city: q.city });
  const ways = q.ways.flatMap((w) => [
    { ...w, alternate: false },
    ...(q.zip ? routeNames(w.road).map((road) => ({ ...w, road, alternate: true })) : []),
  ]);
  const literal = new Set(ways.map((w) => w.road));
  for (const way of q.ways) {
    if (!way.city && !q.zip) continue;
    const variants = civicVariants(way.road);
    // Wisconsin uses STH for numbered state trunk highways.
    if (countyRanges && q.st === "WI" && q.zip && /^STH \d+[A-Z]?$/.test(way.road))
      variants.add("SR " + way.road.slice(4));
    for (const variant of variants) {
      if (!literal.has(variant)) ways.push({ ...way, road: variant, alternate: false });
    }
  }
  const keys = ways.flatMap((w) => ["P:" + q.house + " " + w.road, "R:" + w.road]);
  // Keep the decimal before ordinary address normalization removes periods.
  if (coarse && q.st === "PR" && q.city) {
    const barrio = !q.postal && clean(address).match(/\b(?:BO|BARRIO) ([^,]+),/);
    if (barrio) keys.push("B:" + barrio[1].trim() + ":" + q.city);
    // One hectometer is one tenth of a kilometer. Keep whole kilometers when the HM field is empty.
    const km = address.trim().match(
      /^(?:PR[ -]*|(?:(?:STATE|PR)\s+)?(?:ROAD|RD|ROUTE|RTE|CARR(?:ETERA)?)\.?\s+(?:(?:PR|NO\.?)[ -]+)?)(\d+)\s*,?\s*KM\.?\s*(\d+)(?:(?:\.|\s+HM\.?\s*)(\d))?(?!\s+HM\.?\s*[-+.0-9])(?=\s|,|$)/i,
    );
    if (km && q.zip) keys.push("M:PR-" + Number(km[1]) + ":Z" + q.zip + ":" + q.city);
    if (km)
      keys.push(
        "M:PR-" + Number(km[1]) + ":" + (Number(km[2]) * 10 + Number(km[3] ?? 0)) + ":" + q.city,
      );
  }
  const grid = q.house.match(/^([A-Z0-9-]*[A-Z-])([0-9]+)$/);
  const fetchRegion = async (st: string, keys: string[], pending?: PendingRoads) => {
    if (!grid) {
      // A ZIP can select an entire street even when no number fits.
      const band = q.st && !q.zip && /^\d+$/.test(q.house) ? q.house : undefined;
      return read(st, keys, band, pending);
    }
    const prefix = "G:" + st + ":" + grid[1] + ":";
    const [points, ranges] = await Promise.all([
      read(st, keys),
      read(
        "GX",
        keys.filter((k) => k.startsWith("R:")).map((k) => prefix + k.slice(2)),
      ),
    ]);
    return [
      ...points,
      // A supplemental side may fill a missing number only. It cannot
      // displace a point or serve as a representative for a whole street.
      ...ranges.filter((r) => !r.id.startsWith("TIGER") ||
        (covers(r, Number(grid[2])) && !points.some(p => p.kind === "address"))
      ).map((r) => ({
        ...r,
        region: st,
        key: "R:" + r.key.slice(prefix.length),
      })),
    ];
  };
  // Batch state spelling keys with the original lookup. Do not expand road ranges.
  const routeKeys = q.st && q.zip && !q.urb && q.house && q.ways.length === 1
    ? stateRoutePoints(q.ways[0].road, q.st).map((name) => "P:" + q.house + " " + name)
    : [];
  const extra = routeKeys.filter((key) => !keys.includes(key));
  const pending: PendingRoads | undefined = deferRoadJson && q.house && !coarse ? {} : undefined;
  const [areas, local]: [Row[], Row[]] = await Promise.all([
    // Only state inference, ZIP-less verification and area fallback need the catalog.
    !q.st || (!q.zip && areaAt) || allowArea ? read("US", areaKeys) : [],
    q.st ? fetchRegion(q.st, extra.length ? [...extra, ...keys] : keys, pending) : [],
  ]);
  let subdivision: Row | undefined;
  let routeArea: Row | undefined;
  if (coarse && q.st === "PR") {
    const measure = local.find((r) => r.strategy === "route_measure");
    if (measure) return { address, ambiguous: false, results: [result(measure, codes)] };
    routeArea = local.find((r) => r.strategy === "route_zcta");
    subdivision = local.find((r) => r.strategy === "barrio");
  }
  const cities = areas.filter((r) => r.kind === "place" && (!q.st || r.st === q.st));
  const regions = [...new Set(cities.map((r) => r.st!))];
  const postalArea = areas.find((r) => r.kind === "zcta");
  if (!q.st && areaAt && postalArea && keys.length) {
    const state = (await areaAt(postalArea.lat, postalArea.lng)).state;
    if (state && !regions.includes(state)) regions.push(state);
  }
  const candidates: Row[] = q.st
    ? extra.length || subdivision || routeArea
      ? local.filter((r) => r !== subdivision && r !== routeArea && !extra.includes(r.key))
      : local
    : (await Promise.all(regions.map((s) => fetchRegion(s, keys)))).flat();
  const streets: Row[] = [];
  const alternatives: Row[] = [];
  const scored: { r: Row; score: number }[] = [];
  const verify: { r: Row; city: string; score: number }[] = [];
  // Only use a unique postal link after exhausting literal matches.
  let postalHint: Row | undefined;
  const rank = (rows: Row[], penalty?: Map<string, number>, house = q.house) => {
    for (const r of rows) {
      const point = r.kind === "address";
      const key = r.key.slice(point ? 3 + house.length : 2);
      const way = penalty
        ? { alternate: true, city: q.city, road: key }
        : ways.find((w) => r.key === (point ? "P:" + house + " " : "R:") + w.road);
      if (!way) continue;
      const variant = !penalty && !literal.has(key);
      if (variant) r.strategy = "civic_variant";
      const zip = q.zip || postalHint?.zip;
      const byZip = zip && zip === r.zip;
      if (way.alternate && !byZip) continue;
      const town = way.city && r.civicTown === way.city;
      if (town && !byZip) r.strategy = "town_boundary";
      const byCity = town || way.city && [r.city, r.postal].some((x) => x && clean(x) === way.city);
      // A unique town ZIP backed by the numbered side is ranking evidence only.
      const hintedZip = point && byCity && !r.zip && q.zip &&
        r.postalEvidence?.startsWith("ZBP23:" + q.zip + ":");
      if (point && (r.requiresLocality || q.zip || way.city) && !byZip && !byCity) continue;
      if (q.urb && r.urb && clean(r.urb) !== q.urb) continue;
      if (!point) {
        // A city can span several ZIPs with separate numbering on the same street.
        const site = siteInterval(r);
        if (q.zip && !byZip && site) continue;
        // A chord between address points cannot represent the street itself.
        if (byZip && !penalty && !r.id.startsWith("PAIR|"))
          (way.alternate ? alternatives : streets).push(r);
        if (!house) continue;
        if (r.prefix && r.prefix !== grid?.[1]) continue;
        const n = Number(r.prefix ? grid?.[2] : house);

        if (!covers(r, n)) continue;
        if (r.prefix) r.strategy = "grid_range";
        Object.assign(r, interpolate(r, n, "roof"), { house });
        // Both endpoints of a site interval share the same mailing city.
        const siteCity = site && !q.zip && byCity;
        if ((q.zip || way.city) && !byZip && !town && !siteCity) {
          if (!areaAt || !way.city) continue;
          verify.push({ r, city: way.city, score: variant ? 7 : 8 });
          continue;
        }
      }
      if (penalty) r.strategy = house === q.house ? "zip_street_variant" : "primary_number";
      scored.push({
        r,
        score:
          (penalty ? -8 * (1 + (penalty.get(key) ?? 0)) : way.alternate ? 0 : 8) +
          (byZip || hintedZip ? 4 : 0) -
          Number(variant) +
          (byCity ? 2 : 0) +
          (point ? 1 : 0),
      });
    }
  };
  rank(candidates);
  if (pending?.decode) {
    // Only a point can beat the sum of the literal, ZIP and city bonuses.
    const ceiling = 8 + (q.zip ? 4 : 0) + (ways.some((w) => w.city) ? 2 : 0);
    // Only a structure tie can use road evidence above this ceiling.
    const decisive = scored.filter((x) => x.score > ceiling);
    if (!decisive.length || (q.zip && decisive.length > 1 &&
      decisive.every(({ r }) => r.placement?.startsWith("Structure - ")))) {
      const roads = pending.decode();
      rank(roads);
      for (const r of roads) candidates.push(r);
    }
  }
  // A city-only range can score at most eight. Avoid a spatial lookup
  // for every unrelated side if a stronger match already exists.
  if (areaAt && !scored.some((x) => x.score > 8)) {
    // Only one side may survive the boundary check for a generic locality.
    const outside: typeof scored = [];
    for (const { r, city, score } of verify) {
      if (unincorporated && candidates.some((x) => x.kind === "address")) break;
      if (
        !q.zip &&
        q.st &&
        areas.some(
          (x) =>
            x.kind === "subdivision" &&
            x.st === q.st &&
            x.geoid === r.geoid &&
            x.key === "C:" + city,
        )
      ) {
        r.strategy = "county_subdivision";
        scored.push({ r, score });
        continue;
      }
      // A box can exclude a place, never confirm it. Unincorporated
      // queries still need a full lookup even outside every place.
      if (!r.locality && !unincorporated) {
        const boxes = areas.find((x) => x.kind === "place_bounds" && x.key === "C:" + city)?.boxes;
        if (boxes?.length && !boxes.some(([w, s, e, n]) =>
          r.lng >= w && r.lng <= e && r.lat >= s && r.lat <= n
        )) continue;
      }
      const area = r.locality ?? (await areaAt(r.lat, r.lng));
      if (
        unincorporated &&
        area.state === q.st &&
        (!area.place ||
          areas.some(
            (x) => x.kind === "cdp" && x.placeIds?.includes(area.codes?.place_geoid ?? ""),
          ))
      ) {
        r.strategy = "unincorporated_unique_range";
        outside.push({ r, score });
        if (outside.length > 1) break;
        continue;
      }
      if (area.place && clean(area.place) === city) {
        r.city = area.place;
        scored.push({ r, score });
      }
    }
    if (outside.length === 1) scored.push(outside[0]);
  }
  // With no ZIP, accept an omitted street type only for a unique address
  // point with the exact house, street stem and postal or municipal name.
  if (
    !scored.length && q.st && !q.zip && q.city && !unincorporated && q.house && q.ways.length === 1
  ) {
    const road = q.ways[0].road;
    const keys = missingTypes(road).map((type) => "P:" + q.house + " " + road + " " + type);
    if (keys.length) {
      const matches = (await read(q.st, keys)).filter((r: Row) =>
        r.kind === "address" && [r.city, r.postal].some((x) => x && clean(x) === q.city),
      );
      if (matches.length === 1) {
        matches[0].strategy = "unique_city_street_type";
        scored.push({ r: matches[0], score: 1 });
      }
    }
  }
  // A postal city can cross a place boundary. Require a single eligible
  // road side and preserve its source separately from the supporting row.
  if (!scored.length && q.st && !q.zip && q.city && !unincorporated && !allowArea) {
    const links = areas.filter((x) => x.kind === "postal_city" && x.st === q.st && x.key === "C:" + q.city);
    if (links.length) {
      const eligible = verify.filter(({ city, r }) => city === q.city && links.some((x) => x.zip === r.zip));
      if (!verify.length && new Set(links.map((x) => x.zip)).size === 1) postalHint = links[0];
      if (eligible.length && new Set(eligible.map(({ r }) => r.id)).size === 1) {
        const r = eligible[0].r;
        r.strategy = "postal_city_range";
        r.postalEvidence = links.find((x) => x.zip === r.zip)!.id;
        scored.push({ r, score: 1 });
      }
    }
  }
  // Prefer a unique grid suffix on the literal street before trying other street names.
  if (!scored.length && !allowArea && q.st && q.zip && !q.urb && q.ways.length === 1 &&
      /^\d{1,2}$/.test(q.house)) {
    const key = "H:" + q.st + ":" + q.zip + ":" + Number(q.house) + " " + q.ways[0].road;
    const hits = await read("GX", [key]);
    if (hits.length === 1) scored.push({ r: { ...hits[0], strategy: "unique_grid_suffix" }, score: 1 });
  }
  const vocabularyZip = q.zip || postalHint?.zip;
  if (!scored.length && q.st && vocabularyZip && q.house && q.ways.length) {
    const vocabulary = await Promise.all([
      read("LX", ["L:" + vocabularyZip]),
      grid && q.zip ? read("GX", ["L:" + vocabularyZip]) : [],
    ]);
    // Parcel-only vocabulary cannot authorize interpolation or shorter numbers.
    const parcelNames = vocabulary.flat().flatMap((r) => r.parcelNames ?? []);
    if (q.zip && parcelNames.length) {
      const variants = new Map(expand(q.ways[0].road, parcelNames, q.st, true));
      const keys = [...variants.keys()].map((road) => "P:" + q.house + " " + road);
      if (keys.length) rank(await fetchRegion(q.st, keys), variants);
    }
    const lex = { names: vocabulary.flat().flatMap((r) => r.names ?? []) };
    if (!scored.length && lex.names.length) {
      const penalties = new Map(expand(q.ways[0].road, lex.names, q.st, !!postalHint));
      // An inferred ZIP must never authorize a new range interpolation.
      const more = [...penalties.keys()].flatMap((road) => {
        const key = "P:" + q.house + " " + road;
        return postalHint ? [key] : [key, "R:" + road];
      });
      if (more.length) rank(await fetchRegion(q.st, more), penalties);
      // A letter or fractional suffix can designate a unit under a primary
      // number. Never shorten a hyphenated numeric grid address.
      const primary = q.house.match(/^(\d+)(?:-?[A-Z]| \d+\/\d+)$/)?.[1];
      if (!scored.length && q.zip && primary) {
        penalties.set(q.ways[0].road, 0);
        const keys = [...penalties.keys()].flatMap((road) => [
          "P:" + primary + " " + road,
          "R:" + road,
        ]);
        // A relaxed road spelling must not select a different parcel street.
        const axis = /[NW]$/.test(q.house) && vocabulary[0].some((r) => r.directional);
        if (axis) keys.push("D:" + q.house.slice(-1) + ":" + q.zip + ":" + q.ways[0].road);
        const rows = await read(q.st, keys);
        rank(axis ? rows.filter(r => r.kind !== "support") : rows, penalties, primary);
        if (axis) {
          for (const candidate of scored) {
            const { r } = candidate;
            if (r.kind !== "range" || r.bounds?.length) continue;
            const support = rows.find((s) => s.kind === "support" && s.geoid === r.geoid);
            if (support) candidate.r = { ...r, bounds: support.bounds };
          }
        }
        checkAxis(scored, q.house);
      }
    }
  }
  scored.sort((a, b) => b.score - a.score || a.r.id.localeCompare(b.r.id));
  const best = scored.filter((x) => x.score === scored[0].score).map((x) => x.r);
  if (postalHint) {
    if (best.length === 1) {
      best[0].strategy = "postal_city_street_variant";
      best[0].postalEvidence = postalHint.id;
    } else best.length = 0;
  }
  // The mailing name may differ from both local names on the point.
  if (!scored.length && postalHint && q.ways.length === 1 && !q.urb) {
    const key = "P:" + q.house + " " + q.ways[0].road;
    const points = candidates.filter((r) =>
      r.kind === "address" && r.key === key && r.zip === postalHint?.zip,
    );
    if (points.length === 1) {
      points[0].strategy = "postal_city_point";
      points[0].postalEvidence = postalHint.id;
      best.push(points[0]);
    }
  }
  // Preserve the number and direction. Never interpolate a point alias.
  if (
    !best.length && !scored.length && !streets.length && !alternatives.length && !q.urb &&
    q.st && q.house && q.ways.length > 0 && (q.zip || q.city) && !unincorporated
  ) {
    const road = q.ways[0].road;
    const fraction = fractionalStreet(road);
    // A ZIP can verify the complete fractional name even without a city delimiter.
    const names = fraction ? [fraction] : q.ways.length === 1 ? routePointNames(road, q.st) : [];
    const keys = names.map((name) => "P:" + q.house + " " + name);
    if (keys.length) {
      const hits = (await read(q.st, keys)).filter((r: Row) =>
        r.kind === "address" && (q.zip ? r.zip === q.zip :
          [r.city, r.postal].some((x) => x && clean(x) === q.city)),
      );
      if (hits.length === 1) {
        hits[0].strategy = fraction ? "fractional_street_point" : "route_point";
        best.push(hits[0]);
      }
    }
  }
  if (best.length > 1 && best.every((r) => r.kind === "range")) {
    // A neighboring road side can start just beyond a band boundary.
    const neighbors = best.some((r) => r.banded)
      ? await read(q.st!, [...new Set(best.map((r) => r.key))])
      : candidates;
    const support = new Map(best.map((r) => [r, continuity(r, neighbors)]));
    best.sort(
      (a, b) => support.get(b)! - support.get(a)! || Math.abs(a.a - a.b) - Math.abs(b.a - b.b),
    );
  }
  // For the same address prefer a building over a parcel centroid or property access, before locality checks.
  if (best.length > 1 && best[0].zip && best.every((r) =>
    r.kind === "address" && r.region === best[0].region && r.key === best[0].key &&
    r.zip === best[0].zip && r.county === best[0].county &&
    (r.placement === "Property Access" || r.placement === "Parcel - Centroid" ||
      r.placement === "Structure - Rooftop" ||
      r.placement === "Structure - Interior" || r.placement === "Structure - Entrance")
  )) {
    best.sort((a, b) => Number(b.placement?.startsWith("Structure - ")) - Number(a.placement?.startsWith("Structure - ")));
  }
  // A unique literal range can separate distant sites, but cannot distinguish nearby buildings.
  if (best.length > 1 && q.zip && best.every((r) =>
    r.kind === "address" && r.zip === q.zip && r.county === best[0].county &&
    r.key === "P:" + q.house + " " + q.ways[0]?.road && r.placement?.startsWith("Structure - ")
  )) {
    const sides = scored.filter(({ r }) =>
      r.kind === "range" && r.zip === q.zip && r.key === "R:" + q.ways[0].road
    );
    if (sides.length === 1) {
      const { lat, lng } = sides[0].r;
      const local = best.filter((p) => distanceM(lat, lng, p.lat, p.lng) <= 1000);
      if (local.length === 1) best.sort((a, b) => Number(b === local[0]) - Number(a === local[0]));
    }
  }
  // Only spend a polygon lookup on a tie. A postal name can differ
  // from the place name, so keep candidates even if there is no hit.
  if (areaAt && q.city && best.length > 1 && best.length <= 20) {
    const local = new Set<Row>();
    for (const r of best) {
      const place = (r.locality ?? (await areaAt(r.lat, r.lng))).place;
      if (place && clean(place) === q.city) local.add(r);
    }
    best.sort((a, b) => Number(local.has(b)) - Number(local.has(a)));
  }
  // Prefer one literal city-backed building to a ZIP-only range. Keep both visible.
  if (q.st && q.zip && q.city && best.length && best.every((r) => r.kind === "range" && r.zip === q.zip)) {
    const points = scored.filter(({ r }) =>
      r.kind === "address" && r.zip && r.zip !== q.zip && r.placement?.startsWith("Structure - ") &&
      r.key === "P:" + q.house + " " + q.ways[0]?.road &&
      [r.city, r.postal].some((x) => x && clean(x) === q.city),
    );
    if (points.length === 1) best.unshift({ ...points[0].r, strategy: "city_point_zip_conflict" });
  }
  // A single route type in the ZIP can identify a street even without a number.
  if (!best.length && !streets.length && new Set(alternatives.map((r) => r.key)).size === 1)
    streets.push(...alternatives);
  // Use a representative side within the ZIP, preserving its source identifier.
  if (!best.length && streets.length) {
    // A plain numeric range can identify the road only. A known grid
    // prefix is stronger evidence than the rest of the road.
    const sides = grid && streets.some((r) => r.prefix) ? streets.filter((r) => r.prefix) : streets;
    const mids = sides.map((r) => ({
      ...r,
      ...interpolate(r, (r.a + r.b) / 2),
      kind: "street",
      house: undefined,
    }));
    const lat = mids.reduce((a, m) => a + m.lat, 0) / mids.length;
    const lng = mids.reduce((a, m) => a + m.lng, 0) / mids.length;
    const d = (r: Row) => distanceM(lat, lng, r.lat, r.lng);
    // A nearby number selects a street segment without implying an exact match.
    const n = Number(grid?.[2] ?? q.house);
    const gap = (r: Row) =>
      q.house && (!grid || r.prefix) && Number.isSafeInteger(n)
        ? Math.max(0, Math.min(r.a, r.b) - n, n - Math.max(r.a, r.b))
        : 0;
    mids.sort((a, b) => gap(a) - gap(b) || d(a) - d(b) || a.id.localeCompare(b.id));
    // A 500 m radius bounds the distance between any two vertices by 1 km.
    const center = mids[0];
    // A nonmatching number must still be within one segment's span of
    // the closest known interval before we offer a street approximation.
    const nearby =
      !q.house || (Number.isSafeInteger(n) && gap(center) <= Math.abs(center.a - center.b));
    if (
      coarse ||
      (nearby &&
        sides.every((r) =>
          r.line.every(([x, y]) => distanceM(center.lat, center.lng, y, x) <= 500),
        ))
    )
      best.push(center);
  }
  // A statistical area can support a single literal parcel only after
  // exhausting the regular point, range and street matches.
  if (!best.length && !allowArea && !q.urb && q.st && q.city && q.house && q.ways.length === 1) {
    const key = "P:" + q.house + " " + q.ways[0].road;
    const parcels = candidates.filter((r) =>
      r.key === key && r.pointLevel === "parcel" && r.areaCity && clean(r.areaCity) === q.city,
    );
    if (parcels.length === 1) best.push({ ...parcels[0], strategy: "area_city_parcel" });
  }
  // Require a unique point in the supplied city across all compass forms.
  if (!best.length && !scored.length && !q.zip && !allowArea && !q.urb && !unincorporated &&
      q.st && q.city && q.house && q.ways.length === 1) {
    const names = directionNames(q.ways[0].road);
    if (names.length) {
      const rows = await read(q.st, names.map((name) => "P:" + q.house + " " + name));
      const hits = rows.filter((r: Row) => r.kind === "address" &&
        [r.city, r.postal].some((x) => x && clean(x) === q.city));
      if (hits.length === 1) best.push({ ...hits[0], strategy: "unique_city_direction" });
    }
  }
  let movedRows: Row[] | undefined;
  // Check literal points first, then numbered sides already verified for range and parity.
  if (!best.length && !allowArea && !q.urb && q.st && q.city && q.zip && q.house && q.ways.length === 1) {
    const points = candidates.filter((r) =>
      r.kind === "address" && r.key === "P:" + q.house + " " + q.ways[0].road && !r.pointLevel,
    );
    let rows = points.length ? points : verify.map(({ r }) => r).filter((r) =>
      r.key === "R:" + q.ways[0].road && !r.id.startsWith("PAIR|"),
    );
    // Reuse the same evidence for a transposed direction only if no literal side or point
    // competes and a single numbered side survives across the state.
    const moved = prefixDirection(q.ways[0].road);
    if (!rows.length && moved && /^\d+$/.test(q.house) && !candidates.some((r) =>
      r.key === "P:" + q.house + " " + q.ways[0].road || r.key === "R:" + q.ways[0].road
    )) {
      const keys = ["P:" + q.house + " " + moved, "R:" + moved];
      movedRows = await read(q.st, keys);
      const matches = movedRows.filter((r: Row) =>
        r.kind === "address" || (r.kind === "range" && !r.prefix &&
          !r.id.startsWith("PAIR|") && covers(r, Number(q.house))),
      );
      if (matches.length === 1 && matches[0].kind === "range") {
        const r = matches[0];
        rows = [{ ...r, ...interpolate(r, Number(q.house), "roof"), house: q.house }];
      }
    }
    if (rows.length && rows.every((r) => r.zip && r.zip !== q.zip)) {
      const prefix = "N:" + q.st + ":" + q.zip + ":";
      // For interpolation the mailing city must agree on both sides of the shared edge.
      const reverse = (r: Row) => "N:" + q.st + ":" + r.zip + ":" + q.zip;
      const links = await read("US", rows.flatMap((r) =>
        points.length ? [prefix + r.zip] : [prefix + r.zip, reverse(r)],
      ));
      const support = (key: string) => links.find((link) =>
        link.key === key && link.kind === "neighbor" && link.city && clean(link.city) === q.city,
      );
      const supported = rows.filter((r) => support(prefix + r.zip));
      if (supported.length === 1) {
        const r = supported[0];
        const link = support(prefix + r.zip)!;
        const other = points.length ? undefined : support(reverse(r));
        if (points.length || other) best.push({
          ...r,
          strategy: points.length ? "neighbor_zcta_point" :
            r.key === "R:" + moved ? "direction_neighbor_range" : "neighbor_zcta_range",
          postalEvidence: other ? link.id + "|" + other.id : link.id,
        });
      }
    }
  }
  // Move a trailing compass token only for a unique same-ZIP point after all literal matches fail.
  if (!best.length && !allowArea && !q.urb && q.st && q.zip && q.house && q.ways.length === 1) {
    const moved = prefixDirection(q.ways[0].road);
    if (moved) {
      const key = "P:" + q.house + " " + moved;
      const hits = (movedRows ?? await read(q.st, [key])).filter((r: Row) =>
        r.key === key && r.kind === "address" && r.zip === q.zip,
      );
      if (hits.length === 1) best.push({ ...hits[0], strategy: "direction_position_point" });
    }
  }
  // A unique address point can replace a road estimate, never a competing point.
  if (routeKeys.length && (best.length === 0 && !scored.length ||
      best.length === 1 && ["range", "street"].includes(best[0].kind) && best[0].zip === q.zip)) {
    const hits = local.filter((r) => r.kind === "address" && r.zip === q.zip && routeKeys.includes(r.key));
    if (hits.length === 1) best[0] = { ...hits[0], strategy: "state_route_point" };
  }
  // Only one county side across all candidate spellings may cover the number and ZIP.
  if (countyRanges && !best.length && !scored.length && !q.postal && !q.urb &&
      q.st && q.zip && q.ways.length === 1 && /^\d+$/.test(q.house)) {
    const sideKeys = [...new Set(ways.filter((w) => !w.alternate)
      .map((w) => ["C", q.st, q.zip, w.road].join(":")))];
    const n = Number(q.house);
    const sides = (await read("CW", sideKeys)).filter((r) => r.kind === "range" && covers(r, n));
    if (sides.length === 1) {
      const r = sides[0];
      best.push({ ...r, ...interpolate(r, n, "roof"), region: q.st, house: q.house, strategy: "county_range" });
    }
  }
  // Retain an explicit barrio before projecting an area onto an unlocated route.
  if (subdivision && !best.length) best.push(subdivision);
  if (routeArea && !best.length) best.push(routeArea);
  // A shorter interpolation segment limits the distance spanned by a tie.
  if (!q.zip && best.length > 1 && best.every(siteInterval)) {
    const span = ({ line: [[x, y], [u, v]] }: Row) => distanceM(y, x, v, u);
    best.sort((a, b) => span(a) - span(b));
  }
  const fallback = areas.filter((r) => r.kind === "zcta");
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

// Count connected ends where the same road continues the numbering sequence.
export function continuity(r: Row, rows: Row[]) {
  const step = r.parity === "O" || r.parity === "E" ? 2 : 1;
  const ends = (x: Row) =>
    [
      [x.line[0], x.a],
      [x.line.at(-1)!, x.b],
    ] as const;
  return ends(r).filter(([p, n]) =>
    rows.some(
      (x) =>
        x.kind === "range" &&
        x.id !== r.id &&
        x.key === r.key &&
        x.region === r.region &&
        x.prefix === r.prefix &&
        x.parity === r.parity &&
        ends(x).some(([q, m]) => p[0] === q[0] && p[1] === q[1] && Math.abs(n - m) === step),
    ),
  ).length;
}
