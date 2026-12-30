import { distanceM } from "../../../worker/src/nearby";
import { parseRoad, interpolate } from "./road";
import { createClient } from "static-db-builder/client";
import { parsePoint, points, recover, resolveLocality } from "./points";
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
    // Retain directory metadata for 27 states and the three shared indexes.
    // SDB keeps decoded data blocks and in-flight lookups request-local.
    if (pool.size > 30) pool.delete(pool.keys().next().value!);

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
  // Keep only a separately delimited locality. A trailing unit alone
  // is a complement and should not cause a district lookup.
  const parts = raw.match(
    /^(.+?,\s*(?:n[º°.]?\s*)?\d{1,9})\s*(?:-|,)\s*([^,]+),\s*([^,]+?[-/]\s*[a-z]{2})[\s,.-]*$/is,
  );
  let point = parsePoint(parts ? norm(parts[1] + " " + parts[3]) : name);
  // Require explicit field separators before inferring a missing state.
  // This prevents a street or complement from being read as a city.
  if (!point && usePoints && !parts) {
    const fields = raw.match(/^([^,]+),\s*(?:n[º°.]?\s*)?\d{1,9}\s*,\s*([^,]+?)\s*$/i);
    if (fields && !/[-/]\s*[a-z]{2}\s*$/i.test(fields[2])) {
      const city = norm(fields[2]);
      const key = "u:" + city;
      const hits = await (
        await db()
      ).entries.lookup.many(cep ? [key, key + ":" + cep[1] + cep[2]] : [key]);
      if (hits.length === 1) {
        const inferred = parsePoint(name + " " + hits[0].v);
        if (inferred?.city === city) point = inferred;
      }
    }
  }
  const locality = parts ? norm(parts[2]) : "";
  if (point && usePoints) {
    const postalCode = cep ? cep[1] + cep[2] : undefined;
    const hasLocality =
      locality && !/^(?:APTO|AP|BLOCO|SALA|ANDAR|CASA|LOJA) [A-Z0-9]+$/.test(locality);
    const state = db(point.uf);
    const lookup = state.then((index) => points(index, point, postalCode, codes));
    const [direct, local] = hasLocality
      ? await Promise.all([
          lookup,
          db("districts").then((index) =>
            resolveLocality(index, point, locality, postalCode, codes),
          ),
        ])
      : [await lookup, []];
    if (local.length) return numbered(address, local, limit);
    const hasRoads = point.city === "PORTO ALEGRE" && point.uf === "RS";
    const matches =
      direct.length || hasRoads
        ? direct
        : await recover(await state, () => db("streets"), point, postalCode, codes);
    if (matches.length || !hasRoads) return numbered(address, matches, limit);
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

// Summarize every candidate before applying the response limit.
export function numbered<T extends { latitude: number; longitude: number }>(
  address: string,
  matches: T[],
  limit: number,
) {
  const first = matches[0];
  let farthest = 0;
  for (const p of matches.slice(1))
    farthest = Math.max(
      farthest,
      distanceM(first.latitude, first.longitude, p.latitude, p.longitude),
    );
  return {
    address,
    ambiguous: matches.length > 1,
    ...(matches.length > 1 ? { max_distance_from_first_m: farthest } : {}),
    results: matches.slice(0, limit),
  };
}
