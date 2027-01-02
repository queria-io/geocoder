import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { PbfWriter } from "pbf";

import { app } from "../src/index";
import { contains, resolveAreas, type TilePoint, tilePoint } from "../src/lookup";
// 東京駅の入るタイルにだけ形を置いた PMTiles (test/make-fixture.py)
import fixture from "./fixture.pmtiles";

const BASE = "https://geocoder.test/v1/reverse";

/** z13 のタイル (7276, 3225) の中の位置 (0〜1) を経緯度に戻す */
const at = (fx: number, fy: number) => {
  const n = 2 ** 13;
  const lng = ((7276 + fx) / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (3225 + fy)) / n))) * 180) / Math.PI;
  return `latitude=${lat}&longitude=${lng}`;
};

/** 正方形の区画だけを載せたベクトルタイル (MVT)。from と to はタイルの中の位置 (0〜4096) */
const tileOf = (layer: string, areas: readonly { code: string; from: number; to: number }[]) => {
  const pbf = new PbfWriter();
  const zigzag = (n: number) => (n << 1) ^ (n >> 31);
  pbf.writeMessage(
    3,
    (_, p) => {
      p.writeVarintField(15, 2);
      p.writeStringField(1, layer);
      areas.forEach(({ from, to }, i) => {
        const d = to - from;
        p.writeMessage(
          2,
          (_f, f) => {
            f.writePackedVarint(2, [0, i]);
            f.writeVarintField(3, 3);
            // MoveTo 1 点、LineTo 3 点、ClosePath
            f.writePackedVarint(
              4,
              [9, from, from, 26, d, 0, 0, d, -d, 0]
                .map((n, k) => (k === 0 || k === 3 ? n : zigzag(n)))
                .concat(15),
            );
          },
          null,
        );
      });
      p.writeStringField(3, "code");
      for (const { code } of areas) p.writeMessage(4, (c, v) => v.writeStringField(1, c), code);
      p.writeVarintField(5, 4096);
    },
    null,
  );
  return pbf.finish().slice().buffer;
};

const reverse = async (query: string) => {
  const response = await exports.default.fetch(`${BASE}?${query}`);
  return { status: response.status, body: await response.json() };
};

beforeAll(async () => {
  await env.BUCKET.put(`boundaries/${env.BOUNDARY_TILES_FILE}`, fixture);
});

describe("tilePoint", () => {
  it("東京駅は z13 の (7276, 3225)", () => {
    const t = tilePoint(139.7671, 35.6812, 13);
    expect([t.x, t.y]).toEqual([7276, 3225]);
  });

  it("メルカトルの範囲外の緯度は端のタイルに寄せる", () => {
    // 寄せないと y が負になり、zxyToTileId が日本のタイルの番号を返す
    expect(tilePoint(127.65, 89.87, 13).y).toBe(0);
    expect(tilePoint(127.65, -89.87, 13).y).toBe(2 ** 13 - 1);
  });
});

describe("contains", () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  const hole = [
    { x: 4, y: 4 },
    { x: 6, y: 4 },
    { x: 6, y: 6 },
    { x: 4, y: 6 },
  ];
  it("穴の中は外", () => {
    expect(contains([square, hole], { x: 2, y: 2 })).toBe(true);
    expect(contains([square, hole], { x: 5, y: 5 })).toBe(false);
    expect(contains([square], { x: 11, y: 5 })).toBe(false);
  });
});

describe("resolveAreas", () => {
  // 浜松市中央区。小地域は旧中区 (22131)、市区町村の境界は今の区 (22138)
  const [lng, lat] = [137.7262, 34.7038];
  const square = (code: string) => ({ code, from: 0, to: 4096 });
  const read =
    (small: string | null, cities: readonly { code: string; from: number; to: number }[]) =>
    async ({ z }: TilePoint) =>
      z === 13 && small
        ? tileOf("small_area", [square(small)])
        : z === 12
          ? tileOf("city", cities)
          : null;

  it("小地域の市区町村が再編されていれば、境界の今の市区町村を返す", async () => {
    expect(await resolveAreas(lng, lat, read("221310180", [square("22138")]))).toEqual({
      prefecture_code: "22",
      city_code: "22138",
      estat_small_area_code: "221310180",
      level: "small_area",
    });
  });

  it("小地域の市区町村が今もあれば、境目で境界とずれても小地域に合わせる", async () => {
    const cities = [square("22139"), { code: "22138", from: 0, to: 1 }];
    const areas = await resolveAreas(lng, lat, read("221380180", cities));
    expect(areas.city_code).toBe("22138");
  });

  it("市区町村の境界の外でも、小地域に入れば小地域の市区町村を返す", async () => {
    const areas = await resolveAreas(lng, lat, read("221380180", []));
    expect(areas).toMatchObject({ city_code: "22138", level: "small_area" });
  });
});

