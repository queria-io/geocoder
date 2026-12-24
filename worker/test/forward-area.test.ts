import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { geocode } from "../src/forward";
import { app } from "../src/index";

vi.mock("../src/forward", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/forward")>()),
  dataVersion: async () => "test",
  geocode: vi.fn(async () => ({ results: [] })),
}));

const address = "丸の内";
const paths = ["/v1/forward", "/v1/forward/batch"];
const requests = [
  ...paths.map((path) => ({
    name: `GET ${path}`,
    request: (options: Record<string, string>) =>
      app.request(`${path}?${new URLSearchParams({ address, ...options })}`, {}, env),
  })),
  {
    name: "POST /v1/forward/batch",
    request: (options: Record<string, string>) =>
      app.request(
        "/v1/forward/batch",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ addresses: [address, address], ...options }),
        },
        env,
      ),
  },
];

describe.each(requests)("$name", ({ request }) => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["01100", "011002"])(
    "市区町村 %s を都道府県より優先する",
    async (local_government_code) => {
      const response = await request({ local_government_code, prefecture_code: "13" });
      expect(response.status).toBe(200);
      expect(geocode).toHaveBeenCalledWith(expect.any(Function), address, 1, "01100");
    },
  );

  it("city_code を市区町村の絞り込みに使わない", async () => {
    await request({ city_code: "01100", prefecture_code: "13" });
    expect(geocode).not.toHaveBeenCalledWith(expect.any(Function), address, 1, "01100");
  });

  it.each([
    ["132129", "Invalid check digit"],
    ["1321", "Expected 5 or 6 digits"],
    ["13212a", "Expected 5 or 6 digits"],
  ])("不正なコード %s は照合前に 400 を返す", async (local_government_code, message) => {
    const response = await request({ local_government_code });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_request", message: `local_government_code: ${message}` },
    });
    expect(geocode).not.toHaveBeenCalled();
  });
});
