import {
  createClient,
  loadManifest,
  type ClientOptions,
} from "static-db-builder/client";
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
  const options: ClientOptions = {
    memory,
    files: async (path) => (await bucket.get(path))?.arrayBuffer() ?? null,
    range: async (path, offset, length) => {
      const obj = await bucket.get(path, { range: { offset, length } });
      if (!obj) throw Error("Missing address block");
      return obj.arrayBuffer();
    },
  };
  const manifest = loadManifest(search, options);
  const open = async () =>
    createClient(search, { ...options, manifest: await manifest });
  let db: ReturnType<typeof open> | undefined;
  const read: Read = async (keys) =>
    (await (await (db ??= open())).entries.lookup.many(keys)).map(
      (r) => JSON.parse(r.v) as string[],
    );
  return Object.assign(read, {
    async directoryVersion() {
      return /^(?:directories|supplement)-(\d{4}-\d{2}-\d{2})-[a-f0-9]{64}$/.exec(
        (await manifest).sourceVersion,
      )?.[1];
    },
    async hasNamedSites() {
      return (await manifest).sourceVersion.startsWith("supplement-");
    },
    async version() {
      const { sourceVersion } = await manifest;
      if (/^[a-f0-9]{64}$/.test(sourceVersion)) return "2026-09-30";
      const date = /^ryhti-(\d{4}-\d{2}-\d{2})-[a-f0-9]{64}$/.exec(
        sourceVersion,
      );
      if (!date) throw Error("Unknown address delivery");
      return date[1];
    },
  });
}
export type Read = (keys: string[]) => Promise<string[][]>;
