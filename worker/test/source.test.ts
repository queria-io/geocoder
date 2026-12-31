import { describe, expect, it } from "vitest";

import type { Version } from "../src/data/snapshot";
import type { Store } from "../src/data/objects";

import { cachedStore, filesFor, fromManifest, fromVersion, nameBucket } from "../src/data/source";

describe("fromManifest", () => {
  it("目録からの相対パスにし、無い表は空にする", () => {
    const r = fromManifest("geo/manifest.json", { version: "v1", tables: { town: ["t.parquet"] } });
    expect(r.version).toBe("v1");
    expect(r.tables.town).toEqual(["geo/t.parquet"]);
    expect(r.tables.parcel).toEqual([]);
    expect(r.tables.match_residence_exact).toEqual([]);
  });
});

describe("fromVersion", () => {
  const version = (tables: Record<string, object[]>) =>
    ({
      commit: "01a196c3-445e-72dd-a258-2c4a98588ebd",
      created: "2026-11-01T11:04:40Z",
      manifest: {
        resources: Object.entries(tables).map(([name, files]) => ({
          name,
          schema: { fields: [{ name: "land_id", "fdl:id": 3, "fdl:type": "string" }] },
          "fdl:files": files,
        })),
      },
    }) as unknown as Version;
  const parcel = (files: object[]) => version({ "address.parcels": files });

  it("FDL の目録から表ごとのキーを作る", () => {
    const v = parcel([{ path: "tables/p1.parquet" }, { path: "tables/p2.parquet" }]);
    const r = fromVersion("root/", v);
    expect(r.version).toBe("geocoder-20261101-01a196c3");
    expect(r.tables.parcel).toEqual(["root/tables/p1.parquet", "root/tables/p2.parquet"]);
    expect(r.tables.town).toEqual([]);
  });

  it("住居番号の補完用ファイルは通常の番号索引と別に、市区町村ごとに選ぶ", () => {
    const path = "tables/index_residence_exact/local_government_code=131148/0.parquet";
    const r = fromVersion("root/", version({ "address.index_residence_exact": [{ path }] }));
    expect(r.tables.match_number).toEqual([]);
    expect(filesFor(r.tables.match_residence_exact, { local_government_code: "131148" })).toEqual([
      "root/" + path,
    ]);
    expect(filesFor(r.tables.match_residence_exact, { local_government_code: "131016" })).toEqual(
      [],
    );
  });

  it("ファイルの大きさ・削除ファイル・列を、キーごとに持つ", () => {
    const deletes = { path: "tables/d.parquet", rows: 1, bytes: 5 };
    const v = parcel([{ path: "tables/p1.parquet", rows: 9, bytes: 1000, deletes }]);
    expect(fromVersion("root/", v).files).toEqual({
      "root/tables/p1.parquet": {
        key: "root/tables/p1.parquet",
        rows: 9,
        bytes: 1000,
        deletes: { key: "root/tables/d.parquet", rows: 1, bytes: 5 },
        columns: [{ id: 3, name: "land_id", type: "string" }],
      },
    });
  });

  it("置き場の外のファイルは読まない", () => {
    expect(() => fromVersion("root/", parcel([{ path: "../p.parquet" }]))).toThrow();
  });
});

describe("filesFor", () => {
  const keys = [
    "geocoder/data/main/parcel/prefecture_code=01/a.parquet",
    "geocoder/data/main/parcel/prefecture_code=13/b.parquet",
    "geocoder/data/main/parcel/prefecture_code=13/c.parquet",
  ];
  const byCity = [
    "d/main/parcel/local_government_code=131016/a.parquet",
    "d/main/parcel/local_government_code=131024/b.parquet",
  ];

  it("都道府県ごとに分けた表は、その都道府県のファイルだけ", () => {
    expect(filesFor(keys, { prefecture_code: "13" })).toEqual(keys.slice(1));
    expect(filesFor(keys, { prefecture_code: "47" })).toEqual([]);
  });

  it("市区町村ごとに分けた表は、その市区町村のファイルだけ", () => {
    expect(filesFor(byCity, { prefecture_code: "13", local_government_code: "131016" })).toEqual(
      byCity.slice(0, 1),
    );
    // 都道府県ごとの表も同じ指定で選べる
    expect(filesFor(keys, { prefecture_code: "13", local_government_code: "131016" })).toEqual(
      keys.slice(1),
    );
  });

  it("分けた列を指定しなければ選ばない", () => {
    expect(filesFor(byCity, { prefecture_code: "13" })).toEqual([]);
  });

  it("知らない列の「列=値/」では選ばない", () => {
    const other = ["x=1/main/parcel/a.parquet", "d/main/parcel/year=2026/b.parquet"];
    expect(filesFor(other, { prefecture_code: "13" })).toEqual(other);
  });

  it("分けていない表は、どの都道府県でも全部", () => {
    expect(filesFor(["town.parquet", "x/town-2.parquet"], { prefecture_code: "13" })).toHaveLength(
      2,
    );
  });

  it("町名の索引の区分は、1 文字目の文字コードを 64 で割った余り", () => {
    // 「天」は U+5929 (22825)
    expect(nameBucket("天神")).toBe("41");
  });
});

