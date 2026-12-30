import { AsyncLocalStorage } from "node:async_hooks";
import type { Bucket, store } from "../src/store";

type Read = ReturnType<typeof store>;
type Counts = {
  calls: number;
  keys: number;
  matchedKeys: number;
  rows: number;
  reads: number;
  bytes: number;
};

// Diagnostic only. Separate point and road keys so a combined SDB range
// is never charged to both. Shared blocks are charged to their first reader.
export function profileFamilies(source: Bucket) {
  const current = new AsyncLocalStorage<Counts>();
  const totals = new Map<string, Counts>();
  const bucket: Bucket = {
    async get(path, options) {
      const value = await source.get(path, options);
      const count = current.getStore();
      if (count && value && options?.range) {
        count.reads++;
        count.bytes += options.range.length;
      }
      return value;
    },
  };
  const wrap = (read: Read): Read => async (region, keys, house) => {
    const groups = new Map<string, string[]>();
    for (const key of new Set(keys)) {
      const family = region === "US" ? "catalog" : region === "LX" ? "lexicon"
        : region === "GX" ? "grid" : key.startsWith("P:") ? "point"
        : key.startsWith("R:") ? "road" : "other";
      const list = groups.get(family) ?? [];
      list.push(key);
      groups.set(family, list);
    }
    const rows = [];
    for (const [family, part] of groups) {
      const c = totals.get(family) ?? {
        calls: 0, keys: 0, matchedKeys: 0, rows: 0, reads: 0, bytes: 0,
      };
      totals.set(family, c);
      c.calls++;
      c.keys += part.length;
      const hits = await current.run(c, () => read(region, part, house));
      c.matchedKeys += new Set(hits.map((r) => r.key)).size;
      c.rows += hits.length;
      for (const hit of hits) rows.push(hit);
    }
    return rows;
  };
  return { bucket, wrap, summary: () => Object.fromEntries(totals) };
}
