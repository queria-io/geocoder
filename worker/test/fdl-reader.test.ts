// FDL 0.51.0 and bcc0182. Each dataset contains rows 1, 2 and 3 with row 2 deleted.
// The old fixture has only the delete Parquet. The new one has only the Puffin vector.
import { expect, it } from "vitest";
import objects from "./fdl-objects.json";
import { modern } from "./modern";
import { follow } from "../src/data/snapshot";
import type { Store } from "../src/data/objects";
import { readRows, readWhere } from "../src/data/parquet";
import { fromVersion } from "../src/data/source";
import { openFile } from "../src/data/parquet";
it.each(["old", "new", "modern"] as const)(
  "reads %s inventory and excludes the deleted row",
  async (kind) => {
    const fixture = new Map<string, Uint8Array>(
      Object.entries(objects[kind === "old" ? "old" : "new"]).map(([key, value]) => [
        key,
        Uint8Array.from(atob(value), (c) => c.charCodeAt(0)),
      ]),
    );
    const files = kind === "modern" ? await modern(fixture) : fixture;
    const store: Store = {
      text: async (key) => (files.has(key) ? new TextDecoder().decode(files.get(key)) : null),
      size: async (key) => files.get(key)?.length ?? null,
      range: async (key, offset, length) => {
        const bytes = files.get(key);
        if (!bytes) throw Error(key);
        return new Uint8Array(bytes.slice(offset, offset + length)).buffer;
      },
    };
    const { value: resolved } = await follow(store, (v) => fromVersion("", v), "latest", [
      "address.parcels",
    ])(() => {});
    const key = resolved.tables.parcel[0];
    const file = await openFile(store, key, resolved.files[key]);
    const rows = await readRows<{ land_id: bigint }>(file);
    expect(rows.map((r) => Number(r.land_id))).toEqual([1, 3]);
    // フィルター後も、削除した行の位置は元の Parquet 上で参照する。
    expect(await readWhere(file, "land_id", [2, 3], ["land_id"])).toEqual([{ land_id: 3n }]);
    const changed = await openFile(store, key, {
      ...resolved.files[key],
      columns: [{ name: "renamed", id: 1 }],
    });
    expect(await readWhere(changed, "renamed", [2, 3], ["renamed"])).toEqual([{ renamed: 3n }]);
    const descriptor = [...files.keys()].find((k) => k.startsWith("datapackage-"));
    if (!descriptor) throw Error("Fixture manifest missing");
    files.set(descriptor, Uint8Array.of(123, 125));
    await expect(follow(store, (v) => v, "latest", ["address.parcels"])(() => {})).rejects.toThrow(
      /SHA-256/,
    );
  },
  20000,
);
