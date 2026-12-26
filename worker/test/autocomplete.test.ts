import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import {
  type AutocompleteDeps,
  autocomplete,
  normalizeInput,
  prefixKey,
} from "../src/autocomplete";
import type { CityRow, PrefRow } from "../src/repository/types";
import type { ParcelRow } from "../src/repository/parcel";
import type { RsdtdspRow } from "../src/repository/rsdtdsp";
import type { BasicResult } from "../src/repository/types";

const pref = (prefCode: string, prefName: string): PrefRow => ({
  lgCode: `${prefCode}0000`,
  prefCode,
  prefName,
  lon: 139,
  lat: 35,
});

const city = (
  lgCode: string,
  pref: string,
  name: { county?: string; city: string; ward?: string },
  population: number,
): CityRow => ({
  lgCode,
  prefCode: lgCode.slice(0, 2),
  pref,
  county: name.county ?? null,
  city: name.city,
  ward: name.ward ?? null,
  lon: 139,
  lat: 35,
  population,
});

const town = (
  lgCode: string,
  machiazaId: string,
  oazaCho: string,
  chome: string | null,
  counts: { rsdtdsp?: number; parcel?: number } = {},
): BasicResult =>
  ({
    lgCode,
    machiazaId,
    pref: "東京都",
    county: null,
    city: "千代田区",
    ward: null,
    kyotoSt: null,
    oazaCho,
    chome,
    koaza: null,
    rsdtdspCount: counts.rsdtdsp ?? 0,
    parcelCount: counts.parcel ?? 0,
    postCode: "1020094",
    lon: 139.73,
    lat: 35.68,
  }) as BasicResult;

const block = (machiazaId: string, blk: string): RsdtdspRow => ({
  lg_code: "131016",
  machiaza_id: machiazaId,
  blk_id: blk,
  rsdt_id: null,
  rsdt2_id: null,
  blk_num: blk,
  rsdt_num: null,
  rsdt_num2: null,
  lng: 139.7,
  lat: 35.6,
});

const parcel = (machiazaId: string, n1: string, lat: number | null): ParcelRow => ({
  lg_code: "131016",
  machiaza_id: machiazaId,
  prc_id: `${n1}-${lat}`,
  prc_num1: n1,
  prc_num2: null,
  prc_num3: null,
  lng: lat === null ? null : 139.7,
  lat,
});

const TOWNS = [
  town("131016", "0056000", "紀尾井町", null, { rsdtdsp: 3 }),
  town("131016", "0011001", "丸の内", "一丁目", { rsdtdsp: 1 }),
  town("131016", "0011002", "丸の内", "二丁目"),
  town("131016", "0030000", "番町", null, { parcel: 3 }),
  town("131016", "0040000", "京町本丁", null, { parcel: 3 }),
  town("131016", "0050000", "二十一", null),
  { ...town("132012", "0010000", "番町", null), city: "八王子市" },
  { ...town("132012", "0020000", "府中町", null), city: "八王子市" },
  { ...town("261041", "0010000", "亀屋町", null, { parcel: 1 }), kyotoSt: "烏丸通御池上る" },
  { ...town("261041", "0020000", "亀屋町", null, { parcel: 1 }), kyotoSt: "室町通夷川上る" },
];

