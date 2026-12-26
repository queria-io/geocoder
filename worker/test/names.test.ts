import { describe, expect, it } from "vitest";

import { keysOf, townNameOf } from "../src/names";

describe("townNameOf", () => {
  it("全角・空白・頭の「大字」・「ヶ」をそろえる", () => {
    expect(townNameOf("大字 霞ヶ関１")).toBe("霞ケ関1");
  });
});

describe("keysOf", () => {
  it("漢数字と算用数字のどちらで書いても、両方の書き方の鍵を引く", () => {
    expect(keysOf("北1条西2丁目")).toContain("北一");
    expect(keysOf("北10条西4丁目")).toContain("北十");
    expect(keysOf("北二十四条西5丁目")).toContain("北2");
    expect(keysOf("10条台1-5")).toContain("十条");
    expect(keysOf("24軒")).toContain("二十");
  });

  it("省ける字と異体字は、どの書き方の鍵も引く", () => {
    expect(keysOf("丸ノ内1-9-1")).toContain("丸の");
    expect(keysOf(townNameOf("霞ヶ関1-3-1"))).toContain("霞が");
    expect(keysOf("澤田")).toContain("沢田");
    expect(keysOf("沢田")).toContain("澤田");
  });

  it("1 文字の町名の鍵も引き、余計な鍵は足さない", () => {
    expect(keysOf("栄3-20-29").toSorted()).toEqual(
      ["栄", "榮", "栄3", "榮3", "栄三", "榮三"].toSorted(),
    );
    expect(keysOf("青山")).toEqual(["青", "青山"]);
  });
});
