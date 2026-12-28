import { describe, expect, it } from "vitest";
import { cityIndex, numbersOf, type MatchAreaRow } from "../src/locate/index";
import { candidates, EMPTY_NUMBERS, locate, remainder, type Numbers } from "../src/locate/locate";
import { norm, numberKey } from "../src/locate/norm";
import { type LocateDeps, withLocated } from "../src/locate/result";
import { emptyIDs, emptyMachiaza, emptySA, type MatchedResult } from "../src/address";
import type { BasicResult } from "../src/repository/types";

describe("norm", () => {
  it("置き換えを調べずに返す名前も、調べたときと同じになる", () => {
    // 空白を足すと、必ず置き換えを調べる
    const chars = Array.from({ length: 0x9fff - 0x2e80 + 1 }, (_, i) =>
      String.fromCodePoint(0x2e80 + i),
    );
    const around = (c: string) => [c, `山${c}川`, `1${c}2`, `甲${c}`, `三${c}五`];
    const changed = chars.flatMap(around).filter((s) => norm(s) !== norm(`${s} `));
    expect(changed).toEqual([]);
  });

  it("漢数字・区切り・省略できる字をそろえる", () => {
    expect(norm("大字三ケ島字二十三番地の四")).toBe("3島23-4");
    expect(norm("霞が関一丁目２番３号")).toBe("霞関1-2-3-");
    expect(norm("１ー２")).toBe("1-2");
  });
  it("旧字体・簡体字・部首の文字は今の字にそろえる", () => {
    expect(norm("蓬萊町")).toBe(norm("蓬莱町"));
    expect(norm("皆與志町")).toBe(norm("皆与志町"));
    expect(norm("吉滨町")).toBe(norm("吉浜町"));
    expect(norm("辰⺒")).toBe(norm("辰巳"));
    expect(norm("大廐")).toBe(norm("大厩"));
    expect(norm("薭田野町")).toBe(norm("稗田野町"));
    expect(norm("鯵ヶ沢町")).toBe(norm("鰺ヶ沢町"));
    expect(norm("諌早市")).toBe(norm("諫早市"));
    expect(norm("塩釜市")).toBe(norm("塩竈市"));
    expect(norm("塩竃市")).toBe(norm("塩竈市"));
    expect(norm("四𥧄")).toBe(norm("四竈"));
    expect(norm("傳燈寺町")).toBe(norm("伝灯寺町"));
    expect(norm("萓田")).toBe(norm("萱田"));
    expect(norm("皷岡")).toBe(norm("鼓岡"));
    expect(norm("下鶯野")).toBe(norm("下鴬野"));
    expect(norm("弥富通")).toBe(norm("彌富通"));
  });
  it("形の似た誤字は正しい字と同じにそろえる", () => {
    expect(norm("鍛治町")).toBe(norm("鍛冶町"));
    expect(norm("祗園町")).toBe(norm("祇園町"));
    expect(norm("高輸")).toBe(norm("高輪"));
    expect(norm("挾間町")).toBe(norm("狭間町"));
    expect(norm("荻町")).not.toBe(norm("萩町"));
  });
  it("数字の間の空白は残し、番号と階数や部屋番号をつなげない", () => {
    expect(norm("紀尾井町１-３　５階")).toBe("紀尾井町1-3 5階");
    expect(norm("紀尾井町一-三 五階")).toBe("紀尾井町1-3 5階");
    expect(norm(" 紀尾井町 １ - ３ ")).toBe("紀尾井町1-3");
    expect(norm("本町 1丁目 2番 3号", true)).toBe("本町1=2-3-");
  });
  it("漢数字の間の「の」は区切り", () => expect(norm("本町三の五")).toBe("本町3-5"));
  it("住所では丁目に印を付けられる", () =>
    expect(norm("松戸字三丁目１７９１番１", true)).toBe("松戸3=1791-1"));
  it("住所に書かれた「=」は丁目の印にしない", () =>
    expect(norm("本町１＝２", true)).toBe("本町1-2"));
  it("数字の間の「ノ」「之」と罫線は、「の」やハイフンと同じ区切り", () => {
    expect(norm("本町１２番地ノ３")).toBe("本町12-3");
    expect(norm("本町12番ノ3")).toBe("本町12-3");
    expect(norm("本町12ノ3")).toBe("本町12-3");
    expect(norm("本町12番地之3")).toBe("本町12-3");
    expect(norm("本町12─3")).toBe("本町12-3");
    expect(norm("本町12━3")).toBe("本町12-3");
    expect(norm("本町12‒3")).toBe("本町12-3");
  });
  it("番号の部分をつなぐ", () => expect(numberKey(["12", null, "３"])).toBe("12-3"));
});

const area = (
  id: number,
  name: string,
  machiaza: string | null,
  pt: [number, number] | null,
  numbering: string | null = null,
): MatchAreaRow => ({
  area_id: id,
  lg_code: "011011",
  machiaza_id: machiaza,
  name,
  numbering_name: numbering,
  own_point: machiaza !== null && pt !== null,
  lng: pt?.[0] ?? null,
  lat: pt?.[1] ?? null,
});

