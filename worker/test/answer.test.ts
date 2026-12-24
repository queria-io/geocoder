import { describe, expect, it } from "vitest";

import {
  checkDigit,
  coordinatesLevel,
  csvColumns,
  toCsv,
  forwardAnswer,
  meshCodes,
  parseInclude,
} from "../src/answer";
import { emptyIDs, emptyMachiaza, emptySA, type MatchedResult } from "../src/address";

const result = (over: Partial<MatchedResult>): MatchedResult => ({
  matched_address: "",
  unmatched_address: null,
  match_level: "unknown",
  score: 1,
  ids: emptyIDs(),
  structured_address: emptySA(),
  coordinates: null,
  machiaza: emptyMachiaza(),
  ...over,
});

describe("checkDigit", () => {
  it("全国地方公共団体コードの 6 桁目を出す", () => {
    expect(["13101", "27146", "01100", "47382"].map(checkDigit)).toEqual(["6", "2", "2", "1"]);
  });
});

describe("coordinatesLevel", () => {
  it("ふだんは当たった段の点", () => {
    expect(coordinatesLevel(result({ match_level: "rsdtdsp_rsdt", coordinates: [1, 2] }))).toBe(
      "rsdtdsp_rsdt",
    );
  });

  it("町字の代表点で埋めたときは machiaza", () => {
    const r = result({ match_level: "parcel", coordinates: [1, 2], coordinate_level: "machiaza" });
    expect(coordinatesLevel(r)).toBe("machiaza");
  });

  it("座標が無ければ null", () => {
    expect(coordinatesLevel(result({ match_level: "parcel" }))).toBeNull();
  });
});

const none = { postal_code: null, estat_small_area_code: null, matched_address_en: null };

describe("forwardAnswer", () => {
  it("language=en は full_address だけをローマ字にし、ローマ字が無ければ日本語のまま", () => {
    const r = result({ matched_address: "東京都千代田区紀尾井町" });
    const en = { ...none, matched_address_en: "Kioicho, Chiyoda-ku, Tokyo" };
    const groups = new Set(["structured_address"] as const);
    expect(forwardAnswer(r, groups, en).full_address).toBe("東京都千代田区紀尾井町");
    expect(forwardAnswer(r, groups, en, "en")).toEqual({
      ...forwardAnswer(r, groups, en),
      full_address: "Kioicho, Chiyoda-ku, Tokyo",
    });
    expect(forwardAnswer(r, groups, none, "en").full_address).toBe("東京都千代田区紀尾井町");
  });

  it("既定は最小限の項目だけ", () => {
    const r = forwardAnswer(
      result({
        match_level: "machiaza",
        coordinates: [139.7, 35.6],
        ids: { ...emptyIDs(), lg_code: "131016" },
      }),
      new Set(),
      none,
    );
    expect(Object.keys(r)).toEqual([
      "full_address",
      "unmatched_address",
      "latitude",
      "longitude",
      "match_level",
      "coordinates_level",
      "coordinates_estimated",
      "local_government_code",
      "ambiguous",
      "candidates",
    ]);
    expect([r.ambiguous, r.candidates]).toEqual([false, 1]);
  });

  it("推定位置の点から取った座標には印を付ける", () => {
    const at = (coordinate_source: string | undefined) =>
      forwardAnswer(
        result({ match_level: "parcel", coordinates: [139.5, 35.6], coordinate_source }),
        new Set(),
        none,
      ).coordinates_estimated;
    expect([at("estimated"), at("isj"), at(undefined)]).toEqual([true, false, false]);
  });

  it("市区町村を推定した結果には印と候補の数を付ける", () => {
    const r = forwardAnswer(result({ candidates: 3 }), new Set(), none);
    expect([r.ambiguous, r.candidates]).toEqual([true, 3]);
  });

  it("全国地方公共団体コードと 5 桁の codes.city_code を返す", () => {
    const ids = { ...emptyIDs(), lg_code: "011002" };
    expect(forwardAnswer(result({ ids }), new Set(["codes"]), none)).toMatchObject({
      local_government_code: "011002",
      codes: { city_code: "01100" },
    });
  });

  it("codes は 6 桁のコードから都道府県と市区町村のコードを出す", () => {
    const r = forwardAnswer(
      result({ ids: { ...emptyIDs(), lg_code: "130001" } }),
      new Set(["codes"]),
      { ...none, postal_code: "1000005" },
    );
    expect(r.codes).toMatchObject({
      prefecture_code: "13",
      city_code: null,
      postal_code: "1000005",
      mesh_1km: null,
    });
  });

  it("ids の street_address_code は local_government_code と street_address_id をつないだ 13 桁。町字が無ければ null", () => {
    const ids = { ...emptyIDs(), lg_code: "131016", machiaza_id: "0056000", rsdt_addr_flg: "1" };
    expect(forwardAnswer(result({ ids }), new Set(["ids"]), none).ids).toMatchObject({
      street_address_id: "0056000",
      street_address_code: "1310160056000",
      displayed_address_flag: true,
    });
    const city = { ...emptyIDs(), lg_code: "131016" };
    expect(
      forwardAnswer(result({ ids: city }), new Set(["ids"]), none).ids?.street_address_code,
    ).toBeNull();
  });
});

