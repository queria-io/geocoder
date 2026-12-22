import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { lgCodeOf } from "../src/answer";
import { cityCode, cityHistory, type CityHistoryRow, regroup } from "../src/city_history";

const code = (c5: string) => lgCodeOf(c5) ?? "";

const row = (
  c5: string,
  name: string,
  current: string | null,
  over: Partial<CityHistoryRow> = {},
): CityHistoryRow => ({
  lg_code: code(c5),
  pref_name: "秋田県",
  parent_name: null,
  name,
  area_kind: "municipality",
  valid_from: "1970-04-01",
  valid_to: current === c5 ? null : "2005-01-11",
  current_lg_code: current === null ? null : code(current),
  ...over,
});

// 秋田市 (05201) に河辺町 (05362)・雄和町 (05363) が編入。分かれた村と、政令指定都市とその区も置く
const H = cityHistory([
  row("05201", "秋田市", "05201"),
  row("05362", "河辺町", "05201", { parent_name: "河辺郡" }),
  row("05363", "雄和町", "05201", { parent_name: "河辺郡" }),
  row("19341", "上九一色村", null, { pref_name: "山梨県" }),
  row("22130", "浜松市", "22130", { pref_name: "静岡県", area_kind: "designated_city" }),
  row("22131", "中区", "22130", {
    pref_name: "静岡県",
    parent_name: "浜松市",
    area_kind: "ward",
    valid_to: "2024-01-01",
  }),
  row("22138", "中央区", "22130", {
    pref_name: "静岡県",
    parent_name: "浜松市",
    area_kind: "ward",
    valid_to: null,
  }),
]);

describe("cityCode", () => {
  it("5 桁には検査数字を付け、6 桁はそのまま、形が違えば null", () => {
    expect(cityCode("05201")).toBe("052019");
    expect(cityCode("052019")).toBe("052019");
    expect(cityCode("5201")).toBeNull();
  });
});

describe("regroup", () => {
  it("旧町村の値を引き継いだ今の市に足す", () => {
    const out = regroup(H, [
      { code: "05201", values: { population: 300_000 } },
      { code: "05362", values: { population: 9_000 } },
      { code: code("05363"), values: { population: 8_000 } },
    ]);
    expect(out).toEqual({
      ok: true,
      rows: [
        {
          lg_code: "052019",
          name: "秋田県秋田市",
          values: { population: 317_000 },
          from: [code("05201"), code("05362"), code("05363")].sort(),
        },
      ],
      unallocated: [],
    });
  });

  it("足す行のどれかで値が無ければ、その項目は null", () => {
    const out = regroup(H, [
      { code: "05201", values: { population: 300_000, households: 120_000 } },
      { code: "05362", values: { population: 9_000, households: null } },
      { code: "05363", values: { population: 8_000 } },
    ]);
    expect(out.ok && out.rows[0].values).toEqual({ population: 317_000, households: null });
  });

  it("Object.prototype と同じ名前の項目も、無い行があれば null", () => {
    const out = regroup(H, [
      { code: "05201", values: { constructor: 1, toString: 2 } },
      { code: "05362", values: {} },
    ]);
    expect(out.ok && out.rows[0].values).toEqual({ constructor: null, toString: null });
  });

  it("区は市に足す", () => {
    const out = regroup(H, [
      { code: "22131", values: { n: 1 } },
      { code: "22138", values: { n: 2 } },
    ]);
    expect(out.ok && out.rows).toEqual([
      {
        lg_code: code("22130"),
        name: "静岡県浜松市",
        values: { n: 3 },
        from: [code("22131"), code("22138")],
      },
    ]);
  });

  it("データに無いコードと、区域が分かれたコードは unallocated に返す", () => {
    const out = regroup(H, [
      { code: "99999", values: { n: 1 } },
      { code: "19341", values: { n: 1 } },
    ]);
    expect(out).toEqual({
      ok: true,
      rows: [],
      unallocated: [
        { code: "99999", reason: "unknown" },
        { code: "19341", reason: "split" },
      ],
    });
  });

  it("同じ市区町村を 2 度、または政令指定都市とその区を両方渡すとエラー", () => {
    expect(
      regroup(H, [
        { code: "05201", values: {} },
        { code: "052019", values: {} },
      ]).ok,
    ).toBe(false);
    expect(
      regroup(H, [
        { code: "22130", values: {} },
        { code: "22138", values: {} },
      ]).ok,
    ).toBe(false);
    expect(regroup(H, [{ code: "abc", values: {} }]).ok).toBe(false);
    const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`k${i}`, 1]));
    expect(regroup(H, [{ code: "05201", values: many }]).ok).toBe(false);
  });
});

describe("/v1/codes/city/current", () => {
  const post = (body: unknown) =>
    exports.default.fetch("https://geocoder.test/v1/codes/city/current", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("rows の要素にある未定義のキーは 400", async () => {
    const response = await post({ rows: [{ code: "05201", values: { n: 1 }, valuess: {} }] });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_request", message: "Unknown parameter: valuess" },
    });
  });

  it("rows が無ければ 400", async () => {
    expect((await post({ rows: [] })).status).toBe(400);
  });

  it("本文が無ければ、rows の形を伝える 400", async () => {
    const response = await exports.default.fetch("https://geocoder.test/v1/codes/city/current", {
      method: "POST",
    });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { message: string } }).error.message).toMatch(
      /^Pass rows/,
    );
  });

  it("表を読めなければ 500 (この試験の R2 には無い)", async () => {
    const response = await post({ rows: [{ code: "05201", values: { n: 1 } }] });
    expect(response.status).toBe(500);
  });

  it("GET も 405 (コードの形の誤りにしない)", async () => {
    const response = await exports.default.fetch("https://geocoder.test/v1/codes/city/current");
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });

  it("POST のほかは 405", async () => {
    const response = await exports.default.fetch("https://geocoder.test/v1/codes/city/current", {
      method: "PUT",
    });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });
});
