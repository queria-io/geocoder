import { env } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import { app } from "../src/index";

vi.mock("../src/forward", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/forward")>()),
  municipalities: async () => ({
    version: "test",
    cities: [
      { pref: "○○県", county: null, city: "○○市", ward: "東区", lgCode: "011011" },
      { pref: "△△県", county: "△△郡", city: "△△町", ward: null, lgCode: "023001" },
      { pref: "○○県", county: null, city: "○○市", ward: null, lgCode: "011002" },
    ],
  }),
}));
const lookup = (query = "") => app.request("/v1/municipalities" + query, {}, env);
it("都道府県を絞り込み、政令市と区を分けてコード順に返す", async () => {
  expect(await (await lookup()).json()).toMatchObject({ count: 3, source: { version: "test" } });
  expect(await (await lookup("?prefecture_code=01")).json()).toMatchObject({
    count: 2,
    results: [
      { local_government_code: "011002", ward: null },
      { local_government_code: "011011", ward: "東区" },
    ],
  });
  expect(await (await lookup("?prefecture_code=02")).json()).toMatchObject({
    count: 1,
    results: [{ county: "△△郡", city: "△△町" }],
  });
  expect(await (await lookup("?prefecture_code=99")).json()).toMatchObject({
    count: 0,
    results: [],
  });
  expect((await lookup("?prefecture_code=1")).status).toBe(400);
  expect((await lookup("?unknown=1")).status).toBe(400);
});
