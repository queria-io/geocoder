import { payload } from "./payload";
import { createClient } from "static-db-builder/client";
import { search, type Database } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};

// Each region has its own manifest. Reuse completed SDB reads only within
// that region. Do not keep clients, request bodies or active I/O across requests.
const pools = new WeakMap<Bucket, Map<string, Map<string, unknown>>>();
export function io(bucket: Bucket, region: string) {
  const pool = pools.get(bucket) ?? new Map<string, Map<string, unknown>>();
  pools.set(bucket, pool);
  const memory = pool.get(region) ?? new Map<string, unknown>();
  pool.delete(region);
  pool.set(region, memory);
  // Keep the national catalog and the last few regional directories.
  if (pool.size > 4)
    for (const k of pool.keys())
      if (k !== "US" && k !== "geo") {
        pool.delete(k);
        break;
      }
  const files = async (path: string) =>
    (await bucket.get(region + "/" + path))?.arrayBuffer() ?? null;
  const range = async (path: string, offset: number, length: number) => {
    const value = await bucket.get(region + "/" + path, { range: { offset, length } });
    if (!value) throw Error("Missing index block");
    return value.arrayBuffer();
  };
  return { files, range, memory };
}
type Entry = { k: string; v: string };
function decode({ k, v }: Entry, region: string) {
  return { ...payload(v), key: k, region };
}
export type PendingRoads = { decode?: () => ReturnType<typeof decode>[] };

// SDB returns one sorted range of R: keys after the point keys. Keep the
// fetched values in this request until the caller knows it needs geometry.
export function decodeEntries(rows: Entry[], region: string, pending?: PendingRoads) {
  if (pending) {
    const start = rows.findIndex((r) => r.k.startsWith("R:"));
    if (start >= 0 && rows.slice(start).every((r) => r.k.startsWith("R:"))) {
      pending.decode = () => rows.slice(start).map((r) => decode(r, region));
      return rows.slice(0, start).map((r) => decode(r, region));
    }
  }
  return rows.map((r) => decode(r, region));
}

export function store(bucket: Bucket, regions?: string) {
  const clients = new Map<string, Promise<Database>>();
  const active = regions ? new Set(regions.split(",")) : null;
  const lookup = async (region: string, keys: string[], pending?: PendingRoads) => {
    if (!keys.length || (region !== "US" && active && !active.has(region))) return [];
    if (!/^[RB]?[A-Z]{2}$/.test(region)) throw Error("Invalid region");
    let client = clients.get(region);
    if (!client) {
      client = createClient(search, io(bucket, region));
      clients.set(region, client);
    }
    const rows = await (await client).entries.lookup.many([...new Set(keys)]);
    return decodeEntries(rows, region, pending);
  };
  // Catalog rows are read-only. Share identical lookups within this request
  // only. Road rows cannot be shared because interpolation changes them.
  const catalog = new Map<string, ReturnType<typeof lookup>>();
  return async (region: string, keys: string[], house?: string, deferred?: PendingRoads) => {
    if (region === "US") {
      const key = JSON.stringify(keys);
      const found = catalog.get(key);
      if (found) return found;
      const pending = lookup(region, keys);
      catalog.set(key, pending);
      return pending;
    }
    if (house && active?.has("B" + region)) {
      const prefix = "B:" + Math.floor(Number(house) / 500) + ":";
      const [points, sides] = await Promise.all([
        lookup(region, keys.filter((k) => !k.startsWith("R:"))),
        lookup("B" + region, keys.filter((k) => k.startsWith("R:")).map((k) => prefix + k.slice(2))),
      ]);
      return [...points, ...sides.map((r) => ({
        ...r, key: "R:" + r.key.slice(prefix.length), region, banded: true,
      }))];
    }
    const extra = "R" + region;
    if (!active?.has(extra)) return lookup(region, keys, deferred);
    const [base, more] = await Promise.all([
      lookup(region, keys),
      lookup(
        extra,
        keys.filter((k) => k.startsWith("R:")),
      ),
    ]);
    const present = new Set(base.filter((r) => r.kind === "range").map((r) => r.id));
    return [...base, ...more.filter((r) => !present.has(r.id)).map((r) => ({ ...r, region }))];
  };
}
