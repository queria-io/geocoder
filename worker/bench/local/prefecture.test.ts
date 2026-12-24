// BASE=http://127.0.0.1:8787 pnpm exec vitest run -c bench/vitest.config.ts bench/local/prefecture.test.ts
import { describe, expect, it } from "vitest";

import { chunks } from "../csv";

// 都道府県コード 01 から 47 の順。
const PREFECTURES = [
  "北海道",
  "青森県",
  "岩手県",
  "宮城県",
  "秋田県",
  "山形県",
  "福島県",
  "茨城県",
  "栃木県",
  "群馬県",
  "埼玉県",
  "千葉県",
  "東京都",
  "神奈川県",
  "新潟県",
  "富山県",
  "石川県",
  "福井県",
  "山梨県",
  "長野県",
  "岐阜県",
  "静岡県",
  "愛知県",
  "三重県",
  "滋賀県",
  "京都府",
  "大阪府",
  "兵庫県",
  "奈良県",
  "和歌山県",
  "鳥取県",
  "島根県",
  "岡山県",
  "広島県",
  "山口県",
  "徳島県",
  "香川県",
  "愛媛県",
  "高知県",
  "福岡県",
  "佐賀県",
  "長崎県",
  "熊本県",
  "大分県",
  "宮崎県",
  "鹿児島県",
  "沖縄県",
];

type Item = {
  address: string;
  results: { full_address: string; match_level: string; codes?: { prefecture_code: string } }[];
};

const base = process.env.BASE;

const request = async (path: string, init?: RequestInit) => {
  if (!base) throw new Error("BASE is required");
  const url = new URL(path, base);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    throw new Error("BASE must point to a local Worker");
  const response = await fetch(url, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  expect(response.status).toBe(200);
  return response;
};

const single = async (address: string, area: Record<string, string> = {}) => {
  const query = new URLSearchParams({ address, include: "codes", ...area });
  return (await (await request(`/v1/forward?${query}`)).json()) as Item;
};

describe.skipIf(!base)("forward search for a pref name", () => {
  it("returns all 47 standalone names at prefecture level", async () => {
    const rows = [];
    for (const addresses of chunks(PREFECTURES, 25)) {
      const response = await request("/v1/forward/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addresses, include: "codes", limit: 10 }),
      });
      const { results } = (await response.json()) as { results: Item[] };
      rows.push(...results);
    }
    expect(rows.map(({ address, results }) => ({ address, first: results[0] }))).toMatchObject(
      PREFECTURES.map((address, index) => ({
        address,
        first: {
          full_address: address,
          match_level: "prefecture",
          codes: { prefecture_code: String(index + 1).padStart(2, "0") },
        },
      })),
    );
  });

  it("still accepts a municipality, and restricts standalone names by area", async () => {
    expect((await single("東京都千代田区")).results[0]).toMatchObject({
      full_address: "東京都千代田区",
      match_level: "city",
    });
    expect((await single("東京都", { prefecture_code: "13" })).results[0]).toMatchObject({
      full_address: "東京都",
      match_level: "prefecture",
      codes: { prefecture_code: "13" },
    });
    expect((await single("東京都", { prefecture_code: "12" })).results).toEqual([]);
    for (const local_government_code of ["13101", "131016"]) {
      expect((await single("東京都", { local_government_code })).results).toEqual([]);
      expect((await single("東京都千代田区", { local_government_code })).results[0]).toMatchObject({
        codes: { city_code: "13101" },
      });
    }
  });
});
