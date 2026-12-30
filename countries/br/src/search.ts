import { parseRoad, interpolate } from "./road";
import { createClient } from "static-db-builder/client";
import { parsePoint, points } from "./points";
import { search, type Database } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
const memories = new WeakMap<Bucket, Map<string, Map<string, unknown>>>();
export function open(bucket: Bucket) {
  const pool = memories.get(bucket) ?? new Map<string, Map<string, unknown>>();
  memories.set(bucket, pool);
  const clients = new Map<string, Promise<Database>>();
  const connect = (prefix: string) => {
    const memory = pool.get(prefix) ?? new Map<string, unknown>();
    pool.delete(prefix);
    pool.set(prefix, memory);
    if (pool.size > 5) pool.delete(pool.keys().next().value!);

    return createClient(search, {
      files: async (path) => (await bucket.get(prefix + path))?.arrayBuffer() ?? null,
      range: async (path, offset, length) => {
        const data = await bucket.get(prefix + path, { range: { offset, length } });
        if (!data) throw Error("Missing index block");
        return data.arrayBuffer();
      },
      memory,
    });
  };
  return (uf = "") => {
    const prefix = uf ? uf + "/" : "";
    const pending = clients.get(prefix) ?? connect(prefix);
    clients.set(prefix, pending);
    return pending;
  };
}
type DB = Awaited<ReturnType<typeof open>>;
export const norm = (s: string) =>
  s
    .toUpperCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
export function postal(v: string, codes: boolean) {
  const [cep, name, state, code, latitude, longitude, line] = JSON.parse(v);
  return {
    formatted_address: name + " - " + state + ", " + cep.slice(0, 5) + "-" + cep.slice(5),
    latitude,
    longitude,
    coordinates_level: "postal_place",
    source_record: "BR.txt:" + line,
    ...(codes ? { codes: { postal_code: cep, state, municipality_code: code } } : {}),
  };
}
export async function forward(
  db: DB,
  address: string,
  codes: boolean,
  limit: number,
  usePoints = true,
) {
  const domestic = address.replace(/[,\s-]+BRASIL\s*$/i, "");
  const cep = domestic.match(/(?:^|\b)(\d{5})-?(\d{3})\s*$/);
  const raw = cep ? domestic.slice(0, cep.index).replace(/\bCEP\s*:?\s*$/i, "") : domestic;
  const name = norm(raw);
  // Drop an explicitly delimited district or complement between the
  // door number and municipality. Do not split a numbered street.
  const compact = raw.replace(
    /(,\s*(?:n[º°.]?\s*)?\d{1,9})\s*(?:-|,)\s*[^,]+,\s*([^,]+?[-/]\s*[a-z]{2})[\s,.-]*$/i,
    "$1, $2",
  );
  const point = parsePoint(compact === raw ? name : norm(compact));
  if (point && usePoints) {
    const matches = await points(
      await db(point.uf),
      point,
      cep ? cep[1] + cep[2] : undefined,
      codes,
    );
    if (matches.length || point.city !== "PORTO ALEGRE" || point.uf !== "RS")
      return { address, ambiguous: matches.length > 1, results: matches.slice(0, limit) };
  }
  const road = parseRoad(name);
  if (road && (!cep || /^9[01]/.test(cep[1]))) {
    const hits = (await (await db()).entries.lookup.many([road.key]))
      .flatMap(({ v }) => interpolate(v, road.number, codes))
      .sort(
        (a, b) =>
          Math.abs(a.range[0] - a.range[1]) - Math.abs(b.range[0] - b.range[1]) ||
          a.source_record.localeCompare(b.source_record),
      );
    return { address, ambiguous: hits.length > 1, results: hits.slice(0, limit) };
  }
  const key = cep ? "c:" + cep[1] + cep[2] : "n:" + name;
  const hits = (await (await db()).entries.lookup.many([key]))
    .filter(({ v }) => {
      const [, place, uf] = JSON.parse(v);
      return !cep || !name || name === norm(place) || name === norm(place) + " " + uf;
    })
    .sort((a, b) => a.v.localeCompare(b.v));
  return {
    address,
    ambiguous: hits.length > 1,
    results: hits
      .slice(0, limit)
      .map(({ v }) => ({ ...postal(v, codes), match_level: cep ? "postal_code" : "place" })),
  };
}