describe("locate", () => {
  it("町字の「頬」と「頰」はどちらの入力でも同じ地番に照合する", () => {
    const index = cityIndex([
      { ...area(1, "日野田頰町", "0666000", [135.81, 34.94]), lg_code: "261092" },
    ]);
    const numbers = numbersOf({
      rsdt: [],
      parcel: [],
      numbers: [
        {
          area_id: 1,
          num: "1-47",
          point_type: "parcel",
          source: "parcel_match",
          rank: 2,
          machiaza_id: "0666000",
          lng: 135.812,
          lat: 34.942,
        },
      ],
    });

    for (const input of ["日野田頬町1-47", "日野田頰町1-47"]) {
      const result = locate(norm(input, true), index.areas, (key) =>
        key === "日野田頬町" ? numbers : EMPTY_NUMBERS,
      );
      expect(result?.machiazaId).toBe("0666000");
      expect(result?.number?.parts).toEqual(["1", "47"]);
      expect(result?.number?.source).toBe("parcel_match");
      expect(result?.point).toEqual([135.812, 34.942]);
    }
  });

  const index = cityIndex([
    area(1, "本町一丁目", "0001001", [140, 40]),
    area(2, "本町", "0001000", [141, 41]),
    area(3, "本町字上野", "0001002", [142, 42], "本町"),
  ]);
  const nums = new Map<string, Numbers>([
    [
      "本町1-",
      numbersOf({
        rsdt: [
          {
            lg_code: "011011",
            machiaza_id: "0001001",
            blk_id: "001",
            rsdt_id: "002",
            rsdt2_id: null,
            blk_num: "2",
            rsdt_num: "3",
            rsdt_num2: null,
            lng: 140.1,
            lat: 40.1,
          },
        ],
        parcel: [],
        numbers: [],
      }),
    ],
    [
      "本町",
      numbersOf({
        rsdt: [],
        parcel: [],
        numbers: [
          {
            area_id: 2,
            num: "10",
            point_type: "parcel",
            source: "abr",
            rank: 1,
            machiaza_id: "0001002",
            lng: 141.5,
            lat: 41.5,
          },
        ],
      }),
    ],
  ]);
  const at = (rest: string, markChome = false) =>
    locate(
      norm(rest, markChome),
      index.areas,
      (k) => nums.get(k) ?? { has: false, points: new Map() },
    );
  const marked = (rest: string) => at(rest, true);

  it("丁目に印を付けても、丁目の区域は同じに引く", () => {
    expect(marked("本町一丁目2番3号")?.point).toEqual([140.1, 40.1]);
  });
  it("住所の末尾の丁目も地番として読まない", () => {
    expect(marked("本町字十丁目")?.number).toBeNull();
  });
  it("番号の後ろに空白をはさんで書いた数字は、番号として読まない", () => {
    const r = marked("本町10 5階");
    expect(r?.number?.parts).toEqual(["10"]);
    expect(r?.rest).toBe(" 5階-");
    expect(marked("本町一丁目2番3 5階")?.point).toEqual([140.1, 40.1]);
  });
  it("数字で終わる区域の名前と番号の間の空白は、区切りとして読む", () => {
    const three = cityIndex([area(4, "東三", "0002000", [143, 43])]);
    const r = locate(norm("東三 10-1", true), three.areas, () => nums.get("本町") as Numbers);
    expect(r?.number?.parts).toEqual(["10"]);
    expect(r?.rest).toBe("-1-");
    expect(r?.via.skipped).toBe("");
  });
  it("区域に無い丁目は地番として読まず、読み飛ばして後ろの番号を引く", () => {
    const r = marked("本町字三丁目10番");
    expect(r?.point).toEqual([141.5, 41.5]);
    expect(r?.number?.parts).toEqual(["10"]);
  });
  it("2 つ目より後ろの丁目と書かれた数字は番号に含めない", () => {
    const row = (num: string, lng: number) => ({
      area_id: 2,
      num,
      point_type: "parcel",
      source: "abr",
      rank: 1,
      machiaza_id: "0001000",
      lng,
      lat: 41,
    });
    const both = numbersOf({
      rsdt: [],
      parcel: [],
      numbers: [row("10", 141.5), row("10-3", 141.7)],
    });
    const r = locate(norm("本町10番3丁目", true), index.areas, (k) =>
      k === "本町" ? both : { has: false, points: new Map() },
    );
    expect(r?.number?.parts).toEqual(["10"]);
  });
  it("頭から読んだ区域に番号の点が無くても、途中から読んだ別の区域の番号を採らない", () => {
    const both = cityIndex([
      area(1, "東本町", "0002000", [140, 40]),
      area(2, "本町", "0001000", [141, 41]),
    ]);
    const five = numbersOf({
      rsdt: [],
      parcel: [],
      numbers: [
        {
          area_id: 2,
          num: "5",
          point_type: "parcel",
          source: "abr",
          rank: 1,
          machiaza_id: "0001000",
          lng: 141.5,
          lat: 41.5,
        },
      ],
    });
    for (const a of ["東本町5", "東本町5番地", "東本町字中5"]) {
      const r = locate(norm(a, true), both.areas, (k) =>
        k === "本町" ? five : { has: false, points: new Map() },
      );
      expect(r?.area).toBe("東本町");
      expect(r?.point).toEqual([140, 40]);
    }
  });
  it("頭から読んだ区域の名前より後ろから始まる区域は、途中から読む", () => {
    const kyoto = cityIndex([
      area(1, "大黒町", "0003000", [140, 40]),
      area(2, "塗師屋町", "0004000", [141, 41]),
    ]);
    const n585 = numbersOf({
      rsdt: [],
      parcel: [],
      numbers: [
        {
          area_id: 2,
          num: "585",
          point_type: "parcel",
          source: "abr",
          rank: 1,
          machiaza_id: "0004000",
          lng: 141.5,
          lat: 41.5,
        },
      ],
    });
    const r = locate(norm("大黒町通正面下ル塗師屋町585", true), kyoto.areas, (k) =>
      k === "塗師屋町" ? n585 : { has: false, points: new Map() },
    );
    expect(r?.point).toEqual([141.5, 41.5]);
  });
  it("頭から区域が読めなければ、途中から読む", () => {
    expect(at("上る本町10")?.point).toEqual([141.5, 41.5]);
  });
  it("読み飛ばす文字が建物名なら、後ろの番号を読まない", () => {
    expect(marked("本町グランドハイツ10")?.number).toBeNull();
    expect(marked("本町コーポ10")?.number).toBeNull();
    expect(marked("本町ABC10")?.number).toBeNull();
    expect(marked("本町字中10")?.number?.parts).toEqual(["10"]);
    expect(marked("本町ソデ山10")?.number?.parts).toEqual(["10"]);
    expect(marked("本町ハケノ山10")?.number?.parts).toEqual(["10"]);
  });
  it("照合の根拠に、読み始めた位置・読み飛ばした文字・甲乙丙丁の扱いを残す", () => {
    expect(at("本町字上野10")?.via).toMatchObject({
      start: 0,
      skipped: "",
      dropped: false,
      added: false,
    });
    expect(marked("本町字三丁目10番")?.via).toMatchObject({ start: 0, skipped: "3-" });
    expect(at("上る本町10")?.via.start).toBeGreaterThan(0);
    expect(at("本町一丁目")?.via).toMatchObject({ own: true });
  });
  it("「町目」も丁目と同じに扱う", () => expect(norm("松戸三町目1791", true)).toBe("松戸3=1791"));
  it("番号まで最も長く当たる点", () => {
    expect(at("本町一丁目2番3号")?.point).toEqual([140.1, 40.1]);
  });
  it("番号が無ければ区域の点", () => {
    expect(at("本町一丁目")?.point).toEqual([140, 40]);
  });
  it("起番でない小字の番号は、地番を振る区域で引く", () => {
    const r = at("本町字上野10");
    expect(r?.point).toEqual([141.5, 41.5]);
    expect(r?.machiazaId).toBe("0001002");
  });
  it("頭の甲乙丙丁の付いた番号に点が無ければ、字を外した番号で引く", () => {
    const r = at("本町甲10");
    expect(r?.point).toEqual([141.5, 41.5]);
    expect(r?.number?.parts).toEqual(["10"]);
    expect(r?.rest).toBe("甲-");
  });
  it("頭の甲乙丙丁の付いた番号に点があれば、字を外した番号より先に採る", () => {
    const row = (num: string, lng: number) => ({
      area_id: 2,
      num,
      point_type: "parcel",
      source: "abr",
      rank: 1,
      machiaza_id: "0001000",
      lng,
      lat: 41,
    });
    const both = numbersOf({
      rsdt: [],
      parcel: [],
      numbers: [row("10", 141.5), row("甲10", 141.7)],
    });
    const r = locate(norm("本町甲10"), index.areas, (k) =>
      k === "本町" ? both : { has: false, points: new Map() },
    );
    expect(r?.point).toEqual([141.7, 41]);
    expect(r?.number?.parts).toEqual(["甲10"]);
  });
  describe("枝番が「イ」「ロ」で始まる地番", () => {
    const row = (num: string, lng: number) => ({
      area_id: 2,
      num,
      point_type: "parcel",
      source: "parcel_match",
      rank: 2,
      machiaza_id: "0001000",
      lng,
      lat: 41,
    });
    const kana = numbersOf({
      rsdt: [],
      parcel: [],
      numbers: [
        row("5117", 141.1),
        row("5117-ロ1", 141.2),
        row("5117-ロ2", 141.3),
        row("4366-イ", 141.4),
        row("4366-ロ", 141.5),
        row("5117-ロ", 141.6),
        row("5117-ロ12", 141.7),
      ],
    });
    const find = (rest: string) =>
      locate(norm(rest), index.areas, (k) =>
        k === "本町" ? kana : { has: false, points: new Map() },
      );
    it("枝番の仮名と数字まで引く", () => {
      expect(find("本町5117番ロ1")?.number?.parts).toEqual(["5117", "ロ1"]);
      expect(find("本町5117-ロ2")?.point).toEqual([141.3, 41]);
      expect(find("本町4366番地イ")?.point).toEqual([141.4, 41]);
      expect(find("本町4366-ロ")?.point).toEqual([141.5, 41]);
    });
    it("半角の「ｲ」「ﾛ」も全角と同じに引く", () =>
      expect(find("本町5117-ﾛ1")?.point).toEqual([141.2, 41]));
    it("枝番の無い地番は親番の点にとどめ、ほかの枝番を採らない", () =>
      expect(find("本町5117-ハ1")?.number?.parts).toEqual(["5117"]));
    it("片仮名が続くものは建物名とみて、枝番として読まない", () => {
      const r = find("本町5117-ロイヤルハイツ");
      expect(r?.number?.parts).toEqual(["5117"]);
    });
    it("ロ・ロ1・ロ12 があるとき、それぞれの筆を引く", () => {
      expect(find("本町5117-ロ")?.point).toEqual([141.6, 41]);
      expect(find("本町5117-ロ1")?.point).toEqual([141.2, 41]);
      expect(find("本町5117-ロ12")?.point).toEqual([141.7, 41]);
    });
    it("建物名が続くとき、短い別の枝番に戻って引かない", () => {
      expect(find("本町5117-ロ12マンション")?.number?.parts).toEqual(["5117"]);
      expect(find("本町5117-ロ1マンション")?.number?.parts).toEqual(["5117"]);
    });
  });
  it("別の甲乙丙丁の付いた同じ番号があっても、字の無い番号は字を外して引く", () => {
    const row = (num: string, lng: number) => ({
      area_id: 2,
      num,
      point_type: "parcel",
      source: "abr",
      rank: 1,
      machiaza_id: "0001000",
      lng,
      lat: 41,
    });
    const both = numbersOf({
      rsdt: [],
      parcel: [],
      numbers: [row("10", 141.5), row("乙10", 141.7)],
    });
    const r = locate(norm("本町甲10"), index.areas, (k) =>
      k === "本町" ? both : { has: false, points: new Map() },
    );
    expect(r?.point).toEqual([141.5, 41]);
  });
  it("番号に甲乙丙丁が書かれていなければ、甲乙丙丁の付いた番号をすべて候補にする", () => {
    const row = (num: string, lng: number) => ({
      area_id: 2,
      num,
      point_type: "parcel",
      source: "abr",
      rank: 1,
      machiaza_id: "0001000",
      lng,
      lat: 41,
    });
    const both = numbersOf({
      rsdt: [],
      parcel: [],
      numbers: [row("甲10", 141.5), row("丙10", 141.7)],
    });
    const r = locate(norm("本町10"), index.areas, (k) =>
      k === "本町" ? both : { has: false, points: new Map() },
    );
    expect([r?.number?.parts, ...(r?.others ?? []).map((o) => o.number?.parts)]).toEqual([
      ["甲10"],
      ["丙10"],
    ]);
    expect(r?.rest).toBe("-");
  });
  it("読み飛ばす区域の名前と地番を振る区域を、番号を読む候補にする", () => {
    expect(candidates(norm("本町字上野10"), index.areas)).toContain("本町");
  });
  it("丁目と書かれた数字しか無ければ、番号を読む候補にしない", () => {
    expect(candidates(norm("本町字三丁目", true), index.areas)).not.toContain("本町");
    expect(candidates(norm("本町字三丁目10番", true), index.areas)).toContain("本町");
  });
});