describe("cachedStore", () => {
  /** 読んだキーを数える store と、Cache API の代わりの Map */
  const setup = (objects: Record<string, string | null>) => {
    const reads: string[] = [];
    const store: Store = {
      text: async (key) => (reads.push(key), objects[key] ?? null),
      size: async () => null,
      range: async (key, offset, length) => (
        reads.push(`${key}@${offset}`),
        new TextEncoder().encode((objects[key] ?? "").slice(offset, offset + length))
          .buffer as ArrayBuffer
      ),
    };
    const kept = new Map<string, Response>();
    const cache = {
      match: async (url: RequestInfo | URL) => kept.get(String(url))?.clone(),
      put: async (url: RequestInfo | URL, res: Response) => {
        kept.set(String(url), res);
      },
    };
    return { reads, kept, s: cachedStore(store, cache) };
  };

  it("バージョンの一覧と目録は 2 回目から拠点のキャッシュで読む", async () => {
    const { reads, kept, s } = setup({ "datapackage.json": "v1", "commits/v1.json": "{}" });
    for (let i = 0; i < 2; i++) {
      expect(await s.text("datapackage.json")).toBe("v1");
      expect(await s.text("commits/v1.json")).toBe("{}");
    }
    expect(reads).toEqual(["datapackage.json", "commits/v1.json"]);
    const ttl = (key: string) => kept.get(`https://fdl.invalid/object/text/${key}`)?.headers;
    expect(ttl("datapackage.json")?.get("cache-control")).toBe("public, max-age=60");
    expect(ttl("commits/v1.json")?.get("cache-control")).toBe("public, max-age=60");
  });

  it("無い一覧と目録は無いまま置く", async () => {
    const { reads, s } = setup({});
    for (let i = 0; i < 2; i++) {
      expect(await s.text("datapackage.json")).toBeNull();
      expect(await s.text("commits/v1.json")).toBeNull();
    }
    expect(reads).toEqual(["datapackage.json", "commits/v1.json"]);
  });

  it("later を渡すと、キャッシュへの書き込みを待たずに返す", async () => {
    const bytes = new Uint8Array([1]).buffer;
    const store: Store = {
      text: async () => "v1",
      size: async () => null,
      range: async () => bytes,
    };
    const cache = { match: async () => undefined, put: () => new Promise<void>(() => {}) };
    const writes: Promise<unknown>[] = [];
    const s = cachedStore(store, cache, undefined, (p) => void writes.push(p));
    expect(await s.range("data/a.parquet", 0, 1)).toBe(bytes);
    expect(await s.text("refs/heads/main")).toBe("v1");
    expect(writes).toHaveLength(2);
  });

  it("途中で切れて置かれた中身は使わず、読み直して置き直す", async () => {
    const { reads, kept, s } = setup({ "data/a.parquet": "abcdef", "refs/heads/main": "v1" });
    const read = async () => [
      new TextDecoder().decode(await s.range("data/a.parquet", 0, 2)),
      await s.text("refs/heads/main"),
    ];
    await read();
    for (const [url, res] of kept) kept.set(url, new Response("", { headers: res.headers }));
    expect([await read(), await read()]).toEqual([
      ["ab", "v1"],
      ["ab", "v1"],
    ]);
    expect(reads).toHaveLength(4);
  });

  it("Parquet の範囲は範囲ごとに置く", async () => {
    const { reads, s } = setup({ "data/a.parquet": "abcdef" });
    const text = async (offset: number) =>
      new TextDecoder().decode(await s.range("data/a.parquet", offset, 2));
    expect([await text(0), await text(2), await text(0)]).toEqual(["ab", "cd", "ab"]);
    expect(reads).toEqual(["data/a.parquet@0", "data/a.parquet@2"]);
  });
});
