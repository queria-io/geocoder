import { openSync, closeSync, readSync, readFileSync } from "node:fs";
import { store } from "../src/store";
export function local(root: string, record: (size: number) => void = () => {}) {
  return store({
    async get(path, options) {
      const file = root + "/" + path;
      const range = options?.range;
      const buf = range ? Buffer.alloc(range.length) : readFileSync(file);
      if (range) {
        const f = openSync(file, "r");
        try {
          if (readSync(f, buf, 0, range.length, range.offset) !== range.length)
            throw Error("Short range");
        } finally {
          closeSync(f);
        }
      }

      record(buf.length);
      return {
        async arrayBuffer() {
          return Uint8Array.from(buf).buffer;
        },
      };
    },
  });
}