describe("名前の無い区域", () => {
  // 町字の無い市区町村。名前の無い区域 (市区町村そのもの) と、起番の小字「東山」
  const index = cityIndex([area(1, "", null, [140, 40]), area(2, "東山", "0000001", [141, 41])]);
  const row = (id: number, num: string, lng: number) => ({
    area_id: id,
    num,
    point_type: "parcel",
    source: "abr",
    rank: 1,
    machiaza_id: null,
    lng,
    lat: 40,
  });
  const nums = new Map<string, Numbers>([
    ["", numbersOf({ rsdt: [], parcel: [], numbers: [row(1, "123", 140.5)] })],
    ["東山", numbersOf({ rsdt: [], parcel: [], numbers: [row(2, "123", 141.5)] })],
  ]);
  const at = (rest: string) =>
    locate(norm(rest, true), index.areas, (k) => nums.get(k) ?? EMPTY_NUMBERS);

  it("市区町村名のすぐ後ろの番号を引く", () => {
    expect(at("123")?.point).toEqual([140.5, 40]);
  });
  it("文字を読み飛ばして番号を引かず、途中から読む区域を試す", () => {
    expect(at("上東山123")?.point).toEqual([141.5, 40]);
  });
  it("番号が無ければ名前の無い区域の点を返さない", () => {
    expect(at("")).toBeNull();
    expect(at("未知")).toBeNull();
  });
});

