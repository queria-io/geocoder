import { parseRoad, interpolate } from "./road";
import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
const memories = new WeakMap<Bucket, Map<string, unknown>>();
export function open(bucket: Bucket) {
  const memory = memories.get(bucket) ?? new Map<string, unknown>();
  memories.set(bucket, memory);
  return createClient(search, {
    files: async (path) => (await bucket.get(path))?.arrayBuffer() ?? null,
    range: async (path, offset, length) => {
      const data = await bucket.get(path, { range: { offset, length } });
      if (!data) throw Error("Missing index block");
      return data.arrayBuffer();
    },
    memory,
  });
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
export async function forward(db: DB, address: string, codes: boolean, limit: number) {
  const cep = address.match(/(?:^|\b)(\d{5})-?(\d{3})\s*$/);
  const name = norm(cep ? address.slice(0, cep.index).replace(/\bCEP\s*:?\s*$/i, "") : address);
  const road = parseRoad(name);
  if (road && (!cep || /^9[01]/.test(cep[1]))) {
    const hits = (await db.entries.lookup.many([road.key]))
      .flatMap(({ v }) => interpolate(v, road.number, codes))
      .sort(
        (a, b) =>
          Math.abs(a.range[0] - a.range[1]) - Math.abs(b.range[0] - b.range[1]) ||
          a.source_record.localeCompare(b.source_record),
      );
    return { address, ambiguous: hits.length > 1, results: hits.slice(0, limit) };
  }
  const key = cep ? "c:" + cep[1] + cep[2] : "n:" + name;
  const hits = (await db.entries.lookup.many([key]))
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
