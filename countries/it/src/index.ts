import {
  apiApp,
  rows,
  reject,
  type ApiBindings,
} from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { forward, reader, type Bucket } from "./match";
type Env = ApiBindings & { INDEX: Bucket };
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: {
    [batch]: (body, query) =>
      rows(body.addresses ?? query.getAll("address"), 25),
  },
});
function validate(x: unknown) {
  if (typeof x !== "string" || !x.trim() || x.length > 250)
    return reject("invalid_request", "Pass an address of 1 to 250 characters");
  return x;
}
function options(p: Record<string, unknown>) {
  const limit = Number(p.limit ?? 1);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (p.include !== undefined && p.include !== "codes")
  )
    reject("invalid_request", "Use limit 1 to 20 and include=codes");
  return { limit, codes: p.include === "codes" };
}
app.get("/v1/forward", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, [
    "address",
    "limit",
    "include",
  ]);
  const p = c.req.query(),
    { limit, codes } = options(p);
  const q = validate(p.address);
  return c.json(await forward(reader(c.env.INDEX), q, codes, limit));
});
export default app;
