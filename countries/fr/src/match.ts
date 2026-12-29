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
export function reader(bucket: Bucket, prefix: "" | "aux/" = "") {
  const pool = prefix ? directories : caches;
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
  return async (keys: string[]) =>
    keys.length
      ? (
          await (
            await (client ??= init())
          ).entries.lookup.many([...new Set(keys)])
        ).map(({ k, v }) => ({ key: k, value: JSON.parse(v) }))
      : [];
}
export type Read = ReturnType<typeof reader>;
export function norm(s: string) {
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
export function result(s: Street, p: string[] | undefined, codes: boolean) {
  const level = p ? "address" : "street";
  const mean = (i: number) =>
    s.pts.reduce((sum, t) => sum + Number(t[i]), 0) / s.pts.length;
  return {
    formatted_address: [p?.[0], s.street, s.z, s.town]
      .filter(Boolean)
      .join(" "),
    latitude: p ? +p[1] : mean(1),
    longitude: p ? +p[2] : mean(2),
    match_level: level,
    coordinates_level: level,
    source: {
      dataset: "Base Adresse Nationale",
      version: s.stamp,
      attribution: "Communes, IGN, Base Adresse Nationale, " + s.stamp,
      department: s.dep,
      id: p?.[3],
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
  ).replace(/ france$/, "");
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
  const candidates = [];
  for (const { key, value } of await read([...keys.keys()])) {
    const s: Street = value;
    const city = keys.get(key);
    const ok =
      !city || [s.town, s.delivery, s.old].some((t) => t && norm(t) === city);
    const points = q.number
      ? s.pts.filter(
          (p) =>
            norm(p[0]) === q.number ||
            norm(p[0]) ===
              q.number.replace(/ b$/, " bis").replace(/ t$/, " ter"),
        )
      : [];
    for (const point of points.length ? points : [undefined]) {
      candidates.push({
        rank:
          Number(ok) * 4 +
          Number(!!point) * 2 +
          Number(!!point && norm(point[0]) === q.number),
        item: result(s, point, codes),
      });
    }
  }
  if (!candidates.length && directory && q.zip)
    return retry(read, directory, q, codes, limit);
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
function signature(label: string) {
  return expand(norm(label))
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
    a.replace(/\D/g, "") !== b.replace(/\D/g, "")
  )
    return false;
  if (a.length > b.length) return near(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1);
}
async function retry(
  read: Read,
  directory: Read,
  q: NonNullable<ReturnType<typeof parse>>,
  codes: boolean,
  limit: number,
) {
  const zip = q.zip!;
  const target = signature(q.way);
  const keys = new Set<string>();
  for (const { value } of await directory(["p/" + zip])) {
    const [street, , town, , , , , afnor, old] = value;
    if (
      q.city &&
      ![town, old].some((t) => t && expand(norm(t)) === expand(q.city))
    )
      continue;
    if ([street, afnor].some((v) => v && near(signature(v), target)))
      keys.add("s/" + zip + "/" + norm(street));
  }
  if (!keys.size || keys.size > 5) return { results: [], ambiguous: false };
  const hits = [];
  for (const { value: s } of await read([...keys])) {
    if (
      q.city &&
      ![s.town, s.old].some((t) => t && expand(norm(t)) === expand(q.city))
    )
      continue;
    const pts = s.pts.filter((p: string[]) => norm(p[0]) === q.number);
    for (const point of pts.length ? pts : [undefined])
      hits.push({ ...result(s, point, codes), relaxed: true });
  }
  hits.sort(
    (a, b) =>
      Number(b.match_level === "address") - Number(a.match_level === "address"),
  );
  return { results: hits.slice(0, limit), ambiguous: hits.length > 1 };
}
