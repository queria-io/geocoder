import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
import { search as gridSearch } from "./reverse.generated";
import { search as localitySearch } from "./locality.generated";
import { search as ineSearch } from "./ine.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
const indexes = {
  primary: search,
  reverse: gridSearch,
  ine: ineSearch,
  locality: localitySearch,
};
const pools = new Map<
  keyof typeof indexes,
  WeakMap<Bucket, Map<string, unknown>>
>();
function clientReader(bucket: Bucket, index: keyof typeof indexes) {
  const caches =
    pools.get(index) ?? new WeakMap<Bucket, Map<string, unknown>>();
  pools.set(index, caches);
  const prefix = index === "primary" ? "" : index + "/";
  const memory = caches.get(bucket) ?? new Map();
  caches.set(bucket, memory);
  const start = () =>
    createClient(indexes[index], {
      memory,
      files: async (p) => (await bucket.get(prefix + p))?.arrayBuffer() ?? null,
      range: async (p, offset, length) => {
        const block = await bucket.get(prefix + p, {
          range: { offset, length },
        });
        if (!block) throw Error("Missing SDB block");
        return block.arrayBuffer();
      },
    });
  let client: ReturnType<typeof start> | undefined;
  return async (keys: string[]) =>
    keys.length
      ? (
          await (
            await (client ??= start())
          ).entries.lookup.many([...new Set(keys)])
        ).map(({ k, v }) => ({ k, value: JSON.parse(v) }))
      : [];
}
export type Read = ReturnType<typeof clientReader>;
export function reader(bucket: Bucket, grid = false): Read {
  const primary = clientReader(bucket, grid ? "reverse" : "primary");
  let ine: Read | undefined, locality: Read | undefined;
  return (keys) =>
    keys[0]?.startsWith("i:")
      ? (ine ??= clientReader(bucket, "ine"))(keys)
      : keys[0]?.startsWith("l:")
        ? (locality ??= clientReader(bucket, "locality"))(keys)
        : primary(keys);
}
export function norm(s: string) {
  return s
    .toLowerCase()
    .normalize("NFC")
    .replaceAll("ñ", "nxxn")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
const types: Record<string, string> = {
  c: "calle",
  cl: "calle",
  av: "avenida",
  avda: "avenida",
  pza: "plaza",
  pl: "plaza",
  ctra: "carretera",
};
export function parse(input: string) {
  let q = input
    .trim()
    .replace(/,\s*(?:edificio|bloque|escalera|piso|puerta)\s+[^,]+(?=,)/giu, "")
    .replace(/,?\s*españa$/iu, "")
    .replace(/,\s*\d+[ºª°]\s*\w*\s*,/u, ",");
  if (/\bapartado (?:de )?correos\b/i.test(q)) return;
  const zip = q.match(/\b\d{5}\b/);
  if (!zip && !q.includes(",")) {
    // Separate the last number from a trailing town without rewriting numbered road names.
    q = q.replace(
      /(\s\d+(?:[a-z]|bis|acc[a-z]?)?)\s+(?=\p{L}[^\d]*$)/iu,
      "$1, ",
    );
  }
  // A municipality can contain commas. Prefer the separator following the portal.
  const separator = [...q.matchAll(/\d(?:[a-z]|bis|acc[a-z]?)?\s*,/gi)].at(-1);
  const split = zip
    ? zip.index!
    : separator
      ? separator.index! + separator[0].length - 1
      : q.lastIndexOf(",");
  let head = (split < 0 ? q : q.slice(0, split)).trim().replace(/,\s*$/, "");
  const city = split < 0 ? "" : norm(q.slice(split + (zip ? 5 : 1)));
  if (!zip && !city) return;
  // An explicit locality sits between a numbered street and the postal block.
  const qualified =
    zip && city && /,\s*$/.test(q.slice(0, split))
      ? head.match(
          /^(.+\s\d+(?:[a-z]|bis|acc[a-z]?)?)\s*,\s*(\d*\.?\s*\p{L}.*)$/iu,
        )
      : null;
  const locality = qualified ? norm(qualified[2]) : "";
  if (qualified) head = qualified[1];
  const number = head.match(
    /[\s,]+(?:(km|pk|n[º°.]?)\s*)?(\d+)(?:\s*([a-z]|bis|acc[a-z]?|[a-z]\d+))?$/i,
  );
  const label = norm(number ? head.slice(0, number.index) : head);
  // Some authorities put two road classes in tipo_vial, separated by a comma or slash.
  const compound = head.match(/^\p{L}{2,}\s*[,/]\s*\p{L}+(?=\s)/u);
  const [first, ...rest] = label.split(" ");
  const kind = compound ? norm(compound[0]) : first;
  const bare = rest.join(" ");
  const names = [
    label,
    compound ? label.slice(kind.length).trim() : "",
    bare,
    bare.replace(/^(de la |del |de |la |el )/, ""),
  ].filter(Boolean);
  // A separated N may be part of the official name or a number marker.
  if (number?.[1]?.toLowerCase() === "n" && /\bn\s+\d/i.test(number[0])) {
    names.push(...names.map((name) => name + " n"));
  }
  return {
    zip: zip?.[0],
    locality,
    city,
    kind: types[kind] ?? kind,
    names: [...new Set(names)],
    num: number ? (number[2] + (number[3] ?? "")).toUpperCase() : "",
    pk: /^(km|pk)$/i.test(number?.[1] ?? ""),
  };
}
type Query = NonNullable<ReturnType<typeof parse>>;
type Point = [string, string | null, number, number, string];
type Street = [
  string,
  string,
  string | null,
  string,
  string,
  Point[],
  string?,
  string?,
];
const source = {
  dataset: "queria/es_ign",
  version: "2026-11-11",
  attribution: "Obra derivada de CartoCiudad 2026 CC-BY 4.0 scne.es",
};
export function result(s: Street, p: Point, level: string, codes: boolean) {
  const [city, ine, kind, street, type] = s;
  const [number, zip, y, x, id] = p;
  return {
    matched_address: [
      [kind, street, level === "street" ? null : number]
        .filter(Boolean)
        .join(" "),
      ...(s[6] ? [s[6]] : []),
      city,
    ].join(", "),
    latitude: y / 1e6,
    longitude: x / 1e6,
    match_level: level,
    coordinates_level:
      level === "street"
        ? "street_sample"
        : type === "Portal"
          ? "portal"
          : "kilometre",
    source: { ...source, id_porpk: id } as typeof source & {
      id_porpk: string;
      endpoint_ids?: string[];
    },
    ...(codes
      ? {
          codes: {
            ine_mun: ine,
            cod_postal: zip,
            ...(s[7] ? { id_pob: s[7] } : {}),
          },
        }
      : {}),
  };
}
async function cities(read: Read, q: Query) {
  if (q.city) return [q.city];
  return (await read(["z:" + q.zip]))
    .flatMap((x) => x.value as string[])
    .slice(0, 32);
}
// Limit a spelling repair to one edit in short names and two in longer names.
function similarTown(a: string, b: string) {
  const budget = Math.min(a.length, b.length) >= 8 ? 2 : 1;
  if (Math.abs(a.length - b.length) > budget) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(
        row[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
    prev = row;
  }
  return prev[b.length] <= budget;
}
// Estimate one missing portal between consecutive same-parity neighbours.
// Both endpoints must be within 100 m of the midpoint. Never infer existence.
function sameParity(points: Point[], n: number) {
  const left = n > 2 ? points.filter((p) => p[0] === String(n - 2)) : [];
  const right = points.filter((p) => p[0] === String(n + 2));
  // One observed neighbour is a street sample only. Keep its actual location.
  if (left.length + right.length === 1) {
    const adjacent = left[0] ?? right[0];
    if (adjacent[1] && points.every((p) => p[1] === adjacent[1]))
      return { adjacent };
  }
  if (left.length !== 1 || right.length !== 1) return;
  const a = left[0],
    b = right[0];
  if (!a[1] || a[1] !== b[1] || a[4] === b[4]) return;
  if (distanceM(a[2] / 1e6, a[3] / 1e6, b[2] / 1e6, b[3] / 1e6) > 200) return;
  return { a, b };
}
function neighbours(points: Point[], num: string) {
  if (!/^[1-9]\d*$/.test(num) || !Number.isSafeInteger(Number(num))) return;
  const n = Number(num);
  if (n > Number.MAX_SAFE_INTEGER - 2) return;
  const gap = sameParity(points, n);
  if (gap) return gap;
  // Beyond consecutive numbers, require observed numbers on both sides.
  const zip = points[0][1];
  if (!zip || !points.every((p) => p[1] === zip)) return;
  let delta = Infinity,
    min = Infinity,
    max = 0;
  const candidates: Point[] = [];
  for (const p of points) {
    if (!/^[1-9]\d*$/.test(p[0])) continue;
    const number = Number(p[0]);
    if (!Number.isSafeInteger(number)) continue;
    min = Math.min(min, number);
    max = Math.max(max, number);
    const diff = Math.abs(number - n);
    if (diff < delta) {
      delta = diff;
      candidates.length = 0;
    }
    if (diff === delta) candidates.push(p);
  }
  if (delta > 1 && (n < min || n > max)) return;
  if (candidates.length === 1) return { adjacent: candidates[0] };
  if (candidates.length === 2 && candidates[0][0] !== candidates[1][0]) {
    const [a, b] = candidates;
    if (
      a[4] !== b[4] &&
      distanceM(a[2] / 1e6, a[3] / 1e6, b[2] / 1e6, b[3] / 1e6) <= 200
    )
      return { adjacent: Number(a[0]) < n ? a : b };
  }
}
// INE uses short road classes and local-language labels in the same column.
const sectionTypes: Record<string, string> = {
  ...types,
  kalea: "calle",
  kale: "calle",
  carrer: "calle",
  carre: "calle",
  avinguda: "avenida",
  etorbidea: "avenida",
  avgda: "avenida",
  placa: "plaza",
  urb: "urbanizacion",
  trva: "travesia",
  cmno: "camino",
  psaje: "pasaje pasadizo",
};
const roadClass = (s: string) => sectionTypes[s] ?? s;

// A section assignment is evidence of a range, never of a portal.
async function sectionFallback(read: Read, q: Query, codes: boolean) {
  const none = { results: [], ambiguous: false };
  if (!q.zip || !q.city || q.pk || !/^[1-9]\d{0,3}$/.test(q.num)) return none;
  const n = Number(q.num);
  const rows = await read(q.names.map((name) => "i:" + q.zip + ":" + name));
  const candidates = rows.filter(
    ({ value: r }) =>
      (n % 2 === 1 ? 1 : 2) === r[4] &&
      n >= r[5] &&
      n <= r[6] &&
      norm(r[0]) === q.city &&
      roadClass(norm(r[2] ?? "")) === roadClass(q.kind),
  );
  if (!candidates.length) return none;
  if (candidates.length !== 1) return { ...none, ambiguous: true };
  const [
    city,
    section,
    kind,
    street,
    ,
    ,
    ,
    lat,
    lon,
    radius,
    tram,
    vias,
    line,
  ] = candidates[0].value;
  if ((line?.[3] ?? radius) > 1000) return none;
  const road = line?.[0] === "road";
  const level = road
    ? "street_axis"
    : line
      ? "section_boundary"
      : "census_section";
  const ineCredit =
    "Elaboración propia con datos extraídos del sitio web del INE: www.ine.es (2026-01-01), CC BY 4.0";
  const details = road
    ? {
        road_dataset: "queria/es_juntadeandalucia",
        road_version: "2026-12-30",
        id_vial: line[4],
      }
    : line
      ? { opposite_tram_row: line[4], opposite_cusec: line[5] }
      : {};
  return {
    ambiguous: false,
    results: [
      {
        matched_address: kind + " " + street + ", " + city,
        latitude: (line?.[1] ?? lat) / 1e6,
        longitude: (line?.[2] ?? lon) / 1e6,
        match_level: "street",
        coordinates_level: level,
        municipality_corrected: false,
        ...(line ? { line_radius_m: line[3] } : { section_radius_m: radius }),
        source: {
          dataset: "queria/es_ine",
          version: "2026-01-01",
          attribution: road
            ? ineCredit +
              ". Fuente: CDAU (Entidades Locales-Junta de Andalucía- IGN). CC BY 4.0, 2026-12-30."
            : ineCredit,
          ...details,
          cusec: section,
          tram_row: tram,
          vias_row: vias,
        },
        ...(codes
          ? {
              codes: {
                ine_mun: section.slice(0, 5),
                cod_postal: q.zip,
                cusec: section,
              },
            }
          : {}),
      },
    ],
  };
}
// Use only other named streets in a single settlement and postal area.
// The four source IDs describe the envelope, not a surveyed entrance.
function localityFallback(
  rows: Awaited<ReturnType<Read>>,
  q: Query,
  codes: boolean,
) {
  const none = { results: [], ambiguous: false };
  if (!q.zip || !q.locality || !q.city || !q.num || q.pk) return none;
  if (rows.length !== 1) return { ...none, ambiguous: rows.length > 1 };
  const [city, ine, place, id, streets] = rows[0].value;
  let south = Infinity,
    north = -Infinity,
    west = Infinity,
    east = -Infinity,
    count = 0;
  const ids: string[] = [];
  for (const [name, y0, y1, x0, x1, s, n, w, e, size] of streets) {
    if (q.names.includes(name)) continue;
    count += size;
    if (y0 < south) {
      south = y0;
      ids[0] = s;
    }
    if (y1 > north) {
      north = y1;
      ids[1] = n;
    }
    if (x0 < west) {
      west = x0;
      ids[2] = w;
    }
    if (x1 > east) {
      east = x1;
      ids[3] = e;
    }
  }
  if (count < 2 || new Set(ids).size < 2) return none;
  const span = Math.ceil(
    distanceM(south / 1e6, west / 1e6, north / 1e6, east / 1e6),
  );
  if (span > 1000) return none;
  return {
    ambiguous: false,
    results: [
      {
        matched_address: place + ", " + city,
        latitude: (south + north) / 2e6,
        longitude: (west + east) / 2e6,
        match_level: "locality",
        coordinates_level: "locality_extent",
        municipality_corrected: false,
        locality_span_m: span,
        source: { ...source, extent_ids: ids },
        ...(codes
          ? { codes: { ine_mun: ine, cod_postal: q.zip, id_pob: id } }
          : {}),
      },
    ],
  };
}
function isNumber(point: Point, num: string) {
  return point[0].toUpperCase().replace(/\s+/g, "") === num;
}
export async function forward(
  read: Read,
  input: string,
  codes: boolean,
  limit: number,
  suggest = false,
) {
  const q = parse(input);
  if (!q) return { results: [], ambiguous: false };
  let places = await cities(read, q);
  let names = q.names;
  if (q.locality && (suggest || q.pk)) return { results: [], ambiguous: false };
  if (suggest) {
    const prefixes = names.filter((n) => n.length >= 3);
    names = (
      await read(
        places.flatMap((c) =>
          prefixes.map((n) => "a:" + c + ":" + n.slice(0, 3)),
        ),
      )
    )
      .flatMap((x) => x.value as string[])
      .filter((n) => prefixes.some((p) => n.startsWith(p)))
      .slice(0, 20);
  }
  const lookup = (cs: string[]) =>
    read(cs.flatMap((c) => names.map((n) => "s:" + c + ":" + n)).slice(0, 96));
  let hits: Awaited<ReturnType<Read>>;
  let otherLocality = false;
  if (q.locality) {
    const support = "l:" + q.city + "::@" + q.zip + ":" + q.locality;
    const rows = await read([
      support,
      ...names.map((n) => "l:" + q.city + "::" + n),
    ]);
    const streets = rows.filter((row) => row.k !== support);
    hits = streets.filter(({ value }) => norm(value[6]) === q.locality);
    // Other settlements can warn against an estimate, never supply coordinates.
    const matches = (value: Street) =>
      value[4] === "Portal" &&
      value[5].some((p) => p[1] === q.zip && isNumber(p, q.num));
    otherLocality = streets.some(
      ({ value }) => norm(value[6]) !== q.locality && matches(value),
    );
    if (otherLocality && !hits.length) return { results: [], ambiguous: true };
    if (!hits.length)
      return localityFallback(
        rows.filter((row) => row.k === support),
        q,
        codes,
      );
  } else hits = await lookup(places);
  let repaired = false;
  if (!hits.length && q.city && !q.locality) {
    // These lookups only depend on the original query. Preserve precedence.
    const repair = q.zip && q.num && !suggest;
    const [aliases, towns, section] = await Promise.all([
      read(["m:" + q.city]),
      repair ? cities(read, { ...q, city: "" }) : [],
      repair ? sectionFallback(read, q, codes) : undefined,
    ]);
    hits = await lookup(aliases.flatMap((x) => x.value as string[]));
    if (!hits.length && repair) {
      const close = towns.filter((x) => similarTown(q.city, x));
      if (close.length === 1) {
        hits = await lookup(close);
        repaired = true;
      }
    }
    if (!hits.length && section) return section;
  }
  const ranked: {
    score: number;
    tieId: string;
    item: ReturnType<typeof result>;
  }[] = [];
  for (const { value } of hits) {
    const s = value as Street;
    if ((s[4] !== "Portal") !== q.pk) continue;
    const points = s[5].filter((p) => !q.zip || p[1] === q.zip);
    if (!points.length) continue;
    const exact = q.num ? points.filter((p) => isNumber(p, q.num)) : [];
    if (repaired && !exact.length) continue;
    const score =
      (exact.length ? 4 : 0) +
      (norm(s[2] ?? "") === q.kind ? 2 : 0) +
      (norm(s[3]) === q.names[0] ? 1 : 0);
    const sample = points[Math.floor(points.length / 2)];
    if (!exact.length && !suggest && !q.pk && q.num) {
      const gap = neighbours(points, q.num);
      // Strong evidence on both sides can support a flagged estimate.
      if (otherLocality && !gap?.a) continue;
      if (gap?.adjacent) {
        ranked.push({
          score,
          tieId: sample[4],
          item: result(s, gap.adjacent, "street", codes),
        });
        continue;
      }
      if (gap) {
        const { a, b } = gap;
        const item = result(s, a, "street", codes);
        ranked.push({
          score,
          // Keep the fallback tie order independent of coordinate estimation.
          tieId: sample[4],
          item: {
            ...item,
            latitude: (a[2] + b[2]) / 2e6,
            longitude: (a[3] + b[3]) / 2e6,
            coordinates_level: "interpolation",
            source: { ...item.source, endpoint_ids: [a[4], b[4]] },
          },
        });
        continue;
      }
    }
    for (const p of exact.length ? exact : [sample]) {
      ranked.push({
        score,
        tieId: p[4],
        item: result(
          s,
          p,
          exact.length ? (q.pk ? "kilometre" : "number") : "street",
          codes,
        ),
      });
    }
  }
  ranked.sort((a, b) => b.score - a.score || a.tieId.localeCompare(b.tieId));
  return {
    results: ranked
      .slice(0, limit)
      .map((x) => ({ ...x.item, municipality_corrected: repaired })),
    ambiguous:
      otherLocality ||
      (ranked.length > 1 && ranked[0].score === ranked[1].score),
  };
}
import { distanceM } from "../../../worker/src/nearby";
export async function reverse(
  read: Read,
  lat: number,
  lon: number,
  codes: boolean,
  limit: number,
) {
  const cells = [];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      cells.push(
        "r:" + (Math.floor(lat * 500) + i) + ":" + (Math.floor(lon * 500) + j),
      );
  const found = [];
  for (const { value } of await read(cells)) {
    for (const [city, ine, kind, name, type, p] of value) {
      const distance = distanceM(lat, lon, p[2] / 1e6, p[3] / 1e6);
      if (distance <= 150)
        found.push({
          ...result(
            [city, ine, kind, name, type, [p]],
            p,
            p[0] ? "number" : "street",
            codes,
          ),
          distance,
        });
    }
  }
  found.sort(
    (a, b) =>
      a.distance - b.distance ||
      a.source.id_porpk.localeCompare(b.source.id_porpk),
  );
  return {
    results: found.slice(0, limit),
    ambiguous: found.length > 1 && found[0].distance === found[1].distance,
  };
}