describe("evidence", () => {
  it("include=evidence のときだけ、点の出典・照合した区域と番号・使った段を返す", () => {
    const point = {
      dataset: "address_br" as const,
      point_type: "parcel" as const,
      rank: 1,
      keys: {
        lg_code: "082201",
        machiaza_id: "0001000",
        blk_id: null,
        rsdt_id: null,
        rsdt2_id: null,
        prc_id: "000280001000000",
        number: "28-10",
      },
    };
    const r = result({
      evidence_point: point,
      evidence_matched: { area: "千代田", number: "28-10", skipped: null },
      steps: ["city_inferred"],
    });
    expect(forwardAnswer(r, new Set(), none)).not.toHaveProperty("evidence");
    expect(forwardAnswer(r, new Set(["evidence"]), none).evidence).toEqual({
      point: {
        dataset: "address_br",
        point_type: "land_number",
        rank: 1,
        keys: {
          local_government_code: "082201",
          street_address_id: "0001000",
          block_id: null,
          residence_id: null,
          residence_branch_id: null,
          land_id: "000280001000000",
          number: "28-10",
        },
      },
      matched: { area: "千代田", number: "28-10", skipped: null },
      steps: ["city_inferred"],
    });
  });

  it("根拠の無い結果は point を null、段を空にする", () => {
    expect(forwardAnswer(result({}), new Set(["evidence"]), none).evidence).toEqual({
      point: null,
      matched: { area: null, number: null, skipped: null },
      steps: [],
    });
  });

  it("CSV では、point が null の行も同じ列を持ち、点の出典と鍵を列にほどく", () => {
    const empty = forwardAnswer(result({}), new Set(["evidence"]), none);
    const full = forwardAnswer(
      result({
        evidence_point: {
          dataset: "nlftp",
          point_type: "parcel_parent",
          rank: 3,
          keys: {
            lg_code: "131016",
            machiaza_id: "0001000",
            blk_id: null,
            rsdt_id: null,
            rsdt2_id: null,
            prc_id: null,
            number: "28",
          },
        },
        steps: ["partway", "text_skipped"],
      }),
      new Set(["evidence"]),
      none,
    );
    const columns = csvColumns(empty);
    expect(columns).toContain("evidence.point.dataset");
    expect(columns).toContain("evidence.point.keys.number");
    const [header, , row] = toCsv(columns, [empty, full])
      .replace(/^\uFEFF/, "")
      .split("\r\n");
    const at = (name: string) =>
      row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)[header.split(",").indexOf(name)];
    expect(at("evidence.point.dataset")).toBe("nlftp");
    expect(at("evidence.point.keys.number")).toBe("28");
    expect(at("evidence.steps")).toBe('"partway,text_skipped"');
  });

  it("include に evidence を渡せる", () => {
    expect(parseInclude("ids,evidence")).toEqual(new Set(["ids", "evidence"]));
  });
});

describe("meshCodes", () => {
  it("東京駅は 1km メッシュ 53394611", () => {
    expect(meshCodes(35.6812, 139.7671)).toEqual({
      mesh_1km: "53394611",
      mesh_500m: "533946113",
      mesh_250m: "5339461132",
    });
  });
});

describe("parseInclude", () => {
  it("カンマ区切りの組を読み、知らない名前なら null", () => {
    expect(parseInclude("structured_address, codes")).toEqual(
      new Set(["structured_address", "codes"]),
    );
    expect(parseInclude(undefined)).toEqual(new Set());
    expect(parseInclude("structured_address,foo")).toBeNull();
  });
});
