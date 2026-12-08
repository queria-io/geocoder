import { describe, expect, it } from "vitest";
import { emptyIDs, emptySA } from "../src/address";
import { publicIds, publicLevel, publicStructuredAddress } from "../src/public";

describe("publicStructuredAddress", () => {
  it("番号は区切りごとに「-」でつなぎ、町字と番地以下も返す", () => {
    const sa = {
      ...emptySA(),
      pref: "東京都",
      city: "千代田区",
      oaza_cho: "丸の内",
      chome: "一丁目",
      blk_num: "9",
      rsdt_num: "1",
      rsdt_num2: "2",
    };
    expect(publicStructuredAddress(sa)).toMatchObject({
      prefecture: "東京都",
      larger_section_town: "丸の内",
      street_address: "丸の内一丁目",
      block_number: "9",
      residence_number: "1-2",
      city_block: "9-1-2",
      land_number: null,
    });
    const land = { ...emptySA(), oaza_cho: "西方", prc_num1: "45", prc_num2: "11" };
    expect(publicStructuredAddress(land)).toMatchObject({
      land_number: "45-11",
      city_block: "45-11",
      block_number: null,
    });
  });
});

describe("publicLevel", () => {
  it("町字の段は、大字・町・丁目・小字のどこまで当たったかで分ける", () => {
    const sa = emptySA();
    expect(publicLevel("machiaza", sa, "0001000")).toBe("larger_section_town");
    expect(publicLevel("machiaza_detail", { ...sa, chome: "一丁目" }, "0001001")).toBe("chome");
    expect(publicLevel("machiaza_detail", { ...sa, koaza: "北" }, "0001101")).toBe(
      "small_administrative_unit",
    );
    expect(publicLevel("rsdtdsp_rsdt", sa, "0001001")).toBe("residence_number");
    expect(publicLevel("parcel", sa, "0001000")).toBe("land_number");
    expect(publicLevel("unknown", sa, null)).toBeNull();
  });
});

describe("publicIds", () => {
  it("住居表示フラグは真偽値にする", () => {
    const at = (rsdt_addr_flg: string | null) =>
      publicIds({ ...emptyIDs(), rsdt_addr_flg }).displayed_address_flag;
    expect([at("1"), at("0"), at(null)]).toEqual([true, false, null]);
  });
});
