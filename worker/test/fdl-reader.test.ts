// FDL 0.51.0 and bcc0182. Each dataset contains rows 1, 2 and 3 with row 2 deleted.
// The old fixture has only the delete Parquet. The new one has only the Puffin vector.
import { expect, it } from "vitest";
import objects from "./fdl-objects.json";
import { open, readRows, type Store } from "@queria-io/fdl-files";
import { fromVersion } from "../src/data/source";
import { openFile } from "../src/data/parquet";
it.each(["old", "new"] as const)(
  "reads %s inventory and excludes the deleted row",
  async (kind) => {
    const files = new Map(
      Object.entries(objects[kind]).map(([key, value]) => [
        key,
        Uint8Array.from(atob(value), (c) => c.charCodeAt(0)),
      ]),
    );
    const store: Store = {
      text: async (key) => (files.has(key) ? new TextDecoder().decode(files.get(key)) : null),
      size: async (key) => files.get(key)?.length ?? null,
      range: async (key, offset, length) => {
        const bytes = files.get(key);
        if (!bytes) throw Error(key);
        return bytes.slice(offset, offset + length).buffer;
      },
    };
    const resolved = fromVersion("", await open(store, "latest", ["address.parcels"]));
    const key = resolved.tables.parcel[0];
    const rows = await readRows<{ land_id: bigint }>(
      await openFile(store, key, resolved.files[key]),
    );
    expect(rows.map((r) => Number(r.land_id))).toEqual([1, 3]);
  },
  20000,
);