describe("numbersOf", () => {
  it("点の無い地番は、親の番号の点で照合する", () => {
    const parcel = (prc_id: string, n2: string | null, pt: [number, number] | null) => ({
      lg_code: "011011",
      machiaza_id: "0001000",
      prc_id,
      prc_num1: "45",
      prc_num2: n2,
      prc_num3: null,
      lng: pt?.[0] ?? null,
      lat: pt?.[1] ?? null,
    });
    const n = numbersOf({
      rsdt: [],
      parcel: [parcel("1", "11", null), parcel("2", "12", [141.9, 41.9])],
      numbers: [
        {
          area_id: 2,
          num: "45",
          point_type: "parcel_parent",
          source: "isj",
          rank: 4,
          machiaza_id: "0001000",
          lng: 141.5,
          lat: 41.5,
        },
      ],
    });
    const p = n.points.get("45-11");
    expect(p?.point).toEqual([141.5, 41.5]);
    expect(p?.parts).toEqual(["45", "11"]);
    expect(p?.ids).toEqual({ prc_id: "1" });
    expect(p?.parent?.parts).toEqual(["45"]);
    expect(n.points.get("45-12")?.parent).toBeUndefined();
  });
  it("別の町字の親の番号の点は使わない", () => {
    const n = numbersOf({
      rsdt: [],
      parcel: [
        {
          lg_code: "011011",
          machiaza_id: "0002000",
          prc_id: "1",
          prc_num1: "45",
          prc_num2: "11",
          prc_num3: null,
          lng: null,
          lat: null,
        },
        {
          lg_code: "011011",
          machiaza_id: "0001000",
          prc_id: "2",
          prc_num1: "45",
          prc_num2: null,
          prc_num3: null,
          lng: 141.5,
          lat: 41.5,
        },
      ],
      numbers: [],
    });
    expect(n.points.get("45-11")).toBeUndefined();
  });
  it("親の番号の点を使った地番より、同じ番号の自前の点を先に採る", () => {
    const prc = (mid: string, id: string, n2: string | null, pt: [number, number] | null) => ({
      lg_code: "011011",
      machiaza_id: mid,
      prc_id: id,
      prc_num1: "45",
      prc_num2: n2,
      prc_num3: null,
      lng: pt?.[0] ?? null,
      lat: pt?.[1] ?? null,
    });
    const index = cityIndex([
      area(2, "本町", "0001000", [141, 41]),
      area(3, "本町字上野", "0001002", [142, 42], "本町"),
    ]);
    const nums = new Map<string, Numbers>([
      [
        norm("本町字上野"),
        numbersOf({
          rsdt: [],
          parcel: [prc("0001002", "k1", null, [142.5, 42.5]), prc("0001002", "k2", "11", null)],
          numbers: [],
        }),
      ],
      [
        norm("本町"),
        numbersOf({ rsdt: [], parcel: [prc("0001000", "o1", "11", [141.5, 41.5])], numbers: [] }),
      ],
    ]);
    const r = locate(
      norm("本町字上野45-11", true),
      index.areas,
      (k) => nums.get(k) ?? EMPTY_NUMBERS,
    );
    expect(r?.point).toEqual([141.5, 41.5]);
    expect(r?.number?.parent).toBeUndefined();
  });
  it("住居表示の区域では、同じ番号の地番より住居表示の点を採る", () => {
    const n = numbersOf({
      rsdt: [
        {
          lg_code: "011011",
          machiaza_id: "0001001",
          blk_id: "001",
          rsdt_id: "002",
          rsdt2_id: null,
          blk_num: "2",
          rsdt_num: "3",
          rsdt_num2: null,
          lng: 140.1,
          lat: 40.1,
        },
      ],
      parcel: [
        {
          lg_code: "011011",
          machiaza_id: "0001001",
          prc_id: "000020000300000",
          prc_num1: "2",
          prc_num2: "3",
          prc_num3: null,
          lng: 140.9,
          lat: 40.9,
        },
      ],
      numbers: [],
    });
    expect(n.points.get("2-3")?.point).toEqual([140.1, 40.1]);
  });
});

