import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { open } from "node:fs/promises";
import { reader, type Bucket } from "../src/match";

// Exercise the actual SDB decoder when the national build is available.
const local = { skip: !existsSync(".cache/index/aux/data") };
function fixture() {
  let ranges = 0;
  let fail = false;
  const bucket: Bucket = {
    async get(path, options) {
      const range = options?.range;
      if (range) {
        ranges++;
        if (fail) throw Error("unavailable");
      }
      const file = await open(".cache/index/" + path, "r");
      try {
        const bytes = range
          ? Buffer.alloc(range.length)
          : await file.readFile();
        if (range) {
          const { bytesRead } = await file.read(
            bytes,
            0,
            range.length,
            range.offset,
          );
          assert.equal(bytesRead, range.length);
        }
        return { arrayBuffer: async () => Uint8Array.from(bytes).buffer };
      } finally {
        await file.close();
      }
    },
  };
  return {
    bucket,
    reads: () => ranges,
    fail: (flag: boolean) => {
      fail = flag;
    },
  };
}

test(
  "postal rows are shared within a batch and scoped to a bucket",
  local,
  async () => {
    const first = fixture(),
      other = fixture();
    const read = reader(first.bucket, "aux/");
    const keys = ["p/01000"];
    const [a, b] = await Promise.all([read(keys), read(keys)]);
    assert.ok(a.length > 0);
    assert.deepEqual(a, b);
    const n = first.reads();
    assert.ok(n > 0);
    assert.deepEqual(await reader(first.bucket, "aux/")(keys), a);
    assert.equal(first.reads(), n);
    const independent = await reader(other.bucket, "aux/")(keys);
    assert.deepEqual(independent, a);
    assert.equal(other.reads(), n);
    const mixed = await read(["p/03100", ...keys, ...keys]);
    assert.deepEqual(
      mixed.filter((r) => r.key === keys[0]),
      a,
    );
    assert.ok(mixed.some((r) => r.key === "p/03100"));
  },
);

test(
  "failed directory reads can be retried and city codes use a separate cache",
  local,
  async () => {
    const f = fixture();
    const lookup = reader(f.bucket, "aux/");
    f.fail(true);
    await assert.rejects(lookup(["p/03100"]));
    f.fail(false);
    assert.ok((await lookup(["p/03100"])).length);
    const city = await reader(f.bucket)(["c/montlucon"]);
    assert.ok(city.length);
    const n = f.reads();
    assert.deepEqual(await reader(f.bucket)(["c/montlucon"]), city);
    assert.equal(n, f.reads());
  },
);
