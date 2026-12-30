import { distanceM } from "../../../worker/src/nearby";
import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
type Ring = [number, number][];
type Row = [
  string,
  string,
  string,
  string,
  number,
  string,
  string,
  number,
  number,
  string,
  string,
  string | null,
  rings?: Ring[] | null,
  coverage?: {
    streets: boolean;
    literal: boolean;
    expanded: boolean;
    places: boolean;
    numbered: boolean;
  },
];
const pools = new WeakMap<Bucket, Map<string, unknown>>();
export function reader(bucket: Bucket) {
  const memory = pools.get(bucket) ?? new Map();
  pools.set(bucket, memory);
  const init = () =>
    createClient(search, {
      memory,
      files: async (p) => (await bucket.get(p))?.arrayBuffer() ?? null,
      range: async (p, offset, length) => {
        const block = await bucket.get(p, { range: { offset, length } });
        if (!block) throw Error("Missing SDB block");
        return block.arrayBuffer();
      },
    });
  let db: ReturnType<typeof init> | undefined;
  return async (keys: string[]): Promise<Row[]> =>
    keys.length
      ? (
          await (await (db ??= init())).entries.lookup.many([...new Set(keys)])
        ).map((r) => JSON.parse(r.v))
      : [];
}
type Read = ReturnType<typeof reader>;
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
import { civicRegions } from "./regions.generated";
const sources: Record<string, string[]> = {
  localita: [
    "ISTAT Località",
    "2021",
    "ISTAT, CC BY 4.0, transformed locality point with 2026 municipality codes",
  ],
  verona: [
    "Numerazione civica",
    "2026-04-23",
    "Comune di Verona, CC BY 4.0, extracted access point",
  ],
  iternet: [
    "ITER.NET",
    "4.48",
    "Regione Toscana, CC BY 4.0, transformed access point",
  ],
  ctn: [
    "CTN 1:2000",
    "2017",
    "Regione Siciliana, CC BY 4.0, extracted civic point",
  ],
  palermo: [
    "Indirizzario e stradario, numeri civici georeferenziati",
    "2026-04-14",
    "Comune di Palermo, CC BY 4.0, extracted municipal access, method 3",
  ],
  genova: [
    "Stradario cittadino and ISTAT locality",
    "2026-12-30",
    "Comune di Genova 2025 and ISTAT 2021, CC BY 4.0, locality point",
  ],
  reggio: [
    "SIT_CIVICI",
    "2026-12-30",
    "Comune di Reggio Emilia, CC0 1.0, extracted civic point",
  ],
  padova: [
    "Numeri civici del Comune di Padova",
    "2026-12-30",
    "Comune di Padova, CC BY 4.0, exported civic point by row",
  ],
  rimini: [
    "Civici",
    "2026-12-30",
    "Comune di Rimini, CC BY 4.0, extracted civic point",
  ],
  trento: [
    "Numeri civici (Open data)",
    "2026-12-30",
    "Comune di Trento, CC0 1.0, transformed main entrance by GeoJSON record",
  ],
  messina: [
    "Indirizzario del Comune di Messina",
    "2026-12-30",
    "Comune di Messina, CC BY 4.0, extracted survey point",
  ],
  parma: [
    "Livello cartografico dei numeri civici di Parma",
    "2025-12",
    "Comune di Parma, CC BY 4.0, transformed civic point",
  ],
  istat: [
    "ISTAT Confini",
    "2026-01-01",
    "ISTAT, CC BY 4.0, derived interior point",
  ],
  brescia: [
    "Brescia street names and ISTAT locality",
    "2026-12-30",
    "Comune di Brescia k2xa-yjg3, CC0 1.0, and ISTAT 2021, CC BY 4.0, locality point",
  ],
  lombardy: [
    "Numeri civici, Dati Lombardia",
    "2026-12-30",
    "Lombardy municipalities, CC0 1.0, view ID and one-based CSV record",
  ],
  uvs: [
    "OD_OD_UVS_CIVICI_VG_SDO",
    "2026-12-30",
    "Unione dei Comuni Valle del Savio, CC BY 4.0, transformed civic point",
  ],
  faentina: [
    "ACI Numeri civici",
    "2026-12-30",
    "Unione della Romagna Faentina, CC BY 4.0, transformed civic point",
  ],
  ferrara: [
    "Numeri civici ACI",
    "2026-12-30",
    "Comune di Ferrara, CC BY 4.0, transformed civic point",
  ],
  bologna: [
    "rifter_civici_pt",
    "2026-12-30",
    "Comune di Bologna SIT, CC BY 4.0",
  ],
  ascot: [
    "Numeri Civici ASCOT",
    "2024",
    "Regione Friuli Venezia Giulia, IRDAT, IODL 2.0",
  ],
};
function result(row: Row, codes: boolean) {
  const [
    level,
    code,
    city,
    province,
    region,
    src,
    id,
    longitude,
    latitude,
    street,
    number,
    cap,
  ] = row;
  const [dataset, version, attribution] = sources[src];
  return {
    formatted_address: [street, number, cap, city, province]
      .filter(Boolean)
      .join(" "),
    latitude,
    longitude,
    match_level: level,
    coordinates_level:
      src === "localita" || src === "brescia" || src === "genova"
        ? "locality"
        : level,
    source: { dataset, version, attribution, id },
    ...(codes ? { codes: { municipality: code, province, region, cap } } : {}),
  };
}
function pack(rows: Row[], codes: boolean, limit: number) {
  const unique = [...new Map(rows.map((r) => [r[5] + ":" + r[6], r])).values()];
  return {
    results: unique.slice(0, limit).map((r) => result(r, codes)),
    ambiguous: unique.length > 1,
  };
}
export async function forward(
  read: Read,
  q: string,
  codes: boolean,
  limit: number,
) {
  const empty = pack([], codes, limit);
  if (/\bcasella\s+postale\b/i.test(q)) return empty;
  let cap: string | undefined;
  let compound = "";
  const filtered = q
    .replace(
      /(\d(?:[/\-]?[a-z0-9]+|\/\.)?)\s*,?\s+(?:(?:interno|int|scala|piano)\b\.?\s+[a-z0-9]+\b\s*)+/gi,
      "$1 ",
    )
    .replace(/\b\d{5}\b/g, (digits, offset, input) => {
      // A lone number ending the street component can be a large civic.
      if (
        digits[0] !== "0" &&
        /^[^,\d]*\p{L}\s+$/u.test(input.slice(0, offset)) &&
        /^\s*,/.test(input.slice(offset + digits.length))
      )
        return digits;
      cap ??= digits;
      return " ";
    })
    .replace(
      /\b(p\.zza|v\.le|c\.so)\b/gi,
      (x) =>
        ({ "p.zza": "piazza", "v.le": "viale", "c.so": "corso" })[
          x.toLowerCase()
        ] ?? x,
    )
    // Compact only explicit multipart qualifiers, keeping their boundaries for tie checks.
    .replace(
      /\b(\d+)\s*\/\s*([a-z0-9]+(?:\s*\/\s*[a-z0-9]+)+\/?|\d+\s+[a-z])(?=\s*(?:,|$))/gi,
      (original, base, suffix) => {
        compound = norm(original);
        return base + "~" + norm(suffix).replaceAll(" ", "");
      },
    )
    // Preserve a letter followed by a Latin qualifier as one civic suffix.
    .replace(/(\d\s*[/\-]\s*[a-z])\s+(bis|ter|quater)\b/gi, "$1$2")
    .replace(/(\d)\s*[/\-]\s*([a-z0-9]+)\b/gi, "$1~$2");
  const clean = norm(filtered).replace(/ (italia|italy|it)$/, "");
  if (!clean) return empty;
  // With an explicit trailing municipality, avoid probing every street token.
  const afterComma = norm(
    filtered.slice(filtered.lastIndexOf(",") + 1),
  ).replace(/ (italia|italy|it)$/, "");
  const scoped =
    filtered.includes(",") &&
    afterComma.length > 2 &&
    !/^(italia|italy)$/.test(afterComma) &&
    !/\d/.test(afterComma) &&
    /\d/.test(filtered.slice(0, filtered.lastIndexOf(",")));
  const words = (scoped ? afterComma : clean).split(" ");
  const keys: string[] = [];
  // Index municipality candidates in one request, including an optional province.
  for (const end of [words.length, words.length - 1]) {
    if (end !== words.length && words.at(-1)?.length !== 2) continue;
    for (let i = Math.max(0, end - 10); i < end; i++)
      keys.push("c:" + words.slice(i, end).join(" "));
  }
  const first = q.includes(",") ? norm(q.split(",")[0]) : "";
  if (first && !scoped) keys.push("c:" + first);
  if (cap) keys.push("z:" + cap);
  const cities = await read(keys);
  const candidates = cities
    .flatMap((row) =>
      [row[2], ...row[2].split("/")].map(norm).flatMap((name) => {
        const text = clean.endsWith(" " + row[3].toLowerCase())
          ? clean.slice(0, -3)
          : clean;
        // In a multiword town field, an unqualified two-letter tail can be a province.
        if (scoped && name.length === 2 && text === clean) return [];
        if (text === name || text.endsWith(" " + name))
          return [{ row, name, rest: text.slice(0, -name.length).trim() }];
        if (name === first && text.startsWith(name + " "))
          return [{ row, name, rest: text.slice(name.length).trim() }];
        return [];
      }),
    )
    .sort((a, b) => b.name.length - a.name.length);
  // Only trust a CAP on its own when an observed civic supplies that CAP.
  if (
    !candidates.length &&
    cap &&
    /\d/.test(clean) &&
    /^.*\d[ a-z0-9]{0,3}$/.test(clean)
  ) {
    for (const row of cities)
      if (row[11] === cap) candidates.push({ row, name: "", rest: clean });
  }
  if (!candidates.length) return empty;
  const best = candidates.filter((a) => a.name === candidates[0].name);
  const rest = best[0].rest;
  const separated = rest.match(/^(.+?) (\d+) ([a-z0-9]+)$/);
  const parts =
    (separated &&
      filtered.toLowerCase().includes(separated[2] + "~" + separated[3]) &&
      separated) ||
    rest.match(/^(.+?) (\d+)(?: ?([a-z]+))?$/);
  const street = parts?.[1] ?? rest;
  if (street) {
    const prefix = /^(frazione|localita|borgata|regione) /;
    // Restrict rural fallbacks to a named, unambiguous Piemonte town without street coverage.
    const town = best[0].row;
    const rural =
      parts &&
      town[4] === 1 &&
      best[0].name &&
      town[13]?.places &&
      !town[13].streets &&
      best.every((c) => c.row[1] === town[1]);
    const roadPlace =
      rural && street.startsWith("strada ") ? street.slice(7) : "";
    const ruralType =
      rural &&
      /^(cascina|cascine|cantone|tetto|borgo|case|casale|nucleo) /.test(street);
    // Some registers store Loc. literally. Probe both spellings in one read.
    const expand = street.startsWith("loc ") && /(^|,)\s*loc\.\s+/i.test(q);
    const streets = expand
      ? [street, street.replace(/^loc /, "localita ")]
      : [street];
    const place = streets.at(-1)!.replace(prefix, "");
    // A terminal number can be part of the official locality name.
    const fullPlace =
      parts && expand
        ? rest.slice(4)
        : parts && prefix.test(rest)
          ? rest.replace(prefix, "")
          : "";
    // Require a distinct, explicit district between the access and municipality.
    const district =
      scoped && filtered.indexOf(",") !== filtered.lastIndexOf(",")
        ? norm(filtered.split(",").at(-2) ?? "")
        : "";
    const access =
      district && rest.endsWith(" " + district)
        ? rest.slice(0, -district.length - 1)
        : "";
    const qualified = /\d/.test(access) ? access + ":" + district : "";
    // Ordinals and dates in commemorative names can resemble qualified civics.
    const fullStreet =
      parts && (compound || /[°º]/.test(q))
        ? compound
          ? street + " " + compound
          : rest
        : "";
    const keys = best.flatMap(({ row }) => {
      // Older SDB builds lack municipality hints. Retain their regional probes.
      const scope = row[13];
      const roads = !(scope?.streets ?? civicRegions.has(row[4]))
        ? []
        : expand && scope
          ? streets.filter((_, i) => (i === 0 ? scope.literal : scope.expanded))
          : streets;
      return [
        ...(qualified && roads.length ? ["d:" + row[1] + ":" + qualified] : []),
        ...(fullStreet && roads.length
          ? ["s:" + row[1] + ":" + fullStreet]
          : []),
        ...roads.map((s) => "s:" + row[1] + ":" + s),
        ...(fullPlace && scope?.numbered !== false
          ? ["l:" + row[1] + ":" + fullPlace]
          : []),
        ...(roadPlace ? ["l:" + row[1] + ":" + roadPlace] : []),
        ...(rural && (prefix.test(street) || ruralType)
          ? ["l:" + row[1] + ":" + street]
          : []),
        ...(ruralType
          ? ["l:" + row[1] + ":" + street.slice(street.indexOf(" ") + 1)]
          : []),
        ...(scope?.places !== false && (expand || prefix.test(street) || !parts)
          ? ["l:" + row[1] + ":" + place]
          : []),
        ...(parts
          ? roads.map(
              (s) =>
                "a:" + row[1] + ":" + s + " " + parts[2] + (parts[3] ?? ""),
            )
          : []),
      ];
    });
    const found = await read(keys);
    for (const level of ["address", "street", "locality"]) {
      const hits = found.filter((r) => {
        if (r[0] !== level) return false;
        if (level === "street" && parts)
          return (
            streets.includes(norm(r[9])) ||
            norm(r[9]) === rest ||
            norm(r[9]) === fullStreet
          );
        if (level !== "address" || !parts) return true;
        // A district key already preserves the boundary between number and subnumber.
        if (qualified && norm(r[9] + " " + r[10]) === access) return true;
        if (compound && norm(r[10]) !== compound) return false;
        // A numeric subcivic (12/3) and a separate civic (123) share the compact key.
        return r[10].split("/")[0].match(/^\d+/)?.[0] === parts[2];
      });
      if (level === "street" && parts && best[0].name) {
        const exact = hits.filter((r) => norm(r[9]) === (fullStreet || rest));
        if (exact.length) return pack(exact, codes, limit);
      }
      if (level === "locality" && roadPlace && hits.length === 1) {
        // A road can lead to a settlement without the access being inside it.
        const proxy: Row = [...hits[0]];
        proxy[0] = "municipality";
        return pack([proxy, town], codes, limit);
      }
      if (level === "locality" && roadPlace) continue;
      if (level === "locality" && fullPlace && best[0].name) {
        const exact = hits.filter((r) => norm(r[9]) === fullPlace);
        if (exact.length) return pack(exact, codes, limit);
      }
      if (expand && level !== "locality")
        hits.sort(
          (a, b) =>
            Number(norm(b[9]) === street) - Number(norm(a[9]) === street),
        );
      const postal = cap ? hits.filter((r) => r[11] === cap) : [];
      if (postal.length) return pack(postal, codes, limit);
      if (hits.length && best[0].name) return pack(hits, codes, limit);
    }
  }
  if (!best[0].name) return empty;
  return pack(
    best.map((c) => c.row),
    codes,
    limit,
  );
}

