import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { store, type Bucket } from "./store";
import { forward } from "./forward";
type Env = ApiBindings & { INDEX: Bucket };
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: { [batch]: (body, query) => rows(body.addresses ?? query.getAll("address"), 25) },
});
const source = {
  dataset: "US",
  version: "NAD r24, TIGER/Line 2026, Gazetteer 2025",
  attribution: "U.S. Department of Transportation, U.S. Census Bureau, County of Los Angeles eGIS",
};
const validate = (x: unknown): string => {
  if (typeof x !== "string" || !x.trim() || x.length > 250)
    return reject("invalid_request", "Pass an address of 1 to 250 characters");
  return x;
};
function options(params: Record<string, unknown>) {
  const limit = Number(params.limit ?? 1);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (params.include !== undefined && params.include !== "codes")
  )
    reject("invalid_request", "Use limit 1 to 20 and include=codes");
  return { limit, codes: params.include === "codes" };
}
app.get("/v1/forward", async (c) => {
  const params = c.req.query();
  rejectUnknown(new URL(c.req.url).searchParams, ["address", "include", "limit"]);
  const { limit, codes } = options(params);
  return c.json({
    ...(await forward(store(c.env.INDEX), validate(params.address), codes, limit)),
    source,
  });
});
app.on(["POST", "GET"], batch, async (c) => {
  const post = c.req.method === "POST",
    query = new URL(c.req.url).searchParams;
  rejectUnknown(query, post ? [] : ["address", "include", "limit"]);
  const data = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!data || typeof data !== "object" || Array.isArray(data))
    return reject("invalid_request", "Expected a JSON object");
  if (post) rejectUnknown(data, ["addresses", "limit", "include"]);
  const list = post ? data.addresses : query.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { limit, codes } = options(data),
    read = store(c.env.INDEX);
  const results = await mapLimit(list.map(validate), 4, (a) => forward(read, a, codes, limit));
  return c.json({ results, source });
});
export default app;
