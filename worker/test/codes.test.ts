import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { meshCodes } from "../src/answer";
import { type CodeDeps, type LinkRow, lookupCode, meshCenter, normalizeCode } from "../src/codes";
import type { BasicResult, CityResult } from "../src/repository/types";
import { cityHistory, type CityHistoryRow } from "../src/city_history";

const historyRow = (
  lg_code: string,
  pref_name: string,
  parent_name: string | null,
  name: string,
  current_lg_code: string | null,
  valid_to: string | null = null,
): CityHistoryRow => ({
  lg_code,
  pref_name,
  parent_name,
  name,
  area_kind: "municipality",
  valid_from: "1970-04-01",
  valid_to,
  current_lg_code,
});

const town = (lgCode: string, machiazaId: string, oazaCho: string, lat: number): BasicResult =>
  ({
    lgCode,
    machiazaId,
    pref: "東京都",
    county: null,
    city: "千代田区",
    ward: null,
    kyotoSt: null,
    oazaCho,
    chome: null,
    koaza: null,
    lon: 139.73,
    lat,
  }) as BasicResult;

const link = (
  system: string,
  code: string,
  related_system: string,
  related_code: string,
  share: number | null = null,
): LinkRow => ({ system, code, related_system, related_code, share });

const LINKS = [
  link("machiaza", "1310160001000", "postal_code", "1020094"),
  link("machiaza", "1310160001000", "small_area", "131010100", 1),
  link("machiaza", "1310160001000", "mesh_1km", "53394611", 0.3),
  link("machiaza", "1310160001000", "mesh_1km", "53394621", 0.7),
  link("postal_code", "1020094", "machiaza", "1310160001000"),
  link("mesh_1km", "53394611", "machiaza", "1310160001000", 0.1),
  link("mesh_1km", "53394611", "machiaza", "1310240002000", 0.2),
];

const CITY: CityResult = {
  lgCode: "131016",
  pref: "東京都",
  county: null,
  city: "千代田区",
  ward: null,
  lon: 139.75,
  lat: 35.69,
};

const deps: CodeDeps = {
  links: async (system, code) => LINKS.filter((l) => l.system === system && l.code === code),
  towns: async (lgCodes) =>
    [town("131016", "0001000", "紀尾井町", 35.68), town("131024", "0002000", "銀座", 35.67)].filter(
      (t) => lgCodes.includes(t.lgCode),
    ),
  smallAreas: async (keyCodes) =>
    keyCodes.includes("131010100")
      ? [
          {
            key_code: "131010100",
            city_code: "13101",
            pref_name: "東京都",
            city_name: "千代田区",
            area_name: "紀尾井町",
            lng: 139.736,
            lat: 35.681,
          },
        ]
      : [],
  city: (lgCode) => (lgCode === "131016" ? CITY : undefined),
  history: async () =>
    cityHistory([
      historyRow("131016", "東京都", null, "千代田区", "131016"),
      historyRow("133001", "東京都", null, "旧町", "131016", "2001-04-01"),
    ]),
};

describe("normalizeCode", () => {
  it("郵便番号のハイフンを外す", () => {
    expect(normalizeCode("postal_code", "102-0094")).toBe("1020094");
  });
  it("形が体系と合わなければ null", () => {
    expect(normalizeCode("machiaza", "131016")).toBeNull();
    expect(normalizeCode("small_area", "1310101")).toBeNull();
    expect(normalizeCode("mesh_1km", "5339461")).toBeNull();
  });
});

describe("meshCenter", () => {
  it("3 次メッシュの中心を返す", () => {
    // 53394611 は北緯 35°40′30″〜35°41′、東経 139°45′45″〜139°46′30″
    const c = meshCenter("53394611");
    expect(c).toEqual({ lat: 35.679167, lng: 139.76875 });
    expect(meshCodes(c.lat, c.lng).mesh_1km).toBe("53394611");
  });
});

