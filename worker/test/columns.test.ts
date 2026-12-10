import { describe, expect, it } from "vitest";
import { dataColumns, dataSystem, toInternal } from "../src/data/columns";

describe("columns", () => {
  it("読む列は、データセットの名前で重ねずに選ぶ", () => {
    expect(dataColumns(["lg_code", "prc_num1", "prc_num2", "rsdt_addr_flg", "chome"])).toEqual([
      "local_government_code",
      "land_number",
      "displayed_address_flag",
      "chome",
    ]);
  });

  it("番号を「-」で分け、旗を 1・0 に、点の種類と出典を照合の値に戻す", () => {
    const row = {
      local_government_code: "131016",
      land_number: "45-11",
      residence_number: "3",
      displayed_address_flag: true,
      point_type: "parent_land_number",
      source: "estimated_parcels",
      longitude: 139.7,
    };
    expect(
      toInternal(
        [
          "lg_code",
          "prc_num1",
          "prc_num2",
          "prc_num3",
          "rsdt_num",
          "rsdt_num2",
          "rsdt_addr_flg",
          "point_type",
          "source",
          "lng",
        ],
        row,
      ),
    ).toEqual({
      lg_code: "131016",
      prc_num1: "45",
      prc_num2: "11",
      prc_num3: null,
      rsdt_num: "3",
      rsdt_num2: null,
      rsdt_addr_flg: "1",
      point_type: "parcel_parent",
      source: "estimated",
      lng: 139.7,
    });
  });

  it("真偽の列と番号の列は、データセットの is_・has_ の名前と number で読む", () => {
    expect(dataColumns(["own_point", "kyoto_street", "parcel_unique", "one_pref", "num"])).toEqual([
      "has_own_point",
      "is_kyoto_street",
      "is_parcel_unique",
      "is_single_prefecture",
      "number",
    ]);
    expect(toInternal(["num", "own_point"], { number: "45-11", has_own_point: true })).toEqual({
      num: "45-11",
      own_point: true,
    });
  });

  it("コードの体系はファイルのパスの値と行の値の両方で対応させる", () => {
    expect(dataSystem("machiaza")).toBe("street_address");
    expect(dataSystem("small_area")).toBe("small_area");
    expect(
      toInternal(["system", "related_system"], {
        system: "street_address",
        related_system: "small_area",
      }),
    ).toEqual({
      system: "machiaza",
      related_system: "small_area",
    });
  });
});