describe("remainder", () => {
  it("市区町村名より後ろ", () =>
    expect(
      remainder("北海道札幌市中央区本町1-2", {
        pref: "北海道",
        county: null,
        city: "札幌市",
        ward: "中央区",
      }),
    ).toBe("本町1-2"));
});

describe("丁目を省いた大字・町", () => {
  // 学園南は丁目の町字だけが ABR にあり、丁目を省いた区域は大字・町の頭 4 桁に 000 を付けた町字 ID と
  // 丁目の点の平均を持つ
  const rows = [
    area(2, "学園南", "0051000", [140.08, 36.08]),
    area(3, "学園南1丁目", "0051001", [140.07, 36.07]),
    area(4, "学園南3丁目", "0051003", [140.09, 36.09]),
  ].map((r) => (r.machiaza_id === "0051000" ? { ...r, own_point: false } : r));
  const index = cityIndex(rows);

  it("丁目を省いた町名は大字・町の区域に当てる", () => {
    const found = locate("学園南", index.areas, () => EMPTY_NUMBERS);
    expect([found?.area, found?.machiazaId, found?.point]).toEqual([
      "学園南",
      "0051000",
      [140.08, 36.08],
    ]);
  });

  it("丁目まで書けば丁目の町字に当てる", () =>
    expect(locate(norm("学園南3丁目", true), index.areas, () => EMPTY_NUMBERS)?.machiazaId).toBe(
      "0051003",
    ));

  const city = {
    lgCode: "011011",
    pref: "茨城県",
    county: null,
    city: "つくば市",
    ward: null,
    lon: 140,
    lat: 36,
  };
  const deps: LocateDeps = {
    index: async () => index,
    numbers: async () => [],
    rsdt: async () => [],
    parcels: async () => [],
    town: async () => null,
    city: () => city,
  };
  const r: MatchedResult = {
    matched_address: "茨城県つくば市",
    unmatched_address: ["学園南"],
    match_level: "city",
    score: 1,
    ids: { ...emptyIDs(), lg_code: "011011" },
    structured_address: { ...emptySA(), pref: "茨城県", city: "つくば市" },
    coordinates: null,
    machiaza: emptyMachiaza(),
  };
  it("答えは町字 (machiaza) の段で、大字・町の名前を表記に入れる", async () => {
    const [got] = await withLocated(r, "つくば市学園南", deps);
    expect([
      got.match_level,
      got.matched_address,
      got.ids.machiaza_id,
      got.structured_address.oaza_cho,
      got.unmatched_address,
      got.evidence_point?.point_type,
    ]).toEqual(["machiaza", "茨城県つくば市学園南", "0051000", "学園南", null, "machiaza_derived"]);
  });

  it("番号の後ろの空白は、照合できなかった部分に残さない", async () => {
    const numbers = async (_: string, ids: readonly number[]) =>
      ids.map((area_id) => ({
        area_id,
        num: "3",
        point_type: "parcel",
        source: "isj",
        rank: 1,
        machiaza_id: "0051001",
        lng: 140.1,
        lat: 36.1,
      }));
    const town = async (_: string, machiazaId: string) =>
      ({ machiazaId, oazaCho: "学園南" }) as BasicResult;
    const [got] = await withLocated(r, "つくば市学園南3 5階", { ...deps, numbers, town });
    expect(got.structured_address.prc_num1).toBe("3");
    expect(got.unmatched_address).toEqual(["5階"]);
  });

  it("同じ市区町村と住所の残りは、問い合わせの中で 1 回だけ照合する", async () => {
    let reads = 0;
    const counted: LocateDeps = {
      ...deps,
      rsdt: async () => {
        reads += 1;
        return [];
      },
      memo: new Map(),
    };
    const first = await withLocated(r, "茨城県つくば市学園南3-5", counted);
    const second = await withLocated(r, "学園南3-5", counted);
    expect(reads).toBe(1);
    expect(second).toEqual(first);
  });

  it("同じ区域の番号は、住所の残りが違っても問い合わせの中で 1 回だけ読む", async () => {
    const read: string[] = [];
    const counted: LocateDeps = {
      ...deps,
      rsdt: async (_, ids) => {
        read.push(...ids);
        return [];
      },
      areaNumbers: new Map(),
    };
    const addresses = ["つくば市学園南3-5", "つくば市学園南3-6", "つくば市学園南3-7"];
    const got = await Promise.all(addresses.map((a) => withLocated(r, a, counted)));
    expect(read.length).toBeGreaterThan(0);
    expect(new Set(read).size).toBe(read.length);
    expect(got).toEqual(await Promise.all(addresses.map((a) => withLocated(r, a, deps))));
  });

  it("町字の表に行の無い丁目の町字は、大字・町の名前にしない", async () => {
    const [got] = await withLocated(r, "つくば市学園南3丁目", deps);
    expect([got.match_level, got.structured_address.oaza_cho]).toEqual(["city", null]);
  });
});

