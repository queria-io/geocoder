import { describe, expect, it } from "vitest";

import { type Batch, geocode } from "../src/forward";
import { limiter } from "../src/limit";
import { treeOf } from "../src/read";
import type { CityRow, PrefRow } from "../src/repository/types";

const pref: PrefRow = {
  lgCode: "030007",
  prefCode: "03",
  prefName: "岩手県",
  lon: 141.15,
  lat: 39.7,
};
const city = (lgCode: string, name: string): CityRow => ({
  lgCode,
  prefCode: "03",
  pref: "岩手県",
  county: "紫波郡",
  city: name,
  ward: null,
  lon: 141,
  lat: 39,
  population: 1,
});
const cities = [city("033219", "紫波町"), city("033227", "矢巾町")];
const tree = treeOf(cities, []);

/** 町名の索引に行の無い読み口 */
const open = async () =>
  ({
    built: { cities, prefs: [pref], tree: async () => tree },
    session: () => ({ names: async () => [], town: async () => null, locate: {} }),
    oneByOne: limiter(1),
  }) as unknown as Batch;

const first = async (address: string) => {
  const { results } = await geocode(open, address, 1);
  const [r] = results;
  return [r?.matched_address, r?.match_level, r?.unmatched_address];
};

describe("都道府県までの照合", () => {
  it("照合できなかった残りを unmatched_address に入れる", async () => {
    expect(await first("岩手県紫波郡")).toEqual(["岩手県", "pref", ["紫波郡"]]);
    expect(await first("岩手県無い町1丁目")).toEqual(["岩手県", "pref", ["無い町1"]]);
  });

  it("都道府県名だけなら残りは無い", async () => {
    expect(await first("岩手県")).toEqual(["岩手県", "pref", null]);
  });
});
