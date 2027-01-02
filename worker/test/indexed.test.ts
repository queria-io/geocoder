import { env } from "cloudflare:workers";
import { r2Store } from "../src/data/objects";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import files from "virtual:index-fixture";

import { INDEX_PREFIX } from "../src/data/index-prefix";
import { search } from "../src/sdb.generated";

const { current } = search.destination.pin;
const manifest = JSON.parse(new TextDecoder().decode(files["data/manifest.json"]));

/** テストの索引を、sdb deploy と同じ配置で R2 に置いて切り替える */
const deploy = async (revision: string) => {
  const root = `${INDEX_PREFIX}builds/${revision}/`;
  await Promise.all(Object.entries(files).map(([path, data]) => env.DATA.put(root + path, data)));
  await env.DATA.put(`${root}data/manifest.json`, JSON.stringify({ ...manifest, revision }));
  const { sourceVersion } = manifest;
  const selected = { revision, sourceVersion, preload: {}, percent: 100 };
  await env.DATA.put(
    `${INDEX_PREFIX}current/${current}.json`,
    JSON.stringify({ format: 1, versions: [selected] }),
  );
};
const [first, second] = ["1".repeat(64), "2".repeat(64)];

/** isolate が覚えている目録の無い状態から始める */
const load = async () => {
  vi.resetModules();
  return import("../src/data/indexed");
};
const open = async () => {
  const { indexManifest, openIndex } = await load();
  return openIndex(env.DATA, await indexManifest(env.DATA), r2Store(env.DATA, INDEX_PREFIX))().rows;
};

/** 読むたびに 1 回目が失敗するバケット */
const flaky = () => {
  const failed = new Set<string>();
  const get = (path: string, options?: R2GetOptions) => {
    const key = path + JSON.stringify(options);
    if (failed.has(key)) return env.DATA.get(path, options);
    failed.add(key);
    return Promise.reject(new Error("get: We encountered an internal error. (10001)"));
  };
  return { get } as R2Bucket;
};