describe("街区符号の無い住居番号", () => {
  const row = {
    lg_code: "011011",
    machiaza_id: "0001000",
    blk_id: "000",
    rsdt_id: "012",
    rsdt2_id: null,
    blk_num: null,
    rsdt_num: "12",
    rsdt_num2: null,
    lng: 140.1,
    lat: 40.1,
  };
  const deps: LocateDeps = {
    index: async () => cityIndex([area(1, "駅前通", "0001000", [140, 40])]),
    numbers: async () => [],
    rsdt: async () => [row, { ...row, rsdt2_id: "003", rsdt_num2: "3", lng: 140.2 }],
    parcels: async () => [],
    town: async (_, machiazaId) => ({ machiazaId, oazaCho: "駅前通" }) as BasicResult,
    city: () => ({
      lgCode: "011011",
      pref: "北海道",
      county: null,
      city: "札幌市",
      ward: null,
      lon: 141,
      lat: 43,
    }),
  };
  const r: MatchedResult = {
    matched_address: "北海道札幌市",
    unmatched_address: null,
    match_level: "city",
    score: 1,
    ids: { ...emptyIDs(), lg_code: "011011" },
    structured_address: { ...emptySA(), pref: "北海道", city: "札幌市" },
    coordinates: null,
    machiaza: emptyMachiaza(),
  };

  it.each([
    ["駅前通12", "北海道札幌市駅前通12", [null, "12", null], 140.1],
    ["駅前通12-3", "北海道札幌市駅前通12-3", [null, "12", "3"], 140.2],
  ])("%s の番号を街区符号ではなく住居番号に入れる", async (rest, address, numbers, lng) => {
    const [got] = await withLocated(r, `札幌市${rest}`, deps);
    const sa = got.structured_address;
    expect(got.matched_address).toBe(address);
    expect(got.match_level).toBe("rsdtdsp_rsdt");
    expect([sa.blk_num, sa.rsdt_num, sa.rsdt_num2]).toEqual(numbers);
    expect(got.coordinates?.[0]).toBe(lng);
  });
});

describe("自前の点の無い町字", () => {
  const derived = (r: MatchAreaRow): MatchAreaRow => ({ ...r, own_point: false });
  const index = cityIndex([
    area(1, "中", "0001000", [140, 36]),
    derived(area(2, "中貫町", "0002000", [140.1, 36.1])),
    area(3, "中貫町南原", "0002101", null),
    area(4, "青葉台", "0003000", null),
    area(5, "中貫町北山", null, null),
  ]);
  const at = (rest: string) => locate(norm(rest, true), index.areas, () => EMPTY_NUMBERS);

  it("ほかの点から求めた点があれば、名前の頭が同じ別の町字の自前の点より先に使う", () =>
    expect(at("中貫町")).toMatchObject({
      area: "中貫町",
      point: [140.1, 36.1],
      via: { own: false },
    }));
  it("点が無ければ、町字はそのままにして、名前の頭が一致する最も長い区域の点を使う", () =>
    expect(at("中貫町字南原")).toMatchObject({
      machiazaId: "0002101",
      point: [140.1, 36.1],
      rest: "-",
      via: { own: false },
    }));
  it("どこにも点が無くても、町字まで照合する", () =>
    expect(at("青葉台")).toMatchObject({ machiazaId: "0003000", point: null }));
  it("町字に結び付かない区域は、点を取った区域までの照合にし、残りの名前を照合できなかった部分に残す", () =>
    expect(at("中貫町字北山")).toMatchObject({ area: "中貫町", rest: "北山-" }));

  it("答えの座標の段は、点を取った段にする", async () => {
    const town = (machiazaId: string, oazaCho: string, koaza: string | null) =>
      ({ machiazaId, oazaCho, koaza, chome: null }) as BasicResult;
    const deps: LocateDeps = {
      index: async () => index,
      numbers: async () => [],
      rsdt: async () => [],
      parcels: async () => [],
      town: async (_, id) =>
        id === "0003000" ? town(id, "青葉台", null) : town(id, "中貫町", "字南原"),
      city: () => ({
        lgCode: "011011",
        pref: "茨城県",
        county: null,
        city: "つくば市",
        ward: null,
        lon: 141,
        lat: 37,
      }),
    };
    const r: MatchedResult = {
      matched_address: "茨城県つくば市",
      unmatched_address: null,
      match_level: "city",
      score: 1,
      ids: { ...emptyIDs(), lg_code: "011011" },
      structured_address: { ...emptySA(), pref: "茨城県", city: "つくば市" },
      coordinates: null,
      machiaza: emptyMachiaza(),
    };
    const answer = async (address: string) => {
      const [x] = await withLocated(r, address, deps);
      return [x.match_level, x.coordinate_level, x.coordinates, x.evidence_point?.point_type];
    };
    expect(await answer("つくば市中貫町字南原")).toEqual([
      "machiaza_detail",
      "machiaza",
      [140.1, 36.1],
      "machiaza_derived",
    ]);
    expect(await answer("つくば市青葉台")).toEqual(["machiaza", "city", [141, 37], "city"]);
  });
});

