import { expect, it } from "vitest";
import { cacheKeyFor, clientResponse } from "../src/cache-key";

it("keeps request variants separate without copying raw parameters", async () => {
  const input = new URL("https://example.test/v1/test?latitude=12.345&q=fixture");
  const first = await cacheKeyFor(input);
  expect(first.url).toMatch(/^https:\/\/example[.]test\/v1\/test[?]variant=[a-f0-9]{64}$/);
  expect((await cacheKeyFor(input)).url).toBe(first.url);
  expect(input.searchParams.get("q")).toBe("fixture");
  input.searchParams.set("q", "other");
  expect((await cacheKeyFor(input)).url).not.toBe(first.url);
  input.search = "";
  expect((await cacheKeyFor(input)).url).toBe(input.href);
});

it("keeps the internal TTL separate from the client response", async () => {
  const stored = new Response("value", { headers: { "Cache-Control": "public, max-age=86400" } });
  const out = clientResponse(stored);
  expect(stored.headers.get("Cache-Control")).toBe("public, max-age=86400");
  expect(out.headers.get("Cache-Control")).toBe("no-store");
  expect(out.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(await out.text()).toBe("value");
});