describe("/v1/reverse", () => {
  it("町丁目に入る点は 3 つのコードを返す", async () => {
    const { status, body } = await reverse(at(0.25, 0.75));
    expect(status).toBe(200);
    expect(body).toMatchObject({
      local_government_code: "131016",
      small_area_code: "131010010",
      match_level: "small_area",
      source: { dataset: null, version: env.BOUNDARY_TILES_FILE.replace(".pmtiles", "") },
    });
    expect(body).not.toHaveProperty("codes");
  });

  it("include=codes でコードとメッシュを足す", async () => {
    const { body } = await reverse(`${at(0.25, 0.75)}&include=codes`);
    expect(body).toMatchObject({ codes: { prefecture_code: "13", city_code: "13101" } });
  });

  it("include=address は町字の表を読む (この試験の R2 には無いので 500)", async () => {
    const { status } = await reverse(`${at(0.25, 0.75)}&include=address`);
    expect(status).toBe(500);
  });

  it("include=parcel は地番の区画の表を読む (この試験の R2 には無いので 500)", async () => {
    const { status } = await reverse(`${at(0.25, 0.75)}&include=parcel`);
    expect(status).toBe(500);
  });

  it("知らない language は 400", async () => {
    const { status } = await reverse(`${at(0.25, 0.75)}&language=fr`);
    expect(status).toBe(400);
  });

  it("知らない include は 400", async () => {
    const { status } = await reverse(`${at(0.25, 0.75)}&include=parts`);
    expect(status).toBe(400);
  });

  it("町丁目の穴の中は市区町村まで", async () => {
    const { body } = await reverse(at(0.18, 0.18));
    expect(body).toMatchObject({
      local_government_code: "131016",
      small_area_code: null,
      match_level: "city",
    });
  });

  it("町丁目の外 (タイルの右半分) も市区町村まで", async () => {
    const { body } = await reverse(at(0.75, 0.5));
    expect(body).toMatchObject({ local_government_code: "131016", small_area_code: null });
  });

  it("形の無いところは全部 null", async () => {
    const { body } = await reverse("latitude=34.7&longitude=135.5");
    expect(body).toMatchObject({
      local_government_code: null,
      small_area_code: null,
      match_level: null,
      source: { attribution: "" },
    });
  });

  it("緯度と経度を入れ替えると、受ける範囲を示して断る", async () => {
    const res = await app.request("/v1/reverse?latitude=139.76&longitude=35.68", {}, env);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: {
        code: "invalid_request",
        message:
          "Pass latitude as a number from -90 to 90 and longitude as a number from -180 to 180",
      },
    });
  });

  it.each(["", "latitude=35", "latitude=abc&longitude=139", "latitude=95&longitude=139"])(
    "座標がおかしい %s は 400",
    async (q) => {
      const { status } = await reverse(q);
      expect(status).toBe(400);
    },
  );

  it("ほかのパスは 404", async () => {
    const response = await exports.default.fetch("https://geocoder.test/v1/unknown");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "not_found", message: "No such endpoint" },
    });
  });

  it("GET 以外は 405", async () => {
    const response = await exports.default.fetch(BASE, { method: "POST" });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
  });

  it("どこからでも呼べる", async () => {
    const response = await exports.default.fetch(`${BASE}?${at(0.25, 0.75)}`);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});

