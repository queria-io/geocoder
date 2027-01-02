// In-process accuracy harness. Keep file buffers outside Worker performance tests.
import { readFileSync } from "node:fs";
import app from "../src/index";
const buffers = new Map<string, Buffer>();
const INDEX = {
  async get(path: string, opt?: { range: { offset: number; length: number } }) {
    let b = buffers.get(path);
    if (!b) {
      try {
        b = readFileSync(
          "public/" + (process.env.PANEL ?? "full") + "/" + path,
        );
      } catch {
        return null;
      }
      buffers.set(path, b);
    }
    const { offset, length } = opt?.range ?? { offset: 0, length: b.length };
    const data = b.subarray(offset, offset + length);
    return {
      async arrayBuffer() {
        return Uint8Array.from(data).buffer;
      },
    };
  },
};
export const direct = (url: string, init: RequestInit) =>
  app.request(url, init, { INDEX });
