import { readFileSync } from "node:fs";
import type { Bucket } from "../src/search";
export const bucket: Bucket = {
  async get(path, opt) {
    const bytes = readFileSync("public/" + path);
    const { offset, length } = opt?.range ?? { offset: 0, length: bytes.length };
    return {
      async arrayBuffer() {
        return new Uint8Array(bytes.subarray(offset, offset + length)).buffer;
      },
    };
  },
};