describe("推定位置 (estimated_parcels) の地番の点", () => {
  // 住居表示を実施していない町字。ABR の地番の表に「45-11」の行はあるが点が無く、推定位置の点だけがある
  const parcel = {
    lg_code: "011011",
    machiaza_id: "0001001",
    prc_id: "000450001100000",
    prc_num1: "45",
    prc_num2: "11",
    prc_num3: null,
    lng: null,
    lat: null,
  };
  const estimated = {
    area_id: 1,
    num: "45-11",
    point_type: "parcel",
    source: "estimated",
    rank: 2,
    machiaza_id: "0001001",
    lng: 139.5,
    lat: 35.6,
  };
  const parent = {
    area_id: 1,
    num: "45",
    point_type: "parcel_parent",
    source: "isj",
    rank: 3,
    machiaza_id: null,
    lng: 139.6,
    lat: 35.7,
  };

  it("ABR の同じ地番の行の ID を付け、親番の点を借りない", () => {
    const n = numbersOf({ rsdt: [], parcel: [parcel], numbers: [estimated, parent] });
    const p = n.points.get("45-11");
    expect([p?.point, p?.source, p?.ids?.prc_id, p?.parent]).toEqual([
      [139.5, 35.6],
      "estimated",
      "000450001100000",
      undefined,
    ]);
  });

  it("別の町字の ABR の行の ID は付けない", () => {
    const n = numbersOf({
      rsdt: [],
      parcel: [{ ...parcel, machiaza_id: "0001002" }],
      numbers: [estimated],
    });
    expect(n.points.get("45-11")?.ids).toBeUndefined();
  });

  const town: BasicResult = {
    lgCode: "011011",
    machiazaId: "0001001",
    rsdtAddrFlg: "0",
    pref: "北海道",
    county: null,
    city: "札幌市",
    ward: "中央区",
    kyotoSt: null,
    oazaCho: "本町",
    chome: null,
    koaza: null,
    machiazaDist: null,
    hasChome: false,
    parcelCount: 1,
    rsdtdspCount: 0,
    lon: 139.4,
    lat: 35.5,
  };
  const deps: LocateDeps = {
    index: async () => cityIndex([area(1, "本町", "0001001", [139.4, 35.5])]),
    numbers: async () => [estimated, parent],
    rsdt: async () => [],
    parcels: async () => [parcel],
    town: async () => town,
    city: () => ({
      lgCode: "011011",
      pref: "北海道",
      county: null,
      city: "札幌市",
      ward: "中央区",
      lon: 139,
      lat: 35,
    }),
  };
  const r: MatchedResult = {
    matched_address: "北海道札幌市中央区",
    unmatched_address: ["本町45-11"],
    match_level: "city",
    score: 1,
    ids: { ...emptyIDs(), lg_code: "011011" },
    structured_address: { ...emptySA(), pref: "北海道", city: "札幌市", ward: "中央区" },
    coordinates: null,
    machiaza: emptyMachiaza(),
  };

  it("地番の段で答え、座標の段は地番、出典は推定位置にする", async () => {
    const [got] = await withLocated(r, "北海道札幌市中央区本町45-11", deps);
    expect([
      got.match_level,
      got.ids.prc_id,
      got.coordinates,
      got.coordinate_level,
      got.coordinate_source,
      got.evidence_point?.dataset,
    ]).toEqual([
      "parcel",
      "000450001100000",
      [139.5, 35.6],
      "parcel",
      "estimated",
      "estimated_parcels",
    ]);
  });

  it("自治体の地番に完全一致したら、筆 ID がなくても地番の段で答える", async () => {
    const municipal = { ...estimated, source: "chiban_map" };
    const [got] = await withLocated(r, "北海道札幌市中央区本町45-11", {
      ...deps,
      numbers: async () => [municipal, parent],
      parcels: async () => [],
    });
    expect(got).toMatchObject({
      match_level: "parcel",
      ids: { prc_id: null },
      coordinates: [139.5, 35.6],
      coordinate_level: "parcel",
      coordinate_source: "chiban_map",
      evidence_point: { dataset: "municipal_chiban" },
      unmatched_address: null,
    });
  });

  it("自治体の地番が入力の一部だけに一致した場合と町字だけの入力は町字の段で答える", async () => {
    const municipal = { ...estimated, num: "45", source: "chiban_map" };
    const withoutParcels = {
      ...deps,
      numbers: async () => [municipal],
      parcels: async () => [],
    };
    const [partial] = await withLocated(r, "北海道札幌市中央区本町45-11", withoutParcels);
    const [townOnly] = await withLocated(r, "北海道札幌市中央区本町", withoutParcels);
    expect(partial).toMatchObject({
      match_level: "machiaza_detail",
      ids: { prc_id: null },
      unmatched_address: ["11"],
    });
    expect(townOnly).toMatchObject({
      match_level: "machiaza_detail",
      ids: { prc_id: null },
      coordinates: [139.4, 35.5],
      unmatched_address: null,
    });
  });

  it("ABR の地番に親番の座標を借りる場合は親番の座標段を返す", async () => {
    const municipalParent = { ...estimated, num: "45", source: "chiban_map" };
    const [got] = await withLocated(r, "北海道札幌市中央区本町45-11", {
      ...deps,
      numbers: async () => [municipalParent],
    });
    expect(got).toMatchObject({
      match_level: "parcel",
      ids: { prc_id: parcel.prc_id },
      coordinates: [139.5, 35.6],
      coordinate_level: "parcel_parent",
      unmatched_address: null,
    });
  });
});

