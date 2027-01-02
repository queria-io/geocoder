import { readFile } from "node:fs/promises";
import { suggestions } from "../src/suggest";

const queries = [
  "1200 New Jersey, DC",
  "Fifth Ave, NY",
  "Pennsylvania Ave, DC",
  "Market Street, CA",
];
let reads = 0,
  bytes = 0;
const bucket = {
  async get(file: string, options?: { range: { offset: number; length: number } }) {
    const buf = await readFile("public/sdb/" + file);
    const range = options?.range;
    const part = range ? buf.subarray(range.offset, range.offset + range.length) : buf;
    reads++;
    bytes += part.length;
    return {
      async arrayBuffer() {
        return Uint8Array.from(part).buffer;
      },
    };
  },
};
for (const q of [...queries, ...queries]) {
  reads = bytes = 0;
  const start = process.cpuUsage();
  const answers = await suggestions(bucket, q, 10, false);
  const usage = process.cpuUsage(start);
  console.log(
    JSON.stringify({ n: answers.length, reads, bytes, cpuUs: usage.user + usage.system }),
  );
}