const deps: AutocompleteDeps = {
  prefs: [
    pref("01", "北海道"),
    pref("12", "千葉県"),
    pref("13", "東京都"),
    pref("14", "神奈川県"),
    pref("26", "京都府"),
    pref("34", "広島県"),
  ],
  cities: [
    city("131016", "東京都", { city: "千代田区" }, 60000),
    city("132012", "東京都", { city: "八王子市" }, 580000),
    city("133035", "東京都", { county: "西多摩郡", city: "瑞穂町" }, 30000),
    city("141003", "神奈川県", { city: "横浜市" }, 3700000),
    city("141011", "神奈川県", { city: "横浜市", ward: "鶴見区" }, 290000),
    city("141020", "神奈川県", { city: "横浜市", ward: "神奈川区" }, 240000),
    city("132063", "東京都", { city: "府中市" }, 50000),
    city("342084", "広島県", { city: "府中市" }, 37000),
    city("261041", "京都府", { city: "京都市", ward: "中京区" }, 110000),
    city("122246", "千葉県", { city: "鎌ケ谷市" }, 100000),
    city("014036", "北海道", { county: "古宇郡", city: "泊村" }, 1500),
    city("016969", "北海道", { county: "国後郡", city: "泊村" }, 0),
  ],
  towns: async (lgCode) => TOWNS.filter((t) => t.lgCode === lgCode),
  blocks: async (_, m) =>
    m === "0056000" ? [block(m, "10"), block(m, "2"), block(m, "1")] : [block(m, "1")],
  parcels: async (_, m) => [parcel(m, "5", 35.1), parcel(m, "5", 35.3), parcel(m, "12", null)],
  townNames: async (key) =>
    TOWNS.map((t) => ({
      name_key: t.oazaCho?.slice(0, 2) ?? "",
      name: t.oazaCho ?? "",
      lg_code: t.lgCode,
    })).filter((r) => r.name_key === key),
};

const run = async (input: string, limit = 10) =>
  (await autocomplete(deps, input, limit)).map((s) => `${s.level}:${s.address}`);

describe("normalizeInput", () => {
  it("全角の英数字を半角にし、空白と頭の郵便番号を外す", () => {
    expect(normalizeInput("〒102-0094 東京都 千代田区 紀尾井町１")).toBe("東京都千代田区紀尾井町1");
    expect(normalizeInput("102ー0094東京都")).toBe("東京都");
  });

  it("keeps optional characters so a name typed halfway still starts its full name", () => {
    expect(prefixKey("丸の")).toBe("丸ノ");
    expect(prefixKey("丸の内一丁目")).toBe("丸ノ内1-");
    expect(prefixKey("大字霞ヶ澤字北")).toBe("霞ケ沢北");
    expect(prefixKey("十字")).toBe("10字");
  });
});

