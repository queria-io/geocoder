import { readFileSync } from "node:fs";
import type { Bucket } from "../src/search";
const files = new Map<string, Buffer>();
export const bucket: Bucket = {
  async get(path, opt) {
    const bytes =
      files.get(path) ??
      readFileSync((process.env.WITHOUT_ROADS === "1" ? ".cache/postal-only/" : "public/") + path);
    files.set(path, bytes);
    const { offset, length } = opt?.range ?? { offset: 0, length: bytes.length };
    return {
      async arrayBuffer() {
        return new Uint8Array(bytes.subarray(offset, offset + length)).buffer;
      },
    };
  },
};
