import { describe, expect, it } from "vitest";
import { englishAddress } from "../src/english";
import { emptySA, type StructuredAddress } from "../src/model/model";

const sa = (s: Partial<StructuredAddress>): StructuredAddress => ({ ...emptySA(), ...s });
const tokyo = { pref: "Tokyo", city: "Chiyoda-ku", oaza_cho: "Marunouchi", chome: "1" };

describe("englishAddress", () => {
  it("writes the chome and the block numbers first", () => {
    const a = sa({ pref: "東京都", city: "千代田区", oaza_cho: "丸の内", chome: "一丁目" });
    expect(englishAddress({ ...a, blk_num: "1", rsdt_num: "2" }, tokyo)).toBe(
      "1-1-2 Marunouchi, Chiyoda-ku, Tokyo",
    );
    expect(englishAddress(a, tokyo)).toBe("Marunouchi 1-chome, Chiyoda-ku, Tokyo");
  });

  it("writes the parcel numbers, the koaza, the county and the ward", () => {
    const a = sa({
      pref: "北海道",
      county: "石狩郡",
      city: "当別町",
      oaza_cho: "字青山",
      prc_num1: "12",
      prc_num2: "3",
    });
    const roma = {
      pref: "Hokkaido",
      county: "Ishikari-gun",
      city: "Tobetsu-cho",
      oaza_cho: "Aoyama",
    };
    expect(englishAddress(a, roma)).toBe("12-3 Aoyama, Tobetsu-cho, Ishikari-gun, Hokkaido");
    const b = sa({ pref: "北海道", city: "札幌市", ward: "中央区" });
    expect(englishAddress(b, { pref: "Hokkaido", city: "Sapporo-shi", ward: "Chuo-ku" })).toBe(
      "Chuo-ku, Sapporo-shi, Hokkaido",
    );
  });

  it("is null when a part has no romaji or the address has a Kyoto street name", () => {
    const a = sa({ pref: "東京都", city: "千代田区", oaza_cho: "丸の内" });
    expect(englishAddress(a, { ...tokyo, oaza_cho: null })).toBeNull();
    expect(englishAddress({ ...a, kyoto_st: "烏丸通鞍馬口上る" }, tokyo)).toBeNull();
    expect(englishAddress(sa({}), tokyo)).toBeNull();
  });
});