describe("autocomplete", () => {
  it("都道府県の書きかけは都道府県と市区町村を返す", async () => {
    expect(await run("東")).toEqual(["pref:東京都"]);
    expect(await run("京都")).toEqual(["pref:京都府", "city:京都府京都市中京区"]);
  });

  it("都道府県まで書けば、その市区町村を人口の多い順に返す", async () => {
    expect(await run("東京都", 2)).toEqual(["city:東京都八王子市", "city:東京都千代田区"]);
  });

  it("都道府県を省いても市区町村を引ける。郡を省いた名前も照合する", async () => {
    expect(await run("千代")).toEqual(["city:東京都千代田区"]);
    expect(await run("瑞穂")).toEqual(["city:東京都西多摩郡瑞穂町"]);
  });

  it("政令市の名前で止まっていれば区を返す", async () => {
    expect(await run("神奈川県横浜市")).toEqual([
      "city:神奈川県横浜市鶴見区",
      "city:神奈川県横浜市神奈川区",
    ]);
    expect(await run("横浜市鶴")).toEqual(["city:神奈川県横浜市鶴見区"]);
  });

  it("市区町村まで書けば町字を返す。漢数字と丁目の書き方の違いはそろえる", async () => {
    expect(await run("東京都千代田区丸の内")).toEqual([
      "machiaza:東京都千代田区丸の内一丁目",
      "machiaza:東京都千代田区丸の内二丁目",
    ]);
    expect(await run("千代田区丸の内2丁")).toEqual(["machiaza:東京都千代田区丸の内二丁目"]);
  });

  it("町字まで書けば町字と街区符号を数字の順に返す", async () => {
    expect(await run("千代田区紀尾井町")).toEqual([
      "machiaza:東京都千代田区紀尾井町",
      "block:東京都千代田区紀尾井町1番",
      "block:東京都千代田区紀尾井町2番",
      "block:東京都千代田区紀尾井町10番",
    ]);
    expect(await run("千代田区紀尾井町1")).toEqual([
      "block:東京都千代田区紀尾井町1番",
      "block:東京都千代田区紀尾井町10番",
    ]);
    expect(await run("千代田区丸の内一丁目1-")).toEqual(["block:東京都千代田区丸の内一丁目1番"]);
  });

  it("地番の町字は本番を返し、点は同じ本番の筆の平均", async () => {
    const r = await autocomplete(deps, "千代田区番町5", 10);
    expect(r).toEqual([
      expect.objectContaining({
        address: "東京都千代田区番町5番地",
        level: "parcel",
        number: "5",
        machiaza_id: "0030000",
        postal_code: "1020094",
        lat: 35.2,
      }),
    ]);
  });

  it("丁目を - で書いても町字と街区符号を返す", async () => {
    expect(await run("千代田区丸の内1-")).toEqual([
      "machiaza:東京都千代田区丸の内一丁目",
      "block:東京都千代田区丸の内一丁目1番",
    ]);
    expect(await run("千代田区丸の内1-1")).toEqual(["block:東京都千代田区丸の内一丁目1番"]);
  });

  it("「丁」で終わる町字の名前の後に番号を書いても地番を返す", async () => {
    expect(await run("千代田区京町本丁5")).toEqual(["parcel:東京都千代田区京町本丁5番地"]);
    expect(await run("千代田区京町本丁")).toEqual([
      "machiaza:東京都千代田区京町本丁",
      "parcel:東京都千代田区京町本丁5番地",
      "parcel:東京都千代田区京町本丁12番地",
    ]);
  });

  it("書きかけの漢数字でも町字を返す", async () => {
    expect(await run("千代田区二十")).toEqual(["machiaza:東京都千代田区二十一"]);
  });

  it("市区町村の名前の「ヶ」と「ケ」の違いは正規化する", async () => {
    expect(await run("鎌ヶ谷")).toEqual(["city:千葉県鎌ケ谷市"]);
  });

  it("郡を省くと同じ都道府県で同じ名前になる町村は、その町村を返す", async () => {
    expect(await run("北海道泊村")).toEqual(["city:北海道古宇郡泊村", "city:北海道国後郡泊村"]);
  });

  it("都道府県を書かず、複数の都道府県にある市区町村名を書けば、その市区町村を返す", async () => {
    expect(await run("府中市")).toEqual(["city:東京都府中市", "city:広島県府中市"]);
  });

  it("通り名を省いた京都の町字は、同じ名前の町字それぞれの番地を返す", async () => {
    const r = await autocomplete(deps, "京都市中京区亀屋町5", 10);
    expect(r.map((s) => s.machiaza_id)).toEqual(["0010000", "0020000"]);
  });

  it("町字と番地の候補は、/v1/codes に渡せる 13 桁の machiaza_code を持つ", async () => {
    const r = await autocomplete(deps, "京都市中京区亀屋町5", 10);
    expect(r.map((s) => s.machiaza_code)).toEqual(r.map((s) => `${s.lg_code}${s.machiaza_id}`));
    expect(r.every((s) => s.machiaza_code?.length === 13)).toBe(true);
    const [city] = await autocomplete(deps, "府中市", 10);
    expect(city.machiaza_code).toBeNull();
  });

  it("番地の後にも書いてあれば、書いた町字と番地を返す", async () => {
    expect(await run("千代田区紀尾井町1-3")).toEqual([
      "machiaza:東京都千代田区紀尾井町",
      "block:東京都千代田区紀尾井町1番",
    ]);
    expect(await run("千代田区番町5番地2")).toEqual([
      "machiaza:東京都千代田区番町",
      "parcel:東京都千代田区番町5番地",
    ]);
    expect(await run("千代田区紀尾井町1-ビル")).toEqual([
      "machiaza:東京都千代田区紀尾井町",
      "block:東京都千代田区紀尾井町1番",
    ]);
    expect(await run("千代田区紀尾井町1 2階")).toEqual([
      "machiaza:東京都千代田区紀尾井町",
      "block:東京都千代田区紀尾井町1番",
    ]);
    expect(await run("千代田区紀尾井町ビル")).toEqual([]);
  });

  it("市区町村名の無い住所は、町名を持つ市区町村を補って返す", async () => {
    expect(await run("紀尾井町")).toEqual([
      "machiaza:東京都千代田区紀尾井町",
      "block:東京都千代田区紀尾井町1番",
      "block:東京都千代田区紀尾井町2番",
      "block:東京都千代田区紀尾井町10番",
    ]);
    expect(await run("東京都紀尾井")).toEqual(["machiaza:東京都千代田区紀尾井町"]);
    expect(await run("神奈川県紀尾井")).toEqual([]);
  });

  it("市区町村名の無い住所は、数字の町名を漢数字でも算用数字でも補う", async () => {
    const towns = [
      town("131016", "0061000", "十条台", null),
      town("131016", "0062000", "北10条西", null),
    ];
    const numbered: AutocompleteDeps = {
      ...deps,
      towns: async (lgCode) => towns.filter((t) => t.lgCode === lgCode),
      townNames: async (key) =>
        towns
          .map((t) => ({ name: t.oazaCho ?? "", lg_code: t.lgCode }))
          .map((r) => ({ ...r, name_key: r.name.slice(0, 2) }))
          .filter((r) => r.name_key === key),
    };
    const addresses = async (input: string) =>
      (await autocomplete(numbered, input, 10)).map((s) => s.address);
    for (const input of ["十条台", "10条台", "十条"])
      expect(await addresses(input)).toEqual(["東京都千代田区十条台"]);
    for (const input of ["北十条", "北10条"])
      expect(await addresses(input)).toEqual(["東京都千代田区北10条西"]);
  });

  it("市区町村名の無い住所は、市区町村から 1 つずつ順に取り、町字を番地より先に並べる", async () => {
    expect(await run("番町", 3)).toEqual([
      "machiaza:東京都八王子市番町",
      "machiaza:東京都千代田区番町",
      "parcel:東京都千代田区番町5番地",
    ]);
  });

  it("同じ市区町村の同じ町名は、どちらの町字も番地より先に並べる", async () => {
    expect(await run("亀屋町", 3)).toEqual([
      "machiaza:東京都千代田区烏丸通御池上る亀屋町",
      "machiaza:東京都千代田区室町通夷川上る亀屋町",
      "parcel:東京都千代田区烏丸通御池上る亀屋町5番地",
    ]);
  });

  it("市区町村の候補が limit に足りなければ、町名の候補で埋める", async () => {
    expect(await run("府中")).toEqual([
      "city:東京都府中市",
      "city:広島県府中市",
      "machiaza:東京都八王子市府中町",
    ]);
  });
});

