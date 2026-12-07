import { describe, expect, it } from "vitest";

import { keysOf, numeralsOf, townNameOf } from "../src/names";

describe("townNameOf", () => {
  it("全角・空白・頭の「大字」・「ヶ」をそろえる", () => {
    expect(townNameOf("大字 霞ヶ関１")).toBe("霞ケ関1");
  });
});

describe("町名の数字", () => {
  it("「八条」「十七丁目」を算用数字にする", () => {
    expect(numeralsOf("前田八条十七丁目")).toBe("前田8条17丁目");
    expect(numeralsOf("北二十一条")).toBe("北21条");
  });

  it("住所が算用数字でも、漢数字の町名の鍵を引く", () => {
    expect(keysOf("北1条西2丁目")).toContain("北一");
  });
});
