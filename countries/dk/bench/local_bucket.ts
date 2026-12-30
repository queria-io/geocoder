import { readFileSync } from "node:fs";
import type { Bucket } from "../src/index";
export function localBucket(root: string) {
  const files = new Map<string, Buffer>();
  const bucket: Bucket = {
    async get(key, options) {
      if (!files.has(key)) files.set(key, readFileSync(root + "/" + key));
      const bytes = files.get(key)!;
      const range = options?.range;
      const view = range ? bytes.subarray(range.offset, range.offset + range.length) : bytes;
      return {
        async arrayBuffer() {
          return new Uint8Array(view).buffer;
        },
      };
    },
  };
  return bucket;
}