describe("max_level", () => {
  const capped = async (input: string, maxLevel: "pref" | "city" | "machiaza") =>
    (await autocomplete(deps, input, 10, maxLevel)).map((s) => `${s.level}:${s.address}`);

  it("machiaza なら番地を返さず、書いた町字を返す", async () => {
    expect(await capped("千代田区紀尾井町", "machiaza")).toEqual([
      "machiaza:東京都千代田区紀尾井町",
    ]);
    expect(await capped("千代田区紀尾井町1-3", "machiaza")).toEqual([
      "machiaza:東京都千代田区紀尾井町",
    ]);
  });

  it("city なら、町字まで書いてあっても市区町村を返す", async () => {
    expect(await capped("東京都千代田区紀尾井町1", "city")).toEqual(["city:東京都千代田区"]);
    expect(await capped("番町", "city")).toEqual(["city:東京都八王子市", "city:東京都千代田区"]);
  });

  it("pref なら都道府県を 1 つずつ返す", async () => {
    expect(await capped("千代田区紀尾井町", "pref")).toEqual(["pref:東京都"]);
    expect(await capped("府中市", "pref")).toEqual(["pref:東京都", "pref:広島県"]);
  });
});

describe("/v1/autocomplete", () => {
  it("max_level が無い値なら 400", async () => {
    const response = await exports.default.fetch(
      "https://geocoder.test/v1/autocomplete?address=%E6%9D%B1&max_level=block",
    );
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { message: string } }).error.message).toContain(
      "max_level",
    );
  });

  it("住所が無ければ 400", async () => {
    const response = await exports.default.fetch("https://geocoder.test/v1/autocomplete");
    expect(response.status).toBe(400);
  });

  it("limit が範囲外なら 400", async () => {
    const response = await exports.default.fetch(
      "https://geocoder.test/v1/autocomplete?address=%E6%9D%B1&limit=21",
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_request", message: "limit must be an integer from 1 to 20" },
    });
  });
});
