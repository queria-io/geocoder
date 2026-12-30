import { distanceM } from "../../../worker/src/nearby";
import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
const directories = new WeakMap<Bucket, Map<string, unknown>>();
const caches = new WeakMap<Bucket, Map<string, unknown>>();
const localityCache = new WeakMap<Bucket, Map<string, unknown>>();
// Only completed postal directories are shared across requests. Keep
// in-flight reads local to one reader (e.g. one batch) in workerd.
type PostalRow = { key: string; value: string[] };
const cityCodes = new WeakMap<
  Bucket,
  Map<string, { key: string; value: string }[]>
>();
const postalRows = new WeakMap<Bucket, Map<string, PostalRow[]>>();
// Postal and street rows use the same immutable BAN snapshot. Only
// skip a probe for a complete, already decoded postal directory.
const roadNames = new WeakMap<PostalRow[], Set<string>>();
function possibleStreet(bucket: Bucket, key: string) {
  if (!key.startsWith("s/") || key[7] !== "/") return true;
  const rows = postalRows.get(bucket)?.get("p/" + key.slice(2, 7));
  if (!rows) return true;
  let names = roadNames.get(rows);
  if (!names) {
    names = new Set(
      rows.map((r) => labelCache.get(r.value)?.normalized ?? norm(r.value[0])),
    );
    roadNames.set(rows, names);
  }
  return names.has(key.slice(8));
}
export function reader(bucket: Bucket, prefix: "" | "aux/" | "places/" = "") {
  const pool =
    prefix === "places/" ? localityCache : prefix ? directories : caches;
  const memory = pool.get(bucket) ?? new Map();
  pool.set(bucket, memory);
  const init = () =>
    createClient(search, {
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
  let client: ReturnType<typeof init> | undefined;
  const load = async (keys: string[]) =>
    keys.length
      ? (
          await (
            await (client ??= init())
          ).entries.lookup.many([...new Set(keys)])
        ).map(({ k, v }) => ({ key: k, value: JSON.parse(v) }))
      : [];
  if (!prefix) {
    const towns =
      cityCodes.get(bucket) ??
      new Map<string, { key: string; value: string }[]>();
    cityCodes.set(bucket, towns);
    return async (keys: string[]) => {
      if (keys.length !== 1 || !keys[0].startsWith("c/"))
        return load(keys.filter((k) => possibleStreet(bucket, k)));
      const key = keys[0];
      const saved = towns.get(key);
      if (saved) return saved;
      const rows = await load(keys);
      if (rows.length && rows.length <= 32) {
        towns.set(key, rows);
        if (towns.size > 128) towns.delete(towns.keys().next().value!);
      }
      return rows;
    };
  }
  if (prefix !== "aux/") return load;
  const cache = postalRows.get(bucket) ?? new Map<string, PostalRow[]>();
  postalRows.set(bucket, cache);
  const pending = new Map<string, Promise<PostalRow[]>>();
  return async (keys: string[]) => {
    if (!keys.length || !keys.every((k) => /^p\/\d{5}$/.test(k)))
      return load(keys);
    const unique = [...new Set(keys)];
    const missing = unique.filter((k) => !cache.has(k));
    const found = ([] as PostalRow[]).concat(
      ...unique.map((k) => cache.get(k) ?? []),
    );
    if (!missing.length) return found;
    const id = missing.join(",");
    let active = pending.get(id);
    if (!active) {
      active = load(missing)
        .then((rows) => {
          const groups = new Map<string, PostalRow[]>();
          for (const row of rows) {
            if (!groups.has(row.key)) groups.set(row.key, []);
            groups.get(row.key)!.push(row);
          }
          for (const [k, items] of groups) {
            if (items.length > 4096) continue;
            cache.set(k, items);
            let size = 0;
            for (const v of cache.values()) size += v.length;
            while (size > 4096 || cache.size > 32) {
              const first = cache.keys().next().value!;
              size -= cache.get(first)!.length;
              cache.delete(first);
            }
          }
          return rows;
        })
        .finally(() => pending.delete(id));
      pending.set(id, active);
    }
    return found.concat(await active);
  };
}
export type Read = ReturnType<typeof reader>;
export function norm(s: string) {
  if (/^[a-z0-9]+(?: [a-z0-9]+)*$/.test(s)) return s;
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
type Street = {
  town: string;
  old: string | null;
  delivery: string | null;
  z: string;
  c: string;
  dep: string;
  stamp: string;
  street: string;
  pts: string[][];
};
function numbers(s: Street, n: string) {
  if (!n) return [];
  const suffix = (x: string) =>
    x.replace(/ b$/, " bis").replace(/ t$/, " ter").replace(/ q$/, " quater");
  const target = suffix(n);
  const exact = s.pts.filter(
    (p) => p[0] === n || (p[0].includes(" ") && suffix(norm(p[0])) === target),
  );
  if (exact.length) return exact;
  if (!n.includes(" ")) return [];
  const base = n.split(" ")[0];
  return s.pts.filter((p) => p[0] === base);
}
// Only bracket a missing number between two distinct, nearby observations.
// Keep the street match and expose the estimate separately from a BAN point.
function bracket(s: Street, requested?: string) {
  const n = Number(requested?.split(" ")[0]);
  if (!(n > 0 && n < 5000)) return;
  let lower = 0,
    upper = 5000;
  let a: string[] | undefined, b: string[] | undefined;
  for (const p of s.pts) {
    const m = Number(p[0]);
    if (!(m > 0 && m < 5000) || m % 2 !== n % 2) continue;
    if (m < n && m >= lower) {
      a = lower === m ? undefined : p;
      lower = m;
    }
    if (m > n && m <= upper) {
      b = upper === m ? undefined : p;
      upper = m;
    }
  }
  if (
    !a ||
    !b ||
    upper - lower > 40 ||
    distanceM(+a[1], +a[2], +b[1], +b[2]) > 250
  )
    return;
  const fraction = (n - lower) / (upper - lower);
  return {
    lat: +a[1] + fraction * (+b[1] - +a[1]),
    lon: +a[2] + fraction * (+b[2] - +a[2]),
    rows: [+a[4], +b[4]],
  };
}
// A tight group of suffixed points can locate a missing base number.
// Keep street precision: no specific entrance has been matched.
function suffixGroup(s: Street, requested?: string) {
  if (!requested || !/^[1-9]\d{0,3}$/.test(requested) || +requested >= 5000)
    return;
  const prefix = requested + " ";
  const group = s.pts.filter((p) => p[0].startsWith(prefix));
  if (!group.length) return;
  const mean = (i: number) =>
    group.reduce((sum, p) => sum + Number(p[i]), 0) / group.length;
  const lat = mean(1),
    lon = mean(2);
  if (group.some((p) => distanceM(lat, lon, +p[1], +p[2]) > 50)) return;
  return { lat, lon, rows: group.map((p) => +p[4]) };
}
// When same-side interpolation is unavailable, two tightly clustered
// neighbours can still locate a short stretch of road. Retain street precision.
function adjacent(s: Street, requested?: string) {
  if (!requested || !/^[1-9]\d{0,3}$/.test(requested) || +requested >= 5000)
    return;
  const n = +requested;
  const nearby = s.pts.filter((p) => {
    const m = Number(p[0]);
    return m > 0 && m < 5000 && Math.abs(m - n) <= 4;
  });
  if (nearby.length < 2 || nearby.length > 8) return;
  const numbers = new Set(nearby.map((p) => +p[0]));
  if (numbers.size !== nearby.length || numbers.has(n)) return;
  if (!nearby.some((p) => Math.abs(+p[0] - n) <= 2)) return;
  const mean = (i: number) =>
    nearby.reduce((sum, p) => sum + +p[i], 0) / nearby.length;
  const lat = mean(1),
    lon = mean(2);
  if (nearby.some((p) => distanceM(lat, lon, +p[1], +p[2]) > 60)) return;
  return { lat, lon, rows: nearby.map((p) => +p[4]) };
}
// High fiscal numbers need not follow house order. Estimate a nearby
// concentration of BAN points, keeping the original street precision.
function fiscalCenter(s: Street, center: { lat: number; lon: number }) {
  // Bound the pairwise kernel to at most 4096 weights.
  if (s.pts.length < 3 || s.pts.length > 64) return center;
  const scale = 111195;
  const east = scale * Math.cos((center.lat * Math.PI) / 180);
  const points = s.pts.map((p) => ({
    x: (+p[2] - center.lon) * east,
    y: (+p[1] - center.lat) * scale,
  }));
  type Point = (typeof points)[number];
  const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const weight = (a: Point, b: Point) => 1 / (1 + squared(a, b) / 10000);
  const origin = { x: 0, y: 0 };
  let best = 0,
    peak = origin;
  for (const p of points) {
    let sum = 0;
    for (const other of points) sum += weight(p, other);
    if (sum > best) {
      best = sum;
      peak = p;
    }
  }
  let x = 0,
    y = 0;
  for (const p of points) {
    const w = weight(peak, p);
    x += w * p.x;
    y += w * p.y;
  }
  const shift = { x: x / best, y: y / best };
  if (squared(shift, origin) >= 150 ** 2) return center;
  // A shift must cover more points within 100 m and lose none in
  // aggregate at 250 m.
  let near = 0,
    wide = 0;
  for (const p of points) {
    const before = squared(p, origin),
      after = squared(p, shift);
    near += Number(after <= 100 ** 2) - Number(before <= 100 ** 2);
    wide += Number(after <= 250 ** 2) - Number(before <= 250 ** 2);
  }
  return near > 0 && wide >= 0
    ? { lat: center.lat + shift.y / scale, lon: center.lon + shift.x / east }
    : center;
}
export function result(
  s: Street,
  p: string[] | undefined,
  codes: boolean,
  requested?: string,
) {
  const group = p ? undefined : suffixGroup(s, requested);
  const estimate = p || group ? undefined : bracket(s, requested);
  const segment = p || group || estimate ? undefined : adjacent(s, requested);
  const level = p ? "address" : "street";
  // Pull the street mean halfway toward the coordinate medians.
  // If the centers disagree by over 250 m, retain the original estimate.
  function streetCenter() {
    const axis = (i: number) => s.pts.map((t) => Number(t[i]));
    const mean = (xs: number[]) =>
      xs.reduce((sum, x) => sum + x, 0) / xs.length;
    const median = (xs: number[]) => {
      xs.sort((a, b) => a - b);
      const mid = xs.length >> 1;
      return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
    };
    const ys = axis(1),
      xs = axis(2);
    const lat = mean(ys),
      lon = mean(xs);
    if (xs.length < 3) return { lat, lon };
    const a = median(ys),
      b = median(xs);
    const center =
      distanceM(lat, lon, a, b) > 250
        ? { lat, lon }
        : { lat: (lat + a) / 2, lon: (lon + b) / 2 };
    return Number(requested?.split(" ")[0]) >= 5000
      ? fiscalCenter(s, center)
      : center;
  }
  const position = p
    ? { lat: +p[1], lon: +p[2] }
    : (group ?? estimate ?? segment ?? streetCenter());
  return {
    ...(requested && p && requested.includes(" ") && !norm(p[0]).includes(" ")
      ? { unmatched_suffix: requested.split(" ")[1] }
      : {}),
    formatted_address: [p?.[0], s.street, s.z, s.town]
      .filter(Boolean)
      .join(" "),
    latitude: position.lat,
    longitude: position.lon,
    match_level: level,
    coordinates_level: estimate ? "interpolation" : level,
    source: {
      dataset: "Base Adresse Nationale",
      version: s.stamp,
      attribution: "Communes, IGN, Base Adresse Nationale, " + s.stamp,
      department: s.dep,
      id: p?.[3],
      ...(segment ? { adjacent_rows: segment.rows } : {}),
      ...(group ? { suffix_rows: group.rows } : {}),
      ...(estimate ? { interpolation_rows: estimate.rows } : {}),
      row: p ? +p[4] : undefined,
      position_type: p?.[5],
      way: p ? undefined : s.street,
      commune: p ? undefined : s.c,
    },
    ...(codes ? { codes: { commune: s.c, postal_code: s.z } } : {}),
  };
}
export function parse(input: string) {
  const q = norm(
    input.replace(/^(?:appt|appartement|batiment|etage)\s+[\w-]+[,\n]\s*/i, ""),
  ).replace(/(?<!\bde|\ben) france$/, "");
  if (/\b(bp|cedex|boite postale)\b/.test(q)) return null;
  const m = q.match(/^(\d{1,4})(?: ?(bis|ter|quater|[a-z]))? (.+)$/);
  const rest = m?.[3] ?? q;
  const zip = rest.match(/(?:^| )(\d{5})(?: |$)/);
  return {
    number: norm([m?.[1], m?.[2]].filter(Boolean).join(" ")),
    way: zip ? rest.slice(0, zip.index).trim() : rest,
    zip: zip?.[1],
    city: zip ? rest.slice(zip.index! + zip[0].length) : "",
  };
}
const types: Record<string, string> = {
  av: "avenue",
  ave: "avenue",
  bd: "boulevard",
  bld: "boulevard",
  rte: "route",
  r: "rue",
  che: "chemin",
  ch: "chemin",
  imp: "impasse",
  pl: "place",
  all: "allee",
  lot: "lotissement",
  res: "residence",
  sq: "square",
  fg: "faubourg",
  qu: "quai",
  crs: "cours",
  pas: "passage",
  pro: "promenade",
  rpt: "rond point",
  ham: "hameau",
  ld: "lieu dit",
  vla: "villa",
  sen: "sentier",
  mte: "montee",
  tsse: "terrasse",
  esp: "esplanade",
  rle: "ruelle",
  car: "carrefour",
  tra: "traverse",
  vc: "voie communale",
  gal: "general",
  qua: "quartier",
};
export function expand(way: string) {
  return way
    .replace(/^\w+(?= )/, (t) => (Object.hasOwn(types, t) ? types[t] : t))
    .replace(/\bst\b/g, "saint")
    .replace(/\bste\b/g, "sainte");
}
export async function forward(
  read: Read,
  input: string,
  codes: boolean,
  limit: number,
  directory?: Read,
  places?: Read,
) {
  const empty = { results: [], ambiguous: false };
  const q = parse(input);
  if (!q || !q.way) return empty;
  const plans = [];
  if (q.zip) plans.push(q);
  else {
    const words = q.way.split(" ");
    const cities = words
      .slice(1)
      .slice(-8)
      .map((_, i, a) => words.slice(i - a.length).join(" "));
    const areas = await read(cities.map((c) => "c/" + c));
    for (const { key, value } of areas) {
      const city = key.slice(2);
      plans.push({
        ...q,
        zip: value,
        city,
        way: q.way.slice(0, -city.length).trim(),
      });
    }
  }
  const keys = new Map(
    plans
      .slice(0, 32)
      .flatMap((p) =>
        [p.way, expand(p.way)].map(
          (way) => ["s/" + p.zip + "/" + way, p.city] as const,
        ),
      ),
  );
  const aliasKey = "t/" + q.zip + "/" + q.way;
  // Overseas subdivision labels often end in a named district.
  // Read only complete suffix tokens, alongside the fiscal alias.
  const districtKeys: string[] = [];
  if (
    /^97[1-4]/.test(q.zip ?? "") &&
    q.city &&
    /^(?:lot|lotissement|res|residence) /.test(q.way)
  ) {
    const words = q.way.split(" ");
    for (let n = Math.min(4, words.length - 2); n >= 1; n--) {
      const suffix = words.slice(-n).join(" ");
      if (suffix.length >= 5) districtKeys.push("l/" + q.zip + "/" + suffix);
    }
  }
  const localityKey = "l/" + q.zip + "/" + q.way;
  const localityKeys = [localityKey, "m/" + q.zip];
  // Keep the original label first. Only expand a named housing complex
  // when we can verify its municipality, in the same lookup.
  const complex = q.city && /^(?:lot|res) /.test(q.way);
  if (complex) localityKeys.push("l/" + q.zip + "/" + expand(q.way));
  const prefetch = Number(q.number?.split(" ")[0]) >= 5000 && !!q.city;

  // High fiscal numbers without a street type often identify a locality.
  // Overlap the fallback reads with the street lookup for this case alone.
  const fallback = (cityKey: string) =>
    Promise.allSettled([
      places && q.city
        ? places([aliasKey, ...districtKeys, ...(prefetch ? localityKeys : [])])
        : [],
      directory ? directory(["p/" + q.zip]) : [],
      cityKey ? read([cityKey]) : [],
    ]);
  const early =
    directory &&
    q.zip &&
    prefetch &&
    !streetTypes.has(expand(q.way).split(" ")[0])
      ? fallback("c/" + q.city)
      : undefined;
  const matchedTowns = new Map<string, string>();
  const candidates: {
    rank: number;
    item: ReturnType<typeof result> & { corrected_postcode?: boolean };
  }[] = [];
  for (const { key, value } of await read([...keys.keys()])) {
    const s: Street = value;
    const city = keys.get(key);
    const ok =
      !city || [s.town, s.delivery, s.old].some((t) => t && norm(t) === city);
    if (
      !ok &&
      ![s.town, s.delivery, s.old].some((t) => t && sameCity(t, city!))
    )
      continue;
    if (city && sameCity(s.town, city)) matchedTowns.set(s.c, s.town);
    const points = numbers(s, q.number);
    for (const point of points.length ? points : [undefined]) {
      candidates.push({
        rank:
          Number(ok) * 4 +
          Number(!!point) * 2 +
          Number(!!point && norm(point[0]) === q.number),
        item: result(s, point, codes, q.number),
      });
    }
  }
  if (early && candidates.length) {
    await early;
    return ranked(candidates, limit);
  }
  // Without a postcode, a unique town/postcode plan can still support
  // a directory retry. Never fill a missing postcode with a town centroid.
  if (
    !q.zip &&
    directory &&
    q.number &&
    !candidates.length &&
    plans.length === 1
  ) {
    const plan = plans[0];
    const rows = await directory(["p/" + plan.zip]);
    const recovered = await retry(read, rows, plan, codes, 1);
    const hit = recovered.results[0];
    if (
      !recovered.ambiguous &&
      hit?.match_level === "address" &&
      !hit.unmatched_suffix
    )
      return { results: [hit], ambiguous: false };
  }
  // All fallbacks in a request share the same postal directory.
  if (
    !directory ||
    !q.zip ||
    candidates.some((c) => c.item.match_level === "address")
  )
    return ranked(candidates, limit);
  const cityKey = !candidates.length && q.number && q.city ? "c/" + q.city : "";
  const [alias, postal, postcodes] = await (early ??
    (candidates.length ? Promise.allSettled([[], [], []]) : fallback(cityKey)));
  if (alias.status === "rejected") throw alias.reason;
  const direct =
    prefetch || districtKeys.length
      ? alias.value.filter((r) => r.key === aliasKey)
      : alias.value;
  if (direct.length === 1 && direct[0].key === aliasKey) {
    const { c, way, id, stamp, row_number } = direct[0].value;
    const hits = [];
    for (const { value: s } of await read(["s/" + q.zip + "/" + way])) {
      if (s.c !== c || !sameCity(s.town, q.city)) continue;
      const pts = numbers(s, q.number);
      for (const point of pts.length ? pts : [undefined])
        hits.push({
          ...result(s, point, codes, q.number),
          alias_source: {
            dataset: "DGFiP TOPO",
            version: stamp,
            commune: c,
            road: id,
            row_number,
          },
        });
    }
    if (hits.length)
      return { results: hits.slice(0, limit), ambiguous: hits.length > 1 };
  }
  // A matching street already identifies the municipality. Limit any
  // alternate postal-code search to that municipality.
  if (
    candidates.length &&
    (!q.number || !q.city || Number(q.number.split(" ")[0]) >= 5000)
  )
    return ranked(candidates, limit);

  if (postal.status === "rejected") throw postal.reason;
  const rows = postal.value;
  const names = new Map<string, string>();
  const byCode = matchedTowns;
  for (const {
    value: [, code, town],
  } of rows)
    byCode.set(code, town);
  if (q.city)
    for (const [code, town] of byCode)
      if (sameCity(town, q.city)) names.set(code, norm(town));
  let otherZips: string[] = [];
  let retryCap = 3;
  let extraRows: Awaited<ReturnType<Read>> | undefined;
  if (q.number) {
    if (names.size === 1) {
      const key = "c/" + [...names.values()][0];
      if (key === cityKey && postcodes.status === "rejected")
        throw postcodes.reason;
      const alts =
        key === cityKey && postcodes.status === "fulfilled"
          ? postcodes.value
          : await read([key]);
      // The town-name index also contains namesakes on the mainland.
      // Filter them before applying the alternate-code limits.
      const prefix = /^97[1-4]/.test(q.zip) ? q.zip.slice(0, 3) : "";
      const eligible = alts
        .filter(
          (a) => a.value !== q.zip && (!prefix || a.value.startsWith(prefix)),
        )
        .map((a) => a.value);
      otherZips = eligible.slice(0, 8);
      // The department prefix already bounds these overseas candidates.
      // Never infer uniqueness from a truncated list.
      if (prefix && eligible.length <= 8) retryCap = 8;
      const keys = otherZips.flatMap((zip) =>
        [q.way, expand(q.way)].map((w) => "s/" + zip + "/" + w),
      );
      // The postal directory enumerates the same BAN roads as the
      // street index. Avoid opening a compressed block for each miss.
      let probes = keys;
      if (
        retryCap === 8 &&
        otherZips.length > 3 &&
        !candidates.length &&
        Number(q.number.split(" ")[0]) < 5000
      ) {
        extraRows = await directory(otherZips.map((z) => "p/" + z));
        const requested = new Set([q.way, expand(q.way)]);
        const present = new Set<string>();
        for (const { key, value } of extraRows) {
          if (!names.has(value[1])) continue;
          const label = labelCache.get(value)?.normalized ?? norm(value[0]);
          if (requested.has(label))
            present.add("s/" + key.slice(2) + "/" + label);
        }
        probes = keys.filter((k) => present.has(k));
      }
      for (const { value: s } of await read(probes)) {
        if (!names.has(s.c)) continue;
        for (const p of numbers(s, q.number))
          candidates.push({
            rank: 5,
            item: {
              ...result(s, p, codes, q.number),
              corrected_postcode: true,
            },
          });
      }
    }
  }
  if (!candidates.length) {
    // Resolve recent same-code renames only when the current town is absent.
    const unknownTown = q.city && !names.size;
    let records =
      places && unknownTown
        ? await places([
            ...localityKeys,
            "h/" + q.zip + "/" + q.city,
            "f/" + q.zip + "/" + q.city,
          ])
        : [];
    if (q.city && !names.size) {
      const former = records.filter((x) => x.key.startsWith("h/"));
      if (former.length === 1) {
        const { c, town } = former[0].value;
        const resolved = await retry(
          read,
          rows,
          { ...q, city: norm(town) },
          true,
          limit,
        );
        const results = resolved.results
          .filter((r) => r.codes?.commune === c)
          .map((r) => ({
            ...r,
            codes: codes ? r.codes : undefined,
            former_name_source: "INSEE COG 2026",
          }));
        if (results.length) return { results, ambiguous: resolved.ambiguous };
      }
    }
    const district =
      districtKeys.length && names.size === 1
        ? alias.value.filter(
            (r) =>
              districtKeys.includes(r.key) &&
              names.has(r.value.c) &&
              sameCity(r.value.town, q.city),
          )
        : [];
    const useDistrict = district.length === 1;
    // A known development must not bypass the district and suffix
    // checks through a fuzzy match to the same road.
    let development: string[] = [];
    if (useDistrict && q.number) {
      const suffix = district[0].key.slice(("l/" + q.zip + "/").length);
      const label = q.way.slice(0, -suffix.length - 1);
      const labels = new Set([label, expand(label)]);
      development = rows
        .filter(
          ({ value: [street, code] }) =>
            names.has(code) && labels.has(norm(street)),
        )
        .map(({ value: [street] }) => "s/" + q.zip + "/" + norm(street));
    }
    const retryResult = await retry(
      read,
      rows,
      q,
      codes,
      limit,
      development.length > 0 || (useDistrict && names.has("97801")),
    );
    if (development.length && !retryResult.results.length) {
      const area = district[0];
      const exact = [];
      for (const { value: s } of await read([...new Set(development)])) {
        if (s.c !== area.value.c || !sameCity(s.town, q.city)) continue;
        for (const p of numbers(s, q.number)) {
          const hit = result(s, p, codes, q.number);
          if (!hit.unmatched_suffix) exact.push(hit);
        }
      }
      if (
        exact.length === 1 &&
        distanceM(
          area.value.a,
          area.value.b,
          exact[0].latitude,
          exact[0].longitude,
        ) <= 1000
      )
        return { results: [{ ...exact[0], relaxed: true }], ambiguous: false };
    }
    // A municipality can have several postal codes after a merger.
    // Only accept an alternate code when the house and municipality both agree.
    if (
      !retryResult.results.length &&
      otherZips.length &&
      otherZips.length <= retryCap &&
      Number(q.number.split(" ")[0]) < 5000
    ) {
      const extra =
        extraRows ?? (await directory(otherZips.map((z) => "p/" + z)));
      const corrected = [];
      const grouped = new Map<string, typeof extra>();
      for (const row of extra) {
        if (!names.has(row.value[1])) continue;
        if (!grouped.has(row.key)) grouped.set(row.key, []);
        grouped.get(row.key)!.push(row);
      }
      const alternatives = await Promise.all(
        otherZips.map((zip) =>
          retry(
            read,
            grouped.get("p/" + zip) ?? [],
            { ...q, zip },
            true,
            Infinity,
          ),
        ),
      );
      for (const alt of alternatives) {
        for (const hit of alt.results)
          if (
            hit.match_level === "address" &&
            names.has(hit.codes!.commune) &&
            !hit.unmatched_suffix
          )
            corrected.push({
              ...hit,
              corrected_postcode: true,
              codes: codes ? hit.codes : undefined,
            });
      }
      if (corrected.length === 1)
        return { results: corrected, ambiguous: false };
    }
    // A normal street answer never uses a locality or a municipal seat.
    if (useDistrict && !retryResult.results.length) records = district;
    else if (
      !unknownTown &&
      places &&
      (!retryResult.results.length ||
        (Number(q.number.split(" ")[0]) >= 5000 &&
          retryResult.results[0]?.match_level !== "address"))
    )
      records = prefetch
        ? alias.value.filter((r) => localityKeys.includes(r.key))
        : await places(localityKeys);
    if (
      complex &&
      records.some((r) => r.key === localityKey && names.has(r.value.c))
    )
      records = records.filter(
        (r) => !r.key.startsWith("l/") || r.key === localityKey,
      );
    const preferLocality =
      Number(q.number.split(" ")[0]) >= 5000 &&
      retryResult.results[0]?.match_level !== "address" &&
      records.some((r) => r.key.startsWith("l/") && names.has(r.value.c));
    if ((retryResult.results.length && !preferLocality) || !places)
      return { results: retryResult.results, ambiguous: retryResult.ambiguous };
    const hits = [];

    let relaxedLocality = false;
    // Try a named development without its type or a locality with a
    // different article only after the complete label has failed.
    if (
      !records.some((r) => r.key.startsWith("l/")) &&
      !retryResult.results.length &&
      names.size === 1 &&
      q.city
    ) {
      const label = q.way.replace(
        /^(?:lot|lotissement|res|residence|ham|hameau|ld|lieu dit|dom|domaine|cite|qua|quartier) /,
        "",
      );
      const core = label.replace(/^(?:les|le|la|l|de|des|du|aux|au) /, "");
      if (
        (label !== q.way || prefetch) &&
        core.length >= 4 &&
        /[a-z]{4}/.test(core)
      ) {
        const variants = new Set([
          label,
          core,
          ...["le ", "la ", "les ", "l "].map((a) => a + core),
        ]);
        variants.delete(q.way);
        const keys = [...variants].map((v) => "l/" + q.zip + "/" + v);
        const nearby = (await places(keys)).filter(
          ({ key, value: s }) =>
            keys.includes(key) && names.has(s.c) && sameCity(s.town, q.city),
        );
        if (nearby.length === 1) {
          records = nearby;
          relaxedLocality = true;
        }
      }
    }
    for (const { key, value: s } of records) {
      if (!key.startsWith("l/")) continue;
      if (q.city && ![s.town, s.old].some((t) => t && sameCity(t, q.city)))
        continue;
      hits.push({
        ...(relaxedLocality ? { relaxed: true } : {}),
        formatted_address: [s.place, s.z, s.town].join(" "),
        latitude: s.a,
        longitude: s.b,
        match_level: "locality",
        coordinates_level: "locality",
        source: {
          dataset: "Base Adresse Nationale",
          version: s.stamp,
          attribution: "Communes, IGN, Base Adresse Nationale, " + s.stamp,
          department: s.dep,
          commune: s.c,
          locality: s.place,
          observations: s.n,
        },
        ...(codes ? { codes: { commune: s.c, postal_code: s.z } } : {}),
      });
    }
    if (!hits.length && retryResult.towns?.size === 1) {
      const rows = [...retryResult.towns.values()][0];
      const [, c, town, dep, stamp] = rows[0];
      const median = (i: number) =>
        rows.map((r) => Number(r[i])).sort((a, b) => a - b)[
          Math.floor(rows.length / 2)
        ];
      hits.push({
        formatted_address: q.zip + " " + town,
        latitude: median(5),
        longitude: median(6),
        match_level: "municipality",
        coordinates_level: "municipality",
        source: {
          dataset: "Base Adresse Nationale",
          version: stamp,
          attribution: "Communes, IGN, Base Adresse Nationale, " + stamp,
          department: dep,
          commune: c,
          observations: rows.length,
        },
        ...(codes ? { codes: { commune: c, postal_code: q.zip } } : {}),
      });
    }
    if (!hits.length && q.city) {
      for (const { key, value: s } of records) {
        if (!key.startsWith("m/") || !sameCity(s.town, q.city)) continue;
        hits.push({
          formatted_address: q.zip + " " + s.town,
          latitude: s.a,
          longitude: s.b,
          match_level: "municipality",
          coordinates_level: "municipality",
          source: {
            dataset: "IGN ADMIN EXPRESS",
            version: s.stamp,
            attribution:
              "IGN ADMIN EXPRESS, retrieved " +
              s.stamp +
              " / La Poste, 2026-12-08",
            commune: s.c,
            id: s.id,
          },
          ...(codes ? { codes: { commune: s.c, postal_code: q.zip } } : {}),
        });
      }
    }
    if (!hits.length && q.city && !names.size) {
      // Require a unique town. Without a house match also require a single
      // road with the same normalized signature, never just fuzzy overlap.
      const fiscalNames = records.filter(
        (r) => r.key.startsWith("f/") && byCode.has(r.value.c),
      );
      const compact = (t: string) =>
        norm(t)
          .replace(/\bst\b/g, "saint")
          .replace(/\bste\b/g, "sainte")
          .replaceAll(" ", "");
      const typed = compact(q.city);
      const spellings = [...byCode]
        .filter(([, t]) => typed.length >= 6 && near(compact(t), typed))
        .map(([c]) => c);
      const choices = fiscalNames.length
        ? fiscalNames.map((r) => r.value.c)
        : spellings;
      if (choices.length === 1) {
        const code = choices[0];
        const town = byCode.get(code)!;
        const local = rows.filter((r) => r.value[1] === code);
        const match = await retry(
          read,
          local,
          { ...q, city: norm(town) },
          true,
          limit,
        );
        const source = fiscalNames[0]?.value;
        const results = match.results
          .filter(
            (r) =>
              r.codes?.commune === code &&
              (r.match_level === "address" ||
                (spellings.length === 1 &&
                  spellings[0] === code &&
                  !match.ambiguous &&
                  r.match_level === "street" &&
                  r.source.way &&
                  signature(norm(r.source.way)) === signature(q.way))),
          )
          .map((r) => ({
            ...r,
            codes: codes ? r.codes : undefined,
            municipality_match: source
              ? {
                  dataset: "DGFiP TOPO",
                  version: source.stamp,
                  row: source.row_number,
                  commune: code,
                }
              : "spelling",
          }));
        if (results.length) return { results, ambiguous: match.ambiguous };
      }
    }
    return { results: hits.slice(0, limit), ambiguous: hits.length > 1 };
  }
  return ranked(candidates, limit);
}
function ranked(
  candidates: { rank: number; item: ReturnType<typeof result> }[],
  limit: number,
) {
  candidates.sort(
    (a, b) =>
      b.rank - a.rank ||
      a.item.formatted_address.localeCompare(b.item.formatted_address),
  );
  return {
    results: candidates.slice(0, limit).map((x) => x.item),
    ambiguous:
      candidates.length > 1 && candidates[0].rank === candidates[1].rank,
  };
}
function sameCity(a: string, b: string) {
  const city = (s: string) =>
    norm(s)
      .replace(/\bst\b/g, "saint")
      .replace(/\bste\b/g, "sainte")
      .replace(
        /^(paris|lyon|marseille) \d+ *(?:er|e|eme)?(?: arrondissement)?$/,
        "$1",
      );
  const left = city(a),
    right = city(b).replace(/^(.+) (le|la|les|l)$/, "$2 $1");
  if (
    left.replace(/^(le|la|les|l) /, "") === right ||
    left === right ||
    city(b) === left ||
    (right.length >= 26 && left.startsWith(right))
  )
    return true;
  const reduced = (name: string) =>
    name
      .replace(/\bs /g, "sur ")
      .split(" ")
      .filter(
        (t) =>
          !["d", "l", "le", "la", "les", "de", "du", "des", "et"].includes(t),
      )
      .join(" ");
  const x = reduced(left),
    y = reduced(right);
  if (x.length >= 4 && x === y) return true;
  if (
    y.length >= 5 &&
    (x.startsWith(y + " ") || (y.length >= 18 && x.startsWith(y)))
  )
    return true;
  if (x.length >= 5 && y.startsWith(x + " sur ")) return true;
  const words = left.split(" "),
    parts = right.split(" ");
  return (
    parts.length >= 3 &&
    parts.length === words.length &&
    parts.every(
      (part, i) =>
        part === words[i] || (part.length >= 3 && words[i].startsWith(part)),
    )
  );
}
const streetTypes = new Set(Object.values(types));
const symbol = (c: number) => (c === 32 ? 0 : c <= 57 ? c - 47 : c - 86);
const pair = (s: string, i: number) =>
  37 * symbol(s.charCodeAt(i)) + symbol(s.charCodeAt(i + 1));
function roadBody(label: string) {
  const gap = label.indexOf(" ");
  return gap > 0 && streetTypes.has(label.slice(0, gap))
    ? label.slice(gap + 1)
    : label;
}
function prepareLabel(label: string) {
  const y = roadBody(label);
  const bigrams: number[] = [];
  for (let i = 0; i + 1 < y.length; i++) {
    const k = pair(y, i);
    if (!bigrams.includes(k)) bigrams.push(k);
  }
  return {
    label,
    y,
    words: y.split(" "),
    digits: y.replace(/\D/g, ""),
    bigrams,
  };
}
type Label = ReturnType<typeof prepareLabel>;
type Signature = { label: string; prepared?: Label };
function similarityFor(a: string) {
  const x = roadBody(a);
  const parts = x.split(" ");
  const last = parts.at(-1)!;
  const digits = x.replace(/\D/g, "");
  const numbered = /\b(?:rue|route|avenue|boulevard) \d/.test(a);
  // Signatures contain only spaces, decimal digits and lowercase ASCII.
  // Count distinct bigrams without allocating a set per directory row.
  const target = new Uint8Array(37 * 37);
  let size = 0;
  for (let i = 0; i + 1 < x.length; i++) {
    const key = pair(x, i);
    if (!target[key]) {
      target[key] = 1;
      size++;
    }
  }
  return ({ y, words, digits: otherDigits, bigrams }: Label) => {
    if (x.length >= 5 && (y === "a " + x || y === "u " + x)) return 0.91;
    // Civil dates can omit the year. Never override an explicit conflicting year.
    const date =
      /^([0-9]{1,2} (?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)) (?:18|19|20)?[0-9]{2}$/;
    if (otherDigits && y.match(date)?.[1] === x) return 0.94;
    // A subdivision label can follow an internal lane or building designation.
    let partial = 0;
    if (x && y && x !== y && !otherDigits && !numbered) {
      if (
        parts.length >= 2 &&
        words.length === 1 &&
        y.length >= 6 &&
        parts.includes(y)
      )
        partial = 0.521;
      if (
        words.length >= 2 &&
        parts.length === 1 &&
        x.length >= 6 &&
        words.includes(x)
      )
        partial = 0.521;
      if (
        words.length >= 2 &&
        y.length >= 8 &&
        (" " + x + " ").includes(" " + y + " ")
      )
        partial = 0.521;
    }
    if (!x || !y || digits !== otherDigits) return partial;
    if (x === y) return 0.97;
    if (x.length >= 4 && y.startsWith(x + " ")) return 0.84;
    if (y.length >= 4 && x.startsWith(y + " ")) return 0.84;
    if (a.length >= 9 && y.endsWith(" " + a)) return 0.93;

    if (
      last.length >= 5 &&
      last === words.at(-1) &&
      (x.endsWith(" " + y) || y.endsWith(" " + x))
    )
      return 0.8;
    if (
      parts.length === words.length &&
      words.length >= 2 &&
      parts.every((part, i) => words[i].startsWith(part))
    )
      return 0.95;
    const count = bigrams.length;
    let common = 0;
    for (const key of bigrams) common += target[key];
    // A distinctive shared word can survive the omission of a given name
    // or the addition of a former municipality to a road name.
    if (
      parts.some(
        (t) =>
          t.length >= 5 &&
          words.includes(t) &&
          !streetTypes.has(t) &&
          ![
            "saint",
            "sainte",
            "notre",
            "place",
            "grand",
            "grande",
            "ancien",
            "ancienne",
            "general",
            "docteur",
          ].includes(t),
      )
    ) {
      partial = Math.max(partial, 0.53);
    }
    return Math.max(partial, (2 * common) / (size + count || 1));
  };
}
const numerals: Record<string, string> = {
  un: "1",
  deux: "2",
  trois: "3",
  quatre: "4",
  cinq: "5",
  six: "6",
  sept: "7",
  huit: "8",
  neuf: "9",
  dix: "10",
  onze: "11",
  douze: "12",
  treize: "13",
  quatorze: "14",
  quinze: "15",
};
const honorifics: Record<string, string> = {
  dr: "docteur",
  pr: "professeur",
  prof: "professeur",
  mal: "marechal",
  gal: "general",
  gen: "general",
  cdt: "commandant",
  mgr: "monseigneur",
  lt: "lieutenant",
  col: "colonel",
  pres: "president",
};
function signature(label: string) {
  return expand(label)
    .replace(
      /^(?:chem|dom|hab|cd|cr) /,
      (key) =>
        ({
          "chem ": "chemin ",
          "dom ": "domaine ",
          "hab ": "habitation ",
          "cd ": "chemin departemental ",
          "cr ": "chemin rural ",
        })[key] ?? key,
    )
    .replace(
      /\b(?:dr|pr|prof|mal|gal|gen|cdt|mgr|lt|col|pres)\b(?= [a-z])/,
      (key) => honorifics[key],
    )
    .replace(/^lieu dit /, "")
    .replace(
      /\b(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze)\b/g,
      (t) => numerals[t],
    )
    .replace(
      /\b[a-z]+(?= (?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b)/g,
      (t) => numerals[t] ?? t,
    )
    .split(" ")
    .filter(
      (t) => !["de", "la", "du", "des", "le", "les", "d", "l"].includes(t),
    )
    .join(" ");
}
// One insertion, deletion or substitution. Keep dates and route numbers intact.
function near(a: string, b: string) {
  if (a === b) return true;
  if (
    Math.min(a.length, b.length) < 7 ||
    Math.abs(a.length - b.length) > 1 ||
    ((/\d/.test(a) || /\d/.test(b)) &&
      a.replace(/\D/g, "") !== b.replace(/\D/g, ""))
  )
    return false;
  if (a.length > b.length) return near(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1);
}
const labelCache = new WeakMap<
  object,
  { normalized: string; labels: Signature[] }
>();
async function retry(
  read: Read,
  rows: Awaited<ReturnType<Read>>,
  q: NonNullable<ReturnType<typeof parse>>,
  codes: boolean,
  limit: number,
  districtKnown = false,
) {
  const zip = q.zip!;
  const target = signature(norm(q.way));
  const keys = new Set<string>();
  const alternatives = new Map<string, number>();
  const towns = new Map<string, string[][]>();
  const compareLater: [string, Signature[]][] = [];
  const former = new Map<string, string>();
  const valid = new Map<string, boolean>();
  function matches(t: string) {
    if (!valid.has(t)) valid.set(t, sameCity(t, q!.city));
    return valid.get(t);
  }
  for (const { value } of rows) {
    const [street, code, town, , , , , afnor, old] = value;
    if (q.city && !matches(town) && !(old && matches(old))) continue;
    if (q.city) {
      if (!towns.has(code)) towns.set(code, []);
      towns.get(code)!.push(value);
    }
    let prepared = labelCache.get(value);
    if (!prepared) {
      const normalized = norm(street);
      const labels = [{ label: signature(normalized) }];
      if (afnor && afnor !== street) {
        const normalizedAlt = norm(afnor);
        if (normalizedAlt !== normalized) {
          const alt = signature(normalizedAlt);
          if (alt !== labels[0].label) labels.push({ label: alt });
        }
      }
      prepared = { normalized, labels };
      labelCache.set(value, prepared);
    }
    const { labels, normalized } = prepared;
    if (old) {
      if (!former.has(old)) former.set(old, signature(norm(old)));
      const suffix = " " + former.get(old);
      if (
        target.endsWith(suffix) &&
        labels.some(({ label }) => near(label, target.slice(0, -suffix.length)))
      ) {
        keys.add("s/" + zip + "/" + normalized);
        continue;
      }
    }
    if (
      near(labels[0].label, target) ||
      (labels.length > 1 && near(labels[1].label, target))
    )
      keys.add("s/" + zip + "/" + normalized);
    else if (q.city && !keys.size) compareLater.push([normalized, labels]);
  }
  if (!keys.size && !districtKnown && compareLater.length) {
    const similarity = similarityFor(target);
    for (const [normalized, labels] of compareLater) {
      let score = 0;
      for (const name of labels)
        score = Math.max(
          score,
          similarity((name.prepared ??= prepareLabel(name.label))),
        );
      if (score >= 0.52) alternatives.set("s/" + zip + "/" + normalized, score);
    }
  }
  if (!keys.size)
    for (const [key] of [...alternatives]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3))
      keys.add(key);
  if (keys.size > 5) return { results: [], ambiguous: true };

  const hits = [];
  for (const { key, value: s } of await read([...keys])) {
    if (q.city && ![s.town, s.old].some((t) => t && sameCity(t, q.city)))
      continue;
    const pts = numbers(s, q.number);
    for (const point of pts.length ? pts : [undefined])
      hits.push({
        ...result(s, point, codes, q.number),
        relaxed: true,
        similarity: alternatives.get(key) ?? 1,
      });
  }
  hits.sort(
    (a, b) =>
      Number(b.match_level === "address") -
        Number(a.match_level === "address") || b.similarity - a.similarity,
  );
  return {
    results: hits.slice(0, limit).map(({ similarity, ...x }) => x),
    ambiguous: hits.length > 1,
    towns,
  };
}

export async function reverse(
  read: Read,
  ways: Read,
  lat: number,
  lon: number,
  codes: boolean,
  limit: number,
) {
  const keys = [];
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++)
      keys.push(
        "g/" + (Math.floor(lat * 200) + y) + "/" + (Math.floor(lon * 200) + x),
      );
  const hits = [];
  for (const { value } of await read(keys))
    for (const [a, b, z, street, dep, row] of value) {
      const distance = distanceM(lat, lon, +a, +b);
      if (distance <= 250)
        hits.push({ distance, key: "s/" + z + "/" + norm(street), dep, row });
    }
  hits.sort(
    (a, b) =>
      a.distance - b.distance || a.dep.localeCompare(b.dep) || +a.row - +b.row,
  );
  const best = hits.slice(0, limit);
  const candidates = await ways(best.map((x) => x.key));
  const results = best.map(({ key, distance, dep, row }) => {
    for (const candidate of candidates) {
      if (candidate.key !== key || candidate.value.dep !== dep) continue;
      const street: Street = candidate.value;
      const point = street.pts.find((p) => p[4] === row);
      if (point) return { ...result(street, point, codes), distance };
    }
    throw Error("Inconsistent address indexes");
  });
  return {
    results,
    ambiguous: hits.length > 1 && hits[0].distance === hits[1].distance,
  };
}
export async function suggest(
  read: Read,
  input: string,
  codes: boolean,
  limit: number,
) {
  const q = parse(input);
  if (!q?.zip || !q.way) return { results: [], ambiguous: false };
  const prefix = expand(q.way);
  const results = [];
  for (const { value } of await read(["p/" + q.zip])) {
    const [street, c, town, dep, stamp, a, b, afnor, old] = value;
    if (q.city && ![town, old].some((v) => v && norm(v).startsWith(q.city)))
      continue;
    if (![street, afnor].some((v) => v && norm(v).startsWith(prefix))) continue;
    results.push(
      result(
        {
          z: q.zip,
          c,
          town,
          street,
          dep,
          stamp,
          old,
          delivery: null,
          pts: [["", a, b]],
        },
        undefined,
        codes,
      ),
    );
  }
  results.sort((a, b) =>
    a.formatted_address.localeCompare(b.formatted_address),
  );
  return { results: results.slice(0, limit), ambiguous: results.length > 1 };
}
