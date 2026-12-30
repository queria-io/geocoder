import { createClient } from "static-db-builder/client";
import { search, type Database } from "./sdb.generated";
import notices from "../.cache/notices.json";
import forms from "./forms.json";
import { distanceM } from "../../../worker/src/nearby";
import { mapLimit } from "../../../worker/src/limit";

export const regions = "AB BC MB NB NL NS NT NU ON PE QC SK YT".split(" ");
export type Bucket = {
  get(
    key: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
const vocab: Record<string, string> = forms;
export const norm = (s: string) =>
  (
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .match(/[a-z0-9]+/g) ?? []
  )
    .map((t) => (Object.hasOwn(vocab, t) ? vocab[t] : t))
    .join(" ");
export function store(from: Bucket) {
  const clients = new Map<string, Promise<Database>>();
  return async (region: string, keys: string[]) => {
    if (!regions.includes(region) || !keys.length) return [];
    let pending = clients.get(region);
    if (!pending) {
      pending = createClient(
        { ...search, destination: { ...search.destination, path: region } },
        { from },
      );
      clients.set(region, pending);
    }
    return (await (await pending).entries.lookup.many([...new Set(keys)])).map(
      ({ k, v }) => ({ key: k, data: JSON.parse(v) }),
    );
  };
}
export type Lookup = ReturnType<typeof store>;
type XY = [number, number];
type Point = [
  string,
  string,
  string,
  string,
  number,
  number,
  string | null,
  string,
  string,
  string | null,
];
type Side = [number, string, string, string, number, number, XY, XY, XY];
const postal =
  /\b[ABCEGHJKLMNPRSTVXY]\d[ABCEGHJKLMNPRSTVWXYZ]\s?\d[ABCEGHJKLMNPRSTVWXYZ]\d$/i;
export function parse(input: string) {
  let line = input
    .trim()
    .replace(/[, ]+canada$/i, "")
    .trim();
  const code = line.match(postal)?.[0].toUpperCase().replace(/\s/g, "");
  line = line.replace(postal, "").replace(/[, ]+$/, "");
  const region = line.match(/(?:^|[, ]+)([a-z]{2})$/i)?.[1].toUpperCase();
  if (!region || !regions.includes(region)) return;
  line = line
    .slice(0, -2)
    .replace(/[, ]+$/, "")
    .replace(/[, ]+(?:apt|unit|app|suite|bureau|#)\.?\s*[\da-z-]+(?=,|$)/i, "");
  const match = line.match(
    /^(?:(?:unit|apt|suite|app)\.?\s*\w+[, ]+|\d+\s*-\s*)?(\d+[a-z]?)\s+(.+)$/i,
  );
  const number = match?.[1].toUpperCase();
  const text = match?.[2] ?? line;
  const parts = text.split(/\s*,\s*/).filter(Boolean);
  const tokens = norm(text).split(" ");
  const pairs =
    parts.length >= 2
      ? [[norm(parts[0]), norm(parts.slice(1).join(" "))]]
      : parts.length === 1
        ? Array.from({ length: Math.min(5, tokens.length - 1) }, (_, i) => [
            tokens.slice(0, -1 - i).join(" "),
            tokens.slice(-1 - i).join(" "),
          ])
        : [];
  return { region, code, number, pairs: pairs.filter(([s, t]) => s && t) };
}
function site(p: Point, region: string, codes: boolean) {
  const [
    id,
    street,
    city,
    no,
    latitude,
    longitude,
    postal_code,
    csduid,
    provider,
    locality,
  ] = p;
  return {
    matched_address: [no + " " + street, city, region].join(", "),
    city,
    region,
    latitude,
    longitude,
    match_level: "address",
    coordinates_level: "address",
    evidence: {
      dataset:
        region === "YT" ? "GeoYukon.Civic_Address_Point" : "oda.addresses",
      id,
      provider,
      locality,
      ...(region === "YT"
        ? {}
        : {
            notices:
              notices[provider.trim().toLowerCase() as keyof typeof notices],
          }),
    },
    ...(codes ? { codes: { province: region, csduid, postal_code } } : {}),
  };
}
function interpolate(s: Side, n: number, region: string, codes: boolean) {
  const [fid, side, street, city, a, b, start, mid, end] = s;
  if (
    n < Math.min(a, b) ||
    n > Math.max(a, b) ||
    (a % 2 === b % 2 && n % 2 !== a % 2)
  )
    return;
  const f = a === b ? 0.5 : (n - a) / (b - a);
  const mix = (i: number) =>
    f <= 0.5
      ? start[i] + (mid[i] - start[i]) * 2 * f
      : mid[i] + (end[i] - mid[i]) * (2 * f - 1);
  return {
    matched_address: [n + " " + street, city, region].join(", "),
    city,
    region,
    latitude: mix(0),
    longitude: mix(1),
    match_level: "address",
    coordinates_level: "interpolated",
    evidence: { dataset: "nrn.roadseg", fid, side, first: a, last: b },
    ...(codes ? { codes: { province: region } } : {}),
  };
}
// Alternate only the first token of a numbered street, preserving type and direction.
export function ordinal(street: string) {
  const match = street.match(/^(\d+)(st|nd|rd|th)?( .+)$/);
  if (!match) return;
  const n = Number(match[1]);
  const suffix =
    n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  if (match[2] && match[2] !== suffix) return;
  return match[1] + (match[2] ? "" : suffix) + match[3];
}
export async function forward(
  read: Lookup,
  address: string,
  limit = 5,
  codes = false,
  allowOrdinal = true,
) {
  const q = parse(address);
  if (!q?.number) return { address, results: [], ambiguous: false };
  const n = parseInt(q.number, 10);
  const keys = q.pairs.flatMap(([s, t]) => [
    "p|" + t + "|" + s + "|" + Math.floor(n / 100),
    "r|" + t + "|" + s,
  ]);
  let hits = await read(q.region, keys);
  let alias = false;
  if (allowOrdinal && !hits.length) {
    const extra = q.pairs.flatMap(([s, t]) => {
      const v = ordinal(s);
      return v
        ? ["p|" + t + "|" + v + "|" + Math.floor(n / 100), "r|" + t + "|" + v]
        : [];
    });
    if (extra.length) {
      hits = await read(q.region, extra);
      alias = true;
    }
  }
  const candidates = hits
    .flatMap<{
      priority: number;
      result:
        ReturnType<typeof site> | NonNullable<ReturnType<typeof interpolate>>;
    }>(({ key, data }) => {
      if (key[0] === "p") {
        const p = data as Point;
        if (p[3] !== q.number) return [];
        return [
          {
            priority:
              q.code && p[6]?.toUpperCase().replace(/\s/g, "") === q.code
                ? -1
                : 0,
            result: site(p, q.region, codes),
          },
        ];
      }
      if (String(n) !== q.number) return [];
      const road = interpolate(data, n, q.region, codes);
      return road
        ? [{ priority: 1 + Math.abs(data[4] - data[5]), result: road }]
        : [];
    })
    .sort((a, b) => a.priority - b.priority);
  const seen = new Set<string>();
  const unique = candidates.filter(({ result: r }) => {
    const key = [r.latitude, r.longitude, r.matched_address].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    address,
    ambiguous: unique.length > 1 && unique[0].priority === unique[1].priority,
    results: unique
      .slice(0, limit)
      .map((r) => (alias ? { ...r.result, alias: "ordinal" } : r.result)),
  };
}
export async function autocomplete(
  read: Lookup,
  address: string,
  limit: number,
) {
  const q = parse(address);
  if (!q) return [];
  const keys = q.pairs
    .filter(([s]) => s.length >= 3)
    .map(([s, t]) => "a|" + t + "|" + s.slice(0, 3));
  return (await read(q.region, keys))
    .filter(({ key, data }) =>
      q.pairs.some(
        ([s, t]) =>
          key === "a|" + t + "|" + s.slice(0, 3) && data[0].startsWith(s),
      ),
    )
    .slice(0, limit)
    .map(({ data }) => ({
      matched_address: [data[1], data[2], q.region].join(", "),
      match_level: "street",
      coordinates_level: null,
    }));
}
export async function reverse(
  read: Lookup,
  lat: number,
  lng: number,
  active: string[],
  codes: boolean,
) {
  const keys: string[] = [];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      keys.push(
        "g|" + (Math.floor(lat * 400) + i) + "|" + (Math.floor(lng * 400) + j),
      );
  const nearby = await mapLimit(active, 3, async (region) =>
    (await read(region, keys))
      .map(({ data: p }) => ({
        ...site(p, region, codes),
        distance: distanceM(lat, lng, p[4], p[5]),
      }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 1),
  );
  return nearby
    .flat()
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 1);
}
