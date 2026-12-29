import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
const caches = new WeakMap<Bucket, Map<string, unknown>>();
export function reader(bucket: Bucket) {
  const memory = caches.get(bucket) ?? new Map();
  caches.set(bucket, memory);
  const client = createClient(search, {
    memory,
    files: async (p) => (await bucket.get(p))?.arrayBuffer() ?? null,
    range: async (p, offset, length) => {
      const block = await bucket.get(p, { range: { offset, length } });
      if (!block) throw Error("Missing SDB block");
      return block.arrayBuffer();
    },
  });
  return async (keys: string[]) =>
    keys.length
      ? (await (await client).entries.lookup.many([...new Set(keys)])).map(
          ({ k, v }) => ({ key: k, value: JSON.parse(v) }),
        )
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
  const q = norm(input).replace(/ france$/, "");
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
export async function forward(
  read: Read,
  input: string,
  codes: boolean,
  limit: number,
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
    plans.slice(0, 32).map((p) => ["s/" + p.zip + "/" + p.way, p.city]),
  );
  const candidates = [];
  for (const { key, value } of await read([...keys.keys()])) {
    const s: Street = value;
    const city = keys.get(key);
    const ok =
      !city || [s.town, s.delivery, s.old].some((t) => t && norm(t) === city);
    const points = q.number ? s.pts.filter((p) => norm(p[0]) === q.number) : [];
    for (const point of points.length ? points : [undefined]) {
      candidates.push({
        rank: Number(ok) * 2 + Number(!!point),
        item: result(s, point, codes),
      });
    }
  }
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
