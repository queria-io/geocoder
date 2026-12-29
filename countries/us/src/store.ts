import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
import type { Database } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
export function store(bucket: Bucket) {
  const clients = new Map<string, Promise<Database>>();
  return async (region: string, keys: string[]) => {
    if (!keys.length) return [];
    if (!/^[A-Z]{2}$/.test(region)) throw Error("Invalid region");
    let client = clients.get(region);
    if (!client) {
      const files = async (path: string) =>
        (await bucket.get(region + "/" + path))?.arrayBuffer() ?? null;
      const range = async (path: string, offset: number, length: number) => {
        const value = await bucket.get(region + "/" + path, { range: { offset, length } });
        if (!value) throw Error("Missing index block");
        return value.arrayBuffer();
      };
      client = createClient(search, { files, range });
      clients.set(region, client);
    }
    return (await (await client).entries.lookup.many([...new Set(keys)])).map(({ k, v }) => ({
      ...JSON.parse(v),
      key: k,
      region,
    }));
  };
}