describe("lookupCode", () => {
  it("町字から郵便番号・小地域・メッシュを、割合の大きい順に返す", async () => {
    const r = await lookupCode(deps, "machiaza", "1310160001000");
    expect(r?.name).toBe("東京都千代田区紀尾井町");
    expect(r?.lg_code).toBe("131016");
    expect(r?.city_code).toBe("13101");
    expect(r?.related.postal_code.map((x) => x.code)).toEqual(["1020094"]);
    expect(r?.related.small_area[0]).toMatchObject({ name: "東京都千代田区紀尾井町", share: 1 });
    expect(r?.related.mesh_1km.map((x) => x.code)).toEqual(["53394621", "53394611"]);
  });

  it("郵便番号は町字が 1 つの市区町村なら、その市区町村のコードを返す", async () => {
    const r = await lookupCode(deps, "postal_code", "1020094");
    expect(r).toMatchObject({ name: null, lat: null, lg_code: "131016", prefecture_code: "13" });
    expect(r?.related.machiaza[0]?.name).toBe("東京都千代田区紀尾井町");
  });

  it("メッシュは中心を点にし、町字が複数の市区町村にまたがれば市区町村のコードは null", async () => {
    const r = await lookupCode(deps, "mesh_1km", "53394611");
    expect(r).toMatchObject({ lat: 35.679167, lg_code: null, prefecture_code: "13" });
    expect(r?.related.machiaza.map((x) => x.code)).toEqual(["1310240002000", "1310160001000"]);
  });

  it("小地域は名前と点、市区町村コードを返す", async () => {
    const r = await lookupCode(deps, "small_area", "131010100");
    expect(r).toMatchObject({ name: "東京都千代田区紀尾井町", lg_code: "131016" });
  });

  it("市区町村は 5 桁でも 6 桁でも引け、対応は返さない", async () => {
    const five = await lookupCode(deps, "city", "13101");
    expect(five).toMatchObject({ name: "東京都千代田区", lg_code: "131016" });
    expect(five?.related.machiaza).toEqual([]);
    expect(await lookupCode(deps, "city", "131016")).toEqual(five && { ...five, code: "131016" });
  });

  it("市区町村は履歴と、区域を引き継いだ旧市区町村を返す", async () => {
    const r = await lookupCode(deps, "city", "131016");
    expect(r?.history).toEqual({
      valid_from: "1970-04-01",
      valid_to: null,
      current: { lg_code: "131016", name: "東京都千代田区" },
      former: [{ lg_code: "133001", name: "東京都旧町", valid_to: "2001-04-01" }],
    });
  });

  it("今は無い市区町村は、履歴の表の名前と引き継ぎ先を返す", async () => {
    const r = await lookupCode(deps, "city", "133001");
    expect(r).toMatchObject({ name: "東京都旧町", lat: null, lg_code: "133001" });
    expect(r?.history?.current).toEqual({ lg_code: "131016", name: "東京都千代田区" });
  });

  it("町字などの体系は履歴を返さない", async () => {
    expect((await lookupCode(deps, "small_area", "131010100"))?.history).toBeNull();
  });

  it("データに無いコードは null", async () => {
    expect(await lookupCode(deps, "postal_code", "9999999")).toBeNull();
    expect(await lookupCode(deps, "machiaza", "1310169999999")).toBeNull();
    expect(await lookupCode(deps, "city", "99999")).toBeNull();
  });
});

describe("/v1/codes", () => {
  const get = async (path: string) => {
    const response = await exports.default.fetch(`https://geocoder.test/v1/codes/${path}`);
    return {
      status: response.status,
      body: (await response.json()) as { error: { code: string; message: string } },
    };
  };

  it("知らない体系は 400", async () => {
    const { status, body } = await get("zipcode/1020094");
    expect(status).toBe(400);
    expect(body.error.code).toBe("invalid_request");
    expect(body.error.message).toContain("postal_code");
  });

  it("コードの形が体系と合わなければ 400", async () => {
    const { status, body } = await get("street_address/131016");
    expect(status).toBe(400);
    expect(body.error.message).toContain("13 桁");
  });

  it("表を読めなければ 502 (この試験の R2 には無い)", async () => {
    const { status, body } = await get("postal_code/1020094");
    expect(status).toBe(502);
    expect(body.error.code).toBe("internal");
  });

  it("GET のほかは 405", async () => {
    const response = await exports.default.fetch("https://geocoder.test/v1/codes/city/13101", {
      method: "POST",
    });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
    expect(await response.json()).toEqual({
      error: { code: "method_not_allowed", message: "GET で呼んでください" },
    });
  });
});
