import { describe, expect, it } from "vitest";

import type { Store, Version } from "@queria-io/fdl";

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
  const record = { id: "01a196c3-445e-72dd-a258-2c4a98588ebd", created_at: "2026-11-01T11:04:40Z" };
  const version = (tables: object) =>
    ({
      config: { fdl: "0.1" },
      record,
      files: { tables },
    }) as unknown as Version;
  const parcel = (files: object[], extra = {}) => ({ "address.parcels": { files, ...extra } });

  it("FDL の tables.json から表ごとのキーを作る", () => {
    const v = version(parcel([{ path: "main/p1.parquet" }, { path: "main/p2.parquet" }]));
    const r = fromVersion("root/", v);
    expect(r.version).toBe("geocoder-20261101-01a196c3");
    expect(r.tables.parcel).toEqual(["root/tables/main/p1.parquet", "root/tables/main/p2.parquet"]);
    expect(r.tables.town).toEqual([]);
  });

  it("住居番号の補完用ファイルは通常の番号索引と別に、市区町村ごとに選ぶ", () => {
    const path = "main/index_residence_exact/local_government_code=131148/0.parquet";
    const r = fromVersion(
      "root/",
      version({
        "address.index_residence_exact": { files: [{ path }] },
      }),
    );
    expect(r.tables.match_number).toEqual([]);
    expect(filesFor(r.tables.match_residence_exact, { local_government_code: "131148" })).toEqual([
      "root/tables/" + path,
    ]);
    expect(filesFor(r.tables.match_residence_exact, { local_government_code: "131016" })).toEqual(
      [],
    );
  });

  it("tables.json にファイルの大きさとフッターの長さがあれば、キーごとに持つ", () => {
    const v = version(
      parcel([
        { path: "main/p1.parquet", bytes: 1000, footer_bytes: 100 },
        { path: "main/p2.parquet" },
      ]),
    );
    expect(fromVersion("root/", v).sizes).toEqual({
      "root/tables/main/p1.parquet": { bytes: 1000, footer: 100 },
    });
  });

  it("削除ファイルや列の改名がある表、置き場の外のファイルは読まない", () => {
    const deletes = { path: "d", rows: 1, bytes: 1 };
    expect(() => fromVersion("root/", version(parcel([{ path: "p", deletes }])))).toThrow();
    const renamed = parcel([], { renamed_columns: true, columns: [] });
    expect(() => fromVersion("root/", version(renamed))).toThrow();
    const outside = parcel([{ path: "../p.parquet" }]);
    expect(() => fromVersion("root/", version(outside))).toThrow();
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

  it("refs とバージョンのファイルは 2 回目から拠点のキャッシュで読む", async () => {
    const { reads, kept, s } = setup({ "refs/heads/main": "v1", "versions/v1/tables.json": "{}" });
    for (let i = 0; i < 2; i++) {
      expect(await s.text("refs/heads/main")).toBe("v1");
      expect(await s.text("versions/v1/tables.json")).toBe("{}");
    }
    expect(reads).toEqual(["refs/heads/main", "versions/v1/tables.json"]);
    const ttl = (key: string) => kept.get(`https://fdl.invalid/object/text/${key}`)?.headers;
    expect(ttl("refs/heads/main")?.get("cache-control")).toBe("public, max-age=60");
    expect(ttl("versions/v1/tables.json")?.get("cache-control")).toBe("public, max-age=86400");
  });

  it("無い expired.json は無いまま置き、無いバージョンのファイルは置かない", async () => {
    const { reads, s } = setup({});
    for (let i = 0; i < 2; i++) {
      expect(await s.text("versions/v1/expired.json")).toBeNull();
      expect(await s.text("versions/v1/version.json")).toBeNull();
    }
    expect(reads).toEqual([
      "versions/v1/expired.json",
      "versions/v1/version.json",
      "versions/v1/version.json",
    ]);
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
