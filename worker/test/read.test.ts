import { describe, expect, it } from "vitest";

import type { Located } from "../src/locate/locate";
import { citiesUndecided, heads, read, treeOf, type ReadDeps } from "../src/read";
import type { CityResult } from "../src/repository/types";

const city = (lgCode: string, pref: string, name: string, over: Partial<CityResult> = {}) => ({
  lgCode,
  pref,
  county: null,
  city: name,
  ward: null,
  lon: 0,
  lat: 0,
  population: 1,
  ...over,
});
const CITIES: CityResult[] = [
  city("281000", "兵庫県", "神戸市"),
  city("281018", "兵庫県", "神戸市", { ward: "東灘区" }),
  city("282014", "兵庫県", "姫路市"),
  city("442011", "大分県", "大分市", { population: 5 }),
  city("442046", "大分県", "日田市"),
  city("402052", "福岡県", "飯塚市"),
  city("212202", "岐阜県", "下呂市"),
  city("373249", "香川県", "小豆島町", { county: "小豆郡" }),
];
const FORMERS = [
  { name: "馬瀬村", town_prefix: "馬瀬", lg_code: "212202" },
  { name: "西村", town_prefix: "西村", lg_code: "373249" },
].map((f) => ({ ...f, name_key: "", pref_code: "", share: 1 }));
const tree = treeOf(CITIES, FORMERS);

/** 市区町村ごとの区域と、番号のある区域の番号 */
const AREAS: Record<string, Record<string, string[]>> = {
  "281018": { 住吉宮町: ["1"] },
  "402052": { 大分: ["213"] },
  "212202": { 馬瀬西村: [] },
  "373249": { 西村甲: ["1450"] },
};
const at = (area: string, rest: string, number: string | null): Located => ({
  point: [0, 0],
  area,
  machiazaId: null,
  number:
    number === null
      ? null
      : {
          rank: 1,
          point: [0, 0],
          machiazaId: null,
          pointType: "parcel",
          source: "test",
          parts: [number],
        },
  rest,
  via: { start: 0, skipped: "", dropped: false, added: false, own: true },
});
const deps: ReadDeps = {
  tree,
  names: async () => [],
  locate: async (code, rest) => {
    const area = Object.keys(AREAS[code] ?? {}).find((a) => rest.startsWith(a));
    if (area === undefined) return null;
    const n = /^-?([0-9]+)/.exec(rest.slice(area.length))?.[1];
    return (AREAS[code]?.[area] ?? []).includes(n ?? "")
      ? at(area, "", n ?? null)
      : at(area, rest.slice(area.length), null);
  },
  result: async (r, f) => [{ ...r, matched_address: (r.matched_address ?? "") + (f?.area ?? "") }],
};
const first = async (a: string) => (await read(deps, a))[0]?.matched_address;

describe("heads", () => {
  it("skips text between names until the city is one (a typo in the city name)", () => {
    const h = heads(tree, "兵庫県戸市東灘区住吉宮町");
    expect(h.at(-1)).toMatchObject({ codes: new Set(["281018"]), end: 8, skipped: 2 });
  });
});