describe("照合の索引から補完する住居番号", () => {
  const block = {
    lg_code: "131148",
    machiaza_id: "0001001",
    blk_id: "001",
    rsdt_id: null,
    rsdt2_id: null,
    blk_num: "1",
    rsdt_num: null,
    rsdt_num2: null,
    lng: 139.6,
    lat: 35.7,
  };
  const index = cityIndex([area(1, "中央一丁目", block.machiaza_id, [139.6, 35.7])]);
  const rows = ["1-84-2", "1-90"].map((num) => ({
    area_id: 1,
    num,
    point_type: "rsdt",
    source: "municipal_residential_address",
    rank: 8,
    machiaza_id: block.machiaza_id,
    blk_id: block.blk_id,
    lng: 139.61,
    lat: 35.71,
  }));
  const ab = {
    rsdt: [block],
    parcel: [],
    numbers: [],
    exactResidences: rows,
  };
  const numbers = numbersOf(ab);
  const at = (rest: string, supplied = numbers) =>
    locate(norm(rest, true), index.areas, (k) => (k === "中央1-" ? supplied : EMPTY_NUMBERS));

  it("同じ表記の住居番号が別の町字を指すときは補完しない", () => {
    const duplicateAlias = { ...rows[0], area_id: 2 };
    const distinctTown = { ...duplicateAlias, machiaza_id: "0002001" };
    expect(
      numbersOf({ ...ab, exactResidences: [rows[0], duplicateAlias] }).exactResidences?.size,
    ).toBe(1);
    expect(
      numbersOf({ ...ab, exactResidences: [rows[0], distinctTown] }).exactResidences,
    ).toBeUndefined();
  });

  it("区域と番・号・枝番が完全一致した番号だけ補完する", () => {
    expect(at("中央一丁目1番84-2号")?.number?.parts).toEqual(["1", "84", "2"]);
    expect(at("中央1-1-90")?.number?.parts).toEqual(["1", "90"]);
    for (const rest of [
      "中央一丁目1-84",
      "中央一丁目1-84-3",
      "中央一丁目1-90-2",
      "中央一丁目1-90建物",
      "中央一丁目字上1-90",
      "住所中央一丁目1-90",
    ])
      expect(at(rest)?.number?.source, rest).not.toBe("municipal_residential_address");
  });

  it("既存の号が最後まで一致した住所は既存の点を返し、同じ番号の地番より住居番号を先にする", () => {
    const existingResidence = numbersOf({
      ...ab,
      rsdt: [block, { ...block, rsdt_id: "0090", rsdt_num: "90" }],
    });
    expect(at("中央一丁目1-90", existingResidence)?.number?.ids?.rsdt_id).toBe("0090");
    const existingParcel = numbersOf({
      ...ab,
      parcel: [
        {
          lg_code: block.lg_code,
          machiaza_id: block.machiaza_id,
          prc_id: "parcel",
          prc_num1: "1",
          prc_num2: "84",
          prc_num3: "2",
          lng: 139.62,
          lat: 35.72,
        },
        {
          lg_code: block.lg_code,
          machiaza_id: block.machiaza_id,
          prc_id: "parcel-85",
          prc_num1: "1",
          prc_num2: "85",
          prc_num3: null,
          lng: 139.63,
          lat: 35.73,
        },
      ],
    });
    expect(at("中央一丁目1-84-2", existingParcel)?.number?.source).toBe(
      "municipal_residential_address",
    );
    // 補完の住居番号が無い番号は、地番で最後まで一致した点を返す
    expect(at("中央一丁目1-85", existingParcel)?.number?.ids?.prc_id).toBe("parcel-85");
  });

  it("住居番号の照合段と出典を返し、ABR の住居 ID は空欄にする", async () => {
    const base = {
      pref: "東京都",
      county: null,
      city: "中野区",
      ward: null,
    };
    const deps: LocateDeps = {
      index: async () => index,
      numbers: async () => [],
      exactResidences: async () => rows,
      rsdt: async () => [block],
      parcels: async () => [],
      town: async () => ({
        ...base,
        lgCode: block.lg_code,
        machiazaId: block.machiaza_id,
        rsdtAddrFlg: "1",
        kyotoSt: null,
        oazaCho: "中央",
        chome: "一丁目",
        koaza: null,
        machiazaDist: null,
        hasChome: true,
        parcelCount: 0,
        rsdtdspCount: 1,
        lon: block.lng,
        lat: block.lat,
      }),
      city: () => ({ ...base, lgCode: block.lg_code, lon: block.lng, lat: block.lat }),
    };
    const [got] = await withLocated(
      {
        matched_address: "東京都中野区",
        unmatched_address: null,
        match_level: "city",
        score: 1,
        ids: { ...emptyIDs(), lg_code: block.lg_code },
        structured_address: { ...emptySA(), ...base },
        coordinates: null,
        machiaza: emptyMachiaza(),
      },
      "東京都中野区中央一丁目1-84-2",
      deps,
    );
    expect(got).toMatchObject({
      unmatched_address: null,
      ids: { machiaza_id: block.machiaza_id, blk_id: block.blk_id, rsdt_id: null, rsdt2_id: null },
      match_level: "rsdtdsp_rsdt",
      coordinate_level: "rsdtdsp_rsdt",
      coordinate_source: "municipal_residential_address",
      coordinates: [139.61, 35.71],
      structured_address: { blk_num: "1", rsdt_num: "84", rsdt_num2: "2" },
      evidence_point: {
        dataset: "municipal_residential_address",
        point_type: "rsdt",
        keys: { blk_id: block.blk_id, rsdt_id: null, rsdt2_id: null, number: "1-84-2" },
      },
    });
  });
});
