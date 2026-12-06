import { afterEach, describe, expect, it, vi } from "vitest";

import { httpBucket } from "../src/data/http";

describe("httpBucket", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("Range を付けて読み、404 は null にする", async () => {
    const seen: Request[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      seen.push(new Request(url, init));
      return url.endsWith("missing")
        ? new Response(null, { status: 404 })
        : new Response("ab", { status: 206, headers: { "Content-Range": "bytes 0-1/10" } });
    });
    const b = httpBucket("https://data.example/");
    expect((await b.head("geocoder/x"))?.size).toBe(10);
    const o = await b.get("geocoder/x", { range: { offset: 0, length: 2 } });
    expect(await o?.text()).toBe("ab");
    expect(await b.get("geocoder/missing")).toBeNull();
    expect(seen[1].url).toBe("https://data.example/geocoder/x");
    expect(seen[1].headers.get("Range")).toBe("bytes=0-1");
  });

  it("Range を付けた読みに 200 (ファイル全体) が返ったら止める", async () => {
    vi.stubGlobal("fetch", async () => new Response("abcdefghij", { status: 200 }));
    const b = httpBucket("https://data.example/");
    await expect(b.get("geocoder/x", { range: { offset: 0, length: 2 } })).rejects.toThrow(
      "without Range",
    );
    expect(await (await b.get("geocoder/x"))?.text()).toBe("abcdefghij");
  });

  it("渡した fetch で読む", async () => {
    const seen: Request[] = [];
    const f = async (url: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Request(url, init));
      return new Response("ab", { status: 206, headers: { "Content-Range": "bytes 0-1/10" } });
    };
    const b = httpBucket("https://data.example/", { fetch: f as typeof fetch });
    await b.get("geocoder/x", { range: { offset: 0, length: 2 } });
    expect(seen[0].url).toBe("https://data.example/geocoder/x");
  });

  it("token を渡すと Authorization: Bearer で名乗る", async () => {
    const seen: Request[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      seen.push(new Request(url, init));
      return new Response("ab", { status: 206, headers: { "Content-Range": "bytes 0-1/10" } });
    });
    await httpBucket("https://data.example/", { token: "qk_x" }).head("geocoder/x");
    await httpBucket("https://data.example/").head("geocoder/x");
    expect(seen.map((r) => r.headers.get("Authorization"))).toEqual(["Bearer qk_x", null]);
  });
});
