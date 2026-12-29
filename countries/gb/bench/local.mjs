import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import { createClient } from "static-db-builder/client";
import { search } from "../src/sdb.generated.ts";
import assert from "node:assert/strict";

export const db = await createClient(search, {
  files: async (path) => Uint8Array.from(readFileSync("public/" + path)).buffer,
  range: async (path, offset, length) => {
    const fd = openSync("public/" + path, "r"),
      bytes = new Uint8Array(length);
    try {
      assert.equal(readSync(fd, bytes, 0, length, offset), length);
    } finally {
      closeSync(fd);
    }
    return bytes.buffer;
  },
});
