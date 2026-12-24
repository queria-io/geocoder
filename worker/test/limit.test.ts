import { describe, expect, it } from "vitest";

import { limiter, mapLimit } from "../src/limit";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("mapLimit", () => {
  it("同時に limit 件まで処理し、渡した順で返す", async () => {
    let running = 0;
    let most = 0;
    const out = await mapLimit([30, 5, 20, 1, 10, 1], 4, async (ms) => {
      most = Math.max(most, ++running);
      await wait(ms);
      running--;
      return ms * 2;
    });
    expect(out).toEqual([60, 10, 40, 2, 20, 2]);
    expect(most).toBe(4);
  });

  it("空の配列は空で返す", async () => {
    expect(await mapLimit([], 4, async (x) => x)).toEqual([]);
  });

  it("失敗したら投げて、残りは始めない", async () => {
    const started: number[] = [];
    const run = mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
      started.push(n);
      await wait(n);
      if (n === 1) throw new Error("failed");
    });
    await expect(run).rejects.toThrow("failed");
    await wait(20);
    expect(started).toEqual([1, 2]);
  });
});

describe("limiter", () => {
  it("同時に limit 件まで動かし、失敗しても次を動かす", async () => {
    const one = limiter(1);
    let running = 0;
    let most = 0;
    const run = (n: number) =>
      one(async () => {
        most = Math.max(most, ++running);
        await wait(1);
        running--;
        if (n === 1) throw new Error("failed");
        return n;
      });
    const out = await Promise.allSettled([1, 2, 3].map(run));
    expect(out.map((r) => r.status)).toEqual(["rejected", "fulfilled", "fulfilled"]);
    expect(most).toBe(1);
  });
});