describe("/v1/forward/batch", () => {
  const post = (body: unknown) =>
    exports.default.fetch("https://geocoder.test/v1/forward/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("26 件以上は 400 で、上限の件数を返す", async () => {
    const response = await post({ addresses: Array.from({ length: 26 }, () => "東京") });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { message: string } }).error.message).toContain(
      "1 to 25 addresses",
    );
  });

  it("本文が無いか、Content-Type が JSON でなければ 400", async () => {
    const url = "https://geocoder.test/v1/forward/batch";
    const body = JSON.stringify({ addresses: ["東京都"] });
    for (const init of [{ body }, {}]) {
      const response = await exports.default.fetch(url, { method: "POST", ...init });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { code: "invalid_request" },
      });
    }
  });

  it("GET は address を繰り返して渡し、26 件以上は 400", async () => {
    const q = Array.from({ length: 26 }, () => "address=%E6%9D%B1%E4%BA%AC").join("&");
    const response = await exports.default.fetch(`https://geocoder.test/v1/forward/batch?${q}`);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { message: string } }).error.message).toContain(
      "1 to 25 addresses",
    );
  });

  it("本文が JSON のオブジェクトでなければ、addresses の渡し方を返す", async () => {
    const response = await post(["東京都"]);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { message: string } }).error.message).toContain(
      "1 to 25 addresses",
    );
  });

  it("単発と一括で 1 件の答えの形 (ForwardItem) を共有する", async () => {
    const doc = (await (
      await exports.default.fetch("https://geocoder.test/openapi.json")
    ).json()) as {
      components: {
        schemas: Record<string, { properties: Record<string, unknown>; allOf?: unknown }>;
      };
    };
    const { BatchResponse, GeocodeResponse } = doc.components.schemas;
    expect(BatchResponse.properties.results).toMatchObject({
      items: { $ref: "#/components/schemas/ForwardItem" },
    });
    expect(JSON.stringify(GeocodeResponse)).toContain("#/components/schemas/ForwardItem");
  });

  it("本文が 1 MiB を超えると 413 で、仕様書にも載せる", async () => {
    const response = await post({ addresses: ["東".repeat(1024 * 1024)] });
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { code: "payload_too_large" } });
    const doc = (await (
      await exports.default.fetch("https://geocoder.test/openapi.json")
    ).json()) as { paths: Record<string, { post: { responses: Record<string, unknown> } }> };
    expect(doc.paths["/v1/forward/batch"].post.responses).toHaveProperty("413");
  });

  it("PUT は 405", async () => {
    const response = await exports.default.fetch("https://geocoder.test/v1/forward/batch", {
      method: "PUT",
    });
    expect(response.status).toBe(405);
  });
});

