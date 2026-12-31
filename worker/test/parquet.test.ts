import { env } from "cloudflare:workers";
import type { ParquetFile } from "../src/data/parquet";
import { r2Store, type Store } from "../src/data/objects";
import { beforeAll, describe, expect, it } from "vitest";

import { boundedFooterCache, openFile, readWhere } from "../src/data/parquet";
// 3 市区町村・行グループ 3 つの town (test/make-parquet-fixture.py)
import fixture from "./fixture-town.parquet";

const KEY = "test/town.parquet";
let table: ParquetFile;
let reads = 0;

/** 読んだ回数を数える store */
const counted = (store: Store): Store => ({
  ...store,
  range: (key, offset, length) => {
    reads++;
    return store.range(key, offset, length);
  },
});

beforeAll(async () => {
  await env.BUCKET.put(KEY, fixture);
  table = await openFile(counted(r2Store(env.BUCKET)), KEY);
});

type Town = { lg_code: string; machiaza_id: string; oaza_cho: string };
const cols = ["machiaza_id", "oaza_cho"];
const readCity = (lgCode: string) => readWhere<Town>(table, "lg_code", [lgCode], cols);

describe("readWhere", () => {
  it("その市区町村の行だけを返す", async () => {
    const rows = await readCity("131024");
    expect(rows).toHaveLength(1000);
    expect(rows[0]).toMatchObject({ lg_code: "131024", machiaza_id: "0000000", oaza_cho: "中0" });
  });

  it("行グループをまたぐ市区町村も全部返す", async () => {
    expect(await readCity("131016")).toHaveLength(3000);
    expect(await readCity("132012")).toHaveLength(2000);
  });

  it("範囲には入るが行の無い lg_code は空", async () => {
    expect(await readCity("131032")).toEqual([]);
  });

  it("範囲の外の lg_code は R2 を読まない", async () => {
    const before = reads;
    expect(await readCity("472018")).toEqual([]);
    expect(reads).toBe(before);
  });

  it("最小・最大で選んだ行グループの行数を数える", async () => {
    const counts: number[] = [];
    await readWhere<Town>(table, "lg_code", ["131024", "132012"], cols, (n) => counts.push(n));
    // 131024 は 2 つ目、132012 は 2 つ目と 3 つ目の行グループに入る
    expect(counts).toEqual([6000 - 2048]);
  });

  it("値をまとめて渡すと、同じ行グループは 1 回だけ読む", async () => {
    const start = reads;
    await readCity("132012");
    const second = reads - start;
    const before = reads;
    const rows = await readWhere<Town>(table, "lg_code", ["131024", "132012"], cols);
    expect(rows).toHaveLength(3000);
    // 131024 は 2 つ目、132012 は 2 つ目と 3 つ目の行グループに入る。2 つ目は 1 回だけ読むので、
    // 132012 だけを読んだときと同じ回数で済む
    expect(reads - before).toBe(second);
  });
});

describe("boundedFooterCache", () => {
  const footer = (n: number) => new ArrayBuffer(n);

  it("drops the footer used least recently when the total goes over the limit", async () => {
    const cache = boundedFooterCache(10);
    await cache.put("a", footer(4));
    await cache.put("b", footer(4));
    await cache.get("a");
    await cache.put("c", footer(4));
    expect(await cache.get("a")).toBeDefined();
    expect(await cache.get("b")).toBeUndefined();
    expect(await cache.get("c")).toBeDefined();
  });

  it("counts a footer put again only once", async () => {
    const cache = boundedFooterCache(8);
    await cache.put("a", footer(4));
    await cache.put("a", footer(4));
    await cache.put("b", footer(4));
    expect(await cache.get("a")).toBeDefined();
    expect(await cache.get("b")).toBeDefined();
  });
});