export async function suggest(
  read: Read,
  q: string,
  codes: boolean,
  limit: number,
) {
  if (q.includes(",")) {
    const [street, city] = q.split(",").map(norm);
    if (!city || street.length < 6) return pack([], codes, limit);
    const towns = await read(["c:" + city]);
    const rows = await read(
      towns.map((r) => "t:" + r[1] + ":" + street.slice(0, 6)),
    );
    return pack(
      rows.filter((r) => norm(r[9]).startsWith(street)),
      codes,
      limit,
    );
  }
  const prefix = norm(q);
  if (prefix.length < 3) return pack([], codes, limit);
  const rows = await read(["p:" + prefix.slice(0, 3)]);
  const hits = rows.filter((r) =>
    [r[2], ...r[2].split("/")].some((n) => norm(n).startsWith(prefix)),
  );
  hits.sort((a, b) => a[2].length - b[2].length || a[1].localeCompare(b[1]));
  return pack(hits, codes, limit);
}

// Ray crossing with explicit edge handling. Clipping seams belong to both
// adjacent tiles, but queries inspect only the tile containing the point.
export function covers(rings: Ring[], lon: number, lat: number) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = ring[i - 1];
      const [c, d] = ring[i];
      if (lat < Math.min(b, d) || lat > Math.max(b, d)) continue;
      const cross = (lon - a) * (d - b) - (lat - b) * (c - a);
      if (cross === 0 && lon >= Math.min(a, c) && lon <= Math.max(a, c))
        return true;
      if (b > lat !== d > lat && cross < 0 === d > b) inside = !inside;
    }
  }
  return inside;
}

