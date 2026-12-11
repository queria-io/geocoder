import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { app } from "../src/index";
import { type KeyCheck, type KeyCheckResult, keyOf, withoutKey } from "../src/keys";

describe("keyOf", () => {
  it("key の問い合わせを先に見て、無ければ Authorization: Bearer を見る", () => {
    expect(keyOf(new Request("https://x.test/v1?key=qa_a"))).toBe("qa_a");
    const bearer = { headers: { Authorization: "Bearer qa_b" } };
    expect(keyOf(new Request("https://x.test/v1", bearer))).toBe("qa_b");
    expect(keyOf(new Request("https://x.test/v1?key=qa_a", bearer))).toBe("qa_a");
    expect(keyOf(new Request("https://x.test/v1"))).toBeNull();
  });

  it("Bearer でない Authorization は、キーなしにせずそのまま渡す", () => {
    const token = { headers: { Authorization: "Token qa_b" } };
    expect(keyOf(new Request("https://x.test/v1", token))).toBe("Token qa_b");
  });

  it("キャッシュの鍵から key を外す", () => {
    expect(withoutKey(new URL("https://x.test/v1?a=1&key=qa_a")).toString()).toBe(
      "https://x.test/v1?a=1",
    );
  });
});

describe("キーの照合", () => {
  const stub = (result: KeyCheckResult) => {
    const seen: KeyCheck[] = [];
    return {
      seen,
      KEYS: {
        check: async (input: KeyCheck) => {
          seen.push(input);
          return result;
        },
      },
    };
  };

  it("照合が断ったら、そのコードと状態で返す", async () => {
    const { seen, KEYS } = stub({
      ok: false,
      status: 403,
      code: "origin_not_allowed",
      message: "no",
    });
    const response = await app.request(
      "/v1/reverse?latitude=35.68&longitude=139.76&key=qa_x",
      { headers: { Origin: "https://a.example", Referer: "https://a.example/map" } },
      { ...env, KEYS },
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: { code: "origin_not_allowed", message: "no" } });
    expect(seen).toEqual([
      {
        api: "geocoder",
        key: "qa_x",
        origin: "https://a.example",
        referer: "https://a.example/map",
        ip: null,
      },
    ]);
  });

  it("照合の Worker が落ちたら、CORS つきの JSON で 502 を返す", async () => {
    const KEYS = {
      check: async (): Promise<KeyCheckResult> => {
        throw new Error("down");
      },
    };
    const response = await app.request(
      "/v1/reverse?latitude=35.68&longitude=139.76",
      {},
      { ...env, KEYS },
    );
    expect(response.status).toBe(502);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await response.json()).toMatchObject({ error: { code: "internal" } });
  });

  it("仕様書は照合しない", async () => {
    const { seen, KEYS } = stub({ ok: false, status: 401, code: "invalid_key", message: "no" });
    const response = await app.request("/openapi.json", {}, { ...env, KEYS });
    expect(response.status).toBe(200);
    expect(seen).toEqual([]);
  });
});