describe("SDB の索引", () => {
  beforeEach(() => deploy(first));
  afterEach(() => vi.useRealTimers());

  it("ブロックをまたぐ町字の地番を、欠けも混ざりもなく地番の ID の順に返す", async () => {
    const rows = await (await open())("parcel", ["1310160023000"]);
    expect(rows).toHaveLength(9000);
    expect(rows[0]).toMatchObject({ land_number: "1-1", longitude: 139.700001 });
    expect(rows.at(-1)).toMatchObject({ land_number: "9000-1" });
    expect(new Set(rows.map((r) => r.street_address_code))).toEqual(new Set(["1310160023000"]));
  });

  it("市区町村コードと町字 ID の列に戻し、点の無い地番は null のまま返す", async () => {
    expect(await (await open())("parcel", ["1310160024000"])).toEqual([
      expect.objectContaining({
        local_government_code: "131016",
        street_address_id: "0024000",
        land_number: "1",
        longitude: null,
      }),
      expect.objectContaining({ land_number: "1-1", longitude: 139.75 }),
    ]);
  });

  it("町字 1 つの行を返し、無い町字は null を返す", async () => {
    const { indexManifest, openIndex } = await load();
    const { town } = openIndex(
      env.DATA,
      await indexManifest(env.DATA),
      r2Store(env.DATA, INDEX_PREFIX),
    )();
    expect(await town("1310160023002")).toMatchObject({
      local_government_code: "131016",
      street_address_id: "0023002",
      chome: "二丁目",
    });
    expect(await town("1310160099000")).toBeNull();
  });

  it("続くブロックにある複数のキーは、1 回の読み込みで引く", async () => {
    const { indexManifest, openIndex } = await load();
    const store = r2Store(env.DATA, INDEX_PREFIX);
    const range = vi.fn(store.range);
    const read = openIndex(env.DATA, await indexManifest(env.DATA), { range })().rows;
    const rows = await read("parcel", ["1310160023000", "1310160024000"]);
    expect(rows).toHaveLength(9002);
    expect(range).toHaveBeenCalledTimes(1);
  });

  it("R2 の読み込みが 1 回失敗しても、読み直して返す", async () => {
    const { indexManifest, openIndex } = await load();
    const bucket = flaky();
    const read = openIndex(bucket, await indexManifest(bucket), r2Store(bucket, INDEX_PREFIX))()
      .rows;
    expect(await read("town", ["131016"])).toHaveLength(2);
  });

  it("読んだ範囲は isolate に残し、同じブロックを読み直さない", async () => {
    const { indexManifest, openIndex } = await load();
    const store = r2Store(env.DATA, INDEX_PREFIX);
    const range = vi.fn(store.range);
    const read = openIndex(env.DATA, await indexManifest(env.DATA), { range })().rows;
    const once = await read("town", ["131016"]);
    expect(await read("town", ["131016"])).toEqual(once);
    expect(range).toHaveBeenCalledTimes(1);
  });

  it("引く表のブロックの一覧だけを読み、読み終えた一覧は次の問い合わせでも使う", async () => {
    const { indexManifest, openIndex } = await load();
    const get = vi.fn((path: string) => env.DATA.get(path));
    const manifest = await indexManifest(env.DATA);
    const index = openIndex(
      { get } as unknown as R2Bucket,
      manifest,
      r2Store(env.DATA, INDEX_PREFIX),
    );
    const lists = () => get.mock.calls.map(([path]) => path.split("/").at(-3));
    await index().rows("town", ["131016"]);
    expect(lists()).toEqual(["towns"]);
    const next = index();
    await next.rows("town", ["131016"]);
    await next.prepare("parcel", "131016");
    await next.rows("parcel", ["1310160023000"]);
    expect(lists()).toEqual(["towns", "parcels_1"]);
  });

  it("無い町字と、行の無い組の町字は空を返す", async () => {
    const read = await open();
    expect(await read("parcel", ["1310160099000"])).toEqual([]);
    expect(await read("parcel", ["0110110001000"])).toEqual([]);
    expect(await read("match_number", [8])).toEqual([]);
  });

  it("町字・照合の区域・町名の索引を、データセットの表と同じ順に返す (値の無い行が後)", async () => {
    const read = await open();
    const towns = await read("town", ["131016"]);
    expect(towns.map((r) => [r.street_address_id, r.has_chome])).toEqual([
      ["0023001", true],
      ["0023002", true],
    ]);
    const areas = await read("match_area", ["131016"]);
    expect(areas.map((r) => r.street_address_id)).toEqual(["0023001", null]);
    const names = await read("town_name", ["丸の"]);
    expect(names.map((r) => [r.chome, r.numbers])).toEqual([
      [1, [1]],
      [2, [1, 2]],
      [null, null],
    ]);
  });

  it("番号の行を、データセットの表と同じ順に返す (街区だけの行が先)", async () => {
    const read = await open();
    const blocks = await read("rsdtdsp", ["1310160023000"]);
    expect(blocks.map((r) => r.residence_id)).toEqual([null, "001", "002"]);
    const points = await read("match_number", [7]);
    expect(points.map((r) => [r.rank, r.longitude])).toEqual([
      [1, 139.75],
      [1, 139.77],
      [3, 139.76],
    ]);
    expect(await read("match_residence_exact", [7])).toHaveLength(1);
  });

  it("使用中のバージョンを 1 分ごとに確かめる", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { indexManifest } = await load();
    const revision = async () => (await indexManifest(env.DATA)).revision;
    expect(await revision()).toBe(first);
    await deploy(second);
    expect(await revision()).toBe(first);
    vi.setSystemTime(Date.now() + 61_000);
    expect(await revision()).toBe(second);
  });

  it("索引を作ったバージョンの表を読む。固定したバージョンが違えば、固定したほうを読む", async () => {
    const root = "78d98fba-a18d-44e1-b572-6346196f97fb/";
    const pinned = "01a196c3-445e-72dd-a258-000000000000";
    for (const commit of [manifest.sourceVersion, pinned])
      await env.DATA.put(
        `${root}commits/${commit}.json`,
        JSON.stringify({
          $schema: "https://fdl.queria.io/profiles/2/datapackage.json",
          "fdl:id": "01900000-0000-7000-8000-000000000001",
          name: "geocoder",
          "fdl:commit": commit,
          created: "2026-11-01T11:04:40Z",
          resources: [],
        }),
      );
    await load();
    const { dataVersion } = await import("../src/forward");
    const on = { DATA: env.DATA, DATA_SOURCE: root };
    expect(await dataVersion({ ...on, INDEX: env.DATA })).toBe(
      `geocoder-20261101-${manifest.sourceVersion.slice(0, 8)}`,
    );
    expect(await dataVersion({ ...on, INDEX: env.DATA, DATA_PIN: pinned })).toBe(
      `geocoder-20261101-${pinned.slice(0, 8)}`,
    );
  });
});