describe("/", () => {
  it("/ は仕様書へ転送する", async () => {
    const response = await exports.default.fetch("https://geocoder.test/", { redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/docs");
  });
});

describe("/docs", () => {
  it("仕様書を読む HTML を返す", async () => {
    const response = await exports.default.fetch("https://geocoder.test/docs");
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(await response.text()).toContain('data-url="/openapi.json"');
  });
});

describe("/openapi.json", () => {
  it("正引き・一括・逆引き・入力補助・コード変換・郵便番号の順に仕様を返す", async () => {
    const response = await exports.default.fetch("https://geocoder.test/openapi.json");
    const doc = (await response.json()) as {
      paths: Record<string, { get?: { parameters: { name: string }[] } }>;
    };
    expect(Object.keys(doc.paths)).toEqual([
      "/v1/forward",
      "/v1/forward/batch",
      "/v1/reverse",
      "/v1/autocomplete",
      "/v1/codes/{system}/{code}",
      "/v1/codes/city/current",
      "/v1/municipalities",
      "/v1/postal-codes/{postal_code}",
    ]);
    expect(doc.paths["/v1/autocomplete"].get?.parameters).toContainEqual(
      expect.objectContaining({
        name: "session",
        in: "query",
        required: false,
        schema: expect.objectContaining({ pattern: "^[A-Za-z0-9_-]{8,64}$" }),
      }),
    );
    expect(doc.paths["/v1/reverse"].get?.parameters.map((p) => p.name)).not.toContain("session");
  });

  it("正引きと一括変換の市区町村の入力は local_government_code のみ", async () => {
    const response = await exports.default.fetch("https://geocoder.test/openapi.json");
    const doc = (await response.json()) as {
      paths: Record<string, { get: { parameters: { name: string }[] } }>;
      components: { schemas: { BatchRequest: { properties: Record<string, unknown> } } };
    };
    for (const path of ["/v1/forward", "/v1/forward/batch"]) {
      const names = doc.paths[path].get.parameters.map((p) => p.name);
      expect(names).toContain("local_government_code");
      expect(names).not.toContain("city_code");
    }
    const { properties } = doc.components.schemas.BatchRequest;
    expect(properties).toHaveProperty("local_government_code");
    expect(properties).not.toHaveProperty("city_code");
  });

  it("逆引きの住所の距離は distance を必須項目にする", async () => {
    const response = await exports.default.fetch("https://geocoder.test/openapi.json");
    type AddressSchema = { properties: Record<string, unknown>; required: string[] };
    const doc = (await response.json()) as {
      components: { schemas: { ReverseResult: { properties: { address: AddressSchema } } } };
    };
    const { properties, required } = doc.components.schemas.ReverseResult.properties.address;
    expect(properties.distance).toMatchObject({
      type: "number",
      description: expect.stringContaining("メートル"),
    });
    expect(required).toContain("distance");
    expect(properties).not.toHaveProperty("distance_m");
    expect(required).not.toContain("distance_m");
  });

  it("逆引きの latitude・longitude は数値として書く", async () => {
    const response = await exports.default.fetch("https://geocoder.test/openapi.json");
    const doc = (await response.json()) as {
      paths: {
        "/v1/reverse": { get: { parameters: { name: string; schema: { type: string } }[] } };
      };
    };
    const types = doc.paths["/v1/reverse"].get.parameters
      .filter((p) => p.name !== "include")
      .map((p) => [p.name, p.schema.type]);
    expect(types).toEqual([
      ["latitude", "number"],
      ["longitude", "number"],
      ["language", "string"],
    ]);
  });
});

describe("API キーと入力補助の session", () => {
  const check = () =>
    vi.fn(
      async () =>
        ({
          ok: false,
          status: 429,
          code: "rate_limited",
          message: "Too many",
        }) as const,
    );
  const autocomplete = "/v1/autocomplete?address=東京都";

  it("入力補助の session を照合に渡す", async () => {
    const KEYS = { check: check() };
    const res = await app.request(`${autocomplete}&session=abc_1234`, {}, { ...env, KEYS });
    expect(res.status).toBe(429);
    expect(KEYS.check).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ api: "geocoder", session: "abc_1234" }),
    );
  });

  it.each(["a".repeat(7), "a".repeat(65), "abc%211234"])(
    "不正な session (%s) は照合の前に拒否する",
    async (session) => {
      const KEYS = { check: check() };
      const res = await app.request(`${autocomplete}&session=${session}`, {}, { ...env, KEYS });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
      expect(KEYS.check).not.toHaveBeenCalled();
    },
  );

  it("逆引きではキーの照合に session を渡さない", async () => {
    const KEYS = { check: check() };
    const res = await app.request(
      `/v1/reverse?${at(0.25, 0.75)}&session=abc_1234`,
      {},
      { ...env, KEYS },
    );
    expect(res.status).toBe(429);
    expect(KEYS.check).toHaveBeenCalledExactlyOnceWith(
      expect.not.objectContaining({ session: expect.anything() }),
    );
  });
});

describe("/v1/forward", () => {
  it("知らない include や format は 400", async () => {
    const base = "https://geocoder.test/v1/forward?address=%E6%9D%B1%E4%BA%AC";
    expect((await exports.default.fetch(`${base}&include=foo`)).status).toBe(400);
    expect((await exports.default.fetch(`${base}&format=xml`)).status).toBe(400);
  });

  it("include を繰り返すと 400 で、include の渡し方を返す", async () => {
    const response = await exports.default.fetch(
      "https://geocoder.test/v1/forward?address=%E6%9D%B1%E4%BA%AC&include=ids&include=codes",
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        code: "invalid_request",
        message: "Pass include once, as names separated by commas",
      },
    });
  });

  it("未定義のクエリパラメータは 400", async () => {
    const response = await exports.default.fetch(
      "https://geocoder.test/v1/forward?address=%E6%9D%B1%E4%BA%AC&limt=5",
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_request", message: "Unknown parameter: limt" },
    });
  });

  it("limit が範囲外なら 400", async () => {
    const response = await exports.default.fetch(
      "https://geocoder.test/v1/forward?address=%E6%9D%B1%E4%BA%AC&limit=11",
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_request", message: "limit must be an integer from 1 to 10" },
    });
  });

  it("prefecture_code が 2 桁でなければ 400", async () => {
    const response = await exports.default.fetch(
      "https://geocoder.test/v1/forward?address=東京&prefecture_code=1",
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_request", message: "prefecture_code must be 2 digits" },
    });
  });

  it("住所が空なら 400", async () => {
    const response = await exports.default.fetch("https://geocoder.test/v1/forward?address=%20");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_request", message: "Pass address of 1 to 100 characters" },
    });
  });
});
