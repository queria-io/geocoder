import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
export interface Bucket {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
}
const pool = new WeakMap<Bucket, Map<string, unknown>>();
export function store(bucket: Bucket) {
  let memory = pool.get(bucket);
  if (!memory || memory.size > 128) {
    memory = new Map();
    pool.set(bucket, memory);
  }
  const db = createClient(search, {
    memory,
    files: async (path) => (await bucket.get(path))?.arrayBuffer() ?? null,
    range: async (path, offset, length) => {
      const obj = await bucket.get(path, { range: { offset, length } });
      if (!obj) throw Error("Missing address block");
      return obj.arrayBuffer();
    },
  });
  return async (keys: string[]) =>
    (await (await db).entries.lookup.many(keys)).map(
      (r) => JSON.parse(r.v) as string[],
    );
}
export type Read = ReturnType<typeof store>;