describe("read", () => {
  it("does not read part of a prefecture name as a town in another prefecture", async () => {
    const two = treeOf(
      [
        city("022012", "青森県", "青森市"),
        city("023213", "青森県", "鰺ヶ沢町"),
        city("442119", "大分県", "宇佐市"),
      ],
      [],
    );
    const names = async () => [{ name_key: "青森", name: "青森", lg_code: "442119" }];
    const locate: ReadDeps["locate"] = async (code, rest) =>
      code === "442119" && rest.startsWith("青森") ? at("青森", rest.slice(2), null) : null;
    const run = async (a: string) =>
      (await read({ ...deps, tree: two, names, locate }, a)).map((r) => r.ids.lg_code);
    expect(await run("青森県謎市本町1")).toEqual([]);
    expect(await run("青森県鯵ヶ沢町")).toEqual(["023213"]);
    expect(await run("大字青森")).toEqual(["442119"]);
  });

  it("returns every city when only the point's source differs, most populous first", async () => {
    // 市区町村名の無い住所で、同じ町名と番号が 2 つの市にある。片方は優先順の高い点、片方は低い点を持つ
    const two = treeOf(
      [
        city("182010", "福井県", "福井市", { population: 2 }),
        city("292010", "奈良県", "奈良市", { population: 3 }),
      ],
      [],
    );
    const rankOf: Record<string, number> = { "182010": 1, "292010": 5 };
    const hit = await read(
      {
        tree: two,
        names: async (k) =>
          "大和田町".startsWith(k)
            ? ["182010", "292010"].map((c) => ({ name_key: k, name: "大和田町", lg_code: c }))
            : [],
        locate: async (code, rest) => {
          if (!rest.startsWith("大和田町23")) return null;
          const f = at("大和田町", "", "23");
          return { ...f, number: f.number && { ...f.number, rank: rankOf[code] ?? 9 } };
        },
        result: deps.result,
      },
      "大和田町23",
    );
    expect(hit.map((r) => r.ids.lg_code)).toEqual(["292010", "182010"]);
    expect(hit.map((r) => r.candidates)).toEqual([2, 2]);
  });
  it("finds a town written differently from the town name index", async () => {
    const tokyo = treeOf([city("131016", "東京都", "千代田区")], []);
    const names = async (key: string) =>
      key === "丸の" ? [{ name_key: "丸の", name: "丸の内", lg_code: "131016" }] : [];
    const locate: ReadDeps["locate"] = async (_, rest) =>
      rest.startsWith("丸内") ? at("丸内", rest.slice(2), null) : null;
    for (const address of ["丸の内1-9-1", "丸ノ内1-9-1", "東京都丸ノ内1"]) {
      const found = await read({ ...deps, tree: tokyo, names, locate }, address);
      expect(found.map((r) => r.ids.lg_code)).toEqual(["131016"]);
    }
  });

  it("reads the area and number under the city", async () => {
    expect(await first("兵庫県神戸市東灘区住吉宮町1")).toBe("兵庫県神戸市東灘区住吉宮町");
  });
  it("returns the steps it used", async () => {
    const [r] = await read(deps, "兵庫県戸市東灘区住吉宮町1");
    expect(r?.steps).toEqual(["name_skipped"]);
    const [f] = await read(deps, "岐阜県馬瀬村馬瀬西村");
    expect(f?.steps).toEqual(["former_city"]);
    // 住所の頭 (郵便番号) を読み飛ばしても、名前の間を読み飛ばしていなければ name_skipped は付けない
    const [p] = await read(deps, "〒658-0053兵庫県神戸市東灘区住吉宮町1");
    expect(p?.steps).toEqual([]);
  });
  it("skips a street name with a numeral before the town name", async () => {
    // 「四条通」は正規化で「4条通」になる。番号でない数字の後ろの町名も探す
    const kyoto = treeOf([city("261068", "京都府", "京都市", { ward: "下京区" })], []);
    const hit = await read(
      {
        tree: kyoto,
        names: async (k) =>
          "長刀鉾町".startsWith(k) ? [{ name_key: k, name: "長刀鉾町", lg_code: "261068" }] : [],
        locate: async (_c, rest) => (rest.startsWith("長刀鉾町") ? at("長刀鉾町", "", null) : null),
        result: deps.result,
      },
      "四条通烏丸東入長刀鉾町10",
    );
    expect(hit.map((r) => r.ids.lg_code)).toEqual(["261068"]);
  });
  it("looks for a town only right after a street name ends, not inside other text", async () => {
    const kyoto = treeOf([city("261068", "京都府", "京都市", { ward: "下京区" })], []);
    const hit = await read(
      {
        tree: kyoto,
        names: async (k) =>
          "社".startsWith(k) ? [{ name_key: k, name: "社", lg_code: "261068" }] : [],
        locate: async (_c, rest) => (rest.startsWith("社") ? at("社", "", null) : null),
        result: deps.result,
      },
      "株式会社テスト本社ビル3階",
    );
    expect(hit).toEqual([]);
  });
  it("does not search towns nationwide once the city is read by its current name", async () => {
    const looked: string[] = [];
    const hit = await read(
      {
        ...deps,
        names: async (k) => {
          looked.push(k);
          return [];
        },
      },
      "兵庫県姫路市5721-1811",
    );
    expect(hit.map((r) => r.ids.lg_code)).toEqual(["282014"]);
    expect(looked).toEqual([]);
  });
  it("returns the designated city when no ward and no town of its wards is written", async () => {
    const kobe = treeOf(
      [
        city("281000", "兵庫県", "神戸市"),
        city("281018", "兵庫県", "神戸市", { ward: "東灘区" }),
        city("281026", "兵庫県", "神戸市", { ward: "灘区" }),
      ],
      [],
    );
    const got = await read({ ...deps, tree: kobe }, "兵庫県神戸市");
    expect(got.map((r) => r.ids.lg_code)).toEqual(["281000"]);
    expect(await read({ ...deps, tree: kobe, allow: (c) => c !== "281000" }, "神戸市")).toEqual([]);
  });
  it("reads only the cities it is allowed to", async () => {
    const only = await read({ ...deps, allow: (c) => c === "373249" }, "西村甲1450");
    expect(only.map((r) => r.ids.lg_code)).toEqual(["373249"]);
    expect(await read({ ...deps, allow: () => false }, "下呂市馬瀬西村1450")).toEqual([]);
  });
  it("does not skip a city name to reach a town of another city", async () => {
    // 「大分」は飯塚市の町名だが、「県日田市」を読み飛ばさないと番号に届かない
    expect(await first("大分県日田市藤山町213")).toBe("大分県日田市");
  });
  it("does not skip text before a former name that is wholly kept for the town name", async () => {
    // 「西村」は小豆島町の旧村名で町名の頭にも残る。「馬瀬」を読み飛ばして読まない
    expect(await first("下呂市馬瀬西村1450")).toBe("岐阜県下呂市馬瀬西村");
  });
});

describe("旧市区町村名と同じ名前で始まる町字", () => {
  // 新宮町は今の町の名前で、たつの市の旧町名でもある
  const cities = [city("282294", "兵庫県", "たつの市"), city("403482", "福岡県", "新宮町")];
  const formers = [
    {
      name: "新宮町",
      town_prefix: "新宮町",
      lg_code: "282294",
      name_key: "",
      pref_code: "",
      share: 1,
    },
  ];
  const areas = ["新宮町市野保", "市野保"];
  it("一致した長さが同じなら、旧市区町村名の読み替えをしない読み方を採る", async () => {
    const [got] = await read(
      {
        ...deps,
        tree: treeOf(cities, formers),
        locate: async (_, rest) => {
          const hit = areas.find((x) => rest.startsWith(x));
          return hit === undefined ? null : at(hit, "", null);
        },
      },
      "兵庫県たつの市新宮町市野保",
    );
    expect([got?.matched_address, got?.steps]).toEqual(["兵庫県たつの市新宮町市野保", []]);
  });
});

describe("citiesUndecided", () => {
  it("市区町村名が無いか、都道府県までしか書かれていない住所だけ true", () => {
    expect(citiesUndecided(tree, "本町1-1")).toBe(true);
    expect(citiesUndecided(tree, "兵庫県本町1-1")).toBe(true);
    expect(citiesUndecided(tree, "姫路市本町1-1")).toBe(false);
  });
});
