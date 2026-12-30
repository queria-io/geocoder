import { gridLookup } from "./grid";
import {
  alternatives,
  similarity,
  numberedForms,
  civicVariation,
  localLabels,
  withDirection,
  bilingualForms,
  roadForms,
  joinedName,
} from "./alternatives";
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
// Only completed bytes cross requests. Each revision has a different block path.
// Limit the retained ranges across all provinces, including batch requests.
function pool(bucket: Bucket) {
  const directories = new Map<string, Map<string, unknown>>();
  const ranges = new Map<string, ArrayBuffer>();
  const budget = 4 * 1024 * 1024;
  let size = 0;
  const from: Bucket = {
    async get(path, options) {
      if (!options) return bucket.get(path);
      const { offset, length } = options.range;
      const key = [path, offset, length].join(":");
      const hit = ranges.get(key);
      if (hit) return { arrayBuffer: async () => hit.slice(0) };
      const response = await bucket.get(path, options);
      if (!response) return null;
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== length) throw Error("Short index read");
      if (length <= budget && !ranges.has(key)) {
        ranges.set(key, bytes.slice(0));
        size += length;
        for (const [old, buffer] of ranges) {
          if (size <= budget) break;
          ranges.delete(old);
          size -= buffer.byteLength;
        }
      }
      return { arrayBuffer: async () => bytes };
    },
  };
  return { from, directories };
}
const pools = new WeakMap<Bucket, ReturnType<typeof pool>>();
export function store(bucket: Bucket, register = true) {
  const resources = pools.get(bucket) ?? pool(bucket);
  pools.set(bucket, resources);
  const { from, directories } = resources;
  const clients = new Map<string, Promise<Database>>();
  async function lookup(region: string, keys: string[]) {
    let pending = clients.get(region);
    if (!pending) {
      const memory = directories.get(region) ?? new Map<string, unknown>();
      directories.set(region, memory);
      pending = createClient(
        { ...search, destination: { ...search.destination, path: region } },
        { from, memory },
      );
      clients.set(region, pending);
    }
    return (await (await pending).entries.lookup.many([...new Set(keys)])).map(
      ({ k, v }) => ({ key: k, data: JSON.parse(v) }),
    );
  }
  return async (region: string, keys: string[]) => {
    if (!regions.includes(region) || !keys.length) return [];
    if (
      region === "MB" &&
      keys.every((k) => k.startsWith("d|") || k.startsWith("h|"))
    )
      return lookup("GRID-MB", keys);
    if (
      keys.every(
        (k) =>
          k.startsWith("b|") ||
          k.startsWith("u|") ||
          k.startsWith("s|") ||
          k.startsWith("t|"),
      )
    )
      return lookup("AUX-" + region, keys);
    const extra = register ? keys.filter((key) => !key.startsWith("r|")) : [];
    if (!extra.length) return lookup(region, keys);
    const [base, added] = await Promise.all([
      lookup(region, keys),
      lookup("NAR-" + region, extra),
    ]);
    return base.concat(added);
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
    .replace(
      /[, ]+(?:apt|unit|app|suite|bureau|#)\.?\s*(?=[a-z-]*\d)[\da-z-]+(?=,|$)/i,
      "",
    );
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
  const register = provider === "StatCan NAR 202612";
  return {
    matched_address: [no + " " + street, city, region].join(", "),
    city,
    region,
    latitude,
    longitude,
    match_level: "address",
    coordinates_level: "address",
    evidence: {
      dataset: register
        ? "nar.address"
        : region === "YT"
          ? "GeoYukon.Civic_Address_Point"
          : "oda.addresses",
      id,
      provider,
      locality,
      ...(register
        ? { reference: "building_or_access", edition: "202612" }
        : region === "YT"
          ? {}
          : {
              notices:
                notices[provider.trim().toLowerCase() as keyof typeof notices],
            }),
    },
    ...(codes
      ? {
          codes: {
            province: region,
            csduid,
            postal_code,
            ...(csduid ? { csd_year: register ? 2026 : 2016 } : {}),
          },
        }
      : {}),
  };
}
function interpolate(s: Side, n: number, region: string, codes: boolean) {
  const [fid, side, street, city, a, b, start, mid, end] = s;
  if (n < Math.min(a, b) || n > Math.max(a, b)) return;
  // A range on the other side can identify the segment, never the house.
  const opposite = a % 2 === b % 2 && n % 2 !== a % 2;
  const f = opposite || a === b ? 0.5 : (n - a) / (b - a);
  const mix = (i: number) =>
    f <= 0.5
      ? start[i] + (mid[i] - start[i]) * 2 * f
      : mid[i] + (end[i] - mid[i]) * (2 * f - 1);
  return {
    matched_address: [opposite ? street : n + " " + street, city, region].join(
      ", ",
    ),
    city,
    region,
    latitude: mix(0),
    longitude: mix(1),
    match_level: opposite ? "street" : "address",
    coordinates_level: opposite ? "road_segment" : "interpolated",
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
function bracket(points: Point[], n: number, codes: boolean) {
  const candidates = points.filter(
    (p) => /^\d+$/.test(p[3]) && Number(p[3]) % 2 === n % 2,
  );
  const low = Math.max(
    ...candidates.map((p) => Number(p[3])).filter((v) => v < n),
  );
  const high = Math.min(
    ...candidates.map((p) => Number(p[3])).filter((v) => v > n),
  );
  if (!Number.isFinite(high - low)) return;
  const unique = (value: number) => {
    const group = candidates.filter((p) => Number(p[3]) === value);
    const first = group[0];
    return group.every((p) => p[4] === first[4] && p[5] === first[5])
      ? first
      : undefined;
  };
  const a = unique(low),
    b = unique(high);
  // Stay on one short block and avoid multiple locations at an endpoint.
  if (
    !a ||
    !b ||
    a[7] !== b[7] ||
    a[8] !== b[8] ||
    distanceM(a[4], a[5], b[4], b[5]) > 200
  )
    return;
  const f = (n - low) / (high - low);
  return {
    matched_address: [n + " " + a[1], a[2], "MB"].join(", "),
    city: a[2],
    region: "MB",
    latitude: a[4] + f * (b[4] - a[4]),
    longitude: a[5] + f * (b[5] - a[5]),
    match_level: "address",
    coordinates_level: "interpolated",
    evidence: {
      dataset: site(a, "MB", false).evidence.dataset,
      provider: a[8],
      ids: [a[0], b[0]],
      first: low,
      last: high,
      reference: "address_interval",
    },
    ...(codes ? { codes: { province: "MB" } } : {}),
  };
}

const subdivisionSuffix = / \((North|South|Part)\)$/i;
function municipalLabel(source: string, town: string) {
  return (
    subdivisionSuffix.test(source) &&
    norm(source.replace(subdivisionSuffix, "")) === town
  );
}

function municipalSite(p: Point, codes: boolean) {
  const base: Point = [...p];
  base[2] = base[2].replace(subdivisionSuffix, "");
  const result = site(base, "MB", codes);
  return {
    ...result,
    evidence: { ...result.evidence, subdivision_label: p[2] },
  };
}

export async function forward(
  read: Lookup,
  address: string,
  limit = 5,
  codes = false,
  allowOrdinal = true,
  recovery = 32,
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
  const reasons = new Map<string, string>();
  const usable = ({ key, data }: (typeof hits)[number]) =>
    key.startsWith("p|")
      ? data[3] === q.number
      : String(n) === q.number &&
        interpolate(data, n, q.region, codes)?.match_level === "address";
  const municipalRoads = async () => {
    // Ontario road records often use the legal municipality name.
    if (
      recovery >= 12 &&
      q.region === "ON" &&
      q.pairs.length === 1 &&
      String(n) === q.number
    ) {
      const [street, town] = q.pairs[0];
      const prefixes = ["city", "township", "town", "municipality", "village"];
      if (!prefixes.some((p) => town.startsWith(p + " of "))) {
        const roadKeys = prefixes.map(
          (p) => "r|" + p + " of " + town + "|" + street,
        );
        // With inferred geography, do not interpolate over a kilometre of road.
        const legal = (await read("ON", roadKeys))
          .filter(usable)
          .filter(({ data }) => {
            if (recovery === 12) return true;
            const [, , , , , , a, m, b] = data as Side;
            return distanceM(...a, ...m) + distanceM(...m, ...b) <= 1000;
          });
        if (legal.length) {
          for (const h of legal) reasons.set(h.key, "municipal_prefix");
          return legal;
        }
      }
    }
    return [];
  };
  if (recovery && q.pairs.length === 1 && !hits.some(usable)) {
    const [street, town] = q.pairs[0];
    const choices = alternatives(street, ordinal);
    if (recovery >= 6 && q.region === "MB") {
      const highway = street.match(/^(pr|pth) *(\d+)$/);
      if (highway) {
        const [, type, id] = highway;
        for (const label of type === "pr"
          ? [
              "provincial rd " + id,
              "provincial " + id + " rd",
              id + " rd",
              "pr " + id,
            ]
          : [
              "provincial trunk hwy " + id,
              "provincial trunk " + id + " hwy",
              id + " hwy",
              "pth " + id,
            ]) {
          if (label !== street) choices.set(label, "highway");
        }
      }
      const road = street.match(
        /^(?:rd |mun |mile )?(\d{1,3})(?: rd)? *([new])(?: rd)?$/,
      );
      if (road) {
        const [, id, d] = road;
        for (const label of [
          id + " rd " + d,
          id + d + " rd",
          id + " " + d,
          "mun " + id + d,
          "rd " + id + d,
          "rd " + id + " " + d,
        ]) {
          if (label !== street) choices.set(label, "mile_road");
        }
      }
    }
    const numbered =
      recovery >= 11 && q.region === "MB" ? numberedForms(street, ordinal) : [];
    if (recovery >= 11 && q.region === "MB") {
      for (const label of numbered) {
        if (!choices.has(label)) choices.set(label, "ordinal");
      }
      if (/\bcenter\b/.test(street))
        choices.set(street.replace(/\bcenter\b/, "centre"), "spelling");
    }
    if (recovery >= 2 && street.length >= 3) {
      const expanded = recovery >= 20 && q.region === "MB";
      const roots = (expanded ? numbered : []).filter(
        (s) => !/(?:^| )(?:n|s|e|w|ne|nw|se|sw)$/.test(s),
      );
      if (recovery >= 21 && q.region === "MB") {
        for (const [label, why] of localLabels(street)) choices.set(label, why);
      }
      const prefixes = [street, ...roots].map(
        (label) => "a|" + town + "|" + label.slice(0, 3),
      );
      const near = await read(q.region, [...new Set(prefixes)]);
      for (const { data } of near) {
        if (
          expanded &&
          !/(?:^| )(?:n|s|e|w|ne|nw|se|sw)$/.test(street) &&
          withDirection(roots, data[0])
        )
          choices.set(data[0], "ordinal_direction");
        const why =
          similarity(street, data[0]) ??
          (recovery >= 11 && q.region === "MB"
            ? civicVariation(street, data[0])
            : undefined);
        if (why && !choices.has(data[0])) choices.set(data[0], why);
        if (recovery >= 15 && q.region === "MB" && !why && data[0] !== street) {
          const village = (s: string) =>
            s
              .replace(/ (vill|villge|village)$/, " village")
              .replaceAll(" ", "");
          if (
            [street, data[0]].every((s) => / (vill|villge|village)$/.test(s)) &&
            village(street) === village(data[0])
          )
            choices.set(data[0], "street_type");
        }
      }
    }
    // Skip broad candidate sets rather than selecting an arbitrary sublist.
    if (choices.size && choices.size <= 12) {
      for (const [name, reason] of choices) {
        reasons.set(
          "p|" + town + "|" + name + "|" + Math.floor(n / 100),
          reason,
        );
        reasons.set("r|" + town + "|" + name, reason);
      }
      let more = (await read(q.region, [...reasons.keys()])).filter(usable);
      if (recovery >= 23 && q.region === "MB") {
        // A supplied direction has stronger evidence than an inferred one.
        const explicit = more.filter(
          (h) => reasons.get(h.key) !== "ordinal_direction",
        );
        more = explicit.length
          ? explicit
          : more.filter((h) => h.key.startsWith("p|"));
      }
      if (more.length) {
        if (
          recovery >= 7 &&
          q.region === "MB" &&
          more.every((h) => reasons.get(h.key) === "mile_road")
        ) {
          const grid = await gridLookup(
            read,
            q.number,
            street,
            town,
            norm,
            codes,
          );
          if (grid.length)
            return {
              address,
              ambiguous: grid.length > 1,
              results: grid.slice(0, limit),
            };
        }
        // An exact street and number range in a legal municipality
        // outrank changing the street type or adding a compass direction.
        if (
          recovery >= 32 &&
          q.region === "ON" &&
          more.every((h) =>
            ["street_type", "direction"].includes(reasons.get(h.key) ?? ""),
          )
        ) {
          const legal = await municipalRoads();
          if (legal.length) more = legal;
        }
        hits = more;
      }
    }
  }
  if (recovery >= 3 && !hits.some(usable)) {
    const auxKeys = q.pairs.flatMap(([s, t]) => [
      "b|" + t + "|" + s + "|" + q.number,
      "s|" + t + "|" + s,
    ]);
    const fallback = new Map<string, string>();
    if (recovery >= 6) {
      for (const [key, why] of reasons)
        if (key.startsWith("r|"))
          fallback.set("b" + key.slice(1) + "|" + q.number, why);
    }
    const head = q.pairs[0]?.[0].split(" ")[0] ?? "";
    // A point band may contain only other numbers. Keep these for the
    // nearby-street estimate, but let unresolved queries reach the tail lookup.
    const otherNumbers =
      recovery >= 27 &&
      q.region === "MB" &&
      q.pairs.length === 1 &&
      hits.every((h) => h.key.startsWith("p|"));
    const tail =
      recovery >= 22 &&
      q.region === "MB" &&
      q.pairs.length === 1 &&
      (!hits.length || otherNumbers) &&
      /^[a-z]{5,}$/.test(head);
    if (tail) auxKeys.push("t|" + q.pairs[0][1] + "|" + head.slice(-3));
    const useBlocks =
      recovery >= 29 &&
      q.region === "MB" &&
      q.pairs.length === 1 &&
      /^[a-z]{3}/.test(q.pairs[0][0]);
    if (useBlocks)
      auxKeys.push("u|" + q.pairs[0][1] + "|" + q.pairs[0][0].slice(0, 3));
    const aux = await read(q.region, [...auxKeys, ...fallback.keys()]);
    const exactBlock = aux.some(
      (h) => h.key.startsWith("b|") && !fallback.has(h.key),
    );
    const blockSite = (data: Point, alias?: string) => {
      const result = site(data, q.region, codes);
      return {
        ...result,
        alias,
        coordinates_level: "blockface",
        evidence: { ...result.evidence, reference: "blockface_centroid" },
      };
    };
    const blocks = aux
      .filter(
        (h) => h.key.startsWith("b|") && (!exactBlock || !fallback.has(h.key)),
      )
      .map(({ key, data }) => blockSite(data, fallback.get(key)));
    if (
      (!blocks.length || (recovery >= 7 && !exactBlock)) &&
      recovery >= 5 &&
      q.region === "MB" &&
      q.pairs.length === 1
    ) {
      const [street, town] = q.pairs[0];
      const grid = await gridLookup(
        read,
        q.number,
        street,
        town,
        norm,
        codes,
        recovery >= 6,
        recovery >= 8,
      );
      if (grid.length)
        return {
          address,
          ambiguous: grid.length > 1,
          results: grid.slice(0, limit),
        };
    }
    if (
      recovery >= 9 &&
      q.region === "MB" &&
      q.pairs.length === 1 &&
      !alias &&
      !blocks.length &&
      String(n) === q.number
    ) {
      const estimate = bracket(
        hits.filter((h) => h.key.startsWith("p|")).map((h) => h.data),
        n,
        codes,
      );
      if (estimate) return { address, ambiguous: false, results: [estimate] };
    }
    if (blocks.length)
      return {
        address,
        ambiguous: blocks.length > 1,
        results: blocks.slice(0, limit),
      };
    const legal = await municipalRoads();
    if (legal.length) hits = legal;
    if (
      recovery >= 4 &&
      !hits.some(
        (h) =>
          h.key.startsWith("r|") &&
          String(n) === q.number &&
          interpolate(h.data, n, q.region, codes),
      )
    ) {
      const streets = aux
        .filter((h) => h.key.startsWith("s|"))
        .map(({ data: [fid, street, city, latitude, longitude] }) => ({
          matched_address: [street, city, q.region].join(", "),
          city,
          region: q.region,
          latitude,
          longitude,
          match_level: "street",
          coordinates_level: "street",
          evidence: {
            dataset: "nrn.roadseg",
            fid,
            reference: "short_street_midpoint",
          },
          ...(codes ? { codes: { province: q.region } } : {}),
        }));
      if (streets.length)
        return {
          address,
          ambiguous: streets.length > 1,
          results: streets.slice(0, limit),
        };
    }
    // A neighbouring civic point locates the street only. Never borrow its postal code.
    if (
      recovery >= 14 &&
      q.region === "MB" &&
      !alias &&
      q.pairs.length === 1 &&
      String(n) === q.number &&
      n > 0 &&
      n < 10000 &&
      !hits.some((h) => h.key.startsWith("r|"))
    ) {
      const points: Point[] = hits
        .filter((h) => h.key.startsWith("p|") && /^\d+$/.test(h.data[3]))
        .map((h) => h.data);
      const gap = (p: Point) => Math.abs(Number(p[3]) - n);
      const delta = Math.min(...points.map(gap));
      const closest = points.filter((p) => gap(p) === delta);
      const a = closest[0];
      if (
        a &&
        (recovery < 16 ||
          points.every((p) => distanceM(a[4], a[5], p[4], p[5]) <= 1000)) &&
        (delta <= 4 ||
          (recovery >= 17 &&
            (recovery === 17 || delta <= 10) &&
            points.some((p) => p[3] !== a[3]) &&
            points.every(
              (p) => p[7] === a[7] && distanceM(a[4], a[5], p[4], p[5]) <= 200,
            ))) &&
        closest.every(
          (p) =>
            p[7] === a[7] &&
            p[8] === a[8] &&
            distanceM(a[4], a[5], p[4], p[5]) <= 100,
        )
      ) {
        const mean = (i: 4 | 5) =>
          closest.reduce((sum, p) => sum + p[i], 0) / closest.length;
        return {
          address,
          ambiguous: false,
          results: [
            {
              matched_address: [a[1], a[2], "MB"].join(", "),
              city: a[2],
              region: "MB",
              latitude: mean(4),
              longitude: mean(5),
              match_level: "street",
              coordinates_level: "street",
              evidence: {
                dataset: site(a, "MB", false).evidence.dataset,
                provider: a[8],
                ids: closest.map((p) => p[0]),
                reference: "nearby_civic",
                number_gap: delta,
              },
              ...(codes ? { codes: { province: "MB" } } : {}),
            },
          ],
        };
      }
    }
    if (otherNumbers) hits = [];
    // A single Manitoba municipality can have several qualified census subdivisions.
    if (
      recovery >= 19 &&
      q.region === "MB" &&
      q.pairs.length === 1 &&
      !hits.length
    ) {
      const [street, town] = q.pairs[0];
      const keys = ["n", "s", "part"].map(
        (suffix) =>
          "p|" + town + " " + suffix + "|" + street + "|" + Math.floor(n / 100),
      );
      hits = (await read("MB", keys)).filter(({ data: p }) => {
        return municipalLabel(p[2], town) && p[3] === q.number;
      });
      for (const h of hits) reasons.set(h.key, "census_qualifier");
    }
    if (tail && !hits.length) {
      const [street, town] = q.pairs[0];
      const keys: string[] = [];
      for (const { key, data } of aux) {
        if (!key.startsWith("t|")) continue;
        const label = data[0];
        const why = similarity(street, label) ?? civicVariation(street, label);
        if (
          why !== "spelling" &&
          why !== "transposition" &&
          !(recovery >= 24 && why === "direction")
        )
          continue;
        const k = "p|" + town + "|" + label + "|" + Math.floor(n / 100);
        keys.push(k);
        reasons.set(k, why);
      }
      if (keys.length && keys.length <= 12)
        hits = (await read(q.region, keys)).filter(usable);
    }
    if (
      recovery >= 25 &&
      q.region === "MB" &&
      q.pairs.length === 1 &&
      !hits.length
    ) {
      const [street, town] = q.pairs[0];
      const keys: string[] = [];
      const forms = bilingualForms(street);
      const joined = joinedName(street);
      if (recovery >= 28 && joined) forms.set(joined, "spacing");
      if (recovery >= 26)
        for (const [s, reason] of roadForms(street)) forms.set(s, reason);
      for (const [s, reason] of forms) {
        const k = "p|" + town + "|" + s + "|" + Math.floor(n / 100);
        keys.push(k);
        reasons.set(k, reason);
      }
      if (keys.length) hits = (await read("MB", keys)).filter(usable);
    }
    // Prefix suggestions for blockface-only streets use the same comparison
    // as civic points. Resolve the entire number before returning any result.
    if (useBlocks && !hits.length) {
      const [street, town] = q.pairs[0];
      const labels = new Map<string, string>();
      for (const { key, data } of aux) {
        if (!key.startsWith("u|")) continue;
        const why =
          similarity(street, data[0]) ?? civicVariation(street, data[0]);
        if (!why || (recovery === 29 && why !== "spacing")) continue;
        if (
          recovery >= 31 &&
          why === "spacing" &&
          street.replace(/^([a-z]+) s /, "$1s ") !==
            data[0].replace(/^([a-z]+) s /, "$1s ")
        )
          continue;
        labels.set("b|" + town + "|" + data[0] + "|" + q.number, why);
      }
      if (labels.size && labels.size <= 12) {
        const matches = (await read("MB", [...labels.keys()])).filter(
          (h) => h.data[3] === q.number,
        );
        if (matches.length)
          return {
            address,
            ambiguous: matches.length > 1,
            results: matches
              .slice(0, limit)
              .map(({ data, key }) => blockSite(data, labels.get(key))),
          };
      }
    }
  }
  const candidates = hits
    .flatMap<{
      reason?: string;
      priority: number;
      result:
        ReturnType<typeof site> | NonNullable<ReturnType<typeof interpolate>>;
    }>(({ key, data }) => {
      if (key[0] === "p") {
        const p = data as Point;
        if (p[3] !== q.number) return [];
        return [
          {
            reason: reasons.get(key),
            priority:
              q.code && p[6]?.toUpperCase().replace(/\s/g, "") === q.code
                ? -1
                : 0,
            result:
              reasons.get(key) === "census_qualifier" ||
              (recovery >= 24 &&
                q.region === "MB" &&
                q.pairs.length === 1 &&
                municipalLabel(p[2], q.pairs[0][1]))
                ? municipalSite(p, codes)
                : site(p, q.region, codes),
          },
        ];
      }
      if (String(n) !== q.number) return [];
      const municipal = reasons.get(key) === "municipal_prefix";
      const side: Side = municipal ? ([...data] as Side) : data;
      if (municipal)
        side[3] = side[3].replace(
          /^(?:City|Township|Town|Municipality|Village) of /i,
          "",
        );
      const road = interpolate(side, n, q.region, codes);
      return road
        ? [
            {
              reason: reasons.get(key),
              priority: 1 + Math.abs(data[4] - data[5]),
              result: municipal
                ? {
                    ...road,
                    evidence: { ...road.evidence, municipality_label: data[3] },
                  }
                : road,
            },
          ]
        : [];
    })
    .sort((a, b) => a.priority - b.priority);
  const exact = candidates.filter((c) => c.result.match_level === "address");
  const seen = new Set<string>();
  const unique = (exact.length ? exact : candidates).filter(({ result: r }) => {
    const key = [r.latitude, r.longitude, r.matched_address].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    address,
    ambiguous:
      unique.length > 1 &&
      (unique[0].priority === unique[1].priority ||
        unique[0].reason === "municipal_prefix"),
    results: unique
      .slice(0, limit)
      .map((r) =>
        r.reason || alias
          ? { ...r.result, alias: r.reason ?? "ordinal" }
          : r.result,
      ),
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
  const seen = new Set<string>();
  return (await read(q.region, keys))
    .filter(({ key, data }) =>
      q.pairs.some(
        ([s, t]) =>
          key === "a|" + t + "|" + s.slice(0, 3) && data[0].startsWith(s),
      ),
    )
    .filter(({ data }) => {
      if (seen.has(data[0])) return false;
      seen.add(data[0]);
      return true;
    })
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