export async function reverse(
  read: Read,
  lat: number,
  lon: number,
  codes: boolean,
  limit: number,
) {
  if (lat < 35 || lat > 48 || lon < 5 || lon > 19)
    return pack([], codes, limit);
  function keys(prefix: string, scale: number) {
    const x = Math.floor(lon * scale),
      y = Math.floor(lat * scale);
    return [-1, 0, 1].flatMap((dx) =>
      [-1, 0, 1].map((dy) => prefix + ":" + (x + dx) + ":" + (y + dy)),
    );
  }
  const tile = "b:" + Math.floor(lon * 20) + ":" + Math.floor(lat * 20);
  const hits = await read([...keys("r", 1000), tile, ...keys("g", 10)]);
  const containing = new Map<string, Row>();
  for (const row of hits) {
    if (row[12] && covers(row[12], lon, lat)) containing.set(row[1], row);
  }
  const ranked = (rows: Row[]) =>
    rows
      .map((row) => ({ row, distance: distanceM(lat, lon, row[8], row[7]) }))
      .sort(
        (a, b) =>
          a.distance - b.distance ||
          a.row[1].localeCompare(b.row[1]) ||
          a.row[6].localeCompare(b.row[6]),
      );
  // A measured access can lie outside a generalized polygon. Retain the
  // existing address search radius and prefer a real access over any proxy.
  let nearby = ranked(hits.filter((r) => r[0] === "address")).filter(
    (h) => h.distance <= 70,
  );
  if (!nearby.length) {
    nearby = containing.size
      ? ranked([...containing.values()])
      : ranked(hits.filter((r) => !r[12] && r[0] === "municipality")).filter(
          (h) => h.distance <= 7000,
        );
  }
  return {
    ambiguous: nearby.length > 1,
    results: nearby.slice(0, limit).map(({ row, distance }) => ({
      ...result(row, codes),
      distance_m: Math.round(distance),
    })),
  };
}
